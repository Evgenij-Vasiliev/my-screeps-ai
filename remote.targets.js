
function objectInRoom(id, roomName) {
  const object = id ? Game.getObjectById(id) : null;

  if (!object || !object.pos || object.pos.roomName !== roomName) return null;

  return object;
}

function roomScopedTarget(creep, key, roomName) {
  const id = creep.memory[key];
  if (!id) return null;

  const object = objectInRoom(id, roomName);
  if (object) return object;

  delete creep.memory[key];
  return null;
}

module.exports = { roomScopedTarget, objectInRoom };
