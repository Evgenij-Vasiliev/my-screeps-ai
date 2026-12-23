const { LAB_BOOST } = require("./constants");

const LAB_INDEX_MISS = -1;

const BOOST_PER_PART = 30;

const BOOST_ENERGY_PER_PART = 20;

function resourceToPart() {
  const cached = global._boostPartOf;
  if (cached) return cached;

  const map = {};
  for (const partType in BOOSTS) {
    const resources = BOOSTS[partType];
    for (const resource in resources) map[resource] = partType;
  }
  global._boostPartOf = map;
  return map;
}

function heap() {
  if (!global._boostManager) {
    global._boostManager = { labIdx: {} };
  }
  return global._boostManager;
}

function mark(roomName, tag) {
  const metric = Memory.__boostMetric || (Memory.__boostMetric = {});
  if (metric[roomName] === tag) return;
  metric[roomName] = tag;
}

function policyBoostResources() {
  const list = [];
  const seen = {};
  const policy = LAB_BOOST.BOOST_POLICY || {};
  for (const role in policy) {
    const rows = policy[role];
    for (let i = 0; i < rows.length; i++) {
      const resource = rows[i].resource;
      if (resource && !seen[resource]) {
        seen[resource] = true;
        list.push(resource);
      }
    }
  }
  return list;
}

function sameList(a, b) {
  if (!Array.isArray(a) || a.length !== b.length) return false;
  for (let i = 0; i < b.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function getConfig(room) {
  const mem = room.memory;
  if (!mem) return null;

  const labs =
    mem.boostLabs && typeof mem.boostLabs === "object" ? mem.boostLabs : null;
  let labId =
    (labs && (labs.UO || labs.KH)) ||
    mem.boostLab ||
    LAB_BOOST.BOOST_LAB[room.name];
  if (!labId) return null;
  if (typeof labId === "object") labId = labId.KH || labId.UO;
  if (!labId) return null;

  let config = mem.boostConfig;
  if (!config) {
    config = { labId, boost: policyBoostResources() };
    mem.boostConfig = config;
  } else if (config.labId !== labId) {
    config.labId = labId;
  }

  if (labs) config.labs = labs;
  else if (config.labs) delete config.labs;

  const actual = policyBoostResources();
  if (!sameList(config.boost, actual)) {
    config.boost = actual;
  }

  return config;
}

function labForRow(roomState, config, row) {
  const resource = row && row.resource;
  let labId = null;
  if (config && config.labs && resource && config.labs[resource]) {
    labId = config.labs[resource];
  }
  if (!labId) labId = config && config.labId;
  if (!labId) return null;
  return findBoostLab(roomState, labId);
}

function findBoostLab(roomState, labId) {
  const labs = roomState.labs;
  if (!labs || labs.length === 0) return null;

  const h = heap();
  const cached = h.labIdx[roomState.roomName];
  if (cached !== undefined && cached !== LAB_INDEX_MISS) {
    const lab = labs[cached];
    if (lab && lab.id === labId) return lab;
  }

  for (let i = 0; i < labs.length; i++) {
    if (labs[i] && labs[i].id === labId) {
      h.labIdx[roomState.roomName] = i;
      return labs[i];
    }
  }

  h.labIdx[roomState.roomName] = LAB_INDEX_MISS;

  const fallback = Game.getObjectById(labId);
  if (fallback) return fallback;
  return null;
}

function labAmount(lab, resource) {
  return lab && lab.store ? lab.store[resource] || 0 : 0;
}

function available(roomState, room, lab, resource, includeStores, limit) {
  let total = labAmount(lab, resource);
  if (!includeStores) return total;

  const need = typeof limit === "number" && limit > 0 ? limit : 0;
  if (need > 0 && total >= need) return total;

  const storage = room.storage;
  if (storage) {
    total += storage.store[resource] || 0;
    if (need > 0 && total >= need) return total;
  }

  const terminal = room.terminal;
  if (terminal) {
    total += terminal.store[resource] || 0;
    if (need > 0 && total >= need) return total;
  }

  return (
    total + labsHolding(roomState, lab, resource, need > 0 ? need - total : 0)
  );
}

function labsHolding(roomState, boostLab, resource, limit) {
  const labs = roomState.labs;
  if (!labs || labs.length === 0) return 0;

  let total = 0;
  for (let i = 0; i < labs.length; i++) {
    const candidate = labs[i];
    if (!candidate || (boostLab && candidate.id === boostLab.id)) continue;
    total += candidate.store[resource] || 0;
    if (limit > 0 && total >= limit) break;
  }
  return total;
}

function storeWith(roomState, room, resource, skipLabId) {
  const storage = room.storage;
  if (storage && (storage.store[resource] || 0) > 0) return storage;
  const terminal = room.terminal;
  if (terminal && (terminal.store[resource] || 0) > 0) return terminal;

  const labs = roomState.labs;
  if (!labs || labs.length === 0) return null;
  for (let i = 0; i < labs.length; i++) {
    const candidate = labs[i];
    if (!candidate) continue;
    if (skipLabId && candidate.id === skipLabId) continue;
    if ((candidate.store[resource] || 0) > 0) return candidate;
  }
  return null;
}

function partsOfType(creep, resource) {
  const partType = resourceToPart()[resource];
  if (!partType) return 0;

  let total = 0;
  for (let i = 0; i < creep.body.length; i++) {
    if (creep.body[i].type === partType) total++;
  }
  return total;
}

function boostedParts(creep, resource) {
  let total = 0;
  for (let i = 0; i < creep.body.length; i++) {
    if (creep.body[i].boost === resource) total++;
  }
  return total;
}

function rowSatisfied(creep, row) {
  if (!row || !row.resource) return true;
  const have = boostedParts(creep, row.resource);
  if (have === 0) return false;
  return have >= Math.min(row.parts, partsOfType(creep, row.resource));
}

function selectBoost(roomState, creep, rows, room, config, inHome) {
  const labs = boostLabsOf(roomState, config, rows);
  if (labs.length === 0) return null;

  for (let i = 0; i < labs.length; i++) {
    const lab = labs[i];
    const labType = lab.mineralType;
    if (typeof labType !== "string" || !labType) continue;
    if (labAmount(lab, labType) < BOOST_PER_PART) continue;
    for (let j = 0; j < rows.length; j++) {
      const row = rows[j];
      if (!row || row.resource !== labType) continue;
      if (rowSatisfied(creep, row)) continue;
      if (row.remote && !inHome) continue;
      return { row, lab };
    }
  }

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row || !row.resource) continue;

    if (rowSatisfied(creep, row)) continue;
    if (row.remote && !inHome) continue;

    const lab = labForRow(roomState, config, row);
    if (!lab) continue;

    const stock = available(
      roomState,
      room,
      lab,
      row.resource,
      row.from === "room",
      row.minStock,
    );
    if (stock < row.minStock) continue;
    return { row, lab };
  }
  return null;
}

