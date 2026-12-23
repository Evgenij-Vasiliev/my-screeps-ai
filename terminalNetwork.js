
const {
  TERMINAL_NETWORK,
  LAB_BOOST,
  LAB_PRIORITY,
  CACHE,
} = require("./constants");
const labWorker = require("./lab.worker");
const recipes = require("./lab.recipes");
const marketManager = require("./market.manager");

function isFinalBoostProduct(product) {
  return (
    typeof product === "string" &&
    product.indexOf(LAB_PRIORITY.PRODUCT_MARKER) === 0
  );
}


function getRoomLabInfo(room) {
  let cache = global._terminalLabs;
  if (!cache || cache.tick !== Game.time) {
    cache = global._terminalLabs = { tick: Game.time, rooms: {} };
  }

  const cached = cache.rooms[room.name];
  if (cached) return cached;

  const labs = [];
  const byId =  ({});
  const reagents =  ({});
  const reserved =  ({});
  const reagentList = [];

  const configs = labWorker.getConfigs(room);
  for (let i = 0; i < configs.length; i++) {
    const config = configs[i].config;

    if (config.reagent1 && !reagents[config.reagent1]) {
      reagents[config.reagent1] = true;
      reagentList.push(config.reagent1);
    }
    if (config.reagent2 && !reagents[config.reagent2]) {
      reagents[config.reagent2] = true;
      reagentList.push(config.reagent2);
    }
    if (config.recipeA && isFinalBoostProduct(config.recipeA.product))
      reserved[config.recipeA.product] = true;
    if (config.recipeB && isFinalBoostProduct(config.recipeB.product))
      reserved[config.recipeB.product] = true;
    if (config.boost) {
      for (let b = 0; b < config.boost.length; b++)
        reserved[config.boost[b]] = true;
    }

    const ids = [config.lab1, config.lab2, config.reactor];
    for (let j = 0; j < ids.length; j++) {
      const id = ids[j];
      if (!id) continue;
      let lab = byId[id];
      if (lab === undefined) {
        lab = Game.getObjectById(id) || null;
        byId[id] = lab;
      }
      if (lab) labs.push(lab);
    }
  }

  const info = { labs, reagentList, reagents, reserved };
  cache.rooms[room.name] = info;
  return info;
}

function invalidateLabCache() {
  const cache = global._terminalLabs;
  if (cache) cache.rooms = {};
}

function getTerminalRoomNames() {
  const cached = global._terminalRoomNames;
  if (cached && Game.time - cached.tick < CACHE.REFRESH_INTERVAL) {
    return cached.names;
  }

  const names = [];
  for (const roomName in Game.rooms) {
    const room = Game.rooms[roomName];
    if (!room.controller || !room.controller.my) continue;
    if (!room.terminal) continue;
    names.push(roomName);
  }

  global._terminalRoomNames = { tick: Game.time, names };
  return names;
}

const SEND_ERROR_MESSAGES = {
  [ERR_FULL]: "ERR_FULL: терминал получателя полон",
  [ERR_NOT_ENOUGH_ENERGY]:
    "ERR_NOT_ENOUGH_ENERGY: не хватает энергии на комиссию",
  [ERR_INVALID_ARGS]: "ERR_INVALID_ARGS: неверный ресурс/объём/комната",
  [ERR_TIRED]: "ERR_TIRED: терминал на перезарядке (cooldown)",
  [ERR_NO_PATH]: "ERR_NO_PATH: нет связи между комнатами (Terminal Node)",
};

class TerminalNetwork {
  run() {
    const states = this.collectRoomStates();
    if (states.length < 2) {
      this.logStatus(states, [], "мало комнат с терминалом (нужно ≥ 2)");
      return;
    }

    const labRequests = this.collectLabRequests(states);

    const boostRequests = this.collectBoostRequests(states);
    for (let i = 0; i < boostRequests.length; i++) {
      labRequests.push(boostRequests[i]);
    }

    this.resetExports(states);
    this.addShipmentExports(states);
    const energyPlan = this.planEnergyBalance(states);

    const prioritized = this.prioritizeLabRequests(labRequests);
    const labSendLimit = TERMINAL_NETWORK.LAB_SENDS_PER_TICK || 1;
    const fedRooms = new Set();
    let labSends = 0;
    while (
      labSends < labSendLimit &&
      this.fulfillLabRequests(states, prioritized, fedRooms)
    ) {
      labSends++;
    }
    if (labSends > 0) return;
    if (this.fulfillShipments(states)) return;
    if (this.sendEnergyPlan(energyPlan)) return;

    const resourceTypes = this.collectResourceTypes(states);
    for (const resourceType of resourceTypes) {
      if (resourceType === RESOURCE_ENERGY) continue;
      if (resourceType === RESOURCE_POWER) continue;
      if (this.balanceResource(resourceType, states)) return;
    }

    this.logStatus(states, labRequests, "нет готовой отправки");
  }

