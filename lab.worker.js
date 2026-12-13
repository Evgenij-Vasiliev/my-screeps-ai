
const { LAB_WORKER, LAB_BOOST, STORAGE } = require("./constants");
const recipes = require("./lab.recipes");
const energyPolicy = require("./energy.policy");
const LAB_CAPACITY = LAB_WORKER.CAPACITY;
const MIN_UNLOAD = LAB_WORKER.PRODUCT_UNLOAD_AT;

function heap() {
  if (!global._labWorker) {
    global._labWorker = { idx: {}, scanAt: {}, noCfgAt: {} };
  }
  return global._labWorker;
}

function boostResources() {
  const cached = global._labBoostResources;
  if (cached && cached.tick === Game.time) return cached.list;

  const list = [];
  const seen =  ({});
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

  global._labBoostResources = { tick: Game.time, list };
  return list;
}

function actIfNear(creep, target, fn) {
  if (!creep.pos.isNearTo(target)) {
    creep.travelTo(target);
    return ERR_NOT_IN_RANGE;
  }
  return fn();
}

module.exports = {
  findSource: function (room, resource, targetLab) {
    const terminal = room.terminal;
    const storage = room.storage;

    if (resource === RESOURCE_ENERGY) {
      if (
        storage &&
        (storage.store[RESOURCE_ENERGY] || 0) > STORAGE.ENERGY_MIN
      ) {
        return storage;
      }
      return null;
    }

    if (terminal && terminal.store[resource] > 0) return terminal;
    if (storage && storage.store[resource] > 0) return storage;

    const configs = this.getConfigs(room);
    for (let i = 0; i < configs.length; i++) {
      const config = configs[i].config;
      const lab = recipes.labById(room, config.lab1);
      if (!lab || lab === targetLab) continue;
      if ((lab.store[resource] || 0) > 0) return lab;

      const lab2 = recipes.labById(room, config.lab2);
      if (!lab2 || lab2 === targetLab) continue;
      if ((lab2.store[resource] || 0) > 0) return lab2;
    }
    return null;
  },

  findDest: function (room) {
    const terminal = room.terminal;
    const storage = room.storage;
    if (terminal && terminal.store.getFreeCapacity() > 0) return terminal;
    if (storage && storage.store.getFreeCapacity() > 0) return storage;
    return null;
  },

  getConfigs: function (room) {
    const mem = room.memory;
    const configs = [];
    if (mem.labs) configs.push({ key: "labs", config: mem.labs });
    if (mem.labs2) configs.push({ key: "labs2", config: mem.labs2 });
    if (mem.labs3) configs.push({ key: "labs3", config: mem.labs3 });
    if (mem.labs4) configs.push({ key: "labs4", config: mem.labs4 });
    if (mem.labs5) configs.push({ key: "labs5", config: mem.labs5 });

    const boostLabs = mem.boostLabs;
    if (boostLabs) {
      for (const resource in boostLabs) {
        const id = boostLabs[resource];
        if (id) {
          configs.push({
            key: "boostLab" + resource,
            config: { lab1: id, boost: [resource] },
          });
        }
      }
    } else if (mem.boostLab) {
      configs.push({
        key: "boostLab",
        config: { lab1: mem.boostLab, boost: boostResources() },
      });
    }
    return configs;
  },

  getRotatedConfigs: function (room) {
    const configs = this.getConfigs(room);
    if (configs.length === 0) return configs;

    const h = heap();
    let idx = h.idx[room.name] || 0;
    if (idx >= configs.length) idx = 0;
    h.idx[room.name] = (idx + 1) % configs.length;

    const rotated = [];
    for (let i = 0; i < configs.length; i++) {
      rotated.push(configs[(idx + i) % configs.length]);
    }
    return rotated;
  },

  run: function (creep) {
    if (!creep || !creep.room) return;


    if (!creep.memory.task) {
      const h = heap();
      const roomName = creep.room.name;

      const nextScan = h.scanAt[roomName];
      if (nextScan && Game.time < nextScan) return;

      const configs = this.getRotatedConfigs(creep.room);

      if (configs.length === 0) {
        const said = h.noCfgAt[roomName];
        if (!said || Game.time - said >= 50) {
          creep.say("❌ нет конфига");
          h.noCfgAt[roomName] = Game.time;
        }
        h.scanAt[roomName] = Game.time + LAB_WORKER.IDLE_SCAN_INTERVAL;
        return;
      }

      const freeCapacity = creep.store.getFreeCapacity();

      for (let i = 0; i < configs.length; i++) {
        const boostConfig = configs[i].config;
        if (!boostConfig.boost) continue;
        const boostLab = recipes.labById(creep.room, boostConfig.lab1);
        if (!boostLab) continue;

        const roomCap = creep.room.energyCapacityAvailable;
        if (
          typeof creep.room.energyAvailable === "number" &&
          typeof roomCap === "number" &&
          roomCap > 0 &&
          creep.room.energyAvailable < roomCap * LAB_BOOST.ENERGY_PAUSE_RATIO
        ) {
          break;
        }

        const curEnergy = boostLab.store[RESOURCE_ENERGY] || 0;
        const target = LAB_BOOST.ENERGY_TARGET;
        const carriesEnergy = (creep.store[RESOURCE_ENERGY] || 0) > 0;

        const curMineral = boostLab.mineralType;
        const leftover = curMineral ? boostLab.store[curMineral] || 0 : 0;
        if (
          curMineral &&
          leftover > 0 &&
          (leftover < 30 || !boostResources().includes(curMineral))
        ) {
          creep.memory.task = "clear_lab";
          creep.memory.resource = curMineral;
          creep.memory.targetId = boostConfig.lab1;
          creep.memory.labKey = configs[i].key;
          break;
        }

        if (curEnergy >= target) continue;

        const energySrc = this.findSource(
          creep.room,
          RESOURCE_ENERGY,
          boostLab,
        );
        if (!energySrc) continue;

        creep.memory.task = "load_lab1";
        creep.memory.resource = RESOURCE_ENERGY;
        creep.memory.sourceId = energySrc.id;
        creep.memory.targetId = boostConfig.lab1;
        creep.memory.labKey = configs[i].key;
        creep.memory.amount = Math.min(
          target - curEnergy,
          energySrc.store[RESOURCE_ENERGY] || 0,
          creep.store.getFreeCapacity(),
        );
        break;
      }

      for (let pass = 1; pass <= 2 && !creep.memory.task; pass++) {
        for (const { key, config } of configs) {
          if (creep.memory.task) break;
          const lab1 = recipes.labById(creep.room, config.lab1);
          const lab2 = recipes.labById(creep.room, config.lab2);
          const reactor = recipes.labById(creep.room, config.reactor);

          if (config.boost) continue;

          if (!lab1 || !lab2 || !reactor) continue;

          if (pass === 1) {
            for (const res in lab1.store) {
              if (res !== config.reagent1 && lab1.store[res] > 0) {
                creep.memory.task = "clear_lab";
                creep.memory.resource = res;
                creep.memory.targetId = config.lab1;
                creep.memory.labKey = key;
                break;
              }
            }
            if (creep.memory.task) break;

            for (const res in lab2.store) {
              if (res !== config.reagent2 && lab2.store[res] > 0) {
                creep.memory.task = "clear_lab";
                creep.memory.resource = res;
                creep.memory.targetId = config.lab2;
                creep.memory.labKey = key;
                break;
              }
            }
            if (creep.memory.task) break;

            for (const res in reactor.store) {
              if (res !== config.product && reactor.store[res] > 0) {
                creep.memory.task = "clear_lab";
                creep.memory.resource = res;
                creep.memory.targetId = config.reactor;
                creep.memory.labKey = key;
                break;
              }
            }
            if (creep.memory.task) break;

            if ((reactor.store[config.product] || 0) >= MIN_UNLOAD) {
              creep.memory.task = "unload_reactor";
              creep.memory.resource = config.product;
              creep.memory.targetId = config.reactor;
              creep.memory.labKey = key;
              break;
            }

            const reactionNeed = recipes.reactionAmount();
            if ((lab1.store[config.reagent1] || 0) < reactionNeed) {
              const critSrc1 = this.findSource(
                creep.room,
                config.reagent1,
                lab1,
              );
              if (critSrc1) {
                creep.memory.task = "load_lab1";
                creep.memory.resource = config.reagent1;
                creep.memory.sourceId = critSrc1.id;
                creep.memory.targetId = config.lab1;
                creep.memory.labKey = key;
                creep.memory.amount = Math.min(
                  LAB_CAPACITY - (lab1.store[config.reagent1] || 0),
                  critSrc1.store[config.reagent1],
                  creep.store.getFreeCapacity(),
                );
                break;
              }
            }
            if ((lab2.store[config.reagent2] || 0) < reactionNeed) {
              const critSrc2 = this.findSource(
                creep.room,
                config.reagent2,
                lab2,
              );
              if (critSrc2) {
                creep.memory.task = "load_lab2";
                creep.memory.resource = config.reagent2;
                creep.memory.sourceId = critSrc2.id;
                creep.memory.targetId = config.lab2;
                creep.memory.labKey = key;
                creep.memory.amount = Math.min(
                  LAB_CAPACITY - (lab2.store[config.reagent2] || 0),
                  critSrc2.store[config.reagent2],
                  creep.store.getFreeCapacity(),
                );
                break;
              }
            }
          } else {
            const cur1 = lab1.store[config.reagent1] || 0;
            if (cur1 < LAB_CAPACITY) {
              const needed1 = LAB_CAPACITY - cur1;
              const carries1 = (creep.store[config.reagent1] || 0) > 0;
              if (carries1 || needed1 >= freeCapacity) {
                const src = this.findSource(creep.room, config.reagent1, lab1);
                if (src) {
                  creep.memory.task = "load_lab1";
                  creep.memory.resource = config.reagent1;
                  creep.memory.sourceId = src.id;
                  creep.memory.targetId = config.lab1;
                  creep.memory.labKey = key;
                  creep.memory.amount = Math.min(
                    needed1,
                    src.store[config.reagent1],
                    creep.store.getFreeCapacity(),
                  );
                  break;
                }
              }
            }

            const cur2 = lab2.store[config.reagent2] || 0;
            if (cur2 < LAB_CAPACITY) {
              const needed2 = LAB_CAPACITY - cur2;
              const carries2 = (creep.store[config.reagent2] || 0) > 0;
              if (carries2 || needed2 >= freeCapacity) {
                const src = this.findSource(creep.room, config.reagent2, lab2);
                if (src) {
                  creep.memory.task = "load_lab2";
                  creep.memory.resource = config.reagent2;
                  creep.memory.sourceId = src.id;
                  creep.memory.targetId = config.lab2;
                  creep.memory.labKey = key;
                  creep.memory.amount = Math.min(
                    needed2,
                    src.store[config.reagent2],
                    creep.store.getFreeCapacity(),
                  );
                  break;
                }
              }
            }
          }
        }
      }

      if (!creep.memory.task) {
        h.scanAt[roomName] = Game.time + LAB_WORKER.IDLE_SCAN_INTERVAL;
        return;
      }
    }


    if (creep.memory.task === "clear_lab") {
      const target = Game.getObjectById(creep.memory.targetId);
      const dest = this.findDest(creep.room);
      if (!target || !dest) {
        creep.memory.task = null;
        return;
      }

      if (creep.store[creep.memory.resource] === 0) {
        if ((target.store[creep.memory.resource] || 0) === 0) {
          creep.memory.task = null;
          return;
        }
        const r = actIfNear(creep, target, () =>
          creep.withdraw(target, creep.memory.resource),
        );
        if (r !== OK && r !== ERR_NOT_IN_RANGE) creep.memory.task = null;
      } else {
        const r = actIfNear(creep, dest, () =>
          creep.transfer(dest, creep.memory.resource),
        );
        if (r === OK || r === ERR_FULL) creep.memory.task = null;
      }
      return;
    }

    if (creep.memory.task === "unload_reactor") {
      const reactor = Game.getObjectById(creep.memory.targetId);
      const dest = this.findDest(creep.room);
      if (!dest) {
        creep.say("❌ некуда");
        creep.memory.task = null;
        return;
      }

      if (creep.store[creep.memory.resource] === 0) {
        if (!reactor || (reactor.store[creep.memory.resource] || 0) === 0) {
          creep.memory.task = null;
          return;
        }
        const r = actIfNear(creep, reactor, () =>
          creep.withdraw(reactor, creep.memory.resource),
        );
        if (r !== OK && r !== ERR_NOT_IN_RANGE) creep.memory.task = null;
      } else {
        const r = actIfNear(creep, dest, () =>
          creep.transfer(dest, creep.memory.resource),
        );
        if (r === OK || r === ERR_FULL) creep.memory.task = null;
      }
      return;
    }

    if (
      creep.memory.task === "load_lab1" ||
      creep.memory.task === "load_lab2"
    ) {
      const src =
        Game.getObjectById(creep.memory.sourceId) ||
        this.findSource(creep.room, creep.memory.resource);
      const dest = Game.getObjectById(creep.memory.targetId);
      if (!src || !dest) {
        creep.memory.task = null;
        return;
      }

      if (creep.store[creep.memory.resource] === 0) {
        const have = src.store[creep.memory.resource] || 0;
        if (have === 0) {
          creep.memory.task = null;
          return;
        }
        const want = creep.memory.amount;
        const amount =
          typeof want === "number" && want > 0 ? Math.min(want, have) : have;
        const r = actIfNear(creep, src, () =>
          creep.withdraw(src, creep.memory.resource, amount),
        );
        if (r === OK) {
          if (creep.memory.resource === RESOURCE_ENERGY) {
            energyPolicy.chargeDirectWithdrawal("labs", amount);
          }
          delete creep.memory.amount;
        }
        else if (r !== ERR_NOT_IN_RANGE) creep.memory.task = null;
      } else {
        const r = actIfNear(creep, dest, () =>
          creep.transfer(dest, creep.memory.resource),
        );
        if (r === OK || r === ERR_FULL) creep.memory.task = null;
      }
      return;
    }
  },
};
