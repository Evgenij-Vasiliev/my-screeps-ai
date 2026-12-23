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

function ship(from, to, resource, amount) {
  if (!ROOM_NAME.test(String(from)) || !ROOM_NAME.test(String(to))) {
    return "неверное имя комнаты";
  }
  if (from === to) return "комнаты совпадают";
  if (RESOURCES_ALL.indexOf(resource) === -1) {
    return "нет такого ресурса: " + resource;
  }
  const count = Math.floor(Number(amount));
  if (!(count > 0)) return "количество должно быть больше нуля";
  const names = [from, to];
  for (let i = 0; i < names.length; i++) {
    const room = Game.rooms[names[i]];
    if (!room || !room.controller || !room.controller.my || !room.terminal) {
      return names[i] + ": нет своего терминала";
    }
  }

  if (!Memory.shipments) Memory.shipments = [];
  const orders = Memory.shipments;
  let order = null;
  for (let i = 0; i < orders.length; i++) {
    const o = orders[i];
    if (o.from === from && o.to === to && o.resource === resource) order = o;
  }
  if (!order) orders.push({ from, to, resource, amount: count });
  else if (order.amount !== count) order.amount = count;
  return "заказ: " + from + " → " + to + " " + count + " " + resource;
}

function shipments() {
  const orders = Memory.shipments;
  if (!orders || orders.length === 0) return "заказов нет";
  return orders
    .map(o => o.from + " → " + o.to + ": " + o.amount + " " + o.resource)
    .join("\n");
}

function unship(from, to, resource) {
  const orders = Memory.shipments;
  if (!orders) return "заказов нет";
  for (let i = 0; i < orders.length; i++) {
    const o = orders[i];
    if (o.from === from && o.to === to && o.resource === resource) {
      orders.splice(i, 1);
      if (orders.length === 0) delete Memory.shipments;
      return "заказ снят: " + from + " → " + to + " " + resource;
    }
  }
  return "такого заказа нет";
}

function install() {
  global.ship = ship;
  global.shipments = shipments;
  global.unship = unship;
  global.off = (roomName, task) => setManual(roomName, task, "off");
  global.on = (roomName, task) => setManual(roomName, task, "on");
  global.auto = (roomName, task) => setManual(roomName, task, null);
  global.manual = manual;
  global.explain = gates.explain;
  global.idle = roomName => require("./diagnostics").idle(roomName);
}

module.exports = { install, setManual, manual, ship, shipments, unship };

// off("E35S39", "upgradeController") запрещает задачу в комнате;
// on("E35S39", "upgradeController") разрешает её в обход лестницы энергии и режима экономии CPU, но не в обход тумблера в systems.js;
// auto("E35S39", "upgradeController") снимает ручное указание, этой команды в нашем составе не было, без неё вернуться к автоматике нельзя;
// manual() показывает все указания, manual("E35S39") только для комнаты;
// explain("E35S39") и idle("E35S39") теперь тоже работают напрямую.
