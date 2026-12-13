
const ROOM_ROLES = {
  CORE: "core",

  SUPPORT: "support",

  REMOTE: "remote",

  EXPANSION: "expansion",

  UNDEFINED: "undefined",
};

const VALID_ROLES = new Set(Object.values(ROOM_ROLES));

function getRoomRole(room) {
  const stored = room.memory.role;
  if (stored && VALID_ROLES.has(stored)) {
    return stored;
  }
  return ROOM_ROLES.UNDEFINED;
}

module.exports = { ROOM_ROLES, getRoomRole };
