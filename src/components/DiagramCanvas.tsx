import { memo, useEffect, useMemo, useRef } from "preact/compat";
import svgPanZoom from "svg-pan-zoom";
import type { EdgeCategory } from "../edgeCategories";
import { inlineMarkdownToRuns, markdownToPlainText, type MarkdownRun } from "../markdown";
import { NODE_TYPES } from "../nodeTypes";
import type { IncomeBadge, IncomeTarget } from "../income";
import type { EdgeLabel, LabelNode, PortraitNode } from "../types";

const SVG_NS = "http://www.w3.org/2000/svg";

const FONT_SIZE_PORTRAIT = 12;
const FONT_SIZE_GROUP = 16;
const FONT_SIZE_ENTITY = 20;

// Sum every translate() from the element up through its ancestors, stopping at
// the <svg> root. getBBox() reports coordinates in the element's local space, so
// a node whose offset lives on a wrapping <g transform> (e.g. an Inkscape
// copy/paste) needs the ancestor translates added back to land in root coords.
function getElementTranslate(el: Element): [number, number] {
  let tx = 0;
  let ty = 0;
  for (
    let cur: Element | null = el;
    cur && cur.nodeName !== "svg";
    cur = cur.parentElement
  ) {
    const t = cur.getAttribute("transform");
    if (!t) continue;
    const m = t.match(/translate\s*\(\s*([-\d.]+)[,\s]+([-\d.]+)\s*\)/);
    if (m) {
      tx += parseFloat(m[1]);
      ty += parseFloat(m[2]);
    }
  }
  return [tx, ty];
}

// A "word" is a run of non-space text that may span style boundaries (e.g.
// "**foo**bar"). length is the visible character count, used for wrapping.
interface StyledWord {
  runs: MarkdownRun[];
  length: number;
}

function runsToWords(runs: MarkdownRun[]): StyledWord[] {
  const words: StyledWord[] = [];
  let cur: MarkdownRun[] = [];
  let len = 0;
  const flush = () => {
    if (cur.length) words.push({ runs: cur, length: len });
    cur = [];
    len = 0;
  };
  for (const run of runs) {
    for (const part of run.text.split(/(\s+)/)) {
      if (part === "") continue;
      if (/^\s+$/.test(part)) flush();
      else {
        cur.push({ text: part, bold: run.bold, italic: run.italic });
        len += part.length;
      }
    }
  }
  flush();
  return words;
}

// Split runs into lines at explicit newlines in the label text.
function splitRunsOnNewlines(runs: MarkdownRun[]): MarkdownRun[][] {
  const lines: MarkdownRun[][] = [[]];
  for (const run of runs) {
    run.text.split("\n").forEach((part, i) => {
      if (i > 0) lines.push([]);
      if (part) lines[lines.length - 1].push({ ...run, text: part });
    });
  }
  return lines;
}

function wrapWords(words: StyledWord[], maxChars: number): StyledWord[][] {
  const lines: StyledWord[][] = [];
  let line: StyledWord[] = [];
  let len = 0;
  for (const w of words) {
    if (line.length && len + 1 + w.length > maxChars) {
      lines.push(line);
      line = [];
      len = 0;
    }
    if (line.length) len += 1; // joining space
    line.push(w);
    len += w.length;
  }
  if (line.length) lines.push(line);
  return lines;
}

function styledTspan(run: MarkdownRun, text: string): SVGTSpanElement {
  const ts = document.createElementNS(SVG_NS, "tspan") as SVGTSpanElement;
  if (run.bold) ts.setAttribute("font-weight", "bold");
  if (run.italic) ts.setAttribute("font-style", "italic");
  ts.textContent = text;
  return ts;
}

// Render a sequence of runs inline into `parent`, preserving their spacing.
function appendRuns(parent: SVGTextElement | SVGTSpanElement, runs: MarkdownRun[]) {
  if (runs.length === 1 && !runs[0].bold && !runs[0].italic) {
    parent.textContent = runs[0].text;
    return;
  }
  for (const run of runs) parent.appendChild(styledTspan(run, run.text));
}

// Render one wrapped line (list of words) into `parent`, spacing the words.
function appendWords(parent: SVGTextElement | SVGTSpanElement, words: StyledWord[]) {
  words.forEach((word, wi) => {
    word.runs.forEach((run, ri) => {
      const prefix = wi > 0 && ri === 0 ? " " : "";
      parent.appendChild(styledTspan(run, prefix + run.text));
    });
  });
}

