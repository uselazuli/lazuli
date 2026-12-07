// Every element family on its fixture page (tests/fixtures/elements/<family>.html, preset Swiss): one check-design
// at 1440 with no fail and only hints its members list, and a render test of each element (no console error, the
// root visible at rest). The same harness runs on the synthetic sample element (tests/fixtures/elements-sample),
// so it is proven before the catalog holds any element.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import "./helpers/home.mjs";
import { checkDesign } from "../src/commands/check-design.mjs";
import { KIT_RULES_DIR, loadKit } from "../src/rules/load.mjs";
import { FAMILIES, loadElements, unlistedHints } from "../src/components/load.mjs";
import { ELEMENT_FIXTURE_DIR, SAMPLE_ELEMENTS_DIR, SAMPLE_FIXTURE_DIR, buildFamilyPages } from "../scripts/build-element-fixtures.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

const SCRIPT = fileURLToPath(new URL("../scripts/build-element-fixtures.mjs", import.meta.url));
const kit = await loadKit({ dirs: [KIT_RULES_DIR] });
const ALL_AREAS = kit.areas.map((a) => a.area);
const real = await loadElements({ rules: kit.rules });
const sample = await loadElements({ dir: SAMPLE_ELEMENTS_DIR, rules: kit.rules });
const outDir = await mkdtemp(join(tmpdir(), "lazuli-elements-"));
let runs = 0;

const familiesOf = (elements) => FAMILIES.filter((f) => elements.some((e) => e.family === f));
const at = (findings, level) => findings.filter((f) => f.level === level).map((f) => `${f.ruleId} at ${f.width}: ${f.message}`);

test("the real elements and the sample load", () => {
  assert.deepEqual(real.problems, []);
  assert.deepEqual(sample.problems, []);
  assert.deepEqual(familiesOf(sample.elements), ["actions"]);
});

test("the fixture folders hold one page per family that has elements, and no other page", async () => {
  for (const [dir, elements] of [[ELEMENT_FIXTURE_DIR, real.elements], [SAMPLE_FIXTURE_DIR, sample.elements]]) {
    const pages = (await readdir(dir)).filter((f) => f.endsWith(".html")).sort();
    assert.deepEqual(pages, familiesOf(elements).map((f) => `${f}.html`).sort(), dir);
  }
});

// The harness of one fixture folder: per family page one check-design at 1440, per element a render.
function harness(label, dir, elements) {
  for (const family of familiesOf(elements)) {
    const members = elements.filter((e) => e.family === family);
    const file = `${family}.html`;
    const allowed = [...new Set(members.flatMap((e) => e.expected.hint.map((h) => h.rule)))].sort();
    // The motion area runs when a member moves, reduced motion included. A family that does not move leaves out only
    // the motion area: the content area stays, since CR7 and CR8 (longer text) must be measured on every member.
    const areas = members.some((e) => e.motion) ? ALL_AREAS : ALL_AREAS.filter((a) => a !== "motion");

    test(`${label}${file}: no fail at 1440 and only hints its members list (${allowed.join(", ") || "none"})`, { skip: noBrowser, timeout: 600000 }, async () => {
      runs += 1;
      const r = await checkDesign({ target: join(dir, file), cwd: dir, widths: [1440], browser: await sharedBrowser(), areas, sheets: false, out: join(outDir, `report-${runs}.json`) });
      assert.deepEqual(at(r.findings, "fail"), [], file);
      assert.deepEqual(r.uncheckedNorms, [], file);
      // MR6 times frames on the machine that runs the check and under its load, so its hint here says how busy the
      // runner was, not how the family is built; its reading is tested on its own pages in measure-motion.
      assert.deepEqual([...new Set(unlistedHints(r.findings, members.flatMap((e) => e.expected.hint)).map((f) => f.ruleId))].filter((id) => id !== "MR6"), [], `${file}: ${at(r.findings, "hint").join("\n")}`);
    });

    test(`${label}${file}: each element renders with no console error and its root visible at rest`, { skip: noBrowser, timeout: 120000 }, async () => {
      const context = await (await sharedBrowser()).newContext({ viewport: { width: 1440, height: 900 } });
      try {
        const page = await context.newPage();
        const errors = [];
        page.on("pageerror", (e) => errors.push(e.message));
        page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
        await page.goto(pathToFileURL(join(dir, file)).href, { waitUntil: "load" });
        for (const e of members) {
          const seen = await page.evaluate((id) => {
            const roots = [...document.querySelectorAll(`[data-element="${id}"]`)];
            return roots.map((el) => {
              const box = el.getBoundingClientRect();
              return el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && box.width > 0 && box.height > 0;
            });
          }, e.id);
          assert.ok(seen.length > 0, `${file}: no [data-element="${e.id}"]`);
          assert.ok(seen.every(Boolean), `${file}: [data-element="${e.id}"] is hidden at rest`);
        }
        assert.deepEqual(errors, [], file);
      } finally {
        await context.close();
      }
    });
  }
}

harness("", ELEMENT_FIXTURE_DIR, real.elements);
harness("sample ", SAMPLE_FIXTURE_DIR, sample.elements);

