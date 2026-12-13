
const { DEFENSE } = require("./constants");

function cachedHostiles(roomName) {
  const cache = global._defenseCache && global._defenseCache[roomName];
  const ids =
    cache && Array.isArray(cache.hostileCreepIds) ? cache.hostileCreepIds : null;
  if (!ids) return [];

  const out = [];
  for (let i = 0; i < ids.length; i++) {
    const creep = Game.getObjectById(ids[i]);
    if (creep && creep.room && creep.room.name === roomName) out.push(creep);
  }
  return out;
}

function findInvaderCore(creep) {
  const cache = global._defenseCache && global._defenseCache[creep.room.name];
  if (cache && cache.invaderCoreId) {
    const core = Game.getObjectById(cache.invaderCoreId);
    if (core) return core;
  }
  return creep.pos.findClosestByRange(FIND_HOSTILE_STRUCTURES, {
    filter: s => s.structureType === STRUCTURE_INVADER_CORE,
  });
}

module.exports = {
  run: function (creep) {
    if (creep.spawning) return;

    if (
      creep.hits < creep.hitsMax &&
      creep.getActiveBodyparts(HEAL) > 0
    ) {
      creep.heal(creep);
    }

    const targetRoom =
      Memory.rallyOverride ||
      (Memory.attackAlert ? Memory.attackAlert.room : null);

    if (creep.room.name !== targetRoom) {
      const attacker = creep.pos.findClosestByRange(FIND_HOSTILE_CREEPS, {
        filter: c => c.pos.getRangeTo(creep) <= 4,
      });

      if (attacker) {
        this.attackTarget(creep, attacker, [attacker]);
        return;
      }
    }

    if (Memory.rallyOverride) {
      this.respondToAlert(creep, Memory.rallyOverride);
      return;
    }

    if (Memory.attackAlert && Memory.attackAlert.room) {
      this.respondToAlert(creep, Memory.attackAlert.room);
      return;
    }

    this.goToRally(creep);
  },

  respondToAlert: function (creep, targetRoom) {
    if (creep.room.name !== targetRoom) {
      creep.travelTo(new RoomPosition(25, 25, targetRoom));
      return;
    }

    const hostiles = cachedHostiles(creep.room.name);
    const nearest = creep.pos.findClosestByRange(FIND_HOSTILE_CREEPS);
    if (nearest && hostiles.indexOf(nearest) === -1) hostiles.push(nearest);

    if (hostiles.length === 0) {
      const core = findInvaderCore(creep);
      if (core) this.attackTarget(creep, core, []);
      return;
    }

    const healers = hostiles.filter(c => c.getActiveBodyparts(HEAL) > 0);
    const target = healers.length
      ? creep.pos.findClosestByRange(healers)
      : nearest || creep.pos.findClosestByRange(hostiles);

    this.attackTarget(creep, target, hostiles);
  },

  goToRally: function (creep) {
    const rally = DEFENSE.RALLY;

    if (creep.room.name !== rally.room) {
      creep.travelTo(new RoomPosition(25, 25, rally.room));
      return;
    }

    if (!creep.pos.inRangeTo(rally.x, rally.y, 2)) {
      creep.travelTo(new RoomPosition(rally.x, rally.y, creep.room.name));
    }
  },

  attackTarget: function (creep, target, hostileCreeps) {
    if (!target) return;

    const range = creep.pos.getRangeTo(target);
    const nearbyHostiles = (hostileCreeps || []).filter(
      c => creep.pos.getRangeTo(c) <= 3,
    );

    if (nearbyHostiles.length > 1) {
      creep.rangedMassAttack();
    } else if (range <= 3) {
      creep.rangedAttack(target);
    }

    if (range < 3) {
      const dirToTarget = creep.pos.getDirectionTo(target);
      const fleeDir = (dirToTarget + 3) % 8 + 1;
      creep.move(fleeDir);
    } else if (range > 3) {
      creep.travelTo(target);
    }
  },
};
