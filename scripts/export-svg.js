// One-time SVG snapshot export.
//
// Combines the three rendering layers the app keeps separate — the base SVG (with
// its injected text labels), the HTML portrait overlays, and the income badge
// overlay SVG — into a single self-contained file.
//
// Usage: run the app (`npm run dev`), open the map, toggle +Income on if you want
// the badges included, then paste this whole file into the DevTools console. Zoom
// and pan don't matter; the export always frames the full diagram.
//
// Snapshot styling differs from the live app on purpose: white background, and all
// edges/edge-labels forced to the "lit" dark color instead of the interactive dim grey.

(async () => {
  const NS = "http://www.w3.org/2000/svg";
  const src = document.querySelector(".diagram-container svg");
  const vp = src.querySelector(".svg-pan-zoom_viewport");

  // Frame = content bounds in authored (pre-pan/zoom) coordinates
  const bb = vp.getBBox();
  const PAD = 40;

  // Clone the base SVG — text labels are already inside it
  const out = src.cloneNode(true);
  const outVp = out.querySelector(".svg-pan-zoom_viewport");
  outVp.removeAttribute("transform"); // drop the current pan/zoom
  outVp.removeAttribute("style");
  out.removeAttribute("style");
  out.setAttribute("viewBox", `${bb.x - PAD} ${bb.y - PAD} ${bb.width + PAD * 2} ${bb.height + PAD * 2}`);
  out.setAttribute("width", bb.width + PAD * 2);
  out.setAttribute("height", bb.height + PAD * 2);
  out.setAttribute("xmlns", NS);
  out.setAttribute("xmlns:xlink", "http://www.w3.org/1999/xlink");

  // Opaque white background
  const bg = document.createElementNS(NS, "rect");
  bg.setAttribute("x", bb.x - PAD);
  bg.setAttribute("y", bb.y - PAD);
  bg.setAttribute("width", bb.width + PAD * 2);
  bg.setAttribute("height", bb.height + PAD * 2);
  bg.setAttribute("fill", "#ffffff");
  outVp.insertBefore(bg, outVp.firstChild);

  const defs = document.createElementNS(NS, "defs");
  out.insertBefore(defs, out.firstChild);

  // ── Portraits: HTML <img> overlays → SVG <image> in content coords ──
  // The overlays are positioned in screen space, so reproject their rects through
  // the viewport's inverse CTM to get the authored coordinates the rest of the
  // layers use.
  const ctm = vp.getScreenCTM().inverse();
  const toContent = (x, y) => {
    const p = src.createSVGPoint();
    p.x = x;
    p.y = y;
    return p.matrixTransform(ctm);
  };

  // Portraits are .webp, which many SVG renderers can't decode inside <image>
  // (they show a red X). Repaint each through a canvas to get PNG data URIs.
  const cache = new Map();
  const embed = async (url) => {
    if (cache.has(url)) return cache.get(url);
    const im = new Image();
    im.crossOrigin = "anonymous";
    await new Promise((res, rej) => {
      im.onload = res;
      im.onerror = rej;
      im.src = url;
    });
    const c = document.createElement("canvas");
    c.width = im.naturalWidth;
    c.height = im.naturalHeight;
    c.getContext("2d").drawImage(im, 0, 0);
    const data = c.toDataURL("image/png");
    cache.set(url, data);
    return data;
  };

  let i = 0;
  for (const wrap of document.querySelectorAll(".portrait-overlay")) {
    const img = wrap.querySelector("img");
    const r = wrap.getBoundingClientRect();
    if (!img || !r.width || !r.height) continue;
    const a = toContent(r.left, r.top);
    const b = toContent(r.right, r.bottom);
    const x = Math.min(a.x, b.x);
    const y = Math.min(a.y, b.y);
    const w = Math.abs(b.x - a.x);
    const h = Math.abs(b.y - a.y);

    const id = `clip-${i++}`;
    const clip = document.createElementNS(NS, "clipPath");
    clip.setAttribute("id", id);
    const ell = document.createElementNS(NS, "ellipse"); // = border-radius:50%
    ell.setAttribute("cx", x + w / 2);
    ell.setAttribute("cy", y + h / 2);
    ell.setAttribute("rx", w / 2);
    ell.setAttribute("ry", h / 2);
    clip.appendChild(ell);
    defs.appendChild(clip);

    const image = document.createElementNS(NS, "image");
    image.setAttribute("x", x);
    image.setAttribute("y", y);
    image.setAttribute("width", w);
    image.setAttribute("height", h);
    image.setAttribute("preserveAspectRatio", "xMidYMid slice"); // = object-fit:cover
    image.setAttribute("clip-path", `url(#${id})`);
    const href = await embed(img.src);
    image.setAttribute("href", href);
    image.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", href);
    outVp.appendChild(image);
  }

  // ── Income badges: only if currently visible ──
  // They're authored in content coords already, so drop the pan/zoom sync transform
  // and inline the class styles the standalone file won't have app.css for.
  const income = document.querySelector(".income-overlay #income-layer");
  if (income && income.style.opacity !== "0" && income.style.opacity !== "") {
    const g = income.cloneNode(true);
    g.removeAttribute("transform");
    g.style.opacity = "1";
    outVp.appendChild(g);
    const cs = getComputedStyle(document.documentElement);
    const ink = cs.getPropertyValue("--income-ink").trim() || "#23272e";
    const accent = cs.getPropertyValue("--income-accent").trim() || "#6ee7a8";
    const style = document.createElementNS(NS, "style");
    style.textContent =
      `.income-badge-rect{fill:${ink}}` +
      `.income-badge-total .income-badge-rect{fill:${ink};stroke:${accent};stroke-width:1.5}` +
      `.income-badge-text{fill:#fff;font-family:system-ui,sans-serif;font-weight:800;font-variant-numeric:tabular-nums}` +
      `.income-badge-suffix{font-weight:700;opacity:.55;text-transform:uppercase}` +
      `.income-badge-sub{fill:#fff;font-family:system-ui,sans-serif;font-weight:600;opacity:.72}`;
    out.insertBefore(style, out.firstChild);
  }

  // ── Darken all edges + edge labels (override the dimmed grey) ──
  // Only inline strokes match, which is exactly what injectEdgeLabels sets — base
  // artwork strokes are left alone.
  const DIM = ["#777", "rgb(119, 119, 119)"];
  out.querySelectorAll("path").forEach((p) => {
    if (DIM.includes(p.style.stroke)) p.style.stroke = "#000";
  });
  out.querySelectorAll(".edge-label").forEach((t) => {
    t.setAttribute("fill", "#000");
    t.style.fill = "#000";
    t.setAttribute("stroke", "#ffffff"); // halo, to match white bg
  });

  // ── Download ──
  const text = new XMLSerializer().serializeToString(out);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "image/svg+xml" }));
  a.download = "trump-business-map.svg";
  a.click();
  URL.revokeObjectURL(a.href);
  console.log(`Exported ${(text.length / 1048576).toFixed(1)} MB, ${i} portraits`);
})();
