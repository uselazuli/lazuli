// lazuli show-catalog: one local page with every element and section in the project's look, filled with the copy
// of each catalog.yaml, opened from disk with no network request.
import "./helpers/home.mjs";
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import YAML from "yaml";
import { showCatalog } from "../src/commands/show-catalog.mjs";
import { COMMANDS } from "../src/commands/catalog.mjs";
import { loadElements, loadPieces } from "../src/components/load.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

const bin = fileURLToPath(new URL("../bin/lazuli.mjs", import.meta.url));
// The loader fixture: the sample element (two forms, a script) and the sample section.
const good = fileURLToPath(new URL("./fixtures/components-loader/good", import.meta.url));
const scratch = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli catalog "));
after(() => fs.rm(scratch, { recursive: true, force: true }));

const BRAND = [
  "- Color: ink #15191d",
  "- Color: paper #e8ebee",
  "- Color: action #c2381b",
  "- Color: ink dark #e4e7ea",
  "- Color: paper dark #121518",
  "- Color: action dark #f06a48",
  "- Font: Fraunces (display)",
  "- Font: Inter (text)",
];
const md = (look) => `# LAZULI.md\n\n## Brand\n\n${BRAND.join("\n")}\n\n## Mode\n\ndelegate\n${look ? `\n## Look\n\n${look.join("\n")}\n` : ""}`;

let n = 0;
async function project(look) {
  const cwd = path.join(scratch, `p${++n}`);
  await fs.mkdir(cwd, { recursive: true });
  await fs.writeFile(path.join(cwd, "LAZULI.md"), md(look));
  return cwd;
}

