// The looks Lazuli proposes for a project with no ## Look: three looks, each at distance at least D
// from each of the person's N most recent other projects (UV1's numbers, rules/ui/variety.yaml). Presets come
// first, in an order set by the seed; when fewer than three presets are far enough, seeded axis changes fill the
// rest. Classic is never proposed: it is the look of the 1.1 pieces. suggest-look prints the three, add writes
// the first (delegate mode) or prints the three (director mode), and show-catalog shows the first.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import YAML from "yaml";
import { AXES, kitLook } from "./load.mjs";
import { carriesType } from "./resolve.mjs";
import { brandFont } from "../project/lazuli-md.mjs";
import { WEIGHTS, distance } from "../variety/distance.mjs";
import { brandHue } from "../variety/fingerprint.mjs";
import { canonicalFolder, lazuliHome, projectHashes, readHistory, readSalt } from "../variety/history.mjs";

// A seed read from the project folder: the same folder gives the same proposals however it is spelled, as the
// history reads it (on macOS a folder under /var is also /private/var, the path a command started there sees).
export function seedOf(dir) {
  return parseInt(createHash("sha256").update(canonicalFolder(dir)).digest("hex").slice(0, 8), 16);
}

const VARIETY = new URL("../../rules/ui/variety.yaml", import.meta.url);
const readYaml = (url, what) => {
  try {
    return YAML.parse(readFileSync(url, "utf8"));
  } catch (err) {
    throw new Error(`${what} could not be read (${err.message}).`);
  }
};

let far;
// UV1's numbers: { recent: N, minDistance: D }, read on first use.
export function farRule() {
  if (far) return far;
  const rules = readYaml(VARIETY, "rules/ui/variety.yaml");
  const t = (Array.isArray(rules) ? rules : []).find((r) => r?.id === "UV1")?.threshold;
  if (!Number.isInteger(t?.recentProjects) || !Number.isFinite(t?.minDistance)) {
    throw new Error("Looks are proposed with UV1's numbers, but rules/ui/variety.yaml has no UV1 with threshold recentProjects and minDistance.");
  }
  far = { recent: t.recentProjects, minDistance: t.minDistance };
  return far;
}

// The 8.4 marker a look maps to by itself, or null. A look paints no page, so only what its axes draw is read:
//   1 (violet-glow): texture mesh paints radial glows of the action color behind the content; on a dark ground
//     that is the glow behind the first heading on a dark ground (glass on dark over mesh included).
//   2 (masked-dots): a masked dot or grid behind the first view. Texture tokens are never masked, so
//     no look maps to it and Circuit stays proposable.
//   8 (shimmer-heading): no axis value paints text, so no look maps to it.
export function clicheOf(axes) {
  return axes.ground === "dark" && axes.texture === "mesh" ? "violet-glow" : null;
}

// The type values the Brand fonts carry; every value when no Brand is given. When they carry none, the sans values,
// with a note.
const FALLBACK_TYPES = ["grotesk", "humanist"];
export function carriedTypes(brand, data = kitLook()) {
  const all = Object.keys(data.axes.type);
  if (brand === undefined) return { types: all, note: null };
  const carried = all.filter((t) => carriesType(brand, t));
  if (carried.length > 0) return { types: carried, note: null };
  const names = [...new Set((brand?.fonts ?? []).filter((f) => f.role !== "code").map((f) => f.name))];
  const shown = names.length > 0 ? names.join(", ") : "none named";
  const example = names[0] ?? "Inter";
  return {
    types: FALLBACK_TYPES.filter((t) => all.includes(t)),
    note: `The Brand fonts (${shown}) are not read as any type value, so the looks keep to ${FALLBACK_TYPES.join(" and ")}, the closest to a face of unknown kind; a generic family on the Font line, such as "- Font: ${example}, sans-serif", says what the face is.`,
  };
}

// Distances are kept to 4 decimals, as the history compares them: a measuring resolution, not a cutoff.
const round = (d) => Math.round(d * 1e4) / 1e4;

// A look has no page yet, so it is compared with a fingerprint on the fields it has: the seven axes, and the
// Brand display and text fonts and hue band of its project (when given). The fields a page would add (layout
// sequence, elements, hero) count as equal, and the sum is divided by the weight of the fields compared, so
// the result reads on the same 0 to 1 scale as UV1.
const COMPARED = WEIGHTS.axes + WEIGHTS.display + WEIGHTS.text + WEIGHTS.hue;
export function lookDistance({ axes, fonts, hue }, fingerprint) {
  const probe = { ...fingerprint, axes, ...(fonts ? { fonts } : {}), ...(hue !== undefined ? { hue } : {}) };
  return round(distance(probe, fingerprint) / COMPARED);
}

// A small seeded generator (mulberry32): the same seed gives the same axis changes.
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ATTEMPTS = 2000;
const only = (axes) => Object.fromEntries(AXES.map((a) => [a, axes[a]]));
const keyOf = (axes) => AXES.map((a) => axes[a]).join(" ");

