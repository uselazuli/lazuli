import fs from "node:fs/promises";
import { restOn, restOff } from "./at-rest.mjs";

// A definition, not a cutoff: the computed properties a component's look is compared on across screens.
export const COHERENCE_PROPS = [
  "color", "background-color", "border-color", "border-width", "border-radius",
  "font-family", "font-size", "font-weight", "text-transform", "padding", "box-shadow",
];
// The kinds whose distinct looks are counted as variants.
const VARIANT_KINDS = ["button", "field"];

let composition;
let look;

const plural = (n, one, many) => (n === 1 ? one : many);
// Looks are read in COHERENCE_PROPS order, so the JSON text is a stable key.
const keyOf = (l) => JSON.stringify(l);

// The most common look among a screen's elements of one signature; ties go to the first in document order.
function commonLook(items) {
  const counts = new Map();
  for (const c of items) {
    const k = keyOf(c.look);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  let best = null;
  for (const c of items) {
    const k = keyOf(c.look);
    if (best === null || counts.get(k) > counts.get(keyOf(best.look))) best = c;
  }
  return best.look;
}

// Reads the components of every screen (fixed and sticky content kept, hidden and clipped content left
// out) and compares them: the same signature on two or more screens (shared), shared signatures whose look
// differs (divergent), and the distinct looks of buttons and fields across all screens (variants).
// Disabled, invalid and current components are states, not variants: they are left out. Looks are read
// at rest (transitions off, animations finished or stopped, see at-rest.mjs); nothing else is changed.
// pages: { target, page }[] in screen order; ctx.screens lists every screen asked for (a screen that could
// not be opened is absent from pages but keeps its index).
export async function measureCoherence(pages, ctx = {}) {
  composition ??= await fs.readFile(new URL("./in-page/composition.js", import.meta.url), "utf8");
  look ??= await fs.readFile(new URL("./in-page/look.js", import.meta.url), "utf8");
  const screens = Array.isArray(ctx.screens) && ctx.screens.length ? [...ctx.screens] : pages.map((p) => p.target);
  const notes = [];
  const opts = { read: "components", props: COHERENCE_PROPS, keepPinned: true };

  // Per screen, in screen order, the compared components in document order.
  const read = [];
  const used = new Set();
  for (const { target, page } of pages) {
    let screen = screens.findIndex((s, i) => s === target && !used.has(i));
    if (screen !== -1) used.add(screen);
    else {
      screens.push(target);
      screen = screens.length - 1;
    }
    let out;
    try {
      // Read at rest: transitions off and animations finished or stopped while the looks are read, undone after.
      await page.evaluate(restOn());
      try {
        out = await page.evaluate(`(${composition})(${JSON.stringify(opts)}, ${look})`);
      } finally {
        await page.evaluate(restOff()).catch(() => {});
      }
    } catch (err) {
      notes.push(`Screen ${target} could not be read: ${err?.message ?? err}`);
      continue;
    }
    // The reader's descendant note concerns looks read with parts; coherence reads self looks only.
    for (const n of out.notes) if (!n.includes("descendant elements")) notes.push(`${target}: ${n}`);
    const kept = out.components.filter((c) => !c.disabled && !c.invalid && !c.current);
    read.push({ screen, components: kept });
  }
  read.sort((a, b) => a.screen - b.screen);

  // Shared: named components grouped by signature, in order of first appearance.
  let unnamed = 0;
  const bySig = new Map();
  for (const { screen, components } of read) {
    for (const c of components) {
      if ((c.kind === "button" || c.kind === "link") && !c.named) {
        unnamed += 1;
        continue;
      }
      if (!bySig.has(c.signature)) bySig.set(c.signature, { signature: c.signature, kind: c.kind, label: c.label, perScreen: new Map() });
      const entry = bySig.get(c.signature);
      if (!entry.perScreen.has(screen)) entry.perScreen.set(screen, []);
      entry.perScreen.get(screen).push(c);
    }
  }
  if (unnamed) {
    notes.push(`${unnamed} ${plural(unnamed, "button or link has no text or label and was not matched across screens.", "buttons or links have no text or label and were not matched across screens.")}`);
  }
  const shared = [];
  for (const e of bySig.values()) {
    if (e.perScreen.size < 2) continue;
    shared.push({
      signature: e.signature,
      kind: e.kind,
      label: e.label,
      screens: [...e.perScreen].map(([screen, items]) => ({ screen, count: items.length, look: commonLook(items) })),
    });
  }
  if (shared.length === 0) notes.push("No component appears on two or more screens.");

  // Divergent: one diffs entry per property whose value differs between screens.
  const divergent = [];
  for (const s of shared) {
    const diffs = [];
    for (const key of Object.keys(s.screens[0].look ?? {})) {
      const values = [];
      for (const { screen, look: l } of s.screens) {
        const value = l?.[key] ?? "";
        const found = values.find((v) => v.value === value);
        if (found) found.screens.push(screen);
        else values.push({ value, screens: [screen] });
      }
      if (values.length > 1) diffs.push({ property: key.replace(/^self /, ""), values });
    }
    if (diffs.length) divergent.push({ signature: s.signature, kind: s.kind, diffs });
  }

  // Variants: every visible, enabled, non-current button and field, named or not (E9).
  const variants = [];
  for (const kind of VARIANT_KINDS) {
    const looks = new Map();
    for (const { screen, components } of read) {
      for (const c of components) {
        if (c.kind !== kind) continue;
        const k = keyOf(c.look);
        if (!looks.has(k)) looks.set(k, { look: c.look, screens: [], count: 0, example: c.selector, label: "" });
        const v = looks.get(k);
        // The report names a look by the text of its first named element ("" when none has a name).
        if (!v.label && c.named) v.label = c.label;
        v.count += 1;
        if (!v.screens.includes(screen)) v.screens.push(screen);
      }
    }
    if (looks.size) variants.push({ kind, looks: [...looks.values()] });
  }

  return { screens, shared, divergent, variants, notes };
}
