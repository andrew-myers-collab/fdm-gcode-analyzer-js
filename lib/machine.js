'use strict';
// Modal state and replay of a G-code file.
const { INFO, WARNING, Finding } = require('./checks');
const { feedOnlyTime, accelTime } = require('./motion');
const { parseLine } = require('./parser');
const { fsum, general } = require('./pyfmt');

const EPS = 1e-9;
const INCH = 25.4;

const defaultConfig = () => ({
  diameter: 1.75,
  density: 1.24,
  accel: 1000.0,
  defaultFeed: 1500.0,
  maxFlow: 15.0,
  bed: [220.0, 220.0],
});

const filamentArea = (diameter) => Math.PI * ((diameter / 2.0) * (diameter / 2.0));

class Machine {
  constructor(cfg) {
    this.cfg = cfg;
    this.area = filamentArea(cfg.diameter);
    this.pos = { X: 0, Y: 0, Z: 0, E: 0 };
    this.feed = null;
    this.absXyz = true;
    this.absE = true;
    this.inch = false;
    this.moves = [];
    this.findings = [];
    this.g10Marks = []; // move count at each G10
    this.warnedFeed = false;
    this.warnedInch = false;
  }

  find(id, severity, line, message) {
    this.findings.push(new Finding(id, severity, line, message));
  }

  feedLine(raw, lineNo) {
    const p = parseLine(raw, lineNo);
    if (p.error) {
      this.findings.push(p.error);
      return;
    }
    if (p.empty) return;
    const a = p.args;
    switch (p.cmd) {
      case 'G0': case 'G1': case 'G2': case 'G3':
        if (p.cmd === 'G2' || p.cmd === 'G3') {
          this.find('GCA003', WARNING, lineNo,
            `arc ${p.cmd} treated as a straight line to its end point`);
        }
        this.move(lineNo, a);
        break;
      case 'G4': this.dwell(lineNo, a); break;
      case 'G10':
        this.g10Marks.push(this.moves.length);
        this.find('GCA007', INFO, lineNo, 'G10 firmware retract; length unknown, counted only');
        break;
      case 'G11': break;
      case 'G20':
        this.inch = true;
        if (!this.warnedInch) {
          this.warnedInch = true;
          this.find('GCA005', INFO, lineNo, 'G20 inch units in use');
        }
        break;
      case 'G21': this.inch = false; break;
      case 'G28': {
        const axes = ['X', 'Y', 'Z'].filter((k) => k in a);
        for (const k of axes.length ? axes : ['X', 'Y', 'Z']) this.pos[k] = 0;
        break;
      }
      case 'G90': this.absXyz = true; break;
      case 'G91': this.absXyz = false; break;
      case 'G92': this.setPosition(a); break;
      case 'M82': this.absE = true; break;
      case 'M83': this.absE = false; break;
      default:
        this.find('GCA002', WARNING, lineNo, `unsupported command ${p.cmd}; ignored`);
    }
  }

  scale() {
    return this.inch ? INCH : 1.0;
  }

  setPosition(a) {
    const axes = ['X', 'Y', 'Z', 'E'].filter((k) => k in a);
    if (!axes.length) {
      this.pos = { X: 0, Y: 0, Z: 0, E: 0 };
      return;
    }
    for (const k of axes) if (a[k] !== null) this.pos[k] = a[k] * this.scale();
  }

  dwell(lineNo, a) {
    const sec = (a.P ?? 0.0) / 1000.0 + (a.S ?? 0.0);
    const { X, Y, Z } = this.pos;
    this.moves.push({ lineNo, kind: 'dwell', dxyz: 0.0, de: 0.0, feed: null,
      tFeed: sec, tAccel: sec, flow: null, z: Z, x: X, y: Y });
  }

  target(a, axis, absolute) {
    const v = a[axis];
    if (v === undefined || v === null) return this.pos[axis];
    return absolute ? v * this.scale() : this.pos[axis] + v * this.scale();
  }

  move(lineNo, a) {
    if (a.F !== undefined && a.F !== null) this.feed = a.F * this.scale();
    const nx = this.target(a, 'X', this.absXyz);
    const ny = this.target(a, 'Y', this.absXyz);
    const nz = this.target(a, 'Z', this.absXyz);
    const ne = this.target(a, 'E', this.absE);
    const dx = nx - this.pos.X;
    const dy = ny - this.pos.Y;
    const dz = nz - this.pos.Z;
    let dxyz = Math.sqrt(dx * dx + dy * dy + dz * dz);
    let de = ne - this.pos.E;
    this.pos = { X: nx, Y: ny, Z: nz, E: ne };
    if (dxyz <= EPS && Math.abs(de) <= EPS) return; // no motion, no record
    if (Math.abs(de) <= EPS) de = 0.0;
    if (dxyz <= EPS) dxyz = 0.0;
    let kind = 'travel';
    if (de < 0) kind = 'retract';
    else if (de > 0) kind = dxyz > 0 ? 'extrude' : 'prime';
    let feed = this.feed;
    if (feed === null) {
      feed = this.cfg.defaultFeed;
      if (!this.warnedFeed) {
        this.warnedFeed = true;
        this.find('GCA004', WARNING, lineNo, `move with no feed set; using default ${general(feed)} mm/min`);
      }
    }
    let tFeed = 0.0;
    let tAccel = 0.0;
    let flow = null;
    if (feed <= 0) {
      this.find('GCA011', WARNING, lineNo, 'feed <= 0 on a move; time 0 and no flow');
    } else {
      const dist = dxyz > 0 ? dxyz : Math.abs(de);
      tFeed = feedOnlyTime(dist, feed);
      tAccel = accelTime(dist, feed, this.cfg.accel);
      if (kind === 'extrude') flow = (de * this.area) / tFeed;
    }
    this.moves.push({ lineNo, kind, dxyz, de, feed, tFeed, tAccel, flow, z: nz, x: nx, y: ny });
  }
}

// Replay all lines. Return { moves, findings, g10Marks }.
function replay(lines, cfg) {
  const m = new Machine(cfg);
  lines.forEach((raw, i) => m.feedLine(raw, i + 1));
  return { moves: m.moves, findings: m.findings, g10Marks: m.g10Marks };
}

// Totals for the whole file. The caller adds the layer count.
function totals(res, cfg) {
  const { moves } = res;
  const ext = fsum(moves.filter((m) => m.de > 0).map((m) => m.de));
  const ret = fsum(moves.filter((m) => m.de < 0).map((m) => -m.de));
  const filament = ext - ret;
  const volume = filament * filamentArea(cfg.diameter);
  let peak = null;
  let peakLine = null;
  for (const m of moves) {
    if (m.flow !== null && (peak === null || m.flow > peak)) {
      peak = m.flow;
      peakLine = m.lineNo; // ties keep the first line
    }
  }
  return {
    moves: moves.length,
    time_feed_s: fsum(moves.map((m) => m.tFeed)),
    time_accel_s: fsum(moves.map((m) => m.tAccel)),
    extruded_mm: ext,
    retracted_mm: ret,
    filament_mm: filament,
    volume_mm3: volume,
    mass_g: (volume / 1000.0) * cfg.density,
    peak_flow_mm3_s: peak,
    peak_flow_line: peakLine,
    retractions: moves.filter((m) => m.kind === 'retract').length + res.g10Marks.length,
  };
}

module.exports = { defaultConfig, filamentArea, replay, totals };
