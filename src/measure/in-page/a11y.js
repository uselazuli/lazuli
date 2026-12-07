// Evaluated inside the page as a function expression: (opts) => report parts.
// Plain script, no imports. opts: { globalKey, minPx (number or null), maxTargets, clipGrow, helpersOnly,
// minSidePx (number or null), maxImages }.
// Leaves { selectorOf, infoOf, focusProbe, blurFocus, focusClip, refocus, reflowProbe, spacingProbe } on
// globalThis[opts.globalKey] so Node can describe the elements the accessibility tree points at and
// run the keyboard, reflow and text spacing passes; the caller deletes it. With helpersOnly it returns
// null right after installing them.
(opts) => {
  const LETTER = /\p{L}/u;
  const SKIP_TAGS = /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/;
  const TARGET_SEL = "a[href], button, input:not([type=hidden]), select, textarea, [role=button], [role=link], [role=checkbox], [role=radio], [role=tab], [role=menuitem]";
  const round = (n, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
  const norm = (s) => (s || "").replace(/\s+/g, " ").trim();
  const clip = (s, n = 80) => (s.length > n ? `${s.slice(0, n - 3)}...` : s);

  const selectorOf = (el) => {
    const tag = el.tagName.toLowerCase();
    if (el.id) return `${tag}#${CSS.escape(el.id)}`;
    const first = (el.getAttribute("class") || "").split(/\s+/).find(Boolean);
    return first ? `${tag}.${CSS.escape(first)}` : tag;
  };
  const infoOf = (el) => ({
    selector: selectorOf(el),
    src: el.currentSrc || el.getAttribute("src") || "",
    decorative: el.getAttribute("alt") === "" || /^(presentation|none)$/.test(el.getAttribute("role") || ""),
    isImage: el.tagName === "IMG" || el.getAttribute("role") === "img",
  });
  const labelOf = (el) =>
    clip(norm(el.getAttribute("aria-label") || el.textContent || el.getAttribute("title") || el.getAttribute("value") || ""), 40);
  const api = { selectorOf, infoOf };
  globalThis[opts.globalKey] = api;

  // Visually hidden boxes (sr-only, skip links) are not targets a pointer reaches.
  const HIDDEN_CLIP = /^(rect\(0(px)?,? 0(px)?,? 0(px)?,? 0(px)?\)|inset\(\s*(?:(?:50|100)%\s*)+\))/;
  const hiddenByBox = (el) => {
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
  const visibleRect = (el) => {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || hiddenByBox(el)) return null;
    if (typeof el.checkVisibility === "function") {
      return el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ? r : null;
    }
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.display === "none" || s.visibility === "hidden" || parseFloat(s.opacity) === 0) return null;
    }
    return r;
  };

  // ---- Keyboard focus: one probe per Tab press, run from Node. ----
  const deepActive = () => {
    let a = document.activeElement;
    while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement;
    return a;
  };
  const insideOf = (el, node) => {
    for (let n = node; n; n = n.parentNode || n.host) if (n === el) return true;
    return false;
  };
  const deepElementAt = (x, y) => {
    let hit = document.elementFromPoint(x, y);
    while (hit && hit.shadowRoot) {
      const inner = hit.shadowRoot.elementFromPoint(x, y);
      if (!inner || inner === hit) break;
      hit = inner;
    }
    return hit;
  };
  const focusState = { seen: new WeakSet(), last: null, snap: null };
  // What can draw a focus indicator: outline, shadow, border and background, on a box or its ::before/::after.
  // A line that is not drawn (style none or zero width) counts as absent, whatever its color or offset.
  const lineSig = (s, p) =>
    s[`${p}Style`] === "none" || s[`${p}Style`] === "hidden" || parseFloat(s[`${p}Width`]) === 0
      ? "none"
      : [s[`${p}Style`], s[`${p}Width`], s[`${p}Color`], p === "outline" ? s.outlineOffset : ""].join(" ");
  const sigOf = (el, pseudo) => {
    const s = getComputedStyle(el, pseudo);
    const parts = [
      lineSig(s, "outline"), s.boxShadow, lineSig(s, "borderTop"), lineSig(s, "borderRight"), lineSig(s, "borderBottom"), lineSig(s, "borderLeft"),
      s.backgroundColor, s.backgroundImage,
    ];
    if (pseudo) parts.push(s.content, s.display, s.opacity);
    return parts.join("|");
  };
  // The element and its ancestors below body, with the styles that could carry its indicator.
  const ringSnapshot = (el) => {
    const list = [];
    for (let e = el; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
      list.push({ e, box: sigOf(e), before: sigOf(e, "::before"), after: sigOf(e, "::after") });
    }
    return list;
  };
  // The containing block of an absolutely positioned box inside `el` (el included): the nearest positioned
  // or transformed one, else the viewport.
  const containingBlock = (el) => {
    for (let e = el; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.position !== "static" || s.transform !== "none") return e.getBoundingClientRect();
    }
    return null;
  };
  // kind: none (nothing but the page has focus), same (focus did not move), seen (back on an element
  // already visited), new (first visit: carries the clip to compare and whether it is entirely covered).
  api.focusProbe = () => {
    const el = deepActive();
    if (!el || el === document.body || el === document.documentElement) return { kind: "none" };
    // Focus inside a frame: the page only sees the frame element, and Tab moves through its controls.
    if (el.tagName === "IFRAME" || el.tagName === "FRAME") return { kind: "frame" };
    const same = el === focusState.last;
    const seen = focusState.seen.has(el);
    focusState.last = el;
    focusState.seen.add(el);
    const out = { kind: same ? "same" : seen ? "seen" : "new", selector: selectorOf(el), label: labelOf(el), clip: null, obscured: false };
    if (out.kind !== "new") return out;
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    // A box too small to see, fully transparent or visually hidden (the indicator sits on a sibling): not judged.
    if (r.width < 1 || r.height < 1 || parseFloat(s.opacity) === 0 || hiddenByBox(el)) return out;
    const vw = document.documentElement.clientWidth;
    const vh = innerHeight;
    const x0 = Math.max(0, Math.floor(r.left - opts.clipGrow));
    const y0 = Math.max(0, Math.floor(r.top - opts.clipGrow));
    const x1 = Math.min(vw, Math.ceil(r.right + opts.clipGrow));
    const y1 = Math.min(vh, Math.ceil(r.bottom + opts.clipGrow));
    if (x1 > x0 && y1 > y0) {
      out.clip = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
      focusState.snap = { el, list: ringSnapshot(el) };
    }
    if (s.pointerEvents === "none") return out;
    // Nine points: corners (1 px inside), edge midpoints, centre. Points outside the viewport are not tested.
    const inX = r.width >= 3 ? 1 : 0;
    const inY = r.height >= 3 ? 1 : 0;
    const xs = [r.left + inX, (r.left + r.right) / 2, r.right - inX];
    const ys = [r.top + inY, (r.top + r.bottom) / 2, r.bottom - inY];
    const labels = el.labels ? [...el.labels] : [];
    let tested = 0;
    let shown = 0;
    for (const x of xs) {
      for (const y of ys) {
        if (x < 0 || y < 0 || x >= vw || y >= vh) continue;
        tested += 1;
        const hit = deepElementAt(x, y);
        if (hit && (insideOf(el, hit) || labels.some((l) => insideOf(l, hit)))) shown += 1;
      }
    }
    out.obscured = tested > 0 && shown === 0;
    return out;
  };
  // Moves focus off the current element and back, so the same box can be pictured without it.
  api.blurFocus = () => {
    const el = deepActive();
    if (el && el !== document.body) el.blur();
  };
  // Called with focus moved off: the clip of the last new stop, grown to the nearest box (the element or an
  // ancestor) whose indicator styles changed with focus, or to the containing block of a positioned
  // ::before/::after that changed (a stretched link's ring). Capped at the viewport. Null without a stop.
  api.focusClip = ({ clip }) => {
    const snap = focusState.snap;
    if (!snap || !snap.el.isConnected) return clip;
    let region = null;
    for (const { e, box, before, after } of snap.list) {
      if (!e.isConnected) continue;
      if (sigOf(e) !== box) {
        region = e.getBoundingClientRect();
        break;
      }
      const pseudo = sigOf(e, "::before") !== before ? "::before" : sigOf(e, "::after") !== after ? "::after" : null;
      if (pseudo) {
        const pos = getComputedStyle(e, pseudo).position;
        region = pos === "fixed" ? null : pos === "absolute" ? containingBlock(e) : e.getBoundingClientRect();
        if (pos === "fixed" || (pos === "absolute" && !region)) region = { left: 0, top: 0, right: Infinity, bottom: Infinity };
        break;
      }
    }
    if (!region) return clip;
    const vw = document.documentElement.clientWidth;
    const vh = innerHeight;
    const x0 = Math.max(0, Math.floor(Math.min(clip.x, region.left - opts.clipGrow)));
    const y0 = Math.max(0, Math.floor(Math.min(clip.y, region.top - opts.clipGrow)));
    const x1 = Math.min(vw, Math.ceil(Math.max(clip.x + clip.width, region.right + opts.clipGrow)));
    const y1 = Math.min(vh, Math.ceil(Math.max(clip.y + clip.height, region.bottom + opts.clipGrow)));
    return x1 > x0 && y1 > y0 ? { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } : clip;
  };
  api.refocus = () => {
    if (focusState.last && focusState.last.isConnected) focusState.last.focus({ preventScroll: true });
  };

  // ---- Reflow (WCAG 1.4.10) ----
  const EXEMPT_2D = "table, pre, code, canvas, svg, video, iframe, img, [role=img], [role=application]";
  // A box that clips its content and itself fits inside the width keeps the page from scrolling sideways.
  const clippedWithin = (el, width) => {
    for (let p = el.parentElement; p; p = p.parentElement) {
      if (p === document.body || p === document.documentElement) break;
      if (getComputedStyle(p).overflowX !== "visible" && p.getBoundingClientRect().right <= width + 0.5) return true;
    }
    return false;
  };
  api.reflowProbe = ({ width, maxScanned }) => {
    const all = document.querySelectorAll("*");
    const scanned = Math.min(all.length, maxScanned);
    const over = new Set();
    for (let i = 0; i < scanned; i += 1) {
      const el = all[i];
      const r = el.getBoundingClientRect();
      if ((r.width === 0 && r.height === 0) || r.right <= width + 0.5) continue;
      if (el.closest(EXEMPT_2D) || clippedWithin(el, width)) continue;
      // Content nobody can see or reach (a closed off-canvas drawer) does not make anyone scroll sideways.
      if (el.closest("[inert], [aria-hidden=true]")) continue;
      if (typeof el.checkVisibility === "function" && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      over.add(el);
    }
    // The outermost box of each run of offenders, once per selector.
    const offenders = [];
    for (const el of over) {
      if (!over.has(el.parentElement)) {
        const sel = selectorOf(el);
        if (!offenders.includes(sel)) offenders.push(sel);
      }
    }
    return { scrollWidth: document.documentElement.scrollWidth, offenders, scanned, total: all.length };
  };

  // ---- Text spacing (WCAG 1.4.12) ----
  const rectsMeet = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
  // The area the element's text can show in: cut by the element itself and every ancestor that clips
  // (overflow other than visible; html and body excepted). Text spilling out of a box that does not clip stays.
  const clipArea = (el) => {
    const box = { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity };
    for (let p = el; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.overflowX === "visible" && s.overflowY === "visible") continue;
      const pr = p.getBoundingClientRect();
      if (s.overflowX !== "visible") {
        box.left = Math.max(box.left, pr.left);
        box.right = Math.min(box.right, pr.right);
      }
      if (s.overflowY !== "visible") {
        box.top = Math.max(box.top, pr.top);
        box.bottom = Math.min(box.bottom, pr.bottom);
      }
    }
    return box;
  };
  // The part of the box an ancestor with overflow other than visible does not cut away (html and body excepted).
  const visibleBox = (el) => {
    const r = el.getBoundingClientRect();
    const a = clipArea(el.parentElement);
    return { left: Math.max(r.left, a.left), top: Math.max(r.top, a.top), right: Math.min(r.right, a.right), bottom: Math.min(r.bottom, a.bottom) };
  };
  // A box laid out in the normal flow: neither it nor an ancestor is absolute, fixed, sticky or transformed.
  // Out-of-flow boxes (a designed card deck, a carousel slide) are placed on purpose and may overlap.
  const IDENTITY = /^matrix\(1, 0, 0, 1, 0, 0\)$/;
  const flowMemo = new Map();
  const inFlow = (el) => {
    if (!el || el === document.body || el === document.documentElement) return true;
    if (flowMemo.has(el)) return flowMemo.get(el);
    const s = getComputedStyle(el);
    const moved = (s.transform !== "none" && !IDENTITY.test(s.transform)) || s.translate !== "none" || s.rotate !== "none" || s.scale !== "none";
    const own = !/^(absolute|fixed|sticky)$/.test(s.position) && !moved;
    const v = own && inFlow(el.parentElement);
    flowMemo.set(el, v);
    return v;
  };
  // The rects of the element's own text (its direct text nodes), cut to the area it can show in.
  const textRects = (el) => {
    const box = clipArea(el);
    const out = [];
    for (const c of el.childNodes) {
      if (c.nodeType !== Node.TEXT_NODE || !LETTER.test(c.nodeValue)) continue;
      const range = document.createRange();
      range.selectNodeContents(c);
      for (const r of range.getClientRects()) {
        const cut = { left: Math.max(r.left, box.left), top: Math.max(r.top, box.top), right: Math.min(r.right, box.right), bottom: Math.min(r.bottom, box.bottom) };
        if (cut.right - cut.left > 0 && cut.bottom - cut.top > 0) out.push(cut);
      }
    }
    return out;
  };
  const boundsOf = (rects) =>
    rects.length === 0
      ? null
      : rects.reduce((a, r) => ({ left: Math.min(a.left, r.left), top: Math.min(a.top, r.top), right: Math.max(a.right, r.right), bottom: Math.max(a.bottom, r.bottom) }));
  api.spacingProbe = ({ css, maxScanned, maxBlocks }) => {
    const all = document.querySelectorAll("body *");
    const scanned = Math.min(all.length, maxScanned);
    const clippers = [];
    const blocks = [];
    let totalBlocks = 0;
    for (let i = 0; i < scanned; i += 1) {
      const el = all[i];
      if (SKIP_TAGS.test(el.tagName)) continue;
      const s = getComputedStyle(el);
      if (s.display === "none") continue;
      const ariaHidden = Boolean(el.closest("[aria-hidden=true]"));
      if (!ariaHidden && (/^(hidden|clip)$/.test(s.overflowX) || /^(hidden|clip)$/.test(s.overflowY)) && LETTER.test(el.textContent)) clippers.push(el);
      // Only blocks that have a box now: one inside a collapsed or hidden ancestor has none, and would
      // "appear" as an overlap when the style change reflows the page.
      // Flow blocks only: not inline, in the normal flow, not in an aria-hidden subtree (a duplicated ticker list).
      if (s.display !== "inline" && s.visibility !== "hidden" && !ariaHidden && inFlow(el) && [...el.childNodes].some((c) => c.nodeType === Node.TEXT_NODE && LETTER.test(c.nodeValue))) {
        const r = visibleBox(el);
        if (r.right - r.left > 0 && r.bottom - r.top > 0 && (typeof el.checkVisibility !== "function" || el.checkVisibility({ visibilityProperty: true }))) {
          totalBlocks += 1;
          if (blocks.length < maxBlocks) blocks.push(el);
        }
      }
    }
    const overflows = (el) => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
    const snap = () => {
      const text = blocks.map(textRects);
      return { over: clippers.map(overflows), boxes: blocks.map(visibleBox), text, bounds: text.map(boundsOf) };
    };
    const before = snap();
    const style = document.createElement("style");
    style.textContent = css;
    document.head.appendChild(style);
    const after = snap();
    const clipped = clippers
      .map((el, i) => ({ el, i }))
      .filter(({ i }) => !before.over[i] && after.over[i])
      .map(({ el }) => ({ selector: selectorOf(el), text: clip(norm(el.textContent), 40) }));
    const overlapped = [];
    for (let i = 0; i < blocks.length; i += 1) {
      for (let j = i + 1; j < blocks.length; j += 1) {
        if (blocks[i].contains(blocks[j]) || blocks[j].contains(blocks[i])) continue;
        // Pairs whose boxes already met before the override are a layout choice, not a spacing failure.
        // After it, the text itself must meet: lines of one block over lines of the other.
        const bi = after.bounds[i];
        const bj = after.bounds[j];
        if (!bi || !bj || !rectsMeet(bi, bj) || rectsMeet(before.boxes[i], before.boxes[j])) continue;
        if (after.text[i].some((a) => after.text[j].some((b) => rectsMeet(a, b)))) {
          overlapped.push({ selector: `${selectorOf(blocks[i])} and ${selectorOf(blocks[j])}`, text: clip(norm(blocks[i].textContent), 40) });
        }
      }
    }
    return { clipped, overlapped, scanned, total: all.length, totalBlocks, blocks: blocks.length };
  };

  // Helpers only: another page of the same document gets the probes without the page-wide measurements.
  if (opts.helpersOnly) return null;

  const headings = [];
  for (const h of document.querySelectorAll("h1, h2, h3, h4, h5, h6, [role=heading]")) {
    // Only what takes a heading out of the outline hides it: display none, visibility hidden, aria-hidden.
    // A visually hidden (sr-only) heading is still a heading.
    if (h.closest("[aria-hidden=true]")) continue;
    if (typeof h.checkVisibility === "function" ? !h.checkVisibility({ visibilityProperty: true }) : getComputedStyle(h).display === "none") continue;
    const level = /^H[1-6]$/.test(h.tagName) ? Number(h.tagName[1]) : Number(h.getAttribute("aria-level")) || 2;
    headings.push({ level, text: clip(norm(h.textContent)) });
  }

  // A link in a sentence: it is display inline, and the text of its own line context has letters
  // outside any control. That text is the block's own text nodes plus those of inline descendants;
  // nested block-level children are other line contexts and do not count.
  const inSentence = (el) => {
    if (el.tagName !== "A" || getComputedStyle(el).display !== "inline") return false;
    let block = el.parentElement;
    while (block && getComputedStyle(block).display === "inline") block = block.parentElement;
    if (!block) return false;
    const hasWords = (node) => {
      for (const child of node.childNodes) {
        if (child.nodeType === Node.TEXT_NODE) {
          if (LETTER.test(child.nodeValue)) return true;
        } else if (child.nodeType === Node.ELEMENT_NODE) {
          if (child === el || SKIP_TAGS.test(child.tagName) || child.matches(TARGET_SEL)) continue;
          if (getComputedStyle(child).display === "inline" && hasWords(child)) return true;
        }
      }
      return false;
    };
    return hasWords(block);
  };
  // True when the author gave the control a size: width or height attribute, inline style, or a matching style rule.
  const given = (v) => Boolean(v) && v !== "auto";
  const authorSized = (el) => {
    if (el.hasAttribute("width") || el.hasAttribute("height") || given(el.style.width) || given(el.style.height)) return true;
    const visit = (rules) => {
      for (const rule of rules) {
        // A style rule has an (empty) cssRules list too, so test for the style first.
        if (rule.style && rule.selectorText) {
          if (given(rule.style.width) || given(rule.style.height)) {
            try {
              if (el.matches(rule.selectorText)) return true;
            } catch { /* a selector this browser cannot parse */ }
          }
        }
        if (rule.cssRules && rule.cssRules.length > 0 && (!rule.media || matchMedia(rule.media.mediaText).matches)) {
          if (visit(rule.cssRules)) return true;
        }
      }
      return false;
    };
    for (const sheet of document.styleSheets) {
      let rules;
      try {
        rules = sheet.cssRules;
      } catch {
        continue; // a cross-origin sheet that cannot be read
      }
      if (visit(rules)) return true;
    }
    return false;
  };

  const circleHitsBox = (cx, cy, r, b) => {
    const dx = Math.max(b.left - cx, 0, cx - b.right);
    const dy = Math.max(b.top - cy, 0, cy - b.bottom);
    return dx * dx + dy * dy < r * r;
  };

  let targets = [];
  let totalTargets = 0;
  if (Number.isFinite(opts.minPx) && opts.minPx > 0) {
    const min = opts.minPx;
    const all = [];
    for (const el of document.querySelectorAll(TARGET_SEL)) {
      if (el.disabled || el.getAttribute("aria-disabled") === "true") continue;
      const r = visibleRect(el);
      if (!r) continue;
      totalTargets += 1;
      if (all.length >= opts.maxTargets) continue;
      all.push({ el, r });
    }
    const small = all.filter(({ el, r }) => {
      if (r.width >= min && r.height >= min) return false;
      // A native checkbox or radio keeps its size from the browser (user agent control exception),
      // unless the author set its width or height.
      if (el.tagName === "INPUT" && /^(checkbox|radio)$/.test(el.type) && getComputedStyle(el).appearance !== "none" && !authorSized(el)) return false;
      return !inSentence(el);
    });
    const smallSet = new Set(small.map((s) => s.el));
    const centre = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
    targets = small
      .filter(({ el, r }) => {
        const c = centre(r);
        // The spacing exception: a circle of min px on this box meets no other target's box and no other undersized target's circle.
        const clear = all.every((o) => {
          if (o.el === el || o.el.contains(el) || el.contains(o.el)) return true;
          if (circleHitsBox(c.x, c.y, min / 2, o.r)) return false;
          if (smallSet.has(o.el)) {
            const oc = centre(o.r);
            if (Math.hypot(oc.x - c.x, oc.y - c.y) < min) return false;
          }
          return true;
        });
        return !clear;
      })
      .map(({ el, r }) => ({ selector: selectorOf(el), label: labelOf(el), w: round(r.width), h: round(r.height) }));
  }

  // Visible img elements with both rendered sides at least minSidePx (from the rule data), and whether each is
  // marked decorative: alt="" (unless a named wrapper with role img names it), role presentation or none, or inside
  // an aria-hidden subtree. Off without the cutoff.
  // treatment (opts.treatment: { filters, blends } from the CR14 rule data, or null): the color-changing filter
  // functions of the image or an ancestor up to its nearest section, article or body, and its mix-blend-mode
  // when not normal, as one text; null when none.
  // The identity value of each color filter function (CSS Filter Effects: the function leaves the image as it
  // is); an omitted argument is the function's default, never the identity except for hue-rotate. url() always
  // counts.
  const FILTER_IDENTITY = { grayscale: 0, sepia: 0, invert: 0, saturate: 1, contrast: 1, brightness: 1, "hue-rotate": 0 };
  const identity = (name, arg) => {
    if (!(name in FILTER_IDENTITY)) return false;
    const a = arg.trim();
    if (a === "") return name === "hue-rotate";
    const n = parseFloat(a);
    if (!Number.isFinite(n)) return false;
    return (a.endsWith("%") ? n / 100 : n) === FILTER_IDENTITY[name];
  };
  // The top-level name(argument) calls of a filter value, in order. Parentheses are counted to any depth and
  // a quoted string (a url) is skipped whole, so an argument that holds its own calls or parentheses never hides
  // the function after it.
  const filterCalls = (text) => {
    const calls = [];
    const s = String(text);
    let i = 0;
    while (i < s.length) {
      const m = /[a-z-]+\(/y;
      m.lastIndex = i;
      const hit = m.exec(s);
      if (!hit) { i += 1; continue; }
      const name = hit[0].slice(0, -1);
      let depth = 1;
      let j = i + hit[0].length;
      const from = j;
      let quote = null;
      for (; j < s.length && depth > 0; j += 1) {
        const c = s[j];
        if (quote) {
          if (c === "\\") j += 1;
          else if (c === quote) quote = null;
        } else if (c === '"' || c === "'") quote = c;
        else if (c === "(") depth += 1;
        else if (c === ")") depth -= 1;
      }
      if (depth > 0) break;
      calls.push([name, s.slice(from, j - 1)]);
      i = j;
    }
    return calls;
  };
  const treatmentOf = (el) => {
    const rule = opts.treatment;
    if (!rule || !Array.isArray(rule.filters)) return null;
    const names = [];
    let blend = null;
    for (let node = el; node && node.nodeType === 1; node = node.parentElement) {
      const cs = getComputedStyle(node);
      for (const [name, arg] of filterCalls(cs.filter)) {
        if (identity(name, arg)) continue;
        if (rule.filters.includes(name) && !names.includes(name)) names.push(name);
      }
      if (rule.blends === true && !blend && cs.mixBlendMode && cs.mixBlendMode !== "normal") blend = cs.mixBlendMode;
      if (/^(section|article|body)$/i.test(node.tagName) && node !== el) break;
    }
    const parts = [...names, ...(blend ? ["mix-blend-mode " + blend] : [])];
    return parts.length > 0 ? parts.join(", ") : null;
  };
  // The last path segment of an image's full address, for naming an image that has no alt: query, fragment and
  // host dropped, decoded when percent-encoded, whitespace collapsed, clipped to 40. A data: or blob: source, or
  // an address with no path segment, has no name ("").
  const fileNameOf = (el) => {
    // No source at all would resolve to the page itself and name the image after it.
    if (!(el.currentSrc || el.getAttribute("src"))) return "";
    try {
      const u = new URL(el.currentSrc || el.getAttribute("src") || "", document.baseURI);
      if (!/^(https?|file):$/.test(u.protocol)) return "";
      const seg = u.pathname.split("/").filter(Boolean).pop() || "";
      let name = seg;
      try { name = decodeURIComponent(seg); } catch { /* keep the raw segment */ }
      return clip(norm(name), 40);
    } catch {
      return "";
    }
  };
  // A photo with alt="" inside a wrapper with role img and a name (aria-label, or aria-labelledby pointing at text)
  // is the named image: the name sits on the wrapper so it is read once, and the photo is not decorative.
  const namedWrapper = (el) => {
    const w = el.parentElement?.closest("[role=img]");
    if (!w) return false;
    if (norm(w.getAttribute("aria-label"))) return true;
    const ids = norm(w.getAttribute("aria-labelledby")).split(" ").filter(Boolean);
    return ids.some((id) => norm(document.getElementById(id)?.textContent));
  };
  const largeImages = [];
  let totalLarge = 0;
  if (Number.isFinite(opts.minSidePx) && opts.minSidePx > 0) {
    for (const el of document.querySelectorAll("img")) {
      const r = visibleRect(el);
      if (!r || r.width < opts.minSidePx || r.height < opts.minSidePx) continue;
      totalLarge += 1;
      if (largeImages.length >= opts.maxImages) continue;
      const info = infoOf(el);
      largeImages.push({
        selector: info.selector,
        src: info.src.slice(0, 200),
        alt: clip(norm(el.getAttribute("alt")), 40),
        fileName: fileNameOf(el),
        decorative: (info.decorative && !namedWrapper(el)) || Boolean(el.closest("[aria-hidden=true]")),
        widthPx: round(r.width),
        heightPx: round(r.height),
        treatment: treatmentOf(el),
      });
    }
  }

  return {
    title: document.title,
    lang: (document.documentElement.getAttribute("lang") || "").trim(),
    headings,
    targets,
    totalTargets,
    largeImages,
    totalLarge,
  };
}
