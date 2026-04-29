#!/usr/bin/env python3
"""
Verifies that every citation in the citations table has at least one
corresponding entry in entity_citations.

Exit 0 on success, 1 on failure.
"""

import sqlite3
from pathlib import Path

ROOT = Path(__file__).parent.parent
DB_PATH = ROOT / "data" / "trump_crypto.db"


def main():
    conn = sqlite3.connect(DB_PATH)
    citation_ids = {r[0] for r in conn.execute("SELECT id FROM citations")}
    used_ids = {r[0] for r in conn.execute("SELECT DISTINCT citation_id FROM entity_citations")}
    conn.close()

    unused = sorted(citation_ids - used_ids)

    if unused:
        print(f"FAIL — {len(unused)} citation(s) with no use in entity_citations:")
        for cid in unused:
            print(f"  {cid!r}")
        raise SystemExit(1)

    print(f"OK — all {len(citation_ids)} citations have at least one use in entity_citations")


if __name__ == "__main__":
    main()
