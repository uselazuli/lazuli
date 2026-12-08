// Evaluated inside the page; injected as source into composition.js (its second argument) and into the
// states measurer. Plain script, no imports. It evaluates to the function
// (el, props, parts) => { "<part> <property>": value }, with part "self" always and, with parts true,
// "::before" and "::after" (when their content is not none) and "child<i>" for the first
// LOOK_DESCENDANTS descendant elements in document order. Values are computed values, trimmed.
// The function carries the limit as look.descendants, so the components reader notes when it cuts.
(() => {
  // Sampling limit, not a rule cutoff: descendant elements read per control when parts are read.
  const LOOK_DESCENDANTS = 20;
  const read = (s, props, part, out) => {
    for (const p of props) out[`${part} ${p}`] = s.getPropertyValue(p).trim();
  };
  const look = (el, props, parts) => {
    const out = {};
    read(getComputedStyle(el), props, "self", out);
    if (!parts) return out;
    for (const pseudo of ["::before", "::after"]) {
      const s = getComputedStyle(el, pseudo);
      if (s.content !== "none") read(s, props, pseudo, out);
    }
    const kids = el.querySelectorAll("*");
    const n = Math.min(kids.length, LOOK_DESCENDANTS);
    for (let i = 0; i < n; i++) read(getComputedStyle(kids[i]), props, `child${i}`, out);
    return out;
  };
  look.descendants = LOOK_DESCENDANTS;
  return look;
})()
