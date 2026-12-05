'use strict';
// Input tests: each bad input gives the documented exit code. Also the demo.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { run } = require('../lib/cli');

const ROOT = path.join(__dirname, '..');
const sample = (n) => path.join(ROOT, 'samples', n);

function tempFile(content) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gca-'));
  const file = path.join(dir, 'in.gcode');
  fs.writeFileSync(file, content);
  return file;
}

test('exit 0 for a clean summary', () => {
  assert.equal(run(['summary', sample('square.gcode')]).code, 0);
});

test('exit 1 when a finding is an error', () => {
  assert.equal(run(['summary', sample('defects.gcode')]).code, 1);
  assert.equal(run(['check', sample('travel_only.gcode')]).code, 1);
});

test('check exits 3 when there are only warnings', () => {
  assert.equal(run(['check', sample('square.gcode')]).code, 3);
});

test('check exits 0 with info findings only', () => {
  const f = tempFile('G20\nG1 Z0.1 F1\nG1 X1 E0.1 F60\n');
  const r = run(['check', f]);
  assert.equal(r.code, 0);
  assert.match(r.out, /GCA005 info/);
});

test('missing file gives exit 2 and a message on stderr', () => {
  const r = run(['summary', 'no_such_file.gcode']);
  assert.equal(r.code, 2);
  assert.match(r.err, /^error: cannot read no_such_file\.gcode: /);
  assert.equal(r.out, '');
});

test('empty file gives exit 1 with GCA009', () => {
  const r = run(['check', tempFile('')]);
  assert.equal(r.code, 1);
  assert.equal(r.out, 'GCA009 error: file has no extrude moves\n');
});

test('a directory as file gives exit 2', () => {
  assert.equal(run(['summary', ROOT]).code, 2);
});

test('bad --bed gives exit 2', () => {
  assert.equal(run(['summary', sample('square.gcode'), '--bed', 'x']).code, 2);
  assert.equal(run(['summary', sample('square.gcode'), '--bed', '220']).code, 2);
});

test('bad numeric option gives exit 2', () => {
  const f = sample('square.gcode');
  assert.equal(run(['summary', f, '--diameter', 'abc']).code, 2);
  assert.equal(run(['summary', f, '--diameter', '0']).code, 2);
  assert.equal(run(['summary', f, '--accel', '-5']).code, 2);
  assert.equal(run(['summary', f, '--max-flow']).code, 2);
});

test('wrong option, wrong format and missing arguments give exit 2', () => {
  const f = sample('square.gcode');
  assert.equal(run(['summary', f, '--nope', '1']).code, 2);
  assert.equal(run(['summary', f, '--format', 'csv']).code, 2);
  assert.equal(run(['check', f, '--format', 'json']).code, 2);
  assert.equal(run(['summary']).code, 2);
  assert.equal(run([]).code, 2);
  assert.equal(run(['bogus', f]).code, 2);
  assert.equal(run(['summary', f, f]).code, 2);
});

test('options accept = form and a unique prefix', () => {
  const f = sample('square.gcode');
  const a = run(['summary', f, '--diameter=2.85', '--format=json']);
  const b = run(['summary', f, '--dia', '2.85', '--format', 'json']);
  assert.equal(a.code, 0);
  assert.equal(a.out, b.out);
  assert.equal(run(['summary', f, '--d', '2']).code, 2); // ambiguous prefix
});

test('layers csv sends findings to stderr', () => {
  const r = run(['layers', sample('square.gcode'), '--format', 'csv']);
  assert.equal(r.out.split('\n').length, 6); // header, preamble, 3 layers, empty tail
  assert.match(r.err, /GCA002 warning line 32/);
});

test('layers text hides the preamble row when it is empty', () => {
  const f = tempFile('G1 X10 E1 F1800\n');
  const r = run(['layers', f]);
  assert.ok(!/^\s+pre/m.test(r.out));
});

test('CRLF input gives the same output as LF input', () => {
  const lf = fs.readFileSync(sample('defects.gcode'), 'utf8').replace(/\r\n/g, '\n');
  const a = run(['summary', tempFile(lf)]);
  const b = run(['summary', tempFile(lf.replace(/\n/g, '\r\n'))]);
  assert.equal(a.out, b.out);
});

test('demo exits 0 and prints the summary lines', () => {
  const r = run(['demo']);
  assert.equal(r.code, 0);
  assert.match(r.out, /Time \(accel\)  0:00:10  \(9\.92 s\)/);
  assert.match(r.out, /check samples\/defects\.gcode: 8 findings, exit 1/);
});

test('bin/cli.js runs as a process and sets the exit code', () => {
  const bin = path.join(ROOT, 'bin', 'cli.js');
  const r = spawnSync(process.execPath, [bin, 'check', sample('defects.gcode')], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /GCA006 warning line 11: flow 16\.00 mm3\/s > 15\.00/);
  assert.equal(spawnSync(process.execPath, [bin, 'demo']).status, 0);
});
