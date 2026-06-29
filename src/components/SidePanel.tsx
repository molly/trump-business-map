import { marked } from "marked";
import { createPortal } from "preact/compat";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { ALL_EDGE_CATEGORIES } from "../edgeCategories";
import { markdownToPlainText, renderInlineMarkdown } from "../markdown";
import { NODE_TYPES } from "../nodeTypes";
import type { Citation, DiagramData, Edge, EntityCitation, Node } from "../types";

interface Props {
  node: Node;
  data: DiagramData;
  onNodeSelect: (id: string | null) => void;
  onClose: () => void;
}

function formatDate(iso: string): string {
  const parts = iso.split("-").map(Number);
  if (parts.length === 1) return String(parts[0]);
  if (parts.length === 2) {
    return new Date(parts[0], parts[1] - 1).toLocaleDateString("en-US", { year: "numeric", month: "long" });
  }
  return new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function formatDateRange(start: string | null, end: string | null): string | null {
  if (start && end) return `${formatDate(start)} – ${formatDate(end)}`;
  if (start) return `Since ${formatDate(start)}`;
  if (end) return `Until ${formatDate(end)}`;
  return null;
}

function parseMarkdown(text: string): string {
  return marked.parse(text, { async: false }) as string;
}

function formatCitationText(citation: Citation): string {
  const parts: string[] = [];
  if (citation.author) parts.push(citation.author);
  if (citation.title) parts.push(citation.title);
  else if (citation.url) parts.push(citation.url);
  if (citation.work) parts.push(citation.work);
  if (citation.publisher) parts.push(citation.publisher);
  if (citation.date_published) parts.push(formatDate(citation.date_published));
  return parts.join(", ");
}

function CitationLink({
  citation,
  context,
  quote,
  tooltipId,
  activeTooltipId,
  setActiveTooltipId,
}: {
  citation: Citation;
  context?: string | null;
  quote?: string | null;
  tooltipId: string;
  activeTooltipId: string | null;
  setActiveTooltipId: (id: string | null) => void;
}) {
  const [tooltipPos, setTooltipPos] = useState<{ bottom: number; right: number } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isOpen = activeTooltipId === tooltipId;

  useEffect(() => {
    if (!isOpen) {
      setTooltipPos(null);
      if (hideTimer.current) clearTimeout(hideTimer.current);
    }
  }, [isOpen]);

  if (!citation.url) return null;
  const label = formatCitationText(citation);

  const show = () => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    if (containerRef.current) {
      const r = containerRef.current.getBoundingClientRect();
      const bottom = window.innerHeight - r.top + 6;
      setTooltipPos({ bottom: Math.min(bottom, window.innerHeight - 320 - 12), right: window.innerWidth - r.right });
    }
    setActiveTooltipId(tooltipId);
  };
  const hide = () => {
    hideTimer.current = setTimeout(() => {
      setTooltipPos(null);
      setActiveTooltipId(null);
    }, 150);
  };

  return (
    <div ref={containerRef} class="connection-citation" onMouseEnter={show} onMouseLeave={hide}>
      <a class="citation-link-nav" href={citation.url} target="_blank" rel="noopener noreferrer">
        <span class="citation-arrow">↗</span>
      </a>
      <button class="citation-text-btn" onClick={() => (isOpen ? hide() : show())}>
        <span class="citation-text">{label}</span>
      </button>
      {isOpen && tooltipPos && createPortal(
        <div
          class="citation-tooltip"
          style={`position:fixed;bottom:${tooltipPos.bottom}px;right:${tooltipPos.right}px`}
          onMouseEnter={show}
          onMouseLeave={hide}
          role="tooltip"
        >
          {citation.author && <>{citation.author}, </>}
          <a class="citation-tooltip-title" href={citation.url} target="_blank" rel="noopener noreferrer">
            {label}
          </a>
          {citation.work && (
            <>
              , <em>{citation.work}</em>
            </>
          )}
          {citation.publisher && <>, {citation.publisher}</>}
          {citation.date_published && <>, {formatDate(citation.date_published)}</>}
          {"."}
          {(citation.date_accessed || citation.archive_url) && (
            <span class="citation-tooltip-access">
              {citation.date_accessed && <> Accessed {formatDate(citation.date_accessed)}.</>}
              {citation.archive_url && (
                <>
                  {" "}
                  <a
                    class="citation-tooltip-archive"
                    href={citation.archive_url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Archived
                  </a>
                  {citation.archive_date ? ` ${formatDate(citation.archive_date)}` : ""}.
                </>
              )}
            </span>
          )}
          {(quote ?? citation.quote) && (
            <blockquote class="citation-tooltip-quote">"{quote ?? citation.quote}"</blockquote>
          )}
          {citation.notes && <p class="citation-tooltip-note">{citation.notes}</p>}
          {context && <p class="citation-tooltip-context">{context}</p>}
        </div>,
        document.body,
      )}
    </div>
  );
}

function NodeChip({ type, imagePath }: { type: string; imagePath?: string | null }) {
  if (imagePath) {
    return (
      <span class="node-chip-slot" aria-hidden="true">
        <img src={imagePath} class="node-portrait-chip" alt="" />
      </span>
    );
  }
  const color = NODE_TYPES[type as keyof typeof NODE_TYPES]?.color;
  return <span class="node-type-square" style={color ? `background:${color}` : undefined} aria-hidden="true" />;
}

export function SidePanel({ node, data, onNodeSelect, onClose }: Props) {
  const panelRef = useRef<HTMLElement>(null);
  const [activeTooltipId, setActiveTooltipId] = useState<string | null>(null);

  useEffect(() => {
    panelRef.current?.focus();
    setActiveTooltipId(null);
  }, [node.id]);

  const edges = useMemo(() => {
    const unknownIds = new Set(data.nodes.filter((n) => n.type === "unknown").map((n) => n.id));
    // Family relationships are pulled to the very top, ahead of everything else.
    const familyRank = (e: Edge) => (e.category === "family" ? 0 : 1);
    // Direction relative to the selected node: incoming first, then outgoing.
    const dirRank = (e: Edge) => {
      if (e.directionality === "none") return 3;
      if (e.directionality === "bidirectional") return 2;
      return e.target === node.id ? 0 : 1; // incoming (0) before outgoing (1)
    };
    // Group order, following the filter panel order; uncategorized last.
    const groupRank = (e: Edge) => {
      const i = e.category ? ALL_EDGE_CATEGORIES.indexOf(e.category) : -1;
      return i === -1 ? ALL_EDGE_CATEGORIES.length : i;
    };
    return data.edges
      .filter((e) => e.source === node.id || e.target === node.id)
      .sort((a, b) => {
        const aOther = a.source === node.id ? a.target : a.source;
        const bOther = b.source === node.id ? b.target : b.source;
        if (familyRank(a) !== familyRank(b)) return familyRank(a) - familyRank(b);
        if (dirRank(a) !== dirRank(b)) return dirRank(a) - dirRank(b);
        if (groupRank(a) !== groupRank(b)) return groupRank(a) - groupRank(b);
        const aUnknown = unknownIds.has(aOther) ? 0 : 1;
        const bUnknown = unknownIds.has(bOther) ? 0 : 1;
        if (aUnknown !== bUnknown) return aUnknown - bUnknown;
        return (a.date_end ? 1 : 0) - (b.date_end ? 1 : 0);
      });
  }, [data.edges, data.nodes, node.id]);

  const nodeCitations = useMemo(() => {
    const citationMap = new Map(data.citations.map((c) => [c.id, c]));
    return data.entity_citations
      .filter((ec) => ec.entity_type === "node" && ec.entity_id === node.id)
      .map((ec) => ({ ec, citation: citationMap.get(ec.citation_id) }))
      .filter((x): x is { ec: EntityCitation; citation: Citation } => x.citation !== undefined);
  }, [data.citations, data.entity_citations, node.id]);

  const edgeCitationsMap = useMemo(() => {
    const citationMap = new Map(data.citations.map((c) => [c.id, c]));
    const result = new Map<string, { ec: EntityCitation; citation: Citation }[]>();
    for (const ec of data.entity_citations) {
      if (ec.entity_type !== "edge") continue;
      const citation = citationMap.get(ec.citation_id);
      if (!citation) continue;
      if (!result.has(ec.entity_id)) result.set(ec.entity_id, []);
      result.get(ec.entity_id)!.push({ ec, citation });
    }
    return result;
  }, [data.citations, data.entity_citations]);

  const nodeMap = useMemo(() => new Map(data.nodes.map((n) => [n.id, n])), [data.nodes]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") onClose();
  };

  const typeLabel = NODE_TYPES[node.type]?.label ?? node.type;

  function renderConnections() {
    return (
      <ul class="connections-list">
        {edges.map((edge) => {
          const isSource = edge.source === node.id;
          const isBidirectional = edge.directionality === "bidirectional";
          const isOutgoing = edge.directionality !== "none" && isSource;
          const isIncoming = edge.directionality !== "none" && !isSource;
          const otherId = isSource ? edge.target : edge.source;
          const other = nodeMap.get(otherId);
          const cits = edgeCitationsMap.get(edge.id) ?? [];
          const dirLabel = isSource ? (edge.label_to ?? edge.label) : (edge.label_from ?? edge.label);
          const arrow = isBidirectional ? "↔" : isOutgoing ? "→" : isIncoming ? "←" : null;
          const isUnknown = other?.type === "unknown";
          return (
            <li key={edge.id} class="connection-item">
              {dirLabel && (
                <div class="connection-dir-label">
                  <span class="connection-dir-arrow">{isUnknown ? "?" : arrow}</span>
                  {dirLabel}
                </div>
              )}
              {!isUnknown && (
                <div class="connection-main">
                  <NodeChip type={other?.type ?? "business"} imagePath={other?.image_path} />
                  <button class="connection-node" onClick={() => onNodeSelect(otherId)}>
                    {other?.label ? (
                      <span dangerouslySetInnerHTML={{ __html: renderInlineMarkdown(other.label) }} />
                    ) : (
                      otherId
                    )}
                  </button>
                </div>
              )}
              {formatDateRange(edge.date_start, edge.date_end) && (
                <div class="connection-date-range">{formatDateRange(edge.date_start, edge.date_end)}</div>
              )}
              {edge.description && (
                <div
                  class="connection-edge-description"
                  dangerouslySetInnerHTML={{ __html: parseMarkdown(edge.description) }}
                />
              )}
              {cits.map(({ ec, citation }) => (
                <CitationLink
                  key={citation.id}
                  citation={citation}
                  quote={ec.quote}
                  tooltipId={`edge-${edge.id}-${citation.id}`}
                  activeTooltipId={activeTooltipId}
                  setActiveTooltipId={setActiveTooltipId}
                />
              ))}
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <aside
      ref={panelRef}
      class="side-panel"
      tabIndex={-1}
      onKeyDown={onKeyDown}
      role="complementary"
      aria-label={`Details for ${node.label ? markdownToPlainText(node.label) : node.id}`}
    >
      <div class="panel-header-row">
        <div class="panel-header-text">
          {node.label ? (
            <span class="panel-entity-name" dangerouslySetInnerHTML={{ __html: renderInlineMarkdown(node.label) }} />
          ) : (
            <span class="panel-entity-name">{node.id}</span>
          )}
          <div class="panel-header-meta">
            <NodeChip type={node.type} imagePath={node.image_path} />
            <span class="panel-type-label">{typeLabel}</span>
          </div>
        </div>
        <button class="panel-close" onClick={onClose} aria-label="Close panel">
          ×
        </button>
      </div>

      {(node.description || node.date_start || node.date_end || node.url || node.read_more || nodeCitations.length > 0) && (
        <div class="panel-content">
          {node.description && (
            <div class="panel-description" dangerouslySetInnerHTML={{ __html: parseMarkdown(node.description) }} />
          )}

          {(node.date_start || node.date_end || node.url) && (
            <div class="panel-meta">
              {node.date_start && (
                <span>{node.date_note && !node.date_end ? `${node.date_note}: ` : ""}{formatDate(node.date_start)}</span>
              )}
              {node.date_end && (
                <span>{node.date_note ? `${node.date_note}: ` : "Dissolved: "}{formatDate(node.date_end)}</span>
              )}
              {node.url && (
                <a href={node.url} target="_blank" rel="noopener noreferrer">
                  <span class="citation-arrow">↗</span>
                  <span class="citation-text">Official website</span>
                </a>
              )}
            </div>
          )}

          {node.read_more && (
            <section class="panel-section">
              <h3>Read more</h3>
              <div
                class="panel-read-more"
                dangerouslySetInnerHTML={{ __html: parseMarkdown(node.read_more) }}
              />
            </section>
          )}

          {nodeCitations.length > 0 && (
            <section class="panel-section">
              <h3>Sources</h3>
              <ol class="citations-list">
                {nodeCitations.map(({ ec, citation }) => (
                  <li key={ec.citation_id} class="citation-item">
                    <CitationLink
                      citation={citation}
                      context={ec.context}
                      quote={ec.quote}
                      tooltipId={`node-${ec.citation_id}`}
                      activeTooltipId={activeTooltipId}
                      setActiveTooltipId={setActiveTooltipId}
                    />
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      )}

      {edges.length > 0 && <div class="panel-connections">{renderConnections()}</div>}
    </aside>
  );
}
