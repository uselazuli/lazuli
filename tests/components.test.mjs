// The piece contract: every real piece manifest, the loader's refusals on synthetic manifests, and the
// token, color and font limits of piece CSS. No browser.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { KIT_RULES_DIR, loadKit } from "../src/rules/load.mjs";
import { parseHypotheses } from "../src/rules/hypotheses.mjs";
import { install } from "../src/commands/install.mjs";
import { SECTIONS_1_1 } from "../src/commands/add.mjs";
import { AXES, kitLook } from "../src/look/load.mjs";
import { FAMILIES, KIT_COMPONENTS_DIR, colorLiterals, fontNames, inlineStyles, isOneSection, loadElements, loadPieces, lookTokenDeclarations, pieceTokens, rawLiterals, withDeps } from "../src/components/load.mjs";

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
  assert.deepEqual([...rows.keys()].slice(0, 6), ["CH1", "CH2", "CH3", "CH4", "CH5", "CH6"]);
  for (const row of rows.values()) assert.equal(row.limit, "none: an effect is validated by people, never by a measurer", row.id);
  for (const p of real.pieces) assert.ok(rows.has(p.hypothesis), `${p.id}: ${p.hypothesis}`);
});

const TOKENS = ["--lz-ink", "--lz-paper", "--lz-action", "--lz-action-ink", "--lz-accent", "--lz-font-display", "--lz-font-text", "--lz-font-code"];

