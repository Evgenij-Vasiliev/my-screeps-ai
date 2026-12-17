const { TERMINAL_SUPPLY } = require("./constants");

const DEFAULT_ORDER = [
  "fillSpawnsExtensions",
  "fillTowers",
  "fillTerminalEnergy",
  "buildStructures",
  "repairStructures",
  "upgradeController",
];

const TOWER_MIN_FREE = 100;
const REPAIR_BELOW = 0.9;
const RAMPART_REPAIR_BELOW_HITS = 50000;

function setIdle(creep, reason) {
  const g = global.__idle || (global.__idle = {});
  if (reason === null) {
    if (g[creep.name] !== undefined) delete g[creep.name];
  } else {
    g[creep.name] = reason;
  }
}

function live(item) {
  if (!item) return null;
  if (item.pos) return item;
  return item.id ? Game.getObjectById(item.id) : null;
}

function nearest(creep, lists, accept) {
  let best = null;
  let bestRange = Infinity;
  for (let l = 0; l < lists.length; l++) {
    const list = lists[l];
    if (!list) continue;
    for (let i = 0; i < list.length; i++) {
      const s = live(list[i]);
      if (!s || !accept(s)) continue;
      const r = creep.pos.getRangeTo(s);
      if (r < bestRange) {
        bestRange = r;
        best = s;
      }
    }
  }
  return best;
}

function hasFree(s) {
  return s.store && s.store.getFreeCapacity(RESOURCE_ENERGY) > 0;
}

const TASKS = {
  fillSpawnsExtensions: {
    range: 1,
    pick: (creep, rs) => nearest(creep, [rs.spawns, rs.extensions], hasFree),
    act: (creep, target) => creep.transfer(target, RESOURCE_ENERGY),
  },

  fillTowers: {
    range: 1,
    pick: (creep, rs) =>
      nearest(
        creep,
        [rs.towers],
        s => s.store.getFreeCapacity(RESOURCE_ENERGY) >= TOWER_MIN_FREE,
      ),
    act: (creep, target) => creep.transfer(target, RESOURCE_ENERGY),
  },

  fillTerminalEnergy: {
    range: 1,
    pick: (creep, rs) => {
      const t = rs.terminal;
      if (!t || !hasFree(t)) return null;
      return t.store[RESOURCE_ENERGY] < TERMINAL_SUPPLY.ENERGY_TARGET ? t : null;
    },
    act: (creep, target) =>
      creep.transfer(
        target,
        RESOURCE_ENERGY,
        Math.max(
          1,
          Math.min(
            creep.store[RESOURCE_ENERGY],
            TERMINAL_SUPPLY.ENERGY_TARGET - target.store[RESOURCE_ENERGY],
          ),
        ),
      ),
  },

  buildStructures: {
    range: 3,
    pick: (creep, rs) => nearest(creep, [rs.constructionSites], () => true),
    act: (creep, target) => creep.build(target),
  },

  repairStructures: {
    range: 3,
    pick: (creep, rs) => {
      const list = rs.damagedStructures;
      if (!list) return null;
      let best = null;
      let bestRatio = REPAIR_BELOW;
      for (let i = 0; i < list.length; i++) {
        const s = live(list[i]);
        if (!s || typeof s.hits !== "number" || s.hits >= s.hitsMax) continue;
        if (s.structureType === STRUCTURE_WALL) continue;
        if (
          s.structureType === STRUCTURE_RAMPART &&
          s.hits >= RAMPART_REPAIR_BELOW_HITS
        ) {
          continue;
        }
        const ratio = s.hits / s.hitsMax;
        if (ratio < bestRatio) {
          bestRatio = ratio;
          best = s;
        }
      }
      return best;
    },
    act: (creep, target) => creep.repair(target),
  },

  upgradeController: {
    range: 3,
    pick: (creep, rs) => (rs.controller && rs.controller.my ? rs.controller : null),
    act: (creep, target) => creep.upgradeController(target),
  },
};

function taskList(creep) {
  const t = creep.memory.tasks;
  return Array.isArray(t) ? t : DEFAULT_ORDER;
}

function plan(creep, rs) {
  const names = taskList(creep);
  for (let i = 0; i < names.length; i++) {
    const task = TASKS[names[i]];
    if (!task) continue;
    const target = task.pick(creep, rs);
    if (target) return { name: names[i], task, target };
  }
  return null;
}

function refill(creep, rs) {
  const storage = rs.storage;
  const terminal = rs.terminal;
  let source = null;
  if (storage && storage.store[RESOURCE_ENERGY] > 0) source = storage;
  else if (terminal && terminal.store[RESOURCE_ENERGY] > 0) source = terminal;
  if (!source) {
    setIdle(creep, "нет энергии в складе и терминале");
    return;
  }
  const result = creep.withdraw(source, RESOURCE_ENERGY);
  if (result === ERR_NOT_IN_RANGE) creep.travelTo(source, { range: 1 });
  else if (result !== OK && result !== ERR_BUSY) {
    setIdle(creep, "withdraw вернул " + result);
    return;
  }
  setIdle(creep, null);
}

module.exports = {
  TASKS,
  DEFAULT_ORDER,
  run: function (creep, roomState) {
    if (creep.spawning) return;

    const energy = creep.store[RESOURCE_ENERGY];
    let working = creep.memory.working === true;
    if (working && energy === 0) working = false;
    else if (!working && creep.store.getFreeCapacity() === 0) working = true;
    if (creep.memory.working !== working) creep.memory.working = working;

    const next = plan(creep, roomState);
    if (!next) {
      setIdle(creep, "нет целей для задач " + JSON.stringify(taskList(creep)));
      return;
    }

    if (!working) {
      refill(creep, roomState);
      return;
    }

    const result = next.task.act(creep, next.target);
    if (result === ERR_NOT_IN_RANGE) {
      creep.travelTo(next.target, { range: next.task.range });
      setIdle(creep, null);
    } else if (result === OK) {
      setIdle(creep, null);
    } else {
      setIdle(creep, next.name + ": код " + result);
    }
  },
};
