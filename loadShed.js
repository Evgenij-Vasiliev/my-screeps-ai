"use strict";

const LEVELS = ["off", "lite", "hard", "max"];

const LEVEL_INDEX = {};
for (let i = 0; i < LEVELS.length; i++) {
  LEVEL_INDEX[LEVELS[i]] = i;
}

const BOOL_TRUE_LEVEL = LEVEL_INDEX.lite;

const OFF = LEVEL_INDEX.off;

function readFlag() {
  if (typeof Memory === "undefined" || Memory === null) return undefined;
  return Memory.loadShed;
}

function level() {
  const flag = readFlag();

  if (flag === true) return BOOL_TRUE_LEVEL;

  if (typeof flag === "string") {
    const index = LEVEL_INDEX[flag];
    if (typeof index === "number" && Object.prototype.hasOwnProperty.call(LEVEL_INDEX, flag)) {
      return index;
    }
  }

  return OFF;
}

function name() {
  return LEVELS[level()];
}

function atLeast(requiredLevel) {
  if (typeof requiredLevel !== "string") return false;

  const required = LEVEL_INDEX[requiredLevel];
  if (
    typeof required !== "number" ||
    !Object.prototype.hasOwnProperty.call(LEVEL_INDEX, requiredLevel)
  ) {
    return false;
  }

  return level() >= required;
}

const DEFAULT_THRESHOLDS = {
  lite: 9000,
  hard: 7000,
  max: 5000,
};

const DEFAULT_BUDGET_RATIO = 0.8;

const OVER_BUDGET_LEVEL = LEVEL_INDEX.hard;

function gateStats() {
  const g = global.__loadShedGate;
  if (g) return g;

  global.__loadShedGate = { tick: 0, calls: 0, over: 0, lastUsed: 0 };
  return global.__loadShedGate;
}

function budgetRatio() {
  const value =
    typeof Memory === "undefined" || Memory === null
      ? undefined
      : Memory.loadShedBudgetRatio;

  if (typeof value === "number" && isFinite(value) && value > 0) return value;

  return DEFAULT_BUDGET_RATIO;
}

function limitCPU() {
  if (typeof Game === "undefined" || !Game.cpu) return null;

  const limit = Game.cpu.limit;
  return typeof limit === "number" && isFinite(limit) ? limit : null;
}

function usedCPU() {
  if (typeof Game === "undefined" || !Game.cpu) return null;

  if (typeof Game.cpu.getUsed !== "function") return null;

  const used = Game.cpu.getUsed();
  return typeof used === "number" && isFinite(used) ? used : null;
}

function overBudget() {
  const used = usedCPU();
  const limit = limitCPU();
  const over =
    used !== null && limit !== null && limit > 0 && used > limit * budgetRatio();

  const tick = typeof Game !== "undefined" && typeof Game.time === "number" ? Game.time : 0;
  const g = gateStats();
  if (g.tick !== tick) {
    g.tick = tick;
    g.calls = 0;
    g.over = 0;
  }
  g.calls++;
  if (used !== null) g.lastUsed = used;
  if (over) g.over++;

  return over;
}

function readThresholds() {
  if (typeof Memory === "undefined" || Memory === null) return null;
  const t = Memory.loadShedThresholds;
  return t && typeof t === "object" ? t : null;
}

function thresholds() {
  const custom = readThresholds();
  const out = {
    lite: DEFAULT_THRESHOLDS.lite,
    hard: DEFAULT_THRESHOLDS.hard,
    max: DEFAULT_THRESHOLDS.max,
  };

  if (!custom) return out;

  for (const key in out) {
    const value = custom[key];
    if (typeof value === "number" && isFinite(value)) {
      out[key] = value;
    }
  }

  return out;
}

function bucketLevel() {
  const bucket =
    typeof Game !== "undefined" && Game.cpu ? Game.cpu.bucket : undefined;

  if (typeof bucket !== "number" || !isFinite(bucket)) return OFF;

  const t = thresholds();
  let result = OFF;

  if (bucket < t.lite) result = LEVEL_INDEX.lite;
  if (bucket < t.hard) result = LEVEL_INDEX.hard;
  if (bucket < t.max) result = LEVEL_INDEX.max;

  return result;
}

function effectiveLevel() {
  const budget = overBudget() ? OVER_BUDGET_LEVEL : OFF;

  return Math.max(level(), bucketLevel(), budget);
}

function effectiveAtLeast(requiredLevel) {
  if (typeof requiredLevel !== "string") return false;

  const required = LEVEL_INDEX[requiredLevel];
  if (
    typeof required !== "number" ||
    !Object.prototype.hasOwnProperty.call(LEVEL_INDEX, requiredLevel)
  ) {
    return false;
  }

  return effectiveLevel() >= required;
}

function debug() {
  const t = thresholds();
  const bucket =
    typeof Game !== "undefined" && Game.cpu ? Game.cpu.bucket : undefined;
  const used = usedCPU();
  const limit = limitCPU();
  const over = overBudget();

  return {
    bucket: typeof bucket === "number" ? bucket : null,
    manual: name(),
    manualLevel: level(),
    bucketLevel: bucketLevel(),
    used,
    limit,
    ratio: budgetRatio(),
    overBudget: over,
    gate: typeof global !== "undefined" && global.__loadShedGate
      ? Object.assign({}, global.__loadShedGate)
      : null,
    effective: LEVELS[effectiveLevel()],
    thresholds: t,
    defaults: {
      lite: DEFAULT_THRESHOLDS.lite,
      hard: DEFAULT_THRESHOLDS.hard,
      max: DEFAULT_THRESHOLDS.max,
    },
  };
}

module.exports = {
  LEVELS,
  DEFAULT_THRESHOLDS,
  DEFAULT_BUDGET_RATIO,
  level,
  name,
  atLeast,
  thresholds,
  bucketLevel,
  budgetRatio,
  overBudget,
  effectiveLevel,
  effectiveAtLeast,
  debug,
};
