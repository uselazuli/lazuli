// The pictures of the recipe pages: every image slot of every section a recipe names shows that recipe's own
// business, in a drawing of its own beside the recipe's copy file.
import "./helpers/home.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import YAML from "yaml";
import { KIT_COMPONENTS_DIR, loadPieces } from "../src/components/load.mjs";
import { loadRecipeCopy, loadRecipes } from "../src/components/recipes.mjs";

const copyDir = path.join(KIT_COMPONENTS_DIR, "recipes", "copy");
const { recipes } = await loadRecipes();
const IDS = recipes.map((r) => r.id);
const { pieces } = await loadPieces();
const html = (piece) => piece.layouts[0].html;
const slotsOf = (piece) => [...new Set([...html(piece).matchAll(/\{\{([a-z0-9-]+)\}\}/gi)].map((m) => m[1]))];
// The <img> or avatar a picture slot fills, and the words that name it: its alt slot, or the aria-label slot of the
// avatar around it (the team's photos are named by the person, and their own alt stays empty).
function pictureOf(piece, slot) {
  const markup = html(piece);
  const img = markup.match(new RegExp(`<img[^>]*src="\\{\\{${slot}\\}\\}"[^>]*>`))[0];
  const alt = img.match(/alt="\{\{([a-z0-9-]+)\}\}"/)?.[1];
  const before = markup.slice(0, markup.indexOf(img));
  const label = alt ? null : [...before.matchAll(/aria-label="\{\{([a-z0-9-]+)\}\}"/g)].pop()?.[1];
  const size = (name) => Number(img.match(new RegExp(`\\b${name}="(\\d+)"`))?.[1] ?? 0);
  return { width: size("width"), height: size("height"), alt, label };
}
// The words of an alt or a title, read past a leading "Drawing of" or "Map of", which an alt may leave out.
const plain = (t) => { const w = String(t).replace(/^(Drawing|Map) of /, ""); return w.charAt(0).toLowerCase() + w.slice(1); };
// Width over height of an SVG's viewBox, in thousandths.
const ratio = (svg) => {
  const [, , w, h] = svg.match(/viewBox="([\d. ]+)"/)[1].split(" ").map(Number);
  return Math.round((w / h) * 1000);
};
const sectionCopy = async (piece) => YAML.parse(await fs.readFile(path.join(piece.dir, "catalog.yaml"), "utf8"));
const samples = async () => {
  const files = [];
  for (const p of pieces) {
    const dir = path.join(p.dir, "catalog");
    for (const f of await fs.readdir(dir).catch(() => [])) if (f.endsWith(".svg")) files.push(path.join(dir, f));
  }
  return files;
};

test("every image slot of every recipe page is a drawing of that recipe, named by words that describe it", async () => {
  for (const id of IDS) {
    const recipe = recipes.find((r) => r.id === id);
    const copy = await loadRecipeCopy(id);
    assert.deepEqual(copy.problems, [], id);
    for (const s of recipe.sections) {
      const piece = pieces.find((p) => p.id === s.id);
      const own = await sectionCopy(piece);
      const given = copy.sections[s.id] ?? {};
      for (const slot of slotsOf(piece).filter((x) => x.endsWith("-src"))) {
        const where = `${id}: ${s.id} ${slot}`;
        assert.match(String(given[slot]), new RegExp(`^${id}-[a-z0-9-]+\\.svg$`), `${where} is a drawing of the recipe`);
        const svg = await fs.readFile(path.join(copyDir, given[slot]), "utf8");
        const title = svg.match(/<title>([^<]+)<\/title>/)?.[1];
        assert.ok(title, `${where}: the drawing has a title`);
        const pic = pictureOf(piece, slot);
        if (pic.alt) {
          assert.equal(typeof given[pic.alt], "string", `${where}: the recipe gives the alt`);
          assert.ok(given[pic.alt].trim() !== "" && given[pic.alt] !== own[pic.alt], `${where}: the alt is the recipe's own`);
          assert.equal(plain(title), plain(given[pic.alt]), `${where}: the alt says what the drawing's title says`);
        } else {
          assert.ok(pic.label, `${where}: the picture is named`);
          assert.ok(String(given[pic.label] ?? "").trim() !== "", `${where}: the recipe names the person`);
          assert.ok(title.includes(given[pic.label]), `${where}: the drawing's title names ${given[pic.label]}`);
        }
        // Drawn at the slot's own proportions (its width and height, else those of the section's own drawing), so
        // the layout shows it whole.
        const want = pic.width ? Math.round((pic.width / pic.height) * 1000) : ratio(await fs.readFile(path.join(piece.dir, own[slot]), "utf8"));
        assert.equal(ratio(svg), want, `${where}: drawn at the slot's proportions`);
      }
    }
  }
});

test("the drawings of the recipes are synthetic SVG shapes, new, and no heavier than the heaviest section sample", async () => {
  const kitFiles = await samples();
  const heaviest = Math.max(...(await Promise.all(kitFiles.map(async (f) => (await fs.stat(f)).size))));
  const kitTexts = new Set(await Promise.all(kitFiles.map((f) => fs.readFile(f, "utf8"))));
  const files = (await fs.readdir(copyDir)).filter((f) => f.endsWith(".svg") && IDS.some((id) => f.startsWith(`${id}-`)));
  const used = new Set();
  for (const id of IDS) {
    const copy = await loadRecipeCopy(id);
    for (const block of Object.values(copy.sections)) for (const [slot, v] of Object.entries(block)) if (slot.endsWith("-src")) used.add(v);
  }
  for (const f of files) {
    const text = await fs.readFile(path.join(copyDir, f), "utf8");
    assert.match(text, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="[\d. ]+"/, f);
    assert.ok(!/<(image|script|foreignObject|style)\b|href=|url\(/.test(text), `${f} draws only shapes`);
    assert.ok(!kitTexts.has(text), `${f} is a copy of a section sample`);
    assert.ok(text.length <= heaviest, `${f} weighs ${text.length} bytes, over the heaviest section sample (${heaviest})`);
    assert.ok(used.has(f), `${f} is shown by no slot`);
  }
});
