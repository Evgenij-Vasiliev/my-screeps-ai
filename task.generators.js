const taskManager = require("task.manager");
const systems = require("systems");
const energyPolicy = require("./energy.policy");
// Числа повреждённых структур берутся из кэша сканера, а НЕ из room.manager.
// Это принципиально: room.manager сам подключает task.generators
// (room.manager.js, строка с require("./task.generators")), поэтому обратный
// require создавал цикл и на шарде падал с
// «Circular reference to module 'room.manager'» — движок Screeps, в отличие
// от Node, циклы не разрешает. Направление «generators → scanner» ациклично:
// scanner зависит только от constants.
const scanner = require("scanner");
const {
  POWER_SPAWN,
  STORAGE,
  FACTORY,
  TERMINAL_SUPPLY,
  TOWER,
  TASK_CONFIG,
  CONTROLLER,
} = require("./constants");

const TASK_TYPE = "fillSpawnsExtensions";

// Поля, по которым задача считается дублем (задание 9 плана).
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

function needsEnergy(target) {
  return neededEnergy(target) > 0;
}

function generateFillSpawnsExtensions(roomState) {
  if (!systems.fillSpawnsExtensions) return;
  const { storage, spawns, extensions, room } = roomState;

  if (!storage) {
    return;
  }

  // ── Дешёвый отсев: есть ли в комнате куда заливать вообще ────────────
  // energyAvailable/energyCapacityAvailable — суммы по ВСЕМ spawn и extension
  // комнаты, их считает движок (@types/screeps:4321-4328: «Total amount of
  // energy available in all spawns and extensions in the room»). Равенство
  // означает «полны все»: тогда needsEnergy() ложно для каждого из ~60
  // объектов комнаты, и обход не нашёл бы ни одного кандидата.
  //
  // Замер shard3 29.09.2026 (scripts/cpu.peaks.measure.js, флаг
  // Memory.cpuGenProfile, 92 окна): во ВСЕХ 5 комнатах империи
  // energyAvailable == energyCapacityAvailable (12600/12600, 10000/10000,
  // 11600/11600, 10600/10600, 12600/12600) и needy = 0, а обход 285 объектов
  // обходился в 0.7921 CPU/тик — 77 % всего блока taskManager и ~18 % расхода
  // империи. Результат генератора при этом пустой: ни одной задачи.
  //
  // Проверка типов — для офлайн-тестов: у заглушки roomState этих полей нет,
  // и тогда генератор работает как раньше (обход), а не молча выключается.
  const roomEnergy = room && room.energyAvailable;
  if (
    typeof roomEnergy === "number" &&
    roomEnergy === room.energyCapacityAvailable
  ) {
    return;
  }

  const roomName = roomState.roomName;

  // ── Гейт по глубине очереди (решение человека 30.09.2026) ────────────
  // Пока свободных (никем не зарезервированных) задач этого типа в комнате
  // уже не меньше TASK_CONFIG.FILLSPAWNS_QUEUE_GATE, сканировать
  // spawn/extension нечего: свободную задачу воркер и так найдёт, а скан
  // стоит 0.021-0.025 CPU на неполную комнату за тик
  // (scripts/task.manager.bench.js, реплика цикла, N=300).
  //
  // Замер состояния очередей shard3 30.09.2026 (read-only): в 4 комнатах из 5
  // в очереди 12-18 задач, свободных 10-16, воркеров 2 на комнату.
  // freeTasks — O(1) по счётчику индекса (task.manager.js, freeTasks).
  //
  // Гейт НЕ меняет ни addTask, ни FIFO, ни потолок постановки: он лишь
  // пропускает скан, когда очередь и без него не пуста. Откат — поставить
  // TASK_CONFIG.FILLSPAWNS_QUEUE_GATE = 0.
  const gate = TASK_CONFIG.FILLSPAWNS_QUEUE_GATE;
  if (gate > 0 && taskManager.freeTasks(roomName, TASK_TYPE) >= gate) {
    return;
  }

  // storage.id читается один раз на комнату, а не на каждого кандидата:
  // свойство игрового объекта — вызов функции (см. комментарий в needsEnergy).
  const storageId = storage.id;

  // Один проход по двум спискам вместо spawns.concat(extensions): раньше на
  // каждую комнату за тик создавался промежуточный массив на 60+ элементов.
  const groups = [spawns, extensions];

  for (let g = 0; g < groups.length; g++) {
    const list = groups[g];

    for (let i = 0; i < list.length; i++) {
      const target = list[i];

      // Стоимость для бюджета — реальная потребность цели, а не полный
      // рюкзак 1600: иначе одна задача на extension забирала бы весь
      // периодный лимит spawn. neededEnergy читает .energy один раз.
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

      // addTask возвращает false, когда на эту комнату и тип в этом тике уже
      // поставлен потолок TASK_CONFIG.MAX_NEW_TASKS_PER_TYPE_PER_TICK
      // (task.manager.js:253-255). Дальше ни одна задача не добавится —
      // прекращаем обход, не строя ключи дублей для остальных кандидатов.
      if (!taskManager.addTask(roomName, TASK_TYPE, candidate)) {
        return;
      }
    }
  }
}

