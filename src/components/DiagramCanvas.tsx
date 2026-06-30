import { memo, useEffect, useMemo, useRef } from "preact/compat";
import svgPanZoom from "svg-pan-zoom";
import type { EdgeCategory } from "../edgeCategories";
import { inlineMarkdownToRuns, markdownToPlainText, type MarkdownRun } from "../markdown";
import { NODE_TYPES } from "../nodeTypes";
import type { EdgeLabel, LabelNode, PortraitNode } from "../types";

const SVG_NS = "http://www.w3.org/2000/svg";

const FONT_SIZE_PORTRAIT = 12;
const FONT_SIZE_GROUP = 16;
const FONT_SIZE_ENTITY = 20;

function getElementTranslate(el: Element): [number, number] {
  const t = el.getAttribute("transform");
  if (!t) return [0, 0];
  const m = t.match(/translate\s*\(\s*([-\d.]+)[,\s]+([-\d.]+)\s*\)/);
  return m ? [parseFloat(m[1]), parseFloat(m[2])] : [0, 0];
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
    const cx = rx + rw / 2;

    const text = document.createElementNS(SVG_NS, "text") as SVGTextElement;
    text.setAttribute("class", `node-label label-${node.type}`);
    text.setAttribute("data-label-for", node.id);
    text.setAttribute("text-anchor", "middle");
    text.setAttribute("font-family", "system-ui, 'Segoe UI', Roboto, sans-serif");
    text.setAttribute("font-weight", "500");
    text.setAttribute("fill", "#1a1a1a");
    text.setAttribute("pointer-events", "none");

    if (node.type === "unknown") continue;

    const labelStyle = NODE_TYPES[node.type]?.labelStyle;
    const runs = inlineMarkdownToRuns(node.label);

    if (labelStyle === "person") {
      text.setAttribute("font-size", String(FONT_SIZE_PORTRAIT));
      text.setAttribute("x", String(cx));
      text.setAttribute("y", String(ry - FONT_SIZE_PORTRAIT * 0.25));
      appendRuns(text, runs);
    } else if (labelStyle === "group") {
      text.setAttribute("font-size", String(FONT_SIZE_GROUP));
      text.setAttribute("font-weight", "bold");
      text.setAttribute("x", String(cx));
      text.setAttribute("y", String(ry + rh * 0.03 + FONT_SIZE_GROUP));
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
      text.setAttribute("y", String(ry + rh / 2 - totalTextH / 2));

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

const EDGE_COLOR_DIM = "#777";
const EDGE_COLOR_LIT = "#000";
const EDGE_OPACITY_OFF = 0.15;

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
      textEl.setAttribute("font-family", "system-ui, 'Segoe UI', Roboto, sans-serif");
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

interface Props {
  svgContent: string;
  selectedNodeId: string | null;
  searchMatches: string[];
  portraitNodes: PortraitNode[];
  labelNodes: LabelNode[];
  edgeLabels: EdgeLabel[];
  enabledCategories: Set<EdgeCategory>;
  nodeIds: Set<string>;
  onNodeClick: (id: string | null) => void;
  onRegisterPanTo: (fn: (id: string) => void) => void;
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
  onNodeClick,
  onRegisterPanTo,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const portraitLayerRef = useRef<HTMLDivElement>(null);
  const panZoomRef = useRef<ReturnType<typeof svgPanZoom> | null>(null);
  const portraitDivs = useRef<Map<string, HTMLDivElement>>(new Map());
  const edgeEls = useRef<EdgeElMap>(new Map());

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
    });

    onRegisterPanTo((id: string) => {
      const el = container.querySelector(`[id="${CSS.escape(id)}"]`) as SVGGraphicsElement | null;
      if (!el || !panZoomRef.current) return;
      const bbox = el.getBBox();
      const cx = bbox.x + bbox.width / 2;
      const cy = bbox.y + bbox.height / 2;
      const sizes = panZoomRef.current.getSizes();
      const { width: vw, height: vh } = sizes;

      const targetZoom = Math.min(2, Math.max(0.5, Math.min(vw / (bbox.width * 3), vh / (bbox.height * 3))));
      panZoomRef.current.zoom(targetZoom);
      const newRealZoom = panZoomRef.current.getSizes().realZoom;
      panZoomRef.current.pan({
        x: vw / 2 - cx * newRealZoom,
        y: vh / 2 - cy * newRealZoom,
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

    const onClick = (e: MouseEvent) => {
      let el: Element | null = e.target as Element;
      while (el && el !== container) {
        const id = (el as HTMLElement).id;
        if (id && nodeIds.has(id)) {
          onNodeClick(id);
          return;
        }
        // An edge: the label carries data-edge-for, the arrow path carries the edge
        // id. Either way, open its shared-label group's common node.
        const edgeId = el.getAttribute?.("data-edge-for") ?? (id && edgePanelNode.has(id) ? id : null);
        if (edgeId) {
          onNodeClick(edgePanelNode.get(edgeId) ?? null);
          return;
        }
        el = el.parentElement;
      }
      onNodeClick(null);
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
    container.addEventListener("keydown", onKeyDown);
    return () => {
      container.removeEventListener("click", onClick);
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

  return (
    <div class="diagram-wrapper">
      <div ref={containerRef} class="diagram-container" />
      <div ref={portraitLayerRef} class="portrait-layer" aria-hidden="true" />
    </div>
  );
});
