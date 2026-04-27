#!/usr/bin/env python3
"""
build.py — Rebuilds trump_crypto.svg from:
  - base.svg        : text-free LucidChart export
  - nodes.csv       : box positions + labels
  - edges.csv       : relationships (edge labels not yet placed on paths)

Usage:
  python build.py
  python build.py --base path/to/base.svg --out path/to/output.svg
"""

import re
import csv
import argparse
from pathlib import Path

# ── CLI ───────────────────────────────────────────────────────────────────────
parser = argparse.ArgumentParser()
parser.add_argument('--base',  default='base.svg',   help='Text-free SVG from LucidChart')
parser.add_argument('--nodes', default='nodes.csv',  help='Node labels CSV')
parser.add_argument('--edges', default='edges.csv',  help='Edges CSV (for future edge labels)')
parser.add_argument('--out',   default='trump_crypto.svg', help='Output SVG path')
parser.add_argument('--pad',   type=int, default=80, help='Canvas padding in px')
args = parser.parse_args()

# ── Load base SVG ─────────────────────────────────────────────────────────────
base_svg = Path(args.base).read_text()

# Extract defs (portrait image patterns)
defs_match = re.search(r'<defs>(.*?)</defs>', base_svg, re.DOTALL)
defs_content = defs_match.group(1) if defs_match else ''

# Extract page group content
page_match = re.search(r'lucid:page-tab-id="0_0">(.*)', base_svg, re.DOTALL)
if not page_match:
    raise ValueError("Could not find LucidChart page group in base SVG")
page = page_match.group(1)

# ── Parse all paths from page ─────────────────────────────────────────────────
paths = re.findall(r'<path[^/]*/>', page)
use_tags = re.findall(r'<use[^>]+>', page)

def parse_rect(d):
    """Parse a rounded-rect path, return (x, y, w, h) or None."""
    m = re.match(r'M([\-\d.]+) ([\-\d.]+)a([\d.]+) [\d.]+ 0 0 1 [\d.]+-[\d.]+h([\-\d.]+)', d)
    if not m:
        return None
    x1, y1, r = float(m.group(1)), float(m.group(2)), float(m.group(3))
    w = abs(float(m.group(4))) + 2 * r
    v_m = re.search(r'(?<![a-zA-Z])v([\-\d.]+)', d)
    h = abs(float(v_m.group(1))) + 2 * r if v_m else 0
    return x1, y1, w, h

arrow_lines    = []
arrow_heads    = []
container_fills   = []
container_strokes = []
portrait_circles  = []
boxes_raw      = []  # (x, y, w, h, fill, stroke, sw)

for p in paths:
    fill   = re.search(r'fill="([^"]*)"',         p)
    fo     = re.search(r'fill-opacity="([^"]*)"', p)
    stroke = re.search(r'stroke="([^"]*)"',       p)
    sw     = re.search(r'stroke-width="([^"]*)"', p)
    d      = re.search(r'd="([^"]*)"',            p)
    f   = fill.group(1)   if fill   else 'none'
    fov = fo.group(1)     if fo     else '1'
    s   = stroke.group(1) if stroke else 'none'
    swv = sw.group(1)     if sw     else '2'
    if not d:
        continue
    dval = d.group(1)

    if fov == '.05':
        container_fills.append(dval)
    elif f.startswith('url('):
        portrait_circles.append((dval, f))
    elif f == 'none' and s == '#000':
        container_strokes.append(dval)
    elif f == 'none' and s in ('#3a414a', '#979ea8'):
        arrow_lines.append((dval, s, swv))
    elif f in ('#3a414a', '#979ea8') and s == 'none':
        arrow_heads.append((dval, f))
    elif f in ('#3a414a', '#ced4db') and s == f:
        arrow_heads.append((dval, f))
    elif f == '#979ea8' and s == '#979ea8':
        arrow_lines.append((dval, f, swv))
    elif (not f.startswith('url(') and f not in ('none', '', '#ced4db')
          and s not in ('none', '') and f not in ('#3a414a', '#979ea8') and '#' in f):
        rect = parse_rect(dval)
        if rect and rect[2] > 40:
            boxes_raw.append((*rect, f, s, swv))

# ── Compute viewport ──────────────────────────────────────────────────────────
PAD = args.pad
if not boxes_raw:
    raise ValueError("No boxes found in base SVG")

all_x = [b[0] for b in boxes_raw] + [b[0] + b[2] for b in boxes_raw]
all_y = [b[1] for b in boxes_raw] + [b[1] + b[3] for b in boxes_raw]
min_x, max_x = min(all_x), max(all_x)
min_y, max_y = min(all_y), max(all_y)
OX = -min_x + PAD
OY = -min_y + PAD
W  = int(max_x - min_x + 2 * PAD)
H  = int(max_y - min_y + 2 * PAD)

