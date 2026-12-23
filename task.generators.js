const taskManager = require("task.manager");
const systems = require("systems");
const energyPolicy = require("./energy.policy");
const scanner = require("scanner");
const {
  POWER_SPAWN,
  FACTORY,
  TERMINAL_SUPPLY,
  TOWER,
  TASK_CONFIG,
} = require("./constants");

const TASK_TYPE = "fillSpawnsExtensions";

const FIELDS_FILLSPAWNS = ["type", "targetId", "sourceId", "resourceType"];

function isDuplicateTask(roomName, candidate) {
  return taskManager.hasDuplicate(
    roomName,
    "fillSpawnsExtensions",
    candidate,
    FIELDS_FILLSPAWNS,
  );
}

function neededEnergy(target) {
  if (!target) return 0;
  const capacity = target.energyCapacity;
  if (typeof capacity !== "number") return 0;
  const energy = target.energy;
  if (typeof energy !== "number") return 0;
  return energy < capacity ? capacity - energy : 0;
}

function generateFillSpawnsExtensions(roomState) {
  if (!systems.fillSpawnsExtensions) return;
  const { storage, spawns, extensions, room } = roomState;

  if (!storage) {
    return;
  }

  const roomEnergy = room && room.energyAvailable;
  if (
    typeof roomEnergy === "number" &&
    roomEnergy === room.energyCapacityAvailable
  ) {
    return;
  }

  const roomName = roomState.roomName;

  const gate = TASK_CONFIG.FILLSPAWNS_QUEUE_GATE;
  if (gate > 0 && taskManager.freeTasks(roomName, TASK_TYPE) >= gate) {
    return;
  }

  const storageId = storage.id;

  const groups = [spawns, extensions];

  for (let g = 0; g < groups.length; g++) {
    const list = groups[g];

    for (let i = 0; i < list.length; i++) {
      const target = list[i];

      const need = neededEnergy(target);
      if (need <= 0) {
        continue;
      }
      const candidate = {
        type: "transfer",
        sourceId: storageId,
        targetId: target.id,
        resourceType: RESOURCE_ENERGY,
        reserve: need,
        maxEnergy: need,
        budgetCost: need,
        direction: "spawn",
        mandatory: true,
      };

      if (isDuplicateTask(roomName, candidate)) {
        continue;
      }

      if (!taskManager.addTask(roomName, TASK_TYPE, candidate)) {
        return;
      }
    }
  }
}

const FIELDS_POWERSPAWNPOWER = ["type", "targetId", "resourceType"];

function isDuplicatePowerSpawnPowerTask(roomName, candidate) {
  return taskManager.hasDuplicate(
    roomName,
    "fillPowerSpawnPower",
    candidate,
    FIELDS_POWERSPAWNPOWER,
  );
}

const FIELDS_POWERSPAWNENERGY = [
  "type",
  "sourceId",
  "targetId",
  "resourceType",
];

function isDuplicatePowerSpawnEnergyTask(roomName, candidate) {
  return taskManager.hasDuplicate(
    roomName,
    "fillPowerSpawnEnergy",
    candidate,
    FIELDS_POWERSPAWNENERGY,
  );
}

function generateFillPowerSpawnPower(roomState) {
  if (!systems.fillPowerSpawnPower) return;
  const { powerSpawn, storage, terminal, roomName } = roomState;

  if (!powerSpawn) {
    return;
  }

  if (powerSpawn.store[RESOURCE_POWER] >= POWER_SPAWN.POWER_MIN) {
    return;
  }

  const needed = powerSpawn.store.getFreeCapacity(RESOURCE_POWER);
  if (needed <= 0) {
    return;
  }

  const storagePower = storage ? storage.store[RESOURCE_POWER] : 0;
  const terminalPower = terminal ? terminal.store[RESOURCE_POWER] : 0;

  if (storagePower + terminalPower < needed) {
    return;
  }

  const candidate = {
    type: "transfer",
    targetId: powerSpawn.id,
    resourceType: RESOURCE_POWER,
  };

  if (isDuplicatePowerSpawnPowerTask(roomName, candidate)) {
    return;
  }

  taskManager.addTask(roomName, "fillPowerSpawnPower", candidate);
}

