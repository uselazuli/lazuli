import "./helpers/home.mjs";
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import YAML from "yaml";
import { KIT_COMPONENTS_DIR, loadPieces } from "../src/components/load.mjs";
import { loadRecipes, matchRecipe } from "../src/components/recipes.mjs";
import { listPieces } from "../src/commands/add.mjs";

const bin = fileURLToPath(new URL("../bin/lazuli.mjs", import.meta.url));
const root = fileURLToPath(new URL("..", import.meta.url));
const recipesDir = path.join(KIT_COMPONENTS_DIR, "recipes");
// Built here, so this file holds neither the dash nor the words it looks for.
const DASH = String.fromCharCode(0x2014);
const PROCESS = new RegExp(String.raw`\b(${["task", "round", "bat" + "ch", "led" + "ger", "pl" + "an"].join("|")})\b`, "i");
const IDS = ["saas", "dev-tool", "studio", "portfolio", "restaurant", "clinic", "local-service", "single-product", "editorial", "event", "nonprofit", "course"];

const made = [];
const tmp = async (prefix) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  made.push(dir);
  return dir;
};
after(() => Promise.all(made.map((dir) => fs.rm(dir, { recursive: true, force: true }))));

const kit = await loadRecipes();
const byId = new Map(kit.recipes.map((r) => [r.id, r]));
const order = (id) => byId.get(id).sections.map((s) => s.id);
const sectionIds = (await loadPieces()).pieces.map((p) => p.id);

// A folder holding one recipe file, next to the sections of the kit it may name.
async function oneRecipe(text) {
  const dir = await tmp("lazuli recipes ");
  await fs.writeFile(path.join(dir, "saas.yaml"), text);
  return loadRecipes({ dir, sections: sectionIds });
}
const GOOD = "id: saas\nname: SaaS\nmatches: [software]\nsections:\n  - { id: hero, optional: false }\n  - { id: cta, optional: true }\n";

test("the kit holds the twelve recipes and every one loads with no problem", () => {
  assert.deepEqual(kit.problems, []);
  assert.deepEqual([...byId.keys()].sort(), [...IDS].sort());
  for (const r of kit.recipes) {
    assert.ok(r.name.trim() !== "", r.id);
    assert.ok(r.matches.length >= 6, `${r.id} has few matches`);
    assert.ok(r.sections.length >= 6, `${r.id} has few sections`);
    assert.ok(r.sections.some((s) => s.optional) && r.sections.some((s) => !s.optional), `${r.id} marks no optional section, or only optional ones`);
  }
});

test("every recipe names only sections that exist, once each, and never an element", () => {
  for (const r of kit.recipes) {
    const ids = r.sections.map((s) => s.id);
    assert.equal(new Set(ids).size, ids.length, `${r.id} names a section twice`);
    for (const id of ids) assert.ok(sectionIds.includes(id), `${r.id} names ${id}, which is no section`);
  }
});

test("a recipe file holds no layout and no look, at any depth, and says nothing of aurora or beam lines", async () => {
  const files = (await fs.readdir(recipesDir)).filter((f) => f.endsWith(".yaml")).sort();
  assert.equal(files.length, 12);
  const keys = (v) => (Array.isArray(v) ? v.flatMap(keys) : v && typeof v === "object" ? Object.entries(v).flatMap(([k, x]) => [k, ...keys(x)]) : []);
  for (const f of files) {
    const text = await fs.readFile(path.join(recipesDir, f), "utf8");
    const found = keys(YAML.parse(text));
    assert.ok(!found.includes("layout") && !found.includes("layouts") && !found.includes("look"), `${f} names a layout or a look`);
    assert.ok(!/aurora|beam[- ]?lines/i.test(text), `${f} names an element the recipes leave out`);
    assert.ok(!text.includes(DASH), `${f} has an em dash`);
    assert.ok(!PROCESS.test(text), `${f} has a process word`);
  }
});

