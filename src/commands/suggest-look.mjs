// lazuli suggest-look: three looks for the project, each far from the person's most recent other projects.
// The seed is printed, so the same seed gives the same three. With --recipe it also gives one layout
// for each section of the recipe, far from the project's earlier pages.
import path from "node:path";
import { AddInputError, readKit, resolveTheme } from "./add.mjs";
import { KIT_COMPONENTS_DIR } from "../components/load.mjs";
import { axisValues, lookArg, projectLooks, seedOf, seeded } from "../look/choose.mjs";
import { loadRecipes } from "../components/recipes.mjs";
import { readLazuliMd } from "../project/lazuli-md.mjs";
import { levenshtein } from "../variety/distance.mjs";
import { lazuliHome, readProjectFingerprints } from "../variety/history.mjs";

// Layout sets tried for a recipe: a measuring effort, not a rule cutoff.
const CANDIDATES = 400;
const round = (d) => Math.round(d * 1e4) / 1e4;
const gap = (a, b) => levenshtein(a, b) / Math.max(a.length, b.length, 1);

// One layout for each section of the recipe: { id, name, sections: { id, optional, layout }[], compared, distance }.
// The layout sets are drawn from the seed; the set kept is the one whose piece:layout sequence is farthest, by
// sequence distance (the one the fingerprint distance uses), from the nearest of the project's earlier pages.
// compared is the number of earlier pages and distance the one of the set kept (null with no earlier page).
async function recipeLayouts({ cwd, recipe, seed, componentsDir }) {
  const { pieces } = await readKit(componentsDir);
  const layouts = new Map(pieces.map((p) => [p.id, p.layouts.map((l) => l.id)]));
  const missing = recipe.sections.filter((s) => !layouts.has(s.id)).map((s) => s.id);
  if (missing.length > 0) throw new AddInputError([`Recipe ${recipe.id} names ${missing.join(", ")}, which is no section of this kit.`]);
  const earlier = (await readProjectFingerprints(cwd)).entries.map((e) => (Array.isArray(e.fingerprint.sequence) ? e.fingerprint.sequence : []));
  const rand = seeded((seed ^ 0x5bd1e995) >>> 0);
  let best = null;
  for (let i = 0; i < CANDIDATES && (i === 0 || earlier.length > 0); i++) {
    const picked = recipe.sections.map((s) => layouts.get(s.id)[Math.floor(rand() * layouts.get(s.id).length)]);
    const tokens = recipe.sections.map((s, j) => `${s.id}:${picked[j]}`);
    const far = earlier.length === 0 ? 1 : Math.min(...earlier.map((e) => gap(tokens, e)));
    if (!best || far > best.far) best = { picked, far };
  }
  return {
    id: recipe.id,
    name: recipe.name,
    sections: recipe.sections.map((s, j) => ({ id: s.id, optional: s.optional, layout: best.picked[j] })),
    compared: earlier.length,
    distance: earlier.length === 0 ? null : round(best.far),
  };
}

// { seed, proposals: { preset, axes, distance }[], compared, minDistance, notes } and, with a recipe, recipe.
export async function suggestLook({ cwd = process.cwd(), home = lazuliHome(), seed, recipe, componentsDir } = {}) {
  let chosen;
  let recipeNotes = [];
  if (recipe !== undefined) {
    const { recipes, problems } = await loadRecipes({ dir: path.join(componentsDir ?? process.env.LAZULI_COMPONENTS_DIR ?? KIT_COMPONENTS_DIR, "recipes") });
    recipeNotes = problems.map((p) => `Recipe problem: ${p}`);
    chosen = recipes.find((r) => r.id === recipe);
    if (!chosen) throw new AddInputError([`Unknown recipe ${recipe}; lazuli add --list shows the recipes.`]);
  }
  const md = await readLazuliMd(cwd);
  if (!md) throw new AddInputError(["No LAZULI.md here. Run lazuli start-project first, then write the Brand colors and fonts in it."]);
  const problems = [];
  const theme = resolveTheme(md.brand, undefined, problems);
  if (!theme) throw new AddInputError(problems);
  const used = seed ?? seedOf(path.resolve(cwd));
  const looks = await projectLooks({ cwd, home, brand: md.brand, theme, seed: used });
  return chosen ? { ...looks, notes: [...recipeNotes, ...looks.notes], recipe: await recipeLayouts({ cwd, recipe: chosen, seed: used, componentsDir }) } : looks;
}

// The text suggest-look prints: the seed, what was compared, and each look as the --look it takes.
export function formatSuggestion(r) {
  const head =
    r.compared === 0
      ? "Three looks for this project. The Lazuli history holds no other project yet, so none was compared."
      : `Three looks for this project, compared with ${r.compared === 1 ? "your one other project" : `your ${r.compared} most recent other projects`} in the Lazuli history (UV1 asks for a distance of at least ${r.minDistance} from each):`;
  return [
    `Seed: ${r.seed}`,
    head,
    ...r.proposals.map((p, i) => `${i + 1}. --look ${lookArg(p)}: ${axisValues(p.axes)}${r.compared > 0 ? ` (distance ${p.distance})` : ""}`),
    ...r.notes.filter((n) => n.startsWith("No look reaches distance")),
    ...(r.recipe ? recipeLines(r.recipe) : []),
    "Run lazuli add with the --look of the look chosen.",
  ].join("\n");
}

// The layouts of a recipe, one line a section, each as the --layout add takes.
function recipeLines(recipe) {
  const near =
    recipe.compared === 0
      ? "The project holds no earlier page, so none was compared."
      : `The nearest of the ${recipe.compared === 1 ? "project's one earlier page" : `project's ${recipe.compared} earlier pages`} is at sequence distance ${recipe.distance}.`;
  return [
    `Recipe ${recipe.id} (${recipe.name}): one layout for each section, in the order of the page. ${near}`,
    ...recipe.sections.map((s) => `- ${s.id}: ${s.layout}${s.optional ? " (optional)" : ""}`),
    "Place each section with lazuli add <section> --layout <layout>; leave out an optional section the page has no use for.",
  ];
}
