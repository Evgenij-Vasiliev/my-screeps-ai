const creepFactory = require("creep.factory");
const cpuMonitor = require("cpuMonitor");
const systems = require("systems");
const { preSpawnCandidates, bindHandoff } = require("remote.handoff");
const {
  SPAWN_QUOTA,
  SPAWN,
  MINERAL_MIN_AMOUNT_TO_SPAWN,
  PRESPAWN_THRESHOLD,
  REMOTE,
} = require("./constants");

const REMOTE_ROLES = {
  reserver: true,
  remoteMiner: true,
  remoteHauler: true,
};

function countRoles(creeps) {
  const counts = {};

  for (let i = 0; i < creeps.length; i++) {
    const creep = creeps[i];
    if (!creep) continue;

    if (
      creep.memory.extra !== undefined ||
      (typeof creep.name === "string" && /_e$/.test(creep.name))
    ) {
      continue;
    }

    const role = creep.memory.role;

    if (!SPAWN_QUOTA[role]) continue;

    const threshold = PRESPAWN_THRESHOLD[role];
    if (
      threshold !== undefined &&
      creep.ticksToLive !== undefined &&
      creep.ticksToLive < threshold
    ) {
      continue;
    }

    counts[role] = (counts[role] || 0) + 1;
  }

  return counts;
}

