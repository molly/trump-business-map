#!/usr/bin/env python3
"""
Verifies that every node/edge ID in the DB has a labeled path in base.svg,
and that no label appears more than once. The 'Old' group is excluded.

A missing 'group'-type node is reported as a warning only; any other missing
node, missing edge, or duplicate is a failure.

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


def svg_names(svg_path):
    """Return list of names for all <path> elements outside the Old group.

    Name is inkscape:label when present; falls back to id if id is not a
    generic auto-generated value (e.g. 'path42').
    """
    tree = ET.parse(svg_path)
    root = tree.getroot()

    old_group = None
    for g in root.iter(f"{{{SVG_NS}}}g"):
        if g.get(f"{{{INK_NS}}}label") == "Old":
            old_group = g
            break

    old_pyids = set()
    if old_group is not None:
        for elem in old_group.iter():
            old_pyids.add(id(elem))

    names = []
    for path in root.iter(f"{{{SVG_NS}}}path"):
        if id(path) in old_pyids:
            continue
        label = path.get(f"{{{INK_NS}}}label")
        if label:
            names.append(label)
            continue
        eid = path.get("id", "")
        if eid and not GENERIC_ID.match(eid):
            names.append(eid)

    return names


def main():
    conn = sqlite3.connect(DB_PATH)
    node_types = {r[0]: r[1] for r in conn.execute("SELECT id, type FROM nodes")}
    edge_ids = {r[0] for r in conn.execute("SELECT id FROM edges WHERE date_end IS NULL")}
    conn.close()

    node_ids = set(node_types)
    names = svg_names(SVG_PATH)
    name_set = set(names)

    errors = []
    warnings = []

    # Duplicates
    seen: dict[str, int] = {}
    for n in names:
        seen[n] = seen.get(n, 0) + 1
    for name, count in sorted(seen.items()):
        if count > 1:
            errors.append(f"duplicate in SVG: {name!r} appears {count} times")

    # Missing nodes — a missing 'group' node is only a warning, since groups
    # are visual containers that may legitimately not be drawn yet.
    for nid in sorted(node_ids - name_set):
        msg = f"node missing from SVG: {nid!r}"
        if node_types[nid] == "group":
            warnings.append(msg)
        else:
            errors.append(msg)

    # Missing edges
    for eid in sorted(edge_ids - name_set):
        errors.append(f"edge missing from SVG: {eid!r}")

    if warnings:
        print(f"WARN — {len(warnings)} group node(s) missing from SVG:")
        for w in warnings:
            print(f"  {w}")

    if errors:
        print(f"FAIL — {len(errors)} error(s):")
        for e in errors:
            print(f"  {e}")
        raise SystemExit(1)

    print(
        f"OK — {len(node_ids)} nodes and {len(edge_ids)} current edges "
        f"all present in SVG, no duplicates"
    )


if __name__ == "__main__":
    main()
