const { TERMINAL_SUPPLY, MARKET } = require("./constants");
const loadShed = require("loadShed");
const systems = require("systems");
const energyPolicy = require("./energy.policy");

function getOrders(type, resourceType) {
  const tick = Game.time;

  if (!global.__marketOrders || global.__marketOrders.tick !== tick) {
    global.__marketOrders = { tick, byKey: {} };
  }

  const key = type + "|" + resourceType;
  const cached = global.__marketOrders.byKey[key];
  if (cached !== undefined) return cached;

  const orders = Game.market.getAllOrders({ type, resourceType });
  global.__marketOrders.byKey[key] = orders;
  return orders;
}

function findAffordableBuyOrders(resourceType, maxPriceRatio = 1.2) {
  const orders = getOrders(ORDER_SELL, resourceType);

  if (orders.length === 0) return [];

  let minPrice = Infinity;
  for (let i = 0; i < orders.length; i++) {
    if (orders[i].price < minPrice) minPrice = orders[i].price;
  }
  const maxAcceptable = minPrice * maxPriceRatio;

  return orders
    .filter(o => o.price <= maxAcceptable)
    .sort((a, b) => a.price - b.price);
}

function getResourceGroup(resourceType) {
  if (resourceType === RESOURCE_ENERGY) return "ENERGY";
  if (resourceType === RESOURCE_BATTERY) return "BATTERY";
  if (MARKET.BASE_MINERALS.includes(resourceType)) return "MINERALS";
  return "COMPOUNDS";
}

function getReserve(group) {
  const map = {
    ENERGY: TERMINAL_SUPPLY.ENERGY_MIN,
    BATTERY: MARKET.BATTERY_SELL_RESERVE,
    MINERALS: TERMINAL_SUPPLY.MINERAL_MAX,
    COMPOUNDS: TERMINAL_SUPPLY.COMPOUND_MAX,
  };
  return map[group];
}

function getEmpireTerminals() {
  const cached = global.__marketTerminalRooms;
  let names;

  if (cached && Game.time - cached.tick < MARKET.TERMINALS_CACHE_TTL) {
    names = cached.names;
  } else {
    names = [];
    for (const name in Game.rooms) {
      const room = Game.rooms[name];
      if (room.terminal && room.terminal.my) names.push(name);
    }
    global.__marketTerminalRooms = { tick: Game.time, names };
  }

  const terminals = [];
  for (let i = 0; i < names.length; i++) {
    const room = Game.rooms[names[i]];
    if (room && room.terminal && room.terminal.my)
      terminals.push(room.terminal);
  }
  return terminals;
}

function findBestOrder(resourceType) {
  const orders = getOrders(ORDER_BUY, resourceType);

  if (orders.length === 0) return null;

  let maxPrice = -Infinity;
  for (let i = 0; i < orders.length; i++) {
    if (orders[i].price > maxPrice) maxPrice = orders[i].price;
  }
  const minAcceptable = maxPrice * MARKET.MIN_PRICE_RATIO;

  const goodOrders = orders.filter(o => o.price >= minAcceptable);
  if (goodOrders.length === 0) return null;

  goodOrders.sort((a, b) => b.price - a.price);
  return goodOrders[0];
}

function trySellResource(terminal, resourceType, surplus) {
  if (systems.market.buy.includes(resourceType)) return 0;

  const order = findBestOrder(resourceType);
  if (!order) return 0;

  const amount = Math.min(surplus, order.amount);
  if (amount <= 0) return 0;

  const energyForDeal = Game.market.calcTransactionCost(
    amount,
    terminal.room.name,
    order.roomName,
  );

  const energyFloor = TERMINAL_SUPPLY.ENERGY_MIN;
  if (terminal.store[RESOURCE_ENERGY] - energyForDeal < energyFloor) {
    return 0;
  }

  const result = Game.market.deal(order.id, amount, terminal.room.name);
  if (result === OK) {
    if (!Memory.marketBudget) Memory.marketBudget = { earned: 0, spent: 0 };
    Memory.marketBudget.earned += amount * order.price;
    return amount;
  }
  return 0;
}

function budgetLeft() {
  const b = Memory.marketBudget;
  return b ? b.earned * MARKET.PURCHASE_SHARE - b.spent : 0;
}

function recordSpend(credits) {
  if (!Memory.marketBudget) Memory.marketBudget = { earned: 0, spent: 0 };
  Memory.marketBudget.spent += credits;
}

const REAGENT_BUY = {
  ROOM: "E37S37",
  targets: { O: 12000, H: 12000 },
  MAX_PRICE_RATIO: 1.5,
  MIN_CREDITS: 50000,
};

