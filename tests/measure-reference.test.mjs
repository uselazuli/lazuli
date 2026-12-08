import "./helpers/home.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, readdir, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";
import { syntheticPng } from "./helpers/png.mjs";
import { galleryOf, measureReference, referenceKey } from "../src/commands/measure-reference.mjs";
import { readLazuliMd } from "../src/project/lazuli-md.mjs";

const FIXTURE = fileURLToPath(new URL("./fixtures/references/", import.meta.url));
const bin = fileURLToPath(new URL("../bin/lazuli.mjs", import.meta.url));
const run = (cwd, ...args) => spawnSync(process.execPath, [bin, "measure-reference", ...args], { encoding: "utf8", timeout: 90000, cwd });

const BLUE = [0x2b, 0x4a, 0x8b];
const SAND = [0xf4, 0xef, 0xe6];
// 40 x 20: three quarters blue on the left, a quarter sand on the right.
const swatch = () => syntheticPng(40, 20, (x) => (x < 30 ? BLUE : SAND));

async function project() {
  const dir = await mkdtemp(join(tmpdir(), "lazuli-ref-"));
  await cp(FIXTURE, dir, { recursive: true });
  await mkdir(join(dir, "moodboard"));
  await writeFile(join(dir, "moodboard", "swatch.png"), swatch());
  await writeFile(join(dir, "outside.png"), swatch());
  return dir;
}

async function filesUnder(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true, recursive: true })) {
    if (e.isFile()) out.push(join(e.parentPath ?? e.path, e.name));
  }
  return out;
}

// No file the command writes may hold an image: PNG, JPEG, GIF or WebP signatures, or a data URL.
async function assertNoImage(dir) {
  const files = [...(await filesUnder(join(dir, ".lazuli"))), join(dir, "LAZULI.md")];
  for (const f of files) {
    const bytes = await readFile(f);
    const text = bytes.toString("latin1");
    for (const sig of ["\x89PNG", "\xff\xd8\xff", "GIF87a", "GIF89a", "WEBP"]) assert.ok(!text.includes(sig), `${f} holds an image signature`);
    assert.ok(!/data:/i.test(text), `${f} holds a data URL`);
  }
}

// Every leaf of the reading is a number, a string or a boolean (the signature's centered and uniformGrid).
function assertLeaves(value, at = "$") {
  if (Array.isArray(value)) return value.forEach((v, i) => assertLeaves(v, `${at}[${i}]`));
  if (value !== null && typeof value === "object") return Object.entries(value).forEach(([k, v]) => assertLeaves(v, `${at}.${k}`));
  assert.ok(typeof value === "string" || typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value)), `${at} is ${JSON.stringify(value)}`);
}

test("the key is the name lower case with every run of other characters a hyphen", () => {
  assert.equal(referenceKey("  Calm Editorial -- Opening! "), "calm-editorial-opening");
  assert.equal(referenceKey("Café 2"), "caf-2");
});