function injectSvgLabels(svgEl: SVGSVGElement, nodes: LabelNode[]) {
  const g = document.createElementNS(SVG_NS, "g");
  g.setAttribute("id", "label-layer");

  for (const node of nodes) {
    const pathEl = svgEl.querySelector(`[id="${CSS.escape(node.id)}"]`) as SVGGraphicsElement | null;
    if (!pathEl) continue;

    const bbox = pathEl.getBBox();
    const [tx, ty] = getElementTranslate(pathEl);
    const rx = bbox.x + tx;
    const ry = bbox.y + ty;
    const rw = bbox.width;
    const rh = bbox.height;
    // Manual label overrides (SVG coords); fall back to bbox-derived positions.
    const manualX = node.label_x;
    const manualY = node.label_y;
    const cx = manualX ?? rx + rw / 2;

    const text = document.createElementNS(SVG_NS, "text") as SVGTextElement;
    text.setAttribute("class", `node-label label-${node.type}`);
    text.setAttribute("data-label-for", node.id);
    text.setAttribute("text-anchor", "middle");
    text.setAttribute("font-family", "'Libre Franklin', system-ui, 'Segoe UI', Roboto, sans-serif");
    text.setAttribute("font-weight", "500");
    text.setAttribute("fill", "#1a1a1a");
    text.setAttribute("pointer-events", "none");

    if (node.type === "unknown") continue;

    // An agency's name is baked into its logo art, so we don't draw a text label.
    // Expose the name to assistive tech via a <title> on the node element (SVG's
    // accessible-name mechanism) instead of rendering it visibly.
    if (node.type === "agency") {
      if (!pathEl.querySelector(":scope > title")) {
        const title = document.createElementNS(SVG_NS, "title");
        title.textContent = markdownToPlainText(node.label);
        pathEl.insertBefore(title, pathEl.firstChild);
      }
      continue;
    }

    const labelStyle = NODE_TYPES[node.type]?.labelStyle;
    const runs = inlineMarkdownToRuns(node.label);

    if (labelStyle === "person") {
      // Sits above the portrait; explicit newlines stack extra lines upward so the
      // last line keeps the single-line baseline.
      const lines = splitRunsOnNewlines(runs);
      const lineHeight = FONT_SIZE_PORTRAIT * 1.2;
      const baseY = manualY ?? ry - FONT_SIZE_PORTRAIT * 0.25;
      text.setAttribute("font-size", String(FONT_SIZE_PORTRAIT));
      text.setAttribute("x", String(cx));
      text.setAttribute("y", String(baseY - (lines.length - 1) * lineHeight));
      if (lines.length === 1) {
        appendRuns(text, lines[0]);
      } else {
        lines.forEach((line, i) => {
          const ts = document.createElementNS(SVG_NS, "tspan") as SVGTSpanElement;
          ts.setAttribute("x", String(cx));
          ts.setAttribute("dy", i === 0 ? "0" : String(lineHeight));
          appendRuns(ts, line);
          text.appendChild(ts);
        });
      }
    } else if (labelStyle === "group") {
      text.setAttribute("font-size", String(FONT_SIZE_GROUP));
      text.setAttribute("font-weight", "bold");
      text.setAttribute("x", String(cx));
      text.setAttribute("y", String(manualY ?? ry + rh * 0.03 + FONT_SIZE_GROUP));
      appendRuns(text, runs);
    } else {
      // business / intermediary: centered, multi-line if needed
      const lineHeight = FONT_SIZE_ENTITY * 1.3;
      const maxChars = Math.max(8, Math.floor(rw / (FONT_SIZE_ENTITY * 0.55)));
      const lines = wrapWords(runsToWords(runs), maxChars);
      const totalTextH = (lines.length - 1) * lineHeight;

      text.setAttribute("font-size", String(FONT_SIZE_ENTITY));
      text.setAttribute("dominant-baseline", "middle");
      text.setAttribute("x", String(cx));
      text.setAttribute("y", String(manualY ?? ry + rh / 2 - totalTextH / 2));

      if (lines.length === 1) {
        appendWords(text, lines[0]);
      } else {
        lines.forEach((line, i) => {
          const ts = document.createElementNS(SVG_NS, "tspan") as SVGTSpanElement;
          ts.setAttribute("x", String(cx));
          ts.setAttribute("dy", i === 0 ? "0" : String(lineHeight));
          appendWords(ts, line);
          text.appendChild(ts);
        });
      }
    }

    g.appendChild(text);
  }

  svgEl.appendChild(g);
}

// One-shot framing used by the OG-image page: fit the pan/zoom view to the union
// bounding box of the given node ids, offset from center by a fraction of the
// viewport (so the featured cluster sits to the right of the overlay card). Static
// — no interaction happens afterward, so we don't sync svg-pan-zoom's own state
// beyond its public zoom()/pan() calls.
function fitViewToNodes(
  pz: ReturnType<typeof svgPanZoom>,
  svgEl: SVGSVGElement,
  view: { nodeIds: string[]; padding?: number; offsetXFrac?: number; offsetYFrac?: number },
) {
  const { nodeIds, padding = 1.4, offsetXFrac = 0, offsetYFrac = 0 } = view;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let found = false;
  for (const id of nodeIds) {
    const el = svgEl.querySelector(`[id="${CSS.escape(id)}"]`) as SVGGraphicsElement | null;
    if (!el) continue;
    const bb = el.getBBox();
    const [tx, ty] = getElementTranslate(el);
    minX = Math.min(minX, bb.x + tx);
    minY = Math.min(minY, bb.y + ty);
    maxX = Math.max(maxX, bb.x + bb.width + tx);
    maxY = Math.max(maxY, bb.y + bb.height + ty);
    found = true;
  }
  if (!found) return;
  const w = maxX - minX;
  const h = maxY - minY;
  const cx = minX + w / 2;
  const cy = minY + h / 2;
  const sizes = pz.getSizes();
  const vw = sizes.width;
  const vh = sizes.height;
  const baseZoom = sizes.realZoom / pz.getZoom();
  pz.zoom(Math.min(vw / (w * padding), vh / (h * padding)) / baseZoom);
  const rz = pz.getSizes().realZoom;
  pz.pan({ x: vw * (0.5 + offsetXFrac) - cx * rz, y: vh * (0.5 + offsetYFrac) - cy * rz });
}

const EDGE_COLOR_DIM = "#777";
const EDGE_COLOR_LIT = "#000";
const EDGE_OPACITY_OFF = 0.15;

