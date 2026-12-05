import type { NodeType } from './nodeTypes'
import type { EdgeCategory } from './edgeCategories'
export type { NodeType }

export interface Node {
  id: string
  label: string
  type: NodeType
  parents: string[]
  description: string | null
  url: string | null
  image_path: string | null
  image_credit: string | null
  image_credit_url: string | null
  image_license: string | null
  date_start: string | null
  date_end: string | null
  date_note: string | null
  notes: string | null
  read_more: string | null
  hide_label: number
  label_x: number | null
  label_y: number | null
}

export interface Edge {
  id: string
  source: string
  // A target is normally another node, but may be another edge (target_type
  // 'edge'): a relationship that points at a relationship. `target` then holds
  // an edge id and the SidePanel renders the other end as a named relationship.
  target: string
  target_type: 'node' | 'edge'
  // Sidebar text for the far end when target_type is 'edge'; falls back to the
  // target edge's endpoint names when null.
  target_label: string | null
  label: string | null
  label_to: string | null
  label_from: string | null
  description: string | null
  read_more: string | null
  directionality: 'forward' | 'bidirectional' | 'none'
  date_start: string | null
  date_end: string | null
  date_note: string | null
  label_x: number | null
  label_y: number | null
  category: EdgeCategory | null
  // For an edge whose label is drawn by another edge (shared label), the id of
  // that other edge. Highlighting either edge lights the shared label.
  label_via: string | null
}

export interface EdgeLabel {
  id: string
  source: string
  target: string
  label: string | null
  label_x: number | null
  label_y: number | null
  category: EdgeCategory | null
  label_via: string | null
}

export interface Citation {
  id: string
  url: string
  title: string | null
  author: string | null
  work: string | null
  publisher: string | null
  date_published: string | null
  quote: string | null
  notes: string | null
  date_accessed: string | null
  archive_url: string | null
  archive_date: string | null
}

export interface EntityCitation {
  citation_id: string
  entity_type: 'node' | 'edge' | 'income'
  entity_id: string
  context: string | null
  // A quote specific to this use of the citation; overrides the shared
  // citation-level quote when set.
  quote: string | null
}

export interface IncomeSnapshot {
  id: string
  filer_id: string
  title: string | null
  doc_label: string | null
  doc_link: string | null
  doc_date: string | null
  as_of: string | null
  caveat: string | null
}

export interface IncomeItem {
  id: string
  snapshot_id: string
  // Exactly one of node_id / edge_id is set: the target the badge renders on.
  node_id: string | null
  edge_id: string | null
  amount_low: number | null
  amount_high: number | null
  amount_label: string | null
  source_label: string | null
  // Short second line shown under the amount on the map badge.
  badge_label: string | null
  sort_order: number | null
}

export interface DiagramData {
  nodes: Node[]
  edges: Edge[]
  citations: Citation[]
  entity_citations: EntityCitation[]
  income_snapshots: IncomeSnapshot[]
  income_items: IncomeItem[]
}

export interface PortraitNode {
  id: string
  label: string
  image_path: string
}

export interface LabelNode {
  id: string
  label: string
  type: NodeType
  label_x: number | null
  label_y: number | null
}
