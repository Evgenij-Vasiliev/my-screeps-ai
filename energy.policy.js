const {
  ENERGY_POLICY,
  TASK_ENERGY_LIMITS,
  TASK_TYPES,
  STORAGE,
  BUDGET,
  TERMINAL_SUPPLY,
} = require("./constants");
const systems = require("./systems");

const BANDS = ENERGY_POLICY.BANDS;
const { HYSTERESIS, OFF_FLOOR, EVAL_EVERY } = ENERGY_POLICY;

const INDEX = {};
for (let i = 0; i < BANDS.length; i++) INDEX[BANDS[i].name] = i + 1;

function state(room) {
  if (!Memory.rooms) Memory.rooms = {};
  const mem = Memory.rooms[room.name] || (Memory.rooms[room.name] = {});
  if (!mem.energyBand || typeof mem.energyBand.band !== "number") {
    mem.energyBand = { band: 0, tick: 0 };
  }
  return mem.energyBand;
}

function energyOf(room) {
  if (!room.storage) return 0;
  return room.storage.store[RESOURCE_ENERGY] || 0;
}

function remainingReserve(task) {
  if (!task || typeof task.reserve !== "number") return 0;
  const spent = typeof task.energyTaken === "number" ? task.energyTaken : 0;
  return Math.max(0, task.reserve - spent);
}

function reserved(room) {
  if (!room || !room.name || !Memory.rooms) return 0;
  const mem = Memory.rooms[room.name];
  const tasks = mem && mem.tasks;
  if (!tasks) return 0;

  const creeps = Game.creeps || {};
  let sum = 0;

  for (const type in tasks) {
    const queue = tasks[type];
    if (!Array.isArray(queue)) continue;

    for (let j = 0; j < queue.length; j++) {
      const task = queue[j];
      if (!task || !task.reservedBy) continue;
      if (task.expiresAt && task.expiresAt <= Game.time) continue;
      if (!creeps[task.reservedBy]) continue;
      const remaining = remainingReserve(task);
      if (remaining <= 0) continue;
      sum += remaining;
    }
  }

  return sum;
}

function free(room) {
  if (!room || !room.storage) return 0;
  return (
    energyOf(room) -
    STORAGE.ENERGY_MIN -
    STORAGE.DEFENSE_RESERVE -
    reserved(room)
  );
}

function canReserve(room, task) {
  const reserve = remainingReserve(task);
  if (reserve <= 0) return true;
  if (!room || !room.storage) return false;
  return free(room) >= reserve;
}

function budgetPeriod() {
  return Math.floor(Game.time / BUDGET.PERIOD_TICKS);
}

function myUsername() {
  const spawns = Game.spawns || {};
  for (const name in spawns) {
    const spawn = spawns[name];
    if (spawn && spawn.owner && spawn.owner.username)
      return spawn.owner.username;
  }
  return null;
}

function isMineOrReserved(room, username) {
  if (!room || !room.controller) return false;
  if (room.controller.my) return true;
  const reservation = room.controller.reservation;
  return !!(username && reservation && reservation.username === username);
}

function periodIncome() {
  const rooms = Game.rooms || {};
  const username = myUsername();
  let sources = 0;
  for (const name in rooms) {
    const room = rooms[name];
    if (!isMineOrReserved(room, username)) continue;
    if (Array.isArray(room.sources)) {
      sources += room.sources.length;
    } else if (
      typeof room.find === "function" &&
      typeof FIND_SOURCES !== "undefined"
    ) {
      sources += room.find(FIND_SOURCES).length;
    }
  }
  return Math.floor(
    (sources * BUDGET.SOURCE_ENERGY * BUDGET.PERIOD_TICKS) / 300,
  );
}

function storageEnergy() {
  const rooms = Game.rooms || {};
  let sum = 0;
  for (const name in rooms) {
    const room = rooms[name];
    if (!room || !room.controller || !room.controller.my) continue;
    if (room.storage && room.storage.store) {
      sum += room.storage.store[RESOURCE_ENERGY] || 0;
    }
  }
  return sum;
}

function factoryOverflow() {
  const cfg = BUDGET.OVERFLOW && BUDGET.OVERFLOW.FACTORY;
  if (!cfg) return 0;
  return storageEnergy() >= cfg.STORAGE_THRESHOLD ? cfg.EXTRA_PER_PERIOD : 0;
}