function countExtras(creeps) {
  const counts = {};
  for (let i = 0; i < creeps.length; i++) {
    const creep = creeps[i];
    if (!creep) continue;
    const key = creep.memory.extra;
    if (key === undefined) continue;
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

function countRoleSlots(creeps, role, roomName) {
  let n = 0;

  for (let i = 0; i < creeps.length; i++) {
    const creep = creeps[i];
    if (!creep || !creep.memory) continue;
    if (creep.memory.role !== role) continue;
    if (creep.memory.homeRoom !== roomName) continue;
    if (
      creep.memory.extra !== undefined ||
      (typeof creep.name === "string" && /_e$/.test(creep.name))
    ) {
      continue;
    }
    n++;
  }

  return n;
}

function findFreeSpawn(spawns) {
  for (let i = 0; i < spawns.length; i++) {
    const spawn = spawns[i];
    if (spawn && !spawn.spawning) return spawn;
  }
  return null;
}

function spawnGate() {
  return global.__spawnGate || (global.__spawnGate = {});
}

function scanStagger(roomName) {
  let h = 0;
  for (let i = 0; i < roomName.length; i++) {
    h = (h * 31 + roomName.charCodeAt(i)) % 9973;
  }
  return h % SPAWN.SCAN_INTERVAL;
}

function idleDue(roomName, now, firstScan) {
  return now + SPAWN.SCAN_INTERVAL - (firstScan ? scanStagger(roomName) : 0);
}

function softEnergyBlocked(roomState) {
  const room = roomState.room;
  if (!room || typeof room.energyAvailable !== "number") return false;
  const cap = room.energyCapacityAvailable;
  if (typeof cap !== "number" || cap <= 0) return false;
  return room.energyAvailable < cap * SPAWN.SOFT_ENERGY_RATIO;
}

function run(roomState) {
  const roomName = roomState.roomName;
  const now = Game.time;
  const gate = spawnGate();
  const due = gate[roomName];

  if (due !== undefined && now < due) return;

  if (roomState.spawns.length === 0) {
    gate[roomName] = idleDue(roomName, now, due === undefined);
    return;
  }

  const prof = Memory.cpuSpawnProfile === true;
  let mark = prof ? Game.cpu.getUsed() : 0;

  const counts = countRoles(roomState.creeps);

  if (prof) {
    cpuMonitor.acc("spawn.countRoles", Game.cpu.getUsed() - mark);
    mark = Game.cpu.getUsed();
  }

  if (!counts.worker) {
    const hasWorker = roomState.creeps.some(
      c => c.memory && c.memory.role === "worker",
    );
    if (!hasWorker) {
      const emergencySpawn = findFreeSpawn(roomState.spawns);
      const energy =
        emergencySpawn && emergencySpawn.room
          ? emergencySpawn.room.energyAvailable
          : 0;
      if (!emergencySpawn) {
        gate[roomName] = now + 1;
        return;
      }
      const normalCost = creepFactory.normalWorkerCost(emergencySpawn);
      if (energy >= normalCost) {
      } else if (energy >= creepFactory.emergencyCost()) {
        creepFactory.runEmergency(emergencySpawn, roomName);
        gate[roomName] = now + 1;
        return;
      } else {
        gate[roomName] = now + 1;
        return;
      }
    }
  }

  let spawn = null;
  let findCPU = 0;
  let roomWants = false;

  for (const role in SPAWN_QUOTA) {
    const quota = SPAWN_QUOTA[role];

    if (!quota) continue;

    if ((counts[role] || 0) >= quota) continue;

    if (SPAWN.SOFT_ROLES[role] && softEnergyBlocked(roomState)) continue;

    if (role === "mineralMiner") {
      if (!roomState.mineral || !roomState.mineral.extractorId) continue;
      if (roomState.mineral.amount < MINERAL_MIN_AMOUNT_TO_SPAWN) continue;
    }

    const isRemote = REMOTE_ROLES[role] === true;
    let leaving = null;

    if (isRemote) {
      if (roomName !== REMOTE.HOME_ROOM) continue;

      const candidates = preSpawnCandidates(roomState.creeps, role);

      for (let c = 0; c < candidates.length; c++) {
        if (candidates[c].memory.homeRoom !== roomName) continue;
        leaving = candidates[c];
        break;
      }

      if (
        !leaving &&
        countRoleSlots(roomState.creeps, role, roomName) >= quota
      ) {
        continue;
      }
    }

    roomWants = true;

    if (!spawn) {
      if (prof) {
        const findStart = Game.cpu.getUsed();
        spawn = findFreeSpawn(roomState.spawns);
        findCPU += Game.cpu.getUsed() - findStart;
      } else {
        spawn = findFreeSpawn(roomState.spawns);
      }
      if (!spawn) break;
    }

    const result = creepFactory.run(
      spawn,
      role,
      roomName,
      PRESPAWN_THRESHOLD[role],
      leaving ? leaving.name : null,
    );
    if (result === OK) {
      if (leaving) {
        const name = creepFactory.creepName(role, roomName);
        bindHandoff(leaving, name);
        console.log(
          `PRE-SPAWN: ${name} — замена ${leaving.name} ` +
            `(${role}, ttl ${leaving.ticksToLive}, порог ${PRESPAWN_THRESHOLD[role]})`,
        );
      }
      break;
    }
  }

  const extraGroups = systems.extraCreeps && systems.extraCreeps[roomName];
  if (extraGroups) {
    const extraCounts = countExtras(roomState.creeps);
    for (let g = 0; g < extraGroups.length; g++) {
      const group = extraGroups[g];
      const key =
        roomName +
        "#" +
        group.role +
        ":" +
        (Array.isArray(group.tasks) ? group.tasks.join("+") : "all");
      if (!group.count || (extraCounts[key] || 0) >= group.count) continue;

      if (
        Array.isArray(group.tasks) &&
        group.tasks.indexOf("fillTerminalResources") !== -1 &&
        softEnergyBlocked(roomState)
      ) {
        continue;
      }

      roomWants = true;
      if (!spawn) {
        spawn = findFreeSpawn(roomState.spawns);
        if (!spawn) break;
      }
      if (creepFactory.runExtra(spawn, group, key, roomName) === OK) break;
    }
  }

  gate[roomName] = roomWants
    ? now + 1
    : idleDue(roomName, now, due === undefined);

  if (prof) {
    cpuMonitor.acc("spawn.find", findCPU);
    cpuMonitor.acc("spawn.quotaLoop", Game.cpu.getUsed() - mark - findCPU);
  }
}

module.exports.run = run;
module.exports.countRoles = countRoles;
module.exports.countRoleSlots = countRoleSlots;
module.exports.REMOTE_ROLES = REMOTE_ROLES;
