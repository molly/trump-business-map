import { useEffect, useRef, useMemo } from 'preact/hooks'
import { marked } from 'marked'
import type { Node, DiagramData, Citation, EntityCitation } from '../types'

interface Props {
  node: Node
  data: DiagramData
  onNodeSelect: (id: string | null) => void
  onClose: () => void
}

function parseMarkdown(text: string): string {
  return marked.parse(text, { async: false }) as string
}

const TYPE_LABELS: Record<string, string> = {
  person: 'Person',
  business: 'Business',
  intermediary: 'Intermediary Entity',
  group: 'Group',
}

function NodeChip({ type, imagePath }: { type: string; imagePath?: string | null }) {
  if (imagePath) {
    return (
      <span class="node-chip-slot" aria-hidden="true">
        <img src={imagePath} class="node-portrait-chip" alt="" />
      </span>
    )
  }
  return <span class={`node-type-square type-${type}`} aria-hidden="true" />
}

export function SidePanel({ node, data, onNodeSelect, onClose }: Props) {
  const panelRef = useRef<HTMLElement>(null)

  useEffect(() => {
    panelRef.current?.focus()
  }, [node.id])

  const edges = useMemo(
    () => data.edges.filter(e => e.source === node.id || e.target === node.id),
    [data.edges, node.id],
  )

  const outgoingEdges = useMemo(
    () => edges.filter(e => e.directionality !== 'none' && e.source === node.id),
    [edges, node.id],
  )

  const incomingEdges = useMemo(
    () => edges.filter(e => e.directionality !== 'none' && e.target === node.id),
    [edges, node.id],
  )

  const undirectedEdges = useMemo(
    () => edges.filter(e => e.directionality === 'none'),
    [edges],
  )

  const nodeCitations = useMemo(() => {
    const citationMap = new Map(data.citations.map(c => [c.id, c]))
    return data.entity_citations
      .filter(ec => ec.entity_type === 'node' && ec.entity_id === node.id)
      .map(ec => ({ ec, citation: citationMap.get(ec.citation_id) }))
      .filter((x): x is { ec: EntityCitation; citation: Citation } => x.citation !== undefined)
  }, [data.citations, data.entity_citations, node.id])

  const edgeCitationsMap = useMemo(() => {
    const citationMap = new Map(data.citations.map(c => [c.id, c]))
    const result = new Map<string, { ec: EntityCitation; citation: Citation }[]>()
    for (const ec of data.entity_citations) {
      if (ec.entity_type !== 'edge') continue
      const citation = citationMap.get(ec.citation_id)
      if (!citation) continue
      if (!result.has(ec.entity_id)) result.set(ec.entity_id, [])
      result.get(ec.entity_id)!.push({ ec, citation })
    }
    return result
  }, [data.citations, data.entity_citations])

  const nodeMap = useMemo(
    () => new Map(data.nodes.map(n => [n.id, n])),
    [data.nodes],
  )

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') onClose()
  }

  const typeLabel = TYPE_LABELS[node.type] ?? node.type

  function renderConnectionList(edgeList: typeof edges, isOutgoing: boolean | null) {
    return (
      <ul class="connections-list">
        {edgeList.map(edge => {
          const otherId = isOutgoing === false ? edge.source : edge.target
          const other = nodeMap.get(otherId)
          const cits = edgeCitationsMap.get(edge.id) ?? []
          return (
            <li key={edge.id} class="connection-item">
              <div class="connection-main">
                <NodeChip type={other?.type ?? 'business'} imagePath={other?.image_path} />
                <button
                  class="connection-node"
                  onClick={() => onNodeSelect(otherId)}
                >
                  {other?.label || otherId}
                </button>
              </div>
              {edge.label && (
                <div class="connection-edge-label">{edge.label}</div>
              )}
              {cits.map(({ citation }) =>
                citation.url ? (
                  <a
                    key={citation.id}
                    class="connection-citation"
                    href={citation.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <span class="citation-arrow">↗</span>
                    <span class="citation-text">{citation.title || citation.url}</span>
                  </a>
                ) : null,
              )}
            </li>
          )
        })}
      </ul>
    )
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
          <div
            class="panel-description"
            dangerouslySetInnerHTML={{ __html: parseMarkdown(node.description) }}
          />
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

        {undirectedEdges.length > 0 && (
          <section class="panel-section">
            <h3>CONNECTIONS</h3>
            {renderConnectionList(undirectedEdges, true)}
          </section>
        )}

        {outgoingEdges.length > 0 && (
          <section class="panel-section">
            <h3><span class="section-dir-arrow">→</span> OUTGOING</h3>
            {renderConnectionList(outgoingEdges, true)}
          </section>
        )}

        {incomingEdges.length > 0 && (
          <section class="panel-section">
            <h3><span class="section-dir-arrow">←</span> INCOMING</h3>
            {renderConnectionList(incomingEdges, false)}
          </section>
        )}

        {nodeCitations.length > 0 && (
          <section class="panel-section">
            <h3>SOURCES</h3>
            <ol class="citations-list">
              {nodeCitations.map(({ ec, citation }) => (
                <li key={ec.citation_id} class="citation-item">
                  {citation.url ? (
                    <a href={citation.url} target="_blank" rel="noopener noreferrer">
                      <span class="citation-arrow">↗</span>
                      <span class="citation-text">{citation.title || citation.url}</span>
                    </a>
                  ) : (
                    <span>{citation.title}</span>
                  )}
                  {(citation.author || citation.work || citation.publisher) && (
                    <div class="citation-meta">
                      {citation.author && <span>{citation.author}</span>}
                      {(citation.work || citation.publisher) && (
                        <em>{citation.work || citation.publisher}</em>
                      )}
                    </div>
                  )}
                  {citation.date_published && (
                    <div class="citation-date">{citation.date_published}</div>
                  )}
                  {citation.quote && (
                    <blockquote class="citation-quote">"{citation.quote}"</blockquote>
                  )}
                  {ec.context && <div class="citation-context">{ec.context}</div>}
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </aside>
  )
}
