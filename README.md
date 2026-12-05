# fdm-gcode-analyzer-js

[![ci](https://github.com/andrew-myers-collab/fdm-gcode-analyzer-js/actions/workflows/ci.yml/badge.svg)](https://github.com/andrew-myers-collab/fdm-gcode-analyzer-js/actions/workflows/ci.yml)

Slicer time and filament figures are hard to check, and they hide the per-move flow peaks that cause under-extrusion on fast prints. This tool reads a fused deposition modeling (FDM) G-code file, replays every move with one stated motion model, and prints a time estimate, filament length and mass, peak volumetric flow, retraction count, and a per-layer summary. This is the JavaScript (Node, no dependencies) version of `fdm-gcode-analyzer`, which is written in Python. Both give the same results on the same input.

## Quick start

Node 20 or later. No install step.

```
node bin/cli.js summary samples/square.gcode
node bin/cli.js layers samples/square.gcode --format csv
node bin/cli.js check samples/defects.gcode
node --test
node bin/cli.js demo
```

Shared options: `--diameter MM` (1.75), `--density G_CM3` (1.24), `--accel MM_S2` (1000), `--default-feed MM_MIN` (1500), `--max-flow MM3_S` (15), `--bed XxY` (220x220).

| Command | Output | Exit codes |
|---|---|---|
| `summary FILE [--format text\|json]` | totals and findings | 0 no error, 1 any error, 2 usage or file error |
| `layers FILE [--format text\|csv\|json]` | one row per layer, with a `pre` row for moves before layer 1 | as `summary` |
| `check FILE` | findings only, one per line | 0 none or info only, 1 any error, 3 warnings only, 2 usage |
| `demo` | summary and layer table of the clean sample, findings of the defect sample | 0 |

## Supported commands

| Command | Handling |
|---|---|
| G0, G1 | Same motion. `F` updates the feed before the move. |
| G4 | Dwell. `P` is milliseconds, `S` is seconds. Added to both time totals. |
| G10 | Counted as one retraction (length unknown). G11 counts as nothing. |
| G20, G21 | Inch or mm units. In inch mode X, Y, Z, E and F are multiplied by 25.4. |
| G28 | Sets named axes (or X, Y, Z) to 0. No time. E is unchanged. |
| G90, G91 | Absolute or relative X, Y, Z. They do not change the extruder mode. |
| G92 | Sets named axes with no motion. With no axes, sets X, Y, Z and E to 0. |
| M82, M83 | Absolute or relative extruder. |
| G2, G3 | Warning. Treated as a straight line to the end point. |
| Others, T codes | Warning. Ignored. |

A line holds one command (the first G, M or T word). A G0/G1 with no XYZ and no E change makes no move record.

## Formulas

| Quantity | Formula | Unit |
|---|---|---|
| Move length | dxyz = sqrt(dx^2 + dy^2 + dz^2) | mm |
| Feed distance D | dxyz if dxyz > 0, else abs(de) | mm |
| Speed | v = feed / 60 | mm/s |
| Feed-only time | t_feed = D / v | s |
| Accel time, D >= v^2/a | t_accel = D / v + v / a | s |
| Accel time, D < v^2/a | t_accel = 2 x sqrt(D / a) | s |
| Filament area | A_f = pi x (d / 2)^2 | mm2 |
| Filament length | extruded (sum of de > 0) minus retracted (sum of abs(de), de < 0) | mm |
| Volume | filament_mm x A_f | mm3 |
| Mass | volume / 1000 x density | g |
| Flow (extrude moves) | de x A_f / t_feed | mm3/s |
| Retractions | retract moves + G10 commands | count |
| Layer start | first extrude move with Z more than 1e-6 mm from the current layer Z | mm |

Move classes: extrude (dxyz > 0, de > 0), retract (de < 0), prime (dxyz = 0, de > 0), travel (dxyz > 0, de = 0), dwell (G4).

## Checks

| ID | Severity | Meaning |
|---|---|---|
| GCA001 | error | Bad number in a word, or no command letter. Line skipped. |
| GCA002 | warning | Unsupported G, M or T command. Ignored. |
| GCA003 | warning | G2 or G3 arc, treated as a straight line. |
| GCA004 | warning | Move before any feed; `--default-feed` used. Fires once. |
| GCA005 | info | G20 inch units seen. Fires once. |
| GCA006 | warning | Extrude move with flow above `--max-flow`. One per move. |
| GCA007 | info | G10 firmware retract seen (count only). |
| GCA008 | warning | Extrude move at Z <= 0. |
| GCA009 | error | No extrude moves in the file. |
| GCA010 | warning | Extrude move ends outside the `--bed` area. |
| GCA011 | warning | Feed <= 0 on a move; time 0 and no flow. |

## Sample output

```
$ node bin/cli.js summary samples/square.gcode
Moves  22
Time (feed-only)  0:00:09  (9.26 s)
Time (accel)  0:00:10  (9.92 s)
Filament  7.18 mm  (extruded 9.58 mm, retracted 2.40 mm)
Volume  17.270 mm3
Mass  0.021 g
Peak flow  2.40 mm3/s (line 10)
Retractions  3
Layers  3
GCA002 warning line 32: unsupported command M84; ignored

$ node bin/cli.js layers samples/square.gcode
Layer      Z mm   Height   Extruded    Accel s     Feed s  Peak flow  Retr
  pre                          0.00       0.27       0.16                0
    1     0.200    0.200       3.46       2.93       2.73       2.40     1
    2     0.400    0.200       3.46       2.93       2.73       2.40     1
    3     0.600    0.200       2.66       3.79       3.63       2.40     1
GCA002 warning line 32: unsupported command M84; ignored
```

## Design notes

- Time model: every move starts and stops at rest, with constant acceleration. This gives an upper bound on motion time. It ignores junction speed, jerk and look-ahead. The estimate does not match any firmware or slicer; it is the model stated here.
- E-only moves (retract and prime) run at `F` on the extruder axis, so the feed distance is abs(de).
- G90 and G91 do not change the extruder mode. This matches common FDM firmware. Use M82 and M83 for E.
- Layers come from the Z of extrude moves, not from slicer comments. Z-hop and travel moves never start a layer. A retract or G10 at the end of a layer belongs to that layer.
- The default density 1.24 g/cm3 is a generic PLA value. Pass your own `--density`.
- Peak flow ties report the first line.
- JSON output holds `totals`, `preamble`, `layers` and `findings`, with numbers unrounded. Text and CSV round only at the final print.
- Layout: `lib/parser.js` (one line to command and words), `lib/machine.js` (modal state, replay, totals), `lib/motion.js` (time models), `lib/layers.js`, `lib/checks.js`, `lib/report.js`, `lib/cli.js`. `run(argv)` returns `{ code, out, err }`, so tests call it without a process.
- Output equals the Python original byte for byte, so `lib/pyfmt.js` copies four Python behaviors that JavaScript does not have: `math.fsum` (exact sum), `{x:.Nf}` (ties round to even), `{x:g}`, and `repr(float)` for JSON (`5.0`, `1e-05`).
- The golden files in `golden/` come from the Python original. See `golden/README.md`.

## Differences from the original

- Not ported: nothing of the three commands (`summary`, `layers`, `check`). The original has no HTML, SVG, or web output.
- Added: the `demo` command (the original has none), as the spec for ports requires.
- Not ported: `tools/gen_samples.py` (it only rewrites the sample files; the samples are copied).
- Not ported: the Python `unittest` suite. The tests are new (`node --test`), plus golden tests against the original output.
- Command line: the parser is hand written, not argparse. It supports `--opt value`, `--opt=value`, unique prefixes of long options, and `-h`. The usage and error text on stderr differ from argparse. Exit codes are the same (2 for each usage error).
- Number text such as `float("1_0")` that Python accepts for an option value is not accepted here. Python Unicode digits in G-code words are not accepted as numbers either.
- Missing-file messages use a fixed text for the common error codes; other codes show the Node message.

## Limits

No arcs (straight line only), jerk, junction speed, look-ahead, input shaping, heat-up time, multi-tool, slicer comments, binary G-code or plotting. This is a planning aid for checking slicer figures. It is not a firmware simulation and gives no guarantee about a real print.

All data is synthetic.

## License

MIT. See `LICENSE`.
