module.exports = {
  // ── рынок: ЕДИНСТВЕННОЕ место управления торговлей ─────────
  // Ресурс в массиве — торгуется, убрали из массива — не торгуется.
  // sell — что продаём излишками (energy, battery, минералы, соединения).
  // buy  — что покупаем (power, O, H, K, U); купленное не продаётся.
  // Запас склада (лестница policy.marketSell / policy.marketBuy ниже) —
  // отдельное условие «хватает ли энергии», а не выбор ресурсов.
  market: {
    sell: ["battery", "L"], //"energy",
    buy: ["O", "K", "U", "H", "power"],
  },

  roomManager: true,
  terminalNetwork: true,
  marketManager: true,
  observer: true,
  defense: true,
  remote: true,

  labManager: true,
  spawnManager: true,
  creeps: true,
  towers: true,
  linkManager: true,
  factoryManager: true,
  powerSpawnManager: true,

  boostManager: true,

  miner: true,
  linkWorker: true,
  labWorker: true,
  mineralMiner: true,
  worker: true,
  reserver: true,
  remoteMiner: true,
  remoteHauler: true,
  attacker: true,

  fillSpawnsExtensions: true,
  fillPowerSpawnPower: true,
  fillPowerSpawnEnergy: true,
  fillTerminalEnergy: true,
  drainTerminalEnergy: true,
  fillTerminalResources: true,
  fillFactoryEnergy: true,
  collectFactoryBattery: true,
  fillTowers: true,
  repairStructures: true,
  buildStructures: true,
  upgradeController: true,

  extraCreeps: {
    E36S38: [
      {
        role: "emergency",
        count: 0,
        tasks: ["upgradeController"],
        body: { work: 5, carry: 5, move: 5 },
        ignoreReserves: true,
      },
      {
        role: "emergency",
        count: 0,
        tasks: ["fillSpawnsExtensions"],
        body: { work: 0, carry: 1, move: 1 },
        ignoreReserves: true,
      },
      {
        role: "emergency",
        count: 0,
        tasks: ["fillFactoryEnergy", "collectFactoryBattery"],
        body: { work: 0, carry: 12, move: 6 },
        ignoreReserves: true,
      },
    ],
    E35S37: [
      {
        role: "emergency",
        count: 0,
        tasks: ["upgradeController"],
        body: { work: 5, carry: 5, move: 5 },
        ignoreReserves: true,
      },
      {
        role: "emergency",
        count: 0,
        tasks: ["fillTerminalEnergy"],
        body: { work: 0, carry: 15, move: 5 },
        ignoreReserves: true,
      },
      {
        role: "emergency",
        count: 0,
        tasks: ["fillSpawnsExtensions"],
        body: { work: 0, carry: 1, move: 1 },
        ignoreReserves: true,
      },
      {
        role: "emergency",
        count: 0,
        tasks: ["fillFactoryEnergy", "collectFactoryBattery"],
        body: { work: 0, carry: 12, move: 6 },
        ignoreReserves: true,
      },
    ],
    E35S39: [
      {
        role: "emergency",
        count: 0,
        tasks: ["fillTowers"], //upgradeController, fillTerminalEnergy
        body: { work: 0, carry: 10, move: 10 },
        ignoreReserves: true,
      },
      {
        role: "emergency",
        count: 0,
        tasks: ["fillSpawnsExtensions"],
        body: { work: 0, carry: 1, move: 1 },
        ignoreReserves: true,
      },
      {
        role: "emergency",
        count: 0,
        tasks: ["upgradeController"],
        body: { work: 15, carry: 15, move: 15 },
        ignoreReserves: true,
      },
      {
        role: "emergency",
        count: 0,
        tasks: ["buildStructures"],
        body: { work: 5, carry: 5, move: 5 },
        ignoreReserves: true,
      },
    ],
    E37S37: [
      {
        role: "emergency",
        count: 0,
        tasks: ["buildStructures"], // upgradeController
        body: { work: 5, carry: 5, move: 5 },
        ignoreReserves: true,
      },
      {
        role: "emergency",
        count: 0,
        tasks: ["fillTerminalEnergy"],
        body: { work: 0, carry: 15, move: 5 },
        ignoreReserves: true,
      },
    ],
    E37S38: [
      {
        role: "emergency",
        count: 0,
        tasks: ["upgradeController"],
        body: { work: 5, carry: 5, move: 5 },
        ignoreReserves: true,
      },
      {
        role: "emergency",
        count: 0,
        tasks: ["fillSpawnsExtensions"],
        body: { work: 0, carry: 1, move: 1 },
        ignoreReserves: true,
      },
    ],
  },

  energyPolicy: true,
  policy: {
    towers: true,
    repair: true,
    build: true,
    upgrade: true,
    labs: true,
    boost: true,
    factory: true,
    marketSell: true,
    marketBuy: true,
    powerSpawn: true,
  },

  budgetShares: {
    storage: 1450,
    spawn: 3950,
    controller: 300,
    towers: 1200,
    repair: 200,
    build: 100,
    factory: 1100,
    labs: 150,
    terminal: 900,
    powerSpawn: 400,
    buffer: 250,
  },
};
