import { useState, useEffect, useRef } from 'preact/hooks'
import { renderInlineMarkdown } from '../markdown'
import { NODE_TYPES } from '../nodeTypes'
import type { Node } from '../types'

interface Props {
  nodes: Node[]
  onSelect: (id: string) => void
  onSearch: (query: string, matchIds: string[]) => void
}

export function SearchBar({ nodes, onSelect, onSearch }: Props) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const results = query.length >= 2
    ? nodes
        .filter(n => n.label?.toLowerCase().includes(query.toLowerCase()))
        .slice(0, 10)
    : []

  // Sync highlight matches whenever query changes
  useEffect(() => {
    const matchIds = query.length >= 2
      ? nodes
          .filter(n => n.label?.toLowerCase().includes(query.toLowerCase()))
          .map(n => n.id)
      : []
    onSearch(query, matchIds)
  }, [query]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleSelect = (id: string) => {
    onSelect(id)
    setQuery('')
    setOpen(false)
  }

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      setQuery('')
      setOpen(false)
      inputRef.current?.blur()
    }
  }

  return (
    <div class="search-container">
      <input
        ref={inputRef}
        type="search"
        class="search-input"
        placeholder="Search entities…"
        value={query}
        onInput={(e) => {
          setQuery((e.target as HTMLInputElement).value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={handleKeyDown}
        aria-label="Search entities"
        aria-expanded={open && results.length > 0}
        aria-haspopup="listbox"
        role="combobox"
        aria-autocomplete="list"
        autocomplete="off"
      />

      {open && results.length > 0 && (
        <ul class="search-dropdown" role="listbox">
          {results.map(node => (
            <li
              key={node.id}
              role="option"
              class="search-result"
              onMouseDown={() => handleSelect(node.id)}
            >
              <span class="result-label" dangerouslySetInnerHTML={{ __html: renderInlineMarkdown(node.label) }} />
              <span
                class="result-type"
                style={`background:${NODE_TYPES[node.type]?.color};color:${NODE_TYPES[node.type]?.textColor}`}
              >
                {NODE_TYPES[node.type]?.label ?? node.type}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