// { proposals: { preset, axes, distance }[] (three), notes }. history holds the fingerprints to keep away from;
// distance is the smallest distance to them, null when there is none. A look whose ground is dark needs dark Brand
// lines (hasDark); its type is one the Brand fonts carry; depth glass needs a texture behind it; it maps to no
// cliché marker. The three also keep minDistance from each other where they can, so they are three choices
// rather than one look three times (our choice, with UV1's number); looks far from the history but close to an
// earlier proposal come next. When fewer than three looks reach minDistance from the history, the farthest
// found fill the rest, with a note.
export function farLooks({ seed = 0, brand, hasDark = true, history = [], fonts, hue, data = kitLook(), minDistance = farRule().minDistance } = {}) {
  const notes = [];
  seed = Math.abs(Math.trunc(seed)) >>> 0; // 32 bits once, so the preset shuffle and the axis changes share one value
  const { types, note } = carriedTypes(brand, data);
  if (note) notes.push(note);
  const fits = (axes) => types.includes(axes.type) && (hasDark || axes.ground !== "dark") && !(axes.depth === "glass" && axes.texture === "plain") && clicheOf(axes) === null;
  const nearest = (axes) => (history.length === 0 ? null : Math.min(...history.map((f) => lookDistance({ axes, fonts, hue }, f))));

  // The presets in an order the seed shuffles (Fisher-Yates on the seeded generator), so every seed reads its own
  // order rather than a rotation that many seeds share.
  const rand = seeded(seed);
  const presets = Object.entries(data.presets).filter(([name]) => name !== "Classic");
  const order = [...presets];
  for (let i = order.length - 1; i > 0; i--) {
    const k = Math.floor(rand() * (i + 1));
    [order[i], order[k]] = [order[k], order[i]];
  }
  const named = new Map(presets.map(([name, axes]) => [keyOf(axes), name]));

  const chosen = [];
  const spare = [];
  const near = [];
  const apart = (axes) => chosen.every((c) => lookDistance({ axes, fonts, hue }, { axes: c.axes, fonts, hue }) >= minDistance);
  const seen = new Set();
  const consider = (axes) => {
    const key = keyOf(axes);
    if (seen.has(key) || !fits(axes)) return;
    seen.add(key);
    const look = { preset: named.get(key) ?? null, axes, distance: nearest(axes) };
    (look.distance !== null && look.distance < minDistance ? near : apart(axes) ? chosen : spare).push(look);
  };

  for (const [, axes] of order) {
    if (chosen.length === 3) break;
    consider(only(axes));
  }

  // Axis changes on the presets in the same order: a seeded number of axes, each to another allowed value.
  const allowed = (axis) => Object.keys(data.axes[axis]).filter((v) => (axis === "type" ? types.includes(v) : axis === "ground" ? hasDark || v !== "dark" : true));
  const pickFrom = (list) => list[Math.floor(rand() * list.length)];
  for (let i = 0; chosen.length < 3 && i < ATTEMPTS; i++) {
    const axes = only(order[i % order.length][1]);
    const turns = 1 + Math.floor(rand() * AXES.length);
    const shuffled = [...AXES];
    for (let j = shuffled.length - 1; j > 0; j--) {
      const k = Math.floor(rand() * (j + 1));
      [shuffled[j], shuffled[k]] = [shuffled[k], shuffled[j]];
    }
    for (const axis of shuffled.slice(0, turns)) {
      const others = allowed(axis).filter((v) => v !== axes[axis]);
      if (others.length > 0) axes[axis] = pickFrom(others);
    }
    if (!types.includes(axes.type)) axes.type = pickFrom(types);
    if (!hasDark && axes.ground === "dark") axes.ground = pickFrom(allowed("ground"));
    consider(axes);
  }

  chosen.push(...spare.slice(0, 3 - chosen.length));
  if (chosen.length < 3) {
    notes.push(`No look reaches distance ${minDistance} from each of the projects compared, so these are the farthest found.`);
    const farthest = near.map((look, i) => ({ look, i })).sort((a, b) => b.look.distance - a.look.distance || a.i - b.i);
    chosen.push(...farthest.slice(0, 3 - chosen.length).map((x) => x.look));
  }
  return { proposals: chosen.slice(0, 3), notes };
}

// The fingerprints of the person's N most recent other projects, newest first, with the history's notes. The
// project's own entries are left out, salted or from before the salt.
export async function recentFingerprints({ cwd, home = lazuliHome(), count = farRule().recent }) {
  const { entries, notes } = await readHistory(home);
  const own = projectHashes(cwd, await readSalt(home));
  const fingerprints = entries
    .filter((e) => !own.includes(e.project))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, count)
    .map((e) => e.fingerprint);
  return { fingerprints, notes };
}

// The three looks of a project, read from its Brand (fonts, hue, dark lines; theme from resolveTheme in
// src/commands/add.mjs) and the history: { seed, proposals, compared, minDistance, notes }. suggest-look prints
// them; add and show-catalog take the first.
export async function projectLooks({ cwd, home = lazuliHome(), brand, theme, seed = seedOf(path.resolve(cwd)), data = kitLook() }) {
  const { fingerprints, notes: read } = await recentFingerprints({ cwd, home });
  const { minDistance } = farRule();
  const { proposals, notes } = farLooks({
    seed,
    brand,
    hasDark: Boolean(theme.dark),
    history: fingerprints,
    fonts: { display: brandFont(brand, "display"), text: brandFont(brand, "text") },
    hue: brandHue(brand, theme),
    data,
    minDistance,
  });
  return { seed, proposals, compared: fingerprints.length, minDistance, notes: [...read, ...notes] };
}

// The three looks alone, for callers that need no notes.
export function proposeLooks(options = {}) {
  return farLooks(options).proposals;
}

// The first proposal.
export function chooseLook(options = {}) {
  return proposeLooks(options)[0];
}

// "shape pill, depth layered, ..." in axis order.
export const axisValues = (axes) => AXES.map((a) => `${a} ${axes[a]}`).join(", ");

// What --look takes for a proposal: the preset name, else every axis as axis=value.
export const lookArg = (look) => look.preset ?? AXES.map((a) => `${a}=${look.axes[a]}`).join(",");

// "the look Swiss", or "a look of its own" for one made by axis changes.
export const lookName = (look) => (look.preset ? `the look ${look.preset}` : "a look of its own");
