
const { activePairs, cleanupStaleHandoff } = require("remote.handoff");
const { REMOTE } = require("./constants");

function byRoomOwnerPriority(a, b) {
  const pa = roomOwnerPriority(a);
  const pb = roomOwnerPriority(b);
  if (pa !== pb) return pa - pb;
  return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
}

function roomOwnerPriority(creep) {
  if (creep.memory[REMOTE.HANDOFF_TO]) return -1;
  const ttl = creep.ticksToLive;
  if (typeof ttl !== "number") return 1e6;
  return ttl;
}

function slotsUsed(list, inPair) {
  let hasPair = false;
  let count = 0;
  for (let i = 0; i < list.length; i++) {
    if (inPair[list[i].name]) hasPair = true;
    else count++;
  }
  return count + (hasPair ? 1 : 0);
}

function assignTargetRoom(role, creeps) {
  cleanupStaleHandoff(role, creeps);

  const remoteRooms = REMOTE.ROOMS;
  const roomCount = remoteRooms.length;

  const pairs = activePairs(role, creeps).pairs;

  const inPair = {};
  for (let i = 0; i < pairs.length; i++) {
    inPair[pairs[i].leaving.name] = true;
    inPair[pairs[i].successor.name] = true;
  }

  const maxHolders = role === "remoteHauler" ? REMOTE.HAULERS_PER_ROOM : 1;

  const perRoom =
    roomCount === 0
      ? 0
      : Math.min(maxHolders, Math.max(1, Math.ceil(creeps.length / roomCount)));

  for (let i = 0; i < creeps.length; i++) {
    const room = creeps[i].memory.targetRoom;
    if (room && remoteRooms.indexOf(room) === -1) {
      creeps[i].memory.targetRoom = null;
    }
  }

  for (let i = 0; i < pairs.length; i++) {
    const leaving = pairs[i].leaving;
    const successor = pairs[i].successor;
    if (!leaving.memory.targetRoom) continue;

    if (successor.memory.targetRoom !== leaving.memory.targetRoom) {
      console.log(
        `HANDOFF: ${successor.name} наследует ${leaving.memory.targetRoom} ` +
          `у ${leaving.name} (ttl ${leaving.ticksToLive})`,
      );
      successor.memory.targetRoom = leaving.memory.targetRoom;
    }
  }

  const holders = {};
  const unassigned = [];

  for (let i = 0; i < creeps.length; i++) {
    const creep = creeps[i];
    const room = creep.memory.targetRoom;

    if (!room) {
      unassigned.push(creep);
      continue;
    }

    if (!holders[room]) holders[room] = [];
    holders[room].push(creep);
  }

  for (let i = 0; i < roomCount; i++) {
    const room = remoteRooms[i];
    const list = holders[room];
    if (!list || list.length === 0) continue;
    if (slotsUsed(list, inPair) <= perRoom) continue;

    list.sort(byRoomOwnerPriority);
    let free = perRoom - (list.some(c => inPair[c.name]) ? 1 : 0);

    for (let k = 0; k < list.length; k++) {
      const creep = list[k];
      if (inPair[creep.name]) continue;
      if (free > 0) {
        free--;
        continue;
      }
      if (creep.memory.targetRoom !== null) creep.memory.targetRoom = null;
      unassigned.push(creep);
    }
  }

  const freeSlots = [];
  for (let slot = 0; slot < perRoom; slot++) {
    for (let i = 0; i < roomCount; i++) {
      const room = remoteRooms[i];
      if (slotsUsed(holders[room] || [], inPair) <= slot) freeSlots.push(room);
    }
  }

  const takeFreeRoom = creep => {
    if (freeSlots.length === 0) {
      if (creep.memory.targetRoom !== null) creep.memory.targetRoom = null;
      return;
    }

    const room = freeSlots.shift();
    if (creep.memory.targetRoom !== room) creep.memory.targetRoom = room;
  };

  for (let i = 0; i < unassigned.length; i++) {
    takeFreeRoom(unassigned[i]);
  }
}

module.exports = {
  assignTargetRoom,

  run: function () {
    const reservers = [];
    const remoteMiners = [];
    const remoteHaulers = [];

    for (const name in Game.creeps) {
      const creep = Game.creeps[name];
      if (!creep || !creep.memory) continue;

      const role = creep.memory.role;
      if (role === "reserver") reservers.push(creep);
      else if (role === "remoteMiner") remoteMiners.push(creep);
      else if (role === "remoteHauler") remoteHaulers.push(creep);
    }

    assignTargetRoom("reserver", reservers);
    assignTargetRoom("remoteMiner", remoteMiners);
    assignTargetRoom("remoteHauler", remoteHaulers);
  },
};