test("show-catalog writes one page holding every element and section, with the project's tokens and the catalog copy", async () => {
  const cwd = await project(["- preset: Studio"]);
  const r = await showCatalog({ cwd, componentsDir: good });
  assert.equal(r.file, path.join(cwd, ".lazuli", "catalog", "index.html"));
  assert.equal(r.count, 2);
  const html = await fs.readFile(r.file, "utf8");
  // The project's tokens: the Brand colors and fonts, and the Studio look (pill shape, airy density).
  assert.match(html, /--lz-action: #c2381b;/);
  assert.match(html, /--lz-font-display: "Fraunces", sans-serif;/);
  assert.match(html, /--lz-radius-s: 999rem;/);
  assert.match(html, /--lz-control-h: 52px;/);
  assert.match(html, /--lz-action: #f06a48;/, "the dark colors");
  // The element in each of its forms, with its catalog copy; the section with its own.
  assert.match(html, /<button type="button" class="sample" data-element="sample" data-form="solid" data-size="m">Book a repair slot<\/button>/);
  assert.match(html, /<button type="button" class="sample" data-element="sample" data-form="quiet" data-size="m">Book a repair slot<\/button>/);
  assert.match(html, /<section data-piece="sample" class="sample">/);
  assert.ok(html.includes("Bring the bike in on Monday, ride it home on Friday."));
  assert.ok(!html.includes("{{"), "no slot is left unfilled");
  // The element's CSS and script, after the classic runtime, so the page works opened from disk.
  assert.ok(html.includes('[data-element="sample"][data-form="quiet"]'));
  assert.ok(html.indexOf("window.lazuliMotion = Object.freeze") < html.indexOf("window.lazuliMotion.prefersStill()"));
  assert.ok(!/<script[^>]*\ssrc=/i.test(html) && !/<link\b/i.test(html), "nothing is loaded from elsewhere");
  // Each block says how to add it.
  assert.ok(html.includes("lazuli add sample --form quiet"));
  // LAZULI.md is left as it was.
  assert.equal(await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8"), md(["- preset: Studio"]));
});

test("show-catalog groups elements by family and puts the sections after them", async () => {
  const cwd = await project(["- preset: Swiss"]);
  const r = await showCatalog({ cwd, componentsDir: good, out: "catalog-here" });
  assert.equal(r.file, path.join(cwd, "catalog-here", "index.html"));
  const html = await fs.readFile(r.file, "utf8");
  const family = html.indexOf('id="family-actions"');
  const sections = html.indexOf('id="sections"');
  assert.ok(family > 0 && sections > family, "actions, then sections");
  const button = html.indexOf('<button type="button" class="sample" data-element="sample"');
  assert.ok(button > family && button < sections);
  assert.ok(html.indexOf('<section data-piece="sample"') > sections);
});

test("show-catalog on the kit holds the six sections, each filled from its catalog.yaml", async () => {
  const cwd = await project(["- preset: Atelier"]);
  const r = await showCatalog({ cwd });
  const { pieces } = await loadPieces();
  const { elements } = await loadElements();
  assert.equal(r.count, pieces.length + elements.length);
  const html = await fs.readFile(r.file, "utf8");
  for (const p of pieces) assert.ok(html.includes(`data-piece="${p.id}"`), p.id);
  assert.ok(!html.includes("{{"), "no slot is left unfilled");
  // An image slot names a drawing beside the catalog.yaml; the page carries it, so it needs no other file.
  assert.match(html, /src="data:image\/svg\+xml;base64,/);
  assert.ok(!/src="catalog\//.test(html));
});

test("every element and section of the kit has catalog copy for every slot of its markup and forms", async () => {
  const { pieces } = await loadPieces();
  const { elements } = await loadElements();
  for (const item of [...pieces, ...elements]) {
    const copy = YAML.parse(await fs.readFile(path.join(item.dir, "catalog.yaml"), "utf8"));
    const markups = [item.html, ...(item.forms ?? []).map((f) => f.html).filter(Boolean)];
    for (const slot of new Set(markups.flatMap((h) => [...h.matchAll(/\{\{([a-z0-9-]+)\}\}/gi)].map((m) => m[1])))) {
      assert.equal(typeof copy?.[slot], "string", `${item.id}: catalog.yaml has no text for ${slot}`);
      if (slot.endsWith("-src")) await fs.access(path.join(item.dir, copy[slot]));
    }
  }
});

test("a slot with no catalog copy stops show-catalog and names it", async () => {
  const kit = path.join(scratch, "no-copy");
  await fs.cp(good, kit, { recursive: true });
  await fs.writeFile(path.join(kit, "elements", "sample", "catalog.yaml"), "# nothing\n");
  const cwd = await project(["- preset: Swiss"]);
  await assert.rejects(showCatalog({ cwd, componentsDir: kit }), (err) => {
    assert.equal(err.code, "ADD_INPUT");
    assert.deepEqual(err.problems, ["Element sample: catalog.yaml has no text for the slot label."]);
    return true;
  });
});

test("show-catalog with no LAZULI.md or no Brand stops and says what to write", async () => {
  const empty = path.join(scratch, "empty");
  await fs.mkdir(empty, { recursive: true });
  await assert.rejects(showCatalog({ cwd: empty, componentsDir: good }), (err) => err.code === "ADD_INPUT" && /No LAZULI\.md here/.test(err.problems[0]));
  const noBrand = path.join(scratch, "no-brand");
  await fs.mkdir(noBrand, { recursive: true });
  await fs.writeFile(path.join(noBrand, "LAZULI.md"), "# LAZULI.md\n\n## Brand\n\n## Mode\n\ndelegate\n");
  await assert.rejects(showCatalog({ cwd: noBrand, componentsDir: good }), (err) => err.code === "ADD_INPUT" && err.problems.some((p) => p.startsWith("## Brand has no color for ink.")));
});

test("with no ## Look, show-catalog shows the look add would choose and writes nothing into LAZULI.md", async () => {
  const cwd = await project(null);
  const r = await showCatalog({ cwd, componentsDir: good });
  const note = r.notes.find((x) => x.startsWith("No ## Look in LAZULI.md, so the catalog shows the look "));
  assert.ok(note, r.notes.join("\n"));
  assert.match(note, /LAZULI\.md is unchanged; lazuli add --look <preset> sets one\.$/);
  assert.equal(await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8"), md(null));
});

test("the catalog page opens from disk with no network request, no console error, and every block visible", { skip: noBrowser, timeout: 120000 }, async () => {
  const cwd = await project(["- preset: Circuit"]);
  const r = await showCatalog({ cwd, componentsDir: good });
  const context = await (await sharedBrowser()).newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    const requests = [];
    const errors = [];
    page.on("request", (q) => requests.push(q.url()));
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    const href = pathToFileURL(r.file).href;
    await page.goto(href, { waitUntil: "load" });
    assert.deepEqual(requests.filter((u) => u !== href && !u.startsWith("data:")), []);
    assert.deepEqual(errors, []);
    const seen = await page.evaluate(() =>
      [...document.querySelectorAll("[data-element], [data-piece]")].map((el) => {
        const box = el.getBoundingClientRect();
        return el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && box.width > 0 && box.height > 0;
      }),
    );
    assert.equal(seen.length, 3);
    assert.ok(seen.every(Boolean));
    // The element script ran (the classic runtime set window.lazuliMotion first).
    assert.equal(await page.evaluate(() => document.querySelector('[data-element="sample"]').dataset.still), "false");
  } finally {
    await context.close();
  }
});

test("lazuli show-catalog prints the page it wrote; a bad option exits 2 with the usage", async () => {
  const cwd = await project(["- preset: Swiss"]);
  const env = { ...process.env, LAZULI_COMPONENTS_DIR: good };
  const ok = spawnSync(process.execPath, [bin, "show-catalog", "--out", "sheet"], { encoding: "utf8", cwd, env });
  assert.equal(ok.status, 0, ok.stderr);
  // The command prints the path under the folder it runs in, as the system gives it (on macOS a temporary folder
  // under /var runs as /private/var): the printed file is the file written.
  const wrote = ok.stdout.trim().match(/^Wrote (.+) with 2 elements and sections\.$/);
  assert.ok(wrote, ok.stdout);
  assert.equal(await fs.realpath(wrote[1]), await fs.realpath(path.join(cwd, "sheet", "index.html")));
  const bad = spawnSync(process.execPath, [bin, "show-catalog", "--nope"], { encoding: "utf8", cwd, env });
  assert.equal(bad.status, 2);
  assert.deepEqual(bad.stderr.trim().split(/\r?\n/), ["Unknown option --nope.", "Usage: lazuli show-catalog [--out <dir>] [--recipe <id>]"]);
  const noDir = spawnSync(process.execPath, [bin, "show-catalog", "--out"], { encoding: "utf8", cwd, env });
  assert.equal(noDir.status, 2);
  assert.equal(noDir.stderr.split(/\r?\n/)[0], "--out needs a folder.");
  const help = spawnSync(process.execPath, [bin, "show-catalog", "--help"], { encoding: "utf8", cwd, env });
  assert.equal(help.status, 0);
  assert.match(help.stdout + help.stderr, /Usage: lazuli show-catalog \[--out <dir>\] \[--recipe <id>\]/);
});

test("show-catalog is a command run here, after add", () => {
  const names = COMMANDS.map((c) => c.name);
  assert.equal(names.indexOf("show-catalog"), names.indexOf("add") + 1);
  const c = COMMANDS.find((x) => x.name === "show-catalog");
  assert.deepEqual(c, { name: "show-catalog", summary: "Writes a local page with every element and section in the project's look, to choose from.", runs: "cli", available: true });
});

test("visual-check plans each element default on three looks and each other form on Swiss, and each section layout on two looks, light and dark", async () => {
  const { checkPlan } = await import("../scripts/visual-check.mjs");
  const { loadItems, lotItems } = await import("../scripts/look-pages.mjs");
  const kit = await loadItems(good);
  const rows = checkPlan(kit).map((s) => [s.item.kind === "element" ? "element" : "section", s.form ?? s.layout, s.look, s.scheme, s.motion]);
  assert.deepEqual(rows, [
    ["element", "solid", "Swiss", "light", true],
    ["element", "solid", "Swiss", "dark", false],
    ["element", "solid", "Studio", "light", false],
    ["element", "solid", "Studio", "dark", false],
    ["element", "solid", "Circuit", "light", false],
    ["element", "solid", "Circuit", "dark", false],
    ["element", "quiet", "Swiss", "light", false],
    ["element", "quiet", "Swiss", "dark", false],
    ["section", "default", "Atelier", "light", false],
    ["section", "default", "Atelier", "dark", false],
    ["section", "default", "Brut", "light", false],
    ["section", "default", "Brut", "dark", false],
  ]);
  // The lots: C to E take elements by family, F the 1.1 sections, G the others, A and B none.
  assert.deepEqual(lotItems("C", kit).elements.map((e) => e.id), ["sample"]);
  assert.deepEqual(lotItems("D", kit).elements, []);
  assert.deepEqual(lotItems("G", kit).pieces.map((p) => p.id), ["sample"]);
  assert.deepEqual(lotItems("F", kit).pieces, []);
  assert.equal(lotItems("A", kit), null);
  assert.equal(lotItems("B", kit), null);
});

test("an element the loader rejects is named in notes and on the page, not dropped silently", async () => {
  const kit = path.join(scratch, "broken-kit");
  await fs.cp(good, kit, { recursive: true });
  await fs.mkdir(path.join(kit, "elements", "broken"), { recursive: true });
  await fs.writeFile(path.join(kit, "elements", "broken", "element.yaml"), "id: [unclosed\n");
  const cwd = await project(["- preset: Swiss"]);
  const r = await showCatalog({ cwd, componentsDir: kit });
  assert.equal(r.count, 2, "the good ones are still there");
  const left = r.notes.filter((x) => x.startsWith("Left out of the catalog: broken:"));
  assert.equal(left.length, 1, r.notes.join("\n"));
  assert.match(left[0], /element\.yaml is not valid YAML/);
  assert.ok((await fs.readFile(r.file, "utf8")).includes("Some elements or sections were left out because they could not be read (1)."));
});

test("a 1.1 project with no ## Look sees the Classic look and a note saying so", async () => {
  const cwd = await project(null);
  await fs.mkdir(path.join(cwd, "lazuli"), { recursive: true });
  await fs.writeFile(path.join(cwd, "lazuli", "cta.css"), "/* Lazuli cta 1.1.1 sha256-0123456789abcdef */\n.cta { color: red; }\n");
  const r = await showCatalog({ cwd, componentsDir: good });
  assert.equal(r.look.preset, "Classic");
  assert.ok(r.notes.includes("No ## Look in LAZULI.md and this project holds Lazuli 1.1 pieces, so the catalog shows the Classic look. LAZULI.md is unchanged; lazuli add --look <preset> sets one."), r.notes.join("\n"));
  assert.equal(await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8"), md(null));
});

// --- a recipe as one page -----------------------------------------------------------------------------------

const RECIPE_IDS = ["saas", "dev-tool", "studio", "portfolio", "restaurant", "clinic", "local-service", "single-product", "editorial", "event", "nonprofit", "course"];

// The default layout of a section filled with its catalog copy and, over it, the recipe's own copy for that
// section (a picture the recipe names lies beside its copy file), as the recipe page must hold it.
async function defaultMarkup(piece, recipeId) {
  const { fillSlots, layoutsOf } = await import("../src/commands/show-catalog.mjs");
  const { loadRecipeCopy } = await import("../src/components/recipes.mjs");
  const problems = [];
  const own = recipeId ? (await loadRecipeCopy(recipeId))?.sections?.[piece.id] ?? {} : {};
  const copy = { ...YAML.parse(await fs.readFile(path.join(piece.dir, "catalog.yaml"), "utf8")), ...own };
  const dirOf = (slot) => (slot in own ? path.join(path.dirname(piece.dir), "recipes", "copy") : piece.dir);
  const html = await fillSlots(layoutsOf(piece)[0].html, copy, piece, problems, dirOf);
  assert.deepEqual(problems, [], piece.id);
  return html;
}

test("show-catalog --recipe clinic writes one page, header to footer in the recipe's order, each section in its default layout, the optional ones marked", async () => {
  const { showRecipe } = await import("../src/commands/show-catalog.mjs");
  const { loadRecipes } = await import("../src/components/recipes.mjs");
  const clinic = (await loadRecipes()).recipes.find((x) => x.id === "clinic");
  const cwd = await project(["- preset: Atelier"]);
  const r = await showRecipe({ cwd, recipe: "clinic" });
  assert.equal(r.file, path.join(cwd, ".lazuli", "catalog", "recipe-clinic", "index.html"));
  assert.equal(r.count, clinic.sections.length);
  const html = await fs.readFile(r.file, "utf8");
  const { pieces } = await loadPieces();
  let last = -1;
  for (const s of clinic.sections) {
    const piece = pieces.find((p) => p.id === s.id);
    const at = html.indexOf(await defaultMarkup(piece, "clinic"));
    assert.ok(at > last, `${s.id} is on the page in its default layout, after the section before it`);
    const marked = html.lastIndexOf(`data-optional-for="${s.id}"`, at);
    assert.equal(marked > last, s.optional, `${s.id} is ${s.optional ? "" : "not "}marked optional`);
    last = at;
  }
  assert.equal((html.match(/data-optional-for="/g) ?? []).length, clinic.sections.filter((s) => s.optional).length);
  assert.equal((html.match(/<section data-piece="/g) ?? []).length, clinic.sections.length, "one band per section, no other layout");
  // The header and the footer sit outside <main>, so their banner and contentinfo are landmarks of the page.
  assert.ok(html.indexOf('<section data-piece="header"') < html.indexOf("<main>") && html.indexOf('<section data-piece="footer"') > html.indexOf("</main>"));
  assert.ok(!html.includes("{{"), "no slot is left unfilled");
  assert.match(html, /--lz-radius-s: /, "the project's tokens");
  assert.ok(html.includes("lazuli add services") && html.includes("lazuli add how-it-works"), "the commands that place it");
  // One business across the page: the clinic's own copy, never a section's sample business.
  assert.ok(!html.includes("Each section shows its own sample copy"), "the per-section line is gone");
  assert.ok(!html.includes("come from each section's own sample"), "every picture is the clinic's own, so no note sends the reader to the sections");
  for (const own of ["Orla Kiln", "Brindle &amp; Rye", "Bring the bike in on Monday"]) assert.ok(!html.includes(own), `${own} is a section's sample, not the clinic's`);
  assert.ok(!/<script[^>]*\ssrc=/i.test(html) && !/<link\b/i.test(html), "nothing is loaded from elsewhere");
  assert.equal(await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8"), md(["- preset: Atelier"]));
});

test("show-catalog --recipe refuses a recipe that does not exist", async () => {
  const { showRecipe } = await import("../src/commands/show-catalog.mjs");
  const cwd = await project(["- preset: Swiss"]);
  await assert.rejects(showRecipe({ cwd, recipe: "castle" }), (err) => {
    assert.equal(err.code, "ADD_INPUT");
    assert.deepEqual(err.problems, ["Unknown recipe castle; lazuli add --list shows the recipes."]);
    return true;
  });
  await assert.rejects(fs.access(path.join(cwd, ".lazuli")), "nothing is written");
});

test("every recipe of the kit draws as a page, each section in its default layout, none missing", async () => {
  const { showRecipe } = await import("../src/commands/show-catalog.mjs");
  const { loadRecipes } = await import("../src/components/recipes.mjs");
  const { recipes } = await loadRecipes();
  assert.deepEqual(recipes.map((x) => x.id).sort(), [...RECIPE_IDS].sort());
  const { pieces } = await loadPieces();
  const cwd = await project(["- preset: Brut"]);
  for (const recipe of recipes) {
    const r = await showRecipe({ cwd, recipe: recipe.id });
    const html = await fs.readFile(r.file, "utf8");
    for (const s of recipe.sections) assert.ok(html.includes(await defaultMarkup(pieces.find((p) => p.id === s.id), recipe.id)), `${recipe.id}: ${s.id}`);
    assert.ok(!html.includes("{{"), recipe.id);
  }
});

test("the recipe page opens from disk with no network request, no console error, and every section visible", { skip: noBrowser, timeout: 120000 }, async () => {
  const { showRecipe } = await import("../src/commands/show-catalog.mjs");
  const cwd = await project(["- preset: Kinetic"]);
  const r = await showRecipe({ cwd, recipe: "restaurant" });
  const context = await (await sharedBrowser()).newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  try {
    const page = await context.newPage();
    const requests = [];
    const errors = [];
    page.on("request", (q) => requests.push(q.url()));
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    const href = pathToFileURL(r.file).href;
    await page.goto(href, { waitUntil: "load" });
    assert.deepEqual(requests.filter((u) => u !== href && !u.startsWith("data:")), []);
    assert.deepEqual(errors, []);
    const bands = await page.evaluate(() =>
      [...document.querySelectorAll("[data-piece]")].map((el) => {
        const box = el.getBoundingClientRect();
        return { id: el.dataset.piece, shown: el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && box.width > 0 && box.height > 0 };
      }),
    );
    assert.equal(bands.length, r.count);
    assert.deepEqual(bands.filter((b) => !b.shown), []);
    const ids = await page.evaluate(() => [...document.querySelectorAll("[id]")].map((el) => el.id));
    assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), [], "no id twice on the page");
    // The note's text starts where the header's name starts, at a wide and at a phone width.
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      const [note, name] = await page.evaluate(() => [".lzr-note p", ".header__name"].map((q) => document.querySelector(q).getBoundingClientRect().left));
      assert.equal(Math.round(note), Math.round(name), `note and header edge at ${width}`);
    }
  } finally {
    await context.close();
  }
});

test("lazuli show-catalog --recipe prints the page it wrote; --recipe with no id exits 2", async () => {
  const cwd = await project(["- preset: Swiss"]);
  const ok = spawnSync(process.execPath, [bin, "show-catalog", "--recipe", "event"], { encoding: "utf8", cwd });
  assert.equal(ok.status, 0, ok.stderr);
  const wrote = ok.stdout.trim().match(/^Wrote (.+) with the (\d+) sections of the recipe event\.$/);
  assert.ok(wrote, ok.stdout);
  assert.equal(await fs.realpath(wrote[1]), await fs.realpath(path.join(cwd, ".lazuli", "catalog", "recipe-event", "index.html")));
  const none = spawnSync(process.execPath, [bin, "show-catalog", "--recipe"], { encoding: "utf8", cwd });
  assert.equal(none.status, 2);
  assert.deepEqual(none.stderr.trim().split(/\r?\n/), ["--recipe needs a recipe id.", "Usage: lazuli show-catalog [--out <dir>] [--recipe <id>]"]);
  const unknown = spawnSync(process.execPath, [bin, "show-catalog", "--recipe", "castle"], { encoding: "utf8", cwd });
  assert.equal(unknown.status, 2);
  assert.equal(unknown.stderr.trim(), "Unknown recipe castle; lazuli add --list shows the recipes.");
});
