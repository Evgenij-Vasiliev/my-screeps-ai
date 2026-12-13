
const { REMOTE, CREEP_BODIES } = require("./constants");
const { roomScopedTarget } = require("./remote.targets");

const CARRY_UNIT = typeof CARRY_CAPACITY === "number" ? CARRY_CAPACITY : 50;

const BACKPACK = CREEP_BODIES.remoteMiner.carry * CARRY_UNIT;

const REGEN_TIME = typeof ENERGY_REGEN_TIME === "number" ? ENERGY_REGEN_TIME : 300;

const HARVEST_PER_WORK = typeof HARVEST_POWER === "number" ? HARVEST_POWER : 2;

function isContainer(s) {
  return s.structureType === STRUCTURE_CONTAINER;
}

function knownSource(creep, targetRoom) {
  const hadCached = !!creep.memory.sourceId;
  const source = roomScopedTarget(creep, "sourceId", targetRoom);

  if (!source && hadCached) {
    delete creep.memory.harvestInterval;
    delete creep.memory.harvestPerCall;
    delete creep.memory.harvestCapacity;
  }

  return source;
}

function forgetForeignTargets(creep, targetRoom) {
  roomScopedTarget(creep, "containerId", targetRoom);
  roomScopedTarget(creep, "containerSiteId", targetRoom);
  knownSource(creep, targetRoom);
}

function knownWorkTarget(creep, targetRoom) {
  const container = roomScopedTarget(creep, "containerId", targetRoom);
  if (container) return container;

  return knownSource(creep, targetRoom);
}

function findContainerTargets(creep, source, targetRoom) {
  const hadCached = !!creep.memory.containerId || !!creep.memory.containerSiteId;

  let container = roomScopedTarget(creep, "containerId", targetRoom);

  if (container && !isContainer(container)) {
    delete creep.memory.containerId;
    container = null;
  }

  let site = null;
  if (!container) {
    site = roomScopedTarget(creep, "containerSiteId", targetRoom);

    if (site && site.structureType !== STRUCTURE_CONTAINER) {
      delete creep.memory.containerSiteId;
      site = null;
    }
  }

  const lostCached = hadCached && !container && !site;
  const checkedAt = creep.memory.containerCheckedAt;
  const stale =
    checkedAt === undefined ||
    Game.time - checkedAt >= REMOTE.STRUCTURE_CHECK_INTERVAL;

  if (!lostCached && !stale) return { container: container, site: site };

  if (!container) {
    container =
      source.pos.findInRange(FIND_STRUCTURES, 1, { filter: isContainer })[0] ||
      null;
  }

  site = container
    ? null
    : source.pos.findInRange(FIND_CONSTRUCTION_SITES, 1, {
        filter: isContainer,
      })[0] || null;

  if (container) creep.memory.containerId = container.id;
  else delete creep.memory.containerId;
  if (site) creep.memory.containerSiteId = site.id;
  else delete creep.memory.containerSiteId;

  if (creep.memory.containerCheckedAt !== Game.time) {
    creep.memory.containerCheckedAt = Game.time;
  }

  return { container: container, site: site };
}

function configuredWorkCell(targetRoom) {
  const cell = REMOTE.ROOM_TO_CONTAINER_POS[targetRoom];
  return cell ? new RoomPosition(cell.x, cell.y, targetRoom) : null;
}

function harvestPlan(source, work) {
  const power = HARVEST_PER_WORK * work;
  const perCall = power < BACKPACK ? power : BACKPACK;

  const capacity = source.energyCapacity || 0;
  let interval = 1;

  if (perCall > 0 && capacity > 0) {
    const perTick = capacity / REGEN_TIME;
    interval = Math.floor(perCall / perTick);
    if (interval < 1) interval = 1;
  }

  return { perCall: perCall, interval: interval, capacity: capacity };
}

module.exports = {
  run: function (creep) {
    if (creep.spawning) return;

    const targetRoom = creep.memory.targetRoom;

    if (!targetRoom) return;

    forgetForeignTargets(creep, targetRoom);

    if (creep.room.name !== targetRoom) {
      creep.travelTo(
        knownWorkTarget(creep, targetRoom) ||
          new RoomPosition(25, 25, targetRoom),
      );
      return;
    }

    let source = knownSource(creep, targetRoom);

    if (!source) {
      source = creep.pos.findClosestByRange(FIND_SOURCES);

      if (source) creep.memory.sourceId = source.id;
    }

    if (!source) return;

    const targets = findContainerTargets(creep, source, targetRoom);
    const container = targets.container;
    const site = targets.site;

    const workCell = container ? container.pos : configuredWorkCell(targetRoom);

    if (workCell) {
      if (!creep.pos.isEqualTo(workCell)) {
        creep.travelTo(workCell);
        return;
      }
    } else if (creep.pos.getRangeTo(source) > 1) {
      creep.travelTo(source);
      return;
    }

    if (
      container &&
      container.hits < container.hitsMax * 0.5 &&
      creep.store[RESOURCE_ENERGY] > 0
    ) {
      creep.repair(container);
      return;
    }

    if (!container) {
      if (site && creep.store[RESOURCE_ENERGY] > 0) {
        creep.build(site);
        return;
      }

      if (!site) {
        (workCell || creep.pos).createConstructionSite(STRUCTURE_CONTAINER);
        delete creep.memory.containerCheckedAt;
      }
    }

    const work = creep.getActiveBodyparts(WORK);
    let interval = creep.memory.harvestInterval;
    let perCall = creep.memory.harvestPerCall;

    if (
      interval === undefined ||
      perCall === undefined ||
      creep.memory.harvestWork !== work ||
      creep.memory.harvestCapacity !== source.energyCapacity
    ) {
      const plan = harvestPlan(source, work);

      interval = plan.interval;
      perCall = plan.perCall;
      creep.memory.harvestInterval = interval;
      creep.memory.harvestPerCall = perCall;
      creep.memory.harvestWork = work;
      creep.memory.harvestCapacity = plan.capacity;
    }

    if (creep.store.getFreeCapacity(RESOURCE_ENERGY) < perCall) {
      if (
        creep.store[RESOURCE_ENERGY] > 0 &&
        container &&
        container.store.getFreeCapacity(RESOURCE_ENERGY) > 0
      ) {
        creep.transfer(container, RESOURCE_ENERGY);
      }

      return;
    }

    if (interval > 1 && Game.time % interval !== 0) return;

    creep.harvest(source);
  },
};