// svg-pan-zoom's built-in touch support only does single-finger pan and double-tap —
// it has no pinch. This customEventsHandler replaces the library's touch listeners
// (via haltEventListeners) with our own single-finger pan + two-finger pinch-zoom,
// working in the SVG's user space like the library's own wheel/drag handlers do.
function touchGestures(afterUpdate: () => void) {
  let instance: ReturnType<typeof svgPanZoom> | null = null;
  let svg: SVGSVGElement | null = null;

  // A touch point in SVG user coordinates (client px → svg space; the root svg's
  // screen CTM is constant under pan/zoom, so this stays consistent across a gesture).
  const toSvg = (clientX: number, clientY: number) => {
    const p = svg!.createSVGPoint();
    p.x = clientX;
    p.y = clientY;
    return p.matrixTransform(svg!.getScreenCTM()!.inverse());
  };
  const dist = (a: Touch, b: Touch) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);

  let lastPan: { x: number; y: number } | null = null; // single-finger pan, svg coords
  let lastDist = 0; // pinch: last finger distance (client px)
  let lastMid: { x: number; y: number } | null = null; // pinch midpoint, client px

  const onStart = (e: TouchEvent) => {
    if (e.touches.length === 1) {
      const s = toSvg(e.touches[0].clientX, e.touches[0].clientY);
      lastPan = { x: s.x, y: s.y };
      lastDist = 0;
      lastMid = null;
    } else if (e.touches.length === 2) {
      lastPan = null;
      lastDist = dist(e.touches[0], e.touches[1]);
      lastMid = {
        x: (e.touches[0].clientX + e.touches[1].clientX) / 2,
        y: (e.touches[0].clientY + e.touches[1].clientY) / 2,
      };
    }
  };

  const onMove = (e: TouchEvent) => {
    if (!instance) return;
    if (e.touches.length === 1 && lastPan) {
      e.preventDefault();
      const s = toSvg(e.touches[0].clientX, e.touches[0].clientY);
      instance.panBy({ x: s.x - lastPan.x, y: s.y - lastPan.y });
      lastPan = { x: s.x, y: s.y };
      afterUpdate();
    } else if (e.touches.length === 2 && lastDist && lastMid) {
      e.preventDefault();
      const d = dist(e.touches[0], e.touches[1]);
      const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
      const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
      // Zoom about the fingers' midpoint, then pan so the map tracks the midpoint drift.
      instance.zoomAtPointBy(d / lastDist, toSvg(midX, midY));
      const before = toSvg(lastMid.x, lastMid.y);
      const after = toSvg(midX, midY);
      instance.panBy({ x: after.x - before.x, y: after.y - before.y });
      lastDist = d;
      lastMid = { x: midX, y: midY };
      afterUpdate();
    }
  };

  const onEnd = (e: TouchEvent) => {
    // Re-seat whichever gesture continues with the remaining fingers.
    if (e.touches.length === 1) {
      const s = toSvg(e.touches[0].clientX, e.touches[0].clientY);
      lastPan = { x: s.x, y: s.y };
      lastDist = 0;
      lastMid = null;
    } else if (e.touches.length === 0) {
      lastPan = null;
      lastDist = 0;
      lastMid = null;
    }
  };

  return {
    haltEventListeners: ["touchstart", "touchend", "touchmove", "touchleave", "touchcancel"],
    init(options: { svgElement: SVGSVGElement; instance: ReturnType<typeof svgPanZoom> }) {
      instance = options.instance;
      svg = options.svgElement;
      svg.addEventListener("touchstart", onStart, { passive: false });
      svg.addEventListener("touchmove", onMove, { passive: false });
      svg.addEventListener("touchend", onEnd);
      svg.addEventListener("touchcancel", onEnd);
    },
    destroy() {
      svg?.removeEventListener("touchstart", onStart);
      svg?.removeEventListener("touchmove", onMove);
      svg?.removeEventListener("touchend", onEnd);
      svg?.removeEventListener("touchcancel", onEnd);
    },
  };
}

type EdgeElMap = Map<string, { path: SVGPathElement; text: SVGTextElement | null }>;

