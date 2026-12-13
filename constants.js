
const STORAGE = {
  ENERGY_MIN: 150000,
  DEFENSE_RESERVE: 20000,
};

const TASK_TYPES = {
  TRANSFER: "transfer",
  BUILD: "build",
  REPAIR: "repair",
  UPGRADE: "upgrade",
};

const TERMINAL_SUPPLY = {
  ENERGY_MIN: 100000,
  ENERGY_TARGET: 150000,
  MINERAL_MAX: 0,
  BATTERY_MAX: 10000,
  COMPOUND_MAX: 10000,
  RESOURCE_KEEP: 10000,
  DRAIN_BATCH: 2000,
  STORAGE_FULL_MARGIN: 20000,
  STORAGE_RESERVE_MULTIPLIER: 1.3,
};

const FACTORY = {
  BATCH_ENERGY: 600,
  BATCH_BATTERIES: 50,
};

const BUDGET = {
  VERSION: 16,
  PERIOD_TICKS: 300,
  SOURCE_ENERGY: 3000,
  START_CREDITS: {
    spawn: 300,
    controller: 500,
    towers: 1000,
    repair: 1000,
    build: 900,
    factory: 3000,
    powerSpawn: 500,
  },

  OVERFLOW: {
    FACTORY: {
      STORAGE_THRESHOLD: 2000000,
      EXTRA_PER_PERIOD: 11000,
    },
  },
  PROTECTED: { spawn: 500 },
};

const ENERGY_POLICY = {
  HYSTERESIS: 15000,
  OFF_FLOOR: 160000,
  EVAL_EVERY: 50,
  BANDS: [
    { name: "towers", on: 165000 },
    { name: "repair", on: 170000 },
    { name: "build", on: 175000 },
    { name: "upgrade", on: 180000 },
    { name: "labs", on: 195000 },
    { name: "boost", on: 210000 },
    { name: "factory", on: 225000 },
    { name: "marketSell", on: 240000 },
    { name: "powerSpawn", on: 255000 },
    { name: "marketBuy", on: 270000 },
  ],
};

const TASK_ENERGY_LIMITS = {
  fillTowers: 165000,
  repairStructures: 170000,
  buildStructures: 175000,
  upgradeController: 180000,
  labManager: 195000,
  fillTerminalEnergy: 195000,
  boost: 210000,
  fillFactoryEnergy: 225000,
  marketSell: 240000,
  fillPowerSpawnPower: 255000,
  fillPowerSpawnEnergy: 255000,
  powerSpawnManager: 255000,
  marketBuy: 270000,
};
const TOWER = {
  REPAIR_ENERGY_MIN: 100,
  REPAIR_INTERVAL: 5,
  REPAIR_POWER: 800,
  WALL_THRESHOLD_DEFAULT: 1000,
  WALL_THRESHOLD_STEP: 1000,
  SUPPLY_THRESHOLD: 750,
  HOSTILE_CHECK_INTERVAL: 100,
};

const DEFENSE = {
  RALLY: { room: "E35S37", x: 39, y: 45 },

  OBSERVER_SCAN_ROOMS: ["E36S37", "E35S38"],

  HIGH_RISK_ROOMS: ["E36S37", "E35S38"],

  REMOTE_SCAN_ROOMS: ["E36S37", "E35S38"],

  CACHE_TTL: 25,

  ALERT_TTL: 50,
};

const REMOTE = {
  HOME_ROOM: "E35S37",

  ROOMS: ["E35S38", "E36S37"],

  HAULERS_PER_ROOM: 2,

  ROOM_TO_LINK: {
    E36S37: "69f619245142ea0b41e8903a",
    E35S38: "69f62cd6a9a66852492a848c",
  },

  ROOM_TO_CONTAINER_POS: {
    E35S38: { x: 37, y: 32 },
    E36S37: { x: 21, y: 11 },
  },

  ROOM_TO_WAIT_POS: {
    E35S38: { x: 38, y: 32 },
    E36S37: { x: 20, y: 12 },
  },

  STRUCTURE_CHECK_INTERVAL: 50,

  HAULER_SEARCH_INTERVAL: 5,

  HANDOFF_TO: "handoffTo",
  HANDOFF_FROM: "handoffFrom",
  HANDOFF_AT: "handoffAt",

  HANDOFF_SAFETY_MARGIN: 30,
};

const TASK_CONFIG = {
  MAX_NEW_TASKS_PER_TYPE_PER_TICK: 6,
  MAX_REPAIR_TASKS: 24,
  MAX_BUILD_TASKS: 24,

  FILLSPAWNS_QUEUE_GATE: 3,

  NEAREST_SCAN_LIMIT: 8,

  NEAREST_STOP_RANGE: 1,
};

const POWER_SPAWN = {
  POWER_MIN: 10,
  ENERGY_MIN: 500,
};

