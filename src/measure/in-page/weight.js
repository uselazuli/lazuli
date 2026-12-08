// Evaluated inside the page as a function expression: (shotDataUrl, blurPx, pinnedKey) => { order, primary }.
// Plain script, no imports. globalThis[pinnedKey] is the pinned test the composition library left (its pinned
// reader), so a box is chrome here exactly when the walk prunes it.
async (shotDataUrl, blurPx, pinnedKey) => {
  const RING = 8;
  const MIN_SIZE = 24;

  // ---- blurred luminance map of the first viewport ----
  const img = new Image();
  await new Promise((res, rej) => {
    img.onload = res;
    img.onerror = () => rej(new Error("screenshot decode failed"));
    img.src = shotDataUrl;
  });
  const W = img.naturalWidth, H = img.naturalHeight;
  const scale = W / innerWidth;
  const raw = document.createElement("canvas");
  raw.width = W;
  raw.height = H;
  const rctx = raw.getContext("2d", { willReadFrequently: true });
  rctx.drawImage(img, 0, 0);

  // Pad by replicating edges so the blur does not fade toward transparent at the borders.
  const pad = Math.ceil(blurPx * scale * 3);
  const big = document.createElement("canvas");
  big.width = W + 2 * pad;
  big.height = H + 2 * pad;
  const bctx = big.getContext("2d", { willReadFrequently: true });
  bctx.filter = `blur(${blurPx * scale}px)`;
  bctx.drawImage(raw, 0, 0, W, 1, pad, 0, W, pad + 1);
  bctx.drawImage(raw, 0, H - 1, W, 1, pad, pad + H - 1, W, pad + 1);
  bctx.drawImage(raw, 0, 0, 1, H, 0, pad, pad + 1, H);
  bctx.drawImage(raw, W - 1, 0, 1, H, pad + W - 1, pad, pad + 1, H);
  bctx.drawImage(raw, 0, 0, 1, 1, 0, 0, pad + 1, pad + 1);
  bctx.drawImage(raw, W - 1, 0, 1, 1, pad + W - 1, 0, pad + 1, pad + 1);
  bctx.drawImage(raw, 0, H - 1, 1, 1, 0, pad + H - 1, pad + 1, pad + 1);
  bctx.drawImage(raw, W - 1, H - 1, 1, 1, pad + W - 1, pad + H - 1, pad + 1, pad + 1);
  bctx.drawImage(raw, pad, pad);
  const data = bctx.getImageData(pad, pad, W, H).data;
  const L = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    L[i] = (0.2126 * data[i * 4] + 0.7152 * data[i * 4 + 1] + 0.0722 * data[i * 4 + 2]) / 255;
  }

  // Mean luminance of a pixel rect, optionally with an inner rect excluded.
  const stats = (x0, y0, x1, y1, hole) => {
    let sum = 0, n = 0;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        if (hole && x >= hole.x0 && x < hole.x1 && y >= hole.y0 && y < hole.y1) continue;
        sum += L[y * W + x];
        n++;
      }
    }
    return { mean: n ? sum / n : 0, n };
  };
  const clampX = (v) => Math.max(0, Math.min(W, v));
  const clampY = (v) => Math.max(0, Math.min(H, v));

  // ---- candidates ----
  const selectorOf = (el) => {
    const tag = el.tagName.toLowerCase();
    if (el.id) return `${tag}#${CSS.escape(el.id)}`;
    const first = (el.getAttribute("class") || "").split(/\s+/).find(Boolean);
    return first ? `${tag}.${CSS.escape(first)}` : tag;
  };
  const labelOf = (el) => {
    if (el instanceof SVGElement) {
      const t = (el.getAttribute("aria-label") || el.querySelector("title")?.textContent || "").trim();
      if (t) return t.replace(/\s+/g, " ").slice(0, 40);
    }
    const text = (el.textContent || "").replace(/\s+/g, " ").trim();
    if (text) return text.slice(0, 40);
    const alt = (el.getAttribute("alt") || el.getAttribute("aria-label") || "").trim();
    return alt ? alt.slice(0, 40) : el.tagName.toLowerCase();
  };
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.display === "none" || s.visibility === "hidden" || parseFloat(s.opacity) === 0) return null;
    }
    return r;
  };
  // A link styled as a button: filled background or visible border, with padding.
  const styledLink = (el) => {
    if (!el.matches("a, [role=link]")) return false;
    const s = getComputedStyle(el);
    // Alpha of a computed color such as "rgb(1, 2, 3)", "rgba(1, 2, 3, 0.5)" or "rgb(1 2 3 / 50%)".
    const alphaOf = (c) => {
      if (c === "transparent") return 0;
      const inner = c.slice(c.indexOf("(") + 1, c.lastIndexOf(")"));
      const parts = inner.includes("/") ? inner.split("/") : inner.split(",");
      if (parts.length < (inner.includes("/") ? 2 : 4)) return 1;
      const raw = parts[parts.length - 1].trim();
      const v = parseFloat(raw);
      if (!Number.isFinite(v)) return 1;
      return raw.endsWith("%") ? v / 100 : v;
    };
    // The 0.1 alpha cutoffs below are an implementation tolerance, not a rule threshold.
    const filled = alphaOf(s.backgroundColor) > 0.1;
    // A border reads as a button's outline only when it closes a box: a bottom border alone is an underline.
    const borderSides = ["Top", "Right", "Bottom", "Left"];
    const bordered = borderSides.every(
      (k) =>
        parseFloat(s["border" + k + "Width"]) > 0 &&
        s["border" + k + "Style"] !== "none" &&
        s["border" + k + "Style"] !== "hidden" &&
        alphaOf(s["border" + k + "Color"]) > 0.1,
    );
    const padded = ["Top", "Right", "Bottom", "Left"].some((k) => parseFloat(s["padding" + k]) > 0);
    return (filled || bordered) && padded;
  };
  const inFirstView = (r) => r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
  const buttonish = (el) => el.matches("button, a[role=button], input[type=submit]") || styledLink(el);
  // Guessing the main action: a menu toggle in the header, a button in a pinned bar (fixed, or sticky standing
  // alone across its rows) or an icon button is not it. 44x44 CSS px is the WCAG 2.2 target size (enhanced, SC 2.5.5).
  const MIN_TARGET = 44;
  const pinned = globalThis[pinnedKey];
  const inChrome = (el) => el.closest("nav, header, [role=navigation], [role=banner]") || pinned(el);
  const explicitEl = document.querySelector("[data-primary]");
  let primaryEl = explicitEl;
  let primaryReason = null;
  if (!primaryEl) {
    primaryEl =
      [...document.querySelectorAll("button, a, [role=link], input[type=submit]")].find((el) => {
        if (!buttonish(el) || inChrome(el)) return false;
        const r = visible(el);
        return r && inFirstView(r) && r.width >= MIN_TARGET && r.height >= MIN_TARGET;
      }) || null;
    if (!primaryEl) {
      primaryReason =
        "No visible button-like element of at least 44x44 CSS px outside nav and header in the first view, and no data-primary.";
    }
  }

  const all = new Set(
    document.querySelectorAll("h1, h2, button, a[role=button], a.button, input[type=submit], [data-primary], img, svg"),
  );
  for (const el of document.querySelectorAll("a, [role=link]")) if (styledLink(el)) all.add(el);
  const rows = [];
  for (const el of all) {
    // svg inside another svg is part of the same graphic
    if (el instanceof SVGElement && el.tagName.toLowerCase() === "svg" && el.parentElement?.closest("svg")) continue;
    const r = visible(el);
    if (!r) continue;
    const isMedia = el.matches("img, svg");
    if (isMedia && (r.width <= MIN_SIZE || r.height <= MIN_SIZE)) continue;
    const x0 = clampX(Math.round(r.left * scale)), x1 = clampX(Math.round(r.right * scale));
    const y0 = clampY(Math.round(r.top * scale)), y1 = clampY(Math.round(r.bottom * scale));
    if (x1 <= x0 || y1 <= y0) continue; // outside the first viewport
    const hole = { x0, y0, x1, y1 };
    const ring = Math.round(RING * scale);
    let outer = stats(clampX(x0 - ring), clampY(y0 - ring), clampX(x1 + ring), clampY(y1 + ring), hole);
    // A box that fills the viewport has no ring; compare against the whole blurred viewport.
    if (!outer.n) outer = stats(0, 0, W, H);
    let diff = 0, n = 0;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        diff += Math.abs(L[y * W + x] - outer.mean);
        n++;
      }
    }
    const share = (n) / (W * H);
    rows.push({ el, selector: selectorOf(el), label: labelOf(el), raw: (diff / n) * Math.sqrt(share) });
  }
  rows.sort((a, b) => b.raw - a.raw);
  const max = rows.length ? rows[0].raw : 0;
  const scored = rows.map((r) => ({
    el: r.el,
    selector: r.selector,
    label: r.label,
    score: max > 0 ? +(r.raw / max).toFixed(3) : 0,
  }));

  // Make selectors unique within the result set.
  const counts = new Map();
  for (const s of scored) counts.set(s.selector, (counts.get(s.selector) || 0) + 1);
  const nth = (el) => [...el.parentElement.children].filter((c) => c.tagName === el.tagName).indexOf(el) + 1;
  for (const s of scored) {
    if (counts.get(s.selector) > 1 && s.el.parentElement) s.selector += `:nth-of-type(${nth(s.el)})`;
  }

  const order = scored.slice(0, 5).map(({ selector, label, score }) => ({ selector, label, score }));
  let primary = null;
  if (primaryEl) {
    const idx = scored.findIndex((s) => s.el === primaryEl);
    // Its place on the page (page px) against the height of the first view.
    const box = primaryEl.getBoundingClientRect();
    primary = {
      selector: idx === -1 ? selectorOf(primaryEl) : scored[idx].selector,
      label: labelOf(primaryEl),
      href: primaryEl.getAttribute("href"),
      rank: idx === -1 ? null : idx + 1,
      explicit: primaryEl === explicitEl,
      top: Math.round(box.top + scrollY),
      bottom: Math.round(box.bottom + scrollY),
      viewportPx: innerHeight,
    };
  }
  return { order, primary, primaryReason };
}
