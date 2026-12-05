'use strict';
// Two time models. Both start and stop every move at rest.

// Seconds at constant speed. dist is in mm, feed in mm/min.
const feedOnlyTime = (dist, feed) => dist / (feed / 60.0);

// Seconds with constant acceleration (trapezoid or triangle profile).
function accelTime(dist, feed, accel) {
  const v = feed / 60.0;
  if (dist >= (v * v) / accel) return dist / v + v / accel;
  return 2.0 * Math.sqrt(dist / accel);
}

module.exports = { feedOnlyTime, accelTime };
