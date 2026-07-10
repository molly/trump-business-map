export type EdgeCategory = "family" | "control" | "deals" | "holdings" | "legal" | "political";

export interface EdgeCategoryConfig {
  label: string;
  description: string;
}

// Order here is the order shown in the filter panel.
export const EDGE_CATEGORIES: Record<EdgeCategory, EdgeCategoryConfig> = {
  control: {
    label: "Ownership & governance",
    description: "Corporate relationships: who and what controls various entities.",
  },
  deals: { label: "Deals", description: "Issuance, operation, money flows, licensing, and partnerships." },
  holdings: { label: "Holdings", description: "Treasuries and token ownership." },
  legal: { label: "Legal & regulatory", description: "Legal and regulatory actions and outcomes." },
  political: { label: "Political", description: "Political appointments and contributions." },
  family: { label: "Family", description: "Familial relationships between people." },
};

export const ALL_EDGE_CATEGORIES = Object.keys(EDGE_CATEGORIES) as EdgeCategory[];
