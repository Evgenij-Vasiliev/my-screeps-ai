const scanner = require("scanner");
const { collectDamagedStructures } = scanner;
const { getRoomRole } = require("roomRoles");
const mineralManager = require("mineral.manager");
const taskManager = require("task.manager");
const taskGenerators = require("task.generators");
const spawnManager = require("spawn.manager");
const factoryManager = require("factory.manager");
const powerSpawnManager = require("powerSpawn.manager");
const linkManager = require("linkManager");
const roleTower = require("role.tower");
const roleMiner = require("role.miner");
const roleLinkWorker = require("role.linkWorker");
const roleLabWorker = require("lab.worker");
const roleMineralMiner = require("role.mineralMiner");
const roleAttacker = require("role.attacker");
const roleReserver = require("role.reserver");
const roleRemoteMiner = require("role.remoteMiner");
const roleRemoteHauler = require("role.remoteHauler");
const { getHostiles } = require("threat");
const workerRunner = require("worker.runner");
const cpuMonitor = require("cpuMonitor");
const { TOWER, TASK_CONFIG, SPAWN } = require("./constants");
const loadShed = require("loadShed");
const systems = require("systems");
const energyPolicy = require("./energy.policy");
const labManager = require("lab.manager");
const boostManager = require("boost.manager");

const ROLES = {
  miner: roleMiner,
  linkWorker: roleLinkWorker,
  labWorker: roleLabWorker,
  mineralMiner: roleMineralMiner,
  attacker: roleAttacker,
  reserver: roleReserver,
  remoteMiner: roleRemoteMiner,
  remoteHauler: roleRemoteHauler,
  worker: workerRunner,
};

function runCreep(creep, roomState) {
  const roleModule = ROLES[creep.memory.role];
  if (!roleModule) return;
  if (systems[creep.memory.role] === false) return;

  if (
    systems.boostManager === true &&
    boostManager.run(roomState, creep) === true
  ) {
    return;
  }

  try {
    roleModule.run(creep, roomState);
  } catch (e) {
    console.log(`[RoomManager] Ошибка у крипа ${creep.name}: ${e.stack || e}`);
  }
}

function runCreepLogic(roomState) {
  if (!cpuMonitor.verboseEnabled()) {
    for (const creep of roomState.creeps) {
      if (creep) runCreep(creep, roomState);
    }
    return;
  }

  for (const creep of roomState.creeps) {
    if (!creep) continue;
    cpuMonitor.trackRole(creep.memory.role, () => runCreep(creep, roomState));
  }
}

function collectDamaged(structures, out) {
  for (let i = 0; i < structures.length; i++) {
    const s = structures[i];
    if (s.hits < s.hitsMax) out.push(s);
  }
}

function isCachedRoadDamaged(cache, i) {
  const h = cache.damagedRoadHits[i];
  const m = cache.damagedRoadHitsMax[i];
  return typeof h === "number" && typeof m === "number" && h >= 0 && h < m;
}

function collectDamagedRoads(cache, out, numbersOnly) {
  const damagedIds = cache.damagedRoadIds;

  if (!damagedIds) {
    const roadIds = cache.roadIds;
    if (!roadIds) return;

    for (let i = 0; i < roadIds.length; i++) {
      const road = Game.getObjectById(roadIds[i]);
      if (road && road.my !== false && road.hits < road.hitsMax) out.push(road);
    }
    return;
  }

  for (let i = 0; i < damagedIds.length; i++) {
    if (numbersOnly) {
      if (!isCachedRoadDamaged(cache, i)) continue;
      out.push({
        id: damagedIds[i],
        hits: cache.damagedRoadHits[i],
        hitsMax: cache.damagedRoadHitsMax[i],
      });
      continue;
    }

    const road = Game.getObjectById(damagedIds[i]);
    if (road && road.my !== false && road.hits < road.hitsMax) out.push(road);
  }
}

