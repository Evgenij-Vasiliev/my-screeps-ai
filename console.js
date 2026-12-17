const gates = require("./gates");

const ROOM_NAME = /^[EW]\d+[NS]\d+$/;

function check(roomName, task) {
  if (!ROOM_NAME.test(String(roomName))) {
    return "неверное имя комнаты: " + roomName;
  }
  if (!gates.RULES[task]) {
    return (
      "нет такой задачи: " +
      task +
      ". Есть: " +
      Object.keys(gates.RULES).join(", ")
    );
  }
  return null;
}

function setManual(roomName, task, value) {
  const bad = check(roomName, task);
  if (bad) return bad;

  if (value === null) {
    const book = Memory.manual;
    const entry = book && book[roomName];
    if (!entry || entry[task] === undefined) {
      return roomName + " " + task + ": уже автоматически";
    }
    delete entry[task];
    if (Object.keys(entry).length === 0) delete book[roomName];
    if (Object.keys(book).length === 0) delete Memory.manual;
    return roomName + " " + task + ": снято, решает gates.js";
  }

  if (!Memory.manual) Memory.manual = {};
  const entry = Memory.manual[roomName] || (Memory.manual[roomName] = {});
  if (entry[task] !== value) entry[task] = value;
  return roomName + " " + task + ": вручную " + value;
}

function manual(roomName) {
  const book = Memory.manual;
  if (!book || Object.keys(book).length === 0) return "ручных указаний нет";
  const lines = [];
  for (const r in book) {
    if (roomName && r !== roomName) continue;
    for (const task in book[r])
      lines.push(r + " " + task + ": " + book[r][task]);
  }
  return lines.length
    ? lines.join("\n")
    : "ручных указаний нет для " + roomName;
}

function install() {
  global.off = (roomName, task) => setManual(roomName, task, "off");
  global.on = (roomName, task) => setManual(roomName, task, "on");
  global.auto = (roomName, task) => setManual(roomName, task, null);
  global.manual = manual;
  global.explain = gates.explain;
  global.idle = roomName => require("./diagnostics").idle(roomName);
}

module.exports = { install, setManual, manual };

// off("E35S39", "upgradeController") запрещает задачу в комнате;
// on("E35S39", "upgradeController") разрешает её в обход лестницы энергии и режима экономии CPU, но не в обход тумблера в systems.js;
// auto("E35S39", "upgradeController") снимает ручное указание, этой команды в нашем составе не было, без неё вернуться к автоматике нельзя;
// manual() показывает все указания, manual("E35S39") только для комнаты;
// explain("E35S39") и idle("E35S39") теперь тоже работают напрямую.
