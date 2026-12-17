function idle(roomName) {
  const g = global.__idle || {};
  const lines = [];
  for (const name in Game.creeps) {
    const c = Game.creeps[name];
    if (roomName && c.room.name !== roomName) continue;
    if (c.memory.role !== "worker" && c.memory.role !== "emergency") continue;
    const task = c.memory.taskId ? "задача " + c.memory.taskId : "без задачи";
    const why = g[name] ? " — СТОИТ: " + g[name] : "";
    lines.push(
      name + " [" + (c.memory.tasks ? JSON.stringify(c.memory.tasks) : "все") +
        "] " + task + " e=" + c.store[RESOURCE_ENERGY] + " " +
        c.pos.x + "," + c.pos.y + why,
    );
  }
  return lines.join("\n");
}

module.exports = { idle };
