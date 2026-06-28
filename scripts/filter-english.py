#!/usr/bin/env python3
"""Strip non-English entries from a Scryfall bulk JSON file (one card object per line, wrapped in a
JSON array). Streams line-by-line in constant memory, so the ~2.4 GB "All Cards" export is fine.

Usage:  python scripts/filter-english.py [INPUT.json] [OUTPUT.json]
Default output: <input>-en.json next to the input.
"""
import json
import os
import sys

DEFAULT_IN = r"C:\Users\unive\Downloads\all-cards-20260628092123.json"

inp = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_IN
out = sys.argv[2] if len(sys.argv) > 2 else os.path.splitext(inp)[0] + "-en.json"

scanned = kept = 0
with open(inp, "r", encoding="utf-8") as fin, open(out, "w", encoding="utf-8") as fout:
    fout.write("[\n")
    first = True
    for line in fin:
        s = line.strip().rstrip(",")
        if s in ("", "[", "]"):
            continue
        scanned += 1
        try:
            card = json.loads(s)
        except json.JSONDecodeError:
            continue
        if card.get("lang") != "en":
            continue
        if not first:
            fout.write(",\n")
        json.dump(card, fout, ensure_ascii=False, separators=(",", ":"))
        first = False
        kept += 1
        if scanned % 100000 == 0:
            print(f"  scanned {scanned:,}, kept {kept:,}", file=sys.stderr)
    fout.write("\n]\n")

print(f"Done. Scanned {scanned:,} objects, kept {kept:,} English cards.")
print(f"Wrote {out} ({os.path.getsize(out) / 1e6:.0f} MB)")
