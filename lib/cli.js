'use strict';
// Command line: summary, layers, check, demo. run() returns { code, out, err } and does no I/O except the file read.
const fs = require('node:fs');
const path = require('node:path');
const report = require('./report');
const { checkMoves, exitCode, sortFindings } = require('./checks');
const { buildLayers } = require('./layers');
const { defaultConfig, replay, totals } = require('./machine');

const PROG = 'fdm-gcode-analyzer';
const USAGE = `usage: ${PROG} {summary,layers,check,demo} [FILE] [options]`;
const FLOAT_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$|^[+-]?(?:inf|infinity|nan)$/i;

// Options: key, value type, default.
const OPTIONS = {
  '--diameter': { key: 'diameter', type: 'float' },
  '--density': { key: 'density', type: 'float' },
  '--accel': { key: 'accel', type: 'float' },
  '--default-feed': { key: 'defaultFeed', type: 'float' },
  '--max-flow': { key: 'maxFlow', type: 'float' },
  '--bed': { key: 'bed', type: 'string' },
  '--format': { key: 'format', type: 'string' },
};
const FORMATS = { summary: ['text', 'json'], layers: ['text', 'csv', 'json'] };

class UsageError extends Error {}

function toFloat(name, text) {
  const t = text.trim();
  if (!FLOAT_RE.test(t)) throw new UsageError(`argument ${name}: invalid float value: '${text}'`);
  return Number(t.replace(/^([+-]?)inf(inity)?$/i, '$1Infinity'));
}

// Find the option for a flag. A unique prefix is accepted, like argparse.
function findOption(flag, command) {
  const names = Object.keys(OPTIONS).filter((n) => n !== '--format' || command in FORMATS);
  if (names.includes(flag)) return flag;
  const hits = names.filter((n) => n.startsWith(flag));
  if (hits.length === 1) return hits[0];
  throw new UsageError(hits.length ? `ambiguous option: ${flag}` : `unrecognized arguments: ${flag}`);
}

function parseArgs(argv) {
  const [command, ...rest] = argv;
  if (command === undefined) throw new UsageError('the following arguments are required: cmd');
  if (command === '-h' || command === '--help') return { help: true };
  if (!['summary', 'layers', 'check', 'demo'].includes(command)) {
    throw new UsageError(`argument cmd: invalid choice: '${command}'`);
  }
  const opts = { ...defaultConfig(), bed: '220x220', format: 'text' };
  const files = [];
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    if (arg === '-h' || arg === '--help') return { help: true };
    if (arg.startsWith('--') && arg.length > 2) {
      const eq = arg.indexOf('=');
      const flag = findOption(eq < 0 ? arg : arg.slice(0, eq), command);
      const spec = OPTIONS[flag];
      let value;
      if (eq >= 0) value = arg.slice(eq + 1);
      else if (i + 1 < rest.length) value = rest[(i += 1)];
      else throw new UsageError(`argument ${flag}: expected one argument`);
      if (spec.key === 'format' && !FORMATS[command].includes(value)) {
        throw new UsageError(`argument --format: invalid choice: '${value}'`);
      }
      opts[spec.key] = spec.type === 'float' ? toFloat(flag, value) : value;
    } else if (arg.startsWith('-') && arg.length > 1 && !/^-\d/.test(arg)) {
      throw new UsageError(`unrecognized arguments: ${arg}`);
    } else {
      files.push(arg);
    }
  }
  if (command === 'demo') {
    if (files.length) throw new UsageError(`unrecognized arguments: ${files.join(' ')}`);
    return { command };
  }
  if (!files.length) throw new UsageError('the following arguments are required: file');
  if (files.length > 1) throw new UsageError(`unrecognized arguments: ${files.slice(1).join(' ')}`);
  return { command, file: files[0], opts };
}

function toConfig(opts) {
  const m = /^([0-9]+(?:\.[0-9]+)?)[xX]([0-9]+(?:\.[0-9]+)?)$/.exec(opts.bed);
  if (!m) throw new UsageError('--bed must look like 220x220');
  for (const [name, flag] of [['diameter', '--diameter'], ['density', '--density'],
    ['accel', '--accel'], ['defaultFeed', '--default-feed'], ['maxFlow', '--max-flow']]) {
    if (!(opts[name] > 0)) throw new UsageError(`${flag} must be greater than 0`);
  }
  const { diameter, density, accel, defaultFeed, maxFlow } = opts;
  return { diameter, density, accel, defaultFeed, maxFlow, bed: [Number(m[1]), Number(m[2])] };
}