function wrapLabel(text: string, maxChars = 14): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += " " + word;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function injectEdgeLabels(svgEl: SVGSVGElement, edges: EdgeLabel[], elMap: EdgeElMap) {
  elMap.clear();
  const g = document.createElementNS(SVG_NS, "g");
  g.setAttribute("id", "edge-label-layer");

  for (const edge of edges) {
    const pathEl = svgEl.querySelector(`[id="${CSS.escape(edge.id)}"]`) as SVGPathElement | null;
    if (!pathEl) continue;

    pathEl.style.stroke = EDGE_COLOR_DIM;
    pathEl.style.cursor = "pointer";

    let textEl: SVGTextElement | null = null;

    if (edge.label) {
      let x: number, y: number;
      if (edge.label_x !== null && edge.label_y !== null) {
        x = edge.label_x;
        y = edge.label_y;
      } else {
        const mid = pathEl.getPointAtLength(pathEl.getTotalLength() / 2);
        const [tx, ty] = getElementTranslate(pathEl);
        x = mid.x + tx;
        y = mid.y + ty;
      }

      textEl = document.createElementNS(SVG_NS, "text") as SVGTextElement;
      textEl.setAttribute("class", "edge-label");
      textEl.setAttribute("x", String(x));
      textEl.setAttribute("y", String(y));
      textEl.setAttribute("text-anchor", "middle");
      textEl.setAttribute("font-family", "'Libre Franklin', system-ui, 'Segoe UI', Roboto, sans-serif");
      textEl.setAttribute("font-size", "14");
      textEl.setAttribute("font-weight", "500");
      textEl.setAttribute("fill", EDGE_COLOR_DIM);
      textEl.setAttribute("stroke", "#f5f5f4");
      textEl.setAttribute("stroke-width", "5");
      textEl.setAttribute("stroke-linejoin", "round");
      textEl.setAttribute("paint-order", "stroke");
      // Clickable to highlight the edge it labels (label may be shared via label_via).
      textEl.setAttribute("data-edge-for", edge.label_via ?? edge.id);
      textEl.style.cursor = "pointer";
      const lines = wrapLabel(edge.label);
      const lineHeight = 16;
      const startY = y - ((lines.length - 1) * lineHeight) / 2;
      for (const [i, line] of lines.entries()) {
        const tspan = document.createElementNS(SVG_NS, "tspan");
        tspan.setAttribute("x", String(x));
        tspan.setAttribute("y", String(startY + i * lineHeight));
        tspan.setAttribute("dominant-baseline", "middle");
        tspan.textContent = line;
        textEl.appendChild(tspan);
      }
      g.appendChild(textEl);
    }

    elMap.set(edge.id, { path: pathEl, text: textEl });
  }

  svgEl.appendChild(g);
}

type IncomeBadgeElMap = Map<string, SVGGElement>;

function incomeBadgeKey(target: IncomeBadge["target"]): string {
  return `${target.type}:${target.id}`;
}

// The point a badge hangs from: the bottom-center of a node's bounding box, or the
// midpoint of an edge's path — using the same bbox / getPointAtLength + translate
// math the label layers already use.
function badgeAnchor(svgEl: SVGSVGElement, target: IncomeBadge["target"]): { cx: number; anchorY: number } | null {
  const el = svgEl.querySelector(`[id="${CSS.escape(target.id)}"]`) as SVGGraphicsElement | null;
  if (!el) return null;
  const [tx, ty] = getElementTranslate(el);
  if (target.type === "edge") {
    const path = el as SVGPathElement;
    if (typeof path.getTotalLength !== "function") return null;
    const mid = path.getPointAtLength(path.getTotalLength() / 2);
    return { cx: mid.x + tx, anchorY: mid.y + ty };
  }
  const bbox = el.getBBox();
  return { cx: bbox.x + tx + bbox.width / 2, anchorY: bbox.y + ty + bbox.height };
}

