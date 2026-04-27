#!/usr/bin/env python3
"""
prepare_data.py — Exports public/data.json from SQLite and copies base.svg to public/.

Usage: python prepare_data.py
"""

import json
import shutil
import sqlite3
from pathlib import Path

ROOT = Path(__file__).parent
DB_PATH = ROOT / "data" / "trump_crypto.db"
SVG_PATH = ROOT / "data" / "base.svg"
PUBLIC_DIR = ROOT / "public"

PUBLIC_DIR.mkdir(exist_ok=True)

conn = sqlite3.connect(DB_PATH)
conn.row_factory = sqlite3.Row


def fetch_all(query):
    return [dict(row) for row in conn.execute(query)]


data = {
    "nodes": fetch_all("SELECT * FROM nodes"),
    "edges": fetch_all("SELECT * FROM edges"),
    "citations": fetch_all("SELECT * FROM citations"),
    "entity_citations": fetch_all("SELECT * FROM entity_citations"),
}

conn.close()

out = PUBLIC_DIR / "data.json"
out.write_text(json.dumps(data, indent=2))
print(f"✓ {out}  ({len(data['nodes'])} nodes, {len(data['edges'])} edges, "
      f"{len(data['citations'])} citations)")

shutil.copy(SVG_PATH, PUBLIC_DIR / "diagram.svg")
print(f"✓ {PUBLIC_DIR / 'diagram.svg'}")