function budgetState() {
  if (!Memory.energyBudget) Memory.energyBudget = null;
  const period = budgetPeriod();
  let state = Memory.energyBudget;

  if (!state || state.period !== period || state.version !== BUDGET.VERSION) {
    const income = periodIncome();
    const overflowFactory = factoryOverflow();
    const limits = {};
    const remaining = {};
    const charged = {};
    for (const direction in systems.budgetShares) {
      const limit =
        Math.floor((income * systems.budgetShares[direction]) / 10000) +
        (direction === "factory" ? overflowFactory : 0);
      limits[direction] = limit;
      const start =
        (BUDGET.START_CREDITS && BUDGET.START_CREDITS[direction]) || 0;
      remaining[direction] = Math.min(limit, start);
      charged[direction] = 0;
    }
    state = {
      version: BUDGET.VERSION,
      period,
      income,
      limits,
      remaining,
      charged,
      lastTick: Game.time,
      overflowFactory,
    };
    Memory.energyBudget = state;
  }

  const elapsed = Math.max(0, Game.time - (state.lastTick || 0));
  if (elapsed > 0) {
    for (const direction in state.limits) {
      const cap = state.limits[direction];
      const add = (cap * elapsed) / BUDGET.PERIOD_TICKS;
      state.remaining[direction] = Math.min(
        cap,
        (state.remaining[direction] || 0) + add,
      );
    }
    state.lastTick = Game.time;
  }
  return state;
}

function normalizeTaskBudget(task) {
  if (
    !task ||
    task.direction !== "spawn" ||
    typeof task.budgetCost === "number"
  ) {
    return task;
  }
  if (!task.targetId || typeof Game.getObjectById !== "function") {
    return task;
  }
  const target = Game.getObjectById(task.targetId);
  if (!target) return task;

  const capacity = target.energyCapacity;
  const energy = target.energy;
  if (typeof capacity !== "number" || typeof energy !== "number") {
    return task;
  }

  const need = Math.max(0, capacity - energy);
  task.budgetCost = need;
  task.reserve = need;
  task.maxEnergy = need;
  task.mandatory = true;
  return task;
}

function taskBudgetCost(task) {
  if (!task) return 0;
  normalizeTaskBudget(task);
  if (typeof task.budgetCost === "number" && task.budgetCost > 0) {
    return task.budgetCost;
  }
  if (typeof task.maxEnergy === "number" && task.maxEnergy > 0) {
    return task.maxEnergy;
  }
  if (typeof task.reserve === "number" && task.reserve > 0) {
    return task.reserve;
  }
  return 0;
}

function isEnergyTask(task) {
  if (!task || !task.type) return false;
  if (
    task.type === TASK_TYPES.UPGRADE ||
    task.type === TASK_TYPES.BUILD ||
    task.type === TASK_TYPES.REPAIR
  ) {
    return true;
  }
  if (task.type === TASK_TYPES.TRANSFER) {
    return task.resourceType === "energy";
  }
  return false;
}

function budgetClassified(task, cost) {
  if (!task) return true;
  if (!task.direction) return !isEnergyTask(task);
  if (cost > 0) return true;
  return !isEnergyTask(task) || task.budgetCost === 0;
}

function protectedBudget(direction) {
  return (BUDGET.PROTECTED && BUDGET.PROTECTED[direction]) || 0;
}

function hasBudget(state, task, cost) {
  const reserve = task.mandatory === true ? 0 : protectedBudget(task.direction);
  return (state.remaining[task.direction] || 0) - reserve >= cost;
}

function budgetAvailable(task) {
  if (!task) return true;
  const cost = taskBudgetCost(task);
  if (!budgetClassified(task, cost)) return false;
  if (!task.direction || cost <= 0) return true;
  return hasBudget(budgetState(), task, cost);
}

function tryChargeTaskBudget(task) {
  if (!task) return true;
  const cost = taskBudgetCost(task);
  if (!budgetClassified(task, cost)) return false;
  if (!task.direction || cost <= 0) return true;

  const state = budgetState();

  if (task.budgetPeriod === state.period) return true;

  if (!hasBudget(state, task, cost)) return false;

  task.budgetPeriod = state.period;
  task.budgetCharged = cost;
  return true;
}

