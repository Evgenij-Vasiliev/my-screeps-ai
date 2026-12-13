const taskManager = require("task.manager");
const roomManager = require("room.manager");
const marketManager = require("market.manager");
const terminalNetwork = require("terminalNetwork");
const cpuMonitor = require("cpuMonitor");
const systems = require("systems");
const observerManager = require("observer.manager");
const defenseManager = require("defense.manager");
const remoteManager = require("remote.manager");
const { CPU } = require("./constants");

module.exports.run = function () {
  cpuMonitor.startTick();

  for (const name in Memory.creeps) {
    if (!Game.creeps[name]) delete Memory.creeps[name];
  }

  if (Memory.keepTemp !== true) {
    for (const key in Memory) {
      if (key.charCodeAt(0) === 95 && key.charCodeAt(1) === 95) {
        delete Memory[key];
      }
    }
  }

  if (Memory.towerState) delete Memory.towerState;

  const bucketLow = Game.cpu.bucket < CPU.BUCKET_CRITICAL;
  if (systems.observer && !bucketLow) {
    cpuMonitor.trackRole("observerManager", () => observerManager.run());
  }
  if (systems.defense) {
    cpuMonitor.trackRole("defenseManager", () => defenseManager.run());
  }

  if (systems.remote) {
    cpuMonitor.trackRole("remoteManager", () => remoteManager.run());
  }

  if (systems.roomManager) roomManager.run();

  if (systems.terminalNetwork) {
    cpuMonitor.trackRole("terminalNetwork", () => terminalNetwork.run());
  }
  if (systems.marketManager) {
    cpuMonitor.trackRole("marketManager", () => marketManager.run());
  }

  cpuMonitor.trackRole("taskCompact", () => taskManager.compactAll());

  cpuMonitor.endTick();
};
