// Evaluated inside the page as a function expression: (opts) => report parts.
// Plain script, no imports. The text elements whose rendered fonts Node reads through the
// DevTools protocol are left in globalThis[opts.stashKey]; the caller deletes the stash.
(opts) => {
  const LETTER = /\p{L}/u;
  const GENERIC = new Set([
    "serif", "sans-serif", "monospace", "cursive", "fantasy", "system-ui", "ui-serif", "ui-sans-serif",
    "ui-monospace", "ui-rounded", "emoji", "math", "fangsong", "-apple-system", "blinkmacsystemfont",
  ]);
  const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "HEAD", "TITLE", "META", "LINK"]);
  const BLOCK_SEL = "p, li, dd, blockquote, figcaption, div";
  const TOP_BLOCKS = 10;

  const selectorOf = (el) => {
    const tag = el.tagName.toLowerCase();
    if (el.id) return `${tag}#${CSS.escape(el.id)}`;
    const first = (el.getAttribute("class") || "").split(/\s+/).find(Boolean);
    return first ? `${tag}.${CSS.escape(first)}` : tag;
  };
  // Visually hidden boxes (sr-only, skip links): a box of 1 px or less in both dimensions that clips its content,
  // clip: rect(0 0 0 0), or clip-path: inset(50%) or more, on the element or any ancestor.
  const HIDDEN_CLIP = /^(rect\(0(px)?,? 0(px)?,? 0(px)?,? 0(px)?\)|inset\(\s*(?:(?:50|100)%\s*)+\))/;
  const hiddenByBox = (el) => {
    // The walk stops before body: its computed overflow stays hidden when it propagates to the
    // viewport, and an app shell with an out-of-flow root gives it no height.
    for (let e = el; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
      const s = getComputedStyle(e);
      const r = e.getBoundingClientRect();
      const clips = s.overflowX !== "visible" || s.overflowY !== "visible";
      if (clips && r.width <= 1 && r.height <= 1) return true;
      if (s.clip !== "auto" && HIDDEN_CLIP.test(s.clip)) return true;
      if (s.clipPath !== "none" && HIDDEN_CLIP.test(s.clipPath)) return true;
    }
    return false;
  };
  // The composition walk's rule: a box clipped away by its clipping ancestors (a collapsed menu at height 0
  // with overflow hidden, text scrolled out of a scroll container or a carousel track) paints nothing. Only
  // the ancestors on the containing-block chain clip (CSS 2 10.1): an absolute box skips static ancestors
  // that do not form a containing block (no position, transform, filter, perspective, contain or will-change
  // that makes one), a fixed box skips every ancestor that does not form one by transform and the like; body
  // never clips (its overflow goes to the viewport).
  // A box that scrolls on an axis (auto or scroll) is the page's scroller on that axis, and does not clip on
  // it, when it spans at least the viewport there (an app shell's main at 100vh), or when the root does not
  // scroll on that axis and the box reaches the viewport's far edge (a main of 100vh minus a header): text
  // reached by scrolling it counts as on a normal page. A smaller scroll box (a carousel, a ticker, a chat
  // pane) clips; hidden and clip always clip.
  const scrolls = (v) => v === "auto" || v === "scroll";
  // Subpixel layout: a flex child of 100vh minus a header can end a fraction short of the viewport edge.
  const EDGE_PX = 1;
  const formsBlockFor = (s, position) => {
    const will = s.willChange || "";
    const contain = s.contain || "";
    const byEffect =
      (s.transform && s.transform !== "none") ||
      (s.perspective && s.perspective !== "none") ||
      (s.filter && s.filter !== "none") ||
      (s.backdropFilter && s.backdropFilter !== "none") ||
      /\b(paint|layout|strict|content)\b/.test(contain) ||
      /\b(transform|perspective|filter)\b/.test(will);
    if (position === "fixed") return byEffect;
    if (position === "absolute") return byEffect || s.position !== "static";
    return true;
  };
  const clippedAway = (el, r) => {
    const clip = { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity };
    const view = document.documentElement;
    const rootX = view.scrollWidth > view.clientWidth;
    const rootY = view.scrollHeight > view.clientHeight;
    // The position of the box whose containing block is being looked for.
    let position = getComputedStyle(el).position;
    for (let e = el.parentElement; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (!formsBlockFor(s, position)) continue;
      position = s.position;
      const a = e.getBoundingClientRect();
      const pageX = a.width >= view.clientWidth || (!rootX && a.right >= view.clientWidth - EDGE_PX);
      const pageY = a.height >= view.clientHeight || (!rootY && a.bottom >= view.clientHeight - EDGE_PX);
      const cx = s.overflowX !== "visible" && !(scrolls(s.overflowX) && pageX);
      const cy = s.overflowY !== "visible" && !(scrolls(s.overflowY) && pageY);
      if (!cx && !cy) continue;
      if (cx) {
        clip.left = Math.max(clip.left, a.left);
        clip.right = Math.min(clip.right, a.right);
      }
      if (cy) {
        clip.top = Math.max(clip.top, a.top);
        clip.bottom = Math.min(clip.bottom, a.bottom);
      }
    }
    return !(Math.min(r.right, clip.right) > Math.max(r.left, clip.left) && Math.min(r.bottom, clip.bottom) > Math.max(r.top, clip.top));
  };
  // A box entirely before the document origin or past its right edge (a skip link at left -9999px, a
  // drawer moved off the page by a transform) is not shown to anyone scrolling the page.
  const offPage = (r) =>
    r.right + scrollX <= 0 || r.bottom + scrollY <= 0 || r.left + scrollX >= document.documentElement.scrollWidth;
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    if (hiddenByBox(el) || clippedAway(el, r) || offPage(r)) return null;
    if (typeof el.checkVisibility === "function") {
      return el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ? r : null;
    }
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.display === "none" || s.visibility === "hidden" || parseFloat(s.opacity) === 0) return null;
    }
    return r;
  };
  const round = (n, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
  const norm = (s) => s.replace(/\s+/g, " ").trim();

  // First family of a computed font-family list, and whether it is a named (non generic) family.
  const firstFamily = (value) => {
    const m = /^\s*(?:"([^"]*)"|'([^']*)'|([^,]+))/.exec(value || "");
    const name = (m ? m[1] ?? m[2] ?? m[3] : "").trim();
    return { declared: name, named: name !== "" && !GENERIC.has(name.toLowerCase()) };
  };

  // Text nodes that belong to this element (no nearer block-like element owns them) and are
  // rendered: script, style and noscript text, and anything display:none or collapsed, has no rects.
  const hasRects = (n) => {
    const range = document.createRange();
    range.selectNodeContents(n);
    return [...range.getClientRects()].some((r) => r.width > 0 && r.height > 0);
  };
  const ownTextNodes = (el) => {
    const out = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const parent = n.parentElement;
      if (!parent || SKIP.has(parent.tagName) || parent.closest(BLOCK_SEL) !== el || !n.nodeValue.trim()) continue;
      if (hasRects(n) && !hiddenByBox(parent)) out.push(n);
    }
    return out;
  };
  const directText = (el) =>
    [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.nodeValue).join(" ");

  // Distinct line tops from the rects of the given ranges. A rect is on the current line when its box overlaps that
  // line's box over at least half of the shorter of the two, so a smaller glyph set lower in the line (a citation
  // numeral in a tile) stays on its line, while the boxes of tightly set neighboring lines, which touch or overlap
  // only by a sliver, stay apart.
  // Each line holds the number of rects on it (count), which reads words per line when each rect is one word.
  const lineBoxes = (rects) => {
    const lines = [];
    for (const r of [...rects].filter((x) => x.width > 0 && x.height > 0).sort((a, b) => a.top - b.top)) {
      const last = lines[lines.length - 1];
      const overlap = last ? Math.min(last.bottom, r.bottom) - Math.max(last.top, r.top) : 0;
      if (last && overlap >= Math.min(last.bottom - last.top, r.height) / 2) {
        last.bottom = Math.max(last.bottom, r.bottom);
        last.count += 1;
      } else lines.push({ top: r.top, bottom: r.bottom, count: 1 });
    }
    return lines;
  };
  // The line that ends just before a position in a block's text (node index, offset), and how many characters are set
  // on it: read back one character at a time from that position until one sits above the line of the first character
  // found. Whitespace that renders nothing (collapsed, or at a wrap) is not counted, as the block's own character count
  // folds it. The walk stops at the start of that one line, so it costs one range per character of that line only.
  const lineEndingAt = (nodes, boxes, i0, k0) => {
    let count = 0;
    let line = -1;
    const range = document.createRange();
    for (let i = i0; i >= 0; i--) {
      const n = nodes[i];
      for (let k = (i === i0 ? k0 : n.nodeValue.length) - 1; k >= 0; k--) {
        range.setStart(n, k);
        range.setEnd(n, k + 1);
        const r = [...range.getClientRects()].find((x) => x.width > 0 && x.height > 0);
        if (!r) continue;
        const mid = (r.top + r.bottom) / 2;
        if (line < 0) {
          line = boxes.findIndex((b) => mid >= b.top && mid <= b.bottom);
          if (line < 0) return null;
        }
        if (mid < boxes[line].top) return { line, count };
        count += 1;
      }
    }
    return line < 0 ? null : { line, count };
  };
  // The full lines of a block: every line but the ones that end a paragraph, which do not measure the column. Those
  // are the last line and each line that ends at a forced break (<br>, counted with the space the break stands for in
  // the block's text). A one-line block is read as it is. Gives the number of full lines and their average length.
  const fullLinesOf = (el, nodes, boxes, chars) => {
    const lines = boxes.length;
    if (lines < 2) return { fullLines: lines, perLine: lines ? round(chars / lines) : null };
    const ended = new Set();
    let left = chars;
    const last = nodes.length ? lineEndingAt(nodes, boxes, nodes.length - 1, nodes[nodes.length - 1].nodeValue.length) : null;
    if (last) {
      ended.add(last.line);
      left -= last.count;
    }
    for (const br of el.querySelectorAll("br")) {
      if (br.closest(BLOCK_SEL) !== el) continue;
      let i0 = -1;
      nodes.forEach((n, i) => {
        if (n.compareDocumentPosition(br) & Node.DOCUMENT_POSITION_FOLLOWING) i0 = i;
      });
      if (i0 < 0) continue;
      const end = lineEndingAt(nodes, boxes, i0, nodes[i0].nodeValue.length);
      if (!end || ended.has(end.line)) continue;
      ended.add(end.line);
      left -= end.count + 1;
    }
    const fullLines = lines - ended.size;
    return { fullLines, perLine: fullLines > 0 ? round(left / fullLines) : null };
  };
  const rectsOf = (nodes) =>
    nodes.flatMap((n) => {
      const range = document.createRange();
      range.selectNodeContents(n);
      return [...range.getClientRects()];
    });

  // Load status of each declared @font-face family: "loaded" when any face of it loaded.
  const faceStatus = new Map();
  for (const face of document.fonts) {
    const key = face.family.replace(/^["']|["']$/g, "").toLowerCase();
    if (faceStatus.get(key) !== "loaded") faceStatus.set(key, face.status);
  }

  // ---- text elements for the rendered-font read ----
  const targets = [];
  const targetMeta = [];
  for (const el of document.body ? document.body.querySelectorAll("*") : []) {
    if (SKIP.has(el.tagName) || el instanceof SVGElement && el.tagName.toLowerCase() !== "text") continue;
    if (!LETTER.test(directText(el))) continue;
    if (!visible(el)) continue;
    targets.push(el);
    const family = firstFamily(getComputedStyle(el).fontFamily);
    targetMeta.push({ selector: selectorOf(el), ...family, webfont: faceStatus.get(family.declared.toLowerCase()) ?? null });
  }
  const total = targets.length;
  const kept = targets.slice(0, opts.maxFontElements);
  globalThis[opts.stashKey] = kept;

  // ---- blocks of running text ----
  const textOnly = (el) =>
    [...el.children].every((c) => {
      const d = getComputedStyle(c).display || "";
      return d === "none" || d.startsWith("inline") || hiddenByBox(c);
    });
  const candidates = [];
  for (const el of document.body ? document.body.querySelectorAll(BLOCK_SEL) : []) {
    if (el.tagName === "DIV" && !textOnly(el)) continue;
    if (!visible(el)) continue;
    const nodes = ownTextNodes(el);
    const text = norm(nodes.map((n) => n.nodeValue).join(" "));
    if (!LETTER.test(text) || nodes.length === 0) continue;
    candidates.push({ el, nodes, chars: text.length });
  }
  candidates.sort((a, b) => b.chars - a.chars);
  // The width the page gives a block's text: the viewport less the side padding and borders of the block and of every
  // box that holds it (the page's gutters). A box set to display: contents draws no box, so its padding is not counted.
  // The width a wrapper takes from width or max-width is the text's own measure, not a gutter, and is not taken off.
  // The widest of these across the running-text blocks is the page's reading column, which TR1 reads its floor against.
  const columnOf = (el) => {
    let inset = 0;
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.display === "contents") continue;
      inset += ["paddingLeft", "paddingRight", "borderLeftWidth", "borderRightWidth"].reduce((sum, k) => sum + (parseFloat(s[k]) || 0), 0);
    }
    return round(document.documentElement.clientWidth - inset);
  };
  const blocks = candidates.slice(0, TOP_BLOCKS).map(({ el, nodes, chars }) => {
    const cs = getComputedStyle(el);
    const size = parseFloat(cs.fontSize);
    const rects = rectsOf(nodes);
    const boxes = lineBoxes(rects);
    const tops = boxes.map((l) => l.top);
    // Average width of one character of this block, from its own line boxes.
    const textWidth = rects.reduce((s, r) => s + (r.width > 0 && r.height > 0 ? r.width : 0), 0);
    const lines = tops.length;
    const lh = parseFloat(cs.lineHeight); // NaN for "normal"
    let ratio;
    if (Number.isFinite(lh)) ratio = lh / size;
    else if (tops.length >= 2) ratio = (tops[tops.length - 1] - tops[0]) / (tops.length - 1) / size;
    else {
      const box = el.getBoundingClientRect().height;
      const pad = ["paddingTop", "paddingBottom", "borderTopWidth", "borderBottomWidth"].reduce((s, k) => s + (parseFloat(cs[k]) || 0), 0);
      ratio = (box - pad) / size;
    }
    const weight = parseInt(cs.fontWeight, 10) || 400;
    const full = fullLinesOf(el, nodes, boxes, chars);
    return {
      selector: selectorOf(el),
      chars,
      lines,
      charsPerLine: round(chars / lines),
      fullLines: full.fullLines,
      charsPerFullLine: full.perLine,
      sizePx: round(size, 2),
      // WCAG 2.2 large scale (24 px, or 18.66 px at weight 700 or more), the same rule the color reading uses.
      large: size >= 24 || (size >= 18.66 && weight >= 700),
      lineHeightRatio: round(ratio, 3),
      charAdvancePx: round(textWidth / chars, 2),
      columnPx: columnOf(el),
    };
  });
  const body = blocks[0] ?? null;

  // ---- headings ----
  const headingEls = [...(document.body ? document.body.querySelectorAll("h1, h2, h3, h4") : [])].filter(visible);
  // The words of a heading by line, on the line rule of the blocks (lineBoxes): one rect per word.
  const wordsByLine = (el) => {
    const words = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      for (const m of n.nodeValue.matchAll(/\S+/g)) {
        const range = document.createRange();
        range.setStart(n, m.index);
        range.setEnd(n, m.index + m[0].length);
        const r = [...range.getClientRects()].find((x) => x.width > 0 && x.height > 0);
        if (r) words.push(r);
      }
    }
    return lineBoxes(words).map((l) => ({ top: l.top, words: l.count }));
  };
  const twoViewports = innerHeight * 2;
  const headings = headingEls
    .filter((el) => /^H[1-3]$/.test(el.tagName) && el.getBoundingClientRect().top + scrollY < twoViewports)
    .map((el) => {
      const lines = wordsByLine(el);
      return {
        selector: selectorOf(el),
        level: Number(el.tagName[1]),
        sizePx: round(parseFloat(getComputedStyle(el).fontSize), 2),
        lines: Math.max(1, lines.length),
        lastLineWords: lines.length ? lines[lines.length - 1].words : 0,
      };
    });

  // ---- scale: distinct rounded sizes of h1..h4 plus the body size, descending ----
  const sizes = new Set(headingEls.map((el) => Math.round(parseFloat(getComputedStyle(el).fontSize))));
  if (body) sizes.add(Math.round(body.sizePx));
  const sizesPx = [...sizes].filter((s) => s > 0).sort((a, b) => b - a);
  const ratios = sizesPx.slice(1).map((s, i) => round(sizesPx[i] / s, 3));

  return { targetMeta: targetMeta.slice(0, opts.maxFontElements), totalTextElements: total, blocks, body, scale: { sizesPx, ratios }, headings };
}
