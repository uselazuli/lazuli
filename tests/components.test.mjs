// The piece contract: every real piece manifest, the loader's refusals on synthetic manifests, and the
// token, color and font limits of piece CSS. No browser.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { KIT_RULES_DIR, loadKit } from "../src/rules/load.mjs";
import { parseHypotheses } from "../src/rules/hypotheses.mjs";
import { install } from "../src/commands/install.mjs";
import { KIT_COMPONENTS_DIR, colorLiterals, fontNames, inlineStyles, isOneSection, loadPieces, pieceTokens } from "../src/components/load.mjs";

// install writes its record under LAZULI_HOME: never the real home folder in a test.
process.env.LAZULI_HOME = await mkdtemp(join(tmpdir(), "lazuli-home-"));
const testHome = process.env.LAZULI_HOME;
after(() => rm(testHome, { recursive: true, force: true }));

const FIXTURES = fileURLToPath(new URL("./fixtures/components-loader/", import.meta.url));
const { rules } = await loadKit({ dirs: [KIT_RULES_DIR] });
const byId = new Map(rules.map((r) => [r.id, r]));
const real = await loadPieces({ rules });
const load = (name) => loadPieces({ dir: join(FIXTURES, name), rules });

test("every real piece manifest loads with no problem", () => {
  assert.deepEqual(real.problems, []);
});

test("every default of a real piece is a value its CSS sets, with a source", () => {
  for (const p of real.pieces) {
    for (const [key, d] of Object.entries(p.defaults)) {
      assert.ok(p.css.includes(String(d.value)), `${p.id}: defaults ${key} ${d.value} is not in ${p.id}.css`);
      assert.ok(d.source === "(our claim)" || /^(TR1|TR2|TC3): /.test(d.source), `${p.id}: defaults ${key} source ${d.source}`);
    }
  }
  const t = real.pieces.find((p) => p.id === "testimonial");
  assert.deepEqual(Object.fromEntries(Object.entries(t.defaults).map(([k, d]) => [k, d.value])), { "quote-measure": "30em", "typical-measure": "60ch", "quote-line-height": 1.45, "text-line-height": 1.5 });
});

test("the sample manifest loads", async () => {
  const { pieces, problems } = await load("good");
  assert.deepEqual(problems, []);
  assert.equal(pieces.length, 1);
  const [p] = pieces;
  assert.equal(p.id, "sample");
  assert.equal(p.name, "Sample");
  assert.equal(p.hypothesis, "CH1");
  assert.deepEqual(p.rules, ["UR1", "UR3", "RV2"]);
  assert.deepEqual(p.tokens, ["ink", "paper", "action", "action-ink", "font-display", "font-text"]);
  assert.deepEqual(p.slots, ["headline", "lede", "action-label", "action-href"]);
  assert.deepEqual(p.defaults, { "scale-ratio": { value: 1.333, source: "(our claim)" } });
  assert.deepEqual(p.expected, { fail: [], hint: [{ rule: "UR2", reason: "the sample has no empty space to shape" }] });
  assert.equal(p.dir, join(FIXTURES, "good", "sample"));
  assert.match(p.html, /^<section data-piece="sample"/);
  assert.match(p.css, /var\(--lz-paper\)/);
  const [standoff, bleed] = p.variants;
  assert.deepEqual({ ...standoff, css: undefined }, {
    id: "sample-standoff",
    breaks: "UR3",
    effect: byId.get("UR3").break_effect,
    effectSource: "rule",
    check: "check-design on the page (UR3 at level break), plus a separate reviewer",
    measured_by: ["UR3"],
    css: undefined,
    html: null,
  });
  assert.match(standoff.css, /\.sample__lede/);
  assert.equal(bleed.effect, "The headline runs past the edge and the page shouts one fact.");
  assert.equal(bleed.effectSource, "piece");
  assert.deepEqual(bleed.measured_by, ["CR7", "CR8"]);
  assert.match(bleed.html, /sample--bleed/);
});

