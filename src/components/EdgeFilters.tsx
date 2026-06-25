import { useState } from "preact/hooks";
import { ALL_EDGE_CATEGORIES, EDGE_CATEGORIES, type EdgeCategory } from "../edgeCategories";

interface Props {
  enabled: Set<EdgeCategory>;
  counts: Record<EdgeCategory, number>;
  onToggle: (category: EdgeCategory) => void;
  onSetAll: (enabled: boolean) => void;
}

export function EdgeFilters({ enabled, counts, onToggle, onSetAll }: Props) {
  const [collapsed, setCollapsed] = useState(false);
  const allOn = ALL_EDGE_CATEGORIES.every((c) => enabled.has(c));

  return (
    <div class="edge-filters">
      <div class="edge-filters-header">
        <button
          class="edge-filters-toggle"
          aria-expanded={!collapsed}
          onClick={() => setCollapsed((c) => !c)}
        >
          <span class="edge-filters-caret">{collapsed ? "▸" : "▾"}</span>
          Connections
        </button>
        {!collapsed && (
          <button class="edge-filters-all" onClick={() => onSetAll(!allOn)}>
            {allOn ? "None" : "All"}
          </button>
        )}
      </div>

      {!collapsed && (
        <ul class="edge-filters-list">
          {ALL_EDGE_CATEGORIES.map((cat) => (
            <li key={cat}>
              <label class="edge-filter-item" title={EDGE_CATEGORIES[cat].description}>
                <input
                  type="checkbox"
                  checked={enabled.has(cat)}
                  onChange={() => onToggle(cat)}
                />
                <span class="edge-filter-label">{EDGE_CATEGORIES[cat].label}</span>
                <span class="edge-filter-count">{counts[cat] ?? 0}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
