"use strict";


const { TASK_TYPES } = require("constants");

class BaseTask {
  constructor(type) {
    this.id = null;
    this.type = type;
    this.created = Game.time;
    this.assignedTo = null;
    this.completed = false;
  }
}

class TransferTask extends BaseTask {
  constructor(sourceId, targetId, resourceType) {
    super(TASK_TYPES.TRANSFER);
    this.sourceId = sourceId;
    this.targetId = targetId;
    this.resourceType = resourceType;
  }
}

class BuildTask extends BaseTask {
  constructor(targetId) {
    super(TASK_TYPES.BUILD);
    this.targetId = targetId;
  }
}

class RepairTask extends BaseTask {
  constructor(targetId) {
    super(TASK_TYPES.REPAIR);
    this.targetId = targetId;
  }
}

class UpgradeTask extends BaseTask {
  constructor(targetId) {
    super(TASK_TYPES.UPGRADE);
    this.targetId = targetId;
  }
}

module.exports = {
  BaseTask,
  TransferTask,
  BuildTask,
  RepairTask,
  UpgradeTask,
};