const REFUSALS = {
  "unknown-rule-in-rules": "sample: unknown rule ZZ9 in rules",
  "unknown-rule-in-breaks": "sample: unknown rule ZZ9 in breaks",
  "unknown-rule-in-measured-by": "sample: unknown rule ZZ9 in measured_by",
  "unknown-rule-in-hint": "sample: unknown rule ZZ9 in expected.hint",
  "breaks-a-norm": "sample: variant sample-dim breaks RV2, a norm; a norm is never broken",
  "default-without-source": "sample: defaults scale-ratio has no source",
  "expected-fail": "sample: expected.fail must stay empty",
  "hint-without-reason": "sample: expected.hint needs a rule and a reason in each entry",
  "missing-html": "sample: missing sample.html",
  "missing-css": "sample: missing sample.css",
  "missing-variant-css": "sample: missing variants/sample-standoff.css",
  "markup-two-sections": 'sample: sample.html is not one <section data-piece="sample">',
  "markup-other-piece": 'sample: sample.html is not one <section data-piece="sample">',
  "measured-by-other-rule": "sample: variant sample-standoff names UR1 in measured_by, but UR1 does not measure the broken rule UR3",
  "variant-html-not-one-section": 'sample: variants/sample-standoff.html is not one <section data-piece="sample">',
  "default-without-value": "sample: defaults scale-ratio has no value",
  "hint-lists-long-text": "sample: expected.hint lists CR7, but a default piece must hold longer text",
  "effect-with-single-quote": "sample: variant sample-standoff has a single quote in its effect; add prints it inside single quotes, so write it without one",
  "check-with-single-quote": "sample: variant sample-standoff has a single quote in its check; add prints it inside single quotes, so write it without one",
  "inherited-effect-with-single-quote": "sample: variant sample-standoff takes the break_effect of TC1, which holds a single quote; write an effect for the variant in piece.yaml without one",
};

for (const [name, line] of Object.entries(REFUSALS)) {
  test(`the loader refuses ${name} and names it`, async () => {
    const { pieces, problems } = await load(name);
    assert.deepEqual(pieces, []);
    assert.deepEqual(problems, [line]);
  });
}

test("a measured_by rule that lists the broken move in declared_by is accepted", async () => {
  const { pieces, problems } = await load("good");
  assert.deepEqual(problems, []);
  const bleed = pieces[0].variants.find((v) => v.id === "sample-bleed");
  assert.equal(bleed.breaks, "UC1");
  assert.deepEqual(bleed.measured_by, ["CR7", "CR8"]);
  for (const id of bleed.measured_by) {
    assert.ok(byId.get(id).measure, id);
    assert.notEqual(id, bleed.breaks);
    assert.ok(byId.get(id).declared_by.includes("UC1"), id);
  }
});

test("the markup may quote data-piece with single quotes", () => {
  assert.equal(isOneSection("<section data-piece='sample'><p>x</p></section>", "sample"), true);
  assert.equal(isOneSection(`<section data-piece='sample"><p>x</p></section>`, "sample"), false);
});

test("every hypothesis of a manifest has a row in components/HYPOTHESES.md", async () => {
  const rows = parseHypotheses(await readFile(join(KIT_COMPONENTS_DIR, "HYPOTHESES.md"), "utf8"), { idRe: /^CH\d{1,3}$/ });
  assert.deepEqual([...rows.keys()], ["CH1", "CH2", "CH3", "CH4", "CH5", "CH6"]);
  for (const row of rows.values()) assert.equal(row.limit, "none: an effect is validated by people, never by a measurer", row.id);
  for (const p of real.pieces) assert.ok(rows.has(p.hypothesis), `${p.id}: ${p.hypothesis}`);
});

const TOKENS = ["--lz-ink", "--lz-paper", "--lz-action", "--lz-action-ink", "--lz-accent", "--lz-font-display", "--lz-font-text"];