function resolveByIds(ids) {
  const out = [];
  if (!ids) return out;
  for (let i = 0; i < ids.length; i++) {
    const obj = Game.getObjectById(ids[i]);
    if (obj) out.push(obj);
  }
  return out;
}

function getWallsAndRamparts(roomState) {
  if (!roomState._wallsAndRamparts) {
    roomState._wallsAndRamparts = resolveByIds(roomState.wallIds).concat(
      resolveByIds(roomState.rampartIds),
    );
  }
  return roomState._wallsAndRamparts;
}

function getDamagedStructures(roomState) {
  if (!roomState._damagedStructures) {
    const damaged = [];
    const cache = roomState._structureCache;

    if (cache) {
      collectDamagedStructures(cache, damaged);
      for (let i = 0; i < damaged.length; i++) {
        const live = Game.getObjectById(damaged[i].id);
        if (live) damaged[i] = live;
      }
      for (let i = damaged.length - 1; i >= 0; i--) {
        if (!damaged[i]) damaged.splice(i, 1);
      }

      collectDamagedRoads(cache, damaged);
    }

    if (roomState.storage) collectDamaged([roomState.storage], damaged);
    if (roomState.terminal) collectDamaged([roomState.terminal], damaged);

    roomState._damagedStructures = damaged;
  }
  return roomState._damagedStructures;
}

function roomHeap(roomName) {
  if (!global.__roomHeap) global.__roomHeap = {};
  if (!global.__roomHeap[roomName]) global.__roomHeap[roomName] = {};
  return global.__roomHeap[roomName];
}

function setUnderAttack(roomName, underAttack) {
  if (!Memory.rooms) Memory.rooms = {};
  if (!Memory.rooms[roomName]) Memory.rooms[roomName] = {};

  if (Memory.rooms[roomName].underAttack !== underAttack) {
    Memory.rooms[roomName].underAttack = underAttack;
  }
}

function detectAttack(roomState) {
  const roomName = roomState.roomName;
  const ATTACK_DROP_THRESHOLD = 1500;

  const wallsAndRamparts = getWallsAndRamparts(roomState);

  let currentTotalHits = 0;
  for (let i = 0; i < wallsAndRamparts.length; i++) {
    currentTotalHits += wallsAndRamparts[i].hits;
  }

  const heap = roomHeap(roomName);
  const previousTotalHits = heap.lastWallHits;
  heap.lastWallHits = currentTotalHits;

  if (previousTotalHits === undefined) {
    return false;
  }

  return previousTotalHits - currentTotalHits > ATTACK_DROP_THRESHOLD;
}

function isTowerRepairTick(roomName) {
  const phase = scanner.rebuildStagger(roomName) % TOWER.REPAIR_INTERVAL;
  return (Game.time + phase) % TOWER.REPAIR_INTERVAL === 0;
}

function getRamparts(roomState) {
  if (!roomState._ramparts) {
    roomState._ramparts = resolveByIds(roomState.rampartIds);
  }
  return roomState._ramparts;
}

