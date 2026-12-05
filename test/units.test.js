'use strict';
// Unit tests for the motion model, the machine state, layers and number formats.
const test = require('node:test');
const assert = require('node:assert/strict');
const { check } = require('./helpers');
const { accelTime, feedOnlyTime } = require('../lib/motion');
const { parseLine } = require('../lib/parser');
const { fixed, general, repr, fsum } = require('../lib/pyfmt');
const { hms } = require('../lib/report');
const { splitLines } = require('../lib/cli');

test('feed-only time is distance over speed', () => {
  assert.equal(feedOnlyTime(60, 3600), 1);
});

test('accel time uses the trapezoid profile for a long move', () => {
  assert.ok(Math.abs(accelTime(100, 6000, 1000) - (100 / 100 + 100 / 1000)) < 1e-12);
});

test('accel time uses the triangle profile for a short move', () => {
  assert.ok(Math.abs(accelTime(1, 6000, 1000) - 2 * Math.sqrt(1 / 1000)) < 1e-12);
});

test('parser reads a command and its words', () => {
  const p = parseLine('g1 x10.5 Y-2 E.5 F1200 ; note', 3);
  assert.equal(p.cmd, 'G1');
  assert.deepEqual(p.args, { X: 10.5, Y: -2, E: 0.5, F: 1200 });
});

test('parser keeps G28 axis letters without a value', () => {
  assert.deepEqual(parseLine('G28 X Y', 1).args, { X: null, Y: null });
});

test('parser names a non-integer command as it is', () => {
  assert.equal(parseLine('G1.5', 1).cmd, 'G1.5');
  assert.equal(parseLine('M104', 1).cmd, 'M104');
});

test('parser drops an unclosed parenthesis to line end', () => {
  assert.equal(parseLine('G1 X5 (never closed', 1).args.X, 5);
});

test('relative moves add to the position', () => {
  const a = check('G91\nM83\nG1 Z0.2 F600\nG1 X10 E1 F1800\nG1 X10 E1\n');
  assert.equal(a.totals.extruded_mm, 2);
});

test('M83 makes the extruder relative and G91 does not', () => {
  const a = check('G91\nG1 Z0.2 F600\nG1 X1 E1 F600\nG1 X1 E1\n');
  assert.equal(a.totals.extruded_mm, 1); // absolute E: the second E1 is no change
  const b = check('M83\nG1 Z0.2 F600\nG1 X1 E1 F600\nG1 X1 E1\n');
  assert.equal(b.totals.extruded_mm, 2);
});

test('G20 scales X, Y, Z, E and F by 25.4', () => {
  const a = check('G20\nG1 Z0.1 F1\nG1 X1 E0.1 F60\n');
  assert.ok(Math.abs(a.totals.extruded_mm - 2.54) < 1e-9);
});

test('G92 with no axes sets X, Y, Z and E to zero', () => {
  const a = check('G1 Z0.2 F600\nG1 X10 E5 F1800\nG92\nG1 X10 E1 F1800\n');
  assert.ok(Math.abs(a.totals.extruded_mm - 6) < 1e-9);
});

test('G4 dwell adds P milliseconds and S seconds to both time totals', () => {
  const a = check('G4 P500\nG4 S1.5\n');
  assert.equal(a.totals.time_feed_s, 2);
  assert.equal(a.totals.time_accel_s, 2);
});

test('a move with no XYZ and no E change makes no record', () => {
  assert.equal(check('G1 F600\nG1 X0\n').totals.moves, 0);
});

test('retract and prime are E-only moves', () => {
  const a = check('G1 Z0.2 F600\nG1 X10 E2 F1800\nG1 E1\nG1 E2\n');
  assert.equal(a.totals.retractions, 1);
  assert.equal(a.totals.retracted_mm, 1);
});

test('mass follows filament length, diameter and density', () => {
  const a = check('G1 Z0.2 F600\nG1 X10 E100 F1800\n', { diameter: 2, density: 1 });
  assert.ok(Math.abs(a.totals.volume_mm3 - 100 * Math.PI) < 1e-9);
  assert.ok(Math.abs(a.totals.mass_g - (100 * Math.PI) / 1000) < 1e-12);
});

test('peak flow ties report the first line', () => {
  const a = check('G1 Z0.2 F600\nG1 X10 E1 F1800\nG1 X20 E2 F1800\n');
  assert.equal(a.totals.peak_flow_line, 2);
});

test('layers start at an extrude move with a new Z and a Z-hop does not start one', () => {
  const a = check('G1 Z0.2 F600\nG1 X10 E1 F1800\nG1 Z0.6\nG1 X20\nG1 Z0.2\nG1 X30 E2\nG1 Z0.4\nG1 X40 E3\n');
  assert.equal(a.layers.length, 2);
  assert.ok(Math.abs(a.layers[1].height - 0.2) < 1e-9);
});

test('moves before the first extrude belong to the preamble', () => {
  const a = check('G1 X5 F600\nG1 Z0.2\nG1 X10 E1\n');
  assert.equal(a.preamble.index, 0);
  assert.equal(a.layers.length, 1);
  assert.ok(a.preamble.t_feed_s > 0);
});

test('a retract at the end of a layer stays in that layer', () => {
  const a = check('G1 Z0.2 F600\nG1 X10 E2 F1800\nG1 E1\nG10\nG1 Z0.4\nG1 X20 E2\n');
  assert.equal(a.layers[0].retractions, 2);
  assert.equal(a.layers[1].retractions, 0);
});

test('fixed rounds exact ties to even like Python', () => {
  assert.equal(fixed(0.125, 2), '0.12');
  assert.equal(fixed(0.375, 2), '0.38');
  assert.equal(fixed(2.5, 0), '2');
  assert.equal(fixed(-0, 2), '-0.00');
  assert.equal(fixed(1.005, 2), '1.00');
});

test('general matches Python :g', () => {
  assert.equal(general(1500), '1500');
  assert.equal(general(0.1), '0.1');
  assert.equal(general(1234567), '1.23457e+06');
  assert.equal(general(0.00001234), '1.234e-05');
});

test('repr matches Python repr(float)', () => {
  assert.equal(repr(5), '5.0');
  assert.equal(repr(0.00001), '1e-05');
  assert.equal(repr(0.1 + 0.2), '0.30000000000000004');
  assert.equal(repr(1e16), '1e+16');
  assert.equal(repr(123456789.5), '123456789.5');
});

test('fsum is exact where plain addition is not (same values as Python math.fsum)', () => {
  assert.equal(fsum([1e100, 1.0, -1e100]), 1);
  assert.equal(fsum(Array(10).fill(0.1)), 1);
  assert.equal(fsum([0.1, 0.2, 0.3, -0.6]), 2.7755575615628914e-17);
  assert.equal(fsum([]), 0);
});

test('hms rounds to the nearest second', () => {
  assert.equal(hms(9.49), '0:00:09');
  assert.equal(hms(9.5), '0:00:10');
  assert.equal(hms(3661), '1:01:01');
});

test('splitLines drops the empty tail and splits on CR and CRLF', () => {
  assert.deepEqual(splitLines('a\r\nb\rc\n'), ['a', 'b', 'c']);
  assert.deepEqual(splitLines(''), []);
});
