'use strict';
// Split one G-code line into a command and its numeric words.
const { WS, strip, general } = require('./pyfmt');
const { ERROR, Finding } = require('./checks');

const WORD = new RegExp(`([A-Za-z])[${WS}]*([^A-Za-z${WS}]*)`, 'g');
const NUM = /^[+-]?(\d+\.?\d*|\.\d+)$/;
const PAREN = /\([^)]*\)?/g;

const lineError = (lineNo, message) =>
  new Finding('GCA001', ERROR, lineNo, message + '; line skipped');

// Remove comments, the checksum, and outer space.
function stripLine(raw) {
  let text = raw.split(';')[0];
  text = text.replace(PAREN, ''); // an unclosed "(" runs to line end
  return strip(text.split('*')[0]);
}

// Return { lineNo, cmd, args, error, empty }. args maps a letter to a number or null.
function parseLine(raw, lineNo) {
  const p = { lineNo, cmd: null, args: {}, error: null, empty: false };
  const text = stripLine(raw);
  if (!text) return { ...p, empty: true };
  let words = [...text.matchAll(WORD)].map((m) => [m[1].toUpperCase(), m[2]]);
  if (words.length && words[0][0] === 'N') {
    words = words.slice(1); // drop the line number
    if (!words.length) return { ...p, empty: true };
  }
  const cmdAt = words.findIndex((w) => 'GMT'.includes(w[0]));
  if (cmdAt < 0) return { ...p, error: lineError(lineNo, 'no command letter') };
  const [letter, val] = words[cmdAt];
  if (!NUM.test(val)) {
    return { ...p, error: lineError(lineNo, `bad number in word '${letter}${val}'`) };
  }
  const num = Number(val);
  p.cmd = Number.isInteger(num) ? `${letter}${num}` : `${letter}${general(num)}`;
  for (const [i, [k, v]] of words.entries()) {
    if (i === cmdAt) continue;
    if (v === '' && p.cmd === 'G28') {
      p.args[k] = null; // G28 axes carry no value
    } else if (NUM.test(v)) {
      p.args[k] = Number(v);
    } else {
      return { ...p, cmd: null, error: lineError(lineNo, `bad number in word '${k}${v}'`) };
    }
  }
  return p;
}

module.exports = { parseLine, stripLine };
