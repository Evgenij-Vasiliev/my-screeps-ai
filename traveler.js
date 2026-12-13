"use strict";
const log = require("./log");
module.exports = function (globalOpts = {}) {
  const gOpts = _.defaults(globalOpts, {
    exportTraveler: true,
    installTraveler: false,
    installPrototype: true,
    hostileLocation: "empire",
    maxOps: 20000,
    defaultStuckValue: 3,
    reportThreshold: 50,
    incompleteReportCooldown: 50,
    noPathRetryTicks: 5,
  });
  class Traveler {
    constructor() {
      this.memory = _.defaultsDeep(_.get(Memory, gOpts.hostileLocation, {}), {
        hostileRooms: {},
      });
    }
    findAllowedRooms(origin, destination, options = {}) {
      _.defaults(options, { restrictDistance: 16 });
      if (
        Game.map.getRoomLinearDistance(origin, destination) >
        options.restrictDistance
      ) {
        return;
      }
      let allowedRooms = { [origin]: true, [destination]: true };
      let ret = Game.map.findRoute(origin, destination, {
        routeCallback: roomName => {
          if (options.routeCallback) {
            let outcome = options.routeCallback(roomName);
            if (outcome !== undefined) {
              return outcome;
            }
          }
          if (
            Game.map.getRoomLinearDistance(origin, roomName) >
            options.restrictDistance
          )
            return false;
          let parsed;
          if (options.preferHighway) {
            parsed = /^[WE]([0-9]+)[NS]([0-9]+)$/.exec(roomName);
            let isHighway =
              Number(parsed[1]) % 10 === 0 || Number(parsed[2]) % 10 === 0;
            if (isHighway) {
              return 1;
            }
          }
          if (!options.allowSK && !Game.rooms[roomName]) {
            if (!parsed) {
              parsed = /^[WE]([0-9]+)[NS]([0-9]+)$/.exec(roomName);
            }
            let isSK =
              (Number(parsed[1]) % 10 === 4 || Number(parsed[1]) % 10 === 6) &&
              (Number(parsed[2]) % 10 === 4 || Number(parsed[2]) % 10 === 6);
            if (isSK) {
              return 10;
            }
          }
          if (
            !options.allowHostile &&
            this.memory.hostileRooms[roomName] &&
            roomName !== destination &&
            roomName !== origin
          ) {
            return Number.POSITIVE_INFINITY;
          }
        },
      });
      if (!_.isArray(ret)) {
        log.warnThrottled(
          "traveler:noRoute:" + destination,
          () => `couldn't findRoute to ${destination}`,
        );
        return;
      }
      for (let value of  (ret)) {
        allowedRooms[value.room] = true;
      }
      return allowedRooms;
    }
    findTravelPath(origin, destination, options = {}) {
      _.defaults(options, {
        ignoreCreeps: true,
        range: 1,
        obstacles: [],
        maxOps: gOpts.maxOps,
      });
      let origPos = origin.pos || origin,
        destPos = destination.pos || destination;
      let allowedRooms;
      if (
        options.useFindRoute ||
        (options.useFindRoute === undefined &&
          Game.map.getRoomLinearDistance(origPos.roomName, destPos.roomName) >
            2)
      ) {
        allowedRooms = this.findAllowedRooms(
          origPos.roomName,
          destPos.roomName,
          options,
        );
      }
      let callback = roomName => {
        if (options.roomCallback) {
          let outcome = options.roomCallback(roomName, options.ignoreCreeps);
          if (outcome !== undefined) {
            return outcome;
          }
        }
        if (allowedRooms) {
          if (!allowedRooms[roomName]) {
            return false;
          }
        } else if (
          this.memory.hostileRooms[roomName] &&
          !options.allowHostile
        ) {
          return false;
        }
        let room = Game.rooms[roomName];
        if (!room) return;
        let matrix;
        if (options.ignoreStructures) {
          matrix = new PathFinder.CostMatrix();
          if (!options.ignoreCreeps) {
            Traveler.addCreepsToMatrix(room, matrix);
          }
        } else if (options.ignoreCreeps || roomName !== origin.pos.roomName) {
          matrix = this.getStructureMatrix(room);
        } else {
          matrix = this.getCreepMatrix(room);
        }
        for (let obstacle of options.obstacles) {
          matrix.set(obstacle.pos.x, obstacle.pos.y, 0xff);
        }
        return matrix;
      };
      return PathFinder.search(
        origPos,
        { pos: destPos, range: options.range },
        {
          swampCost: options.ignoreRoads ? 5 : 10,
          plainCost: options.ignoreRoads ? 1 : 2,
          maxOps: options.maxOps,
          roomCallback: callback,
        },
      );
    }
    travelTo(creep, destination, options = {}) {
      let creepPos = creep.pos,
        destPos = destination.pos || destination;
      if (creep.room.controller) {
        if (creep.room.controller.owner && !creep.room.controller.my) {
          this.memory.hostileRooms[creep.room.name] =
            creep.room.controller.level;
        } else {
          this.memory.hostileRooms[creep.room.name] = undefined;
        }
      }
      if (!creep.memory._travel) {
        creep.memory._travel = { stuck: 0, tick: Game.time, cpu: 0, count: 0 };
      }
      let travelData = creep.memory._travel;
      if (creep.fatigue > 0) {
        travelData.tick = Game.time;
        return ERR_BUSY;
      }
      if (!destination) {
        return ERR_INVALID_ARGS;
      }
      let rangeToDestination = creep.pos.getRangeTo(destPos);
      if (rangeToDestination <= 1) {
        let outcome = OK;
        if (rangeToDestination === 1) {
          outcome = creep.move(creep.pos.getDirectionTo(destPos));
        }
        if (options.returnPosition && outcome === OK) {
          return destPos;
        } else {
          return outcome;
        }
      }
      let hasMoved = true;
      if (travelData.prev) {
        travelData.prev = new RoomPosition(
          travelData.prev.x,
          travelData.prev.y,
          travelData.prev.roomName,
        );
        if (creepPos.inRangeTo(travelData.prev, 0)) {
          hasMoved = false;
          travelData.stuck++;
        } else {
          travelData.stuck = 0;
        }
      }
      if (travelData.stuck >= gOpts.defaultStuckValue) {
        if (options.ignoreStuck) {
          if (
            options.returnPosition &&
            travelData.path &&
            travelData.path.length > 0
          ) {
            let direction = parseInt(travelData.path[0]);
            return Traveler.positionAtDirection(creepPos, direction);
          } else {
            return OK;
          }
        } else {
          options.ignoreCreeps = false;
          delete travelData.path;
        }
      }
      if (Game.time - travelData.tick > 1 && hasMoved) {
        delete travelData.path;
      }
      travelData.tick = Game.time;
      if (
        !travelData.dest ||
        travelData.dest.x !== destPos.x ||
        travelData.dest.y !== destPos.y ||
        travelData.dest.roomName !== destPos.roomName
      ) {
        delete travelData.path;
        delete travelData.noPathTick;
        delete travelData.incompleteDest;
      }
      if (!travelData.path) {
        if (creep.spawning) return ERR_BUSY;
        if (
          travelData.noPathTick &&
          Game.time - travelData.noPathTick < gOpts.noPathRetryTicks
        ) {
          return ERR_NO_PATH;
        }
        travelData.dest = destPos;
        travelData.prev = undefined;
        let cpu = Game.cpu.getUsed();
        let ret = this.findTravelPath(creep, destPos, options);
        const pathCost = Game.cpu.getUsed() - cpu;
        travelData.cpu += pathCost;
        travelData.count++;
        travelData.cpuTotal = (travelData.cpuTotal || 0) + pathCost;
        if (travelData.cpu > gOpts.reportThreshold) {
          console.log(
            `TRAVELER: heavy pathing: ${creep.name}, cpu: ${_.round(
              travelData.cpu,
              2,
            )} за ${travelData.count} перепчётов (avg ${_.round(
              travelData.cpu / travelData.count,
              3,
            )}), всего за жизнь: ${_.round(
              travelData.cpuTotal,
              2,
            )}, pos: ${creep.pos}`,
          );
          travelData.cpu = 0;
          travelData.count = 0;
        }
        if (ret.incomplete) {
          ret = this.handleIncomplete(creep, travelData, destPos, ret, options);
        }
        travelData.path = Traveler.serializePath(creep.pos, ret.path);
        travelData.stuck = 0;
        if (travelData.path.length === 0) {
          travelData.noPathTick = Game.time;
        } else {
          delete travelData.noPathTick;
        }
      }
      if (!travelData.path || travelData.path.length === 0) {
        return ERR_NO_PATH;
      }
      if (travelData.prev && travelData.stuck === 0) {
        travelData.path = travelData.path.substr(1);
      }
      if (travelData.path.length === 0) {
        delete travelData.path;
        return ERR_NO_PATH;
      }
      travelData.prev = creep.pos;
      let nextDirection = parseInt(travelData.path[0]);
      let outcome = creep.move(nextDirection);
      if (!options.returnPosition || outcome !== OK) {
        return outcome;
      } else {
        return Traveler.positionAtDirection(creep.pos, nextDirection);
      }
    }

    handleIncomplete(creep, travelData, destPos, ret, options) {
      if (options.ignoreCreeps === false) {
        let relaxed = this.findTravelPath(
          creep,
          destPos,
          _.assign({}, options, { ignoreCreeps: true }),
        );
        if (!relaxed.incomplete || relaxed.path.length > ret.path.length) {
          ret = relaxed;
        }
      } else if (
        ret.ops < 2000 &&
        options.useFindRoute === undefined &&
        travelData.stuck < gOpts.defaultStuckValue
      ) {
        options.useFindRoute = false;
        ret = this.findTravelPath(creep, destPos, options);
      }

      let destKey = destPos.roomName + ":" + destPos.x + ":" + destPos.y;
      let cooldown = gOpts.incompleteReportCooldown;
      if (
        travelData.incompleteDest !== destKey ||
        Game.time - (travelData.incompleteTick || 0) >= cooldown
      ) {
        console.log(
          `TRAVELER: incomplete path for ${creep.name}, dest: ${destPos}, ` +
            `pos: ${creep.pos}, ops: ${ret.ops}, path: ${ret.path.length}, ` +
            `creepsAsWalls: ${options.ignoreCreeps === false ? "yes" : "no"}, ` +
            `stuck: ${travelData.stuck}`,
        );
        travelData.incompleteDest = destKey;
        travelData.incompleteTick = Game.time;
      }
      return ret;
    }

    refreshMatrices() {
      if (Game.time !== this.currentTick) {
        this.currentTick = Game.time;
        this.structureMatrixCache = {};
        this.creepMatrixCache = {};
      }
    }
    getStructureMatrix(room) {
      this.refreshMatrices();
      if (!this.structureMatrixCache[room.name]) {
        let matrix = new PathFinder.CostMatrix();
        this.structureMatrixCache[room.name] = Traveler.addStructuresToMatrix(
          room,
          matrix,
          1,
        );
      }
      return this.structureMatrixCache[room.name];
    }
    static addStructuresToMatrix(room, matrix, roadCost) {
      for (let structure of room.find(FIND_STRUCTURES)) {
        if (structure instanceof StructureRampart) {
          if (!structure.my) {
            matrix.set(structure.pos.x, structure.pos.y, 0xff);
          }
        } else if (structure instanceof StructureRoad) {
          matrix.set(structure.pos.x, structure.pos.y, roadCost);
        } else if (structure.structureType !== STRUCTURE_CONTAINER) {
          matrix.set(structure.pos.x, structure.pos.y, 0xff);
        }
      }
      for (let site of room.find(FIND_CONSTRUCTION_SITES)) {
        if (
          site.structureType === STRUCTURE_CONTAINER ||
          site.structureType === STRUCTURE_ROAD
        ) {
          continue;
        }
        matrix.set(site.pos.x, site.pos.y, 0xff);
      }
      return matrix;
    }
    getCreepMatrix(room) {
      this.refreshMatrices();
      if (!this.creepMatrixCache[room.name]) {
        this.creepMatrixCache[room.name] = Traveler.addCreepsToMatrix(
          room,
          this.getStructureMatrix(room).clone(),
        );
      }
      return this.creepMatrixCache[room.name];
    }
    static addCreepsToMatrix(room, matrix) {
      room
        .find(FIND_CREEPS)
        .forEach(creep => matrix.set(creep.pos.x, creep.pos.y, 0xff));
      return matrix;
    }
    static directionAcrossRooms(from, to) {
      let dx = 0;
      let dy = 0;
      if (from.x === 49 && to.x === 0) dx = 1;
      else if (from.x === 0 && to.x === 49) dx = -1;
      if (from.y === 49 && to.y === 0) dy = 1;
      else if (from.y === 0 && to.y === 49) dy = -1;
      return Traveler.directionFromDelta(dx, dy);
    }
    static directionFromDelta(dx, dy) {
      const offsetX = [0, 0, 1, 1, 1, 0, -1, -1, -1];
      const offsetY = [0, -1, -1, 0, 1, 1, 1, 0, -1];
      for (let direction = 1; direction <= 8; direction++) {
        if (offsetX[direction] === dx && offsetY[direction] === dy) {
          return direction;
        }
      }
      return 0;
    }
    static serializePath(startPos, path) {
      let serializedPath = "";
      let lastPosition = startPos;
      for (let position of path) {
        if (position.roomName === lastPosition.roomName) {
          serializedPath += lastPosition.getDirectionTo(position);
        } else {
          const direction = Traveler.directionAcrossRooms(
            lastPosition,
            position,
          );
          if (direction !== 0) {
            serializedPath += direction;
          }
        }
        lastPosition = position;
      }
      return serializedPath;
    }
    static positionAtDirection(origin, direction) {
      let offsetX = [0, 0, 1, 1, 1, 0, -1, -1, -1];
      let offsetY = [0, -1, -1, 0, 1, 1, 1, 0, -1];
      return new RoomPosition(
        origin.x + offsetX[direction],
        origin.y + offsetY[direction],
        origin.roomName,
      );
    }
  }

  if (gOpts.installTraveler) {
    global.Traveler = Traveler;
    global.traveler = new Traveler();
    global.travelerTick = Game.time;
  }

  if (gOpts.installPrototype) {
    if (!gOpts.installTraveler) {
      global.traveler = new Traveler();
      global.travelerTick = Game.time;
    }

    Creep.prototype.travelTo = function (destination, options) {
      if (global.traveler && global.travelerTick !== Game.time) {
        global.traveler = new Traveler();
        global.travelerTick = Game.time;
      }
      return global.traveler.travelTo(this, destination, options);
    };
  }

  if (gOpts.exportTraveler) {
    return Traveler;
  }
};