test("a page reference keeps numbers and names only, and the same name twice updates one entry and one file", { skip: noBrowser }, async () => {
  const dir = await project();
  const browser = await sharedBrowser();
  const r = await measureReference({ target: "page.html", name: "Calm opening", take: "type, rhythm", avoid: "palette", widths: [1440, 390], cwd: dir, browser });
  assert.equal(r.key, "calm-opening");
  const json = JSON.parse(await readFile(join(dir, ".lazuli", "references", "calm-opening.json"), "utf8"));
  assertLeaves(json);
  assert.deepEqual(Object.keys(json), ["name", "source", "kind", "measuredAt", "height", "widths", "notMeasured"]);
  assert.equal(json.height, 900);
  assert.equal(json.source, "page.html");
  assert.equal(json.kind, "site");
  assert.deepEqual(Object.keys(json.widths).sort(), ["1440", "390"]);
  assert.deepEqual(json.notMeasured, []);
  for (const w of ["1440", "390"]) {
    const reading = json.widths[w];
    for (const field of ["palette", "type", "scaleContrast", "focal", "emptySpace", "pace", "weightOrder", "signature"]) assert.ok(field in reading, `${field} at ${w}`);
    assert.equal(typeof reading.signature.centered, "boolean");
    assert.equal(typeof reading.signature.uniformGrid, "boolean");
    assert.ok(Array.isArray(reading.signature.sections) && reading.signature.sections.length > 0, JSON.stringify(reading.signature));
    assert.ok(reading.palette.length > 0 && reading.palette.every((p) => /^#[0-9a-f]{6}$/.test(p.hex) && p.share >= 0 && p.share <= 1));
    assert.ok(reading.type.sizes.includes(72) || w === "390", JSON.stringify(reading.type));
  }
  assert.ok(json.widths["1440"].palette.some((p) => p.hex === "#f4efe6"), JSON.stringify(json.widths["1440"].palette));

  let md = await readLazuliMd(dir);
  assert.deepEqual(md.references, [{ name: "Calm opening", source: "page.html", kind: "site", take: ["type", "rhythm"], avoid: ["palette"], measured: ".lazuli/references/calm-opening.json" }]);
  assert.deepEqual(md.problems, []);
  // Everything else reads the same after the write.
  assert.deepEqual(md.libraries.map((l) => l.name), ["Menu kit"]);
  assert.equal(md.moodboard, "moodboard");

  await measureReference({ target: "page.html", name: "calm opening", take: ["composition"], widths: [390], cwd: dir, browser });
  md = await readLazuliMd(dir);
  assert.equal(md.references.length, 1);
  assert.deepEqual(md.references[0].take, ["composition"]);
  assert.deepEqual(md.references[0].avoid, ["palette"]);
  const text = await readFile(join(dir, "LAZULI.md"), "utf8");
  assert.equal(text.match(/^- Reference:/gm).length, 1);
  assert.deepEqual(await readdir(join(dir, ".lazuli", "references")), ["calm-opening.json"]);
  const again = JSON.parse(await readFile(join(dir, ".lazuli", "references", "calm-opening.json"), "utf8"));
  assert.deepEqual(Object.keys(again.widths), ["390"]);
  await assertNoImage(dir);
});

test("a moodboard PNG gives palette and aspect, the rest not measured; the .gitignore is written once", { skip: noBrowser }, async () => {
  const dir = await project();
  const browser = await sharedBrowser();
  const r = await measureReference({ target: "moodboard/swatch.png", name: "Blue swatch", take: "palette", cwd: dir, browser });
  assert.deepEqual(r.notes, ["Wrote moodboard/.gitignore holding *, so git leaves the moodboard images out."]);
  const json = JSON.parse(await readFile(join(dir, ".lazuli", "references", "blue-swatch.json"), "utf8"));
  assertLeaves(json);
  assert.equal(json.kind, "moodboard");
  assert.equal(json.source, "moodboard/swatch.png");
  assert.equal(json.aspect, 2);
  assert.deepEqual(json.palette, [{ hex: "#2b4a8b", share: 0.75 }, { hex: "#f4efe6", share: 0.25 }]);
  assert.deepEqual(json.notMeasured, ["type", "scaleContrast", "focal", "emptySpace", "pace", "weightOrder", "signature"]);
  assert.equal(await readFile(join(dir, "moodboard", ".gitignore"), "utf8"), "*\n");

  const second = await measureReference({ target: "moodboard/swatch.png", name: "Blue swatch", cwd: dir, browser });
  assert.deepEqual(second.notes, []);
  assert.equal(await readFile(join(dir, "moodboard", ".gitignore"), "utf8"), "*\n");
  // The folder holds what the person put there and the one .gitignore, nothing copied.
  assert.deepEqual((await readdir(join(dir, "moodboard"))).sort(), [".gitignore", "swatch.png"]);
  const md = await readLazuliMd(dir);
  assert.deepEqual(md.references, [{ name: "Blue swatch", source: "moodboard/swatch.png", kind: "moodboard", take: ["palette"], avoid: [], measured: ".lazuli/references/blue-swatch.json" }]);
  await assertNoImage(dir);
});

test("the .gitignore line names its path from the project, when the project is reached by another path than its real one and the process runs elsewhere", { skip: noBrowser }, async () => {
  const dir = await project();
  // A link to the project stands in for a short (8.3) temp path: the given cwd is not the real path.
  const linked = join(await mkdtemp(join(tmpdir(), "lazuli-ref-link-")), "project");
  await symlink(dir, linked, "junction");
  assert.notEqual(process.cwd(), linked);
  const browser = await sharedBrowser();
  const r = await measureReference({ target: "moodboard/swatch.png", name: "Blue swatch", take: "palette", cwd: linked, browser });
  assert.deepEqual(r.notes, ["Wrote moodboard/.gitignore holding *, so git leaves the moodboard images out."]);
  assert.equal(await readFile(join(dir, "moodboard", ".gitignore"), "utf8"), "*\n");
});

test("an image outside the moodboard folder exits 2 with the line, and writes nothing", async () => {
  const dir = await project();
  const r = run(dir, "outside.png", "--name", "Outside");
  assert.equal(r.status, 2, r.stderr);
  assert.equal(r.stderr.trim(), "outside.png is not inside the moodboard folder moodboard; only images there are read.");
  assert.equal(r.stdout, "");
  assert.equal((await readLazuliMd(dir)).references.length, 0);
  assert.deepEqual(await readdir(dir).then((n) => n.includes(".lazuli")), false);
});

test("an image type other than PNG, JPEG or WebP, a checkout URL and an unknown Take word exit 2", async () => {
  const dir = await project();
  await writeFile(join(dir, "moodboard", "old.gif"), Buffer.from("GIF89a\x01\x00\x01\x00", "latin1"));
  let r = run(dir, "moodboard/old.gif", "--name", "Old");
  assert.equal(r.status, 2, r.stderr);
  assert.equal(r.stderr.trim(), "moodboard/old.gif is not a PNG, JPEG or WebP image; only those are read.");
  r = run(dir, "https://shop.example.com/checkout", "--name", "Shop");
  assert.equal(r.status, 2, r.stderr);
  assert.equal(r.stderr.trim(), "measure-reference does not open https://shop.example.com/checkout: it is a checkout or payment page of a site that is not local.");
  r = run(dir, "page.html", "--name", "Page", "--take", "type,mood");
  assert.equal(r.status, 2, r.stderr);
  assert.equal(r.stderr.split("\n")[0], '--take "mood" is not one of palette, type, rhythm, composition, weight.');
  assert.equal((await readLazuliMd(dir)).references.length, 0);
});

test("the gallery policy names each gallery's access with its source and the date it was read", async () => {
  const { parse } = await import("yaml");
  const policy = parse(await readFile(fileURLToPath(new URL("../policy/galleries.yaml", import.meta.url)), "utf8"), { schema: "core" });
  assert.deepEqual(Object.keys(policy.galleries), ["awwwards", "land-book", "godly"]);
  assert.deepEqual(Object.values(policy.galleries).map((g) => g.automated), ["forbidden", "listing-only", "forbidden"]);
  for (const g of Object.values(policy.galleries)) {
    for (const part of [g.robots, g.terms]) {
      assert.ok(/^https:\/\//.test(part.source) || part.source === "to verify", g.name);
      assert.ok(["2026-12-01", "to verify"].includes(String(part.read)), g.name);
    }
  }
});

test("--kind gallery writes a gallery entry for a page; an image or a gallery's own page exits 2", { skip: noBrowser }, async () => {
  const dir = await project();
  const browser = await sharedBrowser();
  await measureReference({ target: "page.html", name: "Listed bakery", kind: "gallery", widths: [390], cwd: dir, browser });
  assert.deepEqual((await readLazuliMd(dir)).references.map((r) => [r.name, r.kind]), [["Listed bakery", "gallery"]]);
  assert.equal(JSON.parse(await readFile(join(dir, ".lazuli", "references", "listed-bakery.json"), "utf8")).kind, "gallery");
  let r = run(dir, "moodboard/swatch.png", "--name", "Swatch", "--kind", "gallery");
  assert.equal(r.status, 2, r.stderr);
  assert.equal(r.stderr.trim(), "--kind gallery reads a site, not an image.");
  r = run(dir, "page.html", "--name", "Page", "--kind", "blog");
  assert.equal(r.status, 2, r.stderr);
  assert.equal(r.stderr.trim(), "--kind must be site or gallery.");
});

test("a page on a gallery's host is refused for any kind, before any browser opens", async () => {
  const dir = await project();
  for (const [url, gallery] of [["https://www.awwwards.com/sites/some-site", "Awwwards"], ["https://land-book.com/websites/some-site", "Land-book"], ["https://godly.website/website/some-site", "Godly"]]) {
    for (const extra of [[], ["--kind", "gallery"]]) {
      const r = run(dir, url, "--name", "Listed", ...extra);
      assert.equal(r.status, 2, r.stderr);
      assert.equal(r.stderr.trim(), `${url} is a page of ${gallery}; a gallery page itself is never measured. Measure the original site it lists, with --kind gallery.`);
    }
  }
  assert.equal((await readLazuliMd(dir)).references.length, 0);
});

test("a gallery host matches with a trailing dot and on a subdomain, never as the start of another host", async () => {
  assert.equal(await galleryOf("https://awwwards.com./sites/some-site"), "Awwwards");
  assert.equal(await galleryOf("https://www.awwwards.com./sites/some-site"), "Awwwards");
  assert.equal(await galleryOf("https://foo.awwwards.com/sites/some-site"), "Awwwards");
  assert.equal(await galleryOf("https://awwwards.com.example.org/sites/some-site"), null);
  const dir = await project();
  const r = run(dir, "https://awwwards.com./sites/some-site", "--name", "Listed");
  assert.equal(r.status, 2, r.stderr);
  assert.equal(r.stderr.trim(), "https://awwwards.com./sites/some-site is a page of Awwwards; a gallery page itself is never measured. Measure the original site it lists, with --kind gallery.");
});

test("two names that share one file name: the second exits 2 naming the first; names that differ only by spacing are one entry", { skip: noBrowser }, async () => {
  const dir = await project();
  const browser = await sharedBrowser();
  await measureReference({ target: "moodboard/swatch.png", name: "Café", cwd: dir, browser });
  await assert.rejects(measureReference({ target: "moodboard/swatch.png", name: "Caf", cwd: dir, browser }), (err) => err.code === "REFERENCE_INPUT" && err.message === 'Reference "Café" already keeps its measurements in .lazuli/references/caf.json; give this reference another --name.');
  await measureReference({ target: "moodboard/swatch.png", name: "Calm opening", cwd: dir, browser });
  await measureReference({ target: "moodboard/swatch.png", name: "calm   Opening", take: "palette", cwd: dir, browser });
  const md = await readLazuliMd(dir);
  assert.deepEqual(md.references.map((r) => [r.name, r.take]), [["Café", []], ["Calm opening", ["palette"]]]);
  assert.deepEqual((await readdir(join(dir, ".lazuli", "references"))).sort(), ["caf.json", "calm-opening.json"]);
});

test("an image reached through ../ or a link out of the moodboard exits 2; --width with an image exits 2", async (t) => {
  const dir = await project();
  let r = run(dir, "moodboard/../outside.png", "--name", "Escape");
  assert.equal(r.status, 2, r.stderr);
  assert.equal(r.stderr.trim(), "moodboard/../outside.png is not inside the moodboard folder moodboard; only images there are read.");
  r = run(dir, "moodboard/swatch.png", "--name", "Swatch", "--width", "390");
  assert.equal(r.status, 2, r.stderr);
  assert.equal(r.stderr.trim(), "--width reads a page at those widths; an image is read once, at its own size.");
  try {
    await symlink(join(dir, "outside.png"), join(dir, "moodboard", "link.png"), "file");
  } catch {
    t.skip("symbolic links cannot be created here");
    return;
  }
  r = run(dir, "moodboard/link.png", "--name", "Link");
  assert.equal(r.status, 2, r.stderr);
  assert.equal(r.stderr.trim(), "moodboard/link.png is not inside the moodboard folder moodboard; only images there are read.");
  assert.equal((await readLazuliMd(dir)).references.length, 0);
});

test("a page that tries to leave while it is measured exits 2 with the guard's reason, and writes nothing", { skip: noBrowser }, async () => {
  const dir = await project();
  await writeFile(join(dir, "leaves.html"), '<!doctype html><html lang="en"><title>Leaves</title><h1>Leaves</h1><script>addEventListener("load", () => setTimeout(() => { location.href = "https://example.com/"; }, 50));</script>');
  const url = pathToFileURL(join(dir, "leaves.html")).href;
  await assert.rejects(
    measureReference({ target: "leaves.html", name: "Leaves", widths: [390], cwd: dir, browser: await sharedBrowser() }),
    (err) => err.code === "REFERENCE_INPUT" && err.message === `measure-reference stopped at ${url}: it leaves the local app for a site that is not local (https://example.com).`,
  );
  assert.equal((await readLazuliMd(dir)).references.length, 0);
});