// Build the charcoal income badges. Deliberately off-palette: never an ownership /
// asset / license color, so a point-in-time disclosure figure can't be misread as
// structure. Each badge hangs from its target (a node or an edge), positioned from
// `srcSvg`'s geometry but appended to `dest` — a separate overlay <svg> stacked
// above the portrait layer, so badges are never occluded by portraits. Returns the
// layer group (starts hidden until +Income is on).
function injectIncomeBadges(
  srcSvg: SVGSVGElement,
  dest: SVGSVGElement,
  badges: IncomeBadge[],
  badgeEls: IncomeBadgeElMap,
): SVGGElement {
  badgeEls.clear();
  const g = document.createElementNS(SVG_NS, "g") as SVGGElement;
  g.setAttribute("id", "income-layer");
  g.setAttribute("pointer-events", "none");
  g.style.opacity = "0";

  // Rects are sized in a second pass: the text must be in the DOM before its
  // rendered width can be measured, so we collect each badge's pieces here and
  // fit the rect to the wider of the two lines once `g` is attached.
  const pending: {
    group: SVGGElement;
    rect: SVGRectElement;
    text: SVGTextElement;
    sub: SVGTextElement | null;
    cx: number;
    anchorY: number;
    y: number;
    height: number;
    padX: number;
    minWidth: number;
    left: number;
    right: number;
    top: number;
  }[] = [];

  for (const badge of badges) {
    const anchor = badgeAnchor(srcSvg, badge.target);
    if (!anchor) continue;
    const { cx, anchorY: bottom } = anchor;

    const fontSize = badge.kind === "total" ? 22 : 20;
    const suffixSize = fontSize * 0.5;
    const subSize = fontSize * 0.62;
    const padX = 12;
    const padY = 7;
    // A second line (badgeLabel) adds the sub-line plus a small inter-line gap.
    const lineGap = 4;
    const subBand = badge.badgeLabel ? subSize + lineGap : 0;
    const height = fontSize + padY * 2 + subBand;
    const y = bottom + 12;

    const group = document.createElementNS(SVG_NS, "g") as SVGGElement;
    group.setAttribute("class", `income-badge income-badge-${badge.kind} income-badge-on-${badge.target.type}`);
    group.setAttribute("data-income-for", incomeBadgeKey(badge.target));

    // Callout notch pointing up at the node.
    const notch = document.createElementNS(SVG_NS, "rect");
    notch.setAttribute("class", "income-badge-rect");
    notch.setAttribute("x", String(cx - 5));
    notch.setAttribute("y", String(y - 3));
    notch.setAttribute("width", "10");
    notch.setAttribute("height", "10");
    notch.setAttribute("transform", `rotate(45 ${cx} ${y + 2})`);

    const rect = document.createElementNS(SVG_NS, "rect");
    rect.setAttribute("class", "income-badge-rect");
    rect.setAttribute("y", String(y));
    rect.setAttribute("height", String(height));
    rect.setAttribute("rx", "7");

    const text = document.createElementNS(SVG_NS, "text") as SVGTextElement;
    text.setAttribute("class", "income-badge-text");
    text.setAttribute("x", String(cx));
    // Center the amount in the band above the (optional) second line.
    text.setAttribute("y", String(y + (height - subBand) / 2));
    text.setAttribute("text-anchor", "middle");
    text.setAttribute("dominant-baseline", "central");
    text.setAttribute("font-size", String(fontSize));

    const amt = document.createElementNS(SVG_NS, "tspan");
    amt.textContent = badge.label;
    text.appendChild(amt);
    if (badge.suffix) {
      const suf = document.createElementNS(SVG_NS, "tspan");
      suf.setAttribute("class", "income-badge-suffix");
      suf.setAttribute("dx", "5");
      suf.setAttribute("font-size", String(suffixSize));
      suf.textContent = badge.suffix;
      text.appendChild(suf);
    }

    group.appendChild(notch);
    group.appendChild(rect);
    group.appendChild(text);

    let sub: SVGTextElement | null = null;
    if (badge.badgeLabel) {
      sub = document.createElementNS(SVG_NS, "text") as SVGTextElement;
      sub.setAttribute("class", "income-badge-sub");
      sub.setAttribute("x", String(cx));
      sub.setAttribute("y", String(y + padY + fontSize + lineGap + subSize / 2));
      sub.setAttribute("text-anchor", "middle");
      sub.setAttribute("dominant-baseline", "central");
      sub.setAttribute("font-size", String(subSize));
      sub.textContent = badge.badgeLabel;
      group.appendChild(sub);
    }
    g.appendChild(group);
    badgeEls.set(incomeBadgeKey(badge.target), group);
    pending.push({
      group, rect, text, sub, cx, anchorY: bottom, y, height, padX,
      minWidth: badge.kind === "total" ? 92 : 60,
      left: 0, right: 0, top: y,
    });
  }

  dest.appendChild(g);

  // Second pass — now the text is in the DOM, size each rect to the wider of its
  // two lines with equal side padding, so the padding reads the same on every badge.
  for (const p of pending) {
    const amtW = p.text.getComputedTextLength();
    const subW = p.sub ? p.sub.getComputedTextLength() : 0;
    const width = Math.max(p.minWidth, Math.max(amtW, subW) + p.padX * 2);
    p.left = p.cx - width / 2;
    p.right = p.cx + width / 2;
    p.rect.setAttribute("x", String(p.left));
    p.rect.setAttribute("width", String(width));
  }

  // Third pass — resolve overlaps. Badges hang at fixed anchor points, so two
  // near targets can collide. Place them top-down and push any that overlaps an
  // already-placed badge below it, then drop a thin stem from the anchor to the
  // shifted badge so it still reads as belonging to its target.
  const GAP = 6;
  const HMARGIN = 4;
  const placed: { left: number; right: number; top: number; bottom: number }[] = [];
  for (const p of [...pending].sort((a, b) => a.y - b.y || a.left - b.left)) {
    let top = p.y;
    for (let guard = 0; guard < pending.length; guard++) {
      let bumped = false;
      for (const q of placed) {
        const hOverlap = p.left < q.right + HMARGIN && p.right > q.left - HMARGIN;
        const vOverlap = top < q.bottom + GAP && top + p.height > q.top;
        if (hOverlap && vOverlap) {
          top = q.bottom + GAP;
          bumped = true;
        }
      }
      if (!bumped) break;
    }
    p.top = top;
    placed.push({ left: p.left, right: p.right, top, bottom: top + p.height });
  }

  for (const p of pending) {
    const dy = p.top - p.y;
    if (dy < 0.5) continue;
    p.group.setAttribute("transform", `translate(0 ${dy})`);
    // Stem from the anchor down to the shifted badge's top. Drawn behind every
    // badge (prepended) so it's occluded where it passes under other badges.
    const stem = document.createElementNS(SVG_NS, "rect");
    stem.setAttribute("class", "income-badge-rect income-badge-stem");
    stem.setAttribute("x", String(p.cx - 1.5));
    stem.setAttribute("y", String(p.anchorY));
    stem.setAttribute("width", "3");
    stem.setAttribute("height", String(p.top - p.anchorY));
    g.insertBefore(stem, g.firstChild);
  }

  return g;
}

interface Props {
  svgContent: string;
  selectedNodeId: string | null;
  searchMatches: string[];
  portraitNodes: PortraitNode[];
  labelNodes: LabelNode[];
  edgeLabels: EdgeLabel[];
  enabledCategories: Set<EdgeCategory>;
  nodeIds: Set<string>;
  incomeBadges: IncomeBadge[];
  incomeOn: boolean;
  spotlightTarget: IncomeTarget | null;
  onNodeClick: (id: string | null) => void;
  onRegisterPanTo: (fn: (id: string) => void) => void;
  // One-shot framing for the OG-image page; omit for the normal fit-and-center view.
  initialView?: { nodeIds: string[]; padding?: number; offsetXFrac?: number; offsetYFrac?: number };
}

