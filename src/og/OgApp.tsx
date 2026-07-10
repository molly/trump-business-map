import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { DiagramCanvas } from "../components/DiagramCanvas";
import { ALL_EDGE_CATEGORIES } from "../edgeCategories";
import type { DiagramData, EdgeLabel, LabelNode, PortraitNode } from "../types";
import { OgCard } from "./OgCard";

// The cluster the map frames behind the card: the $TRUMP memecoin ownership chain.
// Padding leaves neighbours peeking in; the positive X offset pushes the cluster to
// the right so it clears the overlay card. Tune these to reframe.
const FEATURE_NODE_IDS = ["cic-digital-llc", "fight-fight-fight-llc", "trump-memecoin"];
const INITIAL_VIEW = { nodeIds: FEATURE_NODE_IDS, padding: 1.3, offsetXFrac: 0.18, offsetYFrac: 0 };

// Same default view as the live app: everything except the always-on family edges.
const ENABLED_CATEGORIES = new Set(ALL_EDGE_CATEGORIES.filter((c) => c !== "family"));

// Signal scripts/og.mjs that the map has framed and all portraits have loaded.
declare global {
  interface Window {
    __OG_READY__?: boolean;
  }
}

export function OgApp() {
  const [data, setData] = useState<DiagramData | null>(null);
  const [svgContent, setSvgContent] = useState("");
  const panToRef = useRef<((id: string) => void) | null>(null);
  const registerPanTo = useCallback((fn: (id: string) => void) => {
    panToRef.current = fn;
  }, []);

  useEffect(() => {
    Promise.all([fetch("data.json").then((r) => r.json()), fetch("diagram.svg").then((r) => r.text())]).then(
      ([d, svg]) => {
        setData(d);
        setSvgContent(svg);
      },
    );
  }, []);

  const nodeIds = useMemo(() => new Set((data?.nodes ?? []).map((n) => n.id)), [data]);

  const portraitNodes: PortraitNode[] = useMemo(
    () =>
      (data?.nodes ?? [])
        .filter((n): n is typeof n & { image_path: string } => Boolean(n.image_path))
        .map((n) => ({ id: n.id, label: n.label, image_path: n.image_path! })),
    [data],
  );

  const labelNodes: LabelNode[] = useMemo(
    () =>
      (data?.nodes ?? [])
        .filter((n) => n.label != null && !n.hide_label)
        .map((n) => ({ id: n.id, label: n.label, type: n.type, label_x: n.label_x, label_y: n.label_y })),
    [data],
  );

  const edgeLabels: EdgeLabel[] = useMemo(
    () =>
      (data?.edges ?? []).map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        label: e.label,
        label_x: e.label_x,
        label_y: e.label_y,
        category: e.category,
        label_via: e.label_via,
      })),
    [data],
  );

  // Once the map is framed and portraits are laid out + loaded, flip the ready flag.
  useEffect(() => {
    if (!data || !svgContent) return;
    let cancelled = false;
    (async () => {
      // Fonts must be swapped in before we screenshot, else labels render in a
      // fallback face.
      await document.fonts.ready;
      // Two frames for the fit + portrait positioning to settle.
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const imgs = Array.from(document.querySelectorAll<HTMLImageElement>(".portrait-layer img"));
      await Promise.all(
        imgs.map((img) =>
          img.complete && img.naturalWidth
            ? Promise.resolve()
            : new Promise<void>((res) => {
                img.addEventListener("load", () => res(), { once: true });
                img.addEventListener("error", () => res(), { once: true });
              }),
        ),
      );
      await new Promise((r) => setTimeout(r, 350));
      if (!cancelled) window.__OG_READY__ = true;
    })();
    return () => {
      cancelled = true;
    };
  }, [data, svgContent]);

  return (
    <div class="og-root">
      <div class="og-map">
        <DiagramCanvas
          svgContent={svgContent}
          selectedNodeId={null}
          searchMatches={[]}
          portraitNodes={portraitNodes}
          labelNodes={labelNodes}
          edgeLabels={edgeLabels}
          enabledCategories={ENABLED_CATEGORIES}
          nodeIds={nodeIds}
          incomeBadges={[]}
          incomeOn={false}
          spotlightTarget={null}
          onNodeClick={() => {}}
          onRegisterPanTo={registerPanTo}
          initialView={INITIAL_VIEW}
        />
      </div>
      <div class="og-fade" />
      <OgCard />
    </div>
  );
}