function tryBuyReagents(terminal) {
  if (!energyPolicy.allows(terminal.room, "marketBuy")) return false;
  if (terminal.room.name !== REAGENT_BUY.ROOM) return false;
  if (terminal.cooldown > 0) return false;
  const spendable = Math.min(
    Game.market.credits - REAGENT_BUY.MIN_CREDITS,
    budgetLeft(),
  );
  if (spendable <= 0) return false;

  const OWN_MINERALS = { K: 15000, U: 15000 };
  if (!Memory.reagentBuy) Memory.reagentBuy = {};
  for (const mineral in OWN_MINERALS) {
    if (!systems.market.buy.includes(mineral)) continue;
    let left = Memory.reagentBuy[mineral] || 0;
    if (left <= 0) {
      let stock = 0;
      for (const roomName in Game.rooms) {
        const r = Game.rooms[roomName];
        if (!r.controller || !r.controller.my) continue;
        if (r.storage) stock += r.storage.store[mineral] || 0;
        if (r.terminal) stock += r.terminal.store[mineral] || 0;
      }
      if (stock > 0) continue;
      left = OWN_MINERALS[mineral];
    }

    const orders = findAffordableBuyOrders(
      mineral,
      REAGENT_BUY.MAX_PRICE_RATIO,
    );
    if (orders.length === 0) continue;

    const order = orders[0];
    const amount = Math.min(
      left,
      order.amount,
      terminal.store.getFreeCapacity(),
      Math.floor(spendable / order.price),
    );
    if (amount <= 0) continue;

    const energyForDeal = Game.market.calcTransactionCost(
      amount,
      terminal.room.name,
      order.roomName,
    );
    if (terminal.store[RESOURCE_ENERGY] < energyForDeal) continue;

    if (Game.market.deal(order.id, amount, terminal.room.name) === OK) {
      Memory.reagentBuy[mineral] = left - amount;
      recordSpend(amount * order.price);

      return true;
    }
  }

  for (const resourceType in REAGENT_BUY.targets) {
    if (!systems.market.buy.includes(resourceType)) continue;
    const needed =
      REAGENT_BUY.targets[resourceType] - (terminal.store[resourceType] || 0);
    if (needed < 1000) continue;
    if (terminal.store.getFreeCapacity() < needed) continue;

    const orders = findAffordableBuyOrders(
      resourceType,
      REAGENT_BUY.MAX_PRICE_RATIO,
    );
    if (orders.length === 0) continue;

    const order = orders[0];
    const amount = Math.min(
      needed,
      order.amount,
      Math.floor(spendable / order.price),
    );
    if (amount <= 0) continue;

    const energyForDeal = Game.market.calcTransactionCost(
      amount,
      terminal.room.name,
      order.roomName,
    );
    if (terminal.store[RESOURCE_ENERGY] < energyForDeal) continue;

    const dealResult = Game.market.deal(order.id, amount, terminal.room.name);
    if (dealResult === OK) {
      recordSpend(amount * order.price);
      return true;
    }
  }
  return false;
}

function tryBuyPower(terminal) {
  if (!energyPolicy.allows(terminal.room, "marketBuy")) return false;
  const currentPower = terminal.store[RESOURCE_POWER] || 0;

  if (currentPower >= MARKET.POWER_TARGET) {
    return false;
  }

  const needed = MARKET.POWER_TARGET - currentPower;

  const orders = findAffordableBuyOrders(
    RESOURCE_POWER,
    MARKET.POWER_MAX_PRICE_RATIO,
  );
  if (orders.length === 0) {
    return false;
  }

  const order = orders[0];
  const amount = Math.min(
    needed,
    order.amount,
    Math.floor(budgetLeft() / order.price),
  );

  if (amount <= 0) {
    return false;
  }

  const energyForDeal = Game.market.calcTransactionCost(
    amount,
    terminal.room.name,
    order.roomName,
  );

  if (terminal.store[RESOURCE_ENERGY] < energyForDeal) {
    return false;
  }

  const result = Game.market.deal(order.id, amount, terminal.room.name);
  if (result === OK) recordSpend(amount * order.price);
  return result === OK;
}

function run() {
  if (!Game.market) return;

  if (loadShed.bucketLevel() > 0) return;

  if (loadShed.overBudget()) return;

  if (Game.time % MARKET.INTERVAL !== 0) return;

  const terminals = getEmpireTerminals();
  if (terminals.length === 0) return;

  let dealsCount = 0;

  for (const terminal of terminals) {
    if (dealsCount >= MARKET.MAX_DEALS_PER_TICK) break;

    if (tryBuyReagents(terminal)) {
      dealsCount++;
    }
  }

  for (const group of MARKET.GROUP_ORDER) {
    if (dealsCount >= MARKET.MAX_DEALS_PER_TICK) break;

    const reserve = getReserve(group);

    for (const terminal of terminals) {
      if (dealsCount >= MARKET.MAX_DEALS_PER_TICK) break;

      const roomStorage = terminal.room.storage;
      const storageFull =
        roomStorage &&
        roomStorage.store.getFreeCapacity() <
          TERMINAL_SUPPLY.STORAGE_FULL_MARGIN;
      if (
        group !== "BATTERY" &&
        !storageFull &&
        !energyPolicy.allows(terminal.room, "marketSell")
      ) {
        continue;
      }

      for (const resourceType in terminal.store) {
        if (dealsCount >= MARKET.MAX_DEALS_PER_TICK) break;
        if (MARKET.NEVER_SELL.includes(resourceType)) continue;
        if (systems.market.buy.includes(resourceType)) continue;
        if (!systems.market.sell.includes(resourceType)) continue;
        if (getResourceGroup(resourceType) !== group) continue;

        const exported =
          ((Memory.rooms[terminal.room.name] || {}).terminalExports || {})[
            resourceType
          ] || 0;
        const surplus = terminal.store[resourceType] - reserve - exported;
        if (surplus <= 0) continue;

        const sold = trySellResource(terminal, resourceType, surplus);
        if (sold > 0) dealsCount++;
      }
    }
  }

  if (systems.market.buy.includes("power")) {
    for (const terminal of terminals) {
      if (dealsCount >= MARKET.MAX_DEALS_PER_TICK) break;

      if (tryBuyPower(terminal)) {
        dealsCount++;
      }
    }
  }
}

module.exports.CONFIG = MARKET;
module.exports.run = run;

module.exports.getTransactionCost = function (amount, room1, room2) {
  return Game.market.calcTransactionCost(amount, room1, room2);
};