// Поля, по которым задача считается дублем (задание 9 плана).
const FIELDS_POWERSPAWNPOWER = ["type", "targetId", "resourceType"];

function isDuplicatePowerSpawnPowerTask(roomName, candidate) {
  return taskManager.hasDuplicate(
    roomName,
    "fillPowerSpawnPower",
    candidate,
    FIELDS_POWERSPAWNPOWER,
  );
}

// Поля, по которым задача считается дублем (задание 9 плана).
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

// Поля, по которым задача считается дублем (задание 9 плана).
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

  // Партия уже лежит в фабрике — подвоз не нужен, производство решит
  // factory.manager. Буфера 2000 больше нет: одна задача = ровно 600.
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

// Поля, по которым задача считается дублем (задание 9 плана).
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

// Поля, по которым задача считается дублем (задание 9 плана).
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

  if (terminal.store[RESOURCE_ENERGY] > TERMINAL_SUPPLY.ENERGY_TARGET) {
    // Излишек в терминале: везём обратно в хранилище.
    const back = {
      type: "transfer",
      sourceId: terminal.id,
      targetId: storage.id,
      resourceType: RESOURCE_ENERGY,
      // Расхода нет: энергия возвращается в Storage. Классификация всё равно
      // обязательна — energy.policy не пропускает энергетическую задачу без
      // направления, а budgetCost 0 объявлен явно, чтобы 0 не считался
      // «стоимость не определена» (energy.policy.isEnergyTask).
      direction: "storage",
      budgetCost: 0,
    };
    if (
      storage.store.getFreeCapacity() > 0 &&
      !isDuplicateFillTerminalEnergyTask(roomName, back)
    ) {
      taskManager.addTask(roomName, "fillTerminalEnergy", back);
    }
    return;
  }

  if (terminal.store[RESOURCE_ENERGY] >= TERMINAL_SUPPLY.ENERGY_TARGET) {
    return;
  }

  if (!energyPolicy.allows(Game.rooms[roomName], "fillTerminalEnergy")) {
    return;
  }

  // Стоимость рейса: дефицит до цели, но не больше 500 —
  // как у towers/repair/build (один рейс воркера, energy.policy.taskBudgetCost).
  const need = Math.min(
    TERMINAL_SUPPLY.ENERGY_TARGET - terminal.store[RESOURCE_ENERGY],
    500,
  );

  const candidate = {
    type: "transfer",
    sourceId: storage.id,
    targetId: terminal.id,
    resourceType: RESOURCE_ENERGY,
    // Бюджет направления "terminal" (BUDGET VERSION 15). Раньше задача шла
    // без direction/стоимости и проходила бесплатно — живой замер shard3
    // показал charged 300 из 30 000 при 750 000 энергии в терминалах.
    // Стоимость — сколько энергии задачи не хватает до цели, не больше рейса.
    reserve: need,
    maxEnergy: need,
    budgetCost: need,
    direction: "terminal",
  };

  if (isDuplicateFillTerminalEnergyTask(roomName, candidate)) {
    return;
  }

  taskManager.addTask(roomName, "fillTerminalEnergy", candidate);
}

