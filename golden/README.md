# Golden files

Each case has `NAME.out` (stdout), `NAME.err` (stderr), and an entry in `cases.json` (arguments and exit code).
`tools/make_golden.py` makes them: it runs the Python original `fdm-gcode-analyzer` on the files in `inputs/`.
Run it with the folder of the original as the only argument. The tests read the files in text mode and
compare the text of the port output exactly (CRLF is converted to LF).

Cases by input file:

- `square.gcode`: clean case (one warning for an unsupported command). Text, JSON, CSV and check output.
- `defects.gcode`: one planted defect per check. Exit code 1.
- `travel_only.gcode`: edge case with no extrude moves (GCA009). Exit code 1.
- `edge.gcode`: inch units, relative moves, dwell, G10, zero feed, line numbers, checksum, bad words, a non-ASCII byte.
- Option cases: custom diameter, density, acceleration, flow limit, bed and default feed.

All data is synthetic.
