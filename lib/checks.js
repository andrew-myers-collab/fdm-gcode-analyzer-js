'use strict';
// Findings and the checks that need the whole move list.
const { fixed, general } = require('./pyfmt');

const ERROR = 'error';
const WARNING = 'warning';
const INFO = 'info';

class Finding {
  constructor(id, severity, line, message) {
    this.id = id;
    this.severity = severity;
    this.line = line;
    this.message = message;
  }

  text() {
    if (this.line === null) return `${this.id} ${this.severity}: ${this.message}`;
    return `${this.id} ${this.severity} line ${this.line}: ${this.message}`;
  }
}

// Return the GCA006, GCA008, GCA009 and GCA010 findings.
function checkMoves(moves, cfg) {
  const out = [];
  const [bx, by] = cfg.bed;
  let extrudes = 0;
  for (const m of moves) {
    if (m.kind !== 'extrude') continue;
    extrudes += 1;
    if (m.flow !== null && m.flow > cfg.maxFlow) {
      out.push(new Finding('GCA006', WARNING, m.lineNo,
        `flow ${fixed(m.flow, 2)} mm3/s > ${fixed(cfg.maxFlow, 2)}`));
    }
    if (m.z <= 0) {
      out.push(new Finding('GCA008', WARNING, m.lineNo,
        `extrude move at z ${fixed(m.z, 3)} mm (z <= 0)`));
    }
    if (m.x < 0 || m.x > bx || m.y < 0 || m.y > by) {
      out.push(new Finding('GCA010', WARNING, m.lineNo,
        `extrude ends at X${fixed(m.x, 2)} Y${fixed(m.y, 2)}, ` +
        `outside bed ${general(bx)}x${general(by)}`));
    }
  }
  if (extrudes === 0) out.push(new Finding('GCA009', ERROR, null, 'file has no extrude moves'));
  return out;
}

// Order by line number. Findings without a line go last. The sort is stable.
function sortFindings(findings) {
  const key = (f) => (f.line === null ? [1, 0] : [0, f.line]);
  return [...findings].sort((a, b) => {
    const [a0, a1] = key(a);
    const [b0, b1] = key(b);
    return a0 - b0 || a1 - b1;
  });
}

// 1 for any error, else warnCode for any warning, else 0.
function exitCode(findings, warnCode = 0) {
  if (findings.some((f) => f.severity === ERROR)) return 1;
  if (findings.some((f) => f.severity === WARNING)) return warnCode;
  return 0;
}

module.exports = { ERROR, WARNING, INFO, Finding, checkMoves, sortFindings, exitCode };
