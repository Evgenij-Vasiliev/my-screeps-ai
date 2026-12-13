
const { DEFENSE } = require("./constants");
const { isCombatHostile, getHostiles } = require("./threat");

module.exports = {
  run: function () {
    const highRiskRooms = DEFENSE.HIGH_RISK_ROOMS;
    const remoteScanRooms = DEFENSE.REMOTE_SCAN_ROOMS;

    const ourRooms = Object.values(Game.rooms).filter(
      r => r.controller && r.controller.my,
    );

    const remoteRooms = remoteScanRooms
      .map(name => Game.rooms[name])
      .filter(Boolean);

    const allRooms = [...ourRooms];
    for (const r of remoteRooms) {
      if (!allRooms.find(x => x.name === r.name)) allRooms.push(r);
    }

    const sorted = allRooms.sort((a, b) => {
      const aRisk = highRiskRooms.includes(a.name) ? 0 : 1;
      const bRisk = highRiskRooms.includes(b.name) ? 0 : 1;
      return aRisk - bRisk;
    });

    let threatFound = false;
    const scannedRooms = [];

    for (const room of sorted) {
      scannedRooms.push(room.name);

      if (!global._defenseCache) global._defenseCache = {};
      if (!global._defenseCache[room.name]) {
        global._defenseCache[room.name] = {};
      }
      const cache = global._defenseCache[room.name];

      if (
        !Array.isArray(cache.hostileCreepIds) ||
        Game.time - (cache.updatedAt || 0) >= DEFENSE.CACHE_TTL
      ) {
        const core = room.find(FIND_HOSTILE_STRUCTURES, {
          filter: s => s.structureType === STRUCTURE_INVADER_CORE,
        });

        cache.invaderCoreId = core.length ? core[0].id : null;

        cache.hostileCreepIds = getHostiles(room).map(c => c.id);
        cache.updatedAt = Game.time;
      }

      const hostileCreepIds = Array.isArray(cache.hostileCreepIds)
        ? cache.hostileCreepIds
        : [];

      const hostiles = hostileCreepIds
        .map(id => Game.getObjectById(id))
        .filter(c => c && isCombatHostile(c));

      if (hostiles.length > 0) {
        Memory.attackAlert = { room: room.name, time: Game.time };
        threatFound = true;
        break;
      }

      const invaderCore = cache.invaderCoreId
        ? Game.getObjectById(cache.invaderCoreId)
        : null;

      if (invaderCore) {
        Memory.attackAlert = { room: room.name, time: Game.time };
        threatFound = true;
        break;
      }
    }

    if (!threatFound && Memory.attackAlert) {
      const alert = Memory.attackAlert;
      const alertRoomScanned =
        typeof alert.room === "string" &&
        scannedRooms.indexOf(alert.room) !== -1;
      const alertAge = Game.time - (alert.time || 0);

      if (alertRoomScanned || alertAge >= DEFENSE.ALERT_TTL) {
        delete Memory.attackAlert;
      }
    }
  },
};