  collectRoomStates() {
    const names = getTerminalRoomNames();
    const states = [];
    for (let i = 0; i < names.length; i++) {
      const room = Game.rooms[names[i]];
      if (!room) continue;
      if (!room.controller || !room.controller.my) continue;
      if (!room.terminal) continue;

      const storage = room.storage;
      states.push({
        room,
        terminal: room.terminal,
        storage,
        storageEnergy: storage ? storage.store[RESOURCE_ENERGY] || 0 : 0,
        terminalEnergy: room.terminal.store[RESOURCE_ENERGY] || 0,
      });
    }
    return states;
  }

  collectResourceTypes(states) {
    const types = new Set();
    for (const state of states) {
      for (const resourceType in state.terminal.store) {
        types.add(resourceType);
      }
      if (state.storage) {
        for (const resourceType in state.storage.store) {
          types.add(resourceType);
        }
      }
    }
    return types;
  }

  totalResource(state, resourceType) {
    const inTerminal = state.terminal.store[resourceType] || 0;
    const inStorage = state.storage
      ? state.storage.store[resourceType] || 0
      : 0;
    return inTerminal + inStorage;
  }

  resourceInLabs(room, resourceType) {
    const info = getRoomLabInfo(room);
    let cache = info.inLabs;
    if (!cache) cache = info.inLabs = {};
    const hit = cache[resourceType];
    if (hit !== undefined) return hit;

    const labs = info.labs;
    let total = 0;
    for (let i = 0; i < labs.length; i++) {
      total += labs[i].store[resourceType] || 0;
    }
    cache[resourceType] = total;
    return total;
  }

  roomUsesReagent(room, resourceType) {
    return getRoomLabInfo(room).reagents[resourceType] === true;
  }

  isHubReserve(room, resourceType) {
    const info = getRoomLabInfo(room);
    let finalHub = info.finalHub;
    if (finalHub === undefined) {
      finalHub = info.finalHub = recipes.isFinalHub(room.name);
    }
    if (!finalHub) return false;
    return info.reserved[resourceType] === true;
  }

  roomReserve(room, resourceType) {
    if (!isFinalBoostProduct(resourceType)) return null;

    if (recipes.isFinalHub(room.name)) {
      const hubReserve = LAB_BOOST.HUB_RESERVE[resourceType];
      return typeof hubReserve === "number" ? hubReserve : null;
    }

    const roomReserve = LAB_BOOST.ROOM_RESERVE[resourceType];
    return typeof roomReserve === "number" ? roomReserve : null;
  }

  availableToGive(state, resourceType) {
    const info = getRoomLabInfo(state.room);
    let cache = info.avail;
    if (!cache) cache = info.avail = {};
    const hit = cache[resourceType];
    if (hit !== undefined) return hit;

    const value = this.computeAvailableToGive(state, resourceType);
    cache[resourceType] = value;
    return value;
  }

  computeAvailableToGive(state, resourceType) {
    const reserve = this.roomReserve(state.room, resourceType);
    if (reserve !== null) {
      return Math.max(0, this.totalResource(state, resourceType) - reserve);
    }

    if (this.isHubReserve(state.room, resourceType)) return 0;

    const keep = this.roomUsesReagent(state.room, resourceType)
      ? TERMINAL_NETWORK.LAB_KEEP
      : 0;
    const stock =
      this.totalResource(state, resourceType) +
      this.resourceInLabs(state.room, resourceType);
    return Math.max(0, stock - keep);
  }

  collectBoostRequests(states) {
    const requests = [];
    const reserveMap = LAB_BOOST.ROOM_RESERVE;

    for (let i = 0; i < states.length; i++) {
      const state = states[i];

      for (const resourceType in reserveMap) {
        const reserve = reserveMap[resourceType];
        const have =
          this.totalResource(state, resourceType) +
          this.resourceInLabs(state.room, resourceType);
        if (have >= reserve) continue;

        let canGive = 0;
        for (let j = 0; j < states.length; j++) {
          const other = states[j];
          if (other.room.name === state.room.name) continue;
          const can = this.availableToGive(other, resourceType);
          if (can > canGive) canGive = can;
        }
        if (canGive < TERMINAL_NETWORK.MIN_SEND_AMOUNT) continue;

        requests.push({
          state,
          resourceType,
          have,
          needed: Math.min(LAB_BOOST.BOOST_SHIP_AMOUNT, canGive),
          priority: 1,
        });
      }
    }

    return requests;
  }

