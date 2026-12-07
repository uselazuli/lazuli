import path from "node:path";
import { makeFinding } from "../finding.mjs";
import { listed } from "../evidence.mjs";

const plural = (n, one, many) => (n === 1 ? one : many);
const capitalize = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);
// "a", "a and b", "a, b and c".
export const joined = (items) => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

// A signature in words, never the raw signature: button:get started -> the "Get started" button.
// label is the name in the page's own capitalization (the reader's label); without one, the name is taken
// from the signature (lowercased for buttons and links) with its first letter capitalized.
export function describeSignature(signature, label) {
  const at = signature.indexOf(":");
  const kind = at === -1 ? signature : signature.slice(0, at);
  const rest = at === -1 ? "" : signature.slice(at + 1);
  if (kind === "button" || kind === "link") return `the "${label || capitalize(rest)}" ${kind}`;
  if (kind === "field") {
    const name = rest.slice(rest.indexOf(":") + 1);
    return `the ${label || name} field`;
  }
  // The data-component name, never the label (a control's label is its text).
  if (kind === "component") return `the ${rest} component (data-component)`;
  return `${signature} headings`;
}

// Screens named for a reader: a URL by its path (with its query and fragment), a file by its name; the full
// target when two collide.
export function screenNames(screens) {
  const short = screens.map((t) => {
    if (/^https?:\/\//i.test(t)) {
      try {
        const u = new URL(t);
        return `${u.pathname}${u.search}${u.hash}`;
      } catch {
        return t;
      }
    }
    return path.basename(t);
  });
  return short.map((s, i) => (short.some((x, j) => x === s && screens[j] !== screens[i]) ? screens[i] : s));
}
export const onScreens = (names, list) => joined(list.map((i) => names[i] ?? String(i)));

function sameComponent(rule, m) {
  const r = m.coherence;
  if (!r || !Array.isArray(r.shared) || r.shared.length === 0) return null;
  const names = screenNames(r.screens ?? []);
  const labels = new Map(r.shared.map((s) => [s.signature, s.label]));
  const describe = (sig) => describeSignature(sig, labels.get(sig));
  const n = r.divergent.length;
  if (n > 0) {
    const evidence = r.divergent.flatMap((d) =>
      d.diffs.map((x) => `${describe(d.signature)}: ${x.property} ${x.values.map((v) => `${v.value} on ${onScreens(names, v.screens)}`).join("; ")}`),
    );
    return makeFinding(
      rule,
      m.width,
      "hint",
      `${n} ${plural(n, "component looks", "components look")} different from one screen to another: ${joined(r.divergent.map((d) => describe(d.signature)))}.`,
      listed(evidence),
    );
  }
  const s = r.shared.length;
  return makeFinding(rule, m.width, "pass", `${s} ${plural(s, "component that appears on several screens looks", "components that appear on several screens look")} the same on each.`);
}

const KIND_WORDS = { button: { one: "Buttons", lower: "buttons" }, field: { one: "Fields", lower: "fields" } };

function variants(rule, m) {
  const r = m.coherence;
  const kinds = (r?.variants ?? []).filter((v) => v.looks.length > 0);
  if (kinds.length === 0) return null;
  const max = rule.threshold?.maxLooks;
  if (!Number.isFinite(max)) return null;
  const names = screenNames(r.screens ?? []);
  const over = kinds.filter((v) => v.looks.length > max);
  if (over.length === 0) {
    const found = kinds.map((v) => KIND_WORDS[v.kind]);
    const message = found.length === 1 ? `${found[0].one} stay within ${max} looks.` : `${found[0].one} and ${found.slice(1).map((w) => w.lower).join(" and ")} stay within ${max} looks each.`;
    return makeFinding(rule, m.width, "pass", message);
  }
  const sentences = [];
  const evidence = [];
  for (const v of over) {
    const across = new Set(v.looks.flatMap((l) => l.screens)).size;
    sentences.push(`${KIND_WORDS[v.kind].one} take ${v.looks.length} looks across ${across} ${plural(across, "screen", "screens")}; the cutoff is ${max}.`);
    // Only the properties that differ among this kind's looks.
    const keys = Object.keys(v.looks[0].look ?? {}).filter((k) => new Set(v.looks.map((l) => l.look?.[k])).size > 1);
    v.looks.forEach((l, i) => {
      const props = keys.map((k) => `${k.replace(/^self /, "")} ${l.look?.[k]}`).join(", ");
      // Named by the text of its first named element, never by a CSS selector.
      const name = l.label ? `"${l.label}"` : "no text or label";
      evidence.push(`${KIND_WORDS[v.kind].one}, look ${i + 1} (${name}, ${l.count} ${plural(l.count, "element", "elements")}): ${props} on ${onScreens(names, l.screens)}`);
    });
  }
  return makeFinding(rule, m.width, "hint", sentences.join(" "), listed(evidence));
}

export const coherenceEvaluators = {
  "coherence.same-component": sameComponent,
  "coherence.variants": variants,
};
