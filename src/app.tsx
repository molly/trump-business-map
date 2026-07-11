import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import "./app.css";
import { DiagramCanvas } from "./components/DiagramCanvas";
import { EdgeFilters } from "./components/EdgeFilters";
import { IncomeControls } from "./components/IncomeControls";
import { IncomeLedger, type LedgerGroup } from "./components/IncomeLedger";
import { SearchBar } from "./components/SearchBar";
import { SidePanel } from "./components/SidePanel";
import { ALL_EDGE_CATEGORIES, type EdgeCategory } from "./edgeCategories";
import { formatIncomeAmount, formatRange, itemRange, sumRanges, type IncomeBadge, type IncomeTarget } from "./income";
import { markdownToPlainText } from "./markdown";
import { NODE_TYPES, type NodeType } from "./nodeTypes";
import type {
  Citation,
  DiagramData,
  Edge,
  EdgeLabel,
  EntityCitation,
  IncomeItem,
  LabelNode,
  Node,
  PortraitNode,
} from "./types";

// Fiscal-year note shown on each income bubble.
const FY_NOTE = "FY2025";

// Node-color legend: swatch colors come from NODE_TYPES so they stay in sync with
// the map; labels are the human-facing descriptions for each type shown here.
const NODE_LEGEND: { type: NodeType; label: string }[] = [
  { type: "business", label: "Primary business with direct Trump family involvement" },
  { type: "intermediary", label: "Special purpose entity with direct Trump family involvement" },
  { type: "external", label: "Outside company" },
  { type: "product", label: "Product" },
  { type: "holding", label: "Holding" },
  { type: "political", label: "PAC or political fund" },
];

