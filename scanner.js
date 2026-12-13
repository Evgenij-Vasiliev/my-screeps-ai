
const { CACHE } = require("./constants");

const CACHE_VERSION = 3;

const DAMAGED_TYPE_NAMES = [
  STRUCTURE_SPAWN,
  STRUCTURE_TOWER,
  STRUCTURE_EXTENSION,
  STRUCTURE_LINK,
  STRUCTURE_LAB,
  STRUCTURE_FACTORY,
  STRUCTURE_POWER_SPAWN,
  STRUCTURE_OBSERVER,
  STRUCTURE_EXTRACTOR,
  STRUCTURE_NUKER,
];

const DAMAGED_TYPES = [];
const DAMAGED_TYPE_CODES = {};

for (let i = 0; i < DAMAGED_TYPE_NAMES.length; i++) {
  DAMAGED_TYPES.push(DAMAGED_TYPE_NAMES[i]);
  DAMAGED_TYPE_CODES[DAMAGED_TYPE_NAMES[i]] = i + 1;
}

const REQUIRED_ARRAYS = [
  "spawnIds",
  "towerIds",
  "linkIds",
  "labIds",
  "extensionIds",
  "roadIds",
  "wallIds",
  "rampartIds",
  "sourceIds",
];

function isCacheUsable(cache) {
  if (!cache || cache.v !== CACHE_VERSION) return false;

  for (let i = 0; i < REQUIRED_ARRAYS.length; i++) {
    if (!Array.isArray(cache[REQUIRED_ARRAYS[i]])) return false;
  }

  return true;
}

function rebuildStagger(roomName) {
  let h = 0;
  for (let i = 0; i < roomName.length; i++) {
    h = (h * 31 + roomName.charCodeAt(i)) % 9973;
  }
  return h % CACHE.REFRESH_INTERVAL;
}

function needsRebuild(cache, room) {
  if (!isCacheUsable(cache)) return true;

  const age = Game.time - (cache.updatedAt || 0);
  if (age < 0) return true;
  if (age >= CACHE.REFRESH_INTERVAL + rebuildStagger(room.name)) return true;

  const level = room.controller ? room.controller.level : null;
  if (cache.controllerLevel !== level) return true;

  return false;
}

function heapCache() {
  if (!global.__structureCache) global.__structureCache = {};
  return global.__structureCache;
}

function ensureStructureCache(room) {
  const store = heapCache();
  const existing = store[room.name];

  if (!needsRebuild(existing, room)) {
    return;
  }

  const roomMemory = Memory.rooms && Memory.rooms[room.name];
  if (roomMemory && roomMemory.structureCache) {
    delete roomMemory.structureCache;
  }
  if (roomMemory && roomMemory.mineral) {
    delete roomMemory.mineral;
  }

  const structures = room.find(FIND_STRUCTURES);
  const sources = room.find(FIND_SOURCES);
  const minerals = room.find(FIND_MINERALS);

  const cache = {
    v: CACHE_VERSION,
    updatedAt: Game.time,
    controllerLevel: room.controller ? room.controller.level : null,
    spawnIds: [],
    towerIds: [],
    linkIds: [],
    labIds: [],
    extensionIds: [],
    roadIds: [],
    damagedRoadIds: [],
    damagedRoadHits: new Int32Array(2500),
    damagedRoadHitsMax: new Int32Array(2500),
    damagedRoadCount: 0,
    damagedStats: new Int32Array(1400),
    damagedIds: [],
    damagedCount: 0,
    wallIds: [],
    rampartIds: [],
    factoryId: null,
    powerSpawnId: null,
    observerId: null,
    extractorId: null,
    nukerId: null,
    storageId: room.storage ? room.storage.id : null,
    terminalId: room.terminal ? room.terminal.id : null,
    sourceIds: sources.map(s => s.id),
    mineralId: minerals[0] ? minerals[0].id : null,
  };

  for (let i = 0; i < structures.length; i++) {
    const s = structures[i];

    switch (s.structureType) {
      case STRUCTURE_ROAD:
        cache.roadIds.push(s.id);
        if (s.hits < s.hitsMax) {
          cache.damagedRoadIds.push(s.id);
          const n = cache.damagedRoadCount;
          cache.damagedRoadHits[n] = s.hits;
          cache.damagedRoadHitsMax[n] = s.hitsMax;
          cache.damagedRoadCount = n + 1;
        }
        break;
      case STRUCTURE_WALL:
        cache.wallIds.push(s.id);
        break;
      case STRUCTURE_RAMPART:
        cache.rampartIds.push(s.id);
        break;

      case STRUCTURE_SPAWN:
        if (s.my) cache.spawnIds.push(s.id);
        break;
      case STRUCTURE_TOWER:
        if (s.my) cache.towerIds.push(s.id);
        break;
      case STRUCTURE_LINK:
        if (s.my) cache.linkIds.push(s.id);
        break;
      case STRUCTURE_LAB:
        if (s.my) cache.labIds.push(s.id);
        break;
      case STRUCTURE_EXTENSION:
        if (s.my) cache.extensionIds.push(s.id);
        break;
      case STRUCTURE_FACTORY:
        if (s.my) cache.factoryId = s.id;
        break;
      case STRUCTURE_POWER_SPAWN:
        if (s.my) cache.powerSpawnId = s.id;
        break;
      case STRUCTURE_OBSERVER:
        if (s.my) cache.observerId = s.id;
        break;
      case STRUCTURE_EXTRACTOR:
        if (s.my) cache.extractorId = s.id;
        break;
      case STRUCTURE_NUKER:
        if (s.my) cache.nukerId = s.id;
        break;
    }

    if (s.hits < s.hitsMax && s.my) {
      const code = DAMAGED_TYPE_CODES[s.structureType];
      if (code) {
        const n = cache.damagedCount * 3;
        cache.damagedStats[n] = code;
        cache.damagedStats[n + 1] = s.hits;
        cache.damagedStats[n + 2] = s.hitsMax;
        cache.damagedIds.push(s.id);
        cache.damagedCount++;
      }
    }
  }

  store[room.name] = cache;
}

function getStructureCache(room) {
  ensureStructureCache(room);
  return heapCache()[room.name];
}

function invalidateStructureCache(roomName) {
  const cache = heapCache()[roomName];
  if (cache) cache.updatedAt = -Infinity;
}

function getSitesByRoom() {
  const tick = Game.time;
  const cached = global.__sitesByRoom;

  if (cached && cached.tick === tick) return cached.byRoom;

  const byRoom = {};
  for (const id in Game.constructionSites) {
    const site = Game.constructionSites[id];
    if (!site) continue;
    const roomName = site.pos.roomName;
    (byRoom[roomName] = byRoom[roomName] || []).push(site);
  }

  global.__sitesByRoom = { tick, byRoom };
  return byRoom;
}

function collectDamagedStructures(cache, out) {
  const stats = cache.damagedStats;
  const ids = cache.damagedIds;

  if (!stats || !ids || !cache.damagedCount) return;

  for (let i = 0; i < cache.damagedCount; i++) {
    const n = i * 3;
    out.push({
      id: ids[i],
      structureType: DAMAGED_TYPES[stats[n] - 1],
      hits: stats[n + 1],
      hitsMax: stats[n + 2],
    });
  }
}

module.exports = {
  CACHE_VERSION,
  ensureStructureCache,
  getStructureCache,
  invalidateStructureCache,
  getSitesByRoom,
  rebuildStagger,
  collectDamagedStructures,
  DAMAGED_TYPES,
};