# ── Load nodes.csv ────────────────────────────────────────────────────────────
nodes_by_box = {}  # box_index → row
with open(args.nodes, newline='') as f:
    for row in csv.DictReader(f):
        idx = int(row['box_index'])
        nodes_by_box[idx] = row

# ── Helpers ───────────────────────────────────────────────────────────────────
def xml_escape(s):
    return (s.replace('&', '&amp;')
             .replace('<', '&lt;')
             .replace('>', '&gt;')
             .replace('"', '&quot;'))

def text_elements(label, bx, by, bw, bh):
    """Return SVG <text> lines for a label centred in a box."""
    lines = [l for l in label.split('\n') if l.strip()]
    if not lines:
        return []
    cx = bx + bw / 2
    max_chars = max(len(l) for l in lines)
    if max_chars > 28 or len(lines) > 3:
        fs, lh, cls = 10, 14, 'node-label-sm'
    elif max_chars > 20:
        fs, lh, cls = 11, 15, 'node-label-sm'
    else:
        fs, lh, cls = 13, 17, 'node-label'
    total_h = len(lines) * lh
    start_y = by + bh / 2 - total_h / 2 + lh * 0.75
    out = []
    for j, line in enumerate(lines):
        ly = start_y + j * lh
        out.append(f'    <text x="{cx:.2f}" y="{ly:.2f}" '
                   f'class="{cls}" font-size="{fs}">'
                   f'{xml_escape(line)}</text>')
    return out

# ── Assemble SVG ──────────────────────────────────────────────────────────────
parts = []
parts.append(f'<svg xmlns="http://www.w3.org/2000/svg" '
             f'xmlns:xlink="http://www.w3.org/1999/xlink" '
             f'width="{W}" height="{H}" viewBox="0 0 {W} {H}" '
             f'role="img" aria-labelledby="diagram-title diagram-desc">')
parts.append('<title id="diagram-title">Trump family crypto projects</title>')
parts.append('<desc id="diagram-desc">Network diagram showing ownership, financial, and '
             'operational relationships between Trump family members and their cryptocurrency '
             'and financial projects. Diagram by Molly White, CitationNeeded.news, '
             'last updated September 24, 2025.</desc>')
parts.append(f'<defs>{defs_content}</defs>')
parts.append('<style>')
parts.append('  text { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif; }')
parts.append('  .node-label    { font-size: 13px; fill: #1a1a1a; text-anchor: middle; }')
parts.append('  .node-label-sm { font-size: 11px; fill: #1a1a1a; text-anchor: middle; }')
parts.append('</style>')

# Single transform group — all original path coordinates are preserved exactly
parts.append(f'<g transform="translate({OX:.4f},{OY:.4f})">')

for d in container_fills:
    parts.append(f'  <path d="{d}" fill="rgba(0,0,0,0.03)" />')

for d in container_strokes:
    parts.append(f'  <path d="{d}" fill="none" stroke="#999" '
                 f'stroke-width="1.5" stroke-dasharray="6,3" />')

for d, col, swv in arrow_lines:
    parts.append(f'  <path d="{d}" fill="none" stroke="{col}" stroke-width="{swv}" />')

for d, col in arrow_heads:
    parts.append(f'  <path d="{d}" fill="{col}" />')

for d, f in portrait_circles:
    parts.append(f'  <path d="{d}" fill="{f}" />')

for u in use_tags:
    parts.append(f'  {u}')

for i, (bx, by, bw, bh, bfill, bstroke, bsw) in enumerate(boxes_raw):
    node = nodes_by_box.get(i, {})
    label = node.get('label', '')
    aria  = xml_escape(label.replace('\n', ' '))
    parts.append(f'  <g role="img" aria-label="{aria}">')
    parts.append(f'    <rect x="{bx:.2f}" y="{by:.2f}" width="{bw:.2f}" height="{bh:.2f}" '
                 f'rx="6" fill="{bfill}" stroke="{bstroke}" stroke-width="{bsw}" />')
    parts.extend(text_elements(label, bx, by, bw, bh))
    parts.append('  </g>')

parts.append('</g>')
parts.append('</svg>')

# ── Write output ──────────────────────────────────────────────────────────────
output = '\n'.join(parts)
Path(args.out).write_text(output)
print(f"✓ Written {args.out}  ({len(output):,} bytes,  {W}×{H}px)")
print(f"  {len(boxes_raw)} boxes  |  {len(arrow_lines)} arrows  |  {len(arrow_heads)} arrowheads")
