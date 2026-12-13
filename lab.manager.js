const recipes = require("./lab.recipes");
const log = require("./log");

const labManager = {
  getConfigs: function (mem) {
    const configs = [];
    if (mem.labs) configs.push(mem.labs);
    if (mem.labs2) configs.push(mem.labs2);
    if (mem.labs3) configs.push(mem.labs3);
    if (mem.labs4) configs.push(mem.labs4);
    if (mem.labs5) configs.push(mem.labs5);
    return configs;
  },

  projectedSlot: function (config) {
    if (!config.recipeA || !config.recipeB) return "A";
    const b = config.recipeB;
    if (
      config.reagent1 === b.reagent1 &&
      config.reagent2 === b.reagent2 &&
      config.product === b.product
    ) {
      return "B";
    }
    return "A";
  },

  readySlot: function (room, config) {
    const projected = this.projectedSlot(config);
    if (recipes.reactionReady(room, config, projected)) return projected;
    const other = projected === "A" ? "B" : "A";
    return recipes.reactionReady(room, config, other) ? other : projected;
  },

  runReaction: function (room, config) {
    if (!config) return;

    const lab1 = recipes.labById(room, config.lab1);
    const lab2 = recipes.labById(room, config.lab2);
    const reactor = recipes.labById(room, config.reactor);
    if (!lab1 || !lab2 || !reactor) return;
    if (reactor.cooldown > 0) return;

    if (config.recipeA && config.recipeB) {
      const slot = config.paused === true || !config.active
        ? this.readySlot(room, config)
        : config.active === "B"
          ? "B"
          : "A";
      if (!recipes.reactionReady(room, config, slot)) {
        this.warnOnce(
          "stall:" + room.name + ":" + slot + ":" + config.product,
          `[LabManager] ${room.name}.${slot} (${config.product}) не может вариться: ` +
            `${config.reagent1}=${lab1.store[config.reagent1] || 0} в lab1, ` +
            `${config.reagent2}=${lab2.store[config.reagent2] || 0} в lab2, ` +
            `движку нужно ≥ ${recipes.reactionAmount()}`,
        );
        return;
      }
    } else {
      if (!config.reagent1 || !lab1.store[config.reagent1]) return;
      if (!config.reagent2 || !lab2.store[config.reagent2]) return;
    }

    const result = reactor.runReaction(lab1, lab2);
    if (result !== OK && result !== ERR_TIRED) {
      this.warnOnce(
        "err:" + room.name + ":" + (config.active || "?") + ":" + result,
        `[LabManager] ${room.name}.${config.active || "?"}: реакция ` +
          `${config.reagent1} + ${config.reagent2} → ${config.product} вернула код ${result}`,
      );
    }
  },

  warnOnce: function (key, message) {
    if (!global._labManagerWarn) global._labManagerWarn = {};
    if (global._labManagerWarn[key]) return;
    global._labManagerWarn[key] = true;
    console.log(message);
  },
  run: function (room) {
    try {
      recipes.ensureTriples(room);
    } catch (e) {
      log.warnThrottled(
        "labManager:binding:" + room.name,
        () => `[LabManager] binding ${room.name}: ${e && e.stack ? e.stack : e}`,
      );
    }

    let bootstrapBoostLab = null;
    try {
      bootstrapBoostLab = recipes.ensureBoostLab(room);
    } catch (e) {
      log.warnThrottled(
        "labManager:boostLab:" + room.name,
        () => `[LabManager] boostLab ${room.name}: ${e && e.stack ? e.stack : e}`,
      );
    }

    let configs;
    try {
      recipes.sync(room);
      configs = this.getConfigs(room.memory);
    } catch (e) {
      log.warnThrottled(
        "labManager:plan:" + room.name,
        () => `[LabManager] plan ${room.name}: ${e && e.stack ? e.stack : e}`,
      );
      configs = this.getConfigs(room.memory);
    }

    for (const config of configs) {
      this.runReaction(room, config);
    }

    return bootstrapBoostLab;
  },
};
module.exports = labManager;
