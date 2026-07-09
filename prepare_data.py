#!/usr/bin/env python3
"""
prepare_data.py — Exports public/data.json from SQLite and copies base.svg to public/.

Usage: python prepare_data.py
"""

import json
import re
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


def normalize_node(node):
    if node.get("image_path"):
        node["image_path"] = "." + node["image_path"]
    return node


# node_id -> [parent_id, ...]. A node may belong to several group nodes.
parents_by_node = {}
for row in conn.execute("SELECT node_id, parent_id FROM node_parents"):
    parents_by_node.setdefault(row["node_id"], []).append(row["parent_id"])


def attach_parents(node):
    node["parents"] = parents_by_node.get(node["id"], [])
    return node


data = {
    "nodes": [attach_parents(normalize_node(n)) for n in fetch_all("SELECT * FROM nodes")],
    "edges": fetch_all("SELECT * FROM edges"),
    "citations": fetch_all("SELECT * FROM citations"),
    "entity_citations": fetch_all("SELECT * FROM entity_citations"),
    "income_snapshots": fetch_all("SELECT * FROM income_snapshots"),
    "income_items": fetch_all("SELECT * FROM income_items ORDER BY sort_order"),
}

conn.close()

out = PUBLIC_DIR / "data.json"
out.write_text(json.dumps(data, indent=2))
print(f"✓ {out}  ({len(data['nodes'])} nodes, {len(data['edges'])} edges, "
      f"{len(data['citations'])} citations)")

def copy_labels_to_ids(svg_text):
    def replace_path(m):
        element = m.group(0)
        label_match = re.search(r'inkscape:label="([^"]*)"', element)
        if not label_match:
            return element
        label = label_match.group(1)
        if re.search(r'\bid="[^"]*"', element):
            return re.sub(r'\bid="[^"]*"', f'id="{label}"', element)
        return element.replace('<path', f'<path id="{label}"', 1)
    return re.sub(r'<path\b[^/]*/>', replace_path, svg_text, flags=re.DOTALL)

def masks_to_clippaths(svg_text):
    """Rewrite <mask>/mask="..." to <clipPath>/clip-path="...".

    Inkscape saves the no-photo avatar placeholders (a person silhouette clipped
    to a circle) as luminance <mask>s, which WebKit/CoreSVG renders as fully
    transparent — the silhouette disappears. A clipPath clips the same shape and
    renders everywhere. We can't fix this in base.svg because every Inkscape save
    reverts clip→mask and renumbers the mask id, so convert at build time instead.
    This project uses masks only for these circular clips; if a real luminance
    mask is ever needed, this blanket conversion must become selective.
    """
    svg_text = svg_text.replace('<mask', '<clipPath').replace('</mask>', '</clipPath>')
    svg_text = svg_text.replace('maskUnits=', 'clipPathUnits=')
    return re.sub(r'\bmask="url\(#([^)]+)\)"', r'clip-path="url(#\1)"', svg_text)

svg_text = SVG_PATH.read_text()
svg_out = masks_to_clippaths(copy_labels_to_ids(svg_text))
(PUBLIC_DIR / "diagram.svg").write_text(svg_out)
print(f"✓ {PUBLIC_DIR / 'diagram.svg'}")