function pickRepairTarget(roomState) {
  const cache = roomState._structureCache;

  let bestId = null;
  let bestObj = null;
  let bestLoss = 0;

  if (cache) {
    const roadIds = cache.damagedRoadIds;
    if (roadIds) {
      for (let i = 0; i < roadIds.length; i++) {
        if (!isCachedRoadDamaged(cache, i)) continue;
        const hits = cache.damagedRoadHits[i];
        const max = cache.damagedRoadHitsMax[i];
        if (max - hits < TOWER.REPAIR_POWER) continue;
        const loss = (max - hits) / max;
        if (loss > bestLoss) {
          bestLoss = loss;
          bestId = roadIds[i];
          bestObj = null;
        }
      }
    }

    const stats = cache.damagedStats;
    const ids = cache.damagedIds;
    if (stats && ids) {
      for (let i = 0; i < cache.damagedCount; i++) {
        const n = i * 3;
        const hits = stats[n + 1];
        const max = stats[n + 2];
        if (max - hits < TOWER.REPAIR_POWER) continue;
        const loss = (max - hits) / max;
        if (loss > bestLoss) {
          bestLoss = loss;
          bestId = ids[i];
          bestObj = null;
        }
      }
    }
  }

  const ramparts = getRamparts(roomState);
  for (let i = 0; i < ramparts.length; i++) {
    const s = ramparts[i];
    const deficit = s.hitsMax - s.hits;
    if (deficit < TOWER.REPAIR_POWER) continue;
    const loss = deficit / s.hitsMax;
    if (loss > bestLoss) {
      bestLoss = loss;
      bestId = s.id;
      bestObj = s;
    }
  }

  const extra = [roomState.storage, roomState.terminal];
  for (let i = 0; i < extra.length; i++) {
    const s = extra[i];
    if (!s) continue;
    const deficit = s.hitsMax - s.hits;
    if (deficit < TOWER.REPAIR_POWER) continue;
    const loss = deficit / s.hitsMax;
    if (loss > bestLoss) {
      bestLoss = loss;
      bestId = s.id;
      bestObj = s;
    }
  }

  const target = bestObj || (bestId ? Game.getObjectById(bestId) : null);
  if (!target || target.hits >= target.hitsMax) return null;
  return target;
}

function runTowerLogic(roomState) {
  cpuMonitor.trackRole("towers", () => {
    if (!roomState.towers || roomState.towers.length === 0) return;

    const roomName = roomState.roomName;
    const heap = roomHeap(roomName);
    if (heap.underAttack === undefined) {
      heap.underAttack = !!(
        Memory.rooms &&
        Memory.rooms[roomName] &&
        Memory.rooms[roomName].underAttack
      );
    }

    const hostiles = getHostiles(roomState.room);
    let underAttack = hostiles.length > 0;

    if (
      !underAttack &&
      Game.time % TOWER.HOSTILE_CHECK_INTERVAL === 0 &&
      detectAttack(roomState)
    ) {
      underAttack = true;
    }

    const roomData = { hostiles: underAttack ? hostiles : [] };

    heap.underAttack = underAttack;
    setUnderAttack(roomName, underAttack);

    const repairTick = isTowerRepairTick(roomName);
    roomData.canRepair = repairTick;

    if (repairTick) {
      roomData.woundedCreep = roomState.creepsInRoom.find(
        c => c.hits < c.hitsMax,
      );

      const target = pickRepairTarget(roomState);

      if (target) {
        let bestTower = null;
        let bestRange = Infinity;

        for (let i = 0; i < roomState.towers.length; i++) {
          const tower = roomState.towers[i];
          const range = tower.pos.getRangeTo(target);
          if (range < bestRange) {
            bestRange = range;
            bestTower = tower;
          }
        }

        roomData.repairTarget = target;
        roomData.repairTowerId = bestTower ? bestTower.id : null;
      }
    }

    for (const tower of roomState.towers) {
      roleTower.run(tower, roomData);
    }
  });
}

function runLinkLogic(roomState) {
  cpuMonitor.trackRole("linkManager", () => {
    try {
      linkManager.run(roomState);
    } catch (e) {
      console.log(
        `[RoomManager] Ошибка linkManager в комнате ${roomState.roomName}: ${
          e.stack || e
        }`,
      );
    }
  });
}