function boostLabsOf(roomState, config, rows) {
  const out = [];
  const seen = {};
  if (config && config.labs) {
    for (let i = 0; i < rows.length; i++) {
      const resource = rows[i] && rows[i].resource;
      const id = resource && config.labs[resource];
      if (!id || seen[id]) continue;
      const lab = findBoostLab(roomState, id);
      if (!lab) continue;
      seen[id] = true;
      out.push(lab);
    }
  }
  if (config && config.labId && !seen[config.labId]) {
    const lab = findBoostLab(roomState, config.labId);
    if (lab) out.push(lab);
  }
  return out;
}

function policySatisfied(creep, rows) {
  for (let i = 0; i < rows.length; i++) {
    if (!rowSatisfied(creep, rows[i])) return false;
  }
  return true;
}

function runDelivery(roomState, creep, room, lab, row) {
  let task = creep.memory.boostLab;
  if (task && task.resource !== row.resource) task = undefined;

  if (!task) {
    const source = storeWith(roomState, room, row.resource, lab.id);
    if (!source) return false;
    task = creep.memory.boostLab = {
      labId: lab.id,
      resource: row.resource,
      parts: row.parts,
      sourceId: source.id,
    };
  }

  if (creep.store.getUsedCapacity(row.resource) === 0) {
    const source =
      Game.getObjectById(task.sourceId) ||
      storeWith(roomState, room, row.resource, lab.id);
    if (!source) {
      delete creep.memory.boostLab;
      return false;
    }
    if (!creep.pos.isNearTo(source)) {
      creep.travelTo(source);
      return true;
    }
    const free = creep.store.getFreeCapacity(row.resource);
    const stock = source.store[row.resource] || 0;
    const amount = Math.min(row.parts * BOOST_PER_PART, free, stock);
    if (amount <= 0) return false;

    const result = creep.withdraw(source, row.resource, amount);
    if (result === OK) return true;
    delete creep.memory.boostLab;
    return false;
  }

  if (!creep.pos.isNearTo(lab)) {
    creep.travelTo(lab);
    return true;
  }

  const result = creep.transfer(lab, row.resource);
  if (result === OK) {
    delete creep.memory.boostLab;
    return true;
  }

  if (result !== ERR_NOT_IN_RANGE) {
    dropCarriedBoost(creep, row.resource);
    delete creep.memory.boostLab;
    delete creep.memory.boostTask;
    delete creep.memory.boostSince;
    creep.memory.boostWait = Game.time + LAB_BOOST.ABANDON_RETRY;
    return false;
  }

  return true;
}

