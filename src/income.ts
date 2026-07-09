import type { IncomeItem } from "./types";

// A range of dollars. An exact figure has low === high. Summing several items
// adds lows and highs independently, so any bracketed item keeps the sum a range.
export interface AmountRange {
  low: number;
  high: number;
  isRange: boolean;
}

// Normalize one item's low/high into a range. `amount_high` NULL (or equal) = exact.
export function itemRange(item: Pick<IncomeItem, "amount_low" | "amount_high">): AmountRange {
  const low = item.amount_low ?? 0;
  const high = item.amount_high ?? low;
  return { low, high, isRange: high !== low };
}

export function sumRanges(ranges: AmountRange[]): AmountRange {
  const low = ranges.reduce((s, r) => s + r.low, 0);
  const high = ranges.reduce((s, r) => s + r.high, 0);
  return { low, high, isRange: high !== low };
}

// Compact USD, e.g. $1.37B, $57.4M, $8.2M, $100K, $950. Billions carry two
// decimals for resolution, smaller tiers one. Trailing zeros dropped.
export function formatDollars(n: number): string {
  const abs = Math.abs(n);
  const trim = (x: number, dp: number) => String(Math.round(x * 10 ** dp) / 10 ** dp);
  if (abs >= 1_000_000_000) return `$${trim(n / 1_000_000_000, 2)}B`;
  if (abs >= 1_000_000) return `$${trim(n / 1_000_000, 1)}M`;
  if (abs >= 1_000) return `$${trim(n / 1_000, 1)}K`;
  return `$${Math.round(n)}`;
}

// A range renders as "$50K–$100K"; an exact figure as a single "$8.2M". A range
// whose bounds round to the same compact figure collapses to that single figure.
export function formatRange(range: AmountRange): string {
  const low = formatDollars(range.low);
  if (!range.isRange) return low;
  const high = formatDollars(range.high);
  return low === high ? low : `${low}–${high}`;
}

// Display amount for one line item: an explicit `amount_label` wins, else the
// item's own low/high formatted.
export function formatIncomeAmount(item: Pick<IncomeItem, "amount_low" | "amount_high" | "amount_label">): string {
  if (item.amount_label) return item.amount_label;
  if (item.amount_low == null) return "";
  return formatRange(itemRange(item));
}

// What an income figure renders on: a node's bounding box, or an edge's midpoint.
export interface IncomeTarget {
  type: "node" | "edge";
  id: string;
}

// One charcoal badge drawn on the map. `source` badges sit on each target (a node
// or an edge) showing that target's per-line-item sum; the single `total` badge
// sits on the filer node and carries a suffix ("total") to read as a sum.
export interface IncomeBadge {
  target: IncomeTarget;
  label: string;
  suffix?: string;
  // Short second line under the amount, from the target's first line item.
  badgeLabel?: string;
  kind: "source" | "total";
}
