import { useEffect, useRef, useMemo } from 'preact/hooks'
import { marked } from 'marked'
import type { Node, DiagramData } from '../types'

interface Props {
  node: Node
  data: DiagramData
  onNodeSelect: (id: string | null) => void
  onClose: () => void
}

function parseMarkdown(text: string): string {
  return marked.parse(text, { async: false }) as string
}

function edgeArrow(directionality: string, isSource: boolean): string {
  if (directionality === 'bidirectional') return '↔'
  if (directionality === 'none') return '—'
  return isSource ? '→' : '←'
}

export function SidePanel({ node, data, onNodeSelect, onClose }: Props) {
  const panelRef = useRef<HTMLElement>(null)

  // Focus panel when node changes so keyboard users can interact
  useEffect(() => {
    panelRef.current?.focus()
  }, [node.id])

  const edges = useMemo(
    () => data.edges.filter(e => e.source === node.id || e.target === node.id),
    [data.edges, node.id],
  )

  const citations = useMemo(() => {
    const citationMap = new Map(data.citations.map(c => [c.id, c]))
    return data.entity_citations
      .filter(ec => ec.entity_type === 'node' && ec.entity_id === node.id)
      .map(ec => ({ ec, citation: citationMap.get(ec.citation_id) }))
      .filter((x): x is { ec: typeof x.ec; citation: NonNullable<typeof x.citation> } =>
        x.citation !== undefined,
      )
  }, [data.citations, data.entity_citations, node.id])

  const nodeMap = useMemo(
    () => new Map(data.nodes.map(n => [n.id, n])),
    [data.nodes],
  )

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') onClose()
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
      <button class="panel-close" onClick={onClose} aria-label="Close panel">
        ×
      </button>

      <div class="panel-content">
        <div class="panel-header">
          <h2>{node.label || node.id}</h2>
          <span class={`type-badge type-${node.type}`}>{node.type}</span>
        </div>

        {node.description && (
          <div
            class="panel-description"
            dangerouslySetInnerHTML={{ __html: parseMarkdown(node.description) }}
          />
        )}

        {(node.date_founded || node.date_dissolved || node.url) && (
          <div class="panel-meta">
            {node.date_founded && (
              <span>Founded: {node.date_founded}</span>
            )}
            {node.date_dissolved && (
              <span>Dissolved: {node.date_dissolved}</span>
            )}
            {node.url && (
              <a href={node.url} target="_blank" rel="noopener noreferrer">
                Official website ↗
              </a>
            )}
          </div>
        )}

        {edges.length > 0 && (
          <section class="panel-section">
            <h3>Connections</h3>
            <ul class="connections-list">
              {edges.map(edge => {
                const isSource = edge.source === node.id
                const otherId = isSource ? edge.target : edge.source
                const other = nodeMap.get(otherId)
                const arrow = edgeArrow(edge.directionality, isSource)
                return (
                  <li key={edge.id} class="connection-item">
                    <span class="connection-arrow">{arrow}</span>
                    <button
                      class="connection-node"
                      onClick={() => onNodeSelect(otherId)}
                    >
                      {other?.label || otherId}
                    </button>
                    {edge.label && (
                      <span class="connection-label">{edge.label}</span>
                    )}
                    {edge.date_start && (
                      <span class="connection-date">
                        {edge.date_start}
                        {edge.date_end ? ` – ${edge.date_end}` : ''}
                        {edge.date_note ? ` (${edge.date_note})` : ''}
                      </span>
                    )}
                  </li>
                )
              })}
            </ul>
          </section>
        )}

        {citations.length > 0 && (
          <section class="panel-section">
            <h3>Sources</h3>
            <ol class="citations-list">
              {citations.map(({ ec, citation }) => (
                <li key={ec.citation_id} class="citation-item">
                  {citation.url ? (
                    <a href={citation.url} target="_blank" rel="noopener noreferrer">
                      {citation.title || citation.url}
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
                  {ec.context && (
                    <div class="citation-context">{ec.context}</div>
                  )}
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </aside>
  )
}
