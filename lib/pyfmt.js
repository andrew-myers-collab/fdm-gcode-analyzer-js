'use strict';
// Number formatting and sums that match Python, so output equals the original.

// Python whitespace (str.isspace). JavaScript \s differs at U+FEFF, U+001C..U+001F and U+0085.
const WS = '\\t\\n\\v\\f\\r\\x1c-\\x20\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000';
const WS_RE = new RegExp(`^[${WS}]+|[${WS}]+$`, 'g');

function strip(s) {
  return s.replace(WS_RE, '');
}

// Python fixed format "{x:.Nf}". Ties round to even on the exact binary value.
function fixed(x, digits) {
  if (Number.isNaN(x)) return 'nan';
  if (!Number.isFinite(x)) return x < 0 ? '-inf' : 'inf';
  const neg = x < 0 || Object.is(x, -0);
  const a = Math.abs(x);
  let s;
  if (a >= 1e21) {
    s = BigInt(a).toString() + (digits > 0 ? '.' + '0'.repeat(digits) : '');
  } else {
    s = a.toFixed(digits);
    const long = a.toFixed(Math.min(100, digits + 60));
    const tail = long.slice(long.indexOf('.') + 1 + digits);
    if (/^50*$/.test(tail)) {
      // Exact tie: JavaScript rounds up, Python rounds to even.
      const down = long.slice(0, long.length - tail.length).replace(/\.$/, '');
      const last = down.replace('.', '').slice(-1);
      s = Number(last) % 2 === 0 ? down : s;
    }
  }
  return neg ? '-' + s : s;
}

// Python general format "{x:g}" (6 significant digits).
function general(x) {
  if (Number.isNaN(x)) return 'nan';
  if (!Number.isFinite(x)) return x < 0 ? '-inf' : 'inf';
  if (x === 0) return Object.is(x, -0) ? '-0' : '0';
  const exp = Number(x.toExponential(5).split('e')[1]);
  let s;
  if (exp < -4 || exp >= 6) {
    let [m, e] = x.toExponential(5).split('e');
    if (m.includes('.')) m = m.replace(/0+$/, '').replace(/\.$/, '');
    const sign = e[0] === '-' ? '-' : '+';
    s = `${m}e${sign}${e.replace(/^[+-]/, '').padStart(2, '0')}`;
  } else {
    s = x.toFixed(Math.max(0, 5 - exp));
    if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  }
  return s;
}

// Python repr(float), used by json.dumps.
function repr(x) {
  if (Number.isNaN(x)) return 'NaN';
  if (!Number.isFinite(x)) return x < 0 ? '-Infinity' : 'Infinity';
  if (x === 0) return Object.is(x, -0) ? '-0.0' : '0.0';
  const [mant, e] = x.toExponential().split('e');
  const exp = Number(e);
  const neg = mant[0] === '-';
  const digits = mant.replace('-', '').replace('.', '');
  let s;
  if (exp < -4 || exp >= 16) {
    const m = digits.length > 1 ? digits[0] + '.' + digits.slice(1) : digits;
    s = `${m}e${exp < 0 ? '-' : '+'}${String(Math.abs(exp)).padStart(2, '0')}`;
  } else if (exp < 0) {
    s = '0.' + '0'.repeat(-exp - 1) + digits;
  } else if (digits.length <= exp + 1) {
    s = digits + '0'.repeat(exp + 1 - digits.length) + '.0';
  } else {
    s = digits.slice(0, exp + 1) + '.' + digits.slice(exp + 1);
  }
  return neg ? '-' + s : s;
}

// Exactly rounded sum, like Python math.fsum (Shewchuk partials).
function fsum(values) {
  const partials = [];
  for (let x of values) {
    let i = 0;
    for (let y of partials) {
      if (Math.abs(x) < Math.abs(y)) [x, y] = [y, x];
      const hi = x + y;
      const lo = y - (hi - x);
      if (lo !== 0) partials[i++] = lo;
      x = hi;
    }
    partials.length = i;
    partials.push(x);
  }
  let n = partials.length;
  let hi = 0;
  if (n > 0) {
    hi = partials[--n];
    let lo = 0;
    while (n > 0) {
      const x = hi;
      const y = partials[--n];
      hi = x + y;
      lo = y - (hi - x);
      if (lo !== 0) break;
    }
    if (n > 0 && ((lo < 0 && partials[n - 1] < 0) || (lo > 0 && partials[n - 1] > 0))) {
      const y = lo * 2;
      const x = hi + y;
      if (y === x - hi) hi = x;
    }
  }
  return hi;
}

// Left-pad like Python "{s:>N}".
function pad(s, width) {
  return String(s).padStart(width);
}

module.exports = { WS, strip, fixed, general, repr, fsum, pad };
