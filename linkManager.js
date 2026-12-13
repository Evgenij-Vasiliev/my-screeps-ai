module.exports = {
  run: function (roomState) {
    const config = (Memory.rooms[roomState.roomName] || {}).links;
    if (!config) return;

    const storageLink = config.storage
      ? Game.getObjectById(config.storage)
      : null;
    if (!storageLink) return;
    if (storageLink.store.getFreeCapacity(RESOURCE_ENERGY) === 0) return;

    for (const senderId of config.senders || []) {
      const sender = Game.getObjectById(senderId);
      if (!sender) continue;
      if (sender.store[RESOURCE_ENERGY] === 0) continue;
      if (sender.cooldown > 0) continue;

      const result = sender.transferEnergy(storageLink);
      if (result !== OK) {
        console.log(
          `[LinkManager] ${roomState.roomName} : transferEnergy(${senderId}) вернул ошибку ${result}`,
        );
      }
    }
  },
};
