import { useState } from "preact/hooks";
import { formatRange, type AmountRange, type IncomeTarget } from "../income";
import { renderInlineMarkdown } from "../markdown";
import { NODE_TYPES } from "../nodeTypes";
import type { Citation, Edge, EntityCitation, IncomeItem, IncomeSnapshot, Node } from "../types";
import { CitationLink } from "./SidePanel";

export interface LedgerEntry {
  item: IncomeItem;
  amountLabel: string;
  citations: { ec: EntityCitation; citation: Citation }[];
}

// One target (a node, or an edge between two nodes) and its one-or-more income
// line items, with the per-target sum. `selectId` is the node whose panel opens
// on click (the node itself, or an edge's source entity).
export interface LedgerGroup {
  key: string;
  target: IncomeTarget;
  node: Node | undefined;
  edge: Edge | undefined;
  edgeSource: Node | undefined;
  edgeTarget: Node | undefined;
  selectId: string;
  entries: LedgerEntry[];
  sum: AmountRange;
  sumLabel: string;
}

interface Props {
  snapshot: IncomeSnapshot;
  groups: LedgerGroup[];
  total: AmountRange | null;
  onHoverTarget: (target: IncomeTarget | null) => void;
  onSelectNode: (id: string) => void;
}

// ISO date → "June 29, 2026" (parsed as local to avoid a UTC off-by-one).
function formatFiled(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

// Right-side ledger: the source of record for the income overlay. Reads as a
// dated document excerpt so the snapshot stays visibly separate from the live
// structure. A node with several line items lists them and shows a sum below;
// that sum is what the map badge displays. Hovering a group spotlights its node;
// clicking opens that node's detail panel.
export function IncomeLedger({ snapshot, groups, total, onHoverTarget, onSelectNode }: Props) {
  const [activeTooltipId, setActiveTooltipId] = useState<string | null>(null);
  // The ledger can collapse to just its header while the income overlay — and its
  // on-map badges — stays on, so the map can be read without the panel covering it.
  const [collapsed, setCollapsed] = useState(false);

  const renderCites = (entryId: string, cites: LedgerEntry["citations"]) =>
    cites.length > 0 && (
      <div class="income-lrow-cites">
        {cites.map(({ ec, citation }) => (
          <CitationLink
            key={citation.id}
            citation={citation}
            quote={ec.quote}
            tooltipId={`income-${entryId}-${citation.id}`}
            activeTooltipId={activeTooltipId}
            setActiveTooltipId={setActiveTooltipId}
          />
        ))}
      </div>
    );

  return (
    <aside
      class={collapsed ? "income-ledger collapsed" : "income-ledger"}
      role="complementary"
      aria-label={snapshot.title ?? "Income"}
    >
      <div class="income-ledger-head">
        <div class="income-ledger-head-top">
          {snapshot.title && <h3>{snapshot.title}</h3>}
          <button
            type="button"
            class="income-ledger-collapse"
            aria-expanded={!collapsed}
            aria-label={collapsed ? "Expand income panel" : "Collapse income panel"}
            onClick={() => setCollapsed((c) => !c)}
          >
            <span class="income-ledger-caret" aria-hidden="true">{collapsed ? "▴" : "▾"}</span>
          </button>
        </div>
        {!collapsed && snapshot.doc_label && (
          <div class="income-ledger-dt">
            {snapshot.doc_link ? (
              <a href={snapshot.doc_link} target="_blank" rel="noopener noreferrer">
                {snapshot.doc_label}
              </a>
            ) : (
              snapshot.doc_label
            )}
          </div>
        )}
        {!collapsed && snapshot.doc_date && (
          <div class="income-ledger-filed">Filed {formatFiled(snapshot.doc_date)}</div>
        )}
      </div>

      {!collapsed && <div class="income-ledger-body">
        {groups.map((group) => {
          const { key, target, node, edge, edgeSource, edgeTarget, selectId, entries, sumLabel } = group;
          const colorNode = node ?? edgeSource;
          const color = colorNode ? NODE_TYPES[colorNode.type]?.color : undefined;
          const multi = entries.length > 1;
          const dot = (
            <span
              class="income-lrow-dot"
              style={color ? `background:${color}` : undefined}
              aria-hidden="true"
            />
          );
          // An edge target reads "Source → Target"; a node target is just its label.
          const name = edge ? (
            <span class="income-lrow-name">
              <span dangerouslySetInnerHTML={{ __html: renderInlineMarkdown(edgeSource?.label ?? edge.source) }} />
              <span class="income-lrow-arrow"> → </span>
              <span dangerouslySetInnerHTML={{ __html: renderInlineMarkdown(edgeTarget?.label ?? edge.target) }} />
            </span>
          ) : (
            <span
              class="income-lrow-name"
              dangerouslySetInnerHTML={{ __html: renderInlineMarkdown(node?.label ?? target.id) }}
            />
          );

          return (
            <div
              key={key}
              class="income-lrow"
              onMouseEnter={() => onHoverTarget(target)}
              onMouseLeave={() => onHoverTarget(null)}
            >
              {multi ? (
                <>
                  <button class="income-lrow-head" onClick={() => onSelectNode(selectId)} title="Show on map">
                    {dot}
                    {name}
                  </button>
                  <div class="income-lentries">
                    {entries.map(({ item, amountLabel, citations }) => (
                      <div key={item.id} class="income-lentry">
                        <span class="income-lentry-src">{item.source_label ?? "—"}</span>
                        <span class="income-lentry-amt">{amountLabel}</span>
                        {renderCites(item.id, citations)}
                      </div>
                    ))}
                    <div class="income-lentry income-lentry-sum">
                      <span class="income-lentry-src">Sum</span>
                      <span class="income-lentry-amt">{sumLabel}</span>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <button class="income-lrow-main" onClick={() => onSelectNode(selectId)} title="Show on map">
                    {dot}
                    <span class="income-lrow-who">
                      {name}
                      {entries[0].item.source_label && (
                        <span class="income-lrow-src">{entries[0].item.source_label}</span>
                      )}
                    </span>
                    <span class="income-lrow-amt">{sumLabel}</span>
                  </button>
                  {renderCites(entries[0].item.id, entries[0].citations)}
                </>
              )}
            </div>
          );
        })}
      </div>}

      {!collapsed && (
        <div class="income-ledger-foot">
          <span class="income-ledger-foot-lbl">Total reported</span>
          <span class="income-ledger-foot-tot">{total ? formatRange(total) : "—"}</span>
        </div>
      )}

      {!collapsed && snapshot.caveat && <div class="income-ledger-cav">{snapshot.caveat}</div>}
    </aside>
  );
}