test("loadRecipes refuses an unknown section, a layout key and a look key, each with a plain message", async () => {
  const unknown = await oneRecipe(GOOD.replace("id: cta", "id: aurora"));
  assert.deepEqual(unknown.recipes, []);
  assert.equal(unknown.problems.length, 1);
  assert.ok(unknown.problems[0].startsWith("saas: section aurora does not exist"), unknown.problems[0]);

  const layoutKey = await oneRecipe(GOOD.replace("{ id: hero, optional: false }", "{ id: hero, optional: false, layout: split-media }"));
  assert.deepEqual(layoutKey.recipes, []);
  assert.ok(layoutKey.problems[0].includes("layout") && layoutKey.problems[0].includes("never"), layoutKey.problems[0]);

  const lookKey = await oneRecipe(`${GOOD}look: Swiss\n`);
  assert.deepEqual(lookKey.recipes, []);
  assert.ok(lookKey.problems[0].includes("look") && lookKey.problems[0].includes("never"), lookKey.problems[0]);

  const fine = await oneRecipe(GOOD);
  assert.deepEqual(fine.problems, []);
  assert.deepEqual(fine.recipes[0].sections, [{ id: "hero", optional: false }, { id: "cta", optional: true }]);
});

test("loadRecipes also refuses a wrong id, a missing list, a repeated section and a non-boolean optional", async () => {
  const cases = [
    [GOOD.replace("id: saas", "id: other"), "id must equal the file name saas"],
    [GOOD.replace("matches: [software]", "matches: []"), "matches"],
    [GOOD.replace(/sections:[\s\S]*/, "sections: []\n"), "sections"],
    [GOOD.replace("id: cta", "id: hero"), "names hero twice"],
    [GOOD.replace("optional: true", "optional: yes please"), "optional"],
  ];
  for (const [text, needle] of cases) {
    const r = await oneRecipe(text);
    assert.deepEqual(r.recipes, [], needle);
    assert.ok(r.problems.some((p) => p.includes(needle)), `${needle}: ${r.problems.join(" | ")}`);
  }
});

test("the order makes sense for a visitor: header first, footer last, and the lead of each kind", () => {
  for (const id of IDS) {
    const ids = order(id);
    assert.equal(ids[0], "header", id);
    assert.equal(ids.at(-1), "footer", id);
    assert.ok(ids.indexOf("hero") >= 1 && ids.indexOf("hero") <= 2, `${id} does not open with its hero`);
  }
  const restaurant = order("restaurant");
  assert.ok(restaurant.indexOf("catalog") < restaurant.indexOf("booking"), "the menu comes before booking");
  assert.ok(restaurant.indexOf("locations") < restaurant.indexOf("catalog"), "a restaurant says where before the menu");
  for (const id of ["contact", "locations"]) {
    const s = byId.get("clinic").sections.find((x) => x.id === id);
    assert.ok(s && !s.optional, `a clinic needs ${id}`);
  }
  const portfolio = order("portfolio");
  assert.ok(portfolio.indexOf("portfolio-index") <= 3 && portfolio.indexOf("portfolio-index") < portfolio.indexOf("about"), "a portfolio leads with work");
  const saas = order("saas");
  assert.ok(saas.indexOf("features") < saas.indexOf("offer") && saas.indexOf("offer") < saas.indexOf("faq"), "features, then the price, then the questions");
  assert.ok(order("dev-tool").indexOf("install") < order("dev-tool").indexOf("faq"));
  assert.ok(order("event").includes("event") && order("course").includes("offer") && order("nonprofit").includes("about"));
  assert.ok(order("single-product").includes("product-detail") && order("editorial").includes("articles"));
});

test("matchRecipe reads the words of ## Product, in English or Portuguese, any case, with or without accents", () => {
  const is = (text, id) => assert.equal(matchRecipe(text, kit.recipes)?.id ?? null, id, text);
  is("A restaurant with a tasting menu on the river.", "restaurant");
  is("RESTAURANTE e cardápio de comida caseira", "restaurant");
  is("Clínica de fisioterapia em Ipatinga", "clinic");
  is("clinica de fisioterapia em ipatinga", "clinic");
  is("A dental clinic for families.", "clinic");
  is("Um software de gestão por assinatura para equipes.", "saas");
  is("An open source command line tool for developers.", "dev-tool");
  is("A conference with three speakers, two days, one stage.", "event");
  is("Uma ONG que recebe doações para escolas.", "nonprofit");
  is("An online course on watercolor.", "course");
  is("Encanador e eletricista para a região.", "local-service");
});