test("a family page holds every member in its default form, the runtime and the scripts of scripted members", async () => {
  const pages = await buildFamilyPages({ elementsDir: SAMPLE_ELEMENTS_DIR, fixtureDir: SAMPLE_FIXTURE_DIR });
  assert.deepEqual(pages.map((p) => p.file), ["actions.html"]);
  const text = pages[0].text;
  assert.match(text, /<button type="button" class="sample" data-element="sample" data-form="solid" data-size="m">Book a repair slot<\/button>/);
  assert.match(text, /window\.lazuliMotion = Object\.freeze/);
  assert.ok(text.indexOf("window.lazuliMotion = Object.freeze") < text.indexOf("window.lazuliMotion.prefersStill()"), "the runtime comes before the element script");
  // Swiss tokens: straight shape, the regular control height.
  assert.match(text, /--lz-radius-m: 0rem;/);
  assert.match(text, /--lz-control-h: 44px;/);
});

test("build-element-fixtures --check exits 0, and 1 when a page differs or a stale page is left", async () => {
  const fresh = spawnSync(process.execPath, [SCRIPT, "--check"], { encoding: "utf8" });
  assert.equal(fresh.status, 0, fresh.stdout + fresh.stderr);
  const copy = await mkdtemp(join(tmpdir(), "lazuli-element-fixtures-"));
  try {
    await cp(SAMPLE_FIXTURE_DIR, copy, { recursive: true });
    const args = [SCRIPT, "--check", "--elements", SAMPLE_ELEMENTS_DIR, "--fixtures", copy];
    assert.equal(spawnSync(process.execPath, args, { encoding: "utf8" }).status, 0);
    await writeFile(join(copy, "actions.html"), (await readFile(join(copy, "actions.html"), "utf8")).replace("Book a repair slot", "Book"));
    const changed = spawnSync(process.execPath, args, { encoding: "utf8" });
    assert.equal(changed.status, 1);
    assert.match(changed.stderr, /actions\.html/);
    await cp(join(SAMPLE_FIXTURE_DIR, "actions.html"), join(copy, "actions.html"));
    await writeFile(join(copy, "media.html"), "<!doctype html>\n");
    const stale = spawnSync(process.execPath, args, { encoding: "utf8" });
    assert.equal(stale.status, 1);
    assert.match(stale.stderr, /media\.html/);
  } finally {
    await rm(copy, { recursive: true, force: true });
  }
});

test("clean up the reports", async () => {
  await rm(outDir, { recursive: true, force: true });
});

// The inputs share one well (frame, writing line, hover, focus, invalid, disabled, read-only, the cut fallback), copied
// into each field's CSS so each element stays self-contained. The copies must not drift: every core rule of
// text-field.css is in each other field, the same once the element id is the same (the textarea takes the medium
// radius on purpose). The root's width is each field's own.
const WELL_FIELDS = ["textarea", "search-field", "password-field", "number-field", "select", "combobox", "tag-input", "date-field", "color-field", "prompt-field"];
const CORE = [
  "", "[data-size=\"s\"]", "[data-size=\"l\"]", " [data-part=\"label\"]", " [data-part=\"box\"]", " [data-part=\"box\"]::after",
  ":dir(rtl) [data-part=\"box\"]::after", " [data-part=\"input\"]", " [data-part=\"input\"]::placeholder",
];
function cssRules(css, id) {
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = new Map();
  for (const m of bare.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = m[1].trim().replace(/\s+/g, " ").replaceAll(`[data-element="${id}"]`, "[data-element=X]");
    const body = m[2].split(";").map((d) => d.trim().replace(/\s+/g, " ")).filter(Boolean);
    rules.set(selector, [...(rules.get(selector) ?? []), ...body]);
  }
  return rules;
}
test("the shared well of the input fields is the same in every field's CSS", async () => {
  const read = async (id) => cssRules(await readFile(new URL(`../components/elements/${id}/${id}.css`, import.meta.url), "utf8"), id);
  const source = await read("text-field");
  // The core: the root and the parts named above, and every state rule of the well (hover, focus, invalid, disabled,
  // read-only and the cut fallback), all of which select the box, the input or the label. The reduced-motion list
  // names each field's own moving parts, so it is left out.
  const core = [...source.keys()].filter((s) => source.get(s).join() !== "transition: none !important").filter(
    (s) => CORE.some((c) => s === `[data-element=X]${c}`) || (/^\[data-element=X\](:has\([^)]*\))? \[data-part="(box|input)"\]/.test(s) && !s.includes("[data-form=")) || s.startsWith("[data-element=X]:has([data-part=\"input\"]:disabled) [data-part=\"label\"]"),
  );
  assert.ok(core.length >= 18, `the core holds ${core.length} rules`);
  // Hover never out-ranks invalid: the hover rule skips a box whose input is invalid (the code cells too).
  const hoverSkipsInvalid = (rules) => [...rules.keys()].some((s) => s.includes('[data-part="box"]:hover') && s.includes(':not(:has(> [aria-invalid="true"]))'));
  assert.ok(hoverSkipsInvalid(source), "text-field.css: the hover rule skips an invalid box");
  assert.ok(hoverSkipsInvalid(await read("code-input")), "code-input.css: the hover rule skips an invalid box");
  for (const id of WELL_FIELDS) {
    const field = await read(id);
    assert.ok(hoverSkipsInvalid(field), `${id}.css: the hover rule skips an invalid box`);
    for (const selector of core) {
      let want = source.get(selector);
      let got = field.get(selector);
      assert.ok(got, `${id}.css has no rule ${selector}`);
      if (selector === "[data-element=X]") [want, got] = [want, got].map((b) => b.filter((d) => !d.startsWith("max-inline-size")));
      if (id === "textarea") got = got.map((d) => d.replaceAll("--lz-radius-m", "--lz-radius-s"));
      // A field may add to a core rule further down (the textarea stretches its box); the core comes first, unchanged.
      assert.deepEqual(got.slice(0, want.length), want, `${id}.css ${selector}`);
    }
  }
});
