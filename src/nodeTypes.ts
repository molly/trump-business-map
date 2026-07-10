export type NodeType =
  | "person"
  | "business"
  | "intermediary"
  | "external"
  | "holding"
  | "agency"
  | "political"
  | "group"
  | "generic-group"
  | "product"
  | "unknown";

export interface NodeTypeConfig {
  label: string;
  color: string;
  textColor: string;
  labelStyle: "person" | "group" | "entity";
}

export const NODE_TYPES: Record<NodeType, NodeTypeConfig> = {
  person: { label: "Person", color: "#ced4db", textColor: "#374151", labelStyle: "person" },
  business: { label: "Business", color: "#9be7a2", textColor: "#166534", labelStyle: "entity" },
  intermediary: { label: "Intermediary Entity", color: "#e4fae3", textColor: "#166534", labelStyle: "entity" },
  group: { label: "Group", color: "#d1d5db", textColor: "#374151", labelStyle: "group" },
  "generic-group": { label: "Group", color: "#e5e7eb", textColor: "#374151", labelStyle: "entity" },
  product: { label: "Product", color: "#cfe4ff", textColor: "#1e40af", labelStyle: "entity" },
  unknown: { label: "Unknown", color: "#ced4db", textColor: "#374151", labelStyle: "person" },
  external: { label: "External company", color: "#ffd9d9", textColor: "#374151", labelStyle: "entity" },
  holding: { label: "Holding", color: "#ffdda6", textColor: "#374151", labelStyle: "entity" },
  // Label lives in the logo art; not drawn on the map (see injectSvgLabels), only
  // exposed as the node's accessible name and shown in the side panel / legend.
  agency: { label: "Agency", color: "#d8dee9", textColor: "#374151", labelStyle: "entity" },
  political: { label: "Political", color: "#ffd6f5", textColor: "#9d174d", labelStyle: "entity" },
};
