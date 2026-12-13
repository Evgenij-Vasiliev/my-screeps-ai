
const log = require("./log");

function travelTarget(creep, targetRoom) {
  const known = creep.memory.controllerPos;

  if (known) return new RoomPosition(known.x, known.y, targetRoom);

  return new RoomPosition(25, 25, targetRoom);
}

module.exports = {
  run: function (creep) {
    if (creep.spawning) return;

    const targetRoom = creep.memory.targetRoom;

    if (!targetRoom) return;

    if (creep.room.name !== targetRoom) {
      creep.travelTo(travelTarget(creep, targetRoom));
      return;
    }

    const controller = creep.room.controller;

    if (!controller) {
      log.warnThrottled(
        "reserver:noController:" + targetRoom,
        `[reserver] в ${targetRoom} нет контроллера — резервировать нечего`,
      );
      return;
    }

    if (controller.my) {
      log.warnThrottled(
        "reserver:ownController:" + targetRoom,
        `[reserver] ${targetRoom} — своя комната, резервация невозможна`,
      );
      return;
    }

    const known = creep.memory.controllerPos;

    if (!known || known.x !== controller.pos.x || known.y !== controller.pos.y) {
      creep.memory.controllerPos = { x: controller.pos.x, y: controller.pos.y };
    }

    if (!creep.pos.isNearTo(controller)) {
      creep.travelTo(controller);
      return;
    }

    creep.reserveController(controller);
  },
};
