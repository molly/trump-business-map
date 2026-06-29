#!/usr/bin/env python3
"""
Verifies that every edge with no label of its own borrows one via label_via,
and that label_via references resolve to an edge that actually has a label.

An edge with no label renders no text on the map, so highlighting it can only
light a shared label if label_via points at the edge that draws it.

Exit 0 on success, 1 on failure.
"""

import sqlite3
from pathlib import Path

ROOT = Path(__file__).parent.parent
DB_PATH = ROOT / "data" / "trump_crypto.db"


def is_blank(value):
    return value is None or value.strip() == ""


def main():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    edges = [dict(r) for r in conn.execute("SELECT id, label, label_via FROM edges")]
    conn.close()

    labels_by_id = {e["id"]: e["label"] for e in edges}

    missing_via = []
    bad_via = []
    for e in edges:
        if not is_blank(e["label"]):
            continue
        via = e["label_via"]
        if is_blank(via):
            missing_via.append(e["id"])
        elif via not in labels_by_id:
            bad_via.append((e["id"], via, "no such edge"))
        elif is_blank(labels_by_id[via]):
            bad_via.append((e["id"], via, "referenced edge has no label"))

    if missing_via or bad_via:
        if missing_via:
            print(f"FAIL — {len(missing_via)} edge(s) with no label and no label_via:")
            for eid in sorted(missing_via):
                print(f"  {eid!r}")
        if bad_via:
            print(f"FAIL — {len(bad_via)} edge(s) with an invalid label_via:")
            for eid, via, why in sorted(bad_via):
                print(f"  {eid!r} -> {via!r}  ({why})")
        raise SystemExit(1)

    borrowed = sum(1 for e in edges if is_blank(e["label"]))
    print(f"OK — all {borrowed} unlabeled edge(s) borrow a valid label via label_via")


if __name__ == "__main__":
    main()
