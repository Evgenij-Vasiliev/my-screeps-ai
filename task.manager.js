const { TASK_CONFIG } = require("./constants");
const energyPolicy = require("./energy.policy");

const TASK_CHAIN = [
  "fillSpawnsExtensions",
  "fillPowerSpawnPower",
  "fillPowerSpawnEnergy",
  "fillTerminalEnergy",
  "fillTerminalResources",
  "fillFactoryEnergy",
  "collectFactoryBattery",
  "repairStructures",
  "buildStructures",
  "fillTowers",
  "upgradeController",
];

const TASK_TYPE_SET = new Set(TASK_CHAIN);

function heap() {
  if (!global.__taskHeap || global.__taskHeap.tick !== Game.time) {
    global.__taskHeap = {
      tick: Game.time,
      keys: {},
      byType: {},
      inited: {},
      queues: {},
      added: {},
    };
  }
  return global.__taskHeap;
}

function taskKey(task, fields) {
  let key = "";
  for (let i = 0; i < fields.length; i++) {
    key += String(task[fields[i]]) + "\u0000";
  }
  return key;
}

function getExistingKeys(roomName, taskType, fields) {
  const h = heap();
  const cacheKey = roomName + "\u0001" + taskType + "\u0001" + fields.join(",");

  let set = h.keys[cacheKey];
  if (set) return set;

  set = new Set();

  const tasks =
    Memory.rooms &&
    Memory.rooms[roomName] &&
    Memory.rooms[roomName].tasks &&
    Memory.rooms[roomName].tasks[taskType];

  if (tasks) {
    for (let i = 0; i < tasks.length; i++) {
      if (tasks[i]) set.add(taskKey(tasks[i], fields));
    }
  }

  h.keys[cacheKey] = set;

  const typeKey = roomName + "\u0001" + taskType;
  (h.byType[typeKey] = h.byType[typeKey] || []).push({ fields, set });

  return set;
}

function hasDuplicate(roomName, taskType, candidate, fields) {
  return getExistingKeys(roomName, taskType, fields).has(
    taskKey(candidate, fields),
  );
}

function getQueueEntry(roomName, taskType) {
  const h = heap();
  const key = roomName + "\u0001" + taskType;

  const cached = h.queues[key];
  if (cached && cached.queue === queueRef(roomName, taskType)) return cached;

  const queue = queueRef(roomName, taskType);
  const entry = { queue, indexById: null, free: 0, dead: 0, hint: 0 };
  countQueue(entry);

  h.queues[key] = entry;
  return entry;
}

function queueRef(roomName, taskType) {
  return (
    (Memory.rooms &&
      Memory.rooms[roomName] &&
      Memory.rooms[roomName].tasks &&
      Memory.rooms[roomName].tasks[taskType]) ||
    null
  );
}

function countQueue(entry) {
  const queue = entry.queue;

  entry.free = 0;
  entry.dead = 0;

  if (!queue) return;

  for (let i = 0; i < queue.length; i++) {
    const task = queue[i];

    if (!task) {
      entry.dead++;
      continue;
    }

    if (!task.reservedBy || !Game.creeps[task.reservedBy]) entry.free++;
  }
}

function ensureIndex(entry) {
  const ready = entry.indexById;
  if (ready) return ready;

  const indexById = new Map();
  entry.indexById = indexById;

  const queue = entry.queue;
  if (!queue) return indexById;

  for (let i = 0; i < queue.length; i++) {
    const task = queue[i];
    if (task) indexById.set(task.taskId, i);
  }

  return indexById;
}

function reindex(entry) {
  countQueue(entry);
  entry.indexById = null;
}

function getTaskById(roomName, taskType, taskId) {
  if (!taskId) return null;

  const entry = getQueueEntry(roomName, taskType);
  const index = ensureIndex(entry).get(taskId);
  const task = index === undefined ? null : entry.queue[index] || null;

  if (task && task.expiresAt && task.expiresAt <= Game.time) return null;
  return task;
}

function freeTasks(roomName, taskType) {
  return getQueueEntry(roomName, taskType).free;
}

function initRoomTasks(roomName) {
  const h = heap();
  if (h.inited[roomName]) return;
  h.inited[roomName] = true;

  if (!Memory.rooms) {
    Memory.rooms = {};
  }
  if (!Memory.rooms[roomName]) {
    Memory.rooms[roomName] = {};
  }
  if (!Memory.rooms[roomName].tasks) {
    Memory.rooms[roomName].tasks = {};
  }
}

function generateTaskId() {
  if (typeof Memory._taskIdSeq !== "number") {
    Memory._taskIdSeq = 0;
  }

  Memory._taskIdSeq++;
  return "task_" + Memory._taskIdSeq;
}

