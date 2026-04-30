#!/usr/bin/env python3
"""
Lists all edges that have no entry in entity_citations.

Exit 0 always (informational only).
"""

import sqlite3
from pathlib import Path

DB_PATH = Path(__file__).parent.parent / "data" / "trump_crypto.db"

# Edge labels that don't require citations (personal/family relationships,
# public legal structures like family trusts).
SKIP_LABELS = {"father", "mother", "spouse", "sibling", "child", "beneficiary", "controls"}


def main():
    conn = sqlite3.connect(DB_PATH)
    rows = conn.execute(
        """
        SELECT e.id, e.source, e.target, e.label
        FROM edges e
        WHERE NOT EXISTS (
            SELECT 1 FROM entity_citations ec
            WHERE ec.entity_type = 'edge' AND ec.entity_id = e.id
        )
          AND (e.label IS NULL OR e.label NOT IN (%s))
          AND NOT EXISTS (
            SELECT 1 FROM nodes n
            WHERE n.type = 'unknown' AND (n.id = e.source OR n.id = e.target)
          )
        ORDER BY e.id
        """
        % ",".join("?" * len(SKIP_LABELS)),
        list(SKIP_LABELS),
    ).fetchall()
    conn.close()

    if not rows:
        print("All edges have at least one citation.")
        return

    print(f"{len(rows)} uncited edge(s):\n")
    for eid, source, target, label in rows:
        desc = f"{source} → {target}"
        if label:
            desc += f"  [{label}]"
        print(f"  {eid}  ({desc})")


if __name__ == "__main__":
    main()
