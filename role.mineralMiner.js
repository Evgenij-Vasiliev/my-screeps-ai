
const roleMineralMiner = {
  run: function (creep, roomState) {
    if (!creep.memory._started) {
      console.log(`[Mineral] ${creep.memory.homeRoom} : mineralMiner started`);
      creep.memory._started = true;
    }

    if (creep.memory.working === undefined) {
      creep.memory.working = false;
    }

    if (creep.memory.working && creep.store.getUsedCapacity() === 0) {
      creep.memory.working = false;
    }
    if (!creep.memory.working && creep.store.getFreeCapacity() === 0) {
      creep.memory.working = true;
    }

    if (creep.memory.working) {
      const storage = creep.room.storage;
      if (!storage) return;

      const resourceType =
        roomState.mineral && roomState.mineral.mineralType;
      if (!resourceType) return;

      const transferResult = creep.transfer(storage, resourceType);
      if (transferResult === ERR_NOT_IN_RANGE) {
        creep.travelTo(storage);
      } else if (transferResult !== OK) {
        console.log(
          `[Mineral] ${creep.name} : transfer() вернул ошибку ${transferResult}`,
        );
      }
      return;
    }

    if (!roomState.mineral || !roomState.mineral.extractorId) return;

    const mineral = roomState.mineral.object;
    if (!mineral) return;

    const harvestResult = creep.harvest(mineral);
    if (harvestResult === ERR_NOT_IN_RANGE) {
      creep.travelTo(mineral);
    } else if (harvestResult !== OK) {
    }
  },
};

module.exports = roleMineralMiner;