test("components/tokens.css names the seven tokens with no value", async () => {
  const text = await readFile(join(KIT_COMPONENTS_DIR, "tokens.css"), "utf8");
  assert.deepEqual([...new Set(text.match(/--lz-[a-z-]+/g))].sort(), [...TOKENS].sort());
  assert.equal(text.replace(/\/\*[\s\S]*?\*\//g, "").trim(), "", "only a comment");
});

test("every token a piece reads is in components/tokens.css", () => {
  assert.deepEqual(pieceTokens(".a { color: var(--lz-ink); background: var( --lz-paper , x); } /* var(--lz-gone) */"), ["--lz-ink", "--lz-paper"]);
  for (const p of real.pieces) {
    const css = [p.css, ...p.variants.map((v) => v.css)].join("\n");
    assert.deepEqual(pieceTokens(css).filter((t) => !TOKENS.includes(t)), [], p.id);
  }
});

test("piece CSS holds no color literal and no font name", () => {
  const bad = `.a { color: #1a2B3c; background: rgb(0 0 0); border-color: hsl(0 0% 0%); outline-color: oklch(50% 0 0);
    fill: lab(50 0 0); stroke: lch(50 0 0); caret-color: color(srgb 0 0 0); text-decoration-color: Red;
    box-shadow: 0 0 0 1px color-mix(in srgb, navy 50%, var(--lz-ink)); }
    .b { color: var(--lz-ink, #000); background: var(--lz-paper, black); }
    .c { color: var(--lz-ink); &:hover { color: tomato; } @media (min-width: 40em) { border-color: #abc; } }
    .d { color: maroon; &:hover { color: var(--lz-ink); } }`;
  assert.deepEqual(colorLiterals(bad).sort(), [
    "#1a2B3c", "rgb(", "hsl(", "oklch(", "lab(", "lch(", "color(", "Red", "navy",
    "var(--lz-ink, #000)", "var(--lz-paper, black)", "tomato", "#abc", "maroon",
  ].sort());
  const good = `#main .a:hover { color: var(--lz-ink); background: transparent; border-color: currentColor;
    box-shadow: 0 0 0 1px color-mix(in oklch, var(--lz-action) 40%, transparent); grid-area: header; content: "red";
    &:not(.navy) { color: var(--lz-ink) !important; } }`;
  assert.deepEqual(colorLiterals(good), []);
  assert.deepEqual(fontNames(`.a { font-family: "Inter", sans-serif; } .b { font: 700 1rem/1.2 Georgia, serif; } .c { font-family: var(--lz-font-text, serif); }
    .d { font-family: Georgia; & b { font-family: var(--lz-font-text); } } .e { color: var(--lz-ink); & i { font-family: Arial; } }`), [
    '"Inter", sans-serif',
    "700 1rem/1.2 Georgia, serif",
    "var(--lz-font-text, serif)",
    "Georgia",
    "Arial",
  ]);
  assert.deepEqual(fontNames(`.a { font-family: var(--lz-font-display); } .b { font: 700 2rem/1.1 var(--lz-font-text); } .c { font: inherit; }
    .d { font-family: var(--lz-font-text) !important; }`), []);
  const markup = `<section data-piece="x"><p style="color: #c00; font-family: 'Inter'">a</p><i style='background: var(--lz-paper)'>b</i></section>`;
  assert.deepEqual(colorLiterals(inlineStyles(markup)), ["#c00"]);
  assert.deepEqual(fontNames(inlineStyles(markup)), ["'Inter'"]);
  for (const p of real.pieces) {
    const files = [
      [`${p.id}.css`, p.css],
      [`${p.id}.html`, inlineStyles(p.html)],
      ...p.variants.flatMap((v) => [[`variants/${v.id}.css`, v.css], [`variants/${v.id}.html`, inlineStyles(v.html ?? "")]]),
    ];
    for (const [name, css] of files) {
      assert.deepEqual(colorLiterals(css), [], `${p.id} ${name}`);
      assert.deepEqual(fontNames(css), [], `${p.id} ${name}`);
    }
  }
});

test("no variant breaks a norm", () => {
  for (const p of real.pieces) {
    for (const v of p.variants) assert.notEqual(byId.get(v.breaks).origin, "norm", `${p.id} ${v.id}`);
  }
});

test("install copies components", async () => {
  const target = await mkdtemp(join(tmpdir(), "lazuli-comp-"));
  const done = await install({ target });
  const dest = join(target, "lazuli", "components");
  assert.ok(done.includes(dest));
  for (const f of ["README.md", "HYPOTHESES.md", "tokens.css"]) assert.ok((await stat(join(dest, f))).isFile(), f);
});

test("build-component-fixtures --check exits 0", async () => {
  const { spawnSync } = await import("node:child_process");
  const script = fileURLToPath(new URL("../scripts/build-component-fixtures.mjs", import.meta.url));
  const r = spawnSync(process.execPath, [script, "--check"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
});
