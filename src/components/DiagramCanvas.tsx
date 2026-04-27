import { useEffect, useRef, memo } from 'preact/compat'
import svgPanZoom from 'svg-pan-zoom'
import type { PortraitNode } from '../types'

interface Props {
  svgContent: string
  selectedNodeId: string | null
  searchMatches: string[]
  portraitNodes: PortraitNode[]
  nodeIds: Set<string>
  onNodeClick: (id: string | null) => void
  onRegisterPanTo: (fn: (id: string) => void) => void
}

export const DiagramCanvas = memo(function DiagramCanvas({
  svgContent,
  selectedNodeId,
  searchMatches,
  portraitNodes,
  nodeIds,
  onNodeClick,
  onRegisterPanTo,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const portraitLayerRef = useRef<HTMLDivElement>(null)
  const panZoomRef = useRef<ReturnType<typeof svgPanZoom> | null>(null)
  // Map from nodeId → portrait overlay div
  const portraitDivs = useRef<Map<string, HTMLDivElement>>(new Map())

  // ── Update portrait overlay positions ──────────────────────────────────────
  const updatePortraits = () => {
    const container = containerRef.current
    if (!container) return
    const containerRect = container.getBoundingClientRect()

    for (const [nodeId, div] of portraitDivs.current) {
      const svgEl = container.querySelector(`[id="${CSS.escape(nodeId)}"]`)
      if (!svgEl) continue
      const r = svgEl.getBoundingClientRect()
      div.style.left   = `${r.left   - containerRect.left}px`
      div.style.top    = `${r.top    - containerRect.top}px`
      div.style.width  = `${r.width}px`
      div.style.height = `${r.height}px`
    }
  }

  // ── Inject SVG + init pan-zoom ──────────────────────────────────────────────
  useEffect(() => {
    const container = containerRef.current
    if (!svgContent || !container) return

    container.innerHTML = svgContent
    const svgEl = container.querySelector('svg')
    if (!svgEl) return

    // Remove fixed dimensions so the SVG fills the container
    svgEl.removeAttribute('width')
    svgEl.removeAttribute('height')

    panZoomRef.current?.destroy()
    panZoomRef.current = svgPanZoom(svgEl, {
      zoomEnabled: true,
      controlIconsEnabled: false,
      fit: true,
      center: true,
      minZoom: 0.08,
      maxZoom: 12,
      zoomScaleSensitivity: 0.3,
      onPan: updatePortraits,
      onZoom: updatePortraits,
    })

    // Register pan-to-node for the search bar
    onRegisterPanTo((id: string) => {
      const el = container.querySelector(`[id="${CSS.escape(id)}"]`) as SVGGraphicsElement | null
      if (!el || !panZoomRef.current) return
      const bbox = el.getBBox()
      const cx = bbox.x + bbox.width / 2
      const cy = bbox.y + bbox.height / 2
      const sizes = panZoomRef.current.getSizes()
      const { width: vw, height: vh } = sizes

      // Aim for node ~1/3 of viewport width
      const targetZoom = Math.min(
        2,
        Math.max(0.5, Math.min(vw / (bbox.width * 3), vh / (bbox.height * 3))),
      )
      panZoomRef.current.zoom(targetZoom)
      const newRealZoom = panZoomRef.current.getSizes().realZoom
      panZoomRef.current.pan({
        x: vw / 2 - cx * newRealZoom,
        y: vh / 2 - cy * newRealZoom,
      })
      updatePortraits()
    })

    // Initial portrait positions (after browser has painted)
    requestAnimationFrame(updatePortraits)

    return () => {
      panZoomRef.current?.destroy()
      panZoomRef.current = null
    }
  }, [svgContent]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Rebuild portrait overlay divs whenever portraitNodes changes ───────────
  useEffect(() => {
    const layer = portraitLayerRef.current
    if (!layer) return

    // Clear previous
    layer.innerHTML = ''
    portraitDivs.current.clear()

    for (const node of portraitNodes) {
      const wrapper = document.createElement('div')
      wrapper.className = 'portrait-overlay'

      const img = document.createElement('img')
      img.src = node.image_path
      img.alt = node.label
      img.draggable = false
      wrapper.appendChild(img)

      layer.appendChild(wrapper)
      portraitDivs.current.set(node.id, wrapper)
    }

    // If SVG is already loaded, compute positions
    if (svgContent) requestAnimationFrame(updatePortraits)
  }, [portraitNodes, svgContent]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Resize observer: keep pan-zoom and portraits in sync ───────────────────
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const ro = new ResizeObserver(() => {
      panZoomRef.current?.resize()
      updatePortraits()
    })
    ro.observe(container)
    return () => ro.disconnect()
  }, [])

  // ── Click handling ─────────────────────────────────────────────────────────
  useEffect(() => {
    const container = containerRef.current
    if (!container || !svgContent) return

    const onClick = (e: MouseEvent) => {
      let el: Element | null = e.target as Element
      while (el && el !== container) {
        const id = (el as HTMLElement).id
        if (id && nodeIds.has(id)) {
          onNodeClick(id)
          return
        }
        el = el.parentElement
      }
      onNodeClick(null)
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== ' ') return
      const id = (e.target as HTMLElement).id
      if (id && nodeIds.has(id)) {
        onNodeClick(id)
        e.preventDefault()
      }
    }

    container.addEventListener('click', onClick)
    container.addEventListener('keydown', onKeyDown)
    return () => {
      container.removeEventListener('click', onClick)
      container.removeEventListener('keydown', onKeyDown)
    }
  }, [svgContent, nodeIds, onNodeClick])

  // ── Highlights ─────────────────────────────────────────────────────────────
  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    container.querySelectorAll('.node-selected, .node-search-match').forEach(el => {
      el.classList.remove('node-selected', 'node-search-match')
    })

    if (selectedNodeId) {
      container.querySelector(`[id="${CSS.escape(selectedNodeId)}"]`)
        ?.classList.add('node-selected')
    }

    for (const id of searchMatches) {
      container.querySelector(`[id="${CSS.escape(id)}"]`)
        ?.classList.add('node-search-match')
    }
  }, [selectedNodeId, searchMatches])

  return (
    <div class="diagram-wrapper">
      <div ref={containerRef} class="diagram-container" />
      <div
        ref={portraitLayerRef}
        class="portrait-layer"
        aria-hidden="true"
      />
    </div>
  )
})
