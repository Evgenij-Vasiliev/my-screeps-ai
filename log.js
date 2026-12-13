
const THROTTLE_INTERVAL = 100;

function state() {
  let s = global._logLimiter;
  if (!s) {
    s = global._logLimiter = { once: {}, throttled: {} };
  }
  return s;
}

function resolve(message) {
  return typeof message === "function" ? message() : message;
}

function warnOnce(key, message) {
  const s = state();
  if (s.once[key]) return false;
  s.once[key] = true;
  console.log(resolve(message));
  return true;
}

function warnThrottled(key, message, interval) {
  const s = state();
  const every = interval === undefined ? THROTTLE_INTERVAL : interval;
  const last = s.throttled[key];
  if (last !== undefined && Game.time - last < every) return false;
  s.throttled[key] = Game.time;
  console.log(resolve(message));
  return true;
}

module.exports = { warnOnce, warnThrottled, THROTTLE_INTERVAL };
