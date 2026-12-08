// Evaluated inside a case page as one function expression, (composition, defs) => ({ tag, inject, read }), where
// composition is the value of in-page/composition.js and defs the definitions of src/measure/cases.mjs
// (EXTREME_DEFS); compose it as `(${extreme})(${composition}, ${JSON.stringify(EXTREME_DEFS)})`. Plain script,
// no imports, no trailing semicolon. Case pages run no page script; this library is our own DOM change inside
// the case page only: it never clicks, focuses, types, selects or submits, and sends nothing.
//
// Kept elements are those the composition walk keeps (read "seen", keepPinned) outside DECORATIVE (aria-hidden)
// subtrees: hidden, clipped, off-page and decorative content is never changed or reported; decorative text the
// walk keeps is read only for restDecorative.
// tag(): data-lazuli-x on body and every element in it, a sequential index in document order; returns the count.
// inject(kind, params) -> { lists, added, shortLists, cut, removed } for kind "base", "growth", "long-text",
// "empty", "one", "many". shortLists: the lists many filled with fewer than MANY_ITEMS items. removed lists the data-lazuli-x of every element removed, descendants included. The k-th copy of an
// item (many) has its data-lazuli-x and those of its descendants rewritten to <original>~c<k> and its id
// attributes removed, so every copy stays apart and is compared through its original. The caller runs
// the at-rest walk again (restStill) before read().
// read() -> { overflowX, clippedX, texts: { id, selector, text, spills, cut, whole, bleeds, pastRight, right }[], restDecorative, kept, overlaps,
// rectsCut, away, fonts, sheets, brokenImages }. restDecorative: { selector, text }[], the decorative text elements
// the walk keeps whose box crosses the left or right edge, with the gate of bleeds; read only, no case changes them. overflowX: how far the page scrolls sideways, null when the
// viewport hides its sideways overflow (html, or body when html is visible, has overflow-x hidden or clip, as
// composition reads it); clippedX: on such a page, how far the content runs past the clipped right edge, else
// null. whole: every line box of the text was read for overlap. bleeds:
// the text's box (its element's box joined with its line boxes) is partly in the viewport and crosses its left
// or right edge by more than ALIGN_PX, on a page that does not scroll sideways (the gate of composition's bleeds); pastRight: that box's right edge passes the viewport by more than ALIGN_PX; right: that edge in px. away: the
// tagged text elements the walk did not keep whose every line box lies outside the padding box of a hidden or
// clip ancestor, walked by containing block. fonts: the font faces loaded, loading or failed; sheets: the
// linked stylesheets and how many rules each holds; brokenImages: the ids of images that failed.
(composition, defs) => {
  const {
    SLACK_PX, ALIGN_PX, MANY_ITEMS, LIST_SELECTOR, NOT_LIST, REPEATED_MIN, LABEL_SCOPE, HEADING_SCOPE, DECORATIVE, INLINE_ITEMS,
    LONG_LABEL, LONG_HEADING, LONG_TEXT, GROWTH_FILL, MAX_LISTS, MAX_CLONE_ELEMENTS, MAX_RECTS,
  } = defs;
  const ATTR = "data-lazuli-x";
  const COPY = "~c";
  const INPUT_BUTTONS = new Set(["button", "submit", "reset"]);
  const CLIPS = new Set(["hidden", "clip"]);
  const SCROLLS = new Set(["auto", "scroll", "overlay"]);

  const INLINE = new Set(INLINE_ITEMS);
  const seenEls = () => composition({ read: "seen", keepPinned: true });
  const keptEls = () => seenEls().filter((el) => !el.closest(DECORATIVE));
  const idOf = (el) => el.getAttribute(ATTR);
  const ownTexts = (el) => [...el.childNodes].filter((n) => n.nodeType === 3 && /\S/.test(n.nodeValue));
  const isInputButton = (el) => el.tagName === "INPUT" && INPUT_BUTTONS.has((el.getAttribute("type") || "").toLowerCase());
  const collapse = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
  const byId = (a, b) => a.localeCompare(b, "en", { numeric: true });
  // The same selector words the composition readers use.
  const selectorOf = (el) => {
    const tag = el.tagName.toLowerCase();
    if (el.id) return `${tag}#${CSS.escape(el.id)}`;
    const first = (el.getAttribute("class") || "").split(/\s+/).find(Boolean);
    if (first) return `${tag}.${CSS.escape(first)}`;
    const block = el.getAttribute("data-block");
    return block ? `${tag}[data-block="${block}"]` : tag;
  };

  const tag = () => {
    let i = 0;
    for (const el of [document.body, ...document.body.querySelectorAll("*")]) el.setAttribute(ATTR, String(i++));
    return i;
  };

  // The text plus a space plus GROWTH_FILL words until the length reaches ceil(length * growth).
  const grow = (text, growth) => {
    const target = Math.ceil(text.length * growth);
    let out = text;
    for (let i = 0; out.length < target; i++) out += ` ${GROWTH_FILL[i % GROWTH_FILL.length]}`;
    return out;
  };

  const removedIds = (el) => [el, ...el.querySelectorAll(`[${ATTR}]`)].map(idOf).filter((id) => id !== null);

  // Lists: LIST_SELECTOR, or an element with REPEATED_MIN or more kept element children sharing tag and class
  // list (body excluded: its children are the page, not items); kept, outside NOT_LIST; a list inside an item of
  // an earlier list is part of that item. Items are block-level: a child whose computed display is in
  // INLINE_ITEMS is never an item. The first MAX_LISTS in document order.
  const findLists = (kept, keptSet, cut) => {
    const found = [];
    for (const el of kept) {
      if (el.closest(NOT_LIST)) continue;
      const items = [...el.children].filter((c) => keptSet.has(c) && !INLINE.has(getComputedStyle(c).display));
      if (items.length === 0) continue;
      let list = el.matches(LIST_SELECTOR);
      if (!list && el !== document.body) {
        const groups = new Map();
        for (const c of items) {
          const key = `${c.tagName} ${(c.getAttribute("class") || "").split(/\s+/).filter(Boolean).sort().join(" ")}`;
          groups.set(key, (groups.get(key) ?? 0) + 1);
        }
        list = [...groups.values()].some((n) => n >= REPEATED_MIN);
      }
      if (!list || found.some((f) => f.el.contains(el))) continue;
      found.push({ el, items });
    }
    if (found.length > MAX_LISTS) cut.push(`${found.length} lists were found; only the first ${MAX_LISTS} were changed.`);
    return found.slice(0, MAX_LISTS);
  };

  const inject = (kind, params = {}) => {
    const out = { lists: 0, added: 0, shortLists: 0, cut: [], removed: [] };
    if (kind === "base") return out;
    const kept = keptEls();
    const keptSet = new Set(kept);
    if (kind === "growth") {
      const growth = params.growth;
      if (!Number.isFinite(growth)) throw new Error("the growth case needs a finite growth factor");
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const nodes = [];
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (/\S/.test(n.nodeValue) && keptSet.has(n.parentElement)) nodes.push(n);
      }
      for (const n of nodes) {
        const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(n.nodeValue);
        n.nodeValue = m[1] + grow(m[2], growth) + m[3];
      }
      for (const el of kept) {
        if (isInputButton(el) && el.value.trim()) el.value = grow(el.value, growth);
      }
      return out;
    }
    if (kind === "long-text") {
      for (const el of kept) {
        if (isInputButton(el)) {
          el.value = LONG_LABEL;
          continue;
        }
        const n = ownTexts(el)[0];
        if (!n) continue;
        n.nodeValue = el.closest(LABEL_SCOPE) ? LONG_LABEL : el.closest(HEADING_SCOPE) ? LONG_HEADING : LONG_TEXT;
      }
      return out;
    }
    if (kind !== "empty" && kind !== "one" && kind !== "many") throw new Error(`unknown case: ${kind}`);
    const lists = findLists(kept, keptSet, out.cut);
    out.lists = lists.length;
    let budget = MAX_CLONE_ELEMENTS;
    for (const { el, items } of lists) {
      const spent = budget < MAX_CLONE_ELEMENTS;
      if (kind === "empty" || kind === "one") {
        for (const item of kind === "empty" ? items : items.slice(1)) {
          out.removed.push(...removedIds(item));
          item.remove();
        }
        continue;
      }
      const first = items[0];
      const size = 1 + first.querySelectorAll("*").length;
      const want = MANY_ITEMS - items.length;
      if (want <= 0) continue;
      const frag = document.createDocumentFragment();
      let n = 0;
      while (n < want && budget - size >= 0) {
        const copy = first.cloneNode(true);
        for (const c of [copy, ...copy.querySelectorAll("*")]) {
          const id = idOf(c);
          if (id !== null) c.setAttribute(ATTR, `${id.split("~")[0]}${COPY}${n + 1}`);
          c.removeAttribute("id");
        }
        frag.appendChild(copy);
        budget -= size;
        n += 1;
      }
      items[items.length - 1].after(frag);
      out.added += n;
      if (n < want) {
        out.shortLists += 1;
        // The reason: this item alone, or the copies already added to earlier lists.
        const why = spent && size * want <= MAX_CLONE_ELEMENTS ? `the copies in earlier lists reached ${MAX_CLONE_ELEMENTS} elements` : `one item has ${size} elements`;
        out.cut.push(`${n} items were added to ${selectorOf(el)}, not ${MANY_ITEMS}: ${why}.`);
      }
    }
    return out;
  };

  // ---- reading ----
  const rectsOf = (nodes) =>
    nodes.flatMap((n) => {
      const range = document.createRange();
      range.selectNodeContents(n);
      return [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
    });
  // For the overlap reading only: a line box's vertical extent clamped to the element's computed line-height,
  // centred on the content area, when that line-height is a length smaller than the box (at
  // tight leading the content area is taller than the line).
  const lineBox = (r, lineHeight) => {
    const lh = parseFloat(lineHeight);
    if (!(lh > 0) || lh >= r.height) return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    const mid = (r.top + r.bottom) / 2;
    return { left: r.left, right: r.right, top: mid - lh / 2, bottom: mid + lh / 2 };
  };
  // The nearest ancestor-or-self whose display is not inline or contents.
  const containerOf = (el) => {
    let c = el;
    while (c && c !== document.body) {
      const d = getComputedStyle(c).display;
      if (d !== "inline" && d !== "contents") return c;
      c = c.parentElement;
    }
    return document.body;
  };
  // A box that is the containing block of absolutely positioned (abs) or fixed descendants.
  const holdsFixed = (s) =>
    s.transform !== "none" || s.filter !== "none" || s.perspective !== "none" ||
    (s.backdropFilter && s.backdropFilter !== "none") || /paint|layout|strict|content/.test(s.contain) ||
    /transform|perspective|filter/.test(s.willChange);
  // The next box up the containing-block chain: an absolute box skips static ancestors, a fixed box starts
  // from the viewport (null) unless an ancestor holds fixed descendants.
  const upOf = (el) => {
    const pos = getComputedStyle(el).position;
    if (pos !== "absolute" && pos !== "fixed") return el.parentElement;
    for (let a = el.parentElement; a; a = a.parentElement) {
      const s = getComputedStyle(a);
      if (holdsFixed(s) || (pos === "absolute" && s.position !== "static")) return a;
    }
    return null;
  };
  const paddingBox = (el, s) => {
    const r = el.getBoundingClientRect();
    return {
      left: r.left + parseFloat(s.borderLeftWidth), right: r.right - parseFloat(s.borderRightWidth),
      top: r.top + parseFloat(s.borderTopWidth), bottom: r.bottom - parseFloat(s.borderBottomWidth),
    };
  };
  // The hidden or clip boxes over a container, by containing block, each with the axes it clips. A scroll
  // box (auto, scroll) never cuts and ends the walk on its axis: what lies in it is reachable. html and body
  // pass their overflow to the viewport and are not walked.
  const clippersOf = (container) => {
    const out = [];
    const open = { x: true, y: true };
    for (let el = container; el && el !== document.body && el !== document.documentElement; el = upOf(el)) {
      const s = getComputedStyle(el);
      const x = open.x && CLIPS.has(s.overflowX);
      const y = open.y && CLIPS.has(s.overflowY);
      if (x || y) out.push({ x, y, box: paddingBox(el, s) });
      if (SCROLLS.has(s.overflowX)) open.x = false;
      if (SCROLLS.has(s.overflowY)) open.y = false;
      if (!open.x && !open.y) break;
    }
    return out;
  };
  // For the overlap reading only: the boxes that bound what of a container is painted, by containing block, each
  // with the axes it bounds. Hidden, clip and scroll boxes all bound it: what runs past a scroll box's foot lies
  // in its scrolling area and is not painted where it would meet the text under the box.
  const paintersOf = (container) => {
    const out = [];
    for (let el = container; el && el !== document.body && el !== document.documentElement; el = upOf(el)) {
      const s = getComputedStyle(el);
      const x = s.overflowX !== "visible";
      const y = s.overflowY !== "visible";
      if (x || y) out.push({ x, y, box: paddingBox(el, s) });
    }
    return out;
  };
  const painted = (r, bounds) => {
    const out = { ...r };
    for (const c of bounds) {
      if (c.x) {
        out.left = Math.max(out.left, c.box.left);
        out.right = Math.min(out.right, c.box.right);
      }
      if (c.y) {
        out.top = Math.max(out.top, c.box.top);
        out.bottom = Math.min(out.bottom, c.box.bottom);
      }
    }
    return out.right > out.left && out.bottom > out.top ? out : null;
  };
  const passes = (r, c) =>
    (c.x && (r.left < c.box.left - SLACK_PX || r.right > c.box.right + SLACK_PX)) ||
    (c.y && (r.top < c.box.top - SLACK_PX || r.bottom > c.box.bottom + SLACK_PX));
  // Entirely outside the clip on an axis it clips (an overlap of SLACK_PX or less is none).
  const outside = (r, c) =>
    (c.x && (r.right <= c.box.left + SLACK_PX || r.left >= c.box.right - SLACK_PX)) ||
    (c.y && (r.bottom <= c.box.top + SLACK_PX || r.top >= c.box.bottom - SLACK_PX));

  const cutOf = (container, rects) => {
    const s = getComputedStyle(container);
    if (s.textOverflow === "ellipsis" && container.scrollWidth - container.clientWidth > SLACK_PX) return "ellipsis";
    const clamp = s.webkitLineClamp;
    if (clamp && clamp !== "none" && container.scrollHeight - container.clientHeight > SLACK_PX) return "clamped";
    const clips = clippersOf(container);
    return rects.some((r) => clips.some((c) => passes(r, c))) ? "cut" : null;
  };
  const spillsOf = (container, rects) => {
    const s = getComputedStyle(container);
    const b = container.getBoundingClientRect();
    const vx = s.overflowX === "visible";
    const vy = s.overflowY === "visible";
    return rects.some(
      (r) =>
        (vx && (r.left < b.left - SLACK_PX || r.right > b.right + SLACK_PX)) ||
        (vy && (r.top < b.top - SLACK_PX || r.bottom > b.bottom + SLACK_PX)),
    );
  };

  // The text's box across: its element's box joined with its line boxes (a word can run out of its box).
  const across = (el, rects) => {
    const b = el.getBoundingClientRect();
    return { left: Math.min(b.left, ...rects.map((r) => r.left)), right: Math.max(b.right, ...rects.map((r) => r.right)) };
  };

  const read = () => {
    const seen = seenEls();
    const kept = seen.filter((el) => !el.closest(DECORATIVE));
    const keptSet = new Set(kept);
    const root = document.documentElement;
    const vw = root.clientWidth;
    // As composition's bleeds: a page that scrolls sideways (html, or body when html is visible, does not
    // hide that overflow) has no bleed.
    const { lockedX } = composition({ read: "viewport" });
    const sideways = root.scrollWidth > vw + ALIGN_PX && !lockedX;
    const crosses = (box) => !sideways && box.right > 0 && box.left < vw && (box.left < -ALIGN_PX || box.right > vw + ALIGN_PX);
    const restDecorative = [];
    for (const el of seen) {
      if (!el.closest(DECORATIVE)) continue;
      const nodes = ownTexts(el);
      if (nodes.length === 0 || !crosses(across(el, rectsOf(nodes)))) continue;
      restDecorative.push({ selector: selectorOf(el), text: collapse(nodes.map((n) => n.nodeValue).join(" ")).slice(0, 40) });
    }
    const entries = [];
    for (const el of kept) {
      const id = idOf(el);
      if (id === null) continue;
      const nodes = ownTexts(el);
      if (nodes.length === 0) continue;
      const rects = rectsOf(nodes);
      const container = containerOf(el);
      const box = across(el, rects);
      const pastRight = box.right > vw + ALIGN_PX;
      const bleeds = crosses(box);
      entries.push({
        el, rects, container,
        text: { id, selector: selectorOf(el), text: collapse(nodes.map((n) => n.nodeValue).join(" ")).slice(0, 40), spills: spillsOf(container, rects), cut: cutOf(container, rects), whole: true, bleeds, pastRight, right: box.right },
      });
    }
    // Overlaps over the first MAX_RECTS line boxes, in document order.
    const all = [];
    let rectsCut = false;
    for (let i = 0; i < entries.length; i++) {
      const lineHeight = getComputedStyle(entries[i].el).lineHeight;
      const bounds = paintersOf(entries[i].container);
      for (const rect of entries[i].rects) {
        const r = painted(lineBox(rect, lineHeight), bounds);
        if (r === null) continue;
        if (all.length >= MAX_RECTS) {
          rectsCut = true;
          entries[i].text.whole = false;
          break;
        }
        all.push({ i, r });
      }
      if (rectsCut) for (let k = i + 1; k < entries.length; k++) if (entries[k].rects.length) entries[k].text.whole = false;
      if (rectsCut) break;
    }
    all.sort((a, b) => a.r.top - b.r.top || a.i - b.i);
    const pairs = new Set();
    for (let a = 0; a < all.length; a++) {
      const A = all[a];
      for (let b = a + 1; b < all.length && all[b].r.top < A.r.bottom; b++) {
        const B = all[b];
        if (A.i === B.i) continue;
        const ea = entries[A.i].el;
        const eb = entries[B.i].el;
        if (ea.contains(eb) || eb.contains(ea)) continue;
        // One block container: one inline formatting context, where a wrap is not an overlap
        // (tight leading makes the content areas of two rows intersect).
        if (entries[A.i].container === entries[B.i].container) continue;
        const w = Math.min(A.r.right, B.r.right) - Math.max(A.r.left, B.r.left);
        const h = Math.min(A.r.bottom, B.r.bottom) - Math.max(A.r.top, B.r.top);
        if (w > SLACK_PX && h > SLACK_PX) pairs.add(JSON.stringify([entries[A.i].text.id, entries[B.i].text.id].sort(byId)));
      }
    }
    const overlaps = [...pairs].map((p) => JSON.parse(p)).sort((p, q) => byId(p[0], q[0]) || byId(p[1], q[1]));

    // Text elements the walk did not keep, cut away entirely by a hidden or clip box; decorative ones are
    // never read.
    const away = [];
    for (const el of document.body.querySelectorAll(`[${ATTR}]`)) {
      if (keptSet.has(el) || el.closest(DECORATIVE)) continue;
      const nodes = ownTexts(el);
      if (nodes.length === 0) continue;
      const rects = rectsOf(nodes);
      if (rects.length === 0) continue;
      const clips = clippersOf(containerOf(el));
      if (rects.every((r) => clips.some((c) => outside(r, c)))) away.push(idOf(el));
    }

    const fonts = [...new Set([...document.fonts].filter((f) => f.status !== "unloaded").map((f) => `${f.family} ${f.weight} ${f.style} ${f.stretch}: ${f.status}`))].sort();
    const sheets = [...document.querySelectorAll("link[rel~=stylesheet][href]")]
      .map((l) => {
        // The rules the sheet holds (a link that failed keeps an empty sheet); null when it cannot be read.
        let rules = null;
        try {
          rules = l.sheet ? l.sheet.cssRules.length : 0;
        } catch {
          rules = null;
        }
        return { href: l.href, rules };
      })
      .sort((a, b) => (a.href < b.href ? -1 : a.href > b.href ? 1 : 0));
    const brokenImages = [...new Set([...document.images].filter((img) => img.complete && img.naturalWidth === 0 && idOf(img) !== null).map(idOf))].sort(byId);
    return {
      overflowX: lockedX ? null : root.scrollWidth - root.clientWidth,
      clippedX: lockedX ? root.scrollWidth - root.clientWidth : null,
      texts: entries.map((e) => e.text),
      restDecorative,
      kept: kept.map(idOf).filter((id) => id !== null),
      overlaps,
      rectsCut,
      away: away.sort(byId),
      fonts,
      sheets,
      brokenImages,
    };
  };

  return { tag, inject, read };
}
