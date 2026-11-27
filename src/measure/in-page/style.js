// Evaluated inside the page as a function expression: (rules, maxOffenders) => { rules, notes }.
// Plain script, no imports. Each rule is { id, threshold: { selector, property, forbid?, min?, max? } }.
(ruleList, maxOffenders) => {
  const out = {};
  const notes = [];

  const selectorOf = (el) => {
    const tag = el.tagName.toLowerCase();
    if (el.id) return `${tag}#${CSS.escape(el.id)}`;
    const first = (el.getAttribute("class") || "").split(/\s+/).find(Boolean);
    return first ? `${tag}.${CSS.escape(first)}` : tag;
  };

  // Not display:none, so every property resolves; kept out of sight and out of layout.
  const probe = document.createElement("div");
  probe.setAttribute("aria-hidden", "true");
  probe.style.cssText = "position:absolute;visibility:hidden;pointer-events:none;width:0;height:0;overflow:hidden";
  (document.body || document.documentElement).appendChild(probe);

  // A forbidden value is read back through a probe element, so #000, black and rgb(0, 0, 0) are one value.
  const normalize = (property, value) => {
    probe.style.removeProperty(property);
    probe.style.setProperty(property, String(value));
    if (probe.style.getPropertyValue(property) === "") return null;
    return getComputedStyle(probe).getPropertyValue(property).trim();
  };

  try {
    for (const rule of ruleList) {
      const t = rule.threshold;
      const bad = (what) => notes.push(`${rule.id}: ${what}; rule not checked`);
      if (!t || typeof t !== "object") {
        bad("the threshold is missing");
        continue;
      }
      if (typeof t.selector !== "string" || t.selector.trim() === "") {
        bad("the threshold has no selector");
        continue;
      }
      if (typeof t.property !== "string" || t.property.trim() === "") {
        bad("the threshold has no property");
        continue;
      }
      const hasForbid = Array.isArray(t.forbid) && t.forbid.length > 0;
      const hasMin = typeof t.min === "number" && Number.isFinite(t.min);
      const hasMax = typeof t.max === "number" && Number.isFinite(t.max);
      if (!hasForbid && !hasMin && !hasMax) {
        bad("the threshold needs forbid, min or max");
        continue;
      }
      if (!CSS.supports(t.property, "initial")) {
        bad(`${t.property} is not a CSS property`);
        continue;
      }
      let els;
      try {
        els = [...document.querySelectorAll(t.selector)];
      } catch {
        bad(`${t.selector} is not a valid selector`);
        continue;
      }
      const forbidden = hasForbid ? new Set(t.forbid.map((v) => normalize(t.property, v) ?? String(v).trim())) : null;

      let checked = 0;
      let compared = 0;
      let nonNumeric = 0;
      let offending = 0;
      const offenders = [];
      for (const el of els) {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        const cs = getComputedStyle(el);
        if (cs.visibility === "hidden") continue;
        checked += 1;
        const value = cs.getPropertyValue(t.property).trim();
        let hit = false;
        let didCompare = false;
        if (forbidden) {
          didCompare = true;
          if (forbidden.has(value)) hit = true;
        }
        if (hasMin || hasMax) {
          const n = parseFloat(value);
          if (Number.isFinite(n)) {
            didCompare = true;
            if (hasMin && n < t.min) hit = true;
            if (hasMax && n > t.max) hit = true;
          } else {
            nonNumeric += 1;
          }
        }
        if (didCompare) compared += 1;
        if (hit) {
          offending += 1;
          if (offenders.length < maxOffenders) offenders.push({ selector: selectorOf(el), value });
        }
      }
      if (nonNumeric > 0) {
        notes.push(`${rule.id}: ${nonNumeric} ${nonNumeric === 1 ? "element has" : "elements have"} a non-numeric ${t.property}; not compared`);
      }
      out[rule.id] = { checked, compared, offending, offenders };
    }
  } finally {
    probe.remove();
  }
  return { rules: out, notes };
}
