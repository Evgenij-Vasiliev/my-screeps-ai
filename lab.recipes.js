
const { LAB_PLAN, LAB_BINDING, LAB_BOOST, LAB_PRIORITY } = require("./constants");

const SLOT_KEYS = ["labs", "labs2", "labs3", "labs4", "labs5"];

const LAB_SLOTS = ["lab1", "lab2", "reactor"];

const IDLE_RESUME_TICKS = 100;

function heap() {
  const cache = global._labPlan;
  if (!cache || cache.tick !== Game.time) {
    return (global._labPlan = { tick: Game.time, rooms: {} });
  }
  return cache;
}

function roomEntry(room) {
  const h = heap();
  let entry = h.rooms[room.name];
  if (!entry) entry = h.rooms[room.name] = { byId: {}, synced: false };
  return entry;
}


function labById(room, id) {
  if (!id) return null;
  const byId = roomEntry(room).byId;
  let lab = byId[id];
  if (lab === undefined) {
    lab = Game.getObjectById(id) || null;
    byId[id] = lab;
  }
  return lab;
}

function stockOf(room, reactor, product) {
  if (!product) return 0;
  let total = 0;
  if (reactor) total += reactor.store[product] || 0;
  const storage = room.storage;
  if (storage) total += storage.store[product] || 0;
  const terminal = room.terminal;
  if (terminal) total += terminal.store[product] || 0;
  return total;
}

function selectRecipe(params) {
  const { active, highA, highB, stock } = params;

  const lowA = typeof params.lowA === "number" ? params.lowA : highA;
  const lowB = typeof params.lowB === "number" ? params.lowB : highB;
  const canRun =
    typeof params.canRun === "function" ? params.canRun : () => true;

  const stockA = stock("A") || 0;
  const stockB = stock("B") || 0;
  const fullA = stockA >= highA;
  const fullB = stockB >= highB;

  if (active === "A" && !fullA && canRun("A")) return "A";
  if (active === "B" && !fullB && canRun("B")) return "B";

  if (active === "A" && !fullB && canRun("B")) return "B";
  if (active === "B" && !fullA && canRun("A")) return "A";

  if (stockA < lowA && canRun("A")) return "A";
  if (stockB < lowB && canRun("B")) return "B";

  const idleTicks = typeof params.idleTicks === "number" ? params.idleTicks : 0;
  if (idleTicks >= IDLE_RESUME_TICKS) {
    if (stockA < highA && canRun("A")) return "A";
    if (stockB < highB && canRun("B")) return "B";
  }

  return null;
}

function plannedSlot(roomName, key) {
  const plan = LAB_PLAN[roomName];
  if (!plan) return null;
  return plan[key] || null;
}

function tripleSlotOf(mem, labId) {
  if (!labId) return null;
  for (let i = 0; i < SLOT_KEYS.length; i++) {
    const key = SLOT_KEYS[i];
    const config = mem[key];
    if (!config) continue;
    for (let j = 0; j < LAB_SLOTS.length; j++) {
      if (config[LAB_SLOTS[j]] === labId) return { key, slot: LAB_SLOTS[j] };
    }
  }
  return null;
}

function findBoostLab(room, mem) {
  const free = (candidate) => {
    if (!candidate) return false;
    if (candidate.room && candidate.room.name !== room.name) return false;
    return !tripleSlotOf(mem, candidate.id);
  };

  for (let j = 0; j < LAB_SLOTS.length; j++) {
    const slot = LAB_SLOTS[j];
    for (let i = 0; i < SLOT_KEYS.length; i++) {
      const planned = plannedSlot(room.name, SLOT_KEYS[i]);
      if (!planned) continue;
      const config = mem[SLOT_KEYS[i]];
      if (!config) continue;
      const lab = labById(room, config[slot]);
      if (free(lab)) return lab;
    }
  }

  for (let i = 0; i < SLOT_KEYS.length; i++) {
    const config = mem[SLOT_KEYS[i]];
    if (!config) continue;
    for (let j = 0; j < LAB_SLOTS.length; j++) {
      const lab = labById(room, config[LAB_SLOTS[j]]);
      if (free(lab)) return lab;
    }
  }
  return null;
}

