const { CPU } = require("./constants");

function heap() {
  if (!global.__cpuMonitor) {
    global.__cpuMonitor = {
      enabled: true,
      startCPU: 0,
      roleCPU: {},
      detail: false,
      profiledTicks: 0,
      verboseIn: CPU.VERBOSE_INTERVAL,
      stats: { total: 0, count: 0 },
      roleStats: {},
      average: 0,
      creeps: 0,
    };
  }
  return global.__cpuMonitor;
}

function countCreeps() {
  const creeps = Game.creeps;
  let n = 0;
  for (const name in creeps) {
    if (creeps[name]) n++;
  }
  return n;
}

module.exports = {
  startTick() {
    const g = heap();

    if (Memory.cpuMonitorEnabled === false) {
      g.enabled = false;
      return;
    }

    const avg = g.average;
    const bucket = Game.cpu.bucket;

    g.enabled = true;
    g.startCPU = Game.cpu.getUsed();
    g.roleCPU = {};
    g.detail =
      avg <= Game.cpu.limit * CPU.DETAIL_GATE_PCT && bucket === CPU.FULL_BUCKET;

    const manual = Memory.cpuMonitorVerbose;
    let autoDue = false;
    if (manual !== true && manual !== false) {
      g.verboseIn = (g.verboseIn === undefined ? CPU.VERBOSE_INTERVAL : g.verboseIn) - 1;
      if (g.verboseIn <= 0) {
        g.verboseIn = CPU.VERBOSE_INTERVAL;
        autoDue = true;
      }
    }

    g.verboseNow =
      g.detail && bucket === CPU.FULL_BUCKET && (manual === true || autoDue);
  },

  trackRole(role, callback) {
    const g = heap();

    if (!g.enabled || !g.detail) {
      callback();
      return;
    }

    const before = Game.cpu.getUsed();
    callback();
    g.roleCPU[role] = (g.roleCPU[role] || 0) + (Game.cpu.getUsed() - before);
  },

  subsystemsEnabled() {
    return heap().detail;
  },

  acc(role, cpu) {
    const g = heap();
    if (!g.enabled || !g.detail) return;
    g.roleCPU[role] = (g.roleCPU[role] || 0) + cpu;
  },

  verboseEnabled() {
    const g = heap();
    if (!g.enabled || !g.detail) return false;

    const manual = Memory.cpuMonitorVerbose;
    if (manual === true) return true;
    if (manual === false) return false;

    return g.verboseNow === true;
  },

  endTick() {
    const g = heap();
    if (!g.enabled) return;

    const totalUsed = Game.cpu.getUsed() - g.startCPU;

    g.stats.total += totalUsed;
    g.stats.count++;
    g.average = g.stats.total / g.stats.count;

    for (const role in g.roleCPU) {
      const s = (g.roleStats[role] = g.roleStats[role] || { sum: 0, max: 0 });
      const used = g.roleCPU[role];
      s.sum += used;
      if (used > s.max) s.max = used;
    }
    if (g.detail) g.profiledTicks++;

    if (g.verboseNow) g.verboseIn = CPU.VERBOSE_INTERVAL;

    if (g.stats.count >= CPU.AVERAGE_WINDOW) {
      g.stats.total = 0;
      g.stats.count = 0;
    }

    if (Game.time % CPU.REPORT_INTERVAL !== 0) return;

    const bucket = Game.cpu.bucket;
    const windowTicks = CPU.REPORT_INTERVAL;
    const profiled = g.profiledTicks;

    let subsystems;
    let profilable;
    if (profiled > 0) {
      subsystems = {};
      for (const role in g.roleStats) {
        subsystems[role] = +(g.roleStats[role].sum / profiled).toFixed(4);
      }
      profilable = true;
    } else if (Memory.cpuStats && Memory.cpuStats.subsystems) {
      subsystems = Memory.cpuStats.subsystems;
      profilable = false;
    } else {
      subsystems = {};
      profilable = false;
    }

    const creepCount = profilable || g.verboseNow ? countCreeps() : 0;

    Memory.cpuStats = {
      total: g.stats.total,
      count: g.stats.count,
      average: g.average,
      bucket,
      creeps: creepCount,
      subsystems,
    };
    g.roleStats = {};
    g.profiledTicks = 0;

    const perCreep =
      creepCount > 0 ? (totalUsed / creepCount).toFixed(3) : "n/a";
    const bucketStatus =
      bucket < CPU.BUCKET_CRITICAL ? `⚠️ КРИТИЧНО: ${bucket}` : String(bucket);

    console.log(`================ [ TICK: ${Game.time} ] ================`);
    console.log(
      `CPU: ${totalUsed.toFixed(2)} | AVG(${
        CPU.AVERAGE_WINDOW
      }): ${g.average.toFixed(2)} | BKT: ${bucketStatus}`,
    );
    console.log(`Крипов: ${creepCount} | CPU/крип: ${perCreep}`);

    const sortedRoles = Object.entries(subsystems)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);

    if (!profilable && !g.detail) {
      console.log(
        `--- ПОДРОБНЫЙ ЗАМЕР ВЫКЛЮЧЕН (тик дороже CPU.DETAIL_GATE_PCT = ${
          CPU.DETAIL_GATE_PCT * 100
        }% лимита) — показан прошлый срез ---`,
      );
    } else {
      console.log(
        `--- TOP ПОДСИСТЕМЫ (CPU/тик за ${profiled} профилированных тиков из ${windowTicks}) ---`,
      );
    }
    for (const [role, used] of sortedRoles) {
      console.log(` ${role.padEnd(20)} ${used.toFixed(3)}`);
    }
    console.log(`-------------------------------------------------`);
  },

  snapshot() {
    const g = heap();
    return {
      enabled: g.enabled,
      detail: g.detail,
      profiledTicks: g.profiledTicks,
      verboseIn: g.verboseIn,
      verboseNow: g.verboseNow === true,
      average: g.average,
      windowCount: g.stats.count,
      roleCPU: Object.assign({}, g.roleCPU),
    };
  },
};
