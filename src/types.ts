import type { NodeType } from './nodeTypes'
import type { EdgeCategory } from './edgeCategories'
export type { NodeType }

export interface Node {
  id: string
  label: string
  type: NodeType
  parent: string | null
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
}

export interface Edge {
  id: string
  source: string
  target: string
  label: string | null
  label_to: string | null
  label_from: string | null
  description: string | null
  directionality: 'forward' | 'bidirectional' | 'none'
  date_start: string | null
  date_end: string | null
  date_note: string | null
  label_x: number | null
  label_y: number | null
  category: EdgeCategory | null
}

export interface EdgeLabel {
  id: string
  source: string
  target: string
  label: string | null
  label_x: number | null
  label_y: number | null
  category: EdgeCategory | null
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
  date_accessed: string | null
  archive_url: string | null
  archive_date: string | null
}

export interface EntityCitation {
  citation_id: string
  entity_type: 'node' | 'edge'
  entity_id: string
  context: string | null
}

export interface DiagramData {
  nodes: Node[]
  edges: Edge[]
  citations: Citation[]
  entity_citations: EntityCitation[]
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
}
