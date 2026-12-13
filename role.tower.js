const { TOWER } = require("./constants");

module.exports = {
  run: function (tower, roomData) {
    if (!tower) return;

    const hostiles = roomData.hostiles;
    const hasHostiles = hostiles && hostiles.length > 0;

    if (hasHostiles) {
      const closestHostile = tower.pos.findClosestByRange(hostiles);
      if (closestHostile) {
        tower.attack(closestHostile);
        return;
      }
    }

    if (roomData.canRepair !== true) return;
    if (tower.store[RESOURCE_ENERGY] <= TOWER.REPAIR_ENERGY_MIN) return;

    if (roomData.repairTarget) {
      if (tower.id === roomData.repairTowerId) {
        tower.repair(roomData.repairTarget);
      }
      return;
    }

    if (roomData.woundedCreep) {
      tower.heal(roomData.woundedCreep);
    }
  },
};
