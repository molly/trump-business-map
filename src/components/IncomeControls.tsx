import type { IncomeSnapshot } from "../types";

interface Props {
  on: boolean;
  onToggle: (on: boolean) => void;
  snapshot: IncomeSnapshot | null;
  filerName?: string | null;
}

// Structure / + Income segmented toggle plus the charcoal "as of" snapshot stamp.
// The stamp is what stops a one-time disclosure figure from reading as an ongoing
// flow, so it only appears while the income overlay is on.
export function IncomeControls({ on, onToggle, snapshot, filerName }: Props) {
  const stampLabel = filerName ? `Income to ${filerName} · as of` : "Snapshot · as of";
  return (
    <div class="income-controls">
      <div class="income-seg" role="group" aria-label="Map layer">
        <button
          class={on ? "" : "active"}
          aria-pressed={!on}
          onClick={() => onToggle(false)}
        >
          Structure
        </button>
        <button
          class={on ? "active" : ""}
          aria-pressed={on}
          onClick={() => onToggle(true)}
        >
          + Income
        </button>
      </div>

      {on && snapshot?.as_of && (
        <div class="income-stamp" role="note">
          <span class="income-stamp-clock" aria-hidden="true" />
          <span class="income-stamp-text">
            <span class="income-stamp-a">{stampLabel}</span>
            <span class="income-stamp-b">{snapshot.as_of}</span>
          </span>
        </div>
      )}
    </div>
  );
}