function ensureTriples(room) {
  if (!room || !room.name) return null;
  const entry = roomEntry(room);
  if (entry.bindingChecked) return entry.bindingFixed || null;
  entry.bindingChecked = true;

  const table = LAB_BINDING[room.name];
  const mem = room.memory;
  if (!table || !mem) return null;

  const fixed = [];
  const used =  ({});

  for (let i = 0; i < SLOT_KEYS.length; i++) {
    const key = SLOT_KEYS[i];
    const coords = table[key];
    if (!coords) continue;

    const config = mem[key];
    if (config && config.lab1 && config.lab2 && config.reactor) {
      let ok = true;
      for (let j = 0; j < LAB_SLOTS.length; j++) {
        const id = config[LAB_SLOTS[j]];
        if (used[id] || !matchesCoords(labById(room, id), coords[j])) {
          ok = false;
          break;
        }
      }
      if (ok) {
        for (let j = 0; j < LAB_SLOTS.length; j++)
          used[config[LAB_SLOTS[j]]] = key;
        continue;
      }
    }

    const ids = resolveByCoords(room, coords);
    if (!ids) continue;

    const target = config || (mem[key] = {});
    for (let j = 0; j < LAB_SLOTS.length; j++) target[LAB_SLOTS[j]] = ids[j];
    for (let j = 0; j < LAB_SLOTS.length; j++) used[ids[j]] = key;
    fixed.push(key);
    console.log(
      `[LabRecipes] ${room.name}.${key}: привязка троек ${config ? "исправлена" : "создана"} по координатам LAB_BINDING`,
    );
  }

  entry.bindingFixed = fixed.length ? fixed : null;
  return entry.bindingFixed;
}

function matchesCoords(lab, coords) {
  if (!lab || !lab.pos || !coords) return false;
  return lab.pos.x === coords[0] && lab.pos.y === coords[1];
}

function resolveByCoords(room, coords) {
  const entry = roomEntry(room);
  let byPos = entry.labPos;
  if (!byPos) {
    if (typeof room.find !== "function") return null;
    byPos = entry.labPos = {};
    const labs = room.find(FIND_MY_STRUCTURES, {
      filter: (s) => s.structureType === STRUCTURE_LAB,
    });
    for (let i = 0; i < labs.length; i++) {
      const lab = labs[i];
      if (!lab || !lab.pos) continue;
      byPos[lab.pos.x + "," + lab.pos.y] = lab;
    }
  }

  const ids = [];
  for (let j = 0; j < LAB_SLOTS.length; j++) {
    const lab = byPos[coords[j][0] + "," + coords[j][1]];
    if (!lab) return null;
    ids.push(lab.id);
  }
  return ids;
}

function ensureBoostLab(room) {
  if (!room || !room.name) return null;
  const entry = roomEntry(room);
  if (entry.boostChecked) {
    const mem = room.memory;
    return mem && mem.boostLabs ? mem.boostLabs : null;
  }
  entry.boostChecked = true;

  const mem = room.memory;
  if (!mem) return null;

  const configured = LAB_BOOST.BOOST_LAB[room.name];
  if (!configured) return null;

  let labs = mem.boostLabs;
  if (!labs || typeof labs !== "object") {
    labs = mem.boostLabs = {};
  }

  const plan = LAB_PLAN[room.name];
  if (plan) {
    let ready = true;
    for (let i = 0; i < SLOT_KEYS.length; i++) {
      if (plan[SLOT_KEYS[i]] && !mem[SLOT_KEYS[i]]) ready = false;
    }
    if (!ready) return labs;
  }

  for (const resource in configured) {
    const id = configured[resource];
    if (typeof id !== "string" || !id) continue;
    if (labs[resource]) continue;

    let lab = labById(room, id);
    if (lab && tripleSlotOf(mem, id)) {
      const alt = pickFreeLab(room, mem, labs);
      if (alt) {
        console.log(
          `[LabRecipes] ${room.name}: буст-лаба ${resource} — ${id} занята тройкой, ` +
            `взята свободная ${alt.id}`,
        );
        labs[resource] = alt.id;
      } else {
        console.log(
          `[LabRecipes] ${room.name}: буст-лаба ${resource} НЕ назначена — ` +
            `свободных лабораторий нет (${id} занята тройкой)`,
        );
      }
      continue;
    }
    if (!lab) continue;
    labs[resource] = id;
  }

  return labs;
}

