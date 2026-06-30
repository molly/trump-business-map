#!/usr/bin/env python3
"""
Verifies that every edge drawn on the map has a row in the edges table.

An "edge" here is a <path> in the 'Arrows' group of base.svg. Its name is the
inkscape:label when present, falling back to a non-generic id. Every such name
must match an id in the edges table; an arrow with no matching row renders a
relationship the data doesn't describe (no label, citations, or panel entry).

This is the reverse of test_svg_sync.py (which checks DB edges appear in the SVG).

Exit 0 on success, 1 on failure.
"""

import re
import sqlite3
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).parent.parent
DB_PATH = ROOT / "data" / "trump_crypto.db"
SVG_PATH = ROOT / "data" / "base.svg"

SVG_NS = "http://www.w3.org/2000/svg"
INK_NS = "http://www.inkscape.org/namespaces/inkscape"
GENERIC_ID = re.compile(r"^path[\d\-]+$")
ARROWS_GROUP = "Arrows"


def arrow_names(svg_path):
    """Return the names of all <path> elements inside the 'Arrows' group.

    Name is inkscape:label when present; falls back to id if id is not a
    generic auto-generated value (e.g. 'path42'). Generic/unnamed paths are
    skipped — they are decorative, not edges.
    """
    tree = ET.parse(svg_path)
    root = tree.getroot()

    arrows = None
    for g in root.iter(f"{{{SVG_NS}}}g"):
        if g.get(f"{{{INK_NS}}}label") == ARROWS_GROUP:
            arrows = g
            break
    if arrows is None:
        raise SystemExit(f"FAIL — no {ARROWS_GROUP!r} group found in {SVG_PATH}")

    names = []
    for path in arrows.iter(f"{{{SVG_NS}}}path"):
        label = path.get(f"{{{INK_NS}}}label")
        if label:
            names.append(label)
            continue
        pid = path.get("id", "")
        if pid and not GENERIC_ID.match(pid):
            names.append(pid)
    return names


def main():
    conn = sqlite3.connect(DB_PATH)
    edge_ids = {r[0] for r in conn.execute("SELECT id FROM edges")}
    conn.close()

    names = arrow_names(SVG_PATH)
    missing = sorted({n for n in names if n not in edge_ids})

    if missing:
        print(f"FAIL — {len(missing)} arrow(s) with no row in the edges table:")
        for name in missing:
            print(f"  {name!r}")
        raise SystemExit(1)

    print(f"OK — all {len(names)} arrows in the {ARROWS_GROUP!r} group have an edge row")


if __name__ == "__main__":
    main()
