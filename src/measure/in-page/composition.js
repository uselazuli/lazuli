// Evaluated inside the page as a function expression: (opts, lookOf) => plain data. Plain script, no imports.
// The shared composition library (blocks, sections, coverage, body size) lives inside; opts.read picks
// the reader that turns it into plain data ("layout", "rhythm", "components", "forms", "actions", "piece",
// "motion", "chart", "viewport" or "pinned").
// opts.options true is the render-options reading: elements marked data-block are the option blocks. Without it
// the marks are ignored (a finished page measures as a page) and counted in the reader's marks.
// lookOf is the look.js function, injected as source by the caller:
// (${composition})(${JSON.stringify(opts)}, ${look}); only the components reader uses it.
// The forms reader (fields grouped by form) and the actions reader (every visible link, button and
// control) return plain data and never act on the page: no click, focus, input, change or submit.
// The motion reader (the animated elements the motion probe recorded, kept and in view, and the
// gradients on the screen) is read only too.
// No live function crosses back to Node. The one exception: the components reader with opts.elements
// true also returns the component elements, for CDP evaluation without returnByValue; page.evaluate
// callers (layout, rhythm) never set it.
// The piece reader (a derived piece at its canvas) reads the colors, image and symbol references of the
// elements the walk keeps, the html and body backgrounds, and the drawn shapes inside each inline svg (a use
// of an in-document symbol read with the paint its copy gets). Not read: pseudo-element colors (::before,
// ::after), colors inside images, canvas and filters, and paint that is not a color (a url() paint server,
// counted in a note).
// The content reader (buttons, links, headings and labels with their text as written, and alerts) is read
// only too. The seen reader returns the kept elements themselves (walk().seen less what offPage drops), for
// in-page callers only (extreme.js); Node never receives it.
// The chart reader lists the svg and canvas elements of chart size the walk keeps, with the shapes,
// texts and legend that paint in each svg; a canvas is a box and a name only (its pixels are never read here).
(opts, lookOf) => {
  // Measurement tolerance, not a rule cutoff: two edges within this many px are one edge.
  const ALIGN_PX = 2;
  // Coverage raster resolution, not a rule cutoff: areas are read on square cells of this many px.
  const CELL_PX = 8;

  // A letter or a digit: a numeral set large is a text block too.
  const LETTER = /[\p{L}\p{N}]/u;
  const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "HEAD", "TITLE", "META", "LINK", "IFRAME"]);
  const MEDIA = new Set(["IMG", "VIDEO", "CANVAS", "svg"]);
  const CONTROL = new Set(["BUTTON", "SELECT", "TEXTAREA", "INPUT"]);
  const HIDDEN_CLIP = /^(rect\(0(px)?,? 0(px)?,? 0(px)?,? 0(px)?\)|inset\(\s*(?:(?:50|100)%\s*)+\))/;
  const root = document.documentElement;
  const body = document.body;

  const selectorOf = (el) => {
    if (el.group) return el.group.map(selectorOf).join(" + ");
    const tag = el.tagName.toLowerCase();
    if (el.id) return `${tag}#${CSS.escape(el.id)}`;
    const first = (el.getAttribute("class") || "").split(/\s+/).find(Boolean);
    if (first) return `${tag}.${CSS.escape(first)}`;
    const block = el.getAttribute("data-block");
    return block ? `${tag}[data-block="${block}"]` : tag;
  };
  // Page coordinates of a client rect.
  const box = (r) => ({ x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height });
  // Pinned: a fixed box, or a sticky box that stands alone across its rows (a bar over the page). A sticky box that
  // shares its rows with a visible sibling in the flow (an index column beside the answers) is in the flow of its section: it
  // sticks only within its band and stays a part of it. A sticky box wrapped alone in its column (aside > nav) is
  // read through its wrappers: the climb goes up while the box (or its wrapper) is its parent's only child in the
  // flow, and stops at the first one that shares its rows with a sibling.
  const inFlowSiblings = (el) =>
    [...el.parentElement.children].filter((c) => {
      if (c === el) return false;
      // Only a sibling in the flow counts: an absolute or fixed box (a skip link, a closed drawer) shares no row.
      const pos = getComputedStyle(c).position;
      if (pos === "absolute" || pos === "fixed") return false;
      const o = c.getBoundingClientRect();
      return o.width > 0 && o.height > 0;
    });
  const besideSibling = (el) => {
    for (let e = el; e.parentElement && e !== body; e = e.parentElement) {
      const r = e.getBoundingClientRect();
      if (!(r.width > 0 && r.height > 0)) return false;
      const others = inFlowSiblings(e);
      if (others.some((c) => {
        const o = c.getBoundingClientRect();
        return o.top < r.bottom && r.top < o.bottom && (o.right <= r.left || o.left >= r.right);
      })) return true;
      if (others.length > 0) return false;
    }
    return false;
  };
  const pinned = (s, el) => s.position === "fixed" || (s.position === "sticky" && !(el && besideSibling(el)));
  // Visibility tolerance, not a rule cutoff: a clipping box this many px or less in both directions is a
  // visually hidden box (the sr-only pattern).
  const SR_ONLY_PX = 1;
  // A subtree that paints nothing: display none, opacity 0, or a visually hidden box (sr-only, skip
  // links). visibility: hidden is not pruned here: a descendant can set it back to visible and paint;
  // shown() drops each hidden element on its own.
  const hiddenTree = (el, s, r) => {
    if (s.display === "none" || parseFloat(s.opacity) === 0) return true;
    if (el === body) return false; // body's overflow propagates to the viewport; an app shell gives it no height
    const clips = s.overflowX !== "visible" || s.overflowY !== "visible";
    if (clips && r.width <= SR_ONLY_PX && r.height <= SR_ONLY_PX) return true;
    if (s.clip !== "auto" && HIDDEN_CLIP.test(s.clip)) return true;
    return s.clipPath !== "none" && HIDDEN_CLIP.test(s.clipPath);
  };
  const shown = (el) =>
    typeof el.checkVisibility === "function" ? el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) : true;
  const textOf = (nodes) => nodes.map((n) => n.nodeValue).join(" ").replace(/\s+/g, " ").trim();
  const rectsOf = (nodes) =>
    nodes.flatMap((n) => {
      const range = document.createRange();
      range.selectNodeContents(n);
      return [...range.getClientRects()].filter((x) => x.width > 0 && x.height > 0);
    });
  const union = (rects) => {
    const left = Math.min(...rects.map((r) => r.left));
    const top = Math.min(...rects.map((r) => r.top));
    return { left, top, width: Math.max(...rects.map((r) => r.right)) - left, height: Math.max(...rects.map((r) => r.bottom)) - top };
  };
  // A background image paints a face only through a layer that fills the box's height: one that repeats down it, or
  // whose height is auto, cover, contain, or reaches the height of the box (of its first line, for a box that
  // wraps). A layer that does not (an underline or a rule drawn as a background, like the link element's) marks the
  // words; it is not a button's face.
  const layers = (v) => v.split(/,(?![^(]*\))/).map((x) => x.trim());
  const imageFace = (s, el) => {
    if (s.backgroundImage === "none") return false;
    const images = layers(s.backgroundImage);
    const sizes = layers(s.backgroundSize);
    const repeats = layers(s.backgroundRepeat);
    const boxH = el.getClientRects()[0]?.height ?? el.getBoundingClientRect().height;
    return images.some((image, i) => {
      if (image === "none") return false;
      const repeat = repeats[i % repeats.length].split(/\s+/);
      const down = repeat.length === 1 ? /^(repeat|repeat-y|round|space)$/.test(repeat[0]) : /^(repeat|round|space)$/.test(repeat[1]);
      if (down) return true;
      const size = sizes[i % sizes.length].split(/\s+/);
      if (/^(cover|contain)$/.test(size[0])) return true;
      const h = size[1] ?? "auto";
      if (h === "auto") return true;
      if (h.endsWith("%")) return parseFloat(h) >= 100;
      // A height the style gives in another form (a calc mixing units) is read as filling.
      return !/^[\d.]+px$/.test(h) || parseFloat(h) >= boxH;
    });
  };
  const painted = (s, el) => {
    const alpha = (c) => {
      const m = /rgba?\(([^)]+)\)/.exec(c || "");
      if (!m) return c && c !== "transparent" ? 1 : 0;
      const parts = m[1].split(/[\s,/]+/).filter(Boolean);
      return parts.length >= 4 ? parseFloat(parts[3]) : 1;
    };
    if (alpha(s.backgroundColor) > 0 || imageFace(s, el)) return true;
    return ["Top", "Right", "Bottom", "Left"].some(
      (side) => parseFloat(s[`border${side}Width`]) > 0 && s[`border${side}Style`] !== "none" && alpha(s[`border${side}Color`]) > 0,
    );
  };

  // Clip rects in client coordinates ({ left, top, right, bottom }); null means nothing clips.
  const overlaps = (r, c) => !c || (Math.min(r.right, c.right) > Math.max(r.left, c.left) && Math.min(r.bottom, c.bottom) > Math.max(r.top, c.top));
  // The clip a box passes to its children: the clip it inherits, narrowed on each axis it does not let overflow.
  const narrow = (clip, s, r) => {
    const cx = s.overflowX !== "visible";
    const cy = s.overflowY !== "visible";
    if (!cx && !cy) return clip;
    const c = clip ?? { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity };
    return {
      left: cx ? Math.max(c.left, r.left) : c.left,
      right: cx ? Math.min(c.right, r.right) : c.right,
      top: cy ? Math.max(c.top, r.top) : c.top,
      bottom: cy ? Math.min(c.bottom, r.bottom) : c.bottom,
    };
  };

  // ---- one walk of the page: blocks, option blocks, space blocks ----
  // Pinned elements (fixed, and sticky ones that stand alone across their rows) and their descendants are pruned, as are subtrees that paint nothing and
  // subtrees an ancestor clips away entirely (a collapsed menu: height 0, overflow hidden).
  // With opts.keepPinned (the components, forms and actions readers) pinned subtrees are
  // walked like any other.
  // The components, forms, actions and piece readers also collect every visible element in document order
  // (found.seen) and every iframe that paints (found.frames; nothing inside a frame is read).
  let walked = null;
  const walk = () => {
    if (walked) return walked;
    const found = { blocks: [], options: [], spaces: [], pinnedContent: false, seen: [], frames: [] };
    const collect = opts.read === "components" || opts.read === "forms" || opts.read === "actions" || opts.read === "piece" || opts.read === "motion" || opts.read === "content" || opts.read === "seen" || opts.read === "chart";
    const visit = (el, clip) => {
      if (SKIP.has(el.tagName)) {
        if (collect && el.tagName === "IFRAME") {
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0 && overlaps(r, clip) && !hiddenTree(el, getComputedStyle(el), r) && shown(el)) found.frames.push(el);
        }
        return;
      }
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      if (el !== body && pinned(s, el)) {
        if (!opts.keepPinned) {
          if (r.width > 0 && r.height > 0 && s.display !== "none") found.pinnedContent = true;
          return;
        }
        // A fixed box escapes its ancestors' overflow clips (an ancestor transform is not checked);
        // a sticky box stays inside them.
        if (s.position === "fixed") clip = null;
      }
      if (hiddenTree(el, s, r)) return;
      // body's overflow propagates to the viewport, so body never clips its children here.
      const inner = el === body ? clip : narrow(clip, s, r);
      // Clipped to nothing. With keepPinned the walk goes on, so a fixed descendant can still show;
      // nothing else below is visible, since an empty clip overlaps no box.
      if (inner && !(inner.right > inner.left && inner.bottom > inner.top) && !opts.keepPinned) return;
      const visible = r.width > 0 && r.height > 0 && overlaps(r, clip) && shown(el);
      if (collect && visible) found.seen.push(el);
      const option = el.getAttribute("data-block");
      if (option !== null && opts.options === true) {
        if (visible) {
          const kind = option.trim().toLowerCase();
          const sized = kind === "title" || kind === "text";
          const entry = {
            el, selector: selectorOf(el), kind: "block", option: kind, ...box(r),
            sizePx: sized ? parseFloat(s.fontSize) : null, chars: (el.textContent || "").replace(/\s+/g, " ").trim().length,
          };
          (kind === "space" ? found.spaces : found.options).push(entry);
        }
        return; // an option block is one block, whatever it holds
      }
      const tag = el.tagName;
      if (MEDIA.has(tag) || (tag === "INPUT" && el.type === "image")) {
        if (visible) found.blocks.push({ el, selector: selectorOf(el), kind: "media", ...box(r), sizePx: null, chars: 0 });
        return; // nothing inside an image, a video, a canvas or an svg is another block
      }
      if (visible && ((CONTROL.has(tag) && !(tag === "INPUT" && el.type === "hidden")) || (tag === "A" && el.hasAttribute("href") && painted(s, el)))) {
        found.blocks.push({ el, selector: selectorOf(el), kind: "control", ...box(r), sizePx: null, chars: 0 });
      } else if (visible) {
        const nodes = [...el.childNodes].filter((n) => n.nodeType === 3 && LETTER.test(n.nodeValue));
        const rects = nodes.length ? rectsOf(nodes) : [];
        const lines = rects.length ? union(rects) : null;
        if (lines && overlaps({ ...lines, right: lines.left + lines.width, bottom: lines.top + lines.height }, clip)) {
          found.blocks.push({
            el, selector: selectorOf(el), kind: "text", ...box(lines),
            sizePx: parseFloat(s.fontSize), chars: textOf(nodes).length,
          });
        }
      }
      for (const child of el.children) visit(child, inner);
    };
    if (body) visit(body, null);
    walked = found;
    return found;
  };
  const within = (scope) => (b) => !scope || scope === body || scope.contains(b.el);
  const textBlocks = (scope) => walk().blocks.filter((b) => b.kind === "text").filter(within(scope));
  const mediaBlocks = (scope) => walk().blocks.filter((b) => b.kind === "media").filter(within(scope));
  const controlBlocks = (scope) => walk().blocks.filter((b) => b.kind === "control").filter(within(scope));
  const optionBlocks = () => walk().options;
  const isOptions = () => opts.options === true && (walk().options.length > 0 || walk().spaces.length > 0);
  // The figure blocks of a scope: option blocks on an options page, else text, media and control blocks.
  const blocksIn = (scope) => (isOptions() ? optionBlocks().filter(within(scope)) : walk().blocks.filter(within(scope)));

  // Font size carrying the most characters. On an options page, the size of the text block with most characters.
  const bodySize = () => {
    if (isOptions()) {
      const text = optionBlocks().filter((b) => b.option === "text").sort((a, b) => b.chars - a.chars)[0];
      return text ? text.sizePx : null;
    }
    const chars = new Map();
    for (const b of textBlocks()) chars.set(b.sizePx, (chars.get(b.sizePx) ?? 0) + b.chars);
    let best = null;
    for (const [size, n] of chars) {
      if (best === null || n > best.n || (n === best.n && size < best.size)) best = { size, n };
    }
    return best ? best.size : null;
  };

  // ---- sections ----
  // A child that paints nothing (hiddenTree: a skip link or a screen-reader-only span) is no section
  // and does not stop the descent through single-child wrappers.
  // A child set to display: contents draws no box: its own children stand in its place.
  const visibleChildren = (el) =>
    [...el.children].flatMap((c) => {
      if (SKIP.has(c.tagName)) return [];
      const s = getComputedStyle(c);
      if (s.display === "contents") return visibleChildren(c);
      if (pinned(s, c) || s.display === "none") return [];
      const r = c.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && !hiddenTree(c, s, r) && shown(c) ? [c] : [];
    });
  // Children that share rows are one beat: a reader scrolling down meets them together. Two children share rows when
  // both are in the flow (an absolute or fixed box, a header laid over a hero or a decoration over the band, shares no
  // row), their boxes overlap down the page and they sit side by side, with no overlap across it (a card pulled up
  // over the band above overlaps both ways and stays a beat of its own). A beat of several children is a group that
  // answers what the readers ask of an element: its box (the union of its children's), contains, and a selector
  // naming each child.
  const inFlow = (el) => !["absolute", "fixed"].includes(getComputedStyle(el).position);
  const shareRows = (a, b) =>
    a.top < b.bottom - ALIGN_PX && b.top < a.bottom - ALIGN_PX && (a.right <= b.left + ALIGN_PX || b.right <= a.left + ALIGN_PX);
  const beatsOf = (kids) => {
    const rects = kids.map((k) => k.getBoundingClientRect());
    const flow = kids.map(inFlow);
    const owner = kids.map((_, i) => i);
    const find = (i) => (owner[i] === i ? i : (owner[i] = find(owner[i])));
    for (let i = 0; i < kids.length; i++) {
      for (let j = i + 1; j < kids.length; j++) if (flow[i] && flow[j] && shareRows(rects[i], rects[j])) owner[find(j)] = find(i);
    }
    const groups = new Map();
    kids.forEach((k, i) => {
      const root = find(i);
      if (!groups.has(root)) groups.set(root, []);
      groups.get(root).push(k);
    });
    return [...groups.values()].map((els) =>
      els.length === 1
        ? els[0]
        : {
            group: els,
            contains: (n) => els.some((e) => e.contains(n)),
            getBoundingClientRect: () => {
              const rs = els.map((e) => e.getBoundingClientRect());
              const left = Math.min(...rs.map((r) => r.left));
              const top = Math.min(...rs.map((r) => r.top));
              const right = Math.max(...rs.map((r) => r.right));
              const bottom = Math.max(...rs.map((r) => r.bottom));
              return { left, top, right, bottom, width: right - left, height: bottom - top };
            },
          },
    );
  };
  const sectionsOf = () => {
    const marked = [...document.querySelectorAll("[data-section]")].filter((el) => {
      for (let e = el; e && e !== body; e = e.parentElement) if (pinned(getComputedStyle(e), e)) return false;
      const r = el.getBoundingClientRect();
      return r.height > 0 && shown(el);
    });
    if (marked.length) return marked;
    if (!body) return [];
    // An absolute child is no beat (a fixed one is dropped earlier, as pinned): a header laid over the hero, a canvas or a
    // decoration behind the page. When every child is absolute they are read as they are.
    const flowChildren = (el) => {
      const all = visibleChildren(el);
      const flow = all.filter(inFlow);
      return flow.length > 0 ? flow : all;
    };
    // An element read through the div wrappers that hold one child each (a container), down to the first that is
    // not one; a lone section or article inside stays a band and is not opened.
    const onlyDiv = (el) => {
      const k = flowChildren(el);
      return k.length === 1 && k[0].tagName === "DIV" ? k[0] : null;
    };
    const unwrap = (el) => {
      let e = el;
      for (let d = onlyDiv(e); d; d = onlyDiv(e)) e = d;
      return e;
    };
    let current = body;
    let kids = flowChildren(current);
    let beats = beatsOf(kids);
    while (beats.length === 1 && !beats[0].group) {
      current = beats[0];
      kids = flowChildren(current);
      beats = beatsOf(kids);
    }
    // The tallest child a main, or a div that holds a main alone: the main's own beats (read through the div
    // wrappers inside it) stand in place of the beat that holds it, the main alone or the main with what shares its
    // rows (a nav or an aside beside it).
    const tallest = kids.reduce((t, k) => (!t || k.getBoundingClientRect().height > t.getBoundingClientRect().height ? k : t), null);
    let main = tallest;
    while (main && main.tagName === "DIV") {
      const k = flowChildren(main);
      main = k.length === 1 ? k[0] : null;
    }
    if (main?.tagName !== "MAIN") main = null;
    if (main) {
      const inner = beatsOf(flowChildren(unwrap(main)));
      const holder = beats.find((b) => b === tallest || (b.group && b.group.includes(tallest)));
      if (inner.length >= 2 && holder) return beats.flatMap((b) => (b === holder ? inner : [b]));
    }
    // Children that all share their rows are one beat: the element that holds them.
    if (beats.length === 1 && beats[0].group) return [current];
    return beats;
  };

  // ---- coverage: share of area covered by the union of rects, on CELL_PX cells (a cell counts when its
  // center lies inside a rect; partial edge cells weigh by their area) ----
  const coverage = (rects, area) => {
    if (!(area.w > 0 && area.h > 0)) return 0;
    const cols = Math.ceil(area.w / CELL_PX);
    const rows = Math.ceil(area.h / CELL_PX);
    const hit = new Uint8Array(cols * rows);
    // Cell i along one axis spans start + i * CELL_PX to the next cell or the end of the area.
    const cell = (i, start, end) => {
      const a = start + i * CELL_PX;
      const b = Math.min(a + CELL_PX, end);
      return { mid: (a + b) / 2, len: b - a };
    };
    for (const r of rects) {
      const c0 = Math.max(0, Math.floor((r.x - area.x) / CELL_PX));
      const c1 = Math.min(cols - 1, Math.floor((r.x + r.w - area.x) / CELL_PX));
      const r0 = Math.max(0, Math.floor((r.y - area.y) / CELL_PX));
      const r1 = Math.min(rows - 1, Math.floor((r.y + r.h - area.y) / CELL_PX));
      for (let j = r0; j <= r1; j++) {
        const my = cell(j, area.y, area.y + area.h).mid;
        if (my < r.y || my >= r.y + r.h) continue;
        for (let i = c0; i <= c1; i++) {
          const mx = cell(i, area.x, area.x + area.w).mid;
          if (mx >= r.x && mx < r.x + r.w) hit[j * cols + i] = 1;
        }
      }
    }
    let covered = 0;
    for (let j = 0; j < rows; j++) {
      const hy = cell(j, area.y, area.y + area.h).len;
      for (let i = 0; i < cols; i++) if (hit[j * cols + i]) covered += hy * cell(i, area.x, area.x + area.w).len;
    }
    return covered / (area.w * area.h);
  };

  // The viewport's overflow on one axis: html's, or body's when html's is visible (CSS propagation).
  const viewportOverflow = (axis) => {
    const h = getComputedStyle(root);
    const src = h.overflowX === "visible" && h.overflowY === "visible" && body ? getComputedStyle(body) : h;
    return axis === "x" ? src.overflowX : src.overflowY;
  };
  const locked = (v) => v === "hidden" || v === "clip";

  // ---- reader: layout (first view, sections, bleeds, crossings), raw numbers; Node rounds ----
  const layout = ({ spaceCells }) => {
    const w = root.clientWidth;
    const h = root.clientHeight;
    const scrolls = root.scrollHeight > h + ALIGN_PX && !locked(viewportOverflow("y"));
    const sideways = root.scrollWidth > w + ALIGN_PX && !locked(viewportOverflow("x"));
    const all = blocksIn(body);
    const plain = (b) => ({ selector: b.selector, kind: b.kind, x: b.x, y: b.y, w: b.w, h: b.h, sizePx: b.sizePx });

    // First view: blocks with area inside it; a block covering all of it is ground, not figure.
    const inView = all.filter((b) => b.x < w && b.x + b.w > 0 && b.y < h && b.y + b.h > 0);
    const ground = inView.filter((b) => b.x <= ALIGN_PX && b.y <= ALIGN_PX && b.x + b.w >= w - ALIGN_PX && b.y + b.h >= h - ALIGN_PX);
    const figure = inView.filter((b) => !ground.includes(b));
    const clipped = figure.map((b) => {
      const x0 = Math.max(0, b.x), y0 = Math.max(0, b.y);
      const x1 = Math.min(w, b.x + b.w), y1 = Math.min(h, b.y + b.h);
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    });
    const emptyCells = [];
    for (let row = 0; row < spaceCells; row++) {
      for (let col = 0; col < spaceCells; col++) {
        const area = { x: (col * w) / spaceCells, y: (row * h) / spaceCells, w: w / spaceCells, h: h / spaceCells };
        emptyCells.push(1 - coverage(clipped, area));
      }
    }

    // Sections: their edges are the min left and max right of their blocks.
    let elements = sectionsOf();
    const noSections = elements.length === 0;
    const synthetic = noSections || !scrolls;
    if (synthetic) elements = [body];
    const sections = elements.map((el) => {
      const r = el === body ? { left: 0, top: 0, width: w, height: root.scrollHeight } : el.getBoundingClientRect();
      const mine = all.filter(within(el));
      const left = mine.length ? Math.min(...mine.map((b) => b.x)) : null;
      const right = mine.length ? Math.max(...mine.map((b) => b.x + b.w)) : null;
      return {
        selector: el === body ? "body" : selectorOf(el),
        top: el === body ? 0 : r.top + scrollY,
        height: r.height,
        left,
        right,
        centered: left !== null && Math.abs(left - (w - right)) <= ALIGN_PX,
        textOnly: mine.length > 0 && mine.every((b) => b.kind === "text"),
      };
    });
    const edged = sections.filter((s) => s.left !== null);
    const uniformGrid =
      edged.length >= 2 && edged.every((s) => s.centered) && Math.max(...edged.map((s) => s.left)) - Math.min(...edged.map((s) => s.left)) <= ALIGN_PX;

    // Bleeds: partly in view sideways and past the left or right edge, on a page that does not scroll sideways.
    const bleeds = sideways ? [] : all.filter((b) => b.x + b.w > 0 && b.x < w && (b.x < -ALIGN_PX || b.x + b.w > w + ALIGN_PX));
    // Crossings: media whose box runs over the boundary between two consecutive sections.
    const bounds = sections.slice(1).map((s) => s.top);
    const crossings = all.filter((b) => b.kind === "media" && bounds.some((y) => b.y < y - ALIGN_PX && b.y + b.h > y + ALIGN_PX));

    return {
      viewport: { w, h },
      scrolls,
      sideways,
      scrollWidth: root.scrollWidth,
      bodyPx: bodySize(),
      blocks: figure.map(plain),
      clipped,
      ground: ground.map((b) => b.selector),
      spaces: walk().spaces.map((b) => b.selector),
      emptyCells,
      emptyShare: 1 - coverage(clipped, { x: 0, y: 0, w, h }),
      sections,
      noSections,
      pinnedContent: walk().pinnedContent,
      uniformGrid,
      bleeds: bleeds.map((b) => b.selector),
      crossings: crossings.map((b) => b.selector),
    };
  };

  // ---- reader: rhythm (sections and viewport steps down the page, to capPx), raw numbers; Node rounds ----
  const rhythm = ({ capPx }) => {
    const w = root.clientWidth;
    const h = root.clientHeight;
    const pageH = root.scrollHeight;
    const scrolls = pageH > h + ALIGN_PX && !locked(viewportOverflow("y"));
    const measured = Math.min(pageH, capPx);
    const all = blocksIn(body);
    const largest = (list) => {
      const sizes = list.filter((b) => b.sizePx !== null).map((b) => b.sizePx);
      return sizes.length ? Math.max(...sizes) : null;
    };

    // The same synthetic step as the layout reader: no sections, or no scroll, gives one body section.
    let elements = sectionsOf();
    const noSections = elements.length === 0;
    if (noSections || !scrolls) elements = [body];
    const sections = [];
    let dropped = 0;
    for (const el of elements) {
      const r = el === body ? { left: 0, top: 0, width: w, height: pageH } : el.getBoundingClientRect();
      const top = el === body ? 0 : r.top + scrollY;
      if (top >= measured) {
        dropped += 1; // starts below the cap: not read
        continue;
      }
      const mine = all.filter(within(el));
      const area = { x: el === body ? 0 : r.left + scrollX, y: top, w: r.width, h: Math.min(top + r.height, measured) - top };
      // densityStep: the share of one row of coverage cells in this section, the resolution of its density.
      const densityStep = area.h > 0 ? CELL_PX / area.h : null;
      // Where the largest type itself sits: the middle of the first block at that size, in page pixels.
      const maxPx = largest(mine);
      const lead = maxPx === null ? null : mine.find((b) => b.sizePx === maxPx);
      sections.push({
        selector: el === body ? "body" : selectorOf(el),
        top,
        height: r.height,
        density: coverage(mine, area),
        densityStep,
        maxPx,
        maxAt: lead ? lead.y + lead.h / 2 : null,
        maxSelector: lead ? lead.selector : null,
      });
    }

    // Viewport steps: consecutive slices of the viewport height from the top to the cap.
    const steps = [];
    if (h > 0) {
      for (let top = 0; top < measured; top += h) {
        const area = { x: 0, y: top, w, h: Math.min(h, measured - top) };
        const inStep = all.filter((b) => b.y < area.y + area.h && b.y + b.h > area.y);
        steps.push({ top, density: coverage(inStep, area), maxPx: largest(inStep) });
      }
    }

    return {
      viewportPx: h,
      pageHeightPx: pageH,
      measuredPx: measured,
      scrolls,
      noSections,
      pinnedContent: walk().pinnedContent,
      bodyPx: bodySize(),
      sections,
      dropped,
      steps,
    };
  };

  // ---- reader: components (kinds, identity signatures, looks, state markers) ----
  // Identity is kind plus accessible text, never class names; a data-component name replaces it.
  const BUTTON_INPUT = new Set(["button", "submit", "reset"]);
  const NOT_FIELD = new Set(["hidden", "button", "submit", "reset", "image", "checkbox", "radio", "range", "color", "file"]);
  const collapse = (t) => (t || "").replace(/\s+/g, " ").trim();
  const roleOf = (el) => collapse(el.getAttribute("role")).toLowerCase().split(" ")[0];
  // The control or heading kind; an element with data-component that is neither is a component; else null.
  // data-component on a control or heading changes only its signature (the name it is matched by across
  // screens), never its kind.
  const kindOf = (el) => {
    const tag = el.tagName;
    if (/^H[1-6]$/.test(tag)) return "heading";
    if (tag === "BUTTON" || (tag === "INPUT" && BUTTON_INPUT.has(el.type)) || roleOf(el) === "button") return "button";
    if (tag === "A" && el.hasAttribute("href")) return painted(getComputedStyle(el), el) ? "button" : "link";
    if (tag === "TEXTAREA" || tag === "SELECT" || (tag === "INPUT" && !NOT_FIELD.has(el.type))) return "field";
    return el.hasAttribute("data-component") ? "component" : null;
  };
  // A descendant of el that paints: shown, not a hidden or clipped subtree (sr-only, clip), and not
  // inside a box between it and el that clips to zero size.
  const paintsWithin = (node, el) => {
    if (!shown(node)) return false;
    for (let e = node; e && e !== el; e = e.parentElement) {
      const s = getComputedStyle(e);
      const r = e.getBoundingClientRect();
      if (hiddenTree(e, s, r)) return false;
      if ((s.overflowX !== "visible" || s.overflowY !== "visible") && !(r.width > 0 && r.height > 0)) return false;
    }
    return true;
  };
  // The control's visible text: text nodes whose parent paints, in document order. With skipFields, text
  // inside a select or a textarea (a label wrapping its field) is left out.
  const visibleText = (el, skipFields = false) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let text = "";
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (skipFields && n.parentElement?.closest("select, textarea")) continue;
      if (n.parentElement && !SKIP.has(n.parentElement.tagName) && paintsWithin(n.parentElement, el)) text += n.nodeValue;
    }
    return collapse(text);
  };
  // The elements named by an id-list attribute (aria-labelledby, aria-describedby), in order; missing ids skipped.
  const idRefs = (el, attr) => collapse(el.getAttribute(attr)).split(" ").filter(Boolean).map((id) => document.getElementById(id)).filter(Boolean);
  // The first two steps of the accessible name: aria-labelledby (text of the referenced elements), else
  // aria-label. { name, from }, name "" and from "" when neither gives one.
  const ariaName = (el) => {
    const labelled = collapse(idRefs(el, "aria-labelledby").map((ref) => ref.textContent || "").join(" "));
    if (labelled) return { name: labelled, from: "labelledby" };
    const aria = collapse(el.getAttribute("aria-label"));
    if (aria) return { name: aria, from: "aria-label" };
    return { name: "", from: "" };
  };
  // A simplified accessible name for buttons and links: aria-labelledby (text of the referenced
  // elements), else aria-label, else visible text, else an input button's value (a submit with none
  // reads "Submit"), else the alt of an img inside, else title.
  const controlName = (el) => {
    const named = ariaName(el).name;
    if (named) return named;
    const text = visibleText(el);
    if (text) return text;
    if (el.tagName === "INPUT" && BUTTON_INPUT.has(el.type)) {
      const value = collapse(el.value);
      if (value) return value;
      if (el.type === "submit") return "Submit";
    }
    const alt = collapse([...el.querySelectorAll("img[alt]")].filter((img) => paintsWithin(img, el)).map((img) => img.getAttribute("alt")).join(" "));
    if (alt) return alt;
    return collapse(el.getAttribute("title"));
  };
  // The name in the page's own capitalization, whitespace collapsed (the label); the signature lowercases
  // it for buttons and links.
  const nameOf = (el, kind) => {
    if (kind === "component") return collapse(el.getAttribute("data-component"));
    if (kind === "heading") return collapse(el.textContent);
    if (kind === "field") return collapse(el.getAttribute("name")) || collapse(el.id) || collapse(el.getAttribute("placeholder"));
    return controlName(el);
  };
  const componentName = (el) => (el.hasAttribute("data-component") ? collapse(el.getAttribute("data-component")) : "");
  const signatureOf = (el, kind, name) => {
    const component = componentName(el);
    if (component) return `component:${component}`;
    if (kind === "component") return `component:${name}`;
    if (kind === "heading") return el.tagName.toLowerCase();
    if (kind === "field") return `field:${el.tagName === "INPUT" ? el.type : el.tagName.toLowerCase()}:${name}`;
    return `${kind}:${name.toLowerCase()}`;
  };
  const isDisabled = (el) => el.matches(":disabled") || el.getAttribute("aria-disabled") === "true";
  // The current page in a nav is a state, not another look. A current marker made only with a class is not seen.
  const isCurrent = (el) => {
    const current = el.getAttribute("aria-current");
    return (current !== null && current !== "false") || el.getAttribute("aria-selected") === "true" || el.getAttribute("aria-pressed") === "true";
  };
  const plural = (n, one, many) => (n === 1 ? one : many);
  // A box entirely before the document origin (a skip link at left -9999px, a drawer moved off the
  // page) or entirely past its right edge (a closed off-canvas drawer) is not shown to anyone
  // scrolling the page: the components, forms and actions readers do not count it.
  const offPage = (el) => {
    const r = el.getBoundingClientRect();
    return r.right + scrollX <= 0 || r.bottom + scrollY <= 0 || r.left + scrollX >= root.scrollWidth;
  };

  const components = ({ props, elements }) => {
    const notes = [];
    const present = { disabled: 0, invalid: 0, busy: 0, alert: 0, status: 0, progressbar: 0 };
    const list = [];
    const els = [];
    let outside = 0;
    for (const el of walk().seen) {
      const kind = kindOf(el);
      const role = roleOf(el);
      const marks = {
        disabled: kind !== null && kind !== "heading" && isDisabled(el),
        invalid: el.getAttribute("aria-invalid") === "true",
        busy: el.getAttribute("aria-busy") === "true",
        alert: role === "alert",
        status: role === "status" || el.tagName === "OUTPUT",
        progressbar: role === "progressbar" || el.tagName === "PROGRESS",
      };
      const marked = Object.values(marks).some(Boolean);
      if (kind === null && !marked) continue;
      if (offPage(el)) {
        outside += 1;
        continue;
      }
      for (const key of Object.keys(present)) if (marks[key]) present[key] += 1;
      if (kind === null) continue;
      const name = nameOf(el, kind);
      list.push({
        kind,
        signature: signatureOf(el, kind, name),
        // A data-component name is enough to match an element across screens.
        named: name !== "" || componentName(el) !== "",
        label: name,
        selector: selectorOf(el),
        disabled: isDisabled(el),
        invalid: marks.invalid,
        current: isCurrent(el),
        look: lookOf ? lookOf(el, props, false) : null,
      });
      els.push(el);
    }
    if (outside) {
      notes.push(`${outside} ${plural(outside, "element placed outside the page (before its top or left edge, or past its right edge) was not counted.", "elements placed outside the page (before its top or left edge, or past its right edge) were not counted.")}`);
    }
    // The limit lives in look.js; a look read with parts stops at it. Counted on controls, whose looks
    // are read with parts.
    if (lookOf && Number.isFinite(lookOf.descendants)) {
      const limit = lookOf.descendants;
      const over = els
        .filter((el, i) => list[i].kind !== "heading" && list[i].kind !== "component")
        .map((el) => el.querySelectorAll("*").length)
        .filter((n) => n > limit);
      if (over.length) {
        notes.push(`${over.length} ${plural(over.length, "control has", "controls have")} more than ${limit} descendant elements (up to ${Math.max(...over)}); a look with parts reads the first ${limit}.`);
      }
    }
    return elements ? { components: list, present, notes, elements: els } : { components: list, present, notes };
  };

  // ---- field names and the form control set (forms and actions readers) ----
  // Definitions, not cutoffs: fixed before any site was read and never edited after a site reading. Words match whole
  // tokens of a name, id or label, lowercased and split on every character that is not a letter or a
  // digit; a word with a hyphen (e-mail) matches that run of tokens. "*" is no token: it matches as a
  // character anywhere in the visible label (an aria-hidden star included).
  const REQUIRED_MARKS = ["*", "required", "obrigatorio", "obrigatório"];
  const OPTIONAL_MARKS = ["optional", "opcional"];
  // Checked in this order; the first purpose with a matching word wins.
  const PURPOSE_WORDS = [
    ["organization", ["company", "empresa"]],
    ["email", ["email", "e-mail"]],
    ["tel", ["phone", "tel", "telefone", "celular", "whatsapp", "mobile"]],
    ["postal-code", ["cep", "zip", "postal"]],
    ["street-address", ["address", "endereco", "endereço", "rua"]],
    ["address-level2", ["city", "cidade"]],
    ["bday", ["birthday", "nascimento"]],
    ["name", ["name", "nome"]],
  ];
  const NUMERIC_WORDS = ["cpf", "cnpj", "cep", "zip", "number", "numero", "número", "code", "codigo", "código", "quantity", "quantidade"];
  const tokensOf = (text) => (text || "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const hasWord = (tokens, word) => {
    const run = tokensOf(word);
    for (let i = 0; i + run.length <= tokens.length; i++) if (run.every((t, j) => tokens[i + j] === t)) return true;
    return false;
  };
  // sources: token lists, one per source (name, id, label), so a run never crosses two sources.
  const anyWord = (sources, words) => sources.some((tokens) => words.some((w) => hasWord(tokens, w)));
  const markOf = (text) => {
    const tokens = [tokensOf(text)];
    if (text.includes("*") || anyWord(tokens, REQUIRED_MARKS.filter((w) => w !== "*"))) return "required";
    return anyWord(tokens, OPTIONAL_MARKS) ? "optional" : null;
  };

  // Form controls: every input that takes a value (checkbox, radio, file, range and color included), select, textarea.
  const FORM_SKIP = new Set(["hidden", "button", "submit", "reset", "image"]);
  const isField = (el) => el.tagName === "SELECT" || el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && !FORM_SKIP.has(el.type));
  // An element a person sees: it and every ancestor up to body paint (not sr-only, not clipped to zero
  // size), and it is not placed outside the page. Text is read from such elements only.
  const paints = (el) => paintsWithin(el, body) && !offPage(el);
  const shownText = (els) => collapse(els.filter(paints).map((e) => visibleText(e, true)).join(" "));
  // A field's name in the shipped order (aria-labelledby, aria-label, the text of its labels, title,
  // placeholder) and whether a person sees a label: a label that paints with text, or aria-labelledby
  // elements that all paint with text, whichever source gave the name. labelText is that seen text.
  const fieldName = (el) => {
    const labels = [...(el.labels || [])];
    const seenLabel = labels.filter(paints).map((l) => visibleText(l, true)).find(Boolean) || "";
    const refs = idRefs(el, "aria-labelledby");
    const refsSeen = refs.length > 0 && refs.every((r) => paints(r) && visibleText(r, true) !== "");
    const labelText = seenLabel || (refsSeen ? shownText(refs) : "");
    const result = (name, from) => ({ name, from, visible: labelText !== "", labelText });
    const aria = ariaName(el);
    if (aria.name) return result(aria.name, aria.from);
    const label = collapse(labels.map((l) => visibleText(l, true)).join(" "));
    if (label) return result(label, "label");
    const title = collapse(el.getAttribute("title"));
    if (title) return result(title, "title");
    const placeholder = collapse(el.getAttribute("placeholder"));
    return placeholder ? result(placeholder, "placeholder") : result("", "");
  };
  const disabledNote = (n) => `${n} disabled ${plural(n, "control was", "controls were")} left out.`;
  const framesNote = (rest) => {
    const n = walk().frames.filter((f) => !offPage(f)).length;
    return n ? [`${n} ${plural(n, "embedded frame (iframe) was not read;", "embedded frames (iframe) were not read;")} ${rest}`] : [];
  };
  // A form's named controls shadow its properties (an input named "id" is form.id): read it through Element.prototype.
  const formAttr = (form, name) => Element.prototype.getAttribute.call(form, name);
  const formSelector = (form) => selectorOf({ tagName: "FORM", id: formAttr(form, "id") || "", getAttribute: (name) => formAttr(form, name) });
  const docOrder = (a, b) => (Node.prototype.compareDocumentPosition.call(a, b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);

  // Custom controls (a narrow exception to "never count hidden content"): a checkbox,
  // radio or file input hidden only by its own style (opacity 0, a visually hidden clip, zero size), not
  // display none or visibility hidden, whose parent paints, counts when one of its labels paints with
  // text (a Bootstrap custom checkbox, an sr-only peer toggle, a styled file upload): that label is the
  // control a person sees, and its box is the control's box.
  const CUSTOM_TYPES = new Set(["checkbox", "radio", "file"]);
  let reached = null;
  // The elements the forms and actions readers go through, in document order: walk().seen plus the
  // custom controls; faceOf maps each custom control to its painting label.
  const reachable = () => {
    if (reached) return reached;
    const seen = new Set(walk().seen);
    const faceOf = new Map();
    for (const el of document.querySelectorAll("input")) {
      if (!CUSTOM_TYPES.has(el.type) || seen.has(el)) continue;
      const s = getComputedStyle(el);
      if (s.display === "none" || s.visibility === "hidden") continue;
      const r = el.getBoundingClientRect();
      const ownHidden = parseFloat(s.opacity) === 0 || hiddenTree(el, s, r) || !(r.width > 0 && r.height > 0);
      if (!ownHidden || !el.parentElement || !paints(el.parentElement)) continue;
      const face = [...el.labels].find((l) => paints(l) && visibleText(l, true) !== "");
      if (face) faceOf.set(el, face);
    }
    reached = { list: faceOf.size ? [...walk().seen, ...faceOf.keys()].sort(docOrder) : walk().seen, faceOf };
    return reached;
  };
  // Off the page: a custom control is placed where its label is, and its label already paints.
  const outside = (el) => !reachable().faceOf.has(el) && offPage(el);
  const customNote = (n) => `${n} ${plural(n, "custom control read through its visible label.", "custom controls read through their visible label.")}`;

  const fieldOf = (el) => {
    const n = fieldName(el);
    const sources = [el.getAttribute("name"), el.id, n.name].map(tokensOf);
    const type = el.type;
    const choice = type === "radio" || type === "checkbox";
    return {
      selector: selectorOf(el),
      tag: el.tagName.toLowerCase(),
      type,
      name: n.name,
      nameFrom: n.from,
      visibleLabel: n.visible,
      labelText: n.labelText,
      required: el.hasAttribute("required") || el.getAttribute("aria-required") === "true",
      marked: markOf(n.labelText),
      autocomplete: collapse(el.getAttribute("autocomplete")).toLowerCase(),
      inputmode: collapse(el.getAttribute("inputmode")).toLowerCase(),
      purpose: type === "email" || type === "tel" ? type : PURPOSE_WORDS.find(([, words]) => anyWord(sources, words))?.[0] ?? null,
      numeric: anyWord(sources, NUMERIC_WORDS),
      invalid: el.getAttribute("aria-invalid") === "true",
      errorText: shownText(idRefs(el, "aria-errormessage")) || shownText(idRefs(el, "aria-describedby")) || null,
      group: choice ? collapse(el.getAttribute("name")) || null : null,
      custom: reachable().faceOf.has(el),
    };
  };
  // Questions a person answers: each field once, the radios or checkboxes of one group once.
  const questionsOf = (fields) => {
    const groups = new Set();
    let n = 0;
    for (const f of fields) {
      if (f.group !== null) {
        if (groups.has(f.group)) continue;
        groups.add(f.group);
      }
      n += 1;
    }
    return n;
  };

  // ---- reader: forms (visible fields grouped by their form, read only) ----
  // owners: the form elements in report order; the actions reader indexes into it.
  let formsRead = null;
  const readForms = () => {
    if (formsRead) return formsRead;
    const groups = new Map();
    let disabled = 0;
    for (const el of reachable().list) {
      if (!isField(el) || outside(el)) continue;
      if (isDisabled(el)) {
        disabled += 1;
        continue;
      }
      const owner = el.form || null;
      if (!groups.has(owner)) groups.set(owner, []);
      groups.get(owner).push(fieldOf(el));
    }
    const owners = [...groups.keys()].filter(Boolean).sort(docOrder);
    const list = owners.map((form) => ({ selector: formSelector(form), fields: groups.get(form), questions: questionsOf(groups.get(form)) }));
    if (groups.has(null)) list.push({ selector: "(fields outside a form)", fields: groups.get(null), questions: questionsOf(groups.get(null)) });
    const all = list.flatMap((f) => f.fields);
    const notes = framesNote("a form inside one is not counted.");
    if (disabled) notes.push(disabledNote(disabled));
    const custom = all.filter((f) => f.custom).length;
    if (custom) notes.push(customNote(custom));
    formsRead ={ owners, report: { forms: list, fields: all.length, unnamed: all.filter((f) => f.name === "").length, notes } };
    return formsRead;
  };
  const forms = () => readForms().report;

  // ---- reader: actions (every visible link, button and control in document order, read only) ----
  const ACTION_ROLES = new Set(["tab", "menuitem", "switch", "checkbox", "radio", "combobox"]);
  // A link whenever it has an href, whatever it paints or its role. Image-map links (area[href]) are
  // not read: an area has no box of its own, so the walk never sees it.
  const actionKind = (el) => {
    const tag = el.tagName;
    if (tag === "A" && el.hasAttribute("href")) return "link";
    if (tag === "BUTTON" || (tag === "INPUT" && (BUTTON_INPUT.has(el.type) || el.type === "image")) || roleOf(el) === "button") return "button";
    if (isField(el)) return el.type === "checkbox" || el.type === "radio" ? "choice" : tag === "SELECT" ? "select" : "field";
    return tag === "SUMMARY" || ACTION_ROLES.has(roleOf(el)) ? "other" : null;
  };
  const submitsForm = (el) =>
    !!el.form && ((el.tagName === "BUTTON" && el.type === "submit") || (el.tagName === "INPUT" && (el.type === "submit" || el.type === "image")));
  // Where the control's form posts, absolute: a submitter's own formaction; for any other control, the
  // formaction of the form's default button (its first submitter, which Enter in a field uses); else the
  // form's action (none means the page itself). Null outside a form.
  const formActionOf = (el) => {
    if (!el.form) return null;
    // Searched by form owner in document order: form.elements leaves out image buttons.
    const by = submitsForm(el) ? el : [...document.querySelectorAll("button, input")].find((c) => c.form === el.form && submitsForm(c));
    const own = by && by.hasAttribute("formaction") ? by.getAttribute("formaction") : null;
    try {
      return new URL(own ?? formAttr(el.form, "action") ?? "", document.baseURI).href;
    } catch {
      return null;
    }
  };
  // A disclosure-type control (summary, aria-expanded, aria-controls, aria-haspopup other than false, role
  // tab): the only kind the motion recorder may click, and only on a local page.
  const isDisclosure = (el) =>
    el.tagName === "SUMMARY" ||
    el.hasAttribute("aria-expanded") ||
    el.hasAttribute("aria-controls") ||
    (el.hasAttribute("aria-haspopup") && el.getAttribute("aria-haspopup") !== "false") ||
    roleOf(el) === "tab";
  // With opts.disclosure (the motion recorder) each action also carries disclosure; map-page never sets it.
  const actions = (o = {}) => {
    const { owners } = readForms();
    const w = root.clientWidth;
    const h = root.clientHeight;
    const list = [];
    let disabled = 0;
    let custom = 0;
    const { list: reached, faceOf } = reachable();
    for (const el of reached) {
      const kind = actionKind(el);
      if (kind === null || outside(el)) continue;
      if (isDisabled(el)) {
        disabled += 1;
        continue;
      }
      const field = kind === "field" || kind === "choice" || kind === "select";
      // An image button is named by its alt when nothing before it names it.
      const name = field ? fieldName(el).name : controlName(el) || (el.tagName === "INPUT" && el.type === "image" ? collapse(el.getAttribute("alt")) : "");
      if (faceOf.has(el)) custom += 1;
      const b = box((faceOf.get(el) ?? el).getBoundingClientRect());
      const index = el.form ? owners.indexOf(el.form) : -1;
      list.push({
        kind,
        name,
        selector: selectorOf(el),
        box: b,
        firstView: b.x < w && b.x + b.w > 0 && b.y < h && b.y + b.h > 0,
        href: kind === "link" ? el.href : null,
        form: index === -1 ? null : index,
        submits: submitsForm(el),
        formAction: formActionOf(el),
        ...(o.disclosure ? { disclosure: isDisclosure(el) } : {}),
      });
    }
    const notes = framesNote("a link or control inside one is not mapped.");
    if (disabled) notes.push(disabledNote(disabled));
    if (custom) notes.push(customNote(custom));
    return { actions: list, notes };
  };

  // ---- svg paint and color helpers (piece and chart readers) ----
  // Inside these an SVG holds shapes that are only referenced, never drawn where they stand.
  const SVG_UNDRAWN = "defs, clipPath, mask, symbol, pattern, marker, linearGradient, radialGradient";
  // The fill and stroke a shape paints (computed values), null when that paint draws nothing.
  const svgPaints = (s) => ({
    fill: s.fill !== "none" && parseFloat(s.fillOpacity) > 0 ? s.fill : null,
    stroke: s.stroke !== "none" && parseFloat(s.strokeOpacity) > 0 && parseFloat(s.strokeWidth) > 0 ? s.stroke : null,
  });
  // A color in another syntax (oklch(), lab(), color(), color-mix()) is converted by the browser: painted on
  // a 1 px sRGB canvas of our own (never a page canvas) and read back ({ r, g, b, a } in 0 to 255;
  // out-of-gamut colors are mapped into sRGB, and the channels of a partly transparent color may round).
  // null when it is not a color.
  let pixel = null;
  const throughCanvas = (v) => {
    if (!CSS.supports("color", v)) return null;
    pixel ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    pixel.clearRect(0, 0, 1, 1);
    pixel.fillStyle = v;
    pixel.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = pixel.getImageData(0, 0, 1, 1).data;
    return { r, g, b, a };
  };
  // [r, g, b] in 0 to 255 as lowercase #rrggbb.
  const hexOf = (rgb) => `#${rgb.map((x) => Math.round(Math.min(255, Math.max(0, x))).toString(16).padStart(2, "0")).join("")}`;

  // ---- reader: piece (colors, symbol references and images of a derived piece at its canvas, read only) ----
  // Display limit, not a rule cutoff: selectors kept per color.
  const MAX_WHERE = 3;
  const SVG_SHAPES = new Set(["path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "text", "tspan", "textPath"]);
  // A color function in a computed gradient, with one level of nested parentheses (calc() inside oklch(),
  // oklch() inside color-mix()). Computed gradients write keywords and hex as rgb().
  const GRADIENT_STOP = /\b(?:color-mix|rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\((?:[^()]|\([^()]*\))*\)/g;
  const piece = () => {
    const colors = new Map();
    const symbolRefs = [];
    let images = 0;
    let unread = 0;
    const where = (el) => (el === root ? "html" : selectorOf(el));
    // A computed color as lowercase #rrggbb (alpha dropped); a fully transparent one is skipped; a value the
    // browser cannot read as a color (a url() paint server) is counted as unread.
    const add = (value, el) => {
      const v = (value || "").trim();
      if (v === "" || v === "none") return;
      const m = /^rgba?\(([^)]+)\)$/.exec(v);
      let rgb;
      if (m) {
        const p = m[1].split(/[\s,/]+/).filter(Boolean);
        const alpha = p.length >= 4 ? (p[3].endsWith("%") ? parseFloat(p[3]) / 100 : parseFloat(p[3])) : 1;
        if (!(alpha > 0)) return;
        rgb = p.slice(0, 3).map(parseFloat);
      } else {
        const c = throughCanvas(v);
        if (!c) {
          unread += 1;
          return;
        }
        if (c.a === 0) return;
        rgb = [c.r, c.g, c.b];
      }
      const hex = hexOf(rgb);
      const list = colors.get(hex) ?? [];
      const sel = where(el);
      if (!list.includes(sel) && list.length < MAX_WHERE) list.push(sel);
      colors.set(hex, list);
    };
    const ref = (url, el) => {
      if (!url) return;
      let abs;
      try {
        abs = new URL(url, document.baseURI);
      } catch {
        return;
      }
      abs.hash = "";
      const r = el.getBoundingClientRect();
      symbolRefs.push({ url: abs.href, selector: where(el), px: Math.max(r.width, r.height) });
    };
    const hrefOf = (el) => el.getAttribute("href") ?? el.getAttributeNS("http://www.w3.org/1999/xlink", "href");
    const readBox = (el, s) => {
      if (el !== root && [...el.childNodes].some((n) => n.nodeType === 3 && /\S/.test(n.nodeValue))) add(s.color, el);
      add(s.backgroundColor, el);
      for (const side of ["Top", "Right", "Bottom", "Left"]) {
        if (parseFloat(s[`border${side}Width`]) > 0 && s[`border${side}Style`] !== "none") add(s[`border${side}Color`], el);
      }
      const bg = s.backgroundImage || "none";
      if (/gradient\(/.test(bg)) for (const stop of bg.match(GRADIENT_STOP) ?? []) add(stop, el);
      for (const u of bg.matchAll(/url\(\s*(["']?)(.*?)\1\s*\)/g)) {
        images += 1;
        ref(u[2], el);
      }
    };
    const shape = (el) => {
      const r = el.getBoundingClientRect();
      if (!(r.width > 0 || r.height > 0) || !shown(el)) return;
      const p = svgPaints(getComputedStyle(el));
      add(p.fill, el);
      add(p.stroke, el);
    };
    // The paint a shape drawn through a use gets: its own fill or stroke, declared on it or on an element
    // between it and the referenced element (attribute or inline style; currentColor takes the use's color);
    // otherwise the use's own, which the copy inherits. A value set only by a style sheet rule on the
    // referenced shapes is read as the use's.
    const declared = (e, prop) => {
      const v = (e.style?.getPropertyValue(prop) || e.getAttribute(prop) || "").trim().toLowerCase();
      return v === "" || v === "inherit" ? null : v;
    };
    const paintThroughUse = (shapeEl, top, use, prop) => {
      for (let e = shapeEl; e; e = e.parentElement) {
        const v = declared(e, prop);
        if (v) return v === "currentcolor" ? getComputedStyle(use).color : getComputedStyle(e)[prop];
        if (e === top) break;
      }
      return getComputedStyle(use)[prop];
    };
    // A use that points inside this document draws a copy of the referenced element (often a symbol in
    // defs): its drawn shapes are read with the paint the copy gets, under the use's selector. A use that
    // points to another file is a reference, not read for color.
    const useInside = (use) => {
      const r = use.getBoundingClientRect();
      if (!(r.width > 0 && r.height > 0) || !shown(use)) return;
      const href = hrefOf(use);
      if (!href) return;
      if (!href.startsWith("#")) {
        ref(href, use);
        return;
      }
      const top = document.getElementById(href.slice(1));
      if (!top || top === use || top.contains(use)) return;
      const nested = (e) => e !== top && e.closest(SVG_UNDRAWN) !== top.closest(SVG_UNDRAWN);
      for (const el of [top, ...top.querySelectorAll("*")]) {
        if (!SVG_SHAPES.has(el.localName) || (el !== top && nested(el.parentElement))) continue;
        const s = getComputedStyle(use);
        const fill = paintThroughUse(el, top, use, "fill");
        const stroke = paintThroughUse(el, top, use, "stroke");
        if (fill !== "none" && parseFloat(s.fillOpacity) > 0) add(fill, use);
        if (stroke !== "none" && parseFloat(s.strokeOpacity) > 0 && parseFloat(getComputedStyle(el).strokeWidth) > 0) add(stroke, use);
      }
    };
    const svgInside = (svg) => {
      for (const el of svg.querySelectorAll("*")) {
        if (el.closest(SVG_UNDRAWN)) continue;
        if (el.localName === "image") {
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0 && shown(el)) {
            images += 1;
            ref(hrefOf(el), el);
          }
        } else if (el.localName === "use") {
          useInside(el);
        } else if (SVG_SHAPES.has(el.localName)) {
          shape(el);
        }
      }
    };
    // html, then body, read directly: body paints the canvas even when it has no box of its own (every
    // child out of flow), so the walk would not keep it.
    readBox(root, getComputedStyle(root));
    const bodyStyle = body ? getComputedStyle(body) : null;
    if (bodyStyle && bodyStyle.display !== "none") readBox(body, bodyStyle);
    for (const el of walk().seen) {
      if (el === body) continue;
      readBox(el, getComputedStyle(el));
      if (el.tagName === "IMG") {
        images += 1;
        ref(el.currentSrc || el.src, el);
      } else if (el instanceof SVGSVGElement) {
        svgInside(el);
      }
    }
    return {
      overflow: { right: Math.max(0, root.scrollWidth - innerWidth), bottom: Math.max(0, root.scrollHeight - innerHeight) },
      colors: [...colors].map(([hex, list]) => ({ hex, where: list })),
      symbolRefs,
      images,
      unread,
    };
  };

  // ---- reader: motion (the elements the motion probe recorded, and the gradients, read only) ----
  // For window.__lazuliMotion.targets from opts.from on: kept when the walk keeps the element or its
  // closest svg or video (the walk does not go inside them), inView when its box meets the viewport now; an
  // element no longer in the page is read through the nearest of its recorded ancestors still in it.
  // gradients: kept elements whose computed background-image holds a gradient, the box clipped to the
  // viewport (viewport coordinates), the first opts.maxGradients (MAX_GRADIENTS), noted when cut.
  const motion = ({ from = 0, maxGradients, snapshot = null }) => {
    const seen = new Set(walk().seen);
    const w = root.clientWidth;
    const h = root.clientHeight;
    const keptEl = (el) => {
      if (seen.has(el)) return true;
      for (let a = el.closest("svg"); a; a = a.parentElement && a.parentElement.closest("svg")) {
        if (seen.has(a)) return true;
      }
      const video = el.closest("video");
      return !!video && seen.has(video);
    };
    const meets = (r) => r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < w && r.top < h;
    const all = (window.__lazuliMotion && window.__lazuliMotion.targets) || [];
    const holders = (window.__lazuliMotion && window.__lazuliMotion.holders) || [];
    const targets = [];
    for (let index = from; index < all.length; index++) {
      // An element taken out of the page after its animation (split words unwrapped) is read as the nearest
      // ancestor it had that is still in the page: the motion stays, its own box is gone.
      const recorded = all[index];
      const el = recorded && !recorded.isConnected ? (holders[index] || []).find((h) => h.isConnected) || recorded : recorded;
      const connected = !!el && el.isConnected;
      targets.push({
        index,
        selector: recorded ? selectorOf(recorded) : "",
        kept: connected && keptEl(el),
        inView: connected && meets(el.getBoundingClientRect()),
      });
    }
    const found = [];
    for (const el of walk().seen) {
      if (!getComputedStyle(el).backgroundImage.includes("gradient(")) continue;
      const r = el.getBoundingClientRect();
      const left = Math.max(0, r.left);
      const top = Math.max(0, r.top);
      const right = Math.min(w, r.right);
      const bottom = Math.min(h, r.bottom);
      if (right > left && bottom > top) found.push({ selector: selectorOf(el), box: { x: left, y: top, w: right - left, h: bottom - top } });
    }
    const notes = framesNote("motion inside one is not read.");
    if (found.length > maxGradients) notes.push(`The first ${maxGradients} of ${found.length} gradients on the screen were read.`);
    if (!snapshot) return { targets, gradients: found.slice(0, maxGradients), notes };
    // With opts.snapshot (frames pass): each target's box now (viewport coordinates), the
    // kept element painted at every point of a grid of snapshot px (the selector index per point, row by row,
    // from 0 to the viewport size inclusive), and the visible video and audio elements with controls.
    for (const t of targets) {
      const el = all[t.index];
      const r = el && el.isConnected ? el.getBoundingClientRect() : null;
      t.box = r ? { x: r.left, y: r.top, width: r.width, height: r.height } : null;
    }
    const selectors = [];
    const indexOf = new Map();
    const keptAt = (x, y) => {
      for (let el = document.elementFromPoint(x, y); el; el = el.parentElement) if (keptEl(el)) return el;
      return null;
    };
    const cols = Math.floor(w / snapshot) + 1;
    const rows = Math.floor(h / snapshot) + 1;
    const at = [];
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const el = keptAt(Math.min(i * snapshot, w - 1), Math.min(j * snapshot, h - 1));
        if (!el) {
          at.push(-1);
          continue;
        }
        if (!indexOf.has(el)) {
          indexOf.set(el, selectors.length);
          selectors.push(selectorOf(el));
        }
        at.push(indexOf.get(el));
      }
    }
    const media = [];
    for (const el of seen) {
      if ((el.tagName === "VIDEO" || el.tagName === "AUDIO") && el.controls && meets(el.getBoundingClientRect())) media.push({ kind: el.tagName.toLowerCase(), selector: selectorOf(el) });
    }
    return { targets, gradients: found.slice(0, maxGradients), notes, points: { step: snapshot, cols, rows, at, selectors }, media };
  };

  // ---- reader: content (text as written, read only) ----
  // Definitions, not cutoffs (fixed before any page was read).
  const NAV_REGIONS = "nav, header, footer, [role=navigation], [role=banner], [role=contentinfo]";
  const HEADING_SCOPE = "h1, h2, h3, h4, h5, h6, [role=heading]";
  // The nearest ancestor (or self) up to el whose box is not inline: text of two such boxes is two blocks.
  const blockOf = (node, el) => {
    for (let e = node; e && e !== el; e = e.parentElement) if (!getComputedStyle(e).display.startsWith("inline")) return e;
    return el;
  };
  // visibleText with a space between text of different block-level boxes (a card link holding an h3 and a
  // p reads "Linen shirt From R$ 120"). Its own helper: controlName and the other readers are unchanged.
  const blockText = (el, skipFields = false) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let text = "";
    let last = null;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const parent = n.parentElement;
      if (skipFields && parent?.closest("select, textarea")) continue;
      if (!parent || SKIP.has(parent.tagName) || !paintsWithin(parent, el)) continue;
      const block = blockOf(parent, el);
      if (last !== null && block !== last) text += " ";
      text += n.nodeValue;
      last = block;
    }
    return collapse(text);
  };
  const contentKept = () => walk().seen.filter((el) => !offPage(el));
  const content = () => {
    const items = [];
    const alerts = [];
    const kept = contentKept();
    // Elements tied to an invalid field (aria-describedby, aria-errormessage): the field's message, never
    // listed again as an alert.
    const tied = [...document.querySelectorAll("[aria-invalid=true]")].filter(isField).flatMap((f) => [...idRefs(f, "aria-describedby"), ...idRefs(f, "aria-errormessage")]);
    const isTied = (el) => tied.some((t) => t === el || t.contains(el) || el.contains(t));
    for (const el of kept) {
      const k = kindOf(el);
      let kind = null;
      if (k === "button" || k === "link") kind = k;
      else if (el.matches(HEADING_SCOPE)) kind = "heading";
      else if (el.tagName === "LABEL") kind = "label";
      if (kind !== null) {
        const control = kind === "button" || kind === "link";
        const shownOwn = blockText(el, kind === "label");
        const text = control ? ariaName(el).name || shownOwn || controlName(el) : shownOwn;
        if (text) {
          let href = null;
          if (el.tagName === "A" && el.hasAttribute("href")) {
            try {
              const u = new URL(el.href, document.baseURI);
              // A non-empty fragment is part of the destination ("/" and "/#contato" are two places);
              // an empty "#" is dropped (URL.hash is "" for it).
              href = u.href.replace(/#$/, "");
            } catch {
              href = null;
            }
          }
          // ownText: the element paints text of its own: its text nodes, or the value an input button shows
          // (submit, button, reset). A name from aria-label, aria-labelledby, an image alt or a title alone is not.
          const shownValue = el.tagName === "INPUT" && BUTTON_INPUT.has(el.type) && collapse(el.value) !== "";
          items.push({ kind, text, transform: getComputedStyle(el).textTransform, selector: selectorOf(el), nav: el.closest(NAV_REGIONS) !== null, href, ownText: shownOwn !== "" || shownValue });
        }
      }
      if (roleOf(el) === "alert" || collapse(el.getAttribute("aria-live")).toLowerCase() === "assertive") {
        if (isTied(el) || alerts.some((a) => a.el.contains(el))) continue;
        const text = blockText(el);
        if (text) alerts.push({ el, text, selector: selectorOf(el) });
      }
    }
    return { items, alerts: alerts.map(({ text, selector }) => ({ text, selector })), notes: framesNote("text inside one is not read.") };
  };

  // ---- reader: chart (svg and canvas charts at rest, read only) ----
  // For each outermost svg and each canvas the walk keeps (walk().seen; no second visibility test), both
  // sides at least opts.minSide, in document order, the first opts.maxCharts (noted when cut): its page box,
  // name, chart word, background and, for an svg, the shapes and texts that paint inside it and the legend
  // of the chart or of its container. A canvas is read as a box and a name only: no context is created on a
  // page canvas and its pixels are never read here (no getContext, toDataURL, toBlob or getImageData on
  // it), and no library object is read. Inside the svg (which the walk does not enter) a shape or
  // text counts only when it paints: no display none on it or an ancestor inside the svg, visibility
  // visible, an opacity product above 0, a box with area that meets the svg's box, and not inside
  // SVG_UNDRAWN. A clip path of one rect (user space) is applied to the box; any other clip path is counted
  // in unread.clip and not applied. A url() paint (gradient, pattern) is counted in unread.paint. A use is
  // read as its own box with its own computed paint and is never expanded. Charts inside a frame are not read.
  const CHART_SHAPES = new Set(["path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "use"]);
  const PATH_ARGS = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };
  const chart = (o) => {
    const re = (r) => new RegExp(r.source, r.flags);
    const chartWords = re(o.chartWords);
    const legendWord = re(o.legendWord);
    const axisWords = re(o.axisWords);
    const seenSet = new Set(walk().seen);
    const attr = (el, n) => el.getAttribute(n) || "";
    const named = (el) =>
      ["role", "aria-roledescription", "aria-label", "class", "id"]
        .flatMap((n) => attr(el, n).toLowerCase().split(/[^a-z0-9áà]+/))
        .some((t) => t && chartWords.test(t));
    const chartWordOf = (el) => {
      for (let e = el, i = 0; e && i <= o.containerLevels; e = e.parentElement, i++) if (named(e)) return true;
      return false;
    };
    const isLegend = (e) => legendWord.test(attr(e, "class")) || legendWord.test(attr(e, "id")) || legendWord.test(attr(e, "aria-label"));
    const clean = (t) => (t || "").replace(/\s+/g, " ").trim();
    const nameOf = (el) => {
      const label = clean(attr(el, "aria-label"));
      if (label) return label;
      const ids = clean(attr(el, "aria-labelledby"));
      const by = ids ? clean(ids.split(" ").map((id) => document.getElementById(id)?.textContent || "").join(" ")) : "";
      if (by) return by;
      const title = el.localName === "svg" ? [...el.children].find((c) => c.localName === "title") : null;
      if (title && clean(title.textContent)) return clean(title.textContent);
      const caption = el.closest("figure")?.querySelector("figcaption");
      return caption && clean(caption.textContent) ? clean(caption.textContent) : null;
    };
    // A computed color as { rgb, a } (a in 0 to 1); null when it is not a color.
    const rgba = (v) => {
      const s = (v || "").trim();
      const m = /^rgba?\(([^)]+)\)$/.exec(s);
      if (m) {
        const p = m[1].split(/[\s,/]+/).filter(Boolean);
        const a = p.length >= 4 ? (p[3].endsWith("%") ? parseFloat(p[3]) / 100 : parseFloat(p[3])) : 1;
        return { rgb: p.slice(0, 3).map(parseFloat), a };
      }
      const c = s && s !== "none" ? throughCanvas(s) : null;
      return c ? { rgb: [c.r, c.g, c.b], a: c.a / 255 } : null;
    };
    const over = (rgb, a, bg) => hexOf(rgb.map((x, i) => x * a + bg[i] * (1 - a)));
    // The nearest painted background up the tree, translucent layers composited, over white when none.
    const backgroundOf = (el) => {
      const layers = [];
      for (let e = el; e; e = e.parentElement) {
        const c = rgba(getComputedStyle(e).backgroundColor);
        if (c && c.a > 0) {
          layers.push(c);
          if (c.a >= 1) break;
        }
      }
      return layers.reverse().reduce((bg, c) => bg.map((x, i) => c.rgb[i] * c.a + x * (1 - c.a)), [255, 255, 255]);
    };
    const meet = (a, b) => ({ left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) });
    const full = (c) => c.right > c.left && c.bottom > c.top;
    const pageBox = (c) => ({ x: c.left + scrollX, y: c.top + scrollY, w: c.right - c.left, h: c.bottom - c.top });
    // A clip path of one rect without transforms, in user space, as a client rect; null for any other.
    const clipRect = (el, value) => {
      const m = /^url\(\s*["']?#([^"')]+)["']?\s*\)$/.exec(value);
      const cp = m ? document.getElementById(m[1]) : null;
      if (!cp || cp.localName !== "clipPath" || attr(cp, "clipPathUnits") === "objectBoundingBox" || cp.hasAttribute("transform")) return null;
      const kids = [...cp.children];
      if (kids.length !== 1 || kids[0].localName !== "rect" || kids[0].hasAttribute("transform")) return null;
      const ctm = el.getScreenCTM();
      if (!ctm) return null;
      const r = kids[0];
      const [x, y, w, h] = [r.x, r.y, r.width, r.height].map((l) => l.baseVal.value);
      const pts = [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].map(([px, py]) => new DOMPoint(px, py).matrixTransform(ctm));
      return { left: Math.min(...pts.map((p) => p.x)), right: Math.max(...pts.map((p) => p.x)), top: Math.min(...pts.map((p) => p.y)), bottom: Math.max(...pts.map((p) => p.y)) };
    };
    // What the ancestors inside the svg pass down: display none, the opacity product, a rect clip, an unread clip.
    const stateOf = (el, svg, memo) => {
      if (el === svg || !el) return { none: false, opacity: 1, clip: null, bad: false };
      if (memo.has(el)) return memo.get(el);
      const parent = stateOf(el.parentElement, svg, memo);
      const s = getComputedStyle(el);
      let st;
      if (parent.none || s.display === "none") {
        st = { none: true };
      } else {
        let { clip, bad } = parent;
        if (s.clipPath && s.clipPath !== "none") {
          const c = clipRect(el, s.clipPath);
          if (c) clip = clip ? meet(clip, c) : c;
          else bad = true;
        }
        st = { none: false, opacity: parent.opacity * parseFloat(s.opacity), clip, bad };
      }
      memo.set(el, st);
      return st;
    };
    const axisMemo = new Map();
    const axisOf = (el, svg) => {
      if (!el || el === svg) return false;
      if (!axisMemo.has(el)) axisMemo.set(el, axisWords.test(attr(el, "class")) || axisWords.test(attr(el, "id")) || axisOf(el.parentElement, svg));
      return axisMemo.get(el);
    };
    // The vertices of a path's d (end points of each segment), null when it cannot be read.
    const pathVertices = (d) => {
      const tokens = (d || "").match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) || [];
      const pts = [];
      let cmd = null;
      let x = 0;
      let y = 0;
      let sx = 0;
      let sy = 0;
      for (let i = 0; i < tokens.length; ) {
        if (/[a-zA-Z]/.test(tokens[i])) {
          cmd = tokens[i++];
          if (cmd === "z" || cmd === "Z") {
            x = sx;
            y = sy;
            continue;
          }
        }
        const lc = cmd ? cmd.toLowerCase() : null;
        const n = PATH_ARGS[lc];
        if (!n) return pts.length ? pts : null;
        const a = tokens.slice(i, i + n).map(Number);
        if (a.length < n || a.some((v) => Number.isNaN(v))) return pts.length ? pts : null;
        i += n;
        const rel = cmd === lc;
        if (lc === "h") x = rel ? x + a[0] : a[0];
        else if (lc === "v") y = rel ? y + a[0] : a[0];
        else {
          x = rel ? x + a[n - 2] : a[n - 2];
          y = rel ? y + a[n - 1] : a[n - 1];
        }
        if (lc === "m") {
          sx = x;
          sy = y;
          cmd = rel ? "l" : "L";
        }
        pts.push([x, y]);
      }
      return pts;
    };
    const verticesOf = (el) => {
      if (el.localName === "path") return pathVertices(attr(el, "d"));
      if (el.localName === "line") return [[el.x1.baseVal.value, el.y1.baseVal.value], [el.x2.baseVal.value, el.y2.baseVal.value]];
      if (el.localName === "polyline" || el.localName === "polygon") {
        const list = el.points;
        const pts = [];
        for (let i = 0; i < list.numberOfItems; i++) pts.push([list.getItem(i).x, list.getItem(i).y]);
        return pts;
      }
      return null;
    };
    // The painted client box of an element inside an svg, with its opacity product; null when it paints
    // nothing there. An unread clip is reported, not applied.
    const placed = (el, svg, memo, frame) => {
      const st = stateOf(el, svg, memo);
      if (st.none) return null;
      const s = getComputedStyle(el);
      if (s.visibility !== "visible" || !(st.opacity > 0)) return null;
      const r = el.getBoundingClientRect();
      let c = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      if (!full(c)) return null;
      c = meet(c, frame);
      if (!full(c)) return null;
      if (st.clip) {
        c = meet(c, st.clip);
        if (!full(c)) return null;
      }
      return { s, c, opacity: st.opacity, bad: st.bad };
    };
    // The paint a shape shows: its fill (not for a line), else its stroke; { url: true } for a paint server.
    const paintOf = (el, s, opacity, bg) => {
      const p = svgPaints(s);
      const pick = (v, o, shape) => {
        if (!v) return null;
        if (/^url\(/.test(v)) return { shape, color: null };
        const c = rgba(v);
        return c && c.a * o > 0 ? { shape, color: over(c.rgb, c.a * o * opacity, bg) } : null;
      };
      return (el.localName === "line" ? null : pick(p.fill, parseFloat(s.fillOpacity), "fill")) ?? pick(p.stroke, parseFloat(s.strokeOpacity), "stroke");
    };
    const shapeOf = (el, svg, memo, frame, bg) => {
      const at = placed(el, svg, memo, frame);
      if (!at) return null;
      const paint = paintOf(el, at.s, at.opacity, bg);
      return paint ? { at, paint } : null;
    };
    const textOfSvg = (el, svg, memo, frame, bg, inLegend) => {
      const text = clean(el.textContent);
      if (!text) return null;
      const at = placed(el, svg, memo, frame);
      if (!at) return null;
      const ctm = el.getScreenCTM();
      const scale = ctm ? Math.sqrt(Math.abs(ctm.a * ctm.d - ctm.b * ctm.c)) : 1;
      const paint = paintOf(el, at.s, at.opacity, bg);
      return { text, selector: selectorOf(el), box: pageBox(at.c), px: parseFloat(at.s.fontSize) * scale, color: paint ? paint.color : null, inLegend };
    };
    const outerSvg = (el) => {
      let top = null;
      for (let e = el.closest("svg"); e; e = e.parentElement && e.parentElement.closest("svg")) top = e;
      return top;
    };
    const frameOf = (svg) => {
      const r = svg.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    };
    // The legend: swatches (painted shapes in it, and HTML elements in it of at most swatchPx a side with a
    // background color) and texts. null when nothing in it paints.
    const memos = new Map();
    const memoOf = (svg) => {
      if (!memos.has(svg)) memos.set(svg, new Map());
      return memos.get(svg);
    };
    const readLegend = (legendEl, bg) => {
      const swatches = [];
      const texts = [];
      const inSvg = legendEl.localName !== "svg" && legendEl.closest("svg");
      if (!inSvg && !seenSet.has(legendEl)) return null;
      for (const el of [legendEl, ...legendEl.querySelectorAll("*")]) {
        const svg = el instanceof SVGElement ? outerSvg(el) : null;
        if (svg) {
          if (!seenSet.has(svg) || el.closest(SVG_UNDRAWN)) continue;
          if (CHART_SHAPES.has(el.localName)) {
            const sh = shapeOf(el, svg, memoOf(svg), frameOf(svg), bg);
            if (sh && sh.paint.color) swatches.push({ color: sh.paint.color, box: pageBox(sh.at.c) });
          } else if (el.localName === "text") {
            const t = textOfSvg(el, svg, memoOf(svg), frameOf(svg), bg, true);
            if (t) texts.push(t);
          }
          continue;
        }
        if (!seenSet.has(el)) continue;
        const s = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        const c = rgba(s.backgroundColor);
        if (r.width <= o.swatchPx && r.height <= o.swatchPx && c && c.a > 0) swatches.push({ color: over(c.rgb, c.a, bg), box: box(r) });
        const nodes = [...el.childNodes].filter((n) => n.nodeType === 3 && LETTER.test(n.nodeValue));
        const rects = nodes.length ? rectsOf(nodes) : [];
        if (rects.length) {
          const col = rgba(s.color);
          texts.push({
            text: textOf(nodes), selector: selectorOf(el), box: box(union(rects)), px: parseFloat(s.fontSize),
            color: col ? over(col.rgb, col.a, bg) : null, inLegend: true,
          });
        }
      }
      return swatches.length || texts.length ? { selector: selectorOf(legendEl), swatches, texts } : null;
    };
    const readSvg = (svg, raw) => {
      const memo = memoOf(svg);
      const frame = frameOf(svg);
      const bg = backgroundOf(svg);
      let legendEl = [...svg.querySelectorAll("*")].find((e) => !e.closest(SVG_UNDRAWN) && isLegend(e)) ?? null;
      for (let a = svg.parentElement, i = 0; !legendEl && a && i < o.containerLevels; a = a.parentElement, i++) {
        legendEl = [...a.querySelectorAll("*")].find((e) => !svg.contains(e) && !e.contains(svg) && isLegend(e)) ?? null;
      }
      raw.legend = legendEl ? readLegend(legendEl, bg) : null;
      for (const el of svg.querySelectorAll("*")) {
        const isShape = CHART_SHAPES.has(el.localName);
        const isText = el.localName === "text";
        if (!isShape && !isText) continue;
        if (raw.cut.marks && raw.cut.texts) break;
        if (el.closest(SVG_UNDRAWN)) continue;
        if (isShape && raw.marks.length >= o.maxMarks) {
          raw.cut.marks = true;
          continue;
        }
        if (isText && raw.texts.length >= o.maxTexts) {
          raw.cut.texts = true;
          continue;
        }
        const inLegend = !!legendEl && legendEl.contains(el);
        if (isText) {
          const t = textOfSvg(el, svg, memo, frame, bg, inLegend);
          if (t) raw.texts.push(t);
          continue;
        }
        const sh = shapeOf(el, svg, memo, frame, bg);
        if (!sh) continue;
        if (sh.at.bad) raw.unread.clip += 1;
        if (sh.paint.color === null) raw.unread.paint += 1;
        const v = verticesOf(el);
        const straight = el.localName === "line" || (!!v && v.length === 2 && (Math.abs(v[0][0] - v[1][0]) < 1e-6 || Math.abs(v[0][1] - v[1][1]) < 1e-6));
        raw.marks.push({
          tag: el.localName, selector: selectorOf(el), shape: sh.paint.shape, color: sh.paint.color, box: pageBox(sh.at.c),
          points: v ? v.length : null, straight, axisLike: axisOf(el, svg), inLegend,
        });
      }
    };
    const found = walk().seen.filter((el) => {
      if (!(el instanceof SVGSVGElement || el.tagName === "CANVAS")) return false;
      if (el instanceof SVGSVGElement && el.parentElement && el.parentElement.closest("svg")) return false;
      const r = el.getBoundingClientRect();
      return r.width >= o.minSide && r.height >= o.minSide;
    });
    // The part of the chart that paints: its box cut by every ancestor that
    // clips on an axis (up to a fixed ancestor) and by the document, in page coordinates; null when empty.
    const visibleOf = (el) => {
      const r = el.getBoundingClientRect();
      let c = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      for (let a = el.parentElement; a && a !== body && a !== root; a = a.parentElement) {
        const s = getComputedStyle(a);
        // Overflow clips at the padding box: inside the borders and any scrollbar.
        const b = a.getBoundingClientRect();
        const left = b.left + a.clientLeft;
        const top = b.top + a.clientTop;
        c = narrow(c, s, { left, top, right: left + a.clientWidth, bottom: top + a.clientHeight });
        if (s.position === "fixed") break;
      }
      c = meetDoc(c);
      return c.right > c.left && c.bottom > c.top ? pageBox(c) : null;
    };
    const meetDoc = (c) => ({
      left: Math.max(c.left, -scrollX), top: Math.max(c.top, -scrollY),
      right: Math.min(c.right, root.scrollWidth - scrollX), bottom: Math.min(c.bottom, root.scrollHeight - scrollY),
    });
    const charts = found.slice(0, o.maxCharts).map((el, index) => {
      const kind = el.tagName === "CANVAS" ? "canvas" : "svg";
      const raw = {
        index, kind, selector: selectorOf(el), box: box(el.getBoundingClientRect()), visible: visibleOf(el), name: nameOf(el), chartWord: chartWordOf(el),
        background: hexOf(backgroundOf(el)), marks: [], texts: [], legend: null, cut: { marks: false, texts: false }, unread: { paint: 0, clip: 0 },
      };
      if (kind === "svg") readSvg(el, raw);
      return raw;
    });
    const notes = framesNote("a chart inside one is not read.");
    if (found.length > o.maxCharts) notes.push(`The first ${o.maxCharts} of ${found.length} svg and canvas elements of chart size were read.`);
    return { charts, notes };
  };

  // The viewport reader: whether the page hides its overflow on each axis (the one place this lock is read).
  const viewport = () => ({ lockedX: locked(viewportOverflow("x")), lockedY: locked(viewportOverflow("y")) });

  // The pinned reader: leaves at globalThis[opts.stashKey] a test of whether an element or an ancestor is pinned,
  // for in-page callers only (weight.js), so the weight measurer reads chrome as the walk does.
  const pinnedTest = (o) => {
    globalThis[o.stashKey] = (el) => {
      for (let e = el; e && e !== body; e = e.parentElement) if (pinned(getComputedStyle(e), e)) return true;
      return false;
    };
  };

  const readers = { layout, rhythm, components, forms, actions, piece, motion, content, seen: contentKept, chart, viewport, pinned: pinnedTest };
  // Every reader says how many data-block marks the page carries; Node notes them when they were not read.
  const out = readers[opts.read](opts);
  if (out && typeof out === "object" && !Array.isArray(out)) {
    out.marks = document.querySelectorAll("[data-block]").length;
    // With options asked, whether the blocks were the marks (a mark in the walk) or the finished-page blocks.
    if (opts.options === true) out.byMarks = isOptions();
  }
  return out;
}
