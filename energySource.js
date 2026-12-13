const { STORAGE } = require("./constants");

module.exports = {
  withdrawFromStorage: function (
    creep,
    ignoreReserve = false,
    maxAmount = Infinity,
  ) {
    creep._lastWithdraw = 0;
    const storage = creep.room.storage;
    if (!storage || storage.store[RESOURCE_ENERGY] === 0) return false;

    if (
      !ignoreReserve &&
      creep.memory.ignoreReserves !== true &&
      storage.store[RESOURCE_ENERGY] <= STORAGE.ENERGY_MIN
    ) {
      return false;
    }

    const reserve =
      !ignoreReserve && creep.memory.ignoreReserves !== true
        ? STORAGE.ENERGY_MIN
        : 0;
    const available = storage.store[RESOURCE_ENERGY] - reserve;
    if (available <= 0) return false;

    let amount = Math.min(maxAmount, available);
    if (creep.store && typeof creep.store.getFreeCapacity === "function") {
      amount = Math.min(amount, creep.store.getFreeCapacity(RESOURCE_ENERGY));
    }
    if (amount <= 0) return false;

    const result = Number.isFinite(amount)
      ? creep.withdraw(storage, RESOURCE_ENERGY, amount)
      : creep.withdraw(storage, RESOURCE_ENERGY);

    if (result === ERR_NOT_IN_RANGE) {
      creep.travelTo(storage);
      return true;
    }
    if (result === OK) {
      creep._lastWithdraw = amount;
      return true;
    }
    return false;
  },
};