module.exports = {
  runTowerLogic,
  detectAttack,
  isTowerRepairTick,

  getDamagedStructures,

  getOwnedRooms: function () {
    const owned = [];
    for (const name in Game.rooms) {
      const room = Game.rooms[name];
      if (room && room.controller && room.controller.my) owned.push(room);
    }
    return owned;
  },

  buildRoomState: function (room, precomputedCreeps, precomputedCreepsInRoom) {
    const cache = scanner.getStructureCache(room);

    const grouped = {
      spawns: resolveByIds(cache.spawnIds),
      towers: resolveByIds(cache.towerIds),
      links: resolveByIds(cache.linkIds),
      labs: resolveByIds(cache.labIds),
      extensions: resolveByIds(cache.extensionIds),
      factories: resolveByIds(cache.factoryId ? [cache.factoryId] : null),
      powerSpawns: resolveByIds(
        cache.powerSpawnId ? [cache.powerSpawnId] : null,
      ),
      observers: resolveByIds(cache.observerId ? [cache.observerId] : null),
      extractors: resolveByIds(cache.extractorId ? [cache.extractorId] : null),
      nukers: resolveByIds(cache.nukerId ? [cache.nukerId] : null),
    };

    const storage = cache.storageId
      ? Game.getObjectById(cache.storageId)
      : null;
    const terminal = cache.terminalId
      ? Game.getObjectById(cache.terminalId)
      : null;


    const sources = resolveByIds(cache.sourceIds);

    const creeps =
      precomputedCreeps ||
      Object.values(Game.creeps).filter(
        c => c.memory.homeRoom === room.name || c.room.name === room.name,
      );

    const creepsInRoom =
      precomputedCreepsInRoom ||
      Object.values(Game.creeps).filter(
        c => c.room && c.room.name === room.name,
      );

    return {
      room,
      roomName: room.name,
      role: getRoomRole(room),
      spawn: grouped.spawns[0] || null,
      spawns: grouped.spawns,
      controller: room.controller,
      storage,
      terminal,
      towers: grouped.towers,
      extensions: grouped.extensions,
      wallIds: cache.wallIds,
      rampartIds: cache.rampartIds,
      get damagedStructures() {
        if (!this._damagedStructures) {
          this._damagedStructures = getDamagedStructures(this);
        }
        return this._damagedStructures;
      },
      _structureCache: cache,
      creeps,
      creepsInRoom,
      constructionSites: scanner.getSitesByRoom()[room.name] || [],
      sources,
      links: grouped.links,
      labs: grouped.labs,
      factory: grouped.factories[0] || null,
      powerSpawn: grouped.powerSpawns[0] || null,
      observer: grouped.observers[0] || null,
      extractor: grouped.extractors[0] || null,
      nuker: grouped.nukers[0] || null,
      mineral: mineralManager.buildMineralState(room),
    };
  },

  buildAllRoomStates: function () {
    const rooms = this.getOwnedRooms();
    const roomNames = new Set(rooms.map(r => r.name));

    const creepsByRoom = {};
    const creepsInRoom = {};

    for (const name in Game.creeps) {
      const c = Game.creeps[name];
      if (!c) continue;

      const homeRoom = c.memory.homeRoom;
      const currentRoom = c.room && c.room.name;

      if (currentRoom && roomNames.has(currentRoom)) {
        (creepsInRoom[currentRoom] = creepsInRoom[currentRoom] || []).push(c);
      }

      if (homeRoom && roomNames.has(homeRoom)) {
        (creepsByRoom[homeRoom] = creepsByRoom[homeRoom] || []).push(c);
      } else if (currentRoom && roomNames.has(currentRoom)) {
        (creepsByRoom[currentRoom] = creepsByRoom[currentRoom] || []).push(c);
      }
    }

    return rooms.map(room =>
      this.buildRoomState(
        room,
        creepsByRoom[room.name] || [],
        creepsInRoom[room.name] || [],
      ),
    );
  },

  runRoom: function (roomState) {
    const shed = loadShed.effectiveLevel();
    const shedLite = shed >= 1;
    const shedHard = shed >= 2;

    const energyLow =
      roomState.room &&
      typeof roomState.room.energyAvailable === "number" &&
      typeof roomState.room.energyCapacityAvailable === "number" &&
      roomState.room.energyAvailable <
        roomState.room.energyCapacityAvailable * SPAWN.FILL_PRIORITY_RATIO;

    if (systems.spawnManager) {
      cpuMonitor.trackRole("spawnManager", () => spawnManager.run(roomState));
    }
    cpuMonitor.trackRole("taskManager", () => {
      const genProfile = Memory.cpuGenProfile === true;
      const gen = genProfile
        ? (name, fn) => cpuMonitor.trackRole("gen." + name, () => fn(roomState))
        : (name, fn) => fn(roomState);

      if (systems.fillSpawnsExtensions) {
        gen(
          "fillSpawnsExtensions",
          taskGenerators.generateFillSpawnsExtensions,
        );
      }
      if (
        systems.fillPowerSpawnPower &&
        !shedHard &&
        energyPolicy.allows(roomState.room, "fillPowerSpawnPower")
      ) {
        gen("fillPowerSpawnPower", taskGenerators.generateFillPowerSpawnPower);
      }
      if (
        systems.fillPowerSpawnEnergy &&
        !shedHard &&
        energyPolicy.allows(roomState.room, "fillPowerSpawnEnergy")
      ) {
        gen(
          "fillPowerSpawnEnergy",
          taskGenerators.generateFillPowerSpawnEnergy,
        );
      }
      if (
        systems.fillFactoryEnergy &&
        !shedHard &&
        energyPolicy.allows(roomState.room, "fillFactoryEnergy")
      ) {
        gen("fillFactoryEnergy", taskGenerators.generateFillFactoryEnergy);
      }
      if (systems.collectFactoryBattery && !shedHard) {
        gen(
          "collectFactoryBattery",
          taskGenerators.generateCollectFactoryBattery,
        );
      }
      if (systems.fillTerminalEnergy && !shedHard && !energyLow) {
        gen("fillTerminalEnergy", taskGenerators.generateFillTerminalEnergy);
      }
      if (systems.fillTerminalResources && !shedHard) {
        gen(
          "fillTerminalResources",
          taskGenerators.generateFillTerminalResources,
        );
      }
      if (
        systems.fillTowers &&
        energyPolicy.allows(roomState.room, "fillTowers")
      ) {
        gen("fillTowers", taskGenerators.generateFillTowers);
      }
      if (
        systems.repairStructures &&
        !shedLite &&
        !energyLow &&
        energyPolicy.allows(roomState.room, "repairStructures")
      ) {
        gen("repairStructures", taskGenerators.generateRepairStructures);
      }
      if (
        systems.buildStructures &&
        !shedLite &&
        !energyLow &&
        energyPolicy.allows(roomState.room, "buildStructures")
      ) {
        gen("buildStructures", taskGenerators.generateBuildStructures);
      }
      if (
        systems.upgradeController &&
        !shedLite &&
        !energyLow &&
        energyPolicy.allows(roomState.room, "upgradeController")
      ) {
        gen("upgradeController", taskGenerators.generateUpgradeController);
      }
    });
    if (systems.creeps) runCreepLogic(roomState);
    if (systems.towers) runTowerLogic(roomState);
    if (systems.linkManager) runLinkLogic(roomState);
    if (
      systems.labManager &&
      energyPolicy.allows(roomState.room, "labManager")
    ) {
      cpuMonitor.trackRole("labManager", () =>
        labManager.run(Game.rooms[roomState.roomName]),
      );
    }
    if (!shedHard && !loadShed.overBudget()) {
      if (systems.factoryManager) {
        cpuMonitor.trackRole("factoryManager", () =>
          factoryManager.run(roomState),
        );
      }
      if (systems.powerSpawnManager) {
        cpuMonitor.trackRole("powerSpawnManager", () =>
          powerSpawnManager.run(roomState),
        );
      }
    }
  },

  run: function () {
    const roomStates = this.buildAllRoomStates();

    for (const roomState of roomStates) {
      if (systems[roomState.roomName] === false) continue;
      this.runRoom(roomState);
    }

    return roomStates;
  },
};
