'use strict';
// Group moves into layers from the Z of extrude moves.
const { fsum } = require('./pyfmt');

const Z_TOL = 1e-6;

// Return { preamble, layers }. Layer 0 is the preamble. A G10 joins the layer in progress.
function buildLayers(moves, g10Marks) {
  const groups = [{ z: null, moves: [], g10: 0 }];
  let cur = null;
  const groupOf = []; // group index per move
  for (const m of moves) {
    if (m.kind === 'extrude' && (cur === null || Math.abs(m.z - cur) > Z_TOL)) {
      cur = m.z;
      groups.push({ z: m.z, moves: [], g10: 0 });
    }
    const g = cur === null ? 0 : groups.length - 1;
    groupOf.push(g);
    groups[g].moves.push(m);
  }
  for (const pos of g10Marks) groups[pos > 0 ? groupOf[pos - 1] : 0].g10 += 1;
  const out = groups.map((grp, i) => {
    const flows = grp.moves.filter((m) => m.flow !== null).map((m) => m.flow);
    return {
      index: i,
      z: grp.z,
      height: i > 0 ? grp.z - (i > 1 ? groups[i - 1].z : 0.0) : null,
      extruded_mm: fsum(grp.moves.filter((m) => m.de > 0).map((m) => m.de)),
      t_accel_s: fsum(grp.moves.map((m) => m.tAccel)),
      t_feed_s: fsum(grp.moves.map((m) => m.tFeed)),
      peak_flow: flows.length ? flows.reduce((a, b) => (b > a ? b : a)) : null,
      retractions: grp.moves.filter((m) => m.kind === 'retract').length + grp.g10,
    };
  });
  return { preamble: out[0], layers: out.slice(1) };
}

module.exports = { buildLayers };
