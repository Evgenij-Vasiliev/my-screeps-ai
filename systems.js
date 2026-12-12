/**
 * ВЫКЛЮЧАТЕЛЬ СИСТЕМ.
 *
 * true  — система включена (работает как обычно)
 * false — система выключена
 *
 * Комнаты выключаются по имени комнаты, например:  E35S37: false,
 * Кроме тумблеров здесь живут рычаги управления: budgetShares — доли бюджета энергии по направлениям.
 */
module.exports = {
  // ── империя ────────────────────────────────────────────────
  roomManager: true, // вся комнатная логика
  terminalNetwork: true, // межкомнатная логистика
  marketManager: true, // рынок
  // Военный блок. observer — обход дальних комнат (необязательная подсистема,
  // пропускается при критичном bucket); defense — скан угроз и Memory.attackAlert
  // (не пропускается). Роль атакующего выключается отдельно, в списке ролей.
  observer: true,
  defense: true,
  // Дальний контур: назначение creep.memory.targetRoom дальним ролям
  // (remote.manager.js). Роли запускаются отдельно, тумблерами ниже — этот
  // флаг выключает только раздачу комнат: крипы с targetRoom = null ждут и
  // ничего не делают, дальше их можно снять тумблерами ролей и квотой.
  remote: true,

  // ── комната ────────────────────────────────────────────────
  labManager: true, // лаборатории
  spawnManager: true, // спавн крипов
  creeps: true, // исполнение ролей
  towers: true, // башни
  linkManager: true, // линки
  factoryManager: true, // фабрика
  powerSpawnManager: true, // powerSpawn

  // ── крипы ──────────────────────────────────────────────────
  // true — бусты разрешены; включает их лестница энергии (порог boost в
  // constants.js ENERGY_POLICY), а не этот тумблер.
  boostManager: true,

  // ── роли (false — роль не работает и не спавнится) ─────────
  miner: true,
  linkWorker: true,
  labWorker: true,
  mineralMiner: true,
  worker: true,
  // Дальний контур. Каждая роль — отдельный тумблер: роли исполняет
  // room.manager (ROLES), а квота и спавн живут отдельно в SPAWN_QUOTA.
  //
  // ВАЖНО: false останавливает ИСПОЛНЕНИЕ, но НЕ спавн — квоту проверяет
  // spawn.manager, и он про эти флаги не знает (как и про attacker, см. ниже).
  // Крип с выключенной ролью продолжит спавниться и будет стоять без действий.
  // Полный откат — SPAWN_QUOTA.remote* = 0 (живые крипы доживают срок сами,
  // suicide не делаем) либо systems.remote = false: тогда targetRoom перестаёт
  // раздаваться, все дальние крипы ждут с targetRoom = null и ничего не тратят.
  //
  // Порядок выключения при аварии: сначала remoteHauler (майнер наполнит
  // контейнер и встанет), затем remoteMiner, затем reserver (контроллер
  // деградирует, ёмкость источника падает до 1500 — добыча не останавливается).
  reserver: true,
  remoteMiner: true,
  remoteHauler: true,
  // false — роли не работают, но спавн по квоте остаётся: чтобы полностью
  // убрать атаккеров, нужно ещё SPAWN_QUOTA.attacker = 0 (см. точку отката
  // в constants.js).
  attacker: true,

  // ── генераторы задач (false — новые задачи не ставятся) ────
  // ЕДИНЫЙ ИСТОЧНИК ИСТИНЫ (правка 05.10.2026). Раньше эти же 11 имён
  // дублировались булевыми флагами в constants/tasks.js (TASK_CONFIG), и
  // гейт room/run.js требовал И то, И другое — решало более строгое.
  // Значения разошлись: здесь fillPowerSpawnPower/Energy, fillFactoryEnergy,
  // collectFactoryBattery и fillTerminalResources стояли true, а в TASK_CONFIG
  // — false. Из-за этого фабрика и powerSpawn НЕ РАБОТАЛИ, хотя выключатель
  // показывал «включено»: живой замер tick 83451761 — фабрики с 32-452
  // энергии при требуемых 600 (COMMODITIES: battery = 600 energy -> 50),
  // powerSpawn с power 11-88 и энергией 6-38 при требуемых 50
  // (engine power-spawns/process-power.js). Флаги из TASK_CONFIG удалены,
  // теперь выключение системы — только здесь.
  fillSpawnsExtensions: true,
  fillPowerSpawnPower: true,
  fillPowerSpawnEnergy: true,
  fillTerminalEnergy: true,
  // fillTerminalResources: false — это РЕЖИМ, а не просто выключение: true
  // означает «лить в терминал всё, чего меньше 10 000» (task/gen.terminal.js),
  // false — «грузить только заявки сети» (Memory.rooms[].terminalExports).
  // Оставлено false осознанно: живой замер tick ~83451500 показал терминалы,
  // занятые на ~250 000 из 300 000 (энергия ~100k + ресурсы ~145k), поэтому
  // режим «лить всё» залил бы остаток места и вытеснил довоз реагентов.
  fillTerminalResources: true,
  fillFactoryEnergy: true,
  collectFactoryBattery: true,
  fillTowers: true,
  repairStructures: true,
  buildStructures: true,
  upgradeController: true,

  // ── дополнительные крипы по комнатам (сверх квоты SPAWN_QUOTA) ──
  // count: 0 — не спавнить; иначе держим столько крипов этой группы.
  // tasks: список задач или "all" (все задачи). Допустимые имена:
  //   fillSpawnsExtensions  — заправка спавнов и extension
  //   fillTowers            — заправка башен
  //   fillTerminalEnergy    — энергия в терминал
  //   fillTerminalResources — прочие ресурсы в терминал
  //   fillFactoryEnergy     — энергия в фабрику
  //   collectFactoryBattery — вывоз батареек с фабрики
  //   fillPowerSpawnPower   — power в powerSpawn
  //   fillPowerSpawnEnergy  — энергия в powerSpawn
  //   repairStructures      — ремонт
  //   buildStructures       — стройка
  //   upgradeController     — апгрейд контроллера
  // body: части тела; не задано — берётся CREEP_BODIES роли.
  // ignoreReserves: true — брать энергию в обход резервов склада/терминала.
  // Слив терминала: по одному воркеру на комнату, единственная задача —
  // переброска излишков терминала (сверх TERMINAL_SUPPLY.RESOURCE_KEEP) на
  // склад. Тело carry-heavy: он стоит между терминалом и хранилищем, move
  // нужны только чтобы дойти от спавна.
  extraCreeps: {
    E36S38: [
      {
        role: "worker",
        count: 0,
        tasks: ["upgradeController"],
        body: { work: 5, carry: 5, move: 5 },
        ignoreReserves: true,
      },
      {
        role: "worker",
        count: 0,
        tasks: ["fillTerminalResources"],
        body: { work: 0, carry: 40, move: 10 },
        ignoreReserves: true,
      },
      {
        role: "worker",
        count: 0,
        tasks: ["fillFactoryEnergy", "collectFactoryBattery"],
        body: { work: 0, carry: 12, move: 6 },
        ignoreReserves: true,
      },
    ],
    E35S37: [
      {
        role: "worker",
        count: 0,
        tasks: ["upgradeController"],
        body: { work: 5, carry: 5, move: 5 },
        ignoreReserves: true,
      },
      {
        role: "worker",
        count: 0,
        tasks: ["fillSpawnsExtensions"],
        body: { work: 0, carry: 1, move: 1 },
        ignoreReserves: true,
      },
      {
        role: "worker",
        count: 0,
        tasks: ["fillFactoryEnergy", "collectFactoryBattery"],
        body: { work: 0, carry: 12, move: 6 },
        ignoreReserves: true,
      },
    ],
    E35S39: [
      {
        role: "worker",
        count: 0,
        tasks: ["upgradeController"],
        body: { work: 5, carry: 5, move: 5 },
        ignoreReserves: true,
      },
      {
        role: "worker",
        count: 0,
        tasks: ["fillSpawnsExtensions"],
        body: { work: 0, carry: 1, move: 1 },
        ignoreReserves: true,
      },
    ],
    E37S37: [
      {
        role: "worker",
        count: 0,
        tasks: ["upgradeController"],
        body: { work: 5, carry: 5, move: 5 },
        ignoreReserves: true,
      },
      {
        role: "worker",
        count: 0,
        tasks: ["fillTerminalEnergy"],
        body: { work: 0, carry: 15, move: 5 },
        ignoreReserves: true,
      },
    ],
    E37S38: [
      {
        role: "worker",
        count: 0,
        tasks: ["upgradeController"],
        body: { work: 5, carry: 5, move: 5 },
        ignoreReserves: true,
      },
      {
        role: "worker",
        count: 0,
        tasks: ["fillFactoryEnergy", "collectFactoryBattery"],
        body: { work: 0, carry: 12, move: 6 },
        ignoreReserves: true,
      },
    ],
  },

  // ── энергетическая лестница ────────────────────────────────
  // Пороги живут в constants.js (ENERGY_POLICY) и здесь не дублируются.
  // energyPolicy: false — лестница выключена, все подсистемы работают по
  // своим тумблерам выше (аварийный режим).
  energyPolicy: true,
  // Участие подсистемы в лестнице:
  //   true  — включает/выключает лестница по запасу склада;
  //   false — лестница не управляет, решает только тумблер выше.
  // Закупки рынка выключены до роста склада (решение владельца 30.10.2026).
  policy: {
    towers: true,
    repair: true,
    build: true,
    upgrade: true,
    labs: true,
    boost: true,
    factory: true,
    marketSell: true,
    marketBuy: true,
    powerSpawn: true,
  },

  // ── бюджет энергии: доли направлений ───────────────────────
  // Рычаг управления. Лимит направления за период = доход периода × доля / 10000.
  // Сумма долей обязана оставаться 10 000.
  budgetShares: {
    storage: 1900, // гарантированный рост Storage
    spawn: 3950, // содержание флота
    controller: 100,
    towers: 1200,
    repair: 200,
    build: 100,
    factory: 1300, // источник кредитов
    labs: 150,
    terminal: 450,
    powerSpawn: 400,
    buffer: 250, // копится под экспансию в SK-комнату, не трогать
  },

  // ── комнаты (по имени комнаты) ─────────────────────────────
  // E35S37: false,
};