export function App() {
  const [data, setData] = useState<DiagramData | null>(null);
  const [svgContent, setSvgContent] = useState("");
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [searchMatches, setSearchMatches] = useState<string[]>([]);
  const [enabledCategories, setEnabledCategories] = useState<Set<EdgeCategory>>(
    () => new Set(ALL_EDGE_CATEGORIES.filter((c) => c !== "family")),
  );
  const [incomeOn, setIncomeOn] = useState(false);
  const [spotlightTarget, setSpotlightTarget] = useState<IncomeTarget | null>(null);
  // Which bottom sheet the mobile toolbar has open (desktop leaves this null).
  const [mobileSheet, setMobileSheet] = useState<"filters" | "legend" | null>(null);
  // Desktop-only: collapse the legend to just its header (ignored in the mobile sheet).
  const [legendCollapsed, setLegendCollapsed] = useState(false);

  // Ref to the pan-to-node function exposed by DiagramCanvas
  const panToRef = useRef<((id: string) => void) | null>(null);
  const registerPanTo = useCallback((fn: (id: string) => void) => {
    panToRef.current = fn;
  }, []);

  useEffect(() => {
    Promise.all([fetch("data.json").then((r) => r.json()), fetch("diagram.svg").then((r) => r.text())]).then(
      ([d, svg]) => {
        setData(d);
        setSvgContent(svg);
      },
    );
  }, []);

  const selectedNode = data?.nodes.find((n) => n.id === selectedNodeId) ?? null;

  const nodeIds = useMemo(() => new Set((data?.nodes ?? []).map((n) => n.id)), [data]);

  // These feed the memoized DiagramCanvas, so their identity must be stable across
  // renders that don't change `data` — otherwise a frequent re-render (e.g. ledger
  // hover updating spotlightNodeId) would re-run the canvas's portrait/label rebuild
  // effects and make the images blink.
  const portraitNodes: PortraitNode[] = useMemo(
    () =>
      (data?.nodes ?? [])
        .filter((n): n is typeof n & { image_path: string } => Boolean(n.image_path))
        .map((n) => ({ id: n.id, label: n.label, image_path: n.image_path! })),
    [data],
  );

  const labelNodes: LabelNode[] = useMemo(
    () =>
      (data?.nodes ?? [])
        .filter((n) => n.label != null && !n.hide_label)
        .map((n) => ({ id: n.id, label: n.label, type: n.type, label_x: n.label_x, label_y: n.label_y })),
    [data],
  );

  const edgeLabels: EdgeLabel[] = useMemo(
    () =>
      (data?.edges ?? []).map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        label: e.label,
        label_x: e.label_x,
        label_y: e.label_y,
        category: e.category,
        label_via: e.label_via,
      })),
    [data],
  );

  const categoryCounts = useMemo(() => {
    const counts = Object.fromEntries(ALL_EDGE_CATEGORIES.map((c) => [c, 0])) as Record<EdgeCategory, number>;
    for (const e of data?.edges ?? []) {
      if (e.category && e.category in counts) counts[e.category]++;
    }
    return counts;
  }, [data]);

  // ── Income snapshot (financial-disclosure overlay) ──────────────────────────
  const income = useMemo(() => {
    const snapshot = data?.income_snapshots?.[0] ?? null;
    if (!data || !snapshot) {
      return { snapshot: null, groups: [] as LedgerGroup[], total: null, badges: [] as IncomeBadge[], filerName: null };
    }

    const nodeById = new Map(data.nodes.map((n) => [n.id, n]));
    const citationMap = new Map(data.citations.map((c) => [c.id, c]));
    const citesByItem = new Map<string, { ec: EntityCitation; citation: Citation }[]>();
    for (const ec of data.entity_citations) {
      if (ec.entity_type !== "income") continue;
      const citation = citationMap.get(ec.citation_id);
      if (!citation) continue;
      const list = citesByItem.get(ec.entity_id);
      if (list) list.push({ ec, citation });
      else citesByItem.set(ec.entity_id, [{ ec, citation }]);
    }

    const edgeById = new Map(data.edges.map((e) => [e.id, e]));
    const items = data.income_items.filter((i) => i.snapshot_id === snapshot.id);

    // The target a line item renders on: its edge if set, else its node.
    const targetOf = (item: IncomeItem): IncomeTarget =>
      item.edge_id ? { type: "edge", id: item.edge_id } : { type: "node", id: item.node_id ?? "" };

    // Group items by target, preserving first-seen order. A target can carry
    // several items; the ledger lists them with a sum, and that sum is what the
    // target's map badge displays.
    const byTarget = new Map<string, { target: IncomeTarget; items: IncomeItem[] }>();
    for (const item of items) {
      const target = targetOf(item);
      const key = `${target.type}:${target.id}`;
      const bucket = byTarget.get(key);
      if (bucket) bucket.items.push(item);
      else byTarget.set(key, { target, items: [item] });
    }

    const groups: LedgerGroup[] = [...byTarget.entries()].map(([key, { target, items: targetItems }]) => {
      const entries = targetItems.map((item) => ({
        item,
        amountLabel: formatIncomeAmount(item),
        citations: citesByItem.get(item.id) ?? [],
      }));
      const sum = sumRanges(targetItems.map(itemRange));
      const edge: Edge | undefined = target.type === "edge" ? edgeById.get(target.id) : undefined;
      const node: Node | undefined = target.type === "node" ? nodeById.get(target.id) : undefined;
      // For an edge target, the source node anchors the dot color and the click target.
      const edgeSource = edge ? nodeById.get(edge.source) : undefined;
      const edgeTarget = edge ? nodeById.get(edge.target) : undefined;
      const selectId = target.type === "node" ? target.id : (edge?.source ?? "");
      return { key, target, node, edge, edgeSource, edgeTarget, selectId, entries, sum, sumLabel: formatRange(sum) };
    });

    const total = sumRanges(groups.map((g) => g.sum));

    const badges: IncomeBadge[] = groups.map((g) => ({
      target: g.target,
      label: g.sumLabel,
      suffix: FY_NOTE,
      badgeLabel: g.entries.find((e) => e.item.badge_label)?.item.badge_label ?? undefined,
      kind: "source" as const,
    }));
    if (snapshot.filer_id) {
      badges.push({
        target: { type: "node", id: snapshot.filer_id },
        label: formatRange(total),
        suffix: `${FY_NOTE} total`,
        kind: "total",
      });
    }

    const filerName = snapshot.filer_id
      ? markdownToPlainText(nodeById.get(snapshot.filer_id)?.label ?? "") || null
      : null;

    return { snapshot, groups, total, badges, filerName };
  }, [data]);

  const handleNodeSelect = useCallback((id: string | null) => {
    setSelectedNodeId(id);
  }, []);

  const handleLedgerSelect = useCallback((id: string) => {
    setSelectedNodeId(id);
    setSpotlightTarget(null);
    panToRef.current?.(id);
  }, []);

  const handleSearchSelect = useCallback((id: string) => {
    setSelectedNodeId(id);
    panToRef.current?.(id);
  }, []);

  const handleSearch = useCallback((_query: string, matches: string[]) => {
    setSearchMatches(matches);
  }, []);

  const handleToggleCategory = useCallback((category: EdgeCategory) => {
    setEnabledCategories((prev) => {
      const next = new Set(prev);
      if (next.has(category)) next.delete(category);
      else next.add(category);
      return next;
    });
  }, []);

  const handleSetAllCategories = useCallback((enabled: boolean) => {
    setEnabledCategories(enabled ? new Set(ALL_EDGE_CATEGORIES) : new Set());
  }, []);

  return (
    <div class={mobileSheet ? `app sheet-${mobileSheet}` : "app"}>
      <div class="cn-topbar">
        <div class="cn-topbar-contents">
          <span>
            a{" "}
            <a class="cn-topbar-logo" href="https://www.citationneeded.news" target="_blank">
              [citation needed]
            </a>{" "}
            project
          </span>
          <a class="cn-topbar-button" href="https://www.citationneeded.news/signup/" target="_blank">
            Support
          </a>
        </div>
      </div>

      <header class="topbar">
        <h1 class="topbar-title">Mapping Trump's crypto empire</h1>
        {data && <SearchBar nodes={data.nodes} onSelect={handleSearchSelect} onSearch={handleSearch} />}
      </header>

      <main class="main">
        <DiagramCanvas
          svgContent={svgContent}
          selectedNodeId={selectedNodeId}
          searchMatches={searchMatches}
          portraitNodes={portraitNodes}
          labelNodes={labelNodes}
          edgeLabels={edgeLabels}
          enabledCategories={enabledCategories}
          nodeIds={nodeIds}
          incomeBadges={income.badges}
          incomeOn={incomeOn}
          spotlightTarget={incomeOn && !selectedNode ? spotlightTarget : null}
          onNodeClick={handleNodeSelect}
          onRegisterPanTo={registerPanTo}
        />

        {data && (
          <EdgeFilters
            enabled={enabledCategories}
            counts={categoryCounts}
            onToggle={handleToggleCategory}
            onSetAll={handleSetAllCategories}
          />
        )}

        {income.snapshot && (
          <IncomeControls
            on={incomeOn}
            onToggle={setIncomeOn}
            snapshot={income.snapshot}
            filerName={income.filerName}
          />
        )}

        {incomeOn && income.snapshot && !selectedNode && (
          <IncomeLedger
            snapshot={income.snapshot}
            groups={income.groups}
            total={income.total}
            onHoverTarget={setSpotlightTarget}
            onSelectNode={handleLedgerSelect}
          />
        )}

        <div class={legendCollapsed ? "legend collapsed" : "legend"} aria-label="Legend">
          <button
            type="button"
            class="legend-header"
            aria-expanded={!legendCollapsed}
            onClick={() => setLegendCollapsed((c) => !c)}
          >
            <span class="legend-caret" aria-hidden="true">{legendCollapsed ? "▸" : "▾"}</span>
            Legend
          </button>
          {NODE_LEGEND.map(({ type, label }) => (
            <div class="legend-item" key={type}>
              <span class="legend-swatch" style={{ background: NODE_TYPES[type].color }} aria-hidden="true" />
              <span>{label}</span>
            </div>
          ))}
          <div class="legend-item">
            <svg class="legend-line" width="28" height="8" aria-hidden="true">
              <line x1="0" y1="4" x2="28" y2="4" stroke="#555" stroke-width="2" />
            </svg>
            <span>Confirmed connection</span>
          </div>
          <div class="legend-item">
            <svg class="legend-line" width="28" height="8" aria-hidden="true">
              <line x1="0" y1="4" x2="28" y2="4" stroke="#555" stroke-width="2" stroke-dasharray="6 4" />
            </svg>
            <span>Tenuous / unconfirmed</span>
          </div>
        </div>

        {selectedNode && (
          <SidePanel
            node={selectedNode}
            data={data!}
            onNodeSelect={handleNodeSelect}
            onClose={() => setSelectedNodeId(null)}
          />
        )}

        {data && (
          <>
            {mobileSheet && <div class="mobile-scrim" onClick={() => setMobileSheet(null)} />}
            <nav class="mobile-toolbar" aria-label="Map controls">
              <button
                type="button"
                class={mobileSheet === "filters" ? "mobile-tbtn active" : "mobile-tbtn"}
                aria-pressed={mobileSheet === "filters"}
                onClick={() => setMobileSheet((s) => (s === "filters" ? null : "filters"))}
              >
                <svg class="mobile-tbtn-ic" width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
                  <path d="M2.5 4h13l-5 6v4.2l-3 1.6V10l-5-6Z" fill="currentColor" />
                </svg>
                Filters
              </button>
              <button
                type="button"
                class={mobileSheet === "legend" ? "mobile-tbtn active" : "mobile-tbtn"}
                aria-pressed={mobileSheet === "legend"}
                onClick={() => setMobileSheet((s) => (s === "legend" ? null : "legend"))}
              >
                <svg class="mobile-tbtn-ic" width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
                  <g fill="currentColor">
                    <rect x="2" y="3" width="3" height="3" rx="0.6" />
                    <rect x="7" y="3.7" width="9" height="1.6" rx="0.8" opacity="0.55" />
                    <rect x="2" y="7.5" width="3" height="3" rx="0.6" />
                    <rect x="7" y="8.2" width="9" height="1.6" rx="0.8" opacity="0.55" />
                    <rect x="2" y="12" width="3" height="3" rx="0.6" />
                    <rect x="7" y="12.7" width="9" height="1.6" rx="0.8" opacity="0.55" />
                  </g>
                </svg>
                Legend
              </button>
            </nav>
          </>
        )}
      </main>
    </div>
  );
}
