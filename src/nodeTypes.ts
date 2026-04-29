export type NodeType = 'person' | 'business' | 'intermediary' | 'group' | 'generic-group'

export interface NodeTypeConfig {
  label: string
  color: string
  textColor: string
  labelStyle: 'person' | 'group' | 'entity'
}

export const NODE_TYPES: Record<NodeType, NodeTypeConfig> = {
  person:          { label: 'Person',              color: '#ced4db', textColor: '#374151', labelStyle: 'person' },
  business:        { label: 'Business',            color: '#9be7a2', textColor: '#166534', labelStyle: 'entity' },
  intermediary:    { label: 'Intermediary Entity', color: '#e4fae3', textColor: '#166534', labelStyle: 'entity' },
  group:           { label: 'Group',               color: '#d1d5db', textColor: '#374151', labelStyle: 'group'  },
  'generic-group': { label: 'Group',               color: '#e5e7eb', textColor: '#374151', labelStyle: 'entity' },
}
