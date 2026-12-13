const LAB_WORKER = {
  CAPACITY: 3000,

  PRODUCT_UNLOAD_AT: 250,

  IDLE_SCAN_INTERVAL: 3,
};

const LAB_PLAN = {
  E35S37: {
    labs: {
      recipeA: { reagent1: "K", reagent2: "H", product: "KH" },
      recipeB: { reagent1: "K", reagent2: "H", product: "KH" },
      lowA: 2000,
      highA: 10000,
      lowB: 2000,
      highB: 10000,
    },
    labs3: {
      recipeA: { reagent1: "U", reagent2: "O", product: "UO" },
      recipeB: { reagent1: "U", reagent2: "O", product: "UO" },
      lowA: 2000,
      highA: 10000,
      lowB: 2000,
      highB: 10000,
    },
  },

  E35S39: {
    labs: {
      recipeA: { reagent1: "K", reagent2: "H", product: "KH" },
      recipeB: { reagent1: "K", reagent2: "H", product: "KH" },
      lowA: 2000,
      highA: 10000,
      lowB: 2000,
      highB: 10000,
    },
    labs2: {
      recipeA: { reagent1: "U", reagent2: "O", product: "UO" },
      recipeB: { reagent1: "U", reagent2: "O", product: "UO" },
      lowA: 2000,
      highA: 10000,
      lowB: 2000,
      highB: 10000,
    },
  },

  E36S38: {
    labs: {
      recipeA: { reagent1: "K", reagent2: "H", product: "KH" },
      recipeB: { reagent1: "K", reagent2: "H", product: "KH" },
      lowA: 2000,
      highA: 10000,
      lowB: 2000,
      highB: 10000,
    },
    labs2: {
      recipeA: { reagent1: "U", reagent2: "O", product: "UO" },
      recipeB: { reagent1: "U", reagent2: "O", product: "UO" },
      lowA: 2000,
      highA: 10000,
      lowB: 2000,
      highB: 10000,
    },
  },

  E37S37: {
    labs: {
      recipeA: { reagent1: "K", reagent2: "H", product: "KH" },
      recipeB: { reagent1: "K", reagent2: "H", product: "KH" },
      lowA: 2000,
      highA: 10000,
      lowB: 2000,
      highB: 10000,
    },
    labs3: {
      recipeA: { reagent1: "U", reagent2: "O", product: "UO" },
      recipeB: { reagent1: "U", reagent2: "O", product: "UO" },
      lowA: 2000,
      highA: 10000,
      lowB: 2000,
      highB: 10000,
    },
  },

  E37S38: {
    labs: {
      recipeA: { reagent1: "U", reagent2: "O", product: "UO" },
      recipeB: { reagent1: "U", reagent2: "O", product: "UO" },
      lowA: 2000,
      highA: 10000,
      lowB: 2000,
      highB: 10000,
    },
    labs3: {
      recipeA: { reagent1: "K", reagent2: "H", product: "KH" },
      recipeB: { reagent1: "K", reagent2: "H", product: "KH" },
      lowA: 2000,
      highA: 10000,
      lowB: 2000,
      highB: 10000,
    },
  },
};

const LAB_BINDING = {
  E35S37: {
    labs: [
      [23, 9],
      [21, 9],
      [22, 9],
    ],
    labs3: [
      [30, 12],
      [32, 12],
      [31, 12],
    ],
  },
  E35S39: {
    labs: [
      [31, 15],
      [29, 15],
      [30, 15],
    ],
    labs2: [
      [33, 15],
      [34, 15],
      [35, 15],
    ],
  },
  E36S38: {
    labs: [
      [21, 8],
      [23, 8],
      [22, 8],
    ],
    labs2: [
      [22, 6],
      [23, 6],
      [24, 6],
    ],
  },
  E37S37: {
    labs: [
      [36, 23],
      [34, 23],
      [35, 23],
    ],
    labs3: [
      [36, 27],
      [35, 27],
      [34, 27],
    ],
  },
  E37S38: {
    labs: [
      [14, 18],
      [12, 18],
      [13, 18],
    ],
    labs3: [
      [12, 16],
      [10, 16],
      [11, 16],
    ],
  },
};

const LAB_BOOST = {
  ENABLED: true,

  RETRY_INTERVAL: 10,

  OFF_FLAG: "labBoostOff",

  BOOST_LAB: {
    E35S37: { KH: "6a0074d69760eb01439b776a", UO: "69ffad6a0b35bb4ecbabdcf6" },
    E35S39: { KH: "6a04f673229481eaebe0dba0", UO: "6a02d1c7bce2d5ce91f15b4e" },
    E36S38: { KH: "6a04ef122c22211bf79e13a0", UO: "6a0286f3b6e473164499ab4e" },
    E37S37: { KH: "6a04f8f26bb0e876ce832140", UO: "6a01355c1577fb41cc4200a5" },
    E37S38: { KH: "6a0506b7c22d9f17facde208", UO: "6a014526adebc301d0ef1d08" },
  },

  BOOST_POLICY: {
    worker: [
      { resource: "KH", parts: 16, minStock: 480, from: "room" },
    ],

    miner: [
      { resource: "UO", parts: 12, minStock: 360, from: "room" },
    ],
  },

  HUB_RESERVE: {
    XKH2O: 600,
    XZHO2: 1200,
    XUHO2: 300,
    KH: 960,
    UO: 300,
  },

  ENERGY_PAUSE_RATIO: 0.5,
  MAX_BUSY_TICKS: 20,
  ABANDON_RETRY: 150,

  ROOM_RESERVE: {
    XKH2O: 900,
    XZHO2: 600,
    XUHO2: 300,
    KH: 2000,
    UO: 300,
  },

  ENERGY_TARGET: 1000,

  BOOST_SHIP_AMOUNT: 1000,
};

const LAB_PRIORITY = {
  PRODUCT_MARKER: "X",
  URGENT_MULTIPLIER: 1,
};

module.exports = {
  LAB_WORKER,
  LAB_PLAN,
  LAB_BINDING,
  LAB_BOOST,
  LAB_PRIORITY,
};
