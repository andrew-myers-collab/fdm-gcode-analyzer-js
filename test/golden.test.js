'use strict';
// Each golden case runs the port and compares stdout, stderr and the exit code with the Python original.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { run } = require('../lib/cli');

const GOLDEN = path.join(__dirname, '..', 'golden');
const lf = (s) => s.replace(/\r\n/g, '\n'); // text mode: CRLF safe
const read = (name) => lf(fs.readFileSync(path.join(GOLDEN, name), 'utf8'));
const cases = JSON.parse(read('cases.json'));

for (const c of cases) {
  test(`golden ${c.name}`, () => {
    // Resolve the input file against golden/inputs, so a case runs from any folder.
    const args = c.args.map((a, i) => (i === 1 ? path.join(GOLDEN, 'inputs', a) : a));
    const r = run(args);
    assert.equal(r.out, read(c.name + '.out'));
    assert.equal(r.err, read(c.name + '.err'));
    assert.equal(r.code, c.exit);
  });
}

test('golden set has clean, defect and edge cases', () => {
  assert.ok(cases.length >= 3);
  for (const prefix of ['clean_', 'defects_', 'travel_', 'edge_']) {
    assert.ok(cases.some((c) => c.name.startsWith(prefix)), prefix);
  }
});

test('golden JSON parses and keeps key order', () => {
  const doc = JSON.parse(read('clean_summary_json.out'));
  assert.deepEqual(Object.keys(doc), ['totals', 'preamble', 'layers', 'findings']);
  assert.equal(doc.totals.moves, 22);
});
