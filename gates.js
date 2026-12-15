const loadShed = require("loadShed");
const systems = require("systems");
const energyPolicy = require("./energy.policy");
const { SPAWN } = require("./constants");

const REASON = {
  switch: "выключено тумблером в systems.js",
  hard: "нагрузка CPU: shed hard",
  lite: "нагрузка CPU: shed lite",
  low: "расширения заполнены меньше порога (energyLow)",
  ladder: "лестница энергии: склад ниже порога",
};

const RULES = {
  fillSpawnsExtensions: {},
  fillPowerSpawnPower: { hard: true, ladder: true },
  fillPowerSpawnEnergy: { hard: true, ladder: true },
  fillFactoryEnergy: { hard: true, ladder: true },
  collectFactoryBattery: { hard: true },
  fillTerminalEnergy: { hard: true, low: true },
  fillTerminalResources: { hard: true },
  fillTowers: { ladder: true },
  repairStructures: { lite: true, low: true, ladder: true },
  buildStructures: { lite: true, low: true, ladder: true },
  upgradeController: {},
  labManager: { ladder: true },
};

let room = null;
let shed = 0;
let energyLow = false;

function begin(r) {
  room = r;
  shed = loadShed.effectiveLevel();
  energyLow =
    !!r &&
    typeof r.energyAvailable === "number" &&
    typeof r.energyCapacityAvailable === "number" &&
    r.energyAvailable < r.energyCapacityAvailable * SPAWN.FILL_PRIORITY_RATIO;
}

function blocked(name) {
  const rule = RULES[name];
  if (!rule) return "нет такого правила в gates.js";
  if (!systems[name]) return REASON.switch;
  if (rule.hard && shed >= 2) return REASON.hard;
  if (rule.lite && shed >= 1) return REASON.lite;
  if (rule.low && energyLow) return REASON.low;
  if (rule.ladder && !energyPolicy.allows(room, name)) return REASON.ladder;
  return null;
}

function allowed(name) {
  return blocked(name) === null;
}

function explain(roomName) {
  const r = Game.rooms[roomName];
  if (!r) return "комната " + roomName + " не видна";
  begin(r);
  const energy =
    r.storage && r.storage.store ? r.storage.store[RESOURCE_ENERGY] || 0 : 0;
  const lines = ["Комната " + roomName + ", энергия склада " + energy];
  for (const name in RULES) {
    const why = blocked(name);
    lines.push((why === null ? "ДА   " : "НЕТ  ") + name + (why ? " — " + why : ""));
  }
  return lines.join("\n");
}

module.exports = { begin, blocked, allowed, explain };