  collectLabRequests(states) {
    const requests = [];
    for (const state of states) {
      const reagents = getRoomLabInfo(state.room).reagentList;

      for (let i = 0; i < reagents.length; i++) {
        const resourceType = reagents[i];
        const have =
          this.totalResource(state, resourceType) +
          this.resourceInLabs(state.room, resourceType);
        if (have >= TERMINAL_NETWORK.LAB_REQUEST_BELOW) continue;

        if (
          TERMINAL_NETWORK.LAB_REQUEST_BELOW - have <
          TERMINAL_NETWORK.MIN_SEND_AMOUNT
        )
          continue;

        requests.push({
          state,
          resourceType,
          have,
          needed: TERMINAL_NETWORK.LAB_SHIP_AMOUNT,
          priority: recipes.priorityLevel(state.room.name, resourceType, have),
        });
      }
    }
    return requests.sort((a, b) => a.have - b.have);
  }

  prioritizeLabRequests(requests) {
    if (requests.length < 2) return requests;

    let hasPriority = false;
    for (let i = 0; i < requests.length; i++) {
      if (requests[i].priority > 0) {
        hasPriority = true;
        break;
      }
    }
    if (!hasPriority) return requests;

    return requests.sort((a, b) => {
      const byPriority = (b.priority || 0) - (a.priority || 0);
      if (byPriority !== 0) return byPriority;
      return a.have - b.have;
    });
  }

  resetExports(states) {
    for (let i = 0; i < states.length; i++) {
      const roomMemory = Memory.rooms && Memory.rooms[states[i].room.name];
      const exports = roomMemory && roomMemory.terminalExports;
      if (!exports) continue;
      for (const resourceType in exports) delete exports[resourceType];
    }
  }

  addExport(roomName, resourceType, amount) {
    if (!Memory.rooms[roomName]) Memory.rooms[roomName] = {};
    const exports = Memory.rooms[roomName].terminalExports || {};
    exports[resourceType] = Math.max(exports[resourceType] || 0, amount);
    Memory.rooms[roomName].terminalExports = exports;
  }

  findDonor(states, resourceType, destRoomName, excludeRooms) {
    const minSend = TERMINAL_NETWORK.MIN_SEND_AMOUNT;
    return (
      states
        .filter(s => s.room.name !== destRoomName)
        .filter(s => !excludeRooms || !excludeRooms.has(s.room.name))
        .filter(s => this.availableToGive(s, resourceType) >= minSend)
        .sort((a, b) => {
          const aReady =
            a.terminal.cooldown === 0 &&
            (a.terminal.store[resourceType] || 0) >= minSend
              ? 1
              : 0;
          const bReady =
            b.terminal.cooldown === 0 &&
            (b.terminal.store[resourceType] || 0) >= minSend
              ? 1
              : 0;
          if (bReady !== aReady) return bReady - aReady;
          return (
            this.availableToGive(b, resourceType) -
            this.availableToGive(a, resourceType)
          );
        })[0]
    );
  }

  fulfillLabRequests(states, requests, fedRooms) {
    const minSend = TERMINAL_NETWORK.MIN_SEND_AMOUNT;

    for (const req of requests) {
      const donor = this.findDonor(
        states,
        req.resourceType,
        req.state.room.name,
        fedRooms,
      );
      if (!donor) continue;

      const inTerminal = donor.terminal.store[req.resourceType] || 0;
      const canGive = this.availableToGive(donor, req.resourceType);
      const desired = Math.min(req.needed, canGive);

      if (
        donor.terminal.cooldown === 0 &&
        inTerminal >= minSend &&
        this.send(donor, req.state, req.resourceType, desired, req.priority > 0)
      ) {
        if (fedRooms) fedRooms.add(req.state.room.name);
        return true;
      }

      const loadAmount = Math.min(desired, canGive) - inTerminal;
      if (
        loadAmount > 0 &&
        donor.storage &&
        (donor.storage.store[req.resourceType] || 0) > 0
      ) {
        this.addExport(
          donor.room.name,
          req.resourceType,
          Math.max(loadAmount, minSend),
        );
      }
    }

    return false;
  }