test("matchRecipe answers null for nothing, for empty text and for a tie, and never guesses", () => {
  assert.equal(matchRecipe("What it is and what it does, in one or two sentences.", kit.recipes), null);
  assert.equal(matchRecipe("", kit.recipes), null);
  assert.equal(matchRecipe(undefined, kit.recipes), null);
  const tie = [
    { id: "a", name: "A", matches: ["boat"], sections: [] },
    { id: "b", name: "B", matches: ["boat", "sail"], sections: [] },
    { id: "c", name: "C", matches: ["boats", "dock"], sections: [] },
  ];
  assert.equal(matchRecipe("a boat", tie), null, "two recipes tie on one word");
  assert.equal(matchRecipe("a boat and a sail", tie)?.id, "b", "more words win");
  assert.equal(matchRecipe("boats and a dock", tie)?.id, "c", "two words win");
  assert.equal(matchRecipe("two sails", tie)?.id, "b", "the plural of a recipe word counts");
});

test("matchRecipe is deterministic and does not read part of a word", () => {
  const text = "A restaurant with a menu, a clinic and a course";
  const first = matchRecipe(text, kit.recipes);
  for (let i = 0; i < 5; i++) assert.equal(matchRecipe(text, kit.recipes), first);
  assert.equal(matchRecipe("Our barrister and the barn", kit.recipes), null, "bar inside barrister is no match");
});

test("every match word alone points to its own recipe: no word is shared between recipes", () => {
  for (const r of kit.recipes) {
    for (const word of r.matches) assert.equal(matchRecipe(word, kit.recipes)?.id, r.id, `"${word}" of ${r.id}`);
  }
});

test("add --list shows the recipes in text and in --json, and says nothing of recipes for a kit with none", async () => {
  const text = await listPieces({});
  assert.ok(text.includes("Recipes, by kind of site:"), text.slice(-400));
  for (const id of IDS) assert.ok(new RegExp(`^  ${id}  `, "m").test(text), id);
  const out = spawnSync(process.execPath, [bin, "add", "--list", "--json"], { encoding: "utf8" });
  assert.equal(out.status, 0, out.stderr);
  const listed = JSON.parse(out.stdout).filter((e) => e.kind === "recipe");
  assert.deepEqual(listed.map((e) => e.id).sort(), [...IDS].sort());
  const restaurant = listed.find((e) => e.id === "restaurant");
  assert.deepEqual(restaurant.sections, byId.get("restaurant").sections);
  assert.deepEqual(restaurant.matches, byId.get("restaurant").matches);
  const empty = await tmp("lazuli no recipes ");
  assert.ok(!(await listPieces({ componentsDir: empty })).includes("Recipes"));
});

test("show-options and create read a recipe when ## Product matches one, and say which they used", async () => {
  for (const name of ["show-options", "create"]) {
    const text = (await fs.readFile(path.join(root, "skills", "lazuli", "procedures", `${name}.md`), "utf8")).replace(/\r\n/g, "\n");
    assert.ok(text.includes("## Product") && text.includes("lazuli add --list"), `${name}.md does not point to the recipes`);
    assert.ok(/recipe/i.test(text) && /say which|name the recipe/i.test(text), `${name}.md does not say which recipe was used`);
    assert.ok(/no recipe|two recipes/i.test(text), `${name}.md does not say what to do with no match or a tie`);
  }
  const options = await fs.readFile(path.join(root, "skills", "lazuli", "procedures", "show-options.md"), "utf8");
  assert.ok(options.includes("--recipe"), "show-options does not pass the recipe to suggest-look");
});

// --- later additions to the recipes ----------------------------------------------------------------

