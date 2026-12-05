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

function formatDateRange(start: string | null, end: string | null, note?: string | null): string | null {
  if (start && end) return `${note ? `${note} ` : ""}${formatDate(start)} – ${formatDate(end)}`;
  // A note replaces the "Since"/"Until" framing, mirroring how node dates render.
  if (start) return note ? `${note} ${formatDate(start)}` : `Since ${formatDate(start)}`;
  if (end) return note ? `${note} ${formatDate(end)}` : `Until ${formatDate(end)}`;
  return null;
}

function parseMarkdown(text: string): string {
  return marked.parse(text, { async: false }) as string;
}

// Whitespace-insensitive text key, used to decide whether two edges carry "the
// same" description/label. Two grouped edges may hold the same prose but differ
// by an accidental newline (e.g. \n\n\n vs \n\n between paragraphs); comparing
// raw strings would then show the description twice — once per member and once
// as the group's shared description.
function textKey(s: string | null): string {
  return s ? s.replace(/\s+/g, " ").trim() : "";
}

export function CitationLink({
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
  const title = citation.title || citation.url;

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
        <span class="citation-text-full">
          {citation.author && <>{citation.author}, </>}
          <span class="citation-text">{title}</span>
          {citation.work && <>, {citation.work}</>}
          {citation.publisher && <>, {citation.publisher}</>}
          {citation.date_published && <>, {formatDate(citation.date_published)}</>}
        </span>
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
            {title}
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

// The two endpoint nodes of an edge, rendered as "A–B" — used when a connection's
// far end is another edge (a relationship pointing at a relationship).
function RelationshipEnds({ edge, nodeMap }: { edge: Edge; nodeMap: Map<string, Node> }) {
  const a = nodeMap.get(edge.source);
  const b = nodeMap.get(edge.target);
  const label = (n: Node | undefined, fallback: string) =>
    n?.label ? <span dangerouslySetInnerHTML={{ __html: renderInlineMarkdown(n.label) }} /> : <span>{fallback}</span>;
  return (
    <>
      {label(a, edge.source)}
      {"–"}
      {label(b, edge.target)}
    </>
  );
}

// An edge's "Read more" markdown, shown under its description in the connections list.
function EdgeReadMore({ markdown }: { markdown: string }) {
  return (
    <div class="connection-read-more">
      <div class="connection-read-more-heading">Read more</div>
      <div class="connection-edge-description" dangerouslySetInnerHTML={{ __html: parseMarkdown(markdown) }} />
    </div>
  );
}

export function SidePanel({ node, data, onNodeSelect, onClose }: Props) {
  const panelRef = useRef<HTMLElement>(null);
  const [activeTooltipId, setActiveTooltipId] = useState<string | null>(null);

  useEffect(() => {
    panelRef.current?.focus();
    setActiveTooltipId(null);
  }, [node.id]);

  // Edges touching this node, collapsed into shared-label groups. A multi-arrow
  // (one relationship drawn to several nodes, e.g. x ↔ y and x ↔ z sharing one
  // label) is stored as a root edge plus members whose `label_via` points to it.
  // We render such a group as a single connection item listing every other node.
  //
  // A node also inherits the edges of its ancestor group nodes (reached via
  // `parents`, which may fan out to several groups): a relationship attached to
  // "Eric Trump and Donald Trump Jr."
  // shows on each member's panel, tagged with the group it comes from. The edge's
  // "self" endpoint is therefore the node itself or whichever ancestor group it
  // touches, and direction/other-node are computed relative to that endpoint.
  const edgeGroups = useMemo(() => {
    const nodeById = new Map(data.nodes.map((n) => [n.id, n]));
    const unknownIds = new Set(data.nodes.filter((n) => n.type === "unknown").map((n) => n.id));

    // Children index, used to expand a group into its non-group leaf members. A
    // node may belong to several groups, so it lands under each of its parents.
    const childrenOf = new Map<string, Node[]>();
    for (const n of data.nodes) {
      for (const p of n.parents) {
        const list = childrenOf.get(p);
        if (list) list.push(n);
        else childrenOf.set(p, [n]);
      }
    }
    // A group's leaf members, deduped (a diamond in the membership DAG can reach
    // the same leaf via two paths).
    const leavesOf = (groupId: string): Node[] => {
      const seen = new Map<string, Node>();
      const walk = (id: string) => {
        for (const n of childrenOf.get(id) ?? []) {
          if (n.type === "group") walk(n.id);
          else if (!seen.has(n.id)) seen.set(n.id, n);
        }
      };
      walk(groupId);
      return [...seen.values()];
    };

    // The node plus all its group ancestors — following every parent, since a node
    // may belong to multiple groups (a DAG, not a single chain). Value is the group
    // an edge is inherited from (null = the node's own edge); depth (BFS level) is a
    // sort key so nearer groups rank above farther ones.
    const provOf = new Map<string, Node | null>([[node.id, null]]);
    const depthOf = new Map<string, number>([[node.id, 0]]);
    let depth = 1;
    let frontier = node.parents;
    while (frontier.length) {
      const next: string[] = [];
      for (const id of frontier) {
        if (depthOf.has(id)) continue; // already reached at a shallower depth
        const anc = nodeById.get(id);
        if (!anc || anc.type !== "group") continue;
        depthOf.set(anc.id, depth);
        // A group whose only leaf member is this node contributes no inherited
        // edges: its relationships describe the group as a whole (e.g. a
        // collective ownership stake), so attributing them to the sole modeled
        // member would overstate that member's share. Still traverse upward —
        // a higher group may have other members to genuinely share edges with.
        const leaves = leavesOf(anc.id);
        if (!(leaves.length === 1 && leaves[0].id === node.id)) {
          provOf.set(anc.id, anc);
        }
        next.push(...anc.parents);
      }
      frontier = next;
      depth++;
    }

    // The endpoint of an edge that belongs to "us": the node itself if directly
    // involved, otherwise the ancestor group it touches.
    const selfOf = (e: Edge): string | null => {
      if (e.source === node.id || e.target === node.id) return node.id;
      if (provOf.has(e.source)) return e.source;
      if (provOf.has(e.target)) return e.target;
      return null;
    };
    const otherOf = (e: Edge) => (e.source === selfOf(e) ? e.target : e.source);

    // Inherited edges sort after the node's own; family is pulled to the top of
    // a node's own edges.
    const inheritRank = (e: Edge) => depthOf.get(selfOf(e)!) ?? 0;
    const familyRank = (e: Edge) => (e.category === "family" ? 0 : 1);
    // Legal & regulatory connections sink below every other category.
    const legalRank = (e: Edge) => (e.category === "legal" ? 1 : 0);
    // Direction relative to the self endpoint: incoming first, then outgoing.
    const dirRank = (e: Edge) => {
      if (e.directionality === "none") return 3;
      if (e.directionality === "bidirectional") return 2;
      return e.target === selfOf(e) ? 0 : 1; // incoming (0) before outgoing (1)
    };
    // Group order, following the filter panel order; uncategorized last.
    const groupRank = (e: Edge) => {
      const i = e.category ? ALL_EDGE_CATEGORIES.indexOf(e.category) : -1;
      return i === -1 ? ALL_EDGE_CATEGORIES.length : i;
    };
    const compare = (a: Edge, b: Edge) => {
      if (inheritRank(a) !== inheritRank(b)) return inheritRank(a) - inheritRank(b);
      if (familyRank(a) !== familyRank(b)) return familyRank(a) - familyRank(b);
      if (legalRank(a) !== legalRank(b)) return legalRank(a) - legalRank(b);
      if (dirRank(a) !== dirRank(b)) return dirRank(a) - dirRank(b);
      if (groupRank(a) !== groupRank(b)) return groupRank(a) - groupRank(b);
      const aUnknown = unknownIds.has(otherOf(a)) ? 0 : 1;
      const bUnknown = unknownIds.has(otherOf(b)) ? 0 : 1;
      if (aUnknown !== bUnknown) return aUnknown - bUnknown;
      return (a.date_end ? 1 : 0) - (b.date_end ? 1 : 0);
    };

    const touching = data.edges.filter((e) => selfOf(e) !== null);
    const ids = new Set(touching.map((e) => e.id));
    // The edge that owns the shared label is the group root; `label_via` chains to it.
    const rootOf = (e: Edge) => (e.label_via && ids.has(e.label_via) ? e.label_via : e.id);

    const groups = new Map<string, Edge[]>();
    for (const e of touching) {
      const key = rootOf(e);
      const members = groups.get(key);
      if (members) members.push(e);
      else groups.set(key, [e]);
    }

    const labelGroups = [...groups.entries()].map(([key, members]) => {
      members.sort(compare);
      const primary = members.find((m) => m.id === key) ?? members[0];
      return { primary, members };
    });

    // Second pass: separate label_via bundles that describe the same relationship
    // (same direction, label, category, description, dates and provenance) collapse
    // under one heading — e.g. two "co-founded by" arrow groups become a single list.
    const signature = (e: Edge) => {
      const self = selfOf(e);
      const isSource = e.source === self;
      const dirLabel = isSource ? (e.label_to ?? e.label) : (e.label_from ?? e.label);
      return JSON.stringify([
        dirLabel,
        e.directionality,
        isSource,
        e.category,
        textKey(e.description),
        textKey(e.read_more),
        e.date_start,
        e.date_end,
        e.date_note,
        self,
      ]);
    };
    const merged = new Map<string, { primary: Edge; members: Edge[] }>();
    for (const g of labelGroups) {
      const sig = signature(g.primary);
      const existing = merged.get(sig);
      if (existing) existing.members.push(...g.members);
      else merged.set(sig, { primary: g.primary, members: [...g.members] });
    }

    const list = [...merged.values()]
      .map((g) => {
        g.members.sort(compare);
        // For an inherited edge, the other people in the provenance group the
        // relationship is shared with (everyone but the node being viewed).
        const prov = provOf.get(selfOf(g.primary)!) ?? null;
        const sharedWith = prov ? leavesOf(prov.id).filter((n) => n.id !== node.id) : [];
        return { ...g, sharedWith };
      })
      .sort((a, b) => compare(a.primary, b.primary));

    return { list, selfOf };
  }, [data.edges, data.nodes, node.id, node.parents]);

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
  const edgeMap = useMemo(() => new Map(data.edges.map((e) => [e.id, e])), [data.edges]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") onClose();
  };

  const typeLabel = NODE_TYPES[node.type]?.label ?? node.type;

  function renderConnections() {
    return (
      <ul class="connections-list">
        {edgeGroups.list.map(({ primary, members, sharedWith }) => {
          const self = edgeGroups.selfOf(primary)!;
          const isSource = primary.source === self;
          const isBidirectional = primary.directionality === "bidirectional";
          const isOutgoing = primary.directionality !== "none" && isSource;
          const isIncoming = primary.directionality !== "none" && !isSource;
          const dirLabel = isSource ? (primary.label_to ?? primary.label) : (primary.label_from ?? primary.label);
          const arrow = isBidirectional ? "↔" : isOutgoing ? "→" : isIncoming ? "←" : null;
          const primaryOtherId = isSource ? primary.target : primary.source;
          const primaryUnknown = nodeMap.get(primaryOtherId)?.type === "unknown";
          // The primary carries the relationship's shared date range / description,
          // shown once below the node list. A member that differs (e.g. its own
          // start date) shows that inline under its own node instead.
          const primaryDateRange = formatDateRange(primary.date_start, primary.date_end, primary.date_note);

          // Merge citations across every member, keeping each source once.
          const seen = new Set<string>();
          const cits: { ec: EntityCitation; citation: Citation }[] = [];
          for (const m of members) {
            for (const c of edgeCitationsMap.get(m.id) ?? []) {
              if (seen.has(c.citation.id)) continue;
              seen.add(c.citation.id);
              cits.push(c);
            }
          }

          return (
            <li key={primary.id} class="connection-item">
              {sharedWith.length > 0 && (
                <div class="connection-via">
                  with{" "}
                  {sharedWith.map((p, i) => (
                    <span key={p.id}>
                      {i > 0 && (i === sharedWith.length - 1 ? (sharedWith.length > 2 ? ", and " : " and ") : ", ")}
                      <button class="connection-via-link" onClick={() => onNodeSelect(p.id)}>
                        <span dangerouslySetInnerHTML={{ __html: renderInlineMarkdown(p.label) }} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              {dirLabel && (
                <div class="connection-dir-label">
                  <span class="connection-dir-arrow">{primaryUnknown ? "?" : arrow}</span>
                  {dirLabel}
                </div>
              )}
              {members.map((m) => {
                const otherId = m.source === edgeGroups.selfOf(m) ? m.target : m.source;
                // The far end is normally a node, but may be another edge
                // (target_type 'edge') — a relationship pointing at a
                // relationship. Render that as a named, clickable relationship
                // resolving to one of the target edge's endpoint nodes.
                const relEdge = m.target_type === "edge" ? edgeMap.get(otherId) : undefined;
                const other = relEdge ? undefined : nodeMap.get(otherId);
                if (other?.type === "unknown") return null;
                const memberDateRange = formatDateRange(m.date_start, m.date_end, m.date_note);
                const showDate = memberDateRange && memberDateRange !== primaryDateRange;
                const showDesc = m.description && textKey(m.description) !== textKey(primary.description);
                const showReadMore = m.read_more && textKey(m.read_more) !== textKey(primary.read_more);
                return (
                  <div key={m.id} class="connection-member">
                    {relEdge ? (
                      <div class="connection-main">
                        <span class="connection-rel-square" aria-hidden="true">
                          ⇄
                        </span>
                        <button class="connection-node" onClick={() => onNodeSelect(relEdge.source)}>
                          {m.target_label ? (
                            <span dangerouslySetInnerHTML={{ __html: renderInlineMarkdown(m.target_label) }} />
                          ) : (
                            <>
                              the <RelationshipEnds edge={relEdge} nodeMap={nodeMap} /> relationship
                            </>
                          )}
                        </button>
                      </div>
                    ) : (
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
                    {showDate && <div class="connection-date-range">{memberDateRange}</div>}
                    {showDesc && (
                      <div
                        class="connection-edge-description"
                        dangerouslySetInnerHTML={{ __html: parseMarkdown(m.description!) }}
                      />
                    )}
                    {showReadMore && <EdgeReadMore markdown={m.read_more!} />}
                  </div>
                );
              })}
              {primaryDateRange && <div class="connection-date-range">{primaryDateRange}</div>}
              {primary.description && (
                <div
                  class="connection-edge-description"
                  dangerouslySetInnerHTML={{ __html: parseMarkdown(primary.description) }}
                />
              )}
              {primary.read_more && <EdgeReadMore markdown={primary.read_more} />}
              {cits.map(({ ec, citation }) => (
                <CitationLink
                  key={citation.id}
                  citation={citation}
                  quote={ec.quote}
                  tooltipId={`edge-${primary.id}-${citation.id}`}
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
                <span>{node.date_note && !node.date_end ? `${node.date_note} ` : ""}{formatDate(node.date_start)}</span>
              )}
              {node.date_end && (
                <span>{node.date_note ? `${node.date_note} ` : "Dissolved: "}{formatDate(node.date_end)}</span>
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

      {edgeGroups.list.length > 0 && <div class="panel-connections">{renderConnections()}</div>}
    </aside>
  );
}