// Python splitlines() breaks on more separators than \n.
const LINE_BREAK = /\r\n|[\n\r\v\f\x1c\x1d\x1e\x85\u2028\u2029]/;

function splitLines(text) {
  const lines = text.split(LINE_BREAK);
  if (lines[lines.length - 1] === '') lines.pop(); // no empty line after a final newline
  return lines;
}

function analyze(lines, cfg) {
  const res = replay(lines, cfg);
  const { preamble, layers } = buildLayers(res.moves, res.g10Marks);
  const findings = sortFindings(res.findings.concat(checkMoves(res.moves, cfg)));
  return { totals: totals(res, cfg), preamble, layers, findings };
}

const ERRNO_TEXT = { ENOENT: 'No such file or directory', EACCES: 'Permission denied',
  EISDIR: 'Is a directory', EPERM: 'Operation not permitted' };

// Run the analysis for one file and command. Return { code, out, err }.
function runCommand(parsed) {
  let text;
  try {
    text = fs.readFileSync(parsed.file).toString('utf8');
  } catch (e) {
    const why = ERRNO_TEXT[e.code] || e.message;
    return { code: 2, out: '', err: `error: cannot read ${parsed.file}: ${why}\n` };
  }
  const cfg = toConfig(parsed.opts);
  const a = analyze(splitLines(text), cfg);
  const pre = a.preamble;
  const showPre = Boolean(pre.t_feed_s || pre.retractions || pre.extruded_mm);
  const { command } = parsed;
  const { format } = parsed.opts;
  if (command === 'check') {
    return { code: exitCode(a.findings, 3), out: a.findings.map((f) => f.text() + '\n').join(''), err: '' };
  }
  const code = exitCode(a.findings);
  if (format === 'json') {
    return { code, out: report.fullJson(a.totals, a.layers.length, pre, a.layers, a.findings), err: '' };
  }
  if (command === 'summary') {
    return { code, out: report.summaryText(a.totals, a.layers.length, a.findings), err: '' };
  }
  if (format === 'csv') {
    return { code, out: report.layersCsv(pre, a.layers, showPre),
      err: a.findings.map((f) => f.text() + '\n').join('') };
  }
  return { code, out: report.layersText(pre, a.layers, a.findings, showPre), err: '' };
}

// Demo: summary of the clean sample, layers of the same file, and the defects sample count.
function demo(root = path.join(__dirname, '..')) {
  const sample = (name) => path.join(root, 'samples', name);
  const opts = { ...defaultConfig(), bed: '220x220', format: 'text' };
  const clean = runCommand({ command: 'summary', file: sample('square.gcode'), opts });
  const layers = runCommand({ command: 'layers', file: sample('square.gcode'), opts });
  const defects = runCommand({ command: 'check', file: sample('defects.gcode'), opts });
  const found = defects.out.split('\n').filter(Boolean);
  const out = [
    '== summary samples/square.gcode ==', clean.out.trimEnd(),
    '', '== layers samples/square.gcode ==', layers.out.trimEnd(),
    '', `== check samples/defects.gcode: ${found.length} findings, exit ${defects.code} ==`,
    ...found, '',
  ].join('\n');
  const ok = clean.code === 0 && layers.code === 0 && defects.code === 1;
  return { code: ok ? 0 : 1, out, err: '' };
}

function run(argv) {
  let parsed;
  try {
    parsed = parseArgs(argv);
    if (parsed.help) return { code: 0, out: USAGE + '\n', err: '' };
    if (parsed.command === 'demo') return demo();
    toConfig(parsed.opts);
  } catch (e) {
    if (!(e instanceof UsageError)) throw e;
    return { code: 2, out: '', err: `${USAGE}\n${PROG}: error: ${e.message}\n` };
  }
  return runCommand(parsed);
}

module.exports = { run, analyze, splitLines, parseArgs };