function pickFreeLab(room, mem, taken) {
  const labs = room.find(FIND_MY_STRUCTURES, {
    filter: (s) => s.structureType === STRUCTURE_LAB,
  });
  let best = null;
  for (let i = 0; i < labs.length; i++) {
    const lab = labs[i];
    if (!lab) continue;
    if (tripleSlotOf(mem, lab.id)) continue;
    let busy = false;
    for (const r in taken) {
      if (taken[r] === lab.id) {
        busy = true;
        break;
      }
    }
    if (busy) continue;
    if (!best || lab.pos.y < best.pos.y || (lab.pos.y === best.pos.y && lab.pos.x < best.pos.x)) {
      best = lab;
    }
  }
  return best;
}

function findBoostLabId(room, mem, configured) {
  const lab = labById(room, configured);
  if (lab && !tripleSlotOf(mem, configured)) return configured;
  const fallback = findBoostLab(room, mem);
  return fallback ? fallback.id : null;
}

function planUpToDate(config, planned) {
  return (
    !!config.recipeA &&
    !!config.recipeB &&
    config.recipeA.reagent1 === planned.recipeA.reagent1 &&
    config.recipeA.reagent2 === planned.recipeA.reagent2 &&
    config.recipeA.product === planned.recipeA.product &&
    config.recipeB.reagent1 === planned.recipeB.reagent1 &&
    config.recipeB.reagent2 === planned.recipeB.reagent2 &&
    config.recipeB.product === planned.recipeB.product &&
    config.lowA === planned.lowA &&
    config.highA === planned.highA &&
    config.lowB === planned.lowB &&
    config.highB === planned.highB
  );
}

function reactionAmount() {
  return typeof LAB_REACTION_AMOUNT === "number" ? LAB_REACTION_AMOUNT : 5;
}

function reactionReady(room, config, slot) {
  const recipe = slot === "B" ? config.recipeB : config.recipeA;
  if (!recipe) return false;
  const need = reactionAmount();
  const lab1 = labById(room, config.lab1);
  const lab2 = labById(room, config.lab2);
  if (!lab1 || !lab2) return false;
  return (
    (lab1.store[recipe.reagent1] || 0) >= need &&
    (lab2.store[recipe.reagent2] || 0) >= need
  );
}

function applyPlan(room, key, config, planned) {
  const fresh = planUpToDate(config, planned);

  if (!fresh) {
    config.recipeA = {
      reagent1: planned.recipeA.reagent1,
      reagent2: planned.recipeA.reagent2,
      product: planned.recipeA.product,
    };
    config.recipeB = {
      reagent1: planned.recipeB.reagent1,
      reagent2: planned.recipeB.reagent2,
      product: planned.recipeB.product,
    };
    config.lowA = planned.lowA;
    config.highA = planned.highA;
    config.lowB = planned.lowB;
    config.highB = planned.highB;
    config.active = undefined;
    config.paused = false;
  }

  const wasPaused = config.paused === true;
  const prior =
    wasPaused || !fresh
      ? wasPaused
        ? null
        : undefined
      : config.active === "A" || config.active === "B"
        ? config.active
        : undefined;

  const idleTicks =
    wasPaused && typeof config.pausedTick === "number"
      ? Game.time - config.pausedTick
      : 0;

  const reactor = labById(room, config.reactor);
  const stockOfSlot = (s) =>
    stockOf(
      room,
      reactor,
      s === "B" ? config.recipeB.product : config.recipeA.product,
    );
  const stockA = stockOfSlot("A");
  const stockB = stockOfSlot("B");
  const stock = (s) => (s === "B" ? stockB : stockA);

  const slot = selectRecipe({
    active: prior === null ? undefined : prior,
    lowA: config.lowA,
    highA: config.highA,
    lowB: config.lowB,
    highB: config.highB,
    stock,
    idleTicks,
    canRun: (s) => reactionReady(room, config, s),
  });

  const intended =
    selectRecipe({
      active: prior === null ? undefined : prior,
      lowA: config.lowA,
      highA: config.highA,
      lowB: config.lowB,
      highB: config.highB,
      stock,
      idleTicks,
      canRun: () => true,
    }) ||
    (stockA < config.lowA ? "A" : stockB < config.lowB ? "B" : "A");

  const intendedRecipe =
    intended === "B" ? config.recipeB : config.recipeA;
  const projectionChanged =
    !config.reagent1 ||
    !config.reagent2 ||
    !config.product ||
    config.reagent1 !== intendedRecipe.reagent1 ||
    config.reagent2 !== intendedRecipe.reagent2 ||
    config.product !== intendedRecipe.product;

  if (!fresh || slot !== prior || projectionChanged) {
    config.reagent1 = intendedRecipe.reagent1;
    config.reagent2 = intendedRecipe.reagent2;
    config.product = intendedRecipe.product;

    if (slot === null) {
      config.paused = true;
      if (typeof config.pausedTick !== "number") config.pausedTick = Game.time;
      config.active = undefined;
    } else {
      config.paused = false;
      delete config.pausedTick;
      config.active = slot;
    }

    const mem = Memory.rooms && Memory.rooms[room.name];
    if (mem && mem[key] !== config) mem[key] = config;
  }

  if (config.paused === true && typeof config.pausedTick !== "number") {
    config.pausedTick = Game.time;
  }

  return config;
}