function addTask(roomName, taskType, task) {
  if (!TASK_TYPE_SET.has(taskType)) {
    return false;
  }
  if (typeof task !== "object" || task === null) {
    return false;
  }

  const h = heap();
  const addedKey = roomName + "\u0001" + taskType;
  const alreadyAdded = h.added[addedKey] || 0;

  if (alreadyAdded >= TASK_CONFIG.MAX_NEW_TASKS_PER_TYPE_PER_TICK) {
    return false;
  }

  initRoomTasks(roomName);

  const tasks = Memory.rooms[roomName].tasks;
  let queue = tasks[taskType];
  if (!queue) {
    queue = tasks[taskType] = [];
  }

  if (typeof task.taskId === "undefined") {
    task.taskId = generateTaskId();
  }

  queue.push(task);

  h.added[addedKey] = alreadyAdded + 1;

  const entry = h.queues[roomName + "\u0001" + taskType];
  if (entry) {
    if (entry.queue !== queue) {
      entry.queue = queue;
      reindex(entry);
    } else {
      if (entry.indexById) entry.indexById.set(task.taskId, queue.length - 1);
      if (!task.reservedBy) entry.free++;
    }
  }

  const sets = heap().byType[roomName + "\u0001" + taskType];
  if (sets) {
    for (let i = 0; i < sets.length; i++) {
      sets[i].set.add(taskKey(task, sets[i].fields));
    }
  }

  return true;
}

function getNextTask(roomName, taskType, rangeFn, acceptFn) {
  const entry = getQueueEntry(roomName, taskType);
  const queue = entry.queue;

  if (!queue || queue.length === 0) return null;

  if (entry.free <= 0) return null;

  if (entry.hint >= queue.length) entry.hint = 0;

  const len = queue.length;
  const nearest = typeof rangeFn === "function";
  const limit = nearest ? TASK_CONFIG.NEAREST_SCAN_LIMIT : Infinity;

  let best = null;
  let bestIndex = -1;
  let bestRange = Infinity;
  let checked = 0;

  for (let step = 0; step < len; step++) {
    const i = (entry.hint + step) % len;
    const task = queue[i];

    if (!task) continue;

    if (task.expiresAt && task.expiresAt <= Game.time) {
      if (!task.reservedBy || !Game.creeps[task.reservedBy]) entry.free--;
      if (entry.indexById) entry.indexById.delete(task.taskId);
      queue[i] = null;
      entry.dead++;
      continue;
    }

    if (task.reservedBy && Game.creeps[task.reservedBy]) continue;

    if (typeof acceptFn === "function" && !acceptFn(task)) continue;

    if (!nearest) {
      entry.hint = i;
      return task;
    }

    const range = rangeFn(task);

    if (bestIndex === -1 || range < bestRange) {
      best = task;
      bestIndex = i;
      bestRange = range;
    }

    checked++;

    if (bestRange <= TASK_CONFIG.NEAREST_STOP_RANGE || checked >= limit) break;
  }

  if (bestIndex === -1) return null;

  entry.hint = bestIndex;
  return best;
}

function reserveTask(roomName, taskType, task, creepName) {
  if (!task || task.taskId === undefined) return false;

  const entry = getQueueEntry(roomName, taskType);
  const index = ensureIndex(entry).get(task.taskId);
  const queued = index === undefined ? null : entry.queue[index];

  if (!queued) return false;
  if (queued.expiresAt && queued.expiresAt <= Game.time) {
    if (queued.reservedBy) entry.free++;
    delete queued.reservedBy;
    energyPolicy.releaseTaskBudget(queued);
    return false;
  }

  if (!queued.reservedBy) entry.free--;
  queued.reservedBy = creepName;
  return true;
}

function releaseTask(roomName, taskType, task) {
  if (!task || task.taskId === undefined) return false;

  const entry = getQueueEntry(roomName, taskType);
  const index = ensureIndex(entry).get(task.taskId);
  const queued = index === undefined ? null : entry.queue[index];

  if (!queued) return false;

  if (queued.reservedBy) entry.free++;
  delete queued.reservedBy;
  energyPolicy.releaseTaskBudget(queued);
  return true;
}

function completeTask(roomName, taskType, task) {
  if (!task || task.taskId === undefined) return false;

  const entry = getQueueEntry(roomName, taskType);
  const index = ensureIndex(entry).get(task.taskId);

  if (index === undefined) return false;

  const queued = entry.queue[index];
  if (!queued) return false;

  if (queued.reservedBy) entry.free++;
  delete queued.reservedBy;
  energyPolicy.releaseTaskBudget(queued);

  entry.queue[index] = null;
  entry.indexById.delete(task.taskId);
  entry.dead++;

  return true;
}

function compactAll() {
  const h = global.__taskHeap;
  if (!h || h.tick !== Game.time) return 0;

  let compacted = 0;

  for (const key in h.queues) {
    const entry = h.queues[key];
    if (!entry.dead || !entry.queue) continue;

    const queue = entry.queue;
    let write = 0;

    for (let read = 0; read < queue.length; read++) {
      const task = queue[read];
      if (task) queue[write++] = task;
    }

    queue.length = write;
    reindex(entry);
    compacted++;
  }

  return compacted;
}

function removeTask(roomName, taskType, task) {
  return completeTask(roomName, taskType, task);
}

module.exports = {
  TASK_CHAIN,
  TASK_TYPE_SET,
  hasDuplicate,
  getTaskById,
  freeTasks,
  compactAll,
  initRoomTasks,
  addTask,
  getNextTask,
  reserveTask,
  releaseTask,
  completeTask,
  removeTask,
};
