// Recipes: for one kind of site, the sections a page usually needs, in order, and which of them are optional. A
// recipe names sections only. It never fixes a layout or a look; those come from the look and the layout choice.
// components/recipes/<id>.yaml: { id, name, matches: [words read in ## Product], sections: [{ id, optional }] }.
import { existsSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import YAML from "yaml";

export const KIT_RECIPES_DIR = fileURLToPath(new URL("../../components/recipes", import.meta.url));

const isText = (v) => typeof v === "string" && v.trim() !== "";
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const KEYS = ["id", "name", "matches", "sections"];
const SECTION_KEYS = ["id", "optional"];

// The sections a recipe may name: the folders next to the recipes that hold a piece.yaml.
async function knownSections(dir) {
  const parent = join(dir, "..");
  try {
    return (await readdir(parent, { withFileTypes: true })).filter((e) => e.isDirectory() && existsSync(join(parent, e.name, "piece.yaml"))).map((e) => e.name).sort();
  } catch {
    return [];
  }
}

// What a key says when it is not allowed: a layout or a look is never fixed by a recipe.
function foreignKey(where, key) {
  if (key === "layout" || key === "layouts" || key === "look") {
    return `${where}: a recipe never names a ${key === "look" ? "look" : "layout"} (found "${key}"); it lists sections only, and the layout and the look come from the project.`;
  }
  return `${where}: unknown key "${key}"; a recipe holds ${KEYS.join(", ")}.`;
}

function check(id, m, sections) {
  const errs = [];
  if (!isObject(m)) return [`${id}: the recipe must be a mapping`];
  for (const key of Object.keys(m)) if (!KEYS.includes(key)) errs.push(foreignKey(id, key));
  if (m.id !== id) errs.push(`${id}: id must equal the file name ${id}`);
  if (!isText(m.name)) errs.push(`${id}: name must be a non-empty string`);
  if (!Array.isArray(m.matches) || m.matches.length === 0 || !m.matches.every(isText)) errs.push(`${id}: matches must list at least one word read in ## Product`);
  if (!Array.isArray(m.sections) || m.sections.length === 0) {
    errs.push(`${id}: sections must list at least one section`);
    return errs;
  }
  const seen = new Set();
  for (const s of m.sections) {
    if (!isObject(s) || !isText(s.id)) {
      errs.push(`${id}: each section needs an id`);
      continue;
    }
    for (const key of Object.keys(s)) if (!SECTION_KEYS.includes(key)) errs.push(foreignKey(`${id}: section ${s.id}`, key));
    if (typeof s.optional !== "boolean") errs.push(`${id}: section ${s.id} needs optional: true or optional: false`);
    if (!sections.includes(s.id)) errs.push(`${id}: section ${s.id} does not exist; the sections are ${sections.join(", ")}.`);
    else if (seen.has(s.id)) errs.push(`${id}: the recipe names ${s.id} twice`);
    seen.add(s.id);
  }
  return errs;
}

// Reads every <id>.yaml of dir (components/recipes). A recipe with a problem is left out and its problems are
// listed. sections says which section ids exist; by default, the sections next to dir. A missing folder holds
// no recipe.
export async function loadRecipes({ dir = KIT_RECIPES_DIR, sections } = {}) {
  const recipes = [];
  const problems = [];
  let files;
  try {
    files = (await readdir(dir)).filter((f) => f.endsWith(".yaml")).sort();
  } catch (err) {
    if (err?.code === "ENOENT") return { recipes, problems };
    throw err;
  }
  const known = sections ?? (await knownSections(dir));
  for (const file of files) {
    const id = file.replace(/\.yaml$/, "");
    let m;
    try {
      m = YAML.parse(await readFile(join(dir, file), "utf8"));
    } catch (err) {
      problems.push(`${id}: the recipe is not valid YAML (${err.message})`);
      continue;
    }
    const errs = check(id, m, known);
    if (errs.length > 0) {
      problems.push(...errs);
      continue;
    }
    recipes.push({ id: m.id, name: m.name, matches: [...m.matches], sections: m.sections.map((s) => ({ id: s.id, optional: s.optional })) });
  }
  return { recipes, problems };
}

// Lowercase words with no accents: letters and digits only, the rest read as a space.
const words = (text) =>
  String(text ?? "")
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

// Words that fit many kinds of site: they count a quarter of a specific word, so a specific recipe wins over
// the software one, while two specific recipes named equally still tie.
export const GENERIC = ["app", "aplicativo", "sistema", "platform", "plataforma", "software", "site", "online"];
const GENERIC_WEIGHT = 0.25;

// The recipe whose matches are named most in the text of ## Product (a generic word counts less), or null when
// none is named or when two recipes are named equally (a tie is not guessed). A match is a word or a short phrase;
// it counts once when the text holds it as whole words, a plural (-s or -es) included. Case and accents do not
// matter.
export function matchRecipe(product, recipes) {
  const text = words(product);
  if (text.length === 0) return null;
  const holds = (match) => {
    const w = words(match);
    if (w.length === 0) return false;
    for (let i = 0; i + w.length <= text.length; i++) {
      if (w.every((x, j) => (j < w.length - 1 ? text[i + j] === x : [x, `${x}s`, `${x}es`].includes(text[i + j])))) return true;
    }
    return false;
  };
  let best = null;
  let top = 0;
  let tied = false;
  for (const r of recipes ?? []) {
    const score = [...new Set(r.matches.map((m) => words(m).join(" ")).filter((m) => holds(m)))].reduce((sum, m) => sum + (GENERIC.includes(m) ? GENERIC_WEIGHT : 1), 0);
    if (score > top) {
      best = r;
      top = score;
      tied = false;
    } else if (score === top && score > 0) {
      tied = true;
    }
  }
  return top === 0 || tied ? null : best;
}
