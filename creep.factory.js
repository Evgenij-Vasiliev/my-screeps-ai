const { CREEP_BODIES, SPAWN, LAB_BOOST } = require("./constants");

const PART_COST =
  typeof BODYPART_COST !== "undefined"
    ? BODYPART_COST
    : {
        work: 100,
        carry: 50,
        move: 50,
        tough: 10,
        attack: 80,
        ranged_attack: 150,
        heal: 250,
        claim: 600,
      };

function bodyCost(body) {
  let sum = 0;
  for (let i = 0; i < body.length; i++) sum += PART_COST[body[i]] || 0;
  return sum;
}

const prepareBody = ({
  work = 0,
  carry = 0,
  move = 0,
  tough = 0,
  attack = 0,
  ranged_attack = 0,
  heal = 0,
  claim = 0,
} = {}) => {
  const body = [];

  for (let i = 0; i < tough; i++) body.push(TOUGH);
  for (let i = 0; i < work; i++) body.push(WORK);
  for (let i = 0; i < carry; i++) body.push(CARRY);
  for (let i = 0; i < attack; i++) body.push(ATTACK);
  for (let i = 0; i < ranged_attack; i++) body.push(RANGED_ATTACK);
  for (let i = 0; i < heal; i++) body.push(HEAL);
  for (let i = 0; i < claim; i++) body.push(CLAIM);
  for (let i = 0; i < move; i++) body.push(MOVE);

  return body;
};

function boostReady(roomName, role, resource) {
  const policy = LAB_BOOST.BOOST_POLICY[role];
  const row = policy && policy[0];
  if (!row || row.resource !== resource) return false;

  const mem = Memory.rooms && Memory.rooms[roomName];
  const map = (mem && mem.boostLabs) || null;
  const fallback = LAB_BOOST.BOOST_LAB && LAB_BOOST.BOOST_LAB[roomName];
  const labId =
    (map && map[resource]) ||
    (fallback && fallback[resource]) ||
    (mem && mem.boostLab);
  if (!labId || typeof Game.getObjectById !== "function") return false;

  const lab = Game.getObjectById(labId);
  if (!lab || !lab.store) return false;
  if (lab.mineralType && lab.mineralType !== resource) return false;

  const need = row.parts * 30;
  let stock = lab.store[resource] || 0;
  const rooms = Game.rooms || {};
  for (const name in rooms) {
    const room = rooms[name];
    if (!room || !room.controller || !room.controller.my) continue;
    if (room.storage) stock += room.storage.store[resource] || 0;
    if (room.terminal) stock += room.terminal.store[resource] || 0;
  }
  return stock >= need;
}

const factory = {
  blueprints: {
    miner: spawn => {
      const roomName = spawn.room.name;
      const roomMemory = Memory.rooms[roomName] || {};

      if (!roomMemory.minerSpots || roomMemory.minerSpots.length === 0) {
        return null;
      }

      return {
        body: prepareBody(
          boostReady(roomName, "miner", "UO")
            ? CREEP_BODIES.minerBoosted
            : CREEP_BODIES.miner,
        ),
        memory: {
          homeRoom: roomName,
        },
      };
    },
    linkWorker: () => ({
      body: prepareBody(CREEP_BODIES.linkWorker),
      memory: {},
    }),

    labWorker: () => ({
      body: prepareBody(CREEP_BODIES.labWorker),
      memory: {},
    }),
    worker: spawn => ({
      body: prepareBody(
        boostReady(spawn && spawn.room ? spawn.room.name : "", "worker", "KH")
          ? CREEP_BODIES.workerBoosted
          : CREEP_BODIES.worker,
      ),
      memory: {
        working: false,
      },
    }),

    mineralMiner: () => ({
      body: prepareBody(CREEP_BODIES.mineralMiner),
      memory: {
        working: false,
      },
    }),

    reserver: () => ({
      body: prepareBody(CREEP_BODIES.reserver),
      memory: {
        working: false,
        targetRoom: null,
      },
    }),

    remoteMiner: () => ({
      body: prepareBody(CREEP_BODIES.remoteMiner),
      memory: {
        working: false,
        targetRoom: null,
      },
    }),

    remoteHauler: () => ({
      body: prepareBody(CREEP_BODIES.remoteHauler),
      memory: {
        working: false,
        targetRoom: null,
      },
    }),

    attacker: () => ({
      body: prepareBody(CREEP_BODIES.attacker),
      memory: {},
    }),

    emergency: () => ({
      body: prepareBody(CREEP_BODIES.worker),
      memory: { working: false },
    }),
  },

  emergencyBody: function () {
    return prepareBody(SPAWN.EMERGENCY_BODY);
  },
  normalWorkerCost: function (spawn) {
    const blueprint = this.blueprints.worker(spawn);
    return blueprint ? bodyCost(blueprint.body) : 0;
  },

  emergencyCost: function () {
    return bodyCost(this.emergencyBody());
  },
  runEmergency: function (spawn, roomName) {
    const body = this.emergencyBody();
    const cost = bodyCost(body);
    if (!spawn || !spawn.room || spawn.room.energyAvailable < cost) {
      return ERR_NOT_ENOUGH_ENERGY;
    }
    const name = `worker_${roomName}_${Game.time}_e`;
    return spawn.spawnCreep(body, name, {
      memory: { role: "worker", homeRoom: roomName, extra: "emergency" },
    });
  },

  creepName: function (role, roomName) {
    return `${role}_${roomName}_${Game.time}`;
  },

  run: function (spawn, role, roomName, threshold, handoffFrom) {
    const blueprintFn = this.blueprints[role];

    if (!blueprintFn) {
      return ERR_INVALID_ARGS;
    }

    const name = this.creepName(role, roomName);
    const blueprint = blueprintFn(spawn, threshold, name);

    if (!blueprint || !blueprint.body || blueprint.body.length === 0) {
      return ERR_INVALID_ARGS;
    }

    const memory = Object.assign(
      { role, homeRoom: roomName },
      blueprint.memory,
    );

    if (handoffFrom) {
      memory.handoffFrom = handoffFrom;
      memory.handoffAt = Game.time;
    }

    return spawn.spawnCreep(blueprint.body, name, { memory });
  },

  runExtra: function (spawn, group, key, roomName) {
    const blueprintFn = this.blueprints[group.role];
    if (!blueprintFn) return ERR_INVALID_ARGS;

    const label = Array.isArray(group.tasks) ? group.tasks.join("+") : "all";
    const name = `${group.role}_${roomName}_${label}_${Game.time}_x`;
    const blueprint = blueprintFn(spawn, undefined, name);
    if (!blueprint) return ERR_INVALID_ARGS;

    const body = group.body ? prepareBody(group.body) : blueprint.body;
    if (!body || body.length === 0) return ERR_INVALID_ARGS;

    const memory = Object.assign(
      { role: group.role, homeRoom: roomName },
      blueprint.memory,
      {
        extra: key,
        tasks: Array.isArray(group.tasks) ? group.tasks.slice() : "all",
        ignoreReserves: group.ignoreReserves === true,
      },
    );

    return spawn.spawnCreep(body, name, { memory });
  },
};

module.exports = factory;