// Поля, по которым задача считается дублем (задание 9 плана).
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

  // ── Слив: терминал → склад ────────────────────────────────────────────
  // Только излишек сверх «keep + заказанное сетью», партией не меньше batch.
  // Энергию не трогаем; power, наоборот, сливаем. На комнату — не больше
  // одной задачи: все задачи слива имеют один sourceId/targetId, поэтому
  // проверка по этим двум полям отсекает вторую.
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

      // Некуда сливать — оставляем в терминале (рынок продаст излишек).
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
      break; // одна задача слива на комнату за тик
    }
  }

  // ── Доливка: склад → терминал до keep ─────────────────────────────────
  // Пока висит задача слива, доливку не ставим: иначе воркеры будут
  // возить один и тот же ресурс в обе стороны.
  if (drainBusy) return;

  for (const resourceType in storage.store) {
    if (resourceType === RESOURCE_ENERGY || resourceType === RESOURCE_POWER) {
      continue;
    }

    if (storage.store[resourceType] === 0) {
      continue;
    }

    const currentInTerminal = terminal.store[resourceType] || 0;
    if (currentInTerminal >= keep) {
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

// Поля, по которым задача считается дублем (задание 9 плана).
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
    // .energy — алиас store[RESOURCE_ENERGY] (@types/screeps:5343-5355):
    // чтение свойства дешевле, чем store[RESOURCE_ENERGY] (замер 30.09.2026,
    // scripts/task.manager.bench.js, случай 12d: обращение к store + вызов
    // getCapacity стоит 0.0193 CPU на 62 объекта, алиасы — 0.0034).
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

// Поля, по которым задача считается дублем (задание 9 плана).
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
    // Дороги воркерам больше не ставим: их ремонтируют башни. Дальние
    // дороги сейчас не используются (будут нужны на этапе дальней добычи).

    // Группы структур (spawns/towers/extensions/links/labs и остальные) —
    // числами. Дескрипторы собираются в один массив на вызов.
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

  // Фолбэк для старого кэша в heap и для фикстур тестов: объекты, уже
  // собранные вызывающим кодом.
  const damagedStructures = roomState.damagedStructures;
  if (!damagedStructures) return;

  for (let i = 0; i < damagedStructures.length; i++) {
    const structure = damagedStructures[i];
    if (structure.structureType === "road") continue;
    if (!isBelowRepairThreshold(structure.hits, structure.hitsMax)) continue;
    addRepairTask(roomName, structure.id);
  }
}

/**
 * Структура ниже порога ремонта: hits вдвое хуже максимума.
 *
 * `REPAIR_THRESHOLD_RATIO` = 0.5, сравнение `hits < hitsMax * 0.5` записано
 * как `hits * (1 / 0.5) < hitsMax`, то есть `hits * 2 < hitsMax`: так в
 * горячем цикле нет ни деления, ни дробного множителя (элементов сотни,
 * проверка идёт каждый тик). Числа приходят либо из кэша сканера (дороги),
 * либо с живых объектов (группы структур); undefined (источник без снимка)
 * не проходит проверку.
 *
 * @param {number|undefined} hits
 * @param {number|undefined} hitsMax
 * @returns {boolean}
 */
function isBelowRepairThreshold(hits, hitsMax) {
  return (
    typeof hits === "number" &&
    typeof hitsMax === "number" &&
    hits * (1 / REPAIR_THRESHOLD_RATIO) < hitsMax
  );
}

/**
 * Живой объект ещё повреждён.
 *
 * Нужно только для дорог: их hits взяты из кэша сканера (возраст до
 * CACHE.REFRESH_INTERVAL тиков), поэтому кандидат проверяется по-настоящему.
 * Кандидатов единицы, а дорог в списке сотни — резолв идёт только по
 * прошедшим порог, обычно это 0 объектов.
 *
 * @param {string} id
 * @returns {boolean}
 */
function isLiveDamaged(id) {
  const live = Game.getObjectById(id);
  return !!live && live.hits < live.hitsMax;
}

/** Ставит repair-задачу, если такой ещё нет. */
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

/**
 * Множество targetId, уже стоящих в очереди задач указанного типа.
 * Собирается один раз, чтобы проверка дублей не была O(кандидаты x очередь).
 * @param {string} roomName
 * @param {string} taskType
 * @returns {Set<string>}
 */
function collectTargetIds(roomName, taskType) {
  const ids = new Set();
  const tasks =
    Memory.rooms &&
    Memory.rooms[roomName] &&
    Memory.rooms[roomName].tasks &&
    Memory.rooms[roomName].tasks[taskType];

  if (tasks) {
    for (let i = 0; i < tasks.length; i++) {
      // null — надгробие задачи, завершённой в этом тике.
      if (tasks[i]) ids.add(tasks[i].targetId);
    }
  }

  return ids;
}

function generateBuildStructures(roomState) {
  if (!systems.buildStructures) return;

  const { roomName } = roomState;

  // Стройплощадки комнаты из общего индекса — без перебора всей Империи
  // на каждую комнату за тик.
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

// Поля, по которым задача считается дублем (задание 9 плана).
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

  if (controller.ticksToDowngrade >= CONTROLLER.DOWNGRADE_MIN) {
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
  generateFillTerminalResources,
  generateFillTowers,
  generateRepairStructures,
  generateBuildStructures,
  generateUpgradeController,
};