  fitSendAmount(terminal, destRoomName, resourceType, desired, priority) {
    const minSend = TERMINAL_NETWORK.MIN_SEND_AMOUNT;

    const keepEnergy = TERMINAL_NETWORK.ENERGY_FLOOR;
    const energy = terminal.store[RESOURCE_ENERGY] || 0;
    const available =
      resourceType === RESOURCE_ENERGY
        ? energy
        : terminal.store[resourceType] || 0;

    let amount = Math.min(desired, available);
    if (amount < minSend) return 0;

    for (let i = 0; i < 8; i++) {
      const cost = marketManager.getTransactionCost(
        amount,
        terminal.room.name,
        destRoomName,
      );
      const energyAfter =
        resourceType === RESOURCE_ENERGY
          ? energy - amount - cost
          : energy - cost;

      if (energyAfter >= keepEnergy && amount >= minSend) {
        return amount;
      }

      if (resourceType === RESOURCE_ENERGY) {
        amount = energy - keepEnergy - cost;
      } else {
        amount = Math.floor(amount * 0.7);
      }
      amount = Math.min(amount, available);
      if (amount < minSend) return 0;
    }

    return 0;
  }

  send(fromState, toState, resourceType, desired, priority) {
    const free = toState.terminal.store.getFreeCapacity(resourceType);
    const amount = this.fitSendAmount(
      fromState.terminal,
      toState.room.name,
      resourceType,
      Math.min(desired, free),
      priority,
    );
    if (amount < TERMINAL_NETWORK.MIN_SEND_AMOUNT) return false;

    const result = fromState.terminal.send(
      resourceType,
      amount,
      toState.room.name,
      "TerminalNetwork balance",
    );

    if (result === OK) {
      invalidateLabCache();
      console.log(
        `[TerminalNetwork] ${fromState.room.name} → ${toState.room.name}: ` +
          `${amount} ${resourceType}`,
      );
      return true;
    }

    const reason =
      SEND_ERROR_MESSAGES[result] || `неизвестная ошибка ${result}`;
    console.log(
      `[TerminalNetwork] send ${resourceType} ${amount} ` +
        `${fromState.room.name} → ${toState.room.name}: ${reason}`,
    );
    return false;
  }

  addShipmentExports(states) {
    const orders = Memory.shipments;
    if (!orders) return;
    for (let i = 0; i < orders.length; i++) {
      const order = orders[i];
      if (!states.some(s => s.room.name === order.from)) continue;
      this.addExport(
        order.from,
        order.resource,
        Math.min(order.amount, TERMINAL_NETWORK.SHIP_CHUNK),
      );
    }
  }

  fitShipment(terminal, toState, order) {
    const resource = order.resource;
    const have = terminal.store[resource] || 0;
    const energy = terminal.store[RESOURCE_ENERGY] || 0;
    const free = toState.terminal.store.getFreeCapacity(resource);
    const minAmount = Math.min(TERMINAL_NETWORK.MIN_SEND_AMOUNT, order.amount);
    let amount = Math.min(order.amount, have, free);

    for (let i = 0; i < 8; i++) {
      if (amount < minAmount) return 0;
      const cost = marketManager.getTransactionCost(
        amount,
        terminal.room.name,
        order.to,
      );
      if (resource === RESOURCE_ENERGY) {
        if (amount + cost <= energy) return amount;
        amount = Math.min(amount - 1, energy - cost);
      } else {
        if (cost <= energy) return amount;
        amount = Math.floor((amount * energy) / cost);
      }
    }
    return 0;
  }

  fulfillShipments(states) {
    const orders = Memory.shipments;
    if (!orders || orders.length === 0) return false;

    for (let i = 0; i < orders.length; i++) {
      const order = orders[i];
      const from = states.find(s => s.room.name === order.from);
      const to = states.find(s => s.room.name === order.to);
      if (!from || !to || from.terminal.cooldown > 0) continue;

      const amount = this.fitShipment(from.terminal, to, order);
      if (amount <= 0) continue;

      const result = from.terminal.send(
        order.resource,
        amount,
        order.to,
        "shipment",
      );

      if (result === OK) {
        order.amount -= amount;
        if (order.amount <= 0) orders.splice(i, 1);
        if (orders.length === 0) delete Memory.shipments;
        console.log(
          `[TerminalNetwork] заказ ${order.from} → ${order.to}: ` +
            `${amount} ${order.resource}, осталось ${Math.max(order.amount, 0)}`,
        );
        return true;
      }

      if (Game.time % 50 === 0) {
        console.log(
          `[TerminalNetwork] заказ ${order.from} → ${order.to} ` +
            `${order.resource}: ` +
            (SEND_ERROR_MESSAGES[result] || `неизвестная ошибка ${result}`),
        );
      }
    }

    return false;
  }