function generateFillPowerSpawnEnergy(roomState) {
  if (!systems.fillPowerSpawnEnergy) return;
  const { powerSpawn, storage, roomName } = roomState;

  if (!storage) {
    return;
  }

  if (!powerSpawn) {
    return;
  }

  if (!energyPolicy.allows(Game.rooms[roomName], "fillPowerSpawnEnergy")) {
    return;
  }

  if (powerSpawn.store[RESOURCE_ENERGY] >= POWER_SPAWN.ENERGY_MIN) {
    return;
  }

  const needed = powerSpawn.store.getFreeCapacity(RESOURCE_ENERGY);
  if (needed <= 0) {
    return;
  }

  if (storage.store[RESOURCE_ENERGY] < needed) {
    return;
  }

  const candidate = {
    type: "transfer",
    sourceId: storage.id,
    targetId: powerSpawn.id,
    resourceType: RESOURCE_ENERGY,
    reserve: 500,
    maxEnergy: 500,
    direction: "powerSpawn",
  };

  if (isDuplicatePowerSpawnEnergyTask(roomName, candidate)) {
    return;
  }

  taskManager.addTask(roomName, "fillPowerSpawnEnergy", candidate);
}

const FIELDS_FILLFACTORYENERGY = [
  "type",
  "sourceId",
  "targetId",
  "resourceType",
];

function isDuplicateFillFactoryEnergyTask(roomName, candidate) {
  return taskManager.hasDuplicate(
    roomName,
    "fillFactoryEnergy",
    candidate,
    FIELDS_FILLFACTORYENERGY,
  );
}

function generateFillFactoryEnergy(roomState) {
  if (!systems.fillFactoryEnergy) return;
  const { factory, storage, roomName } = roomState;

  if (!storage) {
    return;
  }

  if (!factory) {
    return;
  }

  if ((factory.store[RESOURCE_ENERGY] || 0) >= FACTORY.BATCH_ENERGY) {
    return;
  }

  const candidate = {
    type: "transfer",
    sourceId: storage.id,
    targetId: factory.id,
    resourceType: RESOURCE_ENERGY,
    reserve: 600,
    maxEnergy: 600,
    direction: "factory",
  };

  if (isDuplicateFillFactoryEnergyTask(roomName, candidate)) {
    return;
  }

  taskManager.addTask(roomName, "fillFactoryEnergy", candidate);
}

const FIELDS_COLLECTFACTORYBATTERY = [
  "type",
  "sourceId",
  "targetId",
  "resourceType",
];

function isDuplicateCollectFactoryBatteryTask(roomName, candidate) {
  return taskManager.hasDuplicate(
    roomName,
    "collectFactoryBattery",
    candidate,
    FIELDS_COLLECTFACTORYBATTERY,
  );
}

function generateCollectFactoryBattery(roomState) {
  if (!systems.collectFactoryBattery) return;
  const { factory, storage, roomName } = roomState;

  if (!storage) {
    return;
  }

  if (!factory) {
    return;
  }

  if (factory.store[RESOURCE_BATTERY] === 0) {
    return;
  }

  const candidate = {
    type: "transfer",
    sourceId: factory.id,
    targetId: storage.id,
    resourceType: RESOURCE_BATTERY,
  };

  if (isDuplicateCollectFactoryBatteryTask(roomName, candidate)) {
    return;
  }

  taskManager.addTask(roomName, "collectFactoryBattery", candidate);
}

const FIELDS_FILLTERMINALENERGY = [
  "type",
  "sourceId",
  "targetId",
  "resourceType",
];

function isDuplicateFillTerminalEnergyTask(roomName, candidate) {
  return taskManager.hasDuplicate(
    roomName,
    "fillTerminalEnergy",
    candidate,
    FIELDS_FILLTERMINALENERGY,
  );
}

function generateFillTerminalEnergy(roomState) {
  if (!systems.fillTerminalEnergy) return;
  const { storage, terminal, roomName } = roomState;

  if (!storage || !terminal) {
    return;
  }

  const target = energyPolicy.terminalEnergyTarget(roomName);
  const roomMemory = Memory.rooms && Memory.rooms[roomName];
  const exporting = !!(
    roomMemory &&
    roomMemory.terminalExports &&
    roomMemory.terminalExports[RESOURCE_ENERGY]
  );

  if (terminal.store[RESOURCE_ENERGY] >= target) {
    return;
  }

  if (!energyPolicy.allows(Game.rooms[roomName], "fillTerminalEnergy")) {
    return;
  }

  const need = Math.min(
    target - terminal.store[RESOURCE_ENERGY],
    exporting ? 2000 : 500,
  );

  const candidate = {
    type: "transfer",
    sourceId: storage.id,
    targetId: terminal.id,
    resourceType: RESOURCE_ENERGY,
    reserve: need,
    maxEnergy: need,
    ...(exporting
      ? { budgetCost: 0 }
      : { budgetCost: need, direction: "terminal" }),
  };

  if (isDuplicateFillTerminalEnergyTask(roomName, candidate)) {
    return;
  }

  taskManager.addTask(roomName, "fillTerminalEnergy", candidate);
}

