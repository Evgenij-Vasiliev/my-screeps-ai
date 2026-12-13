const taskManager = require("task.manager");
const taskExecutors = require("task.executors");
const energyPolicy = require("./energy.policy");
const { TASK_CONFIG } = require("./constants");

const TASK_CHAIN = taskManager.TASK_CHAIN;


function isFull(creep) {
  const store = creep.store;

  return store && typeof store.getFreeCapacity === "function"
    ? store.getFreeCapacity() === 0
    : true;
}

function nextStopId(full, task) {
  return full ? task.targetId || task.sourceId : task.sourceId || task.targetId;
}

function allowsTask(creep, type) {
  const tasks = creep.memory.tasks;
  return !Array.isArray(tasks) || tasks.indexOf(type) !== -1;
}

function rangeToNextStop(creep, full, task) {
  const id = nextStopId(full, task);
  if (!id) return Infinity;

  const target = Game.getObjectById(id);
  if (!target || !target.pos) return Infinity;
  if (!creep.pos || typeof creep.pos.getRangeTo !== "function") return Infinity;

  return creep.pos.getRangeTo(target);
}

function nearestTypeIndex(creep, roomName, fromIndex, full, acceptFn) {
  let best = -1;
  let bestRange = Infinity;

  let scanTask = null;
  let scanRange = Infinity;
  const rangeFn = task => {
    const range = rangeToNextStop(creep, full, task);

    if (scanTask === null || range < scanRange) {
      scanRange = range;
      scanTask = task;
    }

    return range;
  };

  for (let step = 1; step <= TASK_CHAIN.length; step++) {
    const index = (fromIndex + step) % TASK_CHAIN.length;
    const type = TASK_CHAIN[index];

    if (!allowsTask(creep, type)) continue;

    if (!taskExecutors.executors[type]) continue;

    const candidate = taskManager.getNextTask(
      roomName,
      type,
      rangeFn,
      acceptFn,
    );
    if (!candidate) continue;

    const range =
      candidate === scanTask
        ? scanRange
        : rangeToNextStop(creep, full, candidate);

    if (best === -1 || range < bestRange) {
      best = index;
      bestRange = range;
    }

    if (bestRange <= TASK_CONFIG.NEAREST_STOP_RANGE) break;
  }

  return best;
}

function roomHasNoFreeTasks(roomName) {
  const c = global.__workerDry;
  return !!(c && c.tick === Game.time && c.rooms[roomName] === true);
}

function markRoomDry(roomName) {
  let c = global.__workerDry;
  if (!c || c.tick !== Game.time) {
    c = global.__workerDry = { tick: Game.time, rooms: {} };
  }
  c.rooms[roomName] = true;
}

function run(creep) {
  if (typeof creep.memory.taskIndex !== "number") {
    creep.memory.taskIndex = 0;
  }

  const roomName = creep.room.name;
  const room = Game.rooms && Game.rooms[roomName];

  const unlimited = creep.memory.ignoreReserves === true;
  const acceptTask = task =>
    unlimited ||
    (energyPolicy.canReserve(room, task) && energyPolicy.budgetAvailable(task));

  const full = isFull(creep);

  if (creep.memory.task) {
    creep.memory.taskId = creep.memory.task.taskId;
    delete creep.memory.task;
  }

  let taskIndex = creep.memory.taskIndex;
  let currentTaskType = TASK_CHAIN[taskIndex];

  if (!taskExecutors.executors[currentTaskType]) {
    return;
  }

  let task = creep.memory.taskId
    ? taskManager.getTaskById(roomName, currentTaskType, creep.memory.taskId)
    : null;

  if (!task) {
    if (creep.memory.taskId) creep.memory.taskId = null;

    if (roomHasNoFreeTasks(roomName)) return;

    let candidate = null;
    if (allowsTask(creep, currentTaskType)) {
      candidate = taskManager.getNextTask(
        roomName,
        currentTaskType,
        task => rangeToNextStop(creep, full, task),
        acceptTask,
      );
    }

    if (!candidate) {
      const index = nearestTypeIndex(
        creep,
        roomName,
        taskIndex,
        full,
        acceptTask,
      );

      if (index === -1) {
        if (!Array.isArray(creep.memory.tasks)) markRoomDry(roomName);
        return;
      }

      taskIndex = index;
      currentTaskType = TASK_CHAIN[index];

      if (creep.memory.taskIndex !== index) {
        creep.memory.taskIndex = index;
      }

      candidate = taskManager.getNextTask(
        roomName,
        currentTaskType,
        task => rangeToNextStop(creep, full, task),
        acceptTask,
      );

      if (!candidate) {
        return;
      }
    }

    if (!unlimited && !energyPolicy.canReserve(room, candidate)) {
      return;
    }
    if (
      !taskManager.reserveTask(roomName, currentTaskType, candidate, creep.name)
    ) {
      return;
    }

    if (!unlimited && !energyPolicy.tryChargeTaskBudget(candidate)) {
      taskManager.releaseTask(roomName, currentTaskType, candidate);
      return;
    }

    creep.memory.taskId = candidate.taskId;
    task = candidate;
  }

  const result = taskExecutors.executors[currentTaskType](creep, task);

  if (result === "CONTINUE") {
    return;
  }

  if (result === "DONE" || result === "SKIP") {
    const removed =
      result === "DONE"
        ? taskManager.completeTask(roomName, currentTaskType, task)
        : taskManager.removeTask(roomName, currentTaskType, task);

    if (!removed) {
      console.log(
        "[worker.runner] " +
          creep.name +
          ": не удалось " +
          (result === "DONE" ? "completeTask" : "removeTask") +
          " для taskId=" +
          task.taskId +
          " (" +
          currentTaskType +
          ") — Task не найдена в FIFO.",
      );
    }
  }

  if (creep.memory.taskId !== undefined) creep.memory.taskId = null;
}

module.exports = {
  run,
};
