// Evaluated inside the page as a function expression: (svgText, ref, listed) => { parsed, strokes, liveText,
// external }; every stroke is returned, with a selector on the first listed ones and the thinnest.
// Plain script, no imports. The SVG text is parsed with DOMParser (nothing in it runs) and sanitized before it
// is attached: script, foreignObject and animation elements are dropped, every on* attribute is removed, and
// every reference that is not a #fragment (href, xlink:href, src, url(...) in an attribute or a style, and
// @import) is removed and counted in external. The copy is then inlined at ref px on its longer side, and each
// rendered stroke's width is read from geometry: strokeWidth * sqrt(|a*d - b*c|) of getScreenCTM(), or
// strokeWidth with fixed true under vector-effect: non-scaling-stroke.
(svgText, ref, listed) => {
  const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
  const root = doc.documentElement;
  if (!root || root.localName !== "svg" || doc.getElementsByTagName("parsererror").length > 0) {
    return { parsed: false, strokes: [], liveText: 0, external: 0 };
  }

  let external = 0;
  const DROP = new Set(["script", "foreignObject", "animate", "set", "animateTransform", "animateMotion"]);
  // Elements outside the SVG namespace (an HTML iframe, editor metadata) are dropped too.
  for (const el of [...root.querySelectorAll("*")]) {
    if (DROP.has(el.localName) || el.namespaceURI !== "http://www.w3.org/2000/svg") el.remove();
  }
  const localRef = (v) => v.trim().startsWith("#");
  // A data: URL is inside the file (the <img> render draws it): removed from the copy, never counted.
  const inside = (v) => /^data:/i.test(v.trim());
  // url(...) and @import references that are not #fragments, removed from a CSS text and counted.
  const cleanCss = (css) => {
    let text = css.replace(/@import[^;]*;?/gi, () => {
      external += 1;
      return "";
    });
    text = text.replace(/url\(\s*(['"]?)([^'")]*)\1\s*\)/gi, (whole, q, target) => {
      if (localRef(target)) return whole;
      if (!inside(target)) external += 1;
      return "none";
    });
    return text;
  };
  for (const el of [root, ...root.querySelectorAll("*")]) {
    if (el.localName === "style") el.textContent = cleanCss(el.textContent);
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase();
      const local = attr.localName.toLowerCase();
      if (name.startsWith("on")) {
        el.removeAttributeNode(attr);
      } else if (local === "href" || local === "src") {
        if (!localRef(attr.value)) {
          if (attr.value.trim() !== "" && !inside(attr.value)) external += 1;
          el.removeAttributeNode(attr);
        }
      } else if (name === "style" || /url\(/i.test(attr.value)) {
        const cleaned = cleanCss(attr.value);
        if (cleaned !== attr.value) attr.value = cleaned;
      }
    }
  }

  const liveText = [...root.querySelectorAll("text")].filter((t) => !t.parentElement.closest("text")).length;

  // Inline the sanitized copy at ref px on its longer side, top left of the page.
  const svg = document.importNode(root, true);
  if (!svg.getAttribute("viewBox")) {
    const w = parseFloat(svg.getAttribute("width"));
    const h = parseFloat(svg.getAttribute("height"));
    if (w > 0 && h > 0) svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
  }
  svg.setAttribute("width", String(ref));
  svg.setAttribute("height", String(ref));
  const box = document.createElement("div");
  box.style.cssText = `position:absolute;left:0;top:0;width:${ref}px;height:${ref}px;overflow:hidden`;
  box.appendChild(svg);
  document.body.appendChild(box);

  const HIDDEN = "defs, clipPath, mask, symbol, marker, pattern";
  const SHAPES = "path, rect, circle, ellipse, line, polyline, polygon, text";
  const selectorOf = (el) => {
    const steps = [];
    for (let e = el; e && e !== svg; e = e.parentElement) {
      const same = [...e.parentElement.children].filter((c) => c.localName === e.localName);
      steps.unshift(e.id ? `${e.localName}#${e.id}` : `${e.localName}:nth-of-type(${same.indexOf(e) + 1})`);
    }
    return ["svg", ...steps].join(" > ");
  };
  const strokes = [];
  const els = [];
  for (const el of svg.querySelectorAll(SHAPES)) {
    if (el.closest(HIDDEN)) continue;
    const s = getComputedStyle(el);
    if (s.display === "none" || s.visibility === "hidden") continue;
    if (!s.stroke || s.stroke === "none") continue;
    const width = parseFloat(s.strokeWidth);
    if (!(width > 0) || !(parseFloat(s.strokeOpacity) > 0)) continue;
    const fixed = s.vectorEffect === "non-scaling-stroke";
    const m = el.getScreenCTM();
    const scale = m ? Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) : 1;
    strokes.push({ selector: null, refPx: +(fixed ? width : width * scale).toFixed(3), fixed });
    els.push(el);
  }
  // A selector costs a walk over siblings, so it is built only for the strokes the report shows: the first
  // listed ones and, per kind (fixed or scaling), the first of the thinnest, which is the thinnest at any size.
  const first = (fixed) => {
    let best = -1;
    strokes.forEach((s, i) => {
      if (s.fixed === fixed && (best < 0 || s.refPx < strokes[best].refPx)) best = i;
    });
    return best;
  };
  const shown = new Set([first(true), first(false)]);
  for (let i = 0; i < Math.min(listed, strokes.length); i++) shown.add(i);
  for (const i of shown) if (i >= 0) strokes[i].selector = selectorOf(els[i]);
  box.remove();
  return { parsed: true, strokes, liveText, external };
}