function releaseTaskBudget(task) {
  if (!task) return;
  delete task.budgetPeriod;
  delete task.budgetCharged;
}

function chargeTaskWithdrawal(task, excess) {
  if (!task || !task.direction || !(excess > 0)) return 0;

  const state = budgetState();
  const left = state.remaining[task.direction] || 0;
  state.remaining[task.direction] = Math.max(0, left - excess);
  state.charged[task.direction] = (state.charged[task.direction] || 0) + excess;
  return excess;
}

function chargeDirectWithdrawal(direction, amount) {
  if (!direction || !(amount > 0)) return 0;

  const state = budgetState();
  if (state.limits[direction] === undefined) return 0;

  const left = state.remaining[direction] || 0;
  state.remaining[direction] = Math.max(0, left - amount);
  state.charged[direction] = (state.charged[direction] || 0) + amount;
  return amount;
}

function directionRemaining(task) {
  if (!task || !task.direction) return Infinity;
  const state = budgetState();
  return state.remaining[task.direction] || 0;
}

function budgetStatus() {
  return budgetState();
}

function band(room) {
  const st = state(room);
  if (Game.time - st.tick < EVAL_EVERY) return st.band;
  st.tick = Game.time;

  const energy = energyOf(room);

  const up = BANDS[st.band];
  if (up && energy >= up.on) {
    st.band += 1;
    return st.band;
  }

  if (st.band > 0) {
    const down = Math.max(BANDS[st.band - 1].on - HYSTERESIS, OFF_FLOOR);
    if (energy < down) st.band -= 1;
  }
  return st.band;
}

const POLICY_KEY = {
  fillTowers: "towers",
  repairStructures: "repair",
  buildStructures: "build",
  upgradeController: "upgrade",
  labManager: "labs",
  boost: "boost",
  fillFactoryEnergy: "factory",
  fillPowerSpawnPower: "powerSpawn",
  fillPowerSpawnEnergy: "powerSpawn",
  powerSpawnManager: "powerSpawn",
  marketSell: "marketSell",
  marketBuy: "marketBuy",
};

function taskState(room) {
  if (!Memory.rooms) Memory.rooms = {};
  const mem = Memory.rooms[room.name] || (Memory.rooms[room.name] = {});
  return mem.taskEnergy || (mem.taskEnergy = {});
}

function allows(room, name) {
  const policyKey = POLICY_KEY[name];
  if (systems.policy && systems.policy[policyKey || name] === false)
    return false;

  if (Object.prototype.hasOwnProperty.call(TASK_ENERGY_LIMITS, name)) {
    const min = TASK_ENERGY_LIMITS[name];
    if (min <= 0) return true;
    const energy = energyOf(room);
    const st = taskState(room);
    let on = st[name];
    if (on === undefined) on = energy >= min;
    else if (energy >= min) on = true;
    else if (energy < Math.max(min - HYSTERESIS, OFF_FLOOR)) on = false;
    if (st[name] !== on) st[name] = on;
    return on;
  }

  const idx = INDEX[name];
  if (!idx) return false;
  return band(room) >= idx;
}

function status(room) {
  const st = state(room);
  const energy = energyOf(room);
  const enabled = [];
  for (const b of BANDS) if (allows(room, b.name)) enabled.push(b.name);
  return { band: st.band, energy, enabled };
}

function terminalEnergyTarget(roomName) {
  const roomMemory = Memory.rooms && Memory.rooms[roomName];
  const exported = roomMemory && roomMemory.terminalExports;
  return (
    TERMINAL_SUPPLY.ENERGY_TARGET +
    ((exported && exported[RESOURCE_ENERGY]) || 0)
  );
}

module.exports = {
  terminalEnergyTarget,
  band,
  allows,
  reserved,
  free,
  canReserve,
  remainingReserve,
  periodIncome,
  budgetState,
  taskBudgetCost,
  budgetAvailable,
  tryChargeTaskBudget,
  releaseTaskBudget,
  chargeTaskWithdrawal,
  chargeDirectWithdrawal,
  directionRemaining,
  budgetStatus,
  status,
  BANDS,
};
