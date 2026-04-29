import { marked } from "marked";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { NODE_TYPES } from "../nodeTypes";
import type { Citation, DiagramData, EntityCitation, Node } from "../types";

interface Props {
  node: Node;
  data: DiagramData;
  onNodeSelect: (id: string | null) => void;
  onClose: () => void;
}

function formatDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function parseMarkdown(text: string): string {
  return marked.parse(text, { async: false }) as string;
}

function CitationLink({
  citation,
  context,
  tooltipId,
  activeTooltipId,
  setActiveTooltipId,
}: {
  citation: Citation;
  context?: string | null;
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
  const label = citation.title || citation.url;

  const show = () => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    if (containerRef.current) {
      const r = containerRef.current.getBoundingClientRect();
      setTooltipPos({ bottom: window.innerHeight - r.top + 6, right: window.innerWidth - r.right });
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
      {isOpen && tooltipPos && (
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
          {citation.quote && <blockquote class="citation-tooltip-quote">"{citation.quote}"</blockquote>}
          {context && <p class="citation-tooltip-context">{context}</p>}
        </div>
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

  const edges = useMemo(
    () => data.edges.filter((e) => e.source === node.id || e.target === node.id),
    [data.edges, node.id],
  );

  const outgoingEdges = useMemo(
    () => edges.filter((e) => e.directionality !== "none" && e.source === node.id),
    [edges, node.id],
  );

  const incomingEdges = useMemo(
    () => edges.filter((e) => e.directionality !== "none" && e.target === node.id),
    [edges, node.id],
  );

  const undirectedEdges = useMemo(() => edges.filter((e) => e.directionality === "none"), [edges]);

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

  function renderConnectionList(edgeList: typeof edges, isOutgoing: boolean | null) {
    return (
      <ul class="connections-list">
        {edgeList.map((edge) => {
          const otherId = isOutgoing === false ? edge.source : edge.target;
          const other = nodeMap.get(otherId);
          const cits = edgeCitationsMap.get(edge.id) ?? [];
          return (
            <li key={edge.id} class="connection-item">
              <div class="connection-main">
                <NodeChip type={other?.type ?? "business"} imagePath={other?.image_path} />
                <button class="connection-node" onClick={() => onNodeSelect(otherId)}>
                  {other?.label || otherId}
                </button>
              </div>
              {edge.label && <div class="connection-edge-label">{edge.label}</div>}
              {edge.description && (
                <div
                  class="connection-edge-description"
                  dangerouslySetInnerHTML={{ __html: parseMarkdown(edge.description) }}
                />
              )}
              {cits.map(({ citation }) => (
                <CitationLink
                  key={citation.id}
                  citation={citation}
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
      aria-label={`Details for ${node.label || node.id}`}
    >
      <div class="panel-header-row">
        <NodeChip type={node.type} imagePath={node.image_path} />
        <span class="panel-type-label">{typeLabel.toUpperCase()}</span>
        <button class="panel-close" onClick={onClose} aria-label="Close panel">
          ×
        </button>
      </div>

      <div class="panel-content">
        <h2 class="panel-title">{node.label || node.id}</h2>

        {node.description && (
          <div class="panel-description" dangerouslySetInnerHTML={{ __html: parseMarkdown(node.description) }} />
        )}

        {(node.date_founded || node.date_dissolved || node.url) && (
          <div class="panel-meta">
            {node.date_founded && <span>Founded: {node.date_founded}</span>}
            {node.date_dissolved && <span>Dissolved: {node.date_dissolved}</span>}
            {node.url && (
              <a href={node.url} target="_blank" rel="noopener noreferrer">
                Official website ↗
              </a>
            )}
          </div>
        )}

        {nodeCitations.length > 0 && (
          <section class="panel-section">
            <h3>SOURCES</h3>
            <ol class="citations-list">
              {nodeCitations.map(({ ec, citation }) => (
                <li key={ec.citation_id} class="citation-item">
                  <CitationLink
                    citation={citation}
                    context={ec.context}
                    tooltipId={`node-${ec.citation_id}`}
                    activeTooltipId={activeTooltipId}
                    setActiveTooltipId={setActiveTooltipId}
                  />
                </li>
              ))}
            </ol>
          </section>
        )}

        {(undirectedEdges.length > 0 || outgoingEdges.length > 0 || incomingEdges.length > 0) && (
          <div class="panel-connections">
            {undirectedEdges.length > 0 && (
              <section class="panel-section">
                <h3>CONNECTIONS</h3>
                {renderConnectionList(undirectedEdges, true)}
              </section>
            )}
            {incomingEdges.length > 0 && (
              <section class="panel-section">
                <h3>
                  <span class="section-dir-arrow">←</span> INCOMING
                </h3>
                {renderConnectionList(incomingEdges, false)}
              </section>
            )}
            {outgoingEdges.length > 0 && (
              <section class="panel-section">
                <h3>
                  <span class="section-dir-arrow">→</span> OUTGOING
                </h3>
                {renderConnectionList(outgoingEdges, true)}
              </section>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