const optionalOf = (id, section) => byId.get(id).sections.find((s) => s.id === section)?.optional;

test("local-service offers locations and booking, both optional, booking beside contact; restaurant booking is optional; dev-tool offers; nonprofit contacts", () => {
  assert.equal(optionalOf("local-service", "locations"), true);
  assert.equal(optionalOf("local-service", "booking"), true);
  const ls = order("local-service");
  assert.ok(Math.abs(ls.indexOf("booking") - ls.indexOf("contact")) <= 1, "booking sits beside contact");
  assert.equal(optionalOf("restaurant", "booking"), true);
  assert.equal(optionalOf("restaurant", "contact"), true);
  assert.equal(optionalOf("dev-tool", "offer"), true);
  assert.equal(optionalOf("nonprofit", "contact"), true);
});

test("a specific word beats a generic one, and a tie between specific words still gives no recipe", () => {
  const is = (text, id) => assert.equal(matchRecipe(text, kit.recipes)?.id ?? null, id, text);
  is("plataforma online de cursos", "course");
  is("app de agendamento para clinicas", "clinic");
  is("aplicativo de agendamento para clinicas", "clinic");
  is("Um aplicativo de assinatura", "saas");
  is("A software platform", "saas");
  is("A clinic and a course", null);
});

test("the common words of each kind of site are read", () => {
  const is = (text, id) => assert.equal(matchRecipe(text, kit.recipes)?.id ?? null, id, text);
  is("Hospital e saude da familia", "clinic");
  is("Nutricionista", "clinic");
  is("Clinica de estetica", "clinic");
  is("Veterinaria", "clinic");
  is("Um workshop de dois dias", "event");
  is("Feira de artesanato", "event");
  is("Seminario anual", "event");
  is("Bar com musica ao vivo", "restaurant");
  is("Pet shop no centro", "local-service");
  is("Lavanderia de bairro", "local-service");
  is("A shop selling one pair of shoes", "single-product");
  is("Uma loja de um unico produto", "single-product");
});

test("a recipe problem is told on stderr by suggest-look and add --list, one plain line each", async () => {
  const kitDir = await tmp("lazuli broken recipes ");
  await fs.cp(path.join(root, "tests", "fixtures", "components-loader", "good"), kitDir, { recursive: true });
  await fs.mkdir(path.join(kitDir, "recipes"));
  await fs.writeFile(path.join(kitDir, "recipes", "fine.yaml"), "id: fine\nname: Fine\nmatches: [fine]\nsections:\n  - { id: sample, optional: false }\n");
  await fs.writeFile(path.join(kitDir, "recipes", "broken.yaml"), "id: broken\nname: Broken\nmatches: [broken]\nsections:\n  - { id: nowhere, optional: false }\n");
  const out = spawnSync(process.execPath, [bin, "add", "--list"], { encoding: "utf8", env: { ...process.env, LAZULI_COMPONENTS_DIR: kitDir } });
  assert.equal(out.status, 0, out.stderr);
  const lines = out.stderr.trim().split(/\r?\n/);
  assert.equal(lines.length, 1, out.stderr);
  assert.ok(lines[0].startsWith("Recipe problem: broken: section nowhere does not exist"), lines[0]);
  assert.ok(out.stdout.includes("  fine  Fine") && !out.stdout.includes("  broken  "));
  const { suggestLook } = await import("../src/commands/suggest-look.mjs");
  const cwd = await tmp("lazuli broken project ");
  await fs.copyFile(path.join(root, "tests", "fixtures", "add", "LAZULI.md"), path.join(cwd, "LAZULI.md"));
  const md = (await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8")).replace("## Look\n\n- preset: Classic\n\n", "");
  await fs.writeFile(path.join(cwd, "LAZULI.md"), md);
  const r = await suggestLook({ cwd, home: await tmp("lazuli broken home "), seed: 1, recipe: "fine", componentsDir: kitDir });
  assert.ok(r.notes.some((n) => n.startsWith("Recipe problem: broken: section nowhere does not exist")), r.notes.join("\n"));
});
