
const { REMOTE } = require("./constants");
const { roomScopedTarget } = require("./remote.targets");
const log = require("./log");

const ROOM_TARGETS = ["containerId", "droppedId", "waitSourceId"];

const DROPPED_MIN_AMOUNT = 20;

function forgetForeignTargets(creep, targetRoom) {
  for (let i = 0; i < ROOM_TARGETS.length; i++) {
    roomScopedTarget(creep, ROOM_TARGETS[i], targetRoom);
  }
}

function knownHaulTarget(creep, targetRoom) {
  const container = roomScopedTarget(creep, "containerId", targetRoom);

  if (
    container &&
    container.structureType === STRUCTURE_CONTAINER &&
    container.store[RESOURCE_ENERGY] > 0
  ) {
    return container;
  }

  const dropped = roomScopedTarget(creep, "droppedId", targetRoom);
  if (dropped && dropped.amount > DROPPED_MIN_AMOUNT) return dropped;

  return roomScopedTarget(creep, "waitSourceId", targetRoom);
}

function configuredLink(targetRoom) {
  const linkId = REMOTE.ROOM_TO_LINK[targetRoom];
  if (!linkId) return null;

  const link = Game.getObjectById(linkId);
  if (!link) {
    log.warnThrottled(
      "remoteLink:" + targetRoom,
      `[remoteHauler] линк-приёмник ${linkId} комнаты ${targetRoom} не найден — ` +
        "хайлер везёт в storage; поправьте REMOTE.ROOM_TO_LINK в constants.js",
    );
    return null;
  }

  return link;
}

function homeStorage() {
  const home = Game.rooms[REMOTE.HOME_ROOM];
  return home ? home.storage : null;
}

function knownDeliverTarget(targetRoom) {
  const link = configuredLink(targetRoom);

  if (link && link.store.getFreeCapacity(RESOURCE_ENERGY) > 0) return link;

  return homeStorage();
}

function goAct(creep, target, act) {
  if (!target) return false;

  if (creep.pos.isNearTo(target)) act();
  else creep.travelTo(target);

  return true;
}

module.exports = {
  run: function (creep) {
    if (creep.spawning) return;

    const targetRoom = creep.memory.targetRoom;

    if (!targetRoom) return;

    forgetForeignTargets(creep, targetRoom);

    if (creep.memory.working && creep.store[RESOURCE_ENERGY] === 0) {
      creep.memory.working = false;
    } else if (!creep.memory.working && creep.store.getFreeCapacity() === 0) {
      creep.memory.working = true;
    }

    const working = creep.memory.working;
    const goalRoom = working ? REMOTE.HOME_ROOM : targetRoom;

    if (creep.room.name !== goalRoom) {
      const goalTarget = working
        ? knownDeliverTarget(targetRoom)
        : knownHaulTarget(creep, targetRoom);

      creep.travelTo(goalTarget || new RoomPosition(25, 25, goalRoom));
      return;
    }

    if (working) {
      const link = configuredLink(targetRoom);

      if (link && link.store.getFreeCapacity(RESOURCE_ENERGY) > 0) {
        goAct(creep, link, () => creep.transfer(link, RESOURCE_ENERGY));
        return;
      }

      const storage = creep.room.storage || homeStorage();

      if (goAct(creep, storage, () => creep.transfer(storage, RESOURCE_ENERGY)))
        return;

      if (link) creep.travelTo(link);
      return;
    }

    const canSearch =
      !creep.memory.nextHaulSearch || Game.time >= creep.memory.nextHaulSearch;

    let container = roomScopedTarget(creep, "containerId", targetRoom);

    if (
      container &&
      (container.structureType !== STRUCTURE_CONTAINER ||
        container.store[RESOURCE_ENERGY] <= 0)
    ) {
      container = null;
      delete creep.memory.containerId;
    }

    if (!container && canSearch) {
      container = creep.pos.findClosestByRange(FIND_STRUCTURES, {
        filter: s =>
          s.structureType === STRUCTURE_CONTAINER &&
          s.store[RESOURCE_ENERGY] > 0,
      });

      if (container) creep.memory.containerId = container.id;
    }

    if (container) {
      delete creep.memory.nextHaulSearch;
      goAct(creep, container, () =>
        creep.withdraw(container, RESOURCE_ENERGY),
      );
      return;
    }

    let dropped = roomScopedTarget(creep, "droppedId", targetRoom);

    if (dropped && dropped.amount <= DROPPED_MIN_AMOUNT) {
      dropped = null;
      delete creep.memory.droppedId;
    }

    if (!dropped && canSearch) {
      dropped = creep.pos.findClosestByRange(FIND_DROPPED_RESOURCES, {
        filter: r =>
          r.resourceType === RESOURCE_ENERGY && r.amount > DROPPED_MIN_AMOUNT,
      });

      if (dropped) creep.memory.droppedId = dropped.id;
    }

    if (dropped) {
      delete creep.memory.nextHaulSearch;
      goAct(creep, dropped, () => creep.pickup(dropped));
      return;
    }

    if (canSearch && creep.memory.nextHaulSearch !== Game.time + REMOTE.HAULER_SEARCH_INTERVAL) {
      creep.memory.nextHaulSearch = Game.time + REMOTE.HAULER_SEARCH_INTERVAL;
    }

    let source = roomScopedTarget(creep, "waitSourceId", targetRoom);

    if (!source && canSearch) {
      source = creep.pos.findClosestByRange(FIND_SOURCES);
      if (source) creep.memory.waitSourceId = source.id;
    }

    if (source) {
      const rangeToSource = creep.pos.getRangeTo(source);

      if (rangeToSource <= 2) {
        const wait = REMOTE.ROOM_TO_WAIT_POS[targetRoom];

        if (wait) {
          const waitPos = new RoomPosition(wait.x, wait.y, targetRoom);
          if (!creep.pos.isEqualTo(waitPos)) creep.travelTo(waitPos);
        }
        return;
      }

      creep.travelTo(source);
    }
  },
};
