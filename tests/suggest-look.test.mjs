import "./helpers/home.mjs";
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { formatSuggestion, suggestLook } from "../src/commands/suggest-look.mjs";
import { add, resolveTheme } from "../src/commands/add.mjs";
import { axisValues, carriedTypes, farLooks, lookArg, seedOf } from "../src/look/choose.mjs";
import { kitLook } from "../src/look/load.mjs";
import { brandFont, parseLazuliMd } from "../src/project/lazuli-md.mjs";
import { WEIGHTS, distance } from "../src/variety/distance.mjs";
import { brandHue } from "../src/variety/fingerprint.mjs";
import { projectHash } from "../src/variety/history.mjs";
import { loadPieces } from "../src/components/load.mjs";
import { loadRecipes } from "../src/components/recipes.mjs";
import { levenshtein } from "../src/variety/distance.mjs";

const bin = fileURLToPath(new URL("../bin/lazuli.mjs", import.meta.url));
const fixtureMd = fileURLToPath(new URL("./fixtures/add/LAZULI.md", import.meta.url));
const good = fileURLToPath(new URL("./fixtures/components-loader/good", import.meta.url));
const made = [];
const tmp = async (prefix) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  made.push(dir);
  return dir;
};
after(() => Promise.all(made.map((dir) => fs.rm(dir, { recursive: true, force: true }))));

const componentsDir = path.join(await tmp("lazuli suggest kit "), "sections");
await fs.cp(path.join(good, "sample"), path.join(componentsDir, "sample"), { recursive: true });

// UV1's numbers, as rules/ui/variety.yaml holds them.
const N = 5;
const D = 0.35;
const PRESETS = kitLook().presets;
const SANS = ["- Color: ink #1a1a1a", "- Color: paper #faf7f0", "- Color: action #23399a", "- Font: Satoshi (display)", "- Font: Inter (text)"];
const DARK = ["- Color: ink dark #ecebe6", "- Color: paper dark #111318", "- Color: action dark #8fa3f0"];

