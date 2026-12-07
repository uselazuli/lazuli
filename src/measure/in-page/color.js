// Evaluated inside the page as a function expression: (shotDataUrl, shotCssWidth, contrast, tile, warn) => report,
// where contrast is the value of in-page/contrast.js ({ lin, lum, ratio }) and tile ({ offsetY, heightPx }) is the
// part of the page the screenshot shows, from offsetY down (no tile: the screenshot starts at the top). warn
// ({ roles, marks }) holds the lists of the ES5 threshold that mark a warning (no lists: no row is a warning).
// Plain script, no imports. Returns { area, contrast, textChroma, notes, uncertain }, with every contrast row (el,
// the element's key, outside, true when its box lies outside the tile, and warning) and the count of uncertain
// rows; Node merges the tiles, keeps the lowest rows and writes the uncertain note once.
async (shotDataUrl, shotCssWidth, contrast, tile, warn) => {
  const offsetY = tile?.offsetY ?? 0;
  const tileH = tile?.heightPx ?? Infinity;
  const pageH = Math.max(document.documentElement.scrollHeight, innerHeight);
  const notes = [];
  const noteOnce = (n) => {
    if (!notes.includes(n)) notes.push(n);
  };

  // ---- color normalization: any CSS color string -> {r,g,b,a} via a 1x1 canvas ----
  const probe = document.createElement("canvas");
  probe.width = probe.height = 1;
  const pctx = probe.getContext("2d", { willReadFrequently: true });
  const cache = new Map();
  const toRgba = (css) => {
    if (cache.has(css)) return cache.get(css);
    pctx.fillStyle = "#000";
    pctx.fillStyle = css;
    const a1 = pctx.fillStyle;
    pctx.fillStyle = "#fff";
    pctx.fillStyle = css;
    const valid = a1 === pctx.fillStyle;
    let out = null;
    if (valid) {
      pctx.clearRect(0, 0, 1, 1);
      pctx.fillStyle = css;
      pctx.fillRect(0, 0, 1, 1);
      const d = pctx.getImageData(0, 0, 1, 1).data;
      out = { r: d[0], g: d[1], b: d[2], a: d[3] / 255 };
    }
    cache.set(css, out);
    return out;
  };
  const hex = ({ r, g, b }) =>
    "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
  const over = (top, bottom) => {
    const a = top.a + bottom.a * (1 - top.a);
    if (a === 0) return { r: 0, g: 0, b: 0, a: 0 };
    const mix = (t, b) => (t * top.a + b * bottom.a * (1 - top.a)) / a;
    return { r: mix(top.r, bottom.r), g: mix(top.g, bottom.g), b: mix(top.b, bottom.b), a };
  };
  const { ratio } = contrast;
  // A warning: the element or an ancestor up to its nearest section, article, aside or body has a role of
  // warn.roles or a class or id token containing a word of warn.marks, or its own text starts with a marks word
  // and a colon. Compared without case or accents.
  const fold = (v) => String(v).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const roles = (warn?.roles ?? []).map(fold);
  const marks = (warn?.marks ?? []).map(fold);
  const isWarning = (el, text) => {
    const lead = fold(text);
    if (marks.some((m) => lead.startsWith(m) && /^\s*:/.test(lead.slice(m.length)))) return true;
    for (let e = el; e; e = e.parentElement) {
      const role = (e.getAttribute("role") || "").split(/\s+/).map(fold);
      if (role.some((r) => roles.includes(r))) return true;
      const tokens = [...(e.getAttribute("class") || "").split(/\s+/), e.id || ""].filter(Boolean).map(fold);
      if (tokens.some((t) => marks.some((m) => t.includes(m)))) return true;
      if (/^(section|article|aside|body)$/i.test(e.tagName)) break;
    }
    return false;
  };
  // Hypothesis H10 (rules/color/HYPOTHESES.md) defines chromatic text: channel spread above 40.
  const chromatic = ({ r, g, b }) => Math.max(r, g, b) - Math.min(r, g, b) > 40;
  const hsl = ({ r, g, b }) => {
    const [R, G, B] = [r, g, b].map((v) => v / 255);
    const M = Math.max(R, G, B), m = Math.min(R, G, B), l = (M + m) / 2;
    let h = 0, s = 0;
    if (M !== m) {
      const d = M - m;
      s = l > 0.5 ? d / (2 - M - m) : d / (M + m);
      h = M === R ? (G - B) / d + (G < B ? 6 : 0) : M === G ? (B - R) / d + 2 : (R - G) / d + 4;
      h *= 60;
    }
    return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
  };

  // ---- 1. area from screenshot pixels ----
  const img = new Image();
  await new Promise((res, rej) => {
    img.onload = res;
    img.onerror = () => rej(new Error("screenshot decode failed"));
    img.src = shotDataUrl;
  });
  const W = img.naturalWidth, H = img.naturalHeight;
  const shot = document.createElement("canvas");
  shot.width = W;
  shot.height = H;
  const sctx = shot.getContext("2d", { willReadFrequently: true });
  sctx.drawImage(img, 0, 0);
  const px = sctx.getImageData(0, 0, W, H).data;
  const scaleX = W / shotCssWidth, scaleY = scaleX;
  const viewH = Math.min(H, Math.round(innerHeight * scaleY));

  // Quantize to 4 bits per channel, keep the mean real color of each bucket.
  const buckets = new Map();
  const sample = (x0, y0, x1, y1, step, into) => {
    let total = 0;
    for (let y = y0; y < y1; y += step) {
      for (let x = x0; x < x1; x += step) {
        const i = (y * W + x) * 4;
        const key = ((px[i] >> 4) << 8) | ((px[i + 1] >> 4) << 4) | (px[i + 2] >> 4);
        let b = into.get(key);
        if (!b) into.set(key, (b = { n: 0, r: 0, g: 0, b: 0 }));
        b.n++;
        b.r += px[i];
        b.g += px[i + 1];
        b.b += px[i + 2];
        total++;
      }
    }
    return total;
  };
  const meanOf = (b) => ({ r: b.r / b.n, g: b.g / b.n, b: b.b / b.n, a: 1 });
  const total = sample(0, 0, W, viewH, 4, buckets);
  const area = [...buckets.values()]
    .map((b) => {
      const c = meanOf(b);
      // pct is rounded for the report; share is the unrounded fraction of the view.
      return { hex: hex(c), pct: +((100 * b.n) / total).toFixed(1), share: b.n / total, ...hsl(c) };
    })
    .sort((a, b) => b.pct - a.pct);
  noteOnce("Area comes from the first viewport; text backgrounds over images use the full-page screenshot.");
  if (document.querySelector("canvas")) {
    noteOnce("Canvas content is measured from pixels only, not from styles.");
  }

  // Most common pixel color inside a CSS-pixel rect (text pixels are the minority).
  // `avoid` is the text color: in a tight box over a gradient the glyph color can be the most
  // common bucket, so buckets close to it are skipped.
  const pixelBackground = (rect, avoid) => {
    const x0 = Math.max(0, Math.floor((rect.left + scrollX) * scaleX));
    const y0 = Math.max(0, Math.floor((rect.top + scrollY - offsetY) * scaleY));
    const x1 = Math.min(W, Math.ceil((rect.right + scrollX) * scaleX));
    const y1 = Math.min(H, Math.ceil((rect.bottom + scrollY - offsetY) * scaleY));
    if (x1 <= x0 || y1 <= y0) return null;
    const local = new Map();
    sample(x0, y0, x1, y1, 1, local);
    let best = null;
    let top = null;
    for (const b of local.values()) {
      if (!top || b.n > top.n) top = b;
      if (avoid && sameColor(meanOf(b), avoid)) continue;
      if (!best || b.n > best.n) best = b;
    }
    // Everything matched the text color: fall back to the plain dominant color.
    const pick = best || top;
    return pick ? meanOf(pick) : null;
  };

  // ---- 2. contrast per text element ----
  // When neither body nor html is opaque, the real canvas may differ (for example a dark
  // color-scheme); such rows are also checked against the screenshot below.
  const pageCanvas = (() => {
    for (const el of [document.body, document.documentElement]) {
      const c = toRgba(getComputedStyle(el).backgroundColor);
      if (c && c.a > 0) return c;
    }
    return { r: 255, g: 255, b: 255, a: 1 };
  })();
  const sameColor = (x, y) => Math.max(Math.abs(x.r - y.r), Math.abs(x.g - y.g), Math.abs(x.b - y.b)) < 24;
  // Visually hidden patterns (sr-only clip, clip-path inset of half or more).
  const clippedAway = (s) => {
    if (s.clip && /^rect\(\s*0(px)?[\s,]+0(px)?[\s,]+0(px)?[\s,]+0(px)?\s*\)$/.test(s.clip)) return true;
    const m = /^inset\(\s*([\d.]+)%/.exec(s.clipPath || "");
    return Boolean(m && parseFloat(m[1]) >= 50);
  };
  let uncertain = 0;

  // Walk ancestors, stack translucent backgrounds, stop at the first opaque one.
  const backgroundOf = (el) => {
    const layers = [];
    let usesImage = false;
    let base = null;
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.backgroundImage && s.backgroundImage !== "none") usesImage = true;
      const c = toRgba(s.backgroundColor);
      if (c && c.a > 0) {
        layers.push(c);
        if (c.a >= 1) {
          base = c;
          break;
        }
      }
    }
    let bg = base || pageCanvas;
    for (let i = layers.length - (base ? 2 : 1); i >= 0; i--) bg = over(layers[i], bg);
    return { bg, usesImage, opaqueAncestor: Boolean(base) };
  };

  // Where to read a text's ground in the screenshot: the part of its box a person can see, cut to the padding box of
  // every ancestor that clips its overflow (a scrolling box such as a code sheet, or one with overflow hidden or
  // clip). Text that runs past such a box, or sits wholly outside it until scrolled, is shown only on that box's
  // ground, never on the page beside it (RV2: the real background where the text appears); when nothing of it is in
  // view, the ground is read on the visible box of the innermost ancestor that cut it. An ancestor clips a positioned
  // descendant only from that descendant's containing block up; nothing clips past a fixed box.
  const groundRect = (el, rect) => {
    let r = { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
    let firstCut = null;
    let waitForBlock = false;
    for (let e = el; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (e !== el) {
        const block = s.position !== "static" || s.transform !== "none";
        const skip = waitForBlock && !block;
        if (block) waitForBlock = false;
        if (!skip && (s.overflowX !== "visible" || s.overflowY !== "visible")) {
          const b = e.getBoundingClientRect();
          const box = { left: b.left + e.clientLeft, top: b.top + e.clientTop, right: b.left + e.clientLeft + e.clientWidth, bottom: b.top + e.clientTop + e.clientHeight };
          const cut = { left: Math.max(r.left, box.left), top: Math.max(r.top, box.top), right: Math.min(r.right, box.right), bottom: Math.min(r.bottom, box.bottom) };
          if (cut.right - cut.left < 1 || cut.bottom - cut.top < 1) return firstCut ?? box;
          if (cut.left !== r.left || cut.top !== r.top || cut.right !== r.right || cut.bottom !== r.bottom) firstCut ??= box;
          r = cut;
        }
      }
      if (s.position === "fixed") break;
      if (s.position === "absolute") waitForBlock = true;
    }
    return r;
  };

  const rows = [];
  let textTotal = 0, textChromatic = 0, longColored = 0;
  const isSvgText = (el) => el instanceof SVGTextContentElement;
  const candidates = document.body.querySelectorAll("*");
  let index = -1;
  for (const el of candidates) {
    index += 1;
    const svg = isSvgText(el) && !(el.parentElement instanceof SVGTextContentElement);
    const own = [...el.childNodes]
      .filter((n) => n.nodeType === 3)
      .map((n) => n.textContent)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    const text = svg ? el.textContent.replace(/\s+/g, " ").trim() : own;
    if (text.length < 2) continue;
    if (!svg && el instanceof SVGElement) continue;
    if (["SCRIPT", "STYLE", "NOSCRIPT", "TITLE"].includes(el.tagName.toUpperCase())) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) continue; // empty or visually hidden (sr-only)
    const s = getComputedStyle(el);
    if (s.visibility === "hidden" || s.display === "none") continue;
    let opacity = 1;
    let hidden = false;
    for (let e = el; e; e = e.parentElement) {
      const es = getComputedStyle(e);
      opacity *= parseFloat(es.opacity);
      if (clippedAway(es)) hidden = true;
    }
    if (opacity === 0 || hidden) continue;

    let fgRaw;
    if (svg) {
      const paint = (c, o) => {
        const v = toRgba(c);
        return v && v.a > 0 ? { ...v, a: v.a * parseFloat(o) } : null;
      };
      fgRaw = paint(s.fill, s.fillOpacity) || paint(s.stroke, s.strokeOpacity);
      if (!fgRaw) {
        noteOnce("Some SVG text uses a gradient, pattern or no paint; it was not measured.");
        continue;
      }
    } else {
      fgRaw = toRgba(s.color);
      if (!fgRaw) continue;
      if (fgRaw.a === 0) {
        noteOnce("Text with a transparent color (for example background-clip text) was not measured.");
        continue;
      }
    }
    let bgInfo = backgroundOf(el);
    let bg = bgInfo.bg;
    // A box on the page but outside this tile is read on the tile that shows it; here it only counts for text chroma.
    const boxTop = rect.top + scrollY;
    const outside = boxTop + rect.height <= offsetY || boxTop >= offsetY + tileH;
    if (outside && boxTop + rect.height > 0 && boxTop < pageH) {
      const styled = over({ ...fgRaw, a: fgRaw.a * opacity }, { ...bg, a: 1 });
      textTotal++;
      if (chromatic(styled)) {
        textChromatic++;
        if (text.length > 80) longColored++;
      }
      continue;
    }
    if (svg || bgInfo.usesImage) {
      const est = pixelBackground(groundRect(el, rect), fgRaw);
      if (!est) {
        noteOnce("Some text over an image or SVG could not be located in the screenshot and was skipped.");
        continue;
      }
      bg = est;
      noteOnce(
        svg
          ? "Text inside SVG: background estimated from pixels."
          : "Text over an image or gradient: background estimated from pixels.",
      );
    }
    const paint = (under) => over({ ...fgRaw, a: fgRaw.a * opacity }, { ...under, a: 1 });
    let fg = paint(bg);

    const size = parseFloat(s.fontSize);
    const weight = parseInt(s.fontWeight, 10) || 400;
    const large = size >= 24 || (size >= 18.66 && weight >= 700);
    let r = ratio(fg, bg);

    // Ancestors miss what is painted beside the text: a sibling image, video or overlay, or a
    // default canvas that is not white. Check failing rows, and rows that fell back to the
    // page canvas, against the screenshot before trusting the computed background.
    // The 1.5 ratio between the two backgrounds and the 24-step color match are
    // implementation tolerances for "clearly different", not rule thresholds.
    const fails = r < (large ? 3 : 4.5);
    if (!svg && !bgInfo.usesImage && (fails || !bgInfo.opaqueAncestor)) {
      // Plain dominant color first: if it agrees with the computed background, the result
      // stands (this keeps faint text that nearly matches its background a fail). Only when
      // the dominant color is the glyph color itself, look past it.
      const ground = groundRect(el, rect);
      const top = pixelBackground(ground);
      const est = top && sameColor(top, fgRaw) ? pixelBackground(ground, fgRaw) : top;
      const agrees = est && ratio(est, bg) <= 1.5;
      if (!agrees) {
        if (est && !sameColor(est, fgRaw)) {
          bg = est;
          fg = paint(bg);
          r = ratio(fg, bg);
          noteOnce(
            "Some text sits over something that is not its ancestor (an image, video, overlay or a non-white default canvas): background estimated from pixels.",
          );
        } else if (!est && fails && bgInfo.opaqueAncestor) {
          // Box lies outside the capture; the opaque ancestor makes the computed result reliable.
          noteOnce("Some text was checked from styles only (outside the screenshot).");
        } else if (fails) {
          // No usable pixels (and no opaque ancestor), or only the glyph color. A box off the page is read in
          // every tile, so only the first tile counts it.
          if (!outside || offsetY === 0) uncertain++;
          textTotal++;
          if (chromatic(fg)) {
            textChromatic++;
            if (text.length > 80) longColored++;
          }
          continue;
        }
      }
    }
    rows.push({
      el: `${index}:${text.slice(0, 60)}`,
      ...(outside ? { outside: true } : {}),
      text: text.slice(0, 60),
      fg: hex(fg),
      bg: hex(bg),
      ratio: +r.toFixed(2),
      size: large ? "large" : "normal",
      hidden: !!el.closest('[aria-hidden="true"]'),
      pass: r >= (large ? 3 : 4.5),
      warning: isWarning(el, text),
    });

    textTotal++;
    if (chromatic(fg)) {
      textChromatic++;
      if (text.length > 80) longColored++;
    }
  }
  return {
    area,
    contrast: rows,
    textChroma: {
      chromaticPct: textTotal ? +((100 * textChromatic) / textTotal).toFixed(1) : 0,
      longColoredBlocks: longColored,
    },
    notes,
    uncertain,
  };
}
