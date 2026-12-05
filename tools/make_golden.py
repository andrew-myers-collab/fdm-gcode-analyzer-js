"""Write the golden files by running the Python original. Usage: python make_golden.py ORIGINAL_DIR"""
import json
import os
import subprocess
import sys

orig = os.path.abspath(sys.argv[1])
here = os.path.dirname(os.path.abspath(__file__))
gold = os.path.join(here, "..", "golden")
inputs = os.path.join(gold, "inputs")
env = dict(os.environ, PYTHONPATH=orig, PYTHONIOENCODING="utf-8")

CASES = [
    ("clean_summary_text", ["summary", "square.gcode"]),
    ("clean_summary_json", ["summary", "square.gcode", "--format", "json"]),
    ("clean_layers_text", ["layers", "square.gcode"]),
    ("clean_layers_csv", ["layers", "square.gcode", "--format", "csv"]),
    ("clean_layers_json", ["layers", "square.gcode", "--format", "json"]),
    ("clean_check", ["check", "square.gcode"]),
    ("defects_summary_text", ["summary", "defects.gcode"]),
    ("defects_summary_json", ["summary", "defects.gcode", "--format", "json"]),
    ("defects_layers_text", ["layers", "defects.gcode"]),
    ("defects_check", ["check", "defects.gcode"]),
    ("travel_summary_text", ["summary", "travel_only.gcode"]),
    ("travel_summary_json", ["summary", "travel_only.gcode", "--format", "json"]),
    ("travel_layers_csv", ["layers", "travel_only.gcode", "--format", "csv"]),
    ("travel_check", ["check", "travel_only.gcode"]),
    ("edge_summary_json", ["summary", "edge.gcode", "--format", "json"]),
    ("edge_summary_text", ["summary", "edge.gcode"]),
    ("edge_layers_text", ["layers", "edge.gcode"]),
    ("edge_layers_csv", ["layers", "edge.gcode", "--format", "csv"]),
    ("edge_check", ["check", "edge.gcode"]),
    ("opts_summary_json", ["summary", "square.gcode", "--format", "json", "--diameter", "2.85",
                           "--density", "1.05", "--accel", "500", "--max-flow", "2", "--bed", "20x20"]),
    ("opts_check", ["check", "square.gcode", "--max-flow", "2", "--bed", "20x20"]),
    ("opts_default_feed", ["summary", "defects.gcode", "--default-feed", "900", "--format", "json"]),
]

index = []
for name, args in CASES:
    p = subprocess.run([sys.executable, "-m", "fdm_gcode_analyzer"] + args,
                       cwd=inputs, env=env, capture_output=True)
    out = p.stdout.decode("utf-8").replace("\r\n", "\n")
    err = p.stderr.decode("utf-8").replace("\r\n", "\n")
    with open(os.path.join(gold, name + ".out"), "w", encoding="utf-8", newline="\n") as f:
        f.write(out)
    with open(os.path.join(gold, name + ".err"), "w", encoding="utf-8", newline="\n") as f:
        f.write(err)
    index.append({"name": name, "args": args, "exit": p.returncode})
with open(os.path.join(gold, "cases.json"), "w", encoding="utf-8", newline="\n") as f:
    json.dump(index, f, indent=2)
    f.write("\n")
print(len(index), "cases")