function generateDrainTerminalEnergy(roomState) {
  const { storage, terminal, roomName } = roomState;

  if (!storage || !terminal) {
    return;
  }

  if (
    terminal.store[RESOURCE_ENERGY] <=
    energyPolicy.terminalEnergyTarget(roomName)
  ) {
    return;
  }

  const back = {
    type: "transfer",
    sourceId: terminal.id,
    targetId: storage.id,
    resourceType: RESOURCE_ENERGY,
    direction: "storage",
    budgetCost: 0,
  };
  if (
    storage.store.getFreeCapacity() > 0 &&
    !isDuplicateFillTerminalEnergyTask(roomName, back)
  ) {
    taskManager.addTask(roomName, "fillTerminalEnergy", back);
  }
}

const FIELDS_FILLTERMINALRESOURCE = [
  "type",
  "sourceId",
  "targetId",
  "resourceType",
];

function isDuplicateFillTerminalResourceTask(roomName, candidate) {
  return taskManager.hasDuplicate(
    roomName,
    "fillTerminalResources",
    candidate,
    FIELDS_FILLTERMINALRESOURCE,
  );
}

function generateFillTerminalResources(roomState) {
  if (!systems.fillTerminalResources) return;
  const { storage, terminal, roomName } = roomState;

  if (!storage || !terminal) {
    return;
  }

  const keep = TERMINAL_SUPPLY.RESOURCE_KEEP;
  const batch = TERMINAL_SUPPLY.DRAIN_BATCH;
  const exports = (Memory.rooms[roomName] || {}).terminalExports || {};

  const drainBusy = taskManager.hasDuplicate(
    roomName,
    "fillTerminalResources",
    { type: "transfer", sourceId: terminal.id, targetId: storage.id },
    ["type", "sourceId", "targetId"],
  );

  if (!drainBusy) {
    for (const resourceType in terminal.store) {
      if (resourceType === RESOURCE_ENERGY) continue;

      const amount = terminal.store[resourceType] || 0;
      const reserve = keep + (exports[resourceType] || 0);
      if (amount < reserve + batch) continue;

      if (
        storage.store.getFreeCapacity(resourceType) <
        TERMINAL_SUPPLY.DRAIN_BATCH
      ) {
        continue;
      }

      const drain = {
        type: "transfer",
        sourceId: terminal.id,
        targetId: storage.id,
        resourceType,
      };

      if (isDuplicateFillTerminalResourceTask(roomName, drain)) continue;

      taskManager.addTask(roomName, "fillTerminalResources", drain);
      break;
    }
  }

  if (drainBusy) return;

  for (const resourceType in storage.store) {
    if (resourceType === RESOURCE_ENERGY || resourceType === RESOURCE_POWER) {
      continue;
    }

    if (storage.store[resourceType] === 0) {
      continue;
    }

    const currentInTerminal = terminal.store[resourceType] || 0;
    if (currentInTerminal >= keep + (exports[resourceType] || 0)) {
      continue;
    }

    const candidate = {
      type: "transfer",
      sourceId: storage.id,
      targetId: terminal.id,
      resourceType,
    };

    if (isDuplicateFillTerminalResourceTask(roomName, candidate)) {
      continue;
    }

    taskManager.addTask(roomName, "fillTerminalResources", candidate);
  }
}

const FIELDS_FILLTOWERS = ["type", "targetId", "sourceId", "resourceType"];

function isDuplicateFillTowersTask(roomName, candidate) {
  return taskManager.hasDuplicate(
    roomName,
    "fillTowers",
    candidate,
    FIELDS_FILLTOWERS,
  );
}

function generateFillTowers(roomState) {
  if (!systems.fillTowers) return;
  const { storage, towers, roomName } = roomState;

  if (!storage) {
    return;
  }

  for (const tower of towers) {
    if (tower.energy >= TOWER.SUPPLY_THRESHOLD) {
      continue;
    }

    const candidate = {
      type: "transfer",
      sourceId: storage.id,
      targetId: tower.id,
      resourceType: RESOURCE_ENERGY,
      reserve: 500,
      maxEnergy: 500,
      direction: "towers",
    };

    if (isDuplicateFillTowersTask(roomName, candidate)) {
      continue;
    }

    taskManager.addTask(roomName, "fillTowers", candidate);
  }
}

const REPAIR_THRESHOLD_RATIO = 0.5;

const FIELDS_REPAIR = ["targetId"];

function isDuplicateRepairTask(roomName, candidate) {
  return taskManager.hasDuplicate(
    roomName,
    "repairStructures",
    candidate,
    FIELDS_REPAIR,
  );
}

