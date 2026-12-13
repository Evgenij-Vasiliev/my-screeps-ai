
function isCombatHostile(creep) {
  const body = creep && creep.body;
  if (!body) return false;
  for (let i = 0; i < body.length; i++) {
    const type = body[i].type;
    if (type === ATTACK || type === RANGED_ATTACK || type === HEAL) {
      return true;
    }
  }
  return false;
}

function getHostiles(room) {
  if (!global._hostileScan) global._hostileScan = {};
  const cached = global._hostileScan[room.name];
  if (cached && cached.tick === Game.time) return cached.creeps;
  const creeps = room.find(FIND_HOSTILE_CREEPS);
  global._hostileScan[room.name] = { tick: Game.time, creeps };
  return creeps;
}

module.exports = { isCombatHostile, getHostiles };