// The whole contract, look tokens included, is pinned in look.test.mjs.
test("components/tokens.css names the eight Brand tokens with no value", async () => {
  const text = await readFile(join(KIT_COMPONENTS_DIR, "tokens.css"), "utf8");
  const names = new Set(text.match(/--lz-[a-z0-9-]+/g));
  for (const t of TOKENS) assert.ok(names.has(t), t);
  assert.equal(text.replace(/\/\*[\s\S]*?\*\//g, "").trim(), "", "only a comment");
});

test("every token a piece reads is in components/tokens.css and in its manifest's tokens", async () => {
  assert.deepEqual(pieceTokens(".a { color: var(--lz-ink); background: var( --lz-paper , x); } /* var(--lz-gone) */"), ["--lz-ink", "--lz-paper"]);
  const names = new Set((await readFile(join(KIT_COMPONENTS_DIR, "tokens.css"), "utf8")).match(/--lz-[a-z0-9-]+/g));
  for (const p of real.pieces) {
    const css = [p.css, ...p.variants.map((v) => v.css), ...p.layouts.map((l) => l.css)].join("\n");
    assert.deepEqual(pieceTokens(css).filter((t) => !names.has(t)), [], p.id);
    assert.deepEqual(pieceTokens(css).map((t) => t.slice("--lz-".length)).filter((t) => !p.tokens.includes(t)), [], p.id);
  }
});

// The six sections of 1.1 read the look tokens like every element and layout; Classic keeps their 1.1 values
// (classic-pin.test.mjs pins the renders).
test("the six 1.1 sections read the look tokens: no radius, shadow or duration literal, and they set no look token", () => {
  assert.deepEqual(SECTIONS_1_1.filter((id) => !real.pieces.some((p) => p.id === id)), []);
  for (const p of real.pieces.filter((x) => SECTIONS_1_1.includes(x.id))) {
    for (const [name, css] of [[`${p.id}.css`, p.css], ...p.variants.map((v) => [`variants/${v.id}.css`, v.css])]) {
      assert.deepEqual(rawLiterals(css), { radius: [], shadow: [], duration: [] }, `${p.id} ${name}`);
      assert.deepEqual(lookTokenDeclarations(css), [], `${p.id} ${name}`);
    }
  }
});

// --- Layouts -------------------------------------------------------------------------------------------

const LAYOUTS = join(FIXTURES, "layouts");
const strip = (layouts) => layouts.map(({ html, css, variantHtml, ...l }) => l);

// Loads a copy of the layouts fixture after change(sampleDir) edits it.
async function loadLayouts(change) {
  const dir = await mkdtemp(join(tmpdir(), "lazuli-layouts-"));
  try {
    await cp(LAYOUTS, dir, { recursive: true });
    if (change) await change(join(dir, "sample"), dir);
    return await loadPieces({ dir, rules });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
const edit = async (file, from, to) => {
  const text = await readFile(file, "utf8");
  assert.ok(text.includes(from), `${file} holds ${from}`);
  await writeFile(file, text.replace(from, to));
};
const SPLIT_VARIANTS = "    elements: [stamp]\n    variants: [sample-standoff]";
// Lists sample-bleed (UC1, with markup of its own) on split, whose stamp element then carries UC1; with markup,
// split ships it as layouts/split/sample-bleed.html.
const BLEED_ON_SPLIT = '<section data-piece="sample" class="sample sample--split sample--bleed">\n  <h1 class="sample__headline">{{headline}}</h1>\n</section>\n';
async function bleedOnSplit(d, dir, markup) {
  await edit(join(d, "piece.yaml"), SPLIT_VARIANTS, "    elements: [stamp]\n    variants: [sample-standoff, sample-bleed]");
  await edit(join(dir, "elements", "stamp", "element.yaml"), "rules: [AO3]", "rules: [AO3, UC1]");
  if (markup === undefined) return;
  await mkdir(join(d, "layouts", "split"));
  await writeFile(join(d, "layouts", "split", "sample-bleed.html"), markup);
}

test("a section lists its layouts, the first one being the default made of the section's own files", async () => {
  const { pieces, problems } = await loadLayouts();
  assert.deepEqual(problems, []);
  const [p] = pieces;
  assert.deepEqual(strip(p.layouts), [
    { id: "default", name: "One column", elements: [], variants: ["sample-standoff", "sample-bleed"] },
    { id: "split", name: "Split", elements: ["stamp"], variants: ["sample-standoff"] },
  ]);
  assert.equal(p.layouts[0].html, p.html);
  assert.equal(p.layouts[0].css, p.css);
  assert.match(p.layouts[1].html, /^<section data-piece="sample" class="sample sample--split">/);
  assert.match(p.layouts[1].css, /^\.sample--split \{/);
  // The default draws a variant with markup from variants/<variant>.html; split lists no variant with markup.
  assert.deepEqual(p.layouts[0].variantHtml, { "sample-bleed": p.variants.find((v) => v.id === "sample-bleed").html });
  assert.deepEqual(p.layouts[1].variantHtml, {});
});

test("a section with no layouts list has one default layout that takes every variant", async () => {
  const { pieces } = await load("good");
  const [p] = pieces;
  assert.deepEqual(strip(p.layouts), [{ id: "default", name: "Sample", elements: [], variants: ["sample-standoff", "sample-bleed"] }]);
  assert.equal(p.layouts[0].html, p.html);
  assert.equal(p.layouts[0].css, p.css);
});

test("each of the six 1.1 sections has the default layout first, made of its 1.1 files and taking every variant", () => {
  for (const p of real.pieces.filter((x) => SECTIONS_1_1.includes(x.id))) {
    assert.equal(p.layouts[0].id, "default", p.id);
    assert.deepEqual(p.layouts[0].elements, [], p.id);
    assert.deepEqual(p.layouts[0].variants, p.variants.map((v) => v.id), p.id);
    assert.equal(p.layouts[0].html, p.html, p.id);
    assert.equal(p.layouts[0].css, p.css, p.id);
  }
});

const LAYOUT_REFUSALS = {
  "a layout without its markup": [(d) => rm(join(d, "layouts", "split.html")), "sample: layout split has no layouts/split.html"],
  "a layout without its CSS": [(d) => rm(join(d, "layouts", "split.css")), "sample: layout split has no layouts/split.css"],
  "layout markup that is not one section": [
    (d) => writeFile(join(d, "layouts", "split.html"), '<div data-piece="sample"></div>\n'),
    'sample: layouts/split.html is not one <section data-piece="sample">',
  ],
  "an unknown element": [
    (d) => edit(join(d, "piece.yaml"), "elements: [stamp]", "elements: [stamp, ghost]"),
    "sample: layout split names the element ghost, which is not a loaded element",
  ],
  "an unknown variant": [
    (d) => edit(join(d, "piece.yaml"), SPLIT_VARIANTS, "    elements: [stamp]\n    variants: [sample-ghost]"),
    "sample: layout split lists the variant sample-ghost, which is not a variant of sample",
  ],
  "a variant whose broken rule the layout does not carry": [
    (d) => edit(join(d, "piece.yaml"), SPLIT_VARIANTS, "    elements: [stamp]\n    variants: [sample-standoff, sample-bleed]"),
    "sample: layout split lists the variant sample-bleed, which breaks UC1, a rule the layout does not carry (it is no rule of sample or of the elements the layout names)",
  ],
  "a variant with markup the layout does not ship": [
    (d, dir) => bleedOnSplit(d, dir),
    "sample: layout split lists the variant sample-bleed, which has its own markup (variants/sample-bleed.html), so the layout needs layouts/split/sample-bleed.html",
  ],
  "layout variant markup that is not one section": [
    (d, dir) => bleedOnSplit(d, dir, '<div data-piece="sample"></div>\n'),
    'sample: layouts/split/sample-bleed.html is not one <section data-piece="sample">',
  ],
  "a layout listed twice": [
    (d) => edit(join(d, "piece.yaml"), "  - id: split\n    name: Split", "  - id: default\n    name: Split"),
    "sample: layouts lists default twice",
  ],
  "a layout with no name": [
    (d) => edit(join(d, "piece.yaml"), "    name: Split\n", ""),
    "sample: each layout needs an id, a name, an elements list and a variants list",
  ],
  "expected on the default layout": [
    (d) => edit(join(d, "piece.yaml"), "    variants: [sample-standoff, sample-bleed]\n", "    variants: [sample-standoff, sample-bleed]\n    expected: { fail: [], hint: [] }\n"),
    "sample: layout default is the default, which keeps the section's expected",
  ],
  "a layout hint with no reason": [
    (d) => edit(join(d, "piece.yaml"), SPLIT_VARIANTS, `${SPLIT_VARIANTS}\n    expected: { fail: [], hint: [{ rule: UR3 }] }`),
    "sample: layout split expected.hint needs a rule and a reason in each entry",
  ],
  "a layout listing CR7": [
    (d) => edit(join(d, "piece.yaml"), SPLIT_VARIANTS, `${SPLIT_VARIANTS}\n    expected: { fail: [], hint: [{ rule: CR7, reason: "long text" }] }`),
    "sample: layout split expected.hint lists CR7, but a layout must hold longer text",
  ],
  "a layout listing a norm": [
    (d) => edit(join(d, "piece.yaml"), SPLIT_VARIANTS, `${SPLIT_VARIANTS}
    expected: { fail: [], hint: [{ rule: AP1, reason: "a norm" }] }`),
    "sample: layout split expected.hint lists AP1, a norm; a layout never lists a norm",
  ],
  "a section hint scoped to a width the kit does not check": [
    (d) => edit(join(d, "piece.yaml"), 'reason: "the sample has no empty space to shape" }', 'reason: "the sample has no empty space to shape", widths: [390, 500] }'),
    "sample: expected.hint UR2 names the width 500 in widths; the kit checks 1440, 768 and 390",
  ],
  "a section hint scoped to no width": [
    (d) => edit(join(d, "piece.yaml"), 'reason: "the sample has no empty space to shape" }', 'reason: "the sample has no empty space to shape", widths: [] }'),
    "sample: expected.hint UR2 has an empty widths list; leave widths out for a hint at every width",
  ],
  "a layout hint scoped to a width the kit does not check": [
    (d) => edit(join(d, "piece.yaml"), SPLIT_VARIANTS, `${SPLIT_VARIANTS}\n    expected: { fail: [], hint: [{ rule: UR3, reason: "a plate", widths: [1024] }] }`),
    "sample: layout split expected.hint UR3 names the width 1024 in widths; the kit checks 1440, 768 and 390",
  ],
  "a layout hint on CR8 scoped to a width": [
    (d) => edit(join(d, "piece.yaml"), SPLIT_VARIANTS, `${SPLIT_VARIANTS}\n    expected: { fail: [], hint: [{ rule: CR8, reason: "long text", widths: [390] }] }`),
    "sample: layout split expected.hint lists CR8, but a layout must hold longer text",
  ],
  "a layout hint on a norm scoped to a width": [
    (d) => edit(join(d, "piece.yaml"), SPLIT_VARIANTS, `${SPLIT_VARIANTS}\n    expected: { fail: [], hint: [{ rule: AP1, reason: "a norm", widths: [390] }] }`),
    "sample: layout split expected.hint lists AP1, a norm; a layout never lists a norm",
  ],
  "an empty layouts list": [
    (d) => edit(join(d, "piece.yaml"), "layouts:\n  - id: default", "layouts: []\nunused:\n  - id: default"),
    "sample: layouts must list at least one layout, the default first",
  ],
};

for (const [name, [change, line]] of Object.entries(LAYOUT_REFUSALS)) {
  test(`the loader refuses ${name} and names it`, async () => {
    const { pieces, problems } = await loadLayouts(change);
    assert.deepEqual(pieces, []);
    assert.deepEqual(problems, [line]);
  });
}

test("a variant whose broken rule an element of the layout carries, with the layout's markup for it, is accepted", async () => {
  const { pieces, problems } = await loadLayouts((d, dir) => bleedOnSplit(d, dir, BLEED_ON_SPLIT));
  assert.deepEqual(problems, []);
  assert.deepEqual(pieces[0].layouts[1].variants, ["sample-standoff", "sample-bleed"]);
  assert.deepEqual(pieces[0].layouts[1].variantHtml, { "sample-bleed": BLEED_ON_SPLIT });
});

test("a layout other than the default keeps the hints it lists under its own expected", async () => {
  const hint = { rule: "UR3", reason: "the stamp and its plate share one box" };
  const { pieces, problems } = await loadLayouts((d) =>
    edit(join(d, "piece.yaml"), SPLIT_VARIANTS, `${SPLIT_VARIANTS}\n    expected: { fail: [], hint: [{ rule: UR3, reason: "${hint.reason}" }] }`),
  );
  assert.deepEqual(problems, []);
  assert.deepEqual(pieces[0].layouts[1].expected, { fail: [], hint: [hint] });
  assert.equal(pieces[0].layouts[0].expected, undefined);
});

test("a section hint and a layout hint keep the widths they are scoped to", async () => {
  const { pieces, problems } = await loadLayouts(async (d) => {
    await edit(join(d, "piece.yaml"), 'reason: "the sample has no empty space to shape" }', 'reason: "the sample has no empty space to shape", widths: [390] }');
    await edit(join(d, "piece.yaml"), SPLIT_VARIANTS, `${SPLIT_VARIANTS}\n    expected: { fail: [], hint: [{ rule: UR3, reason: "a plate", widths: [768, 390] }] }`);
  });
  assert.deepEqual(problems, []);
  assert.deepEqual(pieces[0].expected.hint, [{ rule: "UR2", reason: "the sample has no empty space to shape", widths: [390] }]);
  assert.deepEqual(pieces[0].layouts[1].expected.hint, [{ rule: "UR3", reason: "a plate", widths: [768, 390] }]);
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

// --- Elements ------------------------------------------------------------------------------------------

const realElements = await loadElements({ rules });
const loadEl = (name) => loadElements({ dir: join(FIXTURES, name), rules });

test("every real element manifest loads with no problem", () => {
  assert.deepEqual(realElements.problems, []);
});

test("the pieces loader leaves the elements folder to loadElements", async () => {
  const { pieces, problems } = await load("good");
  assert.deepEqual(problems, []);
  assert.deepEqual(pieces.map((p) => p.id), ["sample"]);
});

test("the families are the twelve of the catalog, in its order", () => {
  assert.deepEqual(FAMILIES, ["actions", "inputs", "selection", "display", "feedback", "overlays", "navigation", "data", "media", "kinetic-text", "surfaces", "ai"]);
});

test("the sample element loads", async () => {
  const { elements, problems } = await loadEl("good/elements");
  assert.deepEqual(problems, []);
  assert.equal(elements.length, 1);
  const [e] = elements;
  const dir = join(FIXTURES, "good", "elements", "sample");
  assert.deepEqual({ ...e, html: undefined, css: undefined, js: undefined, variants: undefined }, {
    kind: "element",
    id: "sample",
    name: "Sample",
    family: "actions",
    rules: ["AO3", "RV2"],
    tokens: ["ink", "action","action-ink", "font-text", "radius-m", "border-w", "control-h", "space", "dur-1", "ease-out"],
    slots: ["label"],
    forms: [{ id: "solid", html: null }, { id: "quiet", html: null }],
    sizes: ["s", "m", "l"],
    states: ["default", "hover", "focus-visible", "pressed", "disabled"],
    script: true,
    motion: true,
    expected: {
      fail: [],
      hint: ["UR1", "UR2"].map((rule) => ({ rule, reason: `${rule} is not a sample rule; it reads the first view of a fixture page that holds only this family` })),
    },
    uses: [],
    variants: undefined,
    dir,
    html: undefined,
    css: undefined,
    js: undefined,
  });
  assert.match(e.html, /^<button type="button" class="sample" data-element="sample" data-form="solid"/);
  assert.match(e.css, /\[data-form="quiet"\]/);
  assert.match(e.js, /window\.lazuliMotion\.prefersStill\(\)/);
  assert.deepEqual(e.variants.map((v) => ({ ...v, css: undefined })), [{
    id: "sample-standoff",
    breaks: "UR3",
    effect: byId.get("UR3").break_effect,
    effectSource: "rule",
    check: "check-design on the page (UR3 at level break), plus a separate reviewer",
    measured_by: ["UR3"],
    css: undefined,
    html: null,
  }]);
  assert.match(e.variants[0].css, /margin-inline-start/);
});

test("a form with its own markup carries that markup", async () => {
  const dir = await mkdtemp(join(tmpdir(), "lazuli-elements-"));
  try {
    await cp(join(FIXTURES, "good", "elements"), dir, { recursive: true });
    await mkdir(join(dir, "sample", "forms"));
    const quiet = '<a class="sample" data-element="sample" data-form="quiet" href="{{href}}">{{label}}</a>\n';
    await writeFile(join(dir, "sample", "forms", "quiet.html"), quiet);
    const { elements, problems } = await loadElements({ dir, rules });
    assert.deepEqual(problems, []);
    assert.deepEqual(elements[0].forms, [{ id: "solid", html: null }, { id: "quiet", html: quiet }]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

const ELEMENT_REFUSALS = {
  "element-kind-not-element": "sample: kind must be element",
  "element-unknown-family": "sample: unknown family widgets; the families are actions, inputs, selection, display, feedback, overlays, navigation, data, media, kinetic-text, surfaces, ai",
  "element-markup-two-roots": 'sample: sample.html is not one root with data-element="sample"',
  "element-markup-other-element": 'sample: sample.html is not one root with data-element="sample"',
  "element-form-without-hook": 'sample: form ghost has no [data-form="ghost"] hook in sample.css and no forms/ghost.html',
  "element-form-html-not-one-root": 'sample: forms/quiet.html is not one root with data-element="sample"',
  "element-motion-without-reduced-motion": "sample: motion is true and sample.css has a transition or animation, but no prefers-reduced-motion block",
  "element-moves-without-motion": "sample: sample.css has a transition or animation, so motion must be true",
  "element-script-without-js": "sample: script is true, but there is no sample.js",
  "element-js-without-script": "sample: there is a sample.js, so script must be true",
  "element-unknown-rule": "sample: unknown rule ZZ9 in rules",
  "element-breaks-a-norm": "sample: variant sample-standoff breaks RV2, a norm; a norm is never broken",
  "element-hint-lists-long-text": "sample: expected.hint lists CR7, but a default element must hold longer text",
  "element-expected-fail": "sample: expected.fail must stay empty",
  "element-has-effect": "sample: an element names no effect and no hypothesis; those belong to sections",
  "element-bad-sizes": "sample: sizes holds only s, m and l, with m among them",
  "element-no-forms": "sample: forms must list at least one form name, the default first",
  "element-script-not-bool": "sample: script must be true or false",
  "element-missing-html": "sample: missing sample.html",
  "element-missing-css": "sample: missing sample.css",
};

for (const [name, line] of Object.entries(ELEMENT_REFUSALS)) {
  test(`the element loader refuses ${name} and names it`, async () => {
    const { elements, problems } = await loadEl(name);
    assert.deepEqual(elements, []);
    assert.deepEqual(problems, [line]);
  });
}

// The sample element with its UR2 hint scoped to the widths given (YAML flow text).
async function loadElScoped(widths) {
  const dir = await mkdtemp(join(tmpdir(), "lazuli-elements-"));
  try {
    await cp(join(FIXTURES, "good", "elements"), dir, { recursive: true });
    await edit(join(dir, "sample", "element.yaml"), 'only this family" }\nvariants:', `only this family", widths: ${widths} }\nvariants:`);
    return await loadElements({ dir, rules });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test("an element hint keeps the widths it is scoped to, and the loader refuses an unchecked width or an empty list", async () => {
  const good = await loadElScoped("[390]");
  assert.deepEqual(good.problems, []);
  assert.deepEqual(good.elements[0].expected.hint[1].widths, [390]);
  assert.equal("widths" in good.elements[0].expected.hint[0], false);
  const odd = await loadElScoped("[360]");
  assert.deepEqual(odd.elements, []);
  assert.deepEqual(odd.problems, ["sample: expected.hint UR2 names the width 360 in widths; the kit checks 1440, 768 and 390"]);
  const empty = await loadElScoped("[]");
  assert.deepEqual(empty.problems, ["sample: expected.hint UR2 has an empty widths list; leave widths out for a hint at every width"]);
  const scalar = await loadElScoped("390");
  assert.deepEqual(scalar.problems, ["sample: expected.hint UR2 needs widths as a list of 1440, 768 or 390"]);
  const twice = await loadElScoped("[390, 390]");
  assert.deepEqual(twice.problems, ["sample: expected.hint UR2 names the width 390 twice in widths"]);
});

// The sample element and a second one, note, in a scratch folder; each manifest line given is appended.
async function withUses(sampleLine, noteLine, fn) {
  const dir = await mkdtemp(join(tmpdir(), "lazuli-uses-"));
  try {
    await cp(join(FIXTURES, "good", "elements"), dir, { recursive: true });
    await mkdir(join(dir, "note"));
    const manifest = (await readFile(join(dir, "sample", "element.yaml"), "utf8")).replace("id: sample", "id: note").replace("name: Sample", "name: Note").replace(/\nvariants:[\s\S]*$/, "\n");
    await writeFile(join(dir, "note", "element.yaml"), `${manifest}${noteLine}\n`.replace("script: true", "script: false"));
    await writeFile(join(dir, "note", "note.html"), '<p data-element="note" data-form="solid" data-size="m">{{label}}</p>\n');
    await writeFile(join(dir, "note", "note.css"), (await readFile(join(dir, "sample", "sample.css"), "utf8")).replaceAll('"sample"', '"note"'));
    await writeFile(join(dir, "sample", "element.yaml"), `${await readFile(join(dir, "sample", "element.yaml"), "utf8")}${sampleLine}\n`);
    await fn(await loadElements({ dir, rules }));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test("an element that uses another gets it as a dependency, placed before it by withDeps", async () => {
  await withUses("uses: [note]", "", ({ elements, problems }) => {
    assert.deepEqual(problems, []);
    const sample = elements.find((e) => e.id === "sample");
    const note = elements.find((e) => e.id === "note");
    assert.deepEqual(sample.uses, ["note"]);
    assert.deepEqual(sample.deps, [note]);
    assert.deepEqual(note.deps, []);
    assert.ok(!Object.keys(sample).includes("deps"), "deps is not enumerated");
    assert.deepEqual(withDeps([sample, note]).map((e) => e.id), ["note", "sample"]);
  });
});

for (const [name, sampleLine, noteLine, lines] of [
  ["an unknown element", "uses: [nope]", "", ["sample: uses nope, which is no element in this folder"]],
  ["itself", "uses: [sample]", "", ["sample: uses itself"]],
  ["an element that uses another", "uses: [note]", "uses: [sample]", ["note: uses sample, which uses note itself; an element used by another uses none", "sample: uses note, which uses sample itself; an element used by another uses none"]],
  ["a word, not a list", "uses: note", "", ["sample: uses must be a list of element ids"]],
]) {
  test(`the element loader refuses uses naming ${name}`, async () => {
    await withUses(sampleLine, noteLine, ({ elements, problems }) => {
      assert.deepEqual(problems, lines);
      assert.ok(!elements.some((e) => lines.some((l) => l.startsWith(`${e.id}:`))));
    });
  });
}

test("a missing elements folder holds no element and no problem", async () => {
  assert.deepEqual(await loadElements({ dir: join(FIXTURES, "good", "no-such-folder"), rules }), { elements: [], problems: [] });
});

test("rawLiterals names raw radii, shadows and durations, and accepts 0, 50% radii, tokens and calc over tokens", () => {
  const bad = `.a { border-radius: 8px; box-shadow: 0 1px 2px; transition: opacity 200ms; }
    .b { border-top-left-radius: 30%; transition-duration: .2s; animation: spin 1s linear infinite; }
    .c { border-radius: var(--lz-radius-m, 4px); box-shadow: 0 0 0 var(--own-ring); transition-delay: calc(var(--lz-dur-1) + 50ms); }
    .d { &:hover { text-shadow: 0 0 1px; filter: drop-shadow(0 2px 4px); } @media (min-width: 40em) { animation-duration: 2s; } }
    .e { -webkit-border-radius: 4px; -webkit-box-shadow: 0 2px 3px; -webkit-transition: opacity 150ms; border-radius: 50% 6px; }
    .f { clip-path: inset(0 0 10% round 12px); -webkit-clip-path: inset(var(--lz-space) round var(--lz-radius-m) 3px); }
    .g { border-radius: calc(50% * 2); }`;
  assert.deepEqual(rawLiterals(bad), {
    radius: ["8px", "30%", "var(--lz-radius-m, 4px)", "4px", "50% 6px", "12px", "var(--lz-radius-m) 3px", "calc(50% * 2)"],
    shadow: ["0 1px 2px", "0 0 0 var(--own-ring)", "0 0 1px", "drop-shadow(0 2px 4px)", "0 2px 3px"],
    duration: ["opacity 200ms", ".2s", "spin 1s linear infinite", "calc(var(--lz-dur-1) + 50ms)", "2s", "opacity 150ms"],
  });
  const good = `.a { border-radius: 0; box-shadow: none; transition: none; }
    .b { border-radius: var(--lz-radius-m); border-end-start-radius: var(--lz-radius-pill) !important; box-shadow: var(--lz-elev-1), var(--lz-inset);
      transition: opacity var(--lz-dur-2) var(--lz-ease-out), transform var(--lz-dur-2) cubic-bezier(0.2, 0, 0, 1); }
    .c { transition-duration: calc(var(--lz-dur-2) * 2); animation: pulse var(--lz-dur-3) steps(4, end) 2; box-shadow: 0 0 0 var(--lz-border-w) var(--lz-line); }
    .d { border-radius: 0px; transition-delay: 0s; filter: blur(var(--lz-blur)); }
    .e { border-radius: 50%; border-top-left-radius: 50% 0; -webkit-border-radius: 50%; clip-path: inset(0 round 50%); }
    .f { clip-path: inset(calc(var(--lz-space) * 2) round var(--lz-radius-m)); -webkit-transition: opacity var(--lz-dur-1); }
    @keyframes pulse { 0% { opacity: 0.5; } 100% { opacity: 1; } }`;
  assert.deepEqual(rawLiterals(good), { radius: [], shadow: [], duration: [] });
});

test("lookTokenDeclarations names every --lz-* token the CSS sets itself, nested rules included", () => {
  const css = `.a { --lz-radius-m: 8px; --own-gap: 1px; } .b { &:hover { --lz-dur-1: 300ms; } } @media (min-width: 40em) { .c { --LZ-Shadow: none; } }`;
  assert.deepEqual(lookTokenDeclarations(css), ["--lz-radius-m", "--lz-dur-1", "--lz-shadow"]);
  assert.deepEqual(lookTokenDeclarations(".a { border-radius: var(--lz-radius-m); --own: var(--lz-dur-1); }"), []);
});

test("an element whose CSS moves through a vendor-prefixed transition still needs motion and reduced motion", async () => {
  const dir = await mkdtemp(join(tmpdir(), "lazuli-elements-"));
  try {
    await cp(join(FIXTURES, "good", "elements"), dir, { recursive: true });
    const file = join(dir, "sample", "sample.css");
    const css = (await readFile(file, "utf8")).replace(/  transition: [^;]*;/, "  -webkit-transition: opacity var(--lz-dur-1);").replace(/@media \(prefers-reduced-motion[\s\S]*$/, "");
    await writeFile(file, css);
    assert.deepEqual((await loadElements({ dir, rules })).problems, ["sample: motion is true and sample.css has a transition or animation, but no prefers-reduced-motion block"]);
    await writeFile(file, css.replace("-webkit-transition: opacity var(--lz-dur-1);", "") + "@-webkit-keyframes pulse { to { opacity: 1; } }\n");
    assert.deepEqual((await loadElements({ dir, rules })).problems, ["sample: motion is true and sample.css has a transition or animation, but no prefers-reduced-motion block"]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

// Every element CSS file and every section layout CSS file, with the inline styles of the markup beside it.
async function lookFiles() {
  const files = [];
  for (const e of realElements.elements) {
    files.push([`${e.id}/${e.id}.css`, e.css], [`${e.id}/${e.id}.html`, inlineStyles(e.html)]);
    for (const f of e.forms) if (f.html !== null) files.push([`${e.id}/forms/${f.id}.html`, inlineStyles(f.html)]);
    for (const v of e.variants) files.push([`${e.id}/variants/${v.id}.css`, v.css], [`${e.id}/variants/${v.id}.html`, inlineStyles(v.html ?? "")]);
  }
  for (const entry of await readdir(KIT_COMPONENTS_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    let names = [];
    try {
      names = await readdir(join(KIT_COMPONENTS_DIR, entry.name, "layouts"));
    } catch (err) {
      if (err?.code !== "ENOENT") throw err;
    }
    for (const name of names.filter((n) => n.endsWith(".css") || n.endsWith(".html")).sort()) {
      const text = await readFile(join(KIT_COMPONENTS_DIR, entry.name, "layouts", name), "utf8");
      files.push([`${entry.name}/layouts/${name}`, name.endsWith(".css") ? text : inlineStyles(text)]);
    }
    // A layout's markup for a variant: layouts/<layout>/<variant>.html.
    for (const p of real.pieces.filter((p) => p.id === entry.name)) {
      for (const l of p.layouts.slice(1)) {
        for (const [v, html] of Object.entries(l.variantHtml)) files.push([`${entry.name}/layouts/${l.id}/${v}.html`, inlineStyles(html)]);
      }
    }
  }
  return files;
}

test("element and layout CSS read only tokens: no color, font, radius, shadow or duration literal, and set no look token", async () => {
  for (const [name, css] of await lookFiles()) {
    assert.deepEqual(colorLiterals(css), [], name);
    assert.deepEqual(fontNames(css), [], name);
    assert.deepEqual(rawLiterals(css), { radius: [], shadow: [], duration: [] }, name);
    assert.deepEqual(lookTokenDeclarations(css), [], name);
  }
});

test("every token an element reads is in components/tokens.css", async () => {
  const names = new Set((await readFile(join(KIT_COMPONENTS_DIR, "tokens.css"), "utf8")).match(/--lz-[a-z0-9-]+/g));
  for (const e of realElements.elements) {
    const css = [e.css, ...e.variants.map((v) => v.css)].join("\n");
    assert.deepEqual(pieceTokens(css).filter((t) => !names.has(t)), [], e.id);
  }
});

// --lz-px and --lz-py are written by lazuliMotion.pointer on the element itself, not set by the look.
test("every token an element's CSS or script reads is listed in its manifest's tokens", () => {
  const RUNTIME_WRITTEN = new Set(["px", "py"]);
  for (const e of realElements.elements) {
    const text = [e.css, ...e.variants.map((v) => v.css), e.js ?? ""].join("\n");
    const read = pieceTokens(text).map((t) => t.slice("--lz-".length));
    assert.deepEqual(read.filter((t) => !RUNTIME_WRITTEN.has(t) && !e.tokens.includes(t)), [], e.id);
  }
});

test("the sample element passes the literal test", async () => {
  const { elements } = await loadEl("good/elements");
  const [e] = elements;
  for (const css of [e.css, inlineStyles(e.html), ...e.variants.map((v) => v.css)]) {
    assert.deepEqual(colorLiterals(css), []);
    assert.deepEqual(fontNames(css), []);
    assert.deepEqual(rawLiterals(css), { radius: [], shadow: [], duration: [] });
    assert.deepEqual(lookTokenDeclarations(css), []);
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

test("components/README.md names every element family, every look axis with its values, and every preset", async () => {
  const text = (await readFile(join(KIT_COMPONENTS_DIR, "README.md"), "utf8")).replace(/\r\n/g, "\n");
  for (const f of FAMILIES) assert.ok(text.includes(`\`${f}\``), `family ${f}`);
  const data = kitLook();
  for (const axis of AXES) {
    const row = text.split("\n").find((l) => l.startsWith(`| ${axis} |`));
    assert.ok(row, `axis ${axis}`);
    for (const value of Object.keys(data.axes[axis])) assert.ok(row.includes(`\`${value}\``), `${axis} ${value}`);
  }
  for (const name of Object.keys(data.presets)) assert.ok(text.includes(name), `preset ${name}`);
  // The three kinds of difference, and elements as the place where states, motion and look decisions live.
  for (const kind of ["| **Look**", "| **Form** (elements) and **layout** (sections)", "| **Break variant**"]) assert.ok(text.includes(kind), kind);
  assert.ok(!text.includes("Lazuli does not try to be a general component library"), "the 1.1 sentence is replaced");
  assert.ok(text.includes("Elements are where states, motion and look decisions live, and they are measured like sections."));
  assert.ok(text.includes("lazuli show-catalog"));
});

// The element scripts and the runtime run as modules, where document.currentScript is null, so none may lean on it.
test("no script of the kit reads document.currentScript", async () => {
  const scripts = (await readdir(KIT_COMPONENTS_DIR, { recursive: true })).filter((f) => f.endsWith(".js"));
  assert.ok(scripts.length > 10, `only ${scripts.length} scripts found`);
  const leaning = [];
  for (const f of scripts) if (/\bcurrentScript\b/.test(await readFile(join(KIT_COMPONENTS_DIR, f), "utf8"))) leaning.push(f);
  assert.deepEqual(leaning, []);
});