function dropCarriedBoost(creep, resource) {
  if (!resource || !creep.store || typeof creep.drop !== "function")
    return false;
  if (creep.store.getUsedCapacity(resource) <= 0) return false;
  creep.drop(resource);
  return true;
}

function runBoost(roomState, creep, room, lab, row, cap) {
  const task = creep.memory.boostTask;
  if (task && (task.resource !== row.resource || task.labId !== lab.id)) {
    delete creep.memory.boostTask;
    return true;
  }

  if (!creep.memory.boostTask) {
    creep.memory.boostTask = {
      labId: lab.id,
      resource: row.resource,
      parts: row.parts,
    };
  }

  const amount = labAmount(lab, row.resource);
  if (amount < cap * BOOST_PER_PART) {
    const labType = lab.mineralType;
    if (
      typeof labType === "string" &&
      labType &&
      labType !== row.resource &&
      labAmount(lab, labType) > 0
    ) {
      dropCarriedBoost(creep, row.resource);
      delete creep.memory.boostTask;
      delete creep.memory.boostLab;
      delete creep.memory.boostSince;
      creep.memory.boostWait = Game.time + LAB_BOOST.RETRY_INTERVAL;
      mark(room.name, "лаба занята " + labType);
      return false;
    }

    if (row.from === "room" && runDelivery(roomState, creep, room, lab, row))
      return true;
    if (amount === 0) {
      delete creep.memory.boostTask;
      return false;
    }
  }

  const partsPaid = Math.min(
    Math.floor((lab.store[RESOURCE_ENERGY] || 0) / BOOST_ENERGY_PER_PART),
    Math.floor(amount / BOOST_PER_PART),
  );
  if (partsPaid < 1) {
    dropCarriedBoost(creep, row.resource);
    delete creep.memory.boostTask;
    delete creep.memory.boostLab;
    delete creep.memory.boostSince;
    creep.memory.boostWait = Game.time + LAB_BOOST.RETRY_INTERVAL;
    mark(room.name, "нет оплаты части " + row.resource);
    return false;
  }

  if (!creep.pos.isNearTo(lab)) {
    creep.travelTo(lab);
    return true;
  }

  const result = lab.boostCreep(creep, cap);
  switch (result) {
    case OK:
      delete creep.memory.boostTask;
      delete creep.memory.boostLab;
      delete creep.memory.boostSince;
      mark(room.name, "boosted " + row.resource);
      return true;
    case ERR_NOT_ENOUGH_RESOURCES:
      delete creep.memory.boostTask;
      delete creep.memory.boostSince;
      mark(room.name, "partial " + row.resource);
      return true;
    case ERR_TIRED:
      return true;
    case ERR_NOT_IN_RANGE:
      creep.travelTo(lab);
      return true;
    case ERR_INVALID_ARGS:
      if (lab.mineralType && lab.mineralType !== row.resource) {
        mark(room.name, "ждём очистки лабы");
        return true;
      }
      delete creep.memory.boostTask;
      delete creep.memory.boostLab;
      return true;
    case ERR_RCL_NOT_ENOUGH:
      dropCarriedBoost(creep, row.resource);
      delete creep.memory.boostTask;
      delete creep.memory.boostLab;
      delete creep.memory.boostSince;
      creep.memory.boostWait = Game.time + LAB_BOOST.ABANDON_RETRY;
      mark(room.name, "лаба неактивна: уровень контроллера");
      return false;
    case ERR_FULL:
    case ERR_NOT_OWNER:
    default:
      delete creep.memory.boostTask;
      return true;
  }
}

