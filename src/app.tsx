import { useState, useEffect, useCallback, useRef, useMemo } from 'preact/hooks'
import type { DiagramData, EdgeLabel, LabelNode, PortraitNode } from './types'
import { DiagramCanvas } from './components/DiagramCanvas'
import { SidePanel } from './components/SidePanel'
import { SearchBar } from './components/SearchBar'
import './app.css'

export function App() {
  const [data, setData] = useState<DiagramData | null>(null)
  const [svgContent, setSvgContent] = useState('')
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [searchMatches, setSearchMatches] = useState<string[]>([])

  // Ref to the pan-to-node function exposed by DiagramCanvas
  const panToRef = useRef<((id: string) => void) | null>(null)
  const registerPanTo = useCallback((fn: (id: string) => void) => {
    panToRef.current = fn
  }, [])

  useEffect(() => {
    Promise.all([
      fetch('/data.json').then(r => r.json()),
      fetch('/diagram.svg').then(r => r.text()),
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
    .filter(n => n.label != null)
    .map(n => ({ id: n.id, label: n.label, type: n.type }))

  const edgeLabels: EdgeLabel[] = (data?.edges ?? []).map(e => ({
    id: e.id,
    source: e.source,
    target: e.target,
    label: e.label,
    label_x: e.label_x,
    label_y: e.label_y,
  }))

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
          nodeIds={nodeIds}
          onNodeClick={handleNodeSelect}
          onRegisterPanTo={registerPanTo}
        />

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
