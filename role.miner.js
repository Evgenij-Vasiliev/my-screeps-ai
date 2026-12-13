const { MINER } = require("./constants");

const HARVEST_PER_WORK = typeof HARVEST_POWER === "number" ? HARVEST_POWER : 2;

const LINK_RECHECK = 100;

function spotCache() {
  return (global.__minerSpots = global.__minerSpots || {});
}

function sourceAt(creep, wp) {
  const cache = spotCache();
  const key = creep.room.name + ":" + wp.x + "," + wp.y;

  let entry = cache[key];
  if (!entry) {
    entry = cache[key] = {
      sourceId: undefined,
      linkId: undefined,
      linkCheckedAt: 0,
    };
  }

  if (entry.sourceId === undefined) {
    const pos = creep.room.getPositionAt(wp.x, wp.y);
    const source = pos ? pos.findInRange(FIND_SOURCES, 1)[0] : null;
    entry.sourceId = source ? source.id : null;
  }

  return entry.sourceId ? Game.getObjectById(entry.sourceId) : null;
}

function linkAt(creep, wp) {
  const cache = spotCache();
  const key = creep.room.name + ":" + wp.x + "," + wp.y;

  let entry = cache[key];
  if (!entry) {
    entry = cache[key] = {
      sourceId: undefined,
      linkId: undefined,
      linkCheckedAt: 0,
    };
  }

  if (
    entry.linkId === undefined ||
    (entry.linkId === null && Game.time - entry.linkCheckedAt >= LINK_RECHECK)
  ) {
    const pos = creep.room.getPositionAt(wp.x, wp.y);
    const link = pos
      ? pos.findInRange(FIND_MY_STRUCTURES, 1, {
          filter: s => s.structureType === STRUCTURE_LINK,
        })[0]
      : null;
    entry.linkId = link ? link.id : null;
    entry.linkCheckedAt = Game.time;
  }

  return entry.linkId ? Game.getObjectById(entry.linkId) : null;
}

module.exports = {
  run: function (creep) {
    for (const resource in creep.store) {
      if (resource === RESOURCE_ENERGY || creep.store[resource] <= 0) continue;
      const storage = creep.room.storage;
      const terminal = creep.room.terminal;
      let dest = null;
      if (
        storage &&
        storage.store.getFreeCapacity(resource) > 0
      ) {
        dest = storage;
      } else if (
        terminal &&
        terminal.store.getFreeCapacity(resource) > 0
      ) {
        dest = terminal;
      }

      if (dest) {
        if (creep.pos.isNearTo(dest)) {
          creep.transfer(dest, resource);
        } else {
          creep.travelTo(dest);
        }
      } else {
        if (typeof creep.drop === "function") creep.drop(resource);
      }
      return;
    }

    const roomName = creep.room.name;
    const roomMemory = Memory.rooms && Memory.rooms[roomName];
    if (!roomMemory) return;

    const workplaces = roomMemory.minerSpots || [];
    if (workplaces.length === 0) return;

    let idx = -1;

    if (creep.memory.spot) {
      for (let i = 0; i < workplaces.length; i++) {
        const w = workplaces[i];
        if (w.x === creep.memory.spot.x && w.y === creep.memory.spot.y) {
          idx = i;
          break;
        }
      }
    }

    const fixedSpot = idx !== -1;

    if (!fixedSpot) {
      idx = roomMemory.minerWp === 1 ? 1 : 0;
      if (idx >= workplaces.length) idx = 0;
    }

    const wp = workplaces[idx];

    if (!creep.pos.isEqualTo(wp.x, wp.y)) {
      creep.travelTo(new RoomPosition(wp.x, wp.y, creep.room.name));
      return;
    }

    const store = creep.store;
    const carried = store[RESOURCE_ENERGY];
    const free = store.getFreeCapacity(RESOURCE_ENERGY);

    const source = sourceAt(creep, wp);
    const link = carried > 0 ? linkAt(creep, wp) : null;

    const workParts = creep.getActiveBodyparts(WORK);
    let boostedWork = 0;
    if (creep.body) {
      for (let i = 0; i < creep.body.length; i++) {
        const part = creep.body[i];
        if (part.type === WORK && part.boost === "UO") boostedWork++;
      }
    }
    let take = creep.memory.harvestTake;
    if (
      take === undefined ||
      creep.memory.harvestBoosted !== boostedWork
    ) {
      const uoMultiplier =
        typeof BOOSTS !== "undefined" &&
        BOOSTS[WORK] &&
        BOOSTS[WORK].UO &&
        BOOSTS[WORK].UO.harvest
          ? BOOSTS[WORK].UO.harvest
          : 3;
      take =
        (workParts - boostedWork) * HARVEST_PER_WORK +
        boostedWork * HARVEST_PER_WORK * uoMultiplier;
      creep.memory.harvestTake = take;
      creep.memory.harvestBoosted = boostedWork;
    }

    const sourceEnergy = source ? source.energy : 0;
    const drained = sourceEnergy <= 0;

    const amount = sourceEnergy < take ? sourceEnergy : take;

    const canHarvest = !drained && free >= amount;

    if (canHarvest) {
      creep.harvest(source);
    }

    if (link && carried > 0) {
      const freeEnergy = link.store.getFreeCapacity(RESOURCE_ENERGY);
      if (freeEnergy > 0 && (drained || free < take)) {
        creep.transfer(link, RESOURCE_ENERGY);
      }
    }

    if (!fixedSpot && workplaces.length > 1 && drained) {
      const otherIdx = 1 - idx;
      const other = sourceAt(creep, workplaces[otherIdx]);
      const otherRegen = other ? other.ticksToRegeneration : undefined;
      const thisRegen = source ? source.ticksToRegeneration : undefined;
      const regenFirst = otherRegen !== undefined &&
        (thisRegen === undefined || otherRegen < thisRegen);
      if (
        other &&
        free >= take &&
        (other.energy >= MINER.OTHER_SPOT_MIN_ENERGY || regenFirst)
      ) {
        roomMemory.minerWp = otherIdx;
      }
    }
  },
};
