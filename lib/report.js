'use strict';
// Text, CSV and JSON output.
const { fixed, pad, repr } = require('./pyfmt');

// H:MM:SS, rounded to the nearest second.
function hms(sec) {
  const n = Math.floor(sec + 0.5);
  const mm = String(Math.floor((n % 3600) / 60)).padStart(2, '0');
  const ss = String(n % 60).padStart(2, '0');
  return `${Math.floor(n / 3600)}:${mm}:${ss}`;
}

const timeText = (sec) => `${hms(sec)}  (${fixed(sec, 2)} s)`;
const num = (v, digits) => (v === null ? '' : fixed(v, digits));
const label = (layer) => (layer.index === 0 ? 'pre' : String(layer.index));

function summaryText(t, nLayers, findings) {
  const peak = t.peak_flow_mm3_s === null
    ? 'n/a'
    : `${fixed(t.peak_flow_mm3_s, 2)} mm3/s (line ${t.peak_flow_line})`;
  const rows = [
    ['Moves', String(t.moves)],
    ['Time (feed-only)', timeText(t.time_feed_s)],
    ['Time (accel)', timeText(t.time_accel_s)],
    ['Filament', `${fixed(t.filament_mm, 2)} mm  (extruded ${fixed(t.extruded_mm, 2)} mm, ` +
      `retracted ${fixed(t.retracted_mm, 2)} mm)`],
    ['Volume', `${fixed(t.volume_mm3, 3)} mm3`],
    ['Mass', `${fixed(t.mass_g, 3)} g`],
    ['Peak flow', peak],
    ['Retractions', String(t.retractions)],
    ['Layers', String(nLayers)],
  ];
  const lines = rows.map(([k, v]) => `${k}  ${v}`).concat(findings.map((f) => f.text()));
  return lines.join('\n') + '\n';
}

function layersText(preamble, layers, findings, showPre) {
  const out = [`${pad('Layer', 5)}  ${pad('Z mm', 8)}  ${pad('Height', 7)}  ${pad('Extruded', 9)}  ` +
    `${pad('Accel s', 9)}  ${pad('Feed s', 9)}  ${pad('Peak flow', 9)}  ${pad('Retr', 4)}`];
  for (const r of (showPre ? [preamble] : []).concat(layers)) {
    out.push(`${pad(label(r), 5)}  ${pad(num(r.z, 3), 8)}  ${pad(num(r.height, 3), 7)}  ` +
      `${pad(fixed(r.extruded_mm, 2), 9)}  ${pad(fixed(r.t_accel_s, 2), 9)}  ` +
      `${pad(fixed(r.t_feed_s, 2), 9)}  ${pad(num(r.peak_flow, 2), 9)}  ${pad(r.retractions, 4)}`);
  }
  return out.concat(findings.map((f) => f.text())).join('\n') + '\n';
}

function layersCsv(preamble, layers, showPre) {
  const rows = ['index,z,height,extruded_mm,t_accel_s,t_feed_s,peak_flow,retractions'];
  for (const r of (showPre ? [preamble] : []).concat(layers)) {
    rows.push([label(r), num(r.z, 4), num(r.height, 4), fixed(r.extruded_mm, 4),
      fixed(r.t_accel_s, 4), fixed(r.t_feed_s, 4), num(r.peak_flow, 4), r.retractions].join(','));
  }
  return rows.join('\n') + '\n';
}

// JSON writer that prints like Python json.dumps(indent=2). Floats keep ".0".
const FLOAT_KEYS = new Set(['time_feed_s', 'time_accel_s', 'extruded_mm', 'retracted_mm',
  'filament_mm', 'volume_mm3', 'mass_g', 'peak_flow_mm3_s', 'z', 'height', 't_accel_s',
  't_feed_s', 'peak_flow']);

function jsonString(s) {
  return JSON.stringify(s).replace(/[\u0080-\uffff]/g, (c) =>
    '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
}

function jsonValue(v, key, indent) {
  if (v === null) return 'null';
  if (typeof v === 'string') return jsonString(v);
  if (typeof v === 'number') return FLOAT_KEYS.has(key) ? repr(v) : String(v);
  const inner = indent + '  ';
  if (Array.isArray(v)) {
    if (!v.length) return '[]';
    return '[\n' + v.map((x) => inner + jsonValue(x, key, inner)).join(',\n') + '\n' + indent + ']';
  }
  const items = Object.entries(v).map(([k, x]) => `${inner}${jsonString(k)}: ${jsonValue(x, k, inner)}`);
  return '{\n' + items.join(',\n') + '\n' + indent + '}';
}

function fullJson(t, nLayers, preamble, layers, findings) {
  const doc = {
    totals: { ...t, layers: nLayers },
    preamble,
    layers,
    findings: findings.map((f) => ({ id: f.id, severity: f.severity, line: f.line, message: f.message })),
  };
  return jsonValue(doc, '', '') + '\n';
}

module.exports = { hms, summaryText, layersText, layersCsv, fullJson };