function sync(room) {
  const entry = roomEntry(room);
  if (entry.synced) return entry.list || [];

  const plan = LAB_PLAN[room.name];
  const mem = room.memory;
  const list = [];

  if (plan && mem) {
    for (let i = 0; i < SLOT_KEYS.length; i++) {
      const key = SLOT_KEYS[i];
      const planned = plan[key];
      if (!planned) continue;

      const config = mem[key];
      if (!config) continue;
      if (!config.lab1 || !config.lab2 || !config.reactor) continue;

      applyPlan(room, key, config, planned);

      const recipe = config.active === "B" ? config.recipeB : config.recipeA;
      if (recipe)
        list.push({
          key,
          config,
          recipe,
          paused: config.paused === true,
        });
    }
  }

  entry.list = list;
  entry.synced = true;
  return list;
}

function isFinalHub(roomName) {
  const plan = LAB_PLAN[roomName];
  if (!plan) return false;
  const marker = LAB_PRIORITY.PRODUCT_MARKER;
  for (let i = 0; i < SLOT_KEYS.length; i++) {
    const triple = plan[SLOT_KEYS[i]];
    if (!triple) continue;
    if (triple.recipeA && String(triple.recipeA.product).indexOf(marker) === 0)
      return true;
    if (triple.recipeB && String(triple.recipeB.product).indexOf(marker) === 0)
      return true;
  }
  return false;
}

function priorityCompounds() {
  let cached = global._labPriorityCompounds;
  if (cached && cached.tick === Game.time) return cached.map;

  const map =  ({});
  const marker = LAB_PRIORITY.PRODUCT_MARKER;
  for (const roomName in LAB_PLAN) {
    const plan = LAB_PLAN[roomName];
    for (let i = 0; i < SLOT_KEYS.length; i++) {
      const triple = plan[SLOT_KEYS[i]];
      if (!triple) continue;
      const recipes = [triple.recipeA, triple.recipeB];
      for (let j = 0; j < recipes.length; j++) {
        const recipe = recipes[j];
        if (!recipe) continue;
        if (String(recipe.product).indexOf(marker) !== 0) continue;
        if (recipe.reagent1) map[recipe.reagent1] = true;
        if (recipe.reagent2) map[recipe.reagent2] = true;
      }
    }
  }

  global._labPriorityCompounds = { tick: Game.time, map };
  return map;
}

function roomConsumesReagent(roomName, resourceType) {
  const plan = LAB_PLAN[roomName];
  if (!plan) return false;
  const mem = Memory.rooms && Memory.rooms[roomName];

  for (let i = 0; i < SLOT_KEYS.length; i++) {
    const key = SLOT_KEYS[i];
    const triple = plan[key];
    if (!triple) continue;

    const config = mem && mem[key] ? mem[key] : null;
    const items =
      config && config.active
        ? [config.active === "B" ? config.recipeB : config.recipeA]
        : [triple.recipeA, triple.recipeB];

    for (let j = 0; j < items.length; j++) {
      const item = items[j];
      if (!item) continue;
      if (item.reagent1 === resourceType || item.reagent2 === resourceType)
        return true;
    }
  }
  return false;
}

