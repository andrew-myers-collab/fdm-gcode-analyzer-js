'use strict';
// One or more tests per rule ID: fires and does not fire.
const test = require('node:test');
const assert = require('node:assert/strict');
const { check, ids } = require('./helpers');

const GOOD = 'G1 Z0.2 F600\nG1 X10 E1 F1800\n';

test('GCA001 fires on a bad number', () => {
  const a = check('G1 X1.2.3\n' + GOOD);
  assert.deepEqual(ids(a).filter((i) => i === 'GCA001'), ['GCA001']);
  assert.equal(a.findings[0].severity, 'error');
  assert.match(a.findings[0].message, /^bad number in word 'X1\.2\.3'; line skipped$/);
});

test('GCA001 fires on a line with no command letter', () => {
  const a = check('X5 Y5\n' + GOOD);
  assert.equal(a.findings[0].message, 'no command letter; line skipped');
});

test('GCA001 does not fire on comments, blank lines, line numbers and checksums', () => {
  const a = check('; note\n\n(note)\nN5 G90 *12\n' + GOOD);
  assert.deepEqual(ids(a), []);
});

test('GCA002 fires on an unsupported command', () => {
  const a = check('M104 S200\nT1\n' + GOOD);
  assert.deepEqual(ids(a), ['GCA002', 'GCA002']);
  assert.equal(a.findings[1].message, 'unsupported command T1; ignored');
});

test('GCA002 does not fire on supported commands', () => {
  const a = check('G21\nG90\nM82\nG92 E0\nG28\nG11\n' + GOOD);
  assert.deepEqual(ids(a), []);
});

test('GCA003 fires on an arc and treats it as a line', () => {
  const a = check('G1 Z0.2 F600\nG3 X10 E1 F1800 I1 J1\n');
  assert.deepEqual(ids(a), ['GCA003']);
  assert.equal(a.totals.moves, 2);
});

test('GCA004 fires once when no feed is set', () => {
  const a = check('G1 X5\nG1 X10\n');
  assert.deepEqual(ids(a).filter((i) => i === 'GCA004'), ['GCA004']);
  assert.match(a.findings[0].message, /using default 1500 mm\/min/);
});

test('GCA004 does not fire when a feed was set first', () => {
  assert.ok(!ids(check('G1 F600\nG1 X5\n')).includes('GCA004'));
});

test('GCA005 fires once for inch units', () => {
  const a = check('G20\nG20\nG1 Z0.01 F60\nG1 X1 E0.1 F60\n');
  assert.deepEqual(ids(a), ['GCA005']);
  assert.equal(a.findings[0].severity, 'info');
});

test('GCA006 fires above the flow limit and not at the limit', () => {
  const hot = check('G1 Z0.2 F600\nG1 X10 Y10 F6000\nG1 X30 E0.665 F12000\n');
  assert.ok(ids(hot).includes('GCA006'));
  const ok = check('G1 Z0.2 F600\nG1 X10 Y10 F6000\nG1 X30 E0.665 F1800\n');
  assert.ok(!ids(ok).includes('GCA006'));
  const low = check('G1 Z0.2 F600\nG1 X10 Y10 F6000\nG1 X30 E0.665 F1800\n', { maxFlow: 1 });
  assert.ok(ids(low).includes('GCA006'));
});

test('GCA007 counts a G10 as a retraction', () => {
  const a = check(GOOD + 'G10\n');
  assert.deepEqual(ids(a), ['GCA007']);
  assert.equal(a.totals.retractions, 1);
  assert.equal(check(GOOD + 'G11\n').totals.retractions, 0);
});

test('GCA008 fires for an extrude move at Z <= 0', () => {
  assert.ok(ids(check('G1 X10 E1 F1800\n')).includes('GCA008'));
  assert.ok(!ids(check(GOOD)).includes('GCA008'));
});

test('GCA009 fires when the file has no extrude move', () => {
  const a = check('G1 X10 F600\n');
  assert.deepEqual(ids(a), ['GCA009']);
  assert.equal(a.findings[0].line, null);
  assert.equal(a.findings[0].text(), 'GCA009 error: file has no extrude moves');
  assert.ok(!ids(check(GOOD)).includes('GCA009'));
});

test('GCA010 fires outside the bed and not on the edge', () => {
  assert.ok(ids(check('G1 Z0.2 F600\nG1 X221 E1 F1800\n')).includes('GCA010'));
  assert.ok(ids(check('G1 Z0.2 F600\nG1 X-1 E1 F1800\n')).includes('GCA010'));
  assert.ok(!ids(check('G1 Z0.2 F600\nG1 X220 E1 F1800\n')).includes('GCA010'));
  assert.ok(ids(check(GOOD, { bed: [5, 5] })).includes('GCA010'));
});

test('GCA011 fires on a zero feed and gives no time or flow', () => {
  const a = check('G1 Z0.2 F600\nG1 X10 E1 F0\n');
  assert.ok(ids(a).includes('GCA011'));
  assert.equal(a.totals.peak_flow_mm3_s, null);
});

test('findings sort by line and findings without a line go last', () => {
  const a = check('M104\nG1 X5\n');
  assert.deepEqual(ids(a), ['GCA002', 'GCA004', 'GCA009']);
});
