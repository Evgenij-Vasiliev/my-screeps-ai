const scanner = require("scanner");

function buildMineralState(room) {
  const structureCache = scanner.getStructureCache(room);
  const mineralId = structureCache.mineralId;

  if (!mineralId) return null;

  const mineral = Game.getObjectById(mineralId);
  if (!mineral) return null;

  return {
    id: mineral.id,
    mineralType: mineral.mineralType,
    amount: mineral.mineralAmount,
    extractorId: structureCache.extractorId || null,
    object: mineral,
  };
}

module.exports = { buildMineralState };
