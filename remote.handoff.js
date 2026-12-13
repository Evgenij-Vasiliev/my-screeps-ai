
const { REMOTE, PRESPAWN_THRESHOLD } = require("./constants");

function thresholdOf(role) {
  return PRESPAWN_THRESHOLD[role];
}

function pendingTtl(role) {
  const threshold = thresholdOf(role) || 0;
  return threshold * 2;
}

function isPreSpawnCandidate(creep, threshold) {
  return (
    threshold !== undefined &&
    creep.ticksToLive !== undefined &&
    creep.ticksToLive <= threshold
  );
}

function hasPendingSuccessor(creep, maxPendingAge) {
  const boundName = creep.memory[REMOTE.HANDOFF_TO];
  if (!boundName) return false;
  if (Game.creeps[boundName]) return true;

  const boundAt = creep.memory[REMOTE.HANDOFF_AT];
  if (typeof boundAt !== "number") return true;

  return Game.time - boundAt <= maxPendingAge;
}

function preSpawnCandidates(creeps, role) {
  const threshold = thresholdOf(role);
  const maxPendingAge = pendingTtl(role);
  const candidates = [];

  for (let i = 0; i < creeps.length; i++) {
    const creep = creeps[i];
    if (!creep || !creep.memory) continue;
    if (creep.memory.role !== role) continue;
    if (!isPreSpawnCandidate(creep, threshold)) continue;
    if (hasPendingSuccessor(creep, maxPendingAge)) continue;
    candidates.push(creep);
  }

  candidates.sort((a, b) => a.ticksToLive - b.ticksToLive);
  return candidates;
}

function cleanupStaleHandoff(role, creeps) {
  const maxPendingAge = pendingTtl(role);
  let cleaned = 0;

  for (let i = 0; i < creeps.length; i++) {
    const creep = creeps[i];
    if (!creep || !creep.memory) continue;
    if (creep.memory.role !== role) continue;
    if (!creep.memory[REMOTE.HANDOFF_TO]) continue;
    if (hasPendingSuccessor(creep, maxPendingAge)) continue;

    delete creep.memory[REMOTE.HANDOFF_TO];
    delete creep.memory[REMOTE.HANDOFF_AT];
    cleaned++;
  }

  return cleaned;
}

function bindHandoff(leaving, successorName) {
  if (!leaving || !leaving.memory || !successorName) return;

  leaving.memory[REMOTE.HANDOFF_TO] = successorName;
  leaving.memory[REMOTE.HANDOFF_AT] = Game.time;
}

function activePairs(role, creeps) {
  const threshold = thresholdOf(role);
  const pairs = [];
  const unpaired = [];

  for (let i = 0; i < creeps.length; i++) {
    const successor = creeps[i];
    if (!successor || !successor.memory) continue;
    if (successor.memory.role !== role) continue;

    const leavingName = successor.memory[REMOTE.HANDOFF_FROM];
    if (!leavingName) continue;

    const leaving = Game.creeps[leavingName];

    const intact =
      !!leaving &&
      !!leaving.memory &&
      leaving.memory.role === role &&
      leaving.memory[REMOTE.HANDOFF_TO] === successor.name;

    if (
      !intact ||
      (!isPreSpawnCandidate(leaving, threshold) &&
        !isPreSpawnCandidate(successor, threshold))
    ) {
      delete successor.memory[REMOTE.HANDOFF_FROM];
      unpaired.push(successor);
      continue;
    }

    pairs.push({ leaving: leaving, successor: successor });
  }

  return { pairs: pairs, unpaired: unpaired };
}

function isRemoteRole(role) {
  return (
    role === "reserver" || role === "remoteMiner" || role === "remoteHauler"
  );
}

module.exports = {
  isPreSpawnCandidate,
  preSpawnCandidates,
  bindHandoff,
  cleanupStaleHandoff,
  activePairs,
  isRemoteRole,
};