function run(roomState, creep) {
  if (!LAB_BOOST.ENABLED) return false;
  if (!creep || !creep.my || creep.spawning) return false;
  if (Memory[LAB_BOOST.OFF_FLAG]) return false;

  const creepMemory = creep.memory;
  const policy = LAB_BOOST.BOOST_POLICY[creepMemory.role];
  if (!policy || policy.length === 0) return false;

  const room = roomState.room;
  if (!room) return false;

  if (
    typeof room.energyAvailable === "number" &&
    typeof room.energyCapacityAvailable === "number" &&
    room.energyCapacityAvailable > 0 &&
    room.energyAvailable <
      room.energyCapacityAvailable * LAB_BOOST.ENERGY_PAUSE_RATIO
  ) {
    if (
      creepMemory.boostTask ||
      creepMemory.boostLab ||
      typeof creepMemory.boostSince === "number"
    ) {
      dropCarriedBoost(
        creep,
        (creepMemory.boostLab && creepMemory.boostLab.resource) ||
          (creepMemory.boostTask && creepMemory.boostTask.resource),
      );
      delete creepMemory.boostTask;
      delete creepMemory.boostLab;
      delete creepMemory.boostSince;
    }
    return false;
  }

  const pending =
    creepMemory.boostTask ||
    (creepMemory.boostLab && creepMemory.boostLab.labId);

  if (pending) {
    const since = creepMemory.boostSince;
    if (typeof since !== "number") {
      creepMemory.boostSince = Game.time;
    } else if (Game.time - since > LAB_BOOST.MAX_BUSY_TICKS) {
      dropCarriedBoost(
        creep,
        (creepMemory.boostLab && creepMemory.boostLab.resource) ||
          (creepMemory.boostTask && creepMemory.boostTask.resource),
      );
      delete creepMemory.boostTask;
      delete creepMemory.boostLab;
      delete creepMemory.boostSince;
      creepMemory.boostWait = Game.time + LAB_BOOST.ABANDON_RETRY;
      mark(room.name, "boost abandoned");
      return false;
    }

    const config = getConfig(room);
    if (!config) return false;

    const pendingResource =
      (creepMemory.boostTask && creepMemory.boostTask.resource) ||
      (creepMemory.boostLab && creepMemory.boostLab.resource);
    const pendingLabId =
      (pendingResource && config.labs && config.labs[pendingResource]) ||
      config.labId;
    const lab = findBoostLab(roomState, pendingLabId);
    if (!lab) return false;

    const labType = lab.mineralType;
    if (
      typeof labType === "string" &&
      labType &&
      pendingResource &&
      pendingResource !== labType &&
      labAmount(lab, labType) > 0
    ) {
      dropCarriedBoost(creep, pendingResource);
      delete creepMemory.boostTask;
      delete creepMemory.boostLab;
      delete creepMemory.boostSince;
      creepMemory.boostWait = Game.time + LAB_BOOST.ABANDON_RETRY;
      mark(room.name, "лаба занята " + labType);
      return false;
    }

    const inHome = creep.room.name === room.name;
    let picked = selectBoost(roomState, creep, policy, room, config, inHome);
    let row = picked && picked.row;
    let boostLab = picked && picked.lab;

    if (!row) {
      const carried = creepMemory.boostLab && creepMemory.boostLab.resource;
      if (carried && creep.store.getUsedCapacity(carried) > 0) {
        row = {
          resource: carried,
          parts: creepMemory.boostLab.parts,
          from: "room",
        };
        boostLab = Game.getObjectById(creepMemory.boostLab.labId);
      }
    }

    if (!row) {
      dropCarriedBoost(
        creep,
        (creepMemory.boostLab && creepMemory.boostLab.resource) ||
          (creepMemory.boostTask && creepMemory.boostTask.resource),
      );
      delete creepMemory.boostTask;
      delete creepMemory.boostLab;
      delete creepMemory.boostSince;
      return false;
    }

    const cap = Math.min(
      row.parts,
      partsOfType(creep, row.resource) - boostedParts(creep, row.resource),
    );
    if (cap <= 0) {
      dropCarriedBoost(
        creep,
        (creepMemory.boostLab && creepMemory.boostLab.resource) ||
          (creepMemory.boostTask && creepMemory.boostTask.resource),
      );
      delete creepMemory.boostTask;
      delete creepMemory.boostLab;
      delete creepMemory.boostSince;
      return false;
    }
    if (!boostLab) {
      dropCarriedBoost(creep, row.resource);
      delete creepMemory.boostTask;
      delete creepMemory.boostLab;
      delete creepMemory.boostSince;
      return false;
    }
    return runBoost(roomState, creep, room, boostLab, row, cap);
  }

  if (creep.room.name !== room.name) return false;

  const waitUntil = creepMemory.boostWait;
  if (waitUntil && Game.time < waitUntil) return false;

  const config = getConfig(room);
  if (!config) return false;

  const picked = selectBoost(roomState, creep, policy, room, config, true);
  if (!picked) {
    creepMemory.boostWait = Game.time + LAB_BOOST.RETRY_INTERVAL;
    mark(
      room.name,
      policySatisfied(creep, policy) ? "бусты выданы" : "no stock",
    );
    return false;
  }

  const row = picked.row;
  const lab = picked.lab;
  if (!row || !lab) return false;

  const cap = Math.min(
    row.parts,
    partsOfType(creep, row.resource) - boostedParts(creep, row.resource),
  );
  if (cap <= 0) return false;

  delete creepMemory.boostWait;
  creepMemory.boostSince = Game.time;
  mark(room.name, "need " + row.resource);
  return runBoost(roomState, creep, room, lab, row, cap);
}

module.exports = {
  run,
  getConfig,
  findBoostLab,
  partsOfType,
  boostedParts,
  rowSatisfied,
  available,
  BOOST_PER_PART,
};