// A project folder holding the fixture LAZULI.md with no ## Look, its Brand lines replaced when given.
async function project({ brand = null, mode = "delegate" } = {}) {
  const cwd = await tmp("lazuli suggest ");
  let text = (await fs.readFile(fixtureMd, "utf8")).replace("## Look\n\n- preset: Classic\n\n", "").replace("## Mode\n\ndelegate\n", `## Mode\n\n${mode}\n`);
  if (brand) text = text.replace(/## Brand\n[\s\S]*?\n## Mode/, `## Brand\n\n${brand.join("\n")}\n\n## Mode`);
  await fs.writeFile(path.join(cwd, "LAZULI.md"), text);
  return cwd;
}

// What a proposal is compared on: its axes, and the Brand fonts and hue of the project it is for.
async function brandOf(cwd) {
  const md = parseLazuliMd(await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8"));
  const theme = resolveTheme(md.brand, undefined, []);
  return { brand: md.brand, theme, fonts: { display: brandFont(md.brand, "display"), text: brandFont(md.brand, "text") }, hue: brandHue(md.brand, theme) };
}

const day = (n) => new Date(Date.UTC(2026, 0, 1) + n * 86400000).toISOString();
const hashOf = (n) => String(n).padStart(64, "0").replace(/[^0-9a-f]/g, "a");
// A page fingerprint with the look axes given and everything else the same across projects.
const fp = (axes, { fonts = { display: "Satoshi", text: "Inter" }, hue }) => ({ axes: { ...axes }, sequence: ["hero:default", "cta:default"], elements: ["button:solid"], fonts, hue, hero: "default" });

async function homeWith(entries) {
  const home = await tmp("lazuli suggest home ");
  await fs.writeFile(path.join(home, "history.jsonl"), entries.map((e) => JSON.stringify(e)).join("\n") + (entries.length > 0 ? "\n" : ""));
  return home;
}

const run = (args, cwd, home) => spawnSync(process.execPath, [bin, "suggest-look", ...args], { encoding: "utf8", cwd, env: { ...process.env, LAZULI_HOME: home } });

// The distance of a look to a fingerprint on the fields a look without a page has (axes, Brand fonts, Brand
// hue), over the weight of those fields: the definition suggest-look is held to.
const KNOWN = WEIGHTS.axes + WEIGHTS.display + WEIGHTS.text + WEIGHTS.hue;
const lookDistance = (axes, b, f) => distance({ ...f, axes, fonts: b.fonts, hue: b.hue }, f) / KNOWN;
const key = (axes) => JSON.stringify(axes);

const isCliche = (axes) => axes.ground === "dark" && axes.texture === "mesh";

test("suggest-look --seed 7 twice gives the same three looks and prints the seed; with fewer than N projects each look keeps distance D from every one", async () => {
  const cwd = await project();
  const b = await brandOf(cwd);
  const recent = [PRESETS.Swiss, PRESETS.Studio].map((axes, i) => ({ fingerprint: fp(axes, b), project: hashOf(i + 1), at: day(i) }));
  const home = await homeWith(recent);
  const first = run(["--seed", "7"], cwd, home);
  const second = run(["--seed", "7"], cwd, home);
  assert.equal(first.status, 0, first.stderr);
  assert.equal(first.stdout, second.stdout);
  assert.equal(first.stdout.split(/\r?\n/)[0], "Seed: 7");

  const json = run(["--seed", "7", "--json"], cwd, home);
  assert.equal(json.status, 0, json.stderr);
  const out = JSON.parse(json.stdout);
  assert.equal(out.seed, 7);
  assert.equal(out.compared, 2);
  assert.equal(out.proposals.length, 3);
  assert.equal(new Set(out.proposals.map((p) => key(p.axes))).size, 3);
  for (const p of out.proposals) {
    const each = recent.map((e) => lookDistance(p.axes, b, e.fingerprint));
    for (const d of each) assert.ok(d >= D, `${key(p.axes)} at ${d}`);
    assert.equal(p.distance, Math.round(Math.min(...each) * 1e4) / 1e4);
    if (p.preset !== null) assert.deepEqual(p.axes, PRESETS[p.preset]);
  }
  // The text lists the three as the --look each one takes.
  const lines = first.stdout.split(/\r?\n/);
  for (const [i, p] of out.proposals.entries()) {
    assert.ok(lines.includes(`${i + 1}. --look ${lookArg(p)}: ${axisValues(p.axes)} (distance ${p.distance})`), first.stdout);
  }
  assert.deepEqual(await suggestLook({ cwd, home, seed: 7 }).then((r) => r.proposals), out.proposals);
});

test("with five recent projects that are presets the looks change axes and still keep distance D from each; an older sixth project is not compared", async () => {
  const cwd = await project();
  const b = await brandOf(cwd);
  const names = ["Swiss", "Studio", "Tactile", "Garden", "Brut"];
  const recent = names.map((n, i) => ({ fingerprint: fp(PRESETS[n], b), project: hashOf(i + 1), at: day(10 + i) }));
  const older = { fingerprint: fp(PRESETS.Lumen, b), project: hashOf(9), at: day(1) };
  const home = await homeWith([older, ...recent]);
  for (const seed of [0, 1, 2, 3, 7, 11, 40]) {
    const r = await suggestLook({ cwd, home, seed });
    assert.equal(r.compared, N);
    assert.equal(r.proposals.length, 3);
    assert.equal(new Set(r.proposals.map((p) => key(p.axes))).size, 3);
    for (const p of r.proposals) {
      for (const e of recent) assert.ok(lookDistance(p.axes, b, e.fingerprint) >= D, `seed ${seed}: ${key(p.axes)}`);
      assert.ok(["grotesk", "humanist"].includes(p.axes.type), p.axes.type);
      assert.ok(!isCliche(p.axes), key(p.axes));
      assert.ok(!(p.axes.depth === "glass" && p.axes.texture === "plain"), key(p.axes));
    }
  }
});

test("empty history gives three distinct presets, presets first", async () => {
  const cwd = await project();
  const home = await homeWith([]);
  for (const seed of [0, 5, 9]) {
    const r = await suggestLook({ cwd, home, seed });
    assert.equal(r.compared, 0);
    assert.equal(r.proposals.length, 3);
    assert.equal(new Set(r.proposals.map((p) => p.preset)).size, 3);
    for (const p of r.proposals) {
      assert.notEqual(p.preset, null);
      assert.notEqual(p.preset, "Classic");
      assert.deepEqual(p.axes, PRESETS[p.preset]);
    }
  }
  // The three keep D from each other too when the Brand allows it, so they are three different choices.
  const b = await brandOf(cwd);
  for (let seed = 0; seed < 12; seed++) {
    const { proposals } = await suggestLook({ cwd, home, seed });
    for (const [i, p] of proposals.entries()) {
      for (const q of proposals.slice(i + 1)) assert.ok(lookDistance(p.axes, b, fp(q.axes, b)) >= D, `seed ${seed}: ${p.preset} and ${q.preset}`);
    }
  }
  const out = run(["--seed", "7"], cwd, home);
  assert.equal(out.status, 0, out.stderr);
  assert.equal(out.stdout.split(/\r?\n/)[0], "Seed: 7");
  // With nothing compared a look has no distance: --json says null rather than a made-up 1.
  const json = JSON.parse(run(["--seed", "7", "--json"], cwd, home).stdout);
  assert.deepEqual(json.proposals.map((p) => p.distance), [null, null, null]);
});

test("without --seed the seed is read from the project folder and printed", async () => {
  const cwd = await project();
  const home = await homeWith([]);
  const out = run([], cwd, home);
  assert.equal(out.status, 0, out.stderr);
  const seed = seedOf(path.resolve(cwd));
  assert.equal(out.stdout.split(/\r?\n/)[0], `Seed: ${(await suggestLook({ cwd, home })).seed}`);
  assert.equal((await suggestLook({ cwd, home })).seed, seed);
});

test("a monospace Brand allows mono", async () => {
  const cwd = await project({ brand: [...SANS.slice(0, 3), "- Font: JetBrains Mono"] });
  const home = await homeWith([]);
  for (let seed = 0; seed < 12; seed++) {
    const r = await suggestLook({ cwd, home, seed });
    assert.equal(r.proposals.length, 3);
    for (const p of r.proposals) assert.equal(p.axes.type, "mono", `seed ${seed}`);
  }
});

test("a sans-only Brand never gets serif, nor a type its fonts cannot carry", async () => {
  const cwd = await project();
  const b = await brandOf(cwd);
  const homes = [await homeWith([]), await homeWith(["Swiss", "Lumen", "Tactile"].map((n, i) => ({ fingerprint: fp(PRESETS[n], b), project: hashOf(i + 1), at: day(i) })))];
  for (const home of homes) {
    for (let seed = 0; seed < 20; seed++) {
      for (const p of (await suggestLook({ cwd, home, seed })).proposals) {
        assert.ok(["grotesk", "humanist"].includes(p.axes.type), `seed ${seed}: ${p.axes.type}`);
      }
    }
  }
});

test("a Brand whose fonts carry no type value gets the sans values and a note that says so", async () => {
  const cwd = await project({ brand: [...SANS.slice(0, 3), "- Font: Acme"] });
  const r = await suggestLook({ cwd, home: await homeWith([]), seed: 3 });
  assert.equal(r.proposals.length, 3);
  for (const p of r.proposals) assert.ok(["grotesk", "humanist"].includes(p.axes.type), p.axes.type);
  assert.ok(
    r.notes.includes(
      'The Brand fonts (Acme) are not read as any type value, so the looks keep to grotesk and humanist, the closest to a face of unknown kind; a generic family on the Font line, such as "- Font: Acme, sans-serif", says what the face is.',
    ),
    r.notes.join("\n"),
  );
});

test("no proposal is a look that maps to cliché markers 1 or 2, on a Brand with dark lines and a crowded history", async () => {
  const cwd = await project({ brand: [...SANS, ...DARK] });
  const b = await brandOf(cwd);
  const names = ["Swiss", "Kinetic", "Studio", "Brut", "Garden"];
  const home = await homeWith(names.map((n, i) => ({ fingerprint: fp(PRESETS[n], b), project: hashOf(i + 1), at: day(i) })));
  for (let seed = 0; seed < 40; seed++) {
    for (const p of (await suggestLook({ cwd, home, seed })).proposals) assert.ok(!isCliche(p.axes), `seed ${seed}: ${key(p.axes)}`);
  }
});

test("Circuit (a dark ground with the grid tile) stays proposable: texture tokens are never masked", () => {
  const brand = parseLazuliMd(`## Brand\n\n- Color: ink dark #ecebe6\n- Color: paper dark #111318\n- Font: IBM Plex Mono\n`).brand;
  const seen = [];
  for (let seed = 0; seed < 13; seed++) seen.push(...farLooks({ seed, brand, hasDark: true, history: [] }).proposals);
  assert.ok(seen.some((l) => l.preset === "Circuit"), "Circuit appears in at least one proposal set");
});

test("a seed above 32 bits gives the same looks as its 32-bit value", () => {
  const brand = parseLazuliMd(`## Brand\n\n- Font: Inter\n`).brand;
  assert.deepEqual(farLooks({ seed: 2 ** 32 + 5, brand }).proposals, farLooks({ seed: 5, brand }).proposals);
});

test("when D cannot be reached the stdout text says so too", () => {
  const brand = parseLazuliMd(`## Brand\n\n- Font: Inter\n`).brand;
  const r = farLooks({ seed: 2, brand, hasDark: false, history: [fp(PRESETS.Swiss, { hue: 7 })], fonts: { display: "Satoshi", text: "Inter" }, hue: 7, minDistance: 2 });
  const text = formatSuggestion({ seed: 2, proposals: r.proposals, compared: 1, minDistance: 2, notes: r.notes });
  assert.ok(text.split("\n").includes("No look reaches distance 2 from each of the projects compared, so these are the farthest found."), text);
});

test("the project's own entry is left out of the comparison", async () => {
  const cwd = await project();
  const b = await brandOf(cwd);
  const others = [{ fingerprint: fp(PRESETS.Swiss, b), project: hashOf(1), at: day(1) }];
  const own = { fingerprint: fp(PRESETS.Tactile, b), project: projectHash(cwd), at: day(5) };
  const without = await suggestLook({ cwd, home: await homeWith(others), seed: 4 });
  const withOwn = await suggestLook({ cwd, home: await homeWith([own, ...others]), seed: 4 });
  assert.equal(withOwn.compared, 1);
  assert.deepEqual(withOwn.proposals, without.proposals);
});

test("when no look reaches the distance, the farthest three are still proposed with a note", () => {
  const brand = parseLazuliMd(`## Brand\n\n- Font: Inter\n`).brand;
  const history = [fp(PRESETS.Swiss, { hue: 7 })];
  const r = farLooks({ seed: 2, brand, hasDark: false, history, fonts: { display: "Satoshi", text: "Inter" }, hue: 7, minDistance: 2 });
  assert.equal(r.proposals.length, 3);
  assert.equal(new Set(r.proposals.map((p) => key(p.axes))).size, 3);
  assert.ok(r.notes.includes("No look reaches distance 2 from each of the projects compared, so these are the farthest found."), r.notes.join("\n"));
});

test("an unknown --recipe exits 2 and names the list, and a bad --seed exits 2", async () => {
  const cwd = await project();
  const home = await homeWith([]);
  const out = run(["--recipe", "nosuch"], cwd, home);
  assert.equal(out.status, 2);
  assert.equal(out.stderr.replace(/\r\n/g, "\n"), "Unknown recipe nosuch; lazuli add --list shows the recipes.\n");
  await assert.rejects(suggestLook({ cwd, home, recipe: "nosuch" }), (err) => {
    assert.deepEqual(err.problems, ["Unknown recipe nosuch; lazuli add --list shows the recipes."]);
    return true;
  });
  const bad = run(["--seed", "seven"], cwd, home);
  assert.equal(bad.status, 2);
  assert.ok(bad.stderr.includes("--seed takes a whole number, for example --seed 7."), bad.stderr);
  assert.ok(bad.stderr.includes("Usage: lazuli suggest-look [--seed <n>] [--recipe <id>] [--json]"), bad.stderr);
});

test("with no LAZULI.md suggest-look exits 2 and says to run start-project", async () => {
  const cwd = await tmp("lazuli suggest empty ");
  const out = run([], cwd, await homeWith([]));
  assert.equal(out.status, 2);
  assert.ok(out.stderr.includes("No LAZULI.md here. Run lazuli start-project first"), out.stderr);
});

test("add in delegate mode writes the first look suggest-look proposes, read from the history; director mode lists the three", async () => {
  const cwd = await project();
  const b = await brandOf(cwd);
  const names = ["Swiss", "Studio", "Tactile", "Garden", "Brut"];
  const home = await homeWith(names.map((n, i) => ({ fingerprint: fp(PRESETS[n], b), project: hashOf(i + 1), at: day(i) })));
  const s = await suggestLook({ cwd, home });
  const first = s.proposals[0];
  const r = await add({ piece: "sample", cwd, componentsDir, home });
  assert.deepEqual(r.look, { axes: first.axes, source: "chosen" });
  const text = await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8");
  const md = parseLazuliMd(text);
  assert.deepEqual(md.look.axes, first.axes);

  const director = await project({ mode: "director" });
  const d = await suggestLook({ cwd: director, home });
  const before = await fs.readFile(path.join(director, "LAZULI.md"), "utf8");
  const asked = await add({ piece: "sample", cwd: director, componentsDir, home });
  assert.equal(asked.exit, 2);
  assert.equal(await fs.readFile(path.join(director, "LAZULI.md"), "utf8"), before);
  await assert.rejects(fs.stat(path.join(director, "lazuli")), { code: "ENOENT" });
  assert.deepEqual(asked.proposals, d.proposals);
  for (const p of d.proposals) assert.ok(asked.notes.includes(`--look ${lookArg(p)}: ${axisValues(p.axes)}`), asked.notes.join("\n"));
});

test("the seed decides the order the looks are tried in: of 24 seeds more than half give their own three, with an empty history and with fewer than N projects", async () => {
  const cwd = await project();
  const b = await brandOf(cwd);
  const homes = [await homeWith([]), await homeWith([PRESETS.Swiss, PRESETS.Studio].map((axes, i) => ({ fingerprint: fp(axes, b), project: hashOf(i + 1), at: day(i) })))];
  for (const home of homes) {
    const threes = new Map();
    for (let seed = 0; seed < 24; seed++) {
      const r = await suggestLook({ cwd, home, seed });
      const k = r.proposals.map((p) => key(p.axes)).join(" / ");
      threes.set(k, [...(threes.get(k) ?? []), seed]);
      assert.deepEqual((await suggestLook({ cwd, home, seed })).proposals, r.proposals);
    }
    assert.ok(threes.size > 12, `${threes.size} different threes: ${[...threes.values()].map((s) => s.join(",")).join(" | ")}`);
    // The seed is not read modulo the number of presets: seeds 12 to 23 are not seeds 0 to 11 again.
    const first = [...threes.entries()].flatMap(([k, seeds]) => seeds.filter((n) => n < 12).map((n) => [n, k]));
    const second = [...threes.entries()].flatMap(([k, seeds]) => seeds.filter((n) => n >= 12).map((n) => [n - 12, k]));
    assert.notDeepEqual(first.sort((x, y) => x[0] - y[0]), second.sort((x, y) => x[0] - y[0]));
  }
  const out = run(["--seed", "4120683135"], cwd, homes[0]);
  assert.equal(out.status, 0, out.stderr);
  assert.equal(out.stdout.split(/\r?\n/)[0], "Seed: 4120683135");
});

const fontsOf = (...lines) => parseLazuliMd(["## Brand", "", ...lines.map((l) => `- ${l}`), ""].join("\n")).brand;

test("a Brand font's type is read from a generic family anywhere in its list or from a known name, not only from a trailing sans-serif", () => {
  for (const line of ["Font: Schibsted Grotesk", "Font: Space Grotesk (display)", "Font: Schibsted Grotesk, system-ui", "Font: Instrument Sans, ui-sans-serif", "Font: Quicksand, ui-rounded"]) {
    const r = carriedTypes(fontsOf(line, "Font: Inter (text)"));
    assert.equal(r.note, null, line);
    assert.ok(r.types.includes("grotesk") && r.types.includes("humanist"), `${line}: ${r.types}`);
  }
  const serif = carriedTypes(fontsOf("Font: Tiempos Headline, ui-serif (display)", "Font: Inter (text)"));
  assert.equal(serif.note, null);
  assert.ok(serif.types.includes("serif"), serif.types.join(","));
  const mono = carriedTypes(fontsOf("Font: Berkeley Mono, ui-monospace"));
  assert.equal(mono.note, null);
  assert.ok(mono.types.includes("mono"), mono.types.join(","));
});

test("a code font sets no type value: a Brand whose display and text are sans and whose code font is monospace gets no mono look", async () => {
  const brand = fontsOf("Font: Schibsted Grotesk (display)", "Font: Inter (text)", "Font: JetBrains Mono, monospace (code)");
  assert.deepEqual(carriedTypes(brand), { types: ["grotesk", "humanist"], note: null });
  const cwd = await project({ brand: [...SANS.slice(0, 3), "- Font: Schibsted Grotesk (display)", "- Font: Inter (text)", "- Font: JetBrains Mono (code)"] });
  for (const seed of [0, 1, 2, 3]) {
    for (const p of (await suggestLook({ cwd, home: await homeWith([]), seed })).proposals) assert.ok(["grotesk", "humanist"].includes(p.axes.type), `${seed}: ${p.axes.type}`);
  }
});

// --- --recipe: one layout per section of the recipe, far from the project's earlier pages ---------------------

const earlierPage = (sequence, page = "index.html") => JSON.stringify({ page, at: day(1), fingerprint: { axes: {}, sequence, elements: [], fonts: {}, hue: 0, hero: null } });
async function withEarlier(cwd, ...sequences) {
  await fs.mkdir(path.join(cwd, ".lazuli"), { recursive: true });
  await fs.writeFile(path.join(cwd, ".lazuli", "fingerprints.jsonl"), sequences.map((s, i) => earlierPage(s, `page-${i}.html`)).join("\n") + "\n");
}
const recipes = (await loadRecipes()).recipes;
const recipeOf = (id) => recipes.find((r) => r.id === id);
const pieces = (await loadPieces()).pieces;
const layoutsOf = (id) => pieces.find((p) => p.id === id).layouts.map((l) => l.id);
const gap = (a, b) => levenshtein(a, b) / Math.max(a.length, b.length);

test("--recipe saas --seed 3 gives one layout per section of the recipe, in its order, and the same answer every time", async () => {
  const cwd = await project();
  const home = await homeWith([]);
  const first = await suggestLook({ cwd, home, seed: 3, recipe: "saas" });
  const again = await suggestLook({ cwd, home, seed: 3, recipe: "saas" });
  assert.deepEqual(again.recipe, first.recipe);
  const saas = recipeOf("saas");
  assert.equal(first.recipe.id, "saas");
  assert.deepEqual(first.recipe.sections.map((s) => [s.id, s.optional]), saas.sections.map((s) => [s.id, s.optional]));
  for (const s of first.recipe.sections) assert.ok(layoutsOf(s.id).includes(s.layout), `${s.id}: ${s.layout} is no layout of the section`);
  assert.equal(first.recipe.compared, 0);
  assert.equal(first.proposals.length, 3, "the three looks still come with the recipe");
  const out = run(["--recipe", "saas", "--seed", "3", "--json"], cwd, home);
  assert.equal(out.status, 0, out.stderr);
  assert.deepEqual(JSON.parse(out.stdout).recipe, first.recipe);
  const text = run(["--recipe", "saas", "--seed", "3"], cwd, home);
  assert.equal(text.status, 0, text.stderr);
  assert.ok(text.stdout.includes("Recipe saas"), text.stdout);
  for (const s of first.recipe.sections) assert.ok(text.stdout.includes(`${s.id}: ${s.layout}`), `${s.id} missing from the text`);
  assert.ok(text.stdout.includes("(optional)"));
});

test("other seeds give other layouts, so the seed is what repeats a set", async () => {
  const cwd = await project();
  const home = await homeWith([]);
  const sets = new Set();
  for (const seed of [1, 2, 3, 4, 5, 6]) sets.add((await suggestLook({ cwd, home, seed, recipe: "saas" })).recipe.sections.map((s) => s.layout).join(" "));
  assert.ok(sets.size >= 5, `six seeds gave ${sets.size} different sets`);
});

test("--recipe keeps its layouts far from the project's earlier pages by sequence distance", async () => {
  const cwd = await project();
  const home = await homeWith([]);
  const saas = recipeOf("saas").sections;
  const defaults = saas.map((s) => `${s.id}:${layoutsOf(s.id)[0]}`);
  const shifted = saas.map((s) => `${s.id}:${layoutsOf(s.id).at(-1)}`);
  await withEarlier(cwd, defaults, shifted);
  for (const seed of [3, 11, 29]) {
    const r = await suggestLook({ cwd, home, seed, recipe: "saas" });
    const chosen = r.recipe.sections.map((s) => `${s.id}:${s.layout}`);
    assert.equal(r.recipe.compared, 2);
    const nearest = Math.min(gap(chosen, defaults), gap(chosen, shifted));
    assert.equal(r.recipe.distance, Math.round(nearest * 1e4) / 1e4, "the distance told is the nearest earlier page");
    assert.ok(nearest >= 0.7, `seed ${seed}: the page is only ${nearest} from an earlier one`);
  }
  const same = await suggestLook({ cwd, home, seed: 3, recipe: "saas" });
  const free = await suggestLook({ cwd: await project(), home, seed: 3, recipe: "saas" });
  assert.notDeepEqual(same.recipe.sections.map((s) => s.layout), defaults.map((d) => d.split(":")[1]), "never the earlier page again");
  assert.equal(free.recipe.compared, 0);
});

test("--recipe leaves the earlier pages of other projects out and reads a project with no history file", async () => {
  const cwd = await project();
  const home = await homeWith([{ fingerprint: { ...fp(PRESETS.Swiss, { hue: 1 }), sequence: ["hero:default"] }, project: hashOf(1), at: day(1) }]);
  const r = await suggestLook({ cwd, home, seed: 5, recipe: "restaurant" });
  assert.equal(r.recipe.compared, 0);
  assert.equal(r.recipe.distance, null);
  assert.deepEqual(r.recipe.sections.map((s) => s.id), recipeOf("restaurant").sections.map((s) => s.id));
});