function generateRepairStructures(roomState) {
  if (!systems.repairStructures) return;

  const { roomName } = roomState;
  const cache = roomState._structureCache;
  const hasNumbers =
    !!cache && !!cache.damagedRoadIds && !!cache.damagedRoadHits;

  if (hasNumbers) {
    const groups = [];
    scanner.collectDamagedStructures(cache, groups);

    for (let i = 0; i < groups.length; i++) {
      const s = groups[i];
      if (!isBelowRepairThreshold(s.hits, s.hitsMax)) continue;
      if (!isLiveDamaged(s.id)) continue;
      addRepairTask(roomName, s.id);
    }

    return;
  }

  const damagedStructures = roomState.damagedStructures;
  if (!damagedStructures) return;

  for (let i = 0; i < damagedStructures.length; i++) {
    const structure = damagedStructures[i];
    if (structure.structureType === "road") continue;
    if (!isBelowRepairThreshold(structure.hits, structure.hitsMax)) continue;
    addRepairTask(roomName, structure.id);
  }
}

function isBelowRepairThreshold(hits, hitsMax) {
  return (
    typeof hits === "number" &&
    typeof hitsMax === "number" &&
    hits * (1 / REPAIR_THRESHOLD_RATIO) < hitsMax
  );
}

function isLiveDamaged(id) {
  const live = Game.getObjectById(id);
  return !!live && live.hits < live.hitsMax;
}

function addRepairTask(roomName, targetId) {
  const existing =
    Memory.rooms &&
    Memory.rooms[roomName] &&
    Memory.rooms[roomName].tasks &&
    Memory.rooms[roomName].tasks.repairStructures;
  if (existing && existing.length >= TASK_CONFIG.MAX_REPAIR_TASKS) return;

  const candidate = {
    type: "repair",
    targetId,
    reserve: 500,
    maxEnergy: 500,
    direction: "repair",
  };

  if (isDuplicateRepairTask(roomName, candidate)) return;

  taskManager.addTask(roomName, "repairStructures", candidate);
}

function collectTargetIds(roomName, taskType) {
  const ids = new Set();
  const tasks =
    Memory.rooms &&
    Memory.rooms[roomName] &&
    Memory.rooms[roomName].tasks &&
    Memory.rooms[roomName].tasks[taskType];

  if (tasks) {
    for (let i = 0; i < tasks.length; i++) {
      if (tasks[i]) ids.add(tasks[i].targetId);
    }
  }

  return ids;
}

function generateBuildStructures(roomState) {
  if (!systems.buildStructures) return;

  const { roomName } = roomState;

  const sites = roomState.constructionSites;
  if (!sites || sites.length === 0) return;

  const queued =
    Memory.rooms &&
    Memory.rooms[roomName] &&
    Memory.rooms[roomName].tasks &&
    Memory.rooms[roomName].tasks.buildStructures;
  if (queued && queued.length >= TASK_CONFIG.MAX_BUILD_TASKS) return;

  const existing = collectTargetIds(roomName, "buildStructures");

  for (let i = 0; i < sites.length; i++) {
    const siteId = sites[i].id;
    if (existing.has(siteId)) continue;

    taskManager.addTask(roomName, "buildStructures", {
      type: "build",
      targetId: siteId,
      reserve: 500,
      maxEnergy: 500,
      direction: "build",
    });
    existing.add(siteId);
  }
}

const FIELDS_UPGRADE = ["targetId"];

function isDuplicateUpgradeTask(roomName, candidate) {
  return taskManager.hasDuplicate(
    roomName,
    "upgradeController",
    candidate,
    FIELDS_UPGRADE,
  );
}

function generateUpgradeController(roomState) {
  if (!systems.upgradeController) return;

  const { controller, storage, roomName } = roomState;

  if (!controller || !storage) {
    return;
  }

  const candidate = {
    type: "upgrade",
    targetId: controller.id,
    reserve: 500,
    maxEnergy: 500,
    direction: "controller",
  };

  if (isDuplicateUpgradeTask(roomName, candidate)) {
    return;
  }

  taskManager.addTask(roomName, "upgradeController", candidate);
}

module.exports = {
  generateFillSpawnsExtensions,
  generateFillPowerSpawnPower,
  generateFillPowerSpawnEnergy,
  generateFillFactoryEnergy,
  generateCollectFactoryBattery,
  generateFillTerminalEnergy,
  generateDrainTerminalEnergy,
  generateFillTerminalResources,
  generateFillTowers,
  generateRepairStructures,
  generateBuildStructures,
  generateUpgradeController,
};