const PRESPAWN_THRESHOLD = {
  miner: 100,
  linkWorker: 30,
  reserver: 136,
  remoteMiner: 166,
  remoteHauler: 196,
};

const SPAWN_QUOTA = {
  linkWorker: 1,
  labWorker: 1,
  miner: 1,
  worker: 1,
  mineralMiner: 1,
  reserver: 2,
  remoteMiner: 2,
  remoteHauler: 4,
  attacker: 0,
};

const MINERAL_MIN_AMOUNT_TO_SPAWN = 500;

const SPAWN = {
  SCAN_INTERVAL: 10,
  SOFT_ROLES: { labWorker: true },
  SOFT_ENERGY_RATIO: 0.9,
  FILL_PRIORITY_RATIO: 0.8,
  EMERGENCY_BODY: { work: 1, carry: 1, move: 1 },
};

const MINER = {
  HARVEST_MIN_ENERGY: 1,
  OTHER_SPOT_MIN_ENERGY: 1,
};

const CREEP_BODIES = {
  miner: { work: 35, carry: 7, move: 8 },
  minerBoosted: { work: 12, carry: 7, move: 8 },
  linkWorker: { carry: 16, move: 4 },
  labWorker: { carry: 16, move: 8 },
  worker: { work: 1, carry: 32, move: 17 },
  workerBoosted: { work: 1, carry: 16, move: 9 },
  mineralMiner: { work: 5, carry: 5, move: 5 },
  reserver: { claim: 2, move: 4 },
  remoteMiner: { work: 10, carry: 2, move: 6 },
  remoteHauler: { carry: 16, move: 12 },
  attacker: { tough: 0, move: 10, heal: 0, ranged_attack: 10 },
};

const CONTROLLER = {
  DOWNGRADE_MAX: 150000,
  DOWNGRADE_MIN: 50000,
};

const CACHE = {
  REFRESH_INTERVAL: 40,
};

const MOVE = {
  STABLE: 50,
  NORMAL: 20,
  VOLATILE: 5,
  OFF: 0,
};

const MARKET = {
  ENABLE_ENERGY: false,
  ENABLE_BATTERY: true,
  BATTERY_SELL_RESERVE: 0,
  ENABLE_MINERALS: true,
  ENABLE_COMPOUNDS: false,

  MAX_DEALS_PER_TICK: 3,
  MIN_PRICE_RATIO: 0.8,

  ENABLE_POWER_BUY: true,
  PURCHASE_SHARE: 0.75,
  NEVER_SELL: ["power", "KH", "UO"],
  NEVER_BUY: [],
  BUY_LIST: ["O", "K", "U", "H", "power"],
  SELL_LIST: ["battery", "L"],
  POWER_TARGET: 10000,
  POWER_MAX_PRICE_RATIO: 1.2,

  GROUP_ORDER: ["ENERGY", "BATTERY", "MINERALS", "COMPOUNDS"],

  BASE_MINERALS: ["H", "O", "U", "L", "K", "Z", "X"],

  INTERVAL: 30,
  TERMINALS_CACHE_TTL: 100,
};

const TERMINAL_NETWORK = {
  MIN_SEND_AMOUNT: 1000,
  RESOURCE_SURPLUS_ABOVE: 10000,
  RESOURCE_DEFICIT_BELOW: 2000,
  RESOURCE_TARGET: 5000,
  ENERGY_FLOOR: TERMINAL_SUPPLY.ENERGY_MIN,
  STATUS_INTERVAL: 50,
};

const CPU = {
  REPORT_INTERVAL: 10,
  AVERAGE_WINDOW: 100,
  BUCKET_CRITICAL: 500,

  DETAIL_GATE_PCT: 0.8,

  VERBOSE_INTERVAL: 97,

  FULL_BUCKET: 10000,
};

module.exports = {
  STORAGE,
  MARKET,
  TERMINAL_NETWORK,
  TASK_TYPES,
  TERMINAL_SUPPLY,
  FACTORY,
  BUDGET,
  ENERGY_POLICY,
  TASK_ENERGY_LIMITS,
  PRESPAWN_THRESHOLD,
  CREEP_BODIES,
  MINER,
  TOWER,
  DEFENSE,
  REMOTE,
  TASK_CONFIG,
  POWER_SPAWN,
  SPAWN_QUOTA,
  MINERAL_MIN_AMOUNT_TO_SPAWN,
  SPAWN,
  CONTROLLER,
  CACHE,
  MOVE,
  CPU,
};
Object.assign(module.exports, require("./constants.labs"));

Object.assign(module.exports.TERMINAL_NETWORK, {
  LAB_REQUEST_BELOW: 3000,
  LAB_KEEP: 1000,
  LAB_SHIP_AMOUNT: 3000,
  LAB_SENDS_PER_TICK: 3,
});
