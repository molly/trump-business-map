import { useState, useEffect, useCallback, useRef, useMemo } from 'preact/hooks'
import type { DiagramData, EdgeLabel, LabelNode, PortraitNode } from './types'
import { ALL_EDGE_CATEGORIES, type EdgeCategory } from './edgeCategories'
import { DiagramCanvas } from './components/DiagramCanvas'
import { SidePanel } from './components/SidePanel'
import { SearchBar } from './components/SearchBar'
import { EdgeFilters } from './components/EdgeFilters'
import './app.css'

export function App() {
  const [data, setData] = useState<DiagramData | null>(null)
  const [svgContent, setSvgContent] = useState('')
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [searchMatches, setSearchMatches] = useState<string[]>([])
  const [enabledCategories, setEnabledCategories] = useState<Set<EdgeCategory>>(
    () => new Set(ALL_EDGE_CATEGORIES.filter(c => c !== 'family')),
  )

  // Ref to the pan-to-node function exposed by DiagramCanvas
  const panToRef = useRef<((id: string) => void) | null>(null)
  const registerPanTo = useCallback((fn: (id: string) => void) => {
    panToRef.current = fn
  }, [])

  useEffect(() => {
    Promise.all([
      fetch('data.json').then(r => r.json()),
      fetch('diagram.svg').then(r => r.text()),
    ]).then(([d, svg]) => {
      setData(d)
      setSvgContent(svg)
    })
  }, [])

  const selectedNode = data?.nodes.find(n => n.id === selectedNodeId) ?? null

  const nodeIds = useMemo(() => new Set((data?.nodes ?? []).map(n => n.id)), [data])

  const portraitNodes: PortraitNode[] = (data?.nodes ?? [])
    .filter((n): n is typeof n & { image_path: string } => Boolean(n.image_path))
    .map(n => ({ id: n.id, label: n.label, image_path: n.image_path! }))

  const labelNodes: LabelNode[] = (data?.nodes ?? [])
    .filter(n => n.label != null && !n.hide_label)
    .map(n => ({ id: n.id, label: n.label, type: n.type }))

  const edgeLabels: EdgeLabel[] = (data?.edges ?? []).map(e => ({
    id: e.id,
    source: e.source,
    target: e.target,
    label: e.label,
    label_x: e.label_x,
    label_y: e.label_y,
    category: e.category,
    label_via: e.label_via,
  }))

  const categoryCounts = useMemo(() => {
    const counts = Object.fromEntries(ALL_EDGE_CATEGORIES.map(c => [c, 0])) as Record<EdgeCategory, number>
    for (const e of data?.edges ?? []) {
      if (e.category && e.category in counts) counts[e.category]++
    }
    return counts
  }, [data])

  const handleNodeSelect = useCallback((id: string | null) => {
    setSelectedNodeId(id)
  }, [])

  const handleSearchSelect = useCallback((id: string) => {
    setSelectedNodeId(id)
    panToRef.current?.(id)
  }, [])

  const handleSearch = useCallback((_query: string, matches: string[]) => {
    setSearchMatches(matches)
  }, [])

  const handleToggleCategory = useCallback((category: EdgeCategory) => {
    setEnabledCategories(prev => {
      const next = new Set(prev)
      if (next.has(category)) next.delete(category)
      else next.add(category)
      return next
    })
  }, [])

  const handleSetAllCategories = useCallback((enabled: boolean) => {
    setEnabledCategories(enabled ? new Set(ALL_EDGE_CATEGORIES) : new Set())
  }, [])

  return (
    <div class="app">
      <header class="topbar">
        <h1 class="topbar-title">Trump Family Crypto</h1>
        {data && (
          <SearchBar
            nodes={data.nodes}
            onSelect={handleSearchSelect}
            onSearch={handleSearch}
          />
        )}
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

        <div class="legend" aria-label="Legend">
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
      </main>
    </div>
  )
}
