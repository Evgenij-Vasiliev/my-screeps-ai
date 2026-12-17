const empire = require("empire");
require("traveler")();
require("./console").install();

module.exports.loop = function () {
  empire.run();
};
