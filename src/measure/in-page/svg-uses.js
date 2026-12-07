// Evaluated inside the page as a function expression: (svgText, cap) => { parsed, copies }.
// Plain script, no imports. The SVG text is parsed with DOMParser (nothing in it runs or is drawn) and the
// elements its <use> references add once drawn are counted: each use adds a copy of the element it points to
// (#fragment only), with that element's own use copies. Each element is counted once (memoized), a reference
// cycle adds nothing, and the counts stop at cap + 1, so the count itself stays linear in the file.
(svgText, cap) => {
  const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
  const root = doc.documentElement;
  if (!root || root.localName !== "svg" || doc.getElementsByTagName("parsererror").length > 0) {
    return { parsed: false, copies: 0 };
  }
  const byId = new Map();
  for (const el of root.querySelectorAll("[id]")) if (!byId.has(el.id)) byId.set(el.id, el);
  const target = (use) => {
    const ref = (use.getAttribute("href") ?? use.getAttributeNS("http://www.w3.org/1999/xlink", "href") ?? "").trim();
    return ref.startsWith("#") ? byId.get(ref.slice(1)) ?? null : null;
  };
  const limit = cap + 1;
  const add = (a, b) => Math.min(limit, a + b);
  // added(el): elements the use references inside el add; drawn(el): el, its descendants and those copies.
  const addedOf = new Map();
  const drawnOf = new Map();
  const busy = new Set();
  const walk = (el) => {
    if (drawnOf.has(el) || busy.has(el)) return;
    busy.add(el);
    let added = 0;
    let drawn = 1;
    for (const c of el.children) {
      walk(c);
      added = add(added, addedOf.get(c) ?? 0);
      drawn = add(drawn, drawnOf.get(c) ?? 0);
    }
    if (el.localName === "use") {
      const t = target(el);
      if (t) {
        walk(t);
        // A target still being walked is an ancestor: a cycle, which draws nothing.
        const copy = drawnOf.get(t) ?? 0;
        added = add(added, copy);
        drawn = add(drawn, copy);
      }
    }
    busy.delete(el);
    addedOf.set(el, added);
    drawnOf.set(el, drawn);
  };
  walk(root);
  return { parsed: true, copies: addedOf.get(root) };
}