export const DiagramCanvas = memo(function DiagramCanvas({
  svgContent,
  selectedNodeId,
  searchMatches,
  portraitNodes,
  labelNodes,
  edgeLabels,
  enabledCategories,
  nodeIds,
  incomeBadges,
  incomeOn,
  spotlightTarget,
  onNodeClick,
  onRegisterPanTo,
  initialView,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const portraitLayerRef = useRef<HTMLDivElement>(null);
  const panZoomRef = useRef<ReturnType<typeof svgPanZoom> | null>(null);
  const portraitDivs = useRef<Map<string, HTMLDivElement>>(new Map());
  const edgeEls = useRef<EdgeElMap>(new Map());
  const incomeLayerRef = useRef<SVGGElement | null>(null);
  const incomeBadgeEls = useRef<IncomeBadgeElMap>(new Map());
  // The income badges live in a separate overlay <svg> stacked above the portrait
  // layer (so portraits never occlude them); its badge group is transform-synced to
  // the main pan/zoom viewport each frame so they still track and scale with the map.
  const incomeOverlayRef = useRef<SVGSVGElement>(null);
  const mainViewportRef = useRef<SVGGraphicsElement | null>(null);
  // Read current income badges inside the [svgContent] effect without making it a
  // dep (which would tear down and re-init pan-zoom). Data loads once with the SVG.
  const incomeBadgesRef = useRef<IncomeBadge[]>(incomeBadges);
  incomeBadgesRef.current = incomeBadges;

  // Clicking an arrow or its label opens the panel for its shared-label group's
  // common node: the single source of a fan-out (one source → many targets), the
  // single target of a fan-in (many sources → one target), else the edge's source.
  const edgePanelNode = useMemo(() => {
    const ids = new Set(edgeLabels.map((e) => e.id));
    const rootOf = (e: EdgeLabel) => (e.label_via && ids.has(e.label_via) ? e.label_via : e.id);

    const groups = new Map<string, EdgeLabel[]>();
    for (const e of edgeLabels) {
      const key = rootOf(e);
      const members = groups.get(key);
      if (members) members.push(e);
      else groups.set(key, [e]);
    }

    const result = new Map<string, string>();
    for (const members of groups.values()) {
      const sources = new Set(members.map((m) => m.source));
      const targets = new Set(members.map((m) => m.target));
      const node = sources.size === 1 ? members[0].source : targets.size === 1 ? members[0].target : members[0].source;
      for (const m of members) result.set(m.id, node);
    }
    return result;
  }, [edgeLabels]);

  // ── Update portrait overlay positions ──────────────────────────────────────
  const updatePortraits = () => {
    const container = containerRef.current;
    if (!container) return;
    const containerRect = container.getBoundingClientRect();

    for (const [nodeId, div] of portraitDivs.current) {
      const svgEl = container.querySelector(`[id="${CSS.escape(nodeId)}"]`);
      if (!svgEl) continue;
      const r = svgEl.getBoundingClientRect();
      div.style.left = `${r.left - containerRect.left}px`;
      div.style.top = `${r.top - containerRect.top}px`;
      div.style.width = `${r.width}px`;
      div.style.height = `${r.height}px`;
    }

    // Keep the income overlay locked to the main viewport: map main content coords
    // → overlay coords via screen space (content→screen ∘ screen→overlay). Badges
    // are authored in content coords, so this makes them pan/zoom with the map.
    const vp = mainViewportRef.current;
    const overlay = incomeOverlayRef.current;
    const group = incomeLayerRef.current;
    if (vp && overlay && group) {
      const m = vp.getScreenCTM();
      const o = overlay.getScreenCTM();
      if (m && o) {
        const t = o.inverse().multiply(m);
        group.setAttribute("transform", `matrix(${t.a},${t.b},${t.c},${t.d},${t.e},${t.f})`);
      }
    }
  };

  // ── Inject SVG + labels + init pan-zoom ────────────────────────────────────
  useEffect(() => {
    const container = containerRef.current;
    if (!svgContent || !container) return;

    container.innerHTML = svgContent;
    const svgEl = container.querySelector("svg");
    if (!svgEl) return;

    svgEl.removeAttribute("width");
    svgEl.removeAttribute("height");

    // Labels go in before svgPanZoom so they're included in its viewport wrapper
    injectSvgLabels(svgEl as SVGSVGElement, labelNodes);
    injectEdgeLabels(svgEl as SVGSVGElement, edgeLabels, edgeEls.current);

    panZoomRef.current?.destroy();
    panZoomRef.current = svgPanZoom(svgEl, {
      zoomEnabled: true,
      controlIconsEnabled: false,
      fit: true,
      center: true,
      minZoom: 0.08,
      maxZoom: 12,
      zoomScaleSensitivity: 0.3,
      onUpdatedCTM: updatePortraits,
      customEventsHandler: touchGestures(updatePortraits),
    });

    // svgPanZoom wraps the SVG's children in a `.svg-pan-zoom_viewport` group whose
    // transform carries the pan/zoom. Income badges live in a separate overlay <svg>
    // (above portraits) and are synced to that viewport in updatePortraits. Injecting
    // after init lets badgeAnchor read the geometry it needs from the main SVG.
    mainViewportRef.current = svgEl.querySelector(".svg-pan-zoom_viewport") as SVGGraphicsElement | null;
    incomeLayerRef.current?.remove();
    if (incomeOverlayRef.current) {
      incomeLayerRef.current = injectIncomeBadges(
        svgEl as SVGSVGElement,
        incomeOverlayRef.current,
        incomeBadgesRef.current,
        incomeBadgeEls.current,
      );
    }

    if (initialView) fitViewToNodes(panZoomRef.current, svgEl as SVGSVGElement, initialView);

    onRegisterPanTo((id: string) => {
      const el = container.querySelector(`[id="${CSS.escape(id)}"]`) as SVGGraphicsElement | null;
      if (!el || !panZoomRef.current) return;
      const bbox = el.getBBox();
      // getBBox is in the element's local space, before its own translate; add the
      // accumulated translate to get the center in the pan/zoom viewport's space
      // (same correction fitViewToNodes makes), or panning lands at the wrong spot.
      const [tx, ty] = getElementTranslate(el);
      const cx = bbox.x + tx + bbox.width / 2;
      const cy = bbox.y + ty + bbox.height / 2;
      const sizes = panZoomRef.current.getSizes();
      const { width: vw, height: vh } = sizes;

      // `vw / (bbox.width * 3)` is a *realZoom* (screen px per SVG unit), but .zoom()
      // takes a zoom *level*, where realZoom = level × base. `base` is the fit-to-
      // viewport scale, tiny on small screens — so convert before zooming, otherwise
      // the map zooms way out on mobile.
      const base = sizes.realZoom / panZoomRef.current.getZoom();
      const targetRealZoom = Math.min(2, Math.max(0.5, Math.min(vw / (bbox.width * 3), vh / (bbox.height * 3))));
      panZoomRef.current.zoom(targetRealZoom / base);
      const newRealZoom = panZoomRef.current.getSizes().realZoom;
      // Center the node in the map area the detail panel doesn't cover: it opens as a
      // bottom sheet on mobile (bias the target up) and a ~360px right column on
      // desktop (bias it left), so the selected node isn't hidden behind the panel.
      const isMobile = vw <= 640;
      const targetX = isMobile ? vw / 2 : (vw - 360) / 2;
      const targetY = isMobile ? vh * 0.22 : vh / 2;
      panZoomRef.current.pan({
        x: targetX - cx * newRealZoom,
        y: targetY - cy * newRealZoom,
      });
      updatePortraits();
    });

    requestAnimationFrame(updatePortraits);

    return () => {
      panZoomRef.current?.destroy();
      panZoomRef.current = null;
    };
  }, [svgContent]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Rebuild portrait overlay divs ──────────────────────────────────────────
  useEffect(() => {
    const layer = portraitLayerRef.current;
    if (!layer) return;

    layer.innerHTML = "";
    portraitDivs.current.clear();

    for (const node of portraitNodes) {
      const wrapper = document.createElement("div");
      wrapper.className = "portrait-overlay";

      const img = document.createElement("img");
      img.src = node.image_path;
      img.alt = markdownToPlainText(node.label);
      img.draggable = false;
      wrapper.appendChild(img);

      layer.appendChild(wrapper);
      portraitDivs.current.set(node.id, wrapper);
    }

    if (svgContent) requestAnimationFrame(updatePortraits);
  }, [portraitNodes, svgContent]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Resize observer ────────────────────────────────────────────────────────
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const ro = new ResizeObserver(() => {
      panZoomRef.current?.resize();
      updatePortraits();
    });
    ro.observe(container);
    return () => ro.disconnect();
  }, []);

  // ── Click handling ─────────────────────────────────────────────────────────
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !svgContent) return;

    // Walk up from an element to the container, returning the node it belongs to.
    const nodeAt = (el: Element | null): string | null => {
      for (let cur = el; cur && cur !== container; cur = cur.parentElement) {
        const id = (cur as HTMLElement).id;
        if (id && nodeIds.has(id)) return id;
      }
      return null;
    };

    // Walk up from an element, returning the panel node of the edge it belongs to.
    // An edge label carries data-edge-for; the arrow path carries the edge id.
    const edgeNodeAt = (el: Element | null): string | null => {
      for (let cur = el; cur && cur !== container; cur = cur.parentElement) {
        const id = (cur as HTMLElement).id;
        const edgeId = cur.getAttribute?.("data-edge-for") ?? (id && edgePanelNode.has(id) ? id : null);
        if (edgeId) return edgePanelNode.get(edgeId) ?? null;
      }
      return null;
    };

    // Select what's under a point. Edge arrows/labels are painted on top of nodes, so
    // the topmost element can be an edge overlapping a node — check every element at
    // the point and let a node win over an overlapping edge.
    const selectAtPoint = (x: number, y: number) => {
      const els = document.elementsFromPoint(x, y).filter((el) => container.contains(el));
      for (const el of els) {
        const nodeId = nodeAt(el);
        if (nodeId) {
          onNodeClick(nodeId);
          return;
        }
      }
      for (const el of els) {
        const edgeNode = edgeNodeAt(el);
        if (edgeNode) {
          onNodeClick(edgeNode);
          return;
        }
      }
      onNodeClick(null);
    };

    const onClick = (e: MouseEvent) => selectAtPoint(e.clientX, e.clientY);

    // svg-pan-zoom preventDefaults the touch events it consumes, so the browser never
    // synthesizes a click on tap. Detect a tap ourselves — a single touch that ends
    // near where it started (not a pan) — and select whatever is under the finger.
    let tapStart: { x: number; y: number; t: number } | null = null;
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        tapStart = null;
        return;
      }
      const t = e.touches[0];
      tapStart = { x: t.clientX, y: t.clientY, t: Date.now() };
    };
    const onTouchEnd = (e: TouchEvent) => {
      const start = tapStart;
      tapStart = null;
      if (!start || e.changedTouches.length !== 1) return;
      const t = e.changedTouches[0];
      const moved = Math.hypot(t.clientX - start.x, t.clientY - start.y);
      if (moved > 10 || Date.now() - start.t > 500) return; // a pan or long-press, not a tap
      selectAtPoint(t.clientX, t.clientY);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const id = (e.target as HTMLElement).id;
      if (id && nodeIds.has(id)) {
        onNodeClick(id);
        e.preventDefault();
      }
    };

    container.addEventListener("click", onClick);
    container.addEventListener("touchstart", onTouchStart, { passive: true });
    container.addEventListener("touchend", onTouchEnd);
    container.addEventListener("keydown", onKeyDown);
    return () => {
      container.removeEventListener("click", onClick);
      container.removeEventListener("touchstart", onTouchStart);
      container.removeEventListener("touchend", onTouchEnd);
      container.removeEventListener("keydown", onKeyDown);
    };
  }, [svgContent, nodeIds, edgePanelNode, onNodeClick]);

  // ── Highlights ─────────────────────────────────────────────────────────────
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    container.querySelectorAll(".node-selected, .node-search-match").forEach((el) => {
      el.classList.remove("node-selected", "node-search-match");
    });

    for (const div of portraitDivs.current.values()) {
      div.classList.remove("portrait-selected", "portrait-search-match");
    }

    // Reset all edges to dim
    for (const { path, text } of edgeEls.current.values()) {
      path.style.stroke = EDGE_COLOR_DIM;
      if (text) text.style.fill = EDGE_COLOR_DIM;
    }

    // Collect highlighted node IDs
    const highlighted = new Set<string>();
    if (selectedNodeId) highlighted.add(selectedNodeId);
    for (const id of searchMatches) highlighted.add(id);

    if (selectedNodeId) {
      container.querySelector(`[id="${CSS.escape(selectedNodeId)}"]`)?.classList.add("node-selected");
      container.querySelector(`[data-label-for="${CSS.escape(selectedNodeId)}"]`)?.classList.add("node-selected");
      portraitDivs.current.get(selectedNodeId)?.classList.add("portrait-selected");
    }

    for (const id of searchMatches) {
      container.querySelector(`[id="${CSS.escape(id)}"]`)?.classList.add("node-search-match");
      container.querySelector(`[data-label-for="${CSS.escape(id)}"]`)?.classList.add("node-search-match");
      portraitDivs.current.get(id)?.classList.add("portrait-search-match");
    }

    // Lighten edges connected to highlighted nodes
    if (highlighted.size > 0) {
      for (const edge of edgeLabels) {
        if (highlighted.has(edge.source) || highlighted.has(edge.target)) {
          const els = edgeEls.current.get(edge.id);
          if (els) els.path.style.stroke = EDGE_COLOR_LIT;
          // The label may be drawn by another edge (shared label via label_via).
          const labelEls = edgeEls.current.get(edge.label_via ?? edge.id);
          if (labelEls?.text) labelEls.text.style.fill = EDGE_COLOR_LIT;
        }
      }
    }
  }, [selectedNodeId, searchMatches, edgeLabels]);

  // ── Category filter: fade edges of toggled-off categories ──────────────────
  useEffect(() => {
    for (const edge of edgeLabels) {
      const els = edgeEls.current.get(edge.id);
      if (!els) continue;
      // Uncategorized edges (category === null) are always shown.
      const on = !edge.category || enabledCategories.has(edge.category);
      const opacity = on ? "" : String(EDGE_OPACITY_OFF);
      els.path.style.opacity = opacity;
      if (els.text) els.text.style.opacity = opacity;
    }
  }, [enabledCategories, edgeLabels, svgContent]);

  // ── Income overlay: fade the charcoal badge layer in/out with the toggle ─────
  useEffect(() => {
    const g = incomeLayerRef.current;
    if (!g) return;
    g.style.transition = "opacity .35s ease";
    g.style.opacity = incomeOn ? "1" : "0";
  }, [incomeOn, svgContent]);

  // ── Spotlight: hovering a ledger row emphasizes its target (node or edge) + badge ──
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    container.querySelectorAll(".node-spotlight").forEach((el) => el.classList.remove("node-spotlight"));
    container.querySelectorAll(".income-edge-hi").forEach((el) => el.classList.remove("income-edge-hi"));
    for (const div of portraitDivs.current.values()) div.classList.remove("portrait-spotlight");
    for (const badge of incomeBadgeEls.current.values()) badge.classList.remove("income-badge-hi");

    if (spotlightTarget) {
      const el = container.querySelector(`[id="${CSS.escape(spotlightTarget.id)}"]`);
      if (spotlightTarget.type === "edge") {
        el?.classList.add("income-edge-hi");
      } else {
        el?.classList.add("node-spotlight");
        container.querySelector(`[data-label-for="${CSS.escape(spotlightTarget.id)}"]`)?.classList.add("node-spotlight");
        portraitDivs.current.get(spotlightTarget.id)?.classList.add("portrait-spotlight");
      }
      incomeBadgeEls.current.get(`${spotlightTarget.type}:${spotlightTarget.id}`)?.classList.add("income-badge-hi");
    }
  }, [spotlightTarget, svgContent]);

  return (
    <div class="diagram-wrapper">
      <div ref={containerRef} class="diagram-container" />
      <div ref={portraitLayerRef} class="portrait-layer" aria-hidden="true" />
      <svg ref={incomeOverlayRef} class="income-overlay" aria-hidden="true" />
    </div>
  );
});