  planEnergyBalance(states) {
    const list = states.filter(s => s.storage);
    if (list.length < 2) return [];

    let total = 0;
    for (let i = 0; i < list.length; i++) total += list[i].storageEnergy;
    const average = total / list.length;
    const margin = TERMINAL_NETWORK.BALANCE_MARGIN;

    const receivers = list
      .filter(s => s.storageEnergy < average - margin)
      .sort((a, b) => a.storageEnergy - b.storageEnergy);
    const donors = list
      .filter(s => s.storageEnergy > average + margin)
      .sort((a, b) => b.storageEnergy - a.storageEnergy);
    if (receivers.length === 0 || donors.length === 0) return [];

    const to = receivers[0];
    const plan = [];
    for (let i = 0; i < donors.length; i++) {
      const from = donors[i];
      const amount = Math.floor(
        Math.min(from.storageEnergy - average, average - to.storageEnergy),
      );
      if (amount < TERMINAL_NETWORK.MIN_SEND_AMOUNT) continue;
      this.addExport(
        from.room.name,
        RESOURCE_ENERGY,
        Math.min(amount, TERMINAL_NETWORK.SHIP_CHUNK),
      );
      plan.push({ from, to, amount });
    }
    return plan;
  }

  sendEnergyPlan(plan) {
    for (let i = 0; i < plan.length; i++) {
      const step = plan[i];
      if (step.from.terminal.cooldown > 0) continue;
      const chunk = Math.min(step.amount, TERMINAL_NETWORK.SHIP_CHUNK);
      const loaded = require("./constants").TERMINAL_SUPPLY.ENERGY_TARGET;
      if ((step.from.terminal.store[RESOURCE_ENERGY] || 0) < loaded) continue;
      if (this.send(step.from, step.to, RESOURCE_ENERGY, chunk)) {
        return true;
      }
    }
    return false;
  }

  balanceResource(resourceType, states) {
    let hasDeficit = false;
    for (let i = 0; i < states.length; i++) {
      if (
        this.totalResource(states[i], resourceType) <
        TERMINAL_NETWORK.RESOURCE_DEFICIT_BELOW
      ) {
        hasDeficit = true;
        break;
      }
    }
    if (!hasDeficit) return false;

    const surplusState = states
      .filter(s => s.terminal.cooldown === 0)
      .filter(
        s =>
          this.availableToGive(s, resourceType) >
          TERMINAL_NETWORK.RESOURCE_SURPLUS_ABOVE,
      )
      .filter(
        s =>
          (s.terminal.store[resourceType] || 0) >=
          TERMINAL_NETWORK.MIN_SEND_AMOUNT,
      )
      .sort(
        (a, b) =>
          this.availableToGive(b, resourceType) -
          this.availableToGive(a, resourceType),
      )[0];

    if (!surplusState) return false;

    const deficitState = states
      .filter(s => s.room.name !== surplusState.room.name)
      .filter(
        s =>
          this.totalResource(s, resourceType) <
          TERMINAL_NETWORK.RESOURCE_DEFICIT_BELOW,
      )
      .sort(
        (a, b) =>
          this.totalResource(a, resourceType) -
          this.totalResource(b, resourceType),
      )[0];

    if (!deficitState) return false;

    const needed =
      TERMINAL_NETWORK.RESOURCE_TARGET -
      this.totalResource(deficitState, resourceType);

    return this.send(surplusState, deficitState, resourceType, needed);
  }

  logStatus(states, labRequests, reason) {
    if (Game.time % TERMINAL_NETWORK.STATUS_INTERVAL !== 0) return;

    console.log(`[TerminalNetwork] ${reason}`);
    if (labRequests && labRequests.length) {
      for (const req of labRequests) {
        console.log(
          `  запрос ${req.state.room.name}: ${req.resourceType} (есть ${req.have})`,
        );
      }
    }
    for (const s of states) {
      const exports = (Memory.rooms[s.room.name] || {}).terminalExports || {};
      const exportKeys = Object.keys(exports);
      const extra = exportKeys.length ? ` export=${exportKeys.join(",")}` : "";
      console.log(
        `  ${s.room.name}: storageE=${s.storageEnergy} terminalE=${s.terminalEnergy}` +
          (s.terminal.cooldown ? ` cd=${s.terminal.cooldown}` : "") +
          extra,
      );
    }
  }
}

module.exports = new TerminalNetwork();