function priorityLevel(roomName, resourceType, have) {
  const plan = LAB_PLAN[roomName];
  if (!plan) return 0;

  if (isFinalHub(roomName)) {
    if (!priorityCompounds()[resourceType]) {
      return roomConsumesReagent(roomName, resourceType) ? 1 : 0;
    }

    let low = 0;
    for (let i = 0; i < SLOT_KEYS.length; i++) {
      const triple = plan[SLOT_KEYS[i]];
      if (!triple) continue;
      const pairs = [
        [triple.recipeA, triple.lowA],
        [triple.recipeB, triple.lowB],
      ];
      for (let j = 0; j < pairs.length; j++) {
        const recipe = pairs[j][0];
        if (!recipe) continue;
        if (recipe.reagent1 !== resourceType && recipe.reagent2 !== resourceType)
          continue;
        const candidate = pairs[j][1];
        if (typeof candidate !== "number") continue;
        if (low === 0 || candidate < low) low = candidate;
      }
    }

    if (low > 0 && have < low) return 3;
    return 2;
  }

  if (!roomConsumesReagent(roomName, resourceType)) return 0;
  return 1;
}

function consumerRooms(resourceType) {
  const rooms = [];
  const seen =  ({});

  const add = (name) => {
    if (!seen[name]) {
      seen[name] = true;
      rooms.push(name);
    }
  };

  const planRooms = Object.keys(LAB_PLAN);

  for (let r = 0; r < planRooms.length; r++) {
    const roomName = planRooms[r];
    if (!LAB_PLAN[roomName]) continue;
    const tripleConfigs = [];
    for (let i = 0; i < SLOT_KEYS.length; i++) {
      const triple = LAB_PLAN[roomName][SLOT_KEYS[i]];
      if (!triple) continue;
      const mem = Memory.rooms && Memory.rooms[roomName];
      tripleConfigs.push(mem && mem[SLOT_KEYS[i]] ? mem[SLOT_KEYS[i]] : triple);
    }

    for (let i = 0; i < tripleConfigs.length; i++) {
      const config = tripleConfigs[i];
      const items = config.active
        ? [config.active === "B" ? config.recipeB : config.recipeA]
        : [config.recipeA, config.recipeB];
      for (let j = 0; j < items.length; j++) {
        const item = items[j];
        if (!item) continue;
        if (item.reagent1 === resourceType || item.reagent2 === resourceType) {
          add(roomName);
          break;
        }
      }
    }
  }

  return rooms;
}

function requiredReagents() {
  let cached = global._labRequiredReagents;
  if (cached && cached.tick === Game.time) return cached.map;

  const map = {};
  for (const roomName in LAB_PLAN) {
    const plan = LAB_PLAN[roomName];
    for (let i = 0; i < SLOT_KEYS.length; i++) {
      const triple = plan[SLOT_KEYS[i]];
      if (!triple) continue;

      const perTriple = {};
      const pairs = [
        [
          triple.recipeA,
          typeof triple.lowA === "number" ? triple.lowA : 0,
        ],
        [
          triple.recipeB,
          typeof triple.lowB === "number" ? triple.lowB : 0,
        ],
      ];
      for (let j = 0; j < pairs.length; j++) {
        const recipe = pairs[j][0];
        const low = pairs[j][1];
        if (!recipe) continue;
        const add = ( res) => {
          if (!res) return;
          if (!(res in perTriple) || low > perTriple[res]) perTriple[res] = low;
        };
        add(recipe.reagent1);
        add(recipe.reagent2);
      }

      for (const res in perTriple) {
        if (!map[res]) map[res] = { low: 0, rooms: [] };
        map[res].low += perTriple[res];
        if (map[res].rooms.indexOf(roomName) === -1)
          map[res].rooms.push(roomName);
      }
    }
  }

  global._labRequiredReagents = { tick: Game.time, map };
  return map;
}

module.exports = {
  SLOT_KEYS,
  IDLE_RESUME_TICKS,
  sync,
  selectRecipe,
  stockOf,
  planUpToDate,
  labById,
  ensureBoostLab,
  ensureTriples,
  reactionReady,
  reactionAmount,
  isFinalHub,
  priorityLevel,
  priorityCompounds,
  consumerRooms,
  requiredReagents,
};
