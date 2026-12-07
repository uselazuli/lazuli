import { makeFinding } from "../finding.mjs";

const clip = (s, n = 40) => (s.length > n ? `${s.slice(0, n - 3)}...` : s);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const SHOWN = 5;

function names(rule, m) {
  if (!m.a11y) return null;
  const list = m.a11y.unnamed ?? [];
  if (list.length === 0) return makeFinding(rule, m.width, "pass", "Every button, link and field has a name in the accessibility tree.");
  return makeFinding(
    rule,
    m.width,
    "fail",
    `${plural(list.length, "control")} without an accessible name.`,
    list.slice(0, SHOWN).map((u) => `${u.role} ${clip(u.selector)}`),
  );
}

function alt(rule, m) {
  if (!m.a11y) return null;
  const list = m.a11y.images ?? [];
  if (list.length === 0) return makeFinding(rule, m.width, "pass", "Every content image has a text alternative or is marked decorative.");
  return makeFinding(
    rule,
    m.width,
    "fail",
    `${plural(list.length, "image")} without a text alternative.`,
    list.slice(0, SHOWN).map((i) => `${clip(i.selector)} ${clip(i.src, 60)}`.trim()),
  );
}

function lang(rule, m) {
  if (!m.a11y) return null;
  if ((m.a11y.lang ?? "").trim() !== "") return makeFinding(rule, m.width, "pass", `The page language is set (${m.a11y.lang}).`);
  return makeFinding(rule, m.width, "fail", "The html element has no lang attribute.");
}

function title(rule, m) {
  if (!m.a11y) return null;
  if ((m.a11y.title ?? "").trim() !== "") return makeFinding(rule, m.width, "pass", "The page has a title.");
  return makeFinding(rule, m.width, "fail", "The page title is empty.");
}

function headings(rule, m) {
  if (!m.a11y) return null;
  const list = m.a11y.headings ?? [];
  const problems = [];
  if (!list.some((h) => h.level === 1)) problems.push("No h1 on the page.");
  for (let i = 1; i < list.length; i += 1) {
    if (list[i].level > list[i - 1].level + 1) {
      problems.push(`h${list[i - 1].level} "${clip(list[i - 1].text)}" is followed by h${list[i].level} "${clip(list[i].text)}".`);
    }
  }
  if (problems.length === 0) return makeFinding(rule, m.width, "pass", "There is an h1 and no heading level is skipped going down.");
  return makeFinding(rule, m.width, "hint", "The heading outline has gaps.", problems.slice(0, SHOWN));
}

function genericLinks(rule, m) {
  if (!m.a11y) return null;
  if (!Array.isArray(rule.threshold?.phrases) || rule.threshold.phrases.length === 0) return null;
  const list = m.a11y.genericLinks ?? [];
  if (list.length === 0) return makeFinding(rule, m.width, "pass", "No link is named only by a generic phrase.");
  return makeFinding(
    rule,
    m.width,
    "hint",
    `${plural(list.length, "link")} named only by a generic phrase.`,
    list.slice(0, SHOWN).map((l) => `${clip(l.selector)}: "${clip(l.text)}"`),
  );
}

function targetSize(rule, m) {
  if (!m.a11y) return null;
  const min = rule.threshold?.minPx;
  if (!Number.isFinite(min)) return null;
  const list = m.a11y.targets ?? [];
  if (list.length === 0) return makeFinding(rule, m.width, "pass", `Every target is ${min} by ${min} px or has the spacing around it.`);
  return makeFinding(
    rule,
    m.width,
    "fail",
    `${plural(list.length, "target")} smaller than ${min} by ${min} px without enough space around.`,
    list.slice(0, SHOWN).map((t) => `${clip(t.selector)}${t.label ? ` "${clip(t.label, 24)}"` : ""}: ${t.w} by ${t.h} px`),
  );
}

// AP6: silent without the cutoff or without a large image; a hint only when every large image is decorative.
function decorativeImages(rule, m) {
  if (!m.a11y || !Number.isFinite(rule.threshold?.minSidePx)) return null;
  const list = m.a11y.largeImages ?? [];
  if (list.length === 0) return null;
  // Counts images not marked decorative; whether they have a text alternative is AP1's reading.
  const marked = list.filter((i) => !i.decorative).length;
  if (marked > 0) {
    return makeFinding(rule, m.width, "pass", `Of ${plural(list.length, "large image")}, ${marked} ${marked === 1 ? "is" : "are"} not marked decorative.`);
  }
  return makeFinding(
    rule,
    m.width,
    "hint",
    `${plural(list.length, "large image")}, all marked decorative (alt=""). If one carries content (a product, a person, a proof), give it a text alternative.`,
    list.slice(0, SHOWN).map((i) => clip(i.selector)),
  );
}

