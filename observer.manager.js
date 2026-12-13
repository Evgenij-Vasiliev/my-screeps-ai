"use strict";


const scanner = require("scanner");
const { DEFENSE } = require("./constants");

function findObserver() {
  const cachedId = global._observerId;
  if (cachedId) {
    const live = Game.getObjectById(cachedId);
    if (live) return live;
    global._observerId = null;
  }

  for (const name in Game.rooms) {
    const room = Game.rooms[name];
    if (!room.controller || !room.controller.my) continue;

    const cache = scanner.getStructureCache(room);
    if (!cache || !cache.observerId) continue;

    const observer = Game.getObjectById(cache.observerId);
    if (observer) {
      global._observerId = cache.observerId;
      return observer;
    }
  }

  return null;
}

module.exports = {
  run: function () {
    const observer = findObserver();
    if (!observer) return;

    const rooms = DEFENSE.OBSERVER_SCAN_ROOMS;
    if (!Array.isArray(rooms) || rooms.length === 0) return;

    const roomName = rooms[Game.time % rooms.length];
    if (!roomName) return;

    observer.observeRoom(roomName);
  },
};