// CR14: silent without the filter list or without a large image; a hint naming the large images shown recolored.
function imageTreatment(rule, m) {
  if (!m.a11y || !Array.isArray(rule.threshold?.filters)) return null;
  const list = m.a11y.largeImages ?? [];
  if (list.length === 0) return null;
  const treated = list.filter((i) => i.treatment);
  // The measurer reads at most a fixed number of large images; past it the count says so.
  const read = Number.isFinite(m.a11y.totalLarge) && m.a11y.totalLarge > list.length ? `, of the first ${plural(list.length, "large image")} read` : "";
  if (treated.length === 0) return makeFinding(rule, m.width, "pass", `No large image is shown recolored by a filter or a blend mode${read}.`);
  const lines = treated.map((i) => {
    const file = i.alt ? "" : clip(i.fileName ?? "");
    return `${clip(i.selector)}${i.alt ? ` "${clip(i.alt)}"` : file ? ` ${file}` : ""} (${i.treatment})`;
  });
  const shown = lines.slice(0, SHOWN).join(", ") + (lines.length > SHOWN ? `, and ${lines.length - SHOWN} more` : "");
  return makeFinding(
    rule,
    m.width,
    "hint",
    `${treated.length} large ${treated.length === 1 ? "image is" : "images are"} shown recolored${read}: ${shown}. If one is proof (a customer, a result, the product as received), it may read as staged; keep proof close to the original or declare the treatment.`,
    lines,
  );
}

const who = (e) => `${clip(e.selector)}${e.label ? ` "${clip(e.label, 24)}"` : ""}`;

function focusVisible(rule, m) {
  const f = m.a11y?.focus;
  if (!f) return null;
  if (f.invisible.length === 0) {
    // Nothing compared is not a pass; the measurer notes why nothing was compared.
    const compared = Number.isFinite(f.judged) ? f.judged : f.checked;
    if (compared === 0) return null;
    return makeFinding(
      rule,
      m.width,
      "pass",
      `Every element that could be compared showed a focus indicator (${plural(f.checked, "element")} reached with the Tab key${Number.isFinite(f.judged) ? `, ${f.judged} compared` : ""}).`,
    );
  }
  return makeFinding(
    rule,
    m.width,
    "fail",
    `${plural(f.invisible.length, "element")} showed no focus indicator when focused with the keyboard.`,
    f.invisible.slice(0, SHOWN).map(who),
  );
}

function focusObscured(rule, m) {
  const f = m.a11y?.focus;
  if (!f) return null;
  if (f.obscured.length === 0) {
    return makeFinding(rule, m.width, "pass", f.checked === 0 ? "No element took keyboard focus when Tab was pressed." : `No focused element was entirely covered by other content (${plural(f.checked, "element")} checked).`);
  }
  return makeFinding(
    rule,
    m.width,
    "fail",
    `${plural(f.obscured.length, "element")} entirely covered by other content when focused with the keyboard.`,
    f.obscured.slice(0, SHOWN).map(who),
  );
}

// Reflow is measured once per check, on a page of its own at the rule width; the finding says so.
function reflow(rule, m) {
  const r = m.a11y?.reflow;
  if (!r || !Number.isFinite(rule.threshold?.width)) return null;
  const f = reflowFinding(rule, m, r);
  return { ...f, measuredAt: [r.width] };
}

function reflowFinding(rule, m, r) {
  if (r.scrollWidth > r.width && r.offenders.length > 0) {
    return makeFinding(
      rule,
      m.width,
      "fail",
      `At ${r.width} px the page scrolls sideways (content ${r.scrollWidth} px wide).`,
      r.offenders.slice(0, SHOWN).map((s) => clip(s)),
    );
  }
  if (r.scrollWidth > r.width) {
    return makeFinding(rule, m.width, "pass", `At ${r.width} px the page is ${r.scrollWidth} px wide, but no element outside the two-dimensional exceptions (tables, images, code, canvas, video, frames) or clipping boxes reaches past ${r.width} px.`);
  }
  return makeFinding(rule, m.width, "pass", `At ${r.width} px the page does not scroll sideways.`);
}

function textSpacing(rule, m) {
  const t = m.a11y?.textSpacing;
  const v = rule.threshold;
  if (!t || ![v?.lineHeight, v?.paragraphSpacing, v?.letterSpacing, v?.wordSpacing].every((n) => Number.isFinite(n))) return null;
  if (t.clipped.length === 0 && t.overlapped.length === 0) {
    return makeFinding(rule, m.width, "pass", "No text is cut off or overlapped when the text spacing values are applied.");
  }
  const parts = [];
  if (t.clipped.length > 0) parts.push(`${plural(t.clipped.length, "element")} cut off`);
  if (t.overlapped.length > 0) parts.push(`${plural(t.overlapped.length, "pair")} of text blocks overlapping`);
  return makeFinding(
    rule,
    m.width,
    "fail",
    `With the text spacing values applied: ${parts.join(" and ")}.`,
    [
      ...t.clipped.slice(0, SHOWN).map((c) => `${clip(c.selector)} "${clip(c.text, 24)}" is cut off`),
      ...t.overlapped.slice(0, SHOWN).map((o) => `${clip(o.selector, 60)} overlap`),
    ].slice(0, SHOWN),
  );
}

export const a11yEvaluators = {
  "a11y.focus-visible": focusVisible,
  "a11y.focus-obscured": focusObscured,
  "a11y.reflow": reflow,
  "a11y.text-spacing": textSpacing,
  "a11y.names": names,
  "a11y.alt": alt,
  "a11y.decorative-images": decorativeImages,
  "a11y.image-treatment": imageTreatment,
  "a11y.lang": lang,
  "a11y.title": title,
  "a11y.headings": headings,
  "a11y.generic-links": genericLinks,
  "a11y.target-size": targetSize,
};
