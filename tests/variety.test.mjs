import "./helpers/home.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { buildFingerprint, hueBand, brandHue, readHueBands, hueBandCount } from "../src/variety/fingerprint.mjs";
import { distance, WEIGHTS, levenshtein } from "../src/variety/distance.mjs";
import { KIT_RULES_DIR, loadKit } from "../src/rules/load.mjs";
import { resolveTheme } from "../src/commands/add.mjs";

const AX = { shape: "straight", depth: "flat", type: "grotesk", density: "regular", motion: "mechanical", texture: "plain", ground: "light" };
const OTHER = { shape: "pill", depth: "layered", type: "humanist", density: "airy", motion: "springy", texture: "grain", ground: "tinted" };

const fp = (over = {}) => ({
  axes: { ...AX },
  sequence: ["hero:default", "proof:default", "cta:default"],
  elements: ["button:solid", "card"],
  fonts: { display: "Inter", text: "Inter" },
  hue: 7,
  hero: "default",
  ...over,
});

test("the weights are the plan numbers and sum to 1", () => {
  assert.deepEqual(WEIGHTS, { axes: 0.3, sequence: 0.2, elements: 0.1, display: 0.1, text: 0.05, hue: 0.1, hero: 0.15 });
  const sum = Object.values(WEIGHTS).reduce((s, w) => s + w, 0);
  assert.ok(Math.abs(sum - 1) < 1e-12);
});

test("a fingerprint is at distance 0 from itself and 1 from a fully different one", () => {
  const a = fp();
  assert.equal(distance(a, a), 0);
  assert.equal(distance(a, structuredClone(a)), 0);
  const b = fp({
    axes: { ...OTHER },
    sequence: ["gallery:wall", "offer:equals"],
    elements: ["tabs:pill"],
    fonts: { display: "Fraunces", text: "Source Serif" },
    hue: 1,
    hero: "bleed",
  });
  assert.equal(distance(a, b), 1);
  assert.equal(distance(b, a), 1);
});

test("one differing axis weighs exactly 0.30/7", () => {
  const a = fp();
  const b = fp({ axes: { ...AX, texture: "grain" } });
  assert.equal(distance(a, b), 0.3 / 7);
  const c = fp({ axes: { ...AX, texture: "grain", ground: "dark" } });
  assert.equal(distance(a, c), (0.3 * 2) / 7);
  // A missing axis differs from a set one; two missing axes are the same.
  const d = fp({ axes: { ...AX, texture: null } });
  assert.equal(distance(a, d), 0.3 / 7);
  assert.equal(distance(d, structuredClone(d)), 0);
});

test("the sequence weighs 0.20 through the normalized Levenshtein distance over piece:layout tokens", () => {
  assert.equal(levenshtein(["a", "b", "c"], ["a", "c"]), 1);
  assert.equal(levenshtein(["a", "b"], ["b", "a"]), 2);
  assert.equal(levenshtein([], ["a", "b"]), 2);
  const a = fp({ sequence: ["hero:default", "proof:default", "cta:default", "offer:default"] });
  // One substitution over four tokens.
  assert.equal(distance(a, fp({ sequence: ["hero:default", "proof:wall", "cta:default", "offer:default"] })), 0.2 * (1 / 4));
  // One deletion: normalized by the longer sequence.
  assert.equal(distance(a, fp({ sequence: ["hero:default", "cta:default", "offer:default"] })), 0.2 * (1 / 4));
  // Both empty: 0; one empty: the whole weight.
  assert.equal(distance(fp({ sequence: [] }), fp({ sequence: [] })), 0);
  assert.equal(distance(fp({ sequence: [] }), fp()), 0.2);
});

test("element:form pairs weigh 0.10 through the Jaccard distance of the two sets", () => {
  const a = fp({ elements: ["button:solid", "card", "tabs:pill"] });
  const b = fp({ elements: ["button:solid", "card", "badge"] });
  // Intersection 2, union 4.
  assert.equal(distance(a, b), 0.1 * (1 - 2 / 4));
  assert.equal(distance(fp({ elements: [] }), fp({ elements: [] })), 0);
  assert.equal(distance(fp({ elements: [] }), a), 0.1);
  // A repeated pair counts once.
  assert.equal(distance(fp({ elements: ["card", "card"] }), fp({ elements: ["card"] })), 0);
});

test("fonts weigh 0.10 for display and 0.05 for text, by first family and ignoring case", () => {
  const a = fp({ fonts: { display: "Inter", text: "Inter" } });
  assert.equal(distance(a, fp({ fonts: { display: "inter", text: "INTER" } })), 0);
  assert.equal(distance(a, fp({ fonts: { display: '"Inter", sans-serif', text: "Inter, Arial" } })), 0);
  assert.equal(distance(a, fp({ fonts: { display: "Fraunces", text: "Inter" } })), 0.1);
  assert.equal(distance(a, fp({ fonts: { display: "Inter", text: "Georgia" } })), 0.05);
  assert.equal(distance(fp({ fonts: { display: null, text: null } }), fp({ fonts: { display: null, text: null } })), 0);
  assert.equal(distance(fp({ fonts: { display: null, text: "Inter" } }), a), 0.1);
});

test("the Brand hue weighs 0.10: same band 0, neighboring band 0.5, else 1; neutral cases", () => {
  assert.equal(distance(fp({ hue: 7 }), fp({ hue: 7 })), 0);
  assert.equal(distance(fp({ hue: 7 }), fp({ hue: 8 })), 0.1 * 0.5);
  assert.equal(distance(fp({ hue: 7 }), fp({ hue: 6 })), 0.1 * 0.5);
  // The bands wrap around: band 11 neighbors band 0.
  assert.equal(distance(fp({ hue: 11 }), fp({ hue: 0 })), 0.1 * 0.5);
  assert.equal(distance(fp({ hue: 7 }), fp({ hue: 9 })), 0.1);
  assert.equal(distance(fp({ hue: "neutral" }), fp({ hue: "neutral" })), 0);
  assert.equal(distance(fp({ hue: "neutral" }), fp({ hue: 7 })), 0.1);
  assert.equal(distance(fp({ hue: 0 }), fp({ hue: "neutral" })), 0.1);
});

test("the hero layout weighs 0.15: differs 1, both absent 0, one absent 1", () => {
  assert.equal(distance(fp({ hero: "default" }), fp({ hero: "bleed" })), 0.15);
  assert.equal(distance(fp({ hero: null }), fp({ hero: null })), 0);
  assert.equal(distance(fp({ hero: null }), fp({ hero: "default" })), 0.15);
});

test("the distance stays within 0 and 1 and is symmetric", () => {
  const a = fp();
  const b = fp({ axes: { ...AX, shape: "soft" }, sequence: ["hero:bleed"], hue: "neutral", hero: null });
  const d = distance(a, b);
  assert.ok(d > 0 && d < 1);
  assert.equal(distance(b, a), d);
});

test("hueBand uses GR10's hue band and chroma floor from the rule data", () => {
  const review = parse(fs.readFileSync(new URL("../rules/graphic/review.yaml", import.meta.url), "utf8"));
  const gr10 = review.find((r) => r.id === "GR10");
  assert.equal(gr10.threshold.maxHueDeg, 30);
  assert.equal(gr10.threshold.minChroma, 10);
  // LCH hue of pure red is about 40.9 degrees (band 1), of the fixture blue #23399A about 289.9 (band 9).
  assert.equal(hueBand("#ff0000"), 1);
  assert.equal(hueBand("#23399A"), 9);
  assert.equal(hueBand("#23399a"), 9);
  // Grays and near grays are neutral (chroma under 10).
  assert.equal(hueBand("#808080"), "neutral");
  assert.equal(hueBand("#111318"), "neutral");
  assert.equal(hueBand("#ffffff"), "neutral");
  assert.equal(hueBand("#f00"), 1);
});

test("the Brand hue is the band of the most chromatic Brand color, neutral without one", () => {
  const brand = { colors: [{ name: "ink", hex: "#1a1a1a" }, { name: "paper", hex: "#faf7f0" }, { name: "action", hex: "#23399a" }], fonts: [], symbols: [] };
  assert.equal(brandHue(brand), 9);
  assert.equal(brandHue({ colors: [{ name: "ink", hex: "#1a1a1a" }, { name: "paper", hex: "#ffffff" }], fonts: [], symbols: [] }), "neutral");
  assert.equal(brandHue({ colors: [], fonts: [], symbols: [] }), "neutral");
  assert.equal(brandHue(undefined), "neutral");
});

// A Brand whose most chromatic color (ember, red, band 1) is not its action color (lapis, blue, band 9).
const TWO_HUES = {
  colors: [
    { name: "ink", hex: "#1a1a1a" },
    { name: "paper", hex: "#faf7f0" },
    { name: "ember", hex: "#ff0000" },
    { name: "lapis", hex: "#23399a" },
  ],
  fonts: [{ name: "Inter", role: null }],
  symbols: [],
};

test("the Brand hue is the band of the action color the token writer resolves, --map honored", () => {
  const problems = [];
  const mapped = resolveTheme(TWO_HUES, "action=lapis", problems);
  assert.deepEqual(problems, []);
  assert.equal(brandHue(TWO_HUES, mapped), 9);
  // A color named action wins without a map.
  const named = { ...TWO_HUES, colors: [...TWO_HUES.colors, { name: "action", hex: "#2e7d32" }] };
  const theme = resolveTheme(named, undefined, []);
  assert.equal(brandHue(named, theme), hueBand("#2e7d32"));
  assert.notEqual(brandHue(named, theme), 1);
  // buildFingerprint passes the theme through.
  assert.equal(buildFingerprint({ brand: TWO_HUES, theme: mapped }).hue, 9);
});

test("without a resolved action color the Brand hue falls back to the most chromatic Brand color", () => {
  const problems = [];
  // No color named action and no map: no theme resolves.
  assert.equal(resolveTheme(TWO_HUES, undefined, problems), null);
  assert.ok(problems.length > 0);
  assert.equal(brandHue(TWO_HUES, null), 1);
  assert.equal(brandHue(TWO_HUES), 1);
  assert.equal(buildFingerprint({ brand: TWO_HUES }).hue, 1);
});

test("the hue bands come from GR10, read on first use, with a plain message when GR10 is missing or does not divide 360", () => {
  assert.deepEqual(readHueBands(), { width: 30, minChroma: 10, count: 12 });
  assert.equal(hueBandCount(), 12);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lz-gr10-"));
  try {
    const file = (name, text) => {
      const p = path.join(dir, name);
      fs.writeFileSync(p, text);
      return p;
    };
    assert.throws(() => readHueBands(path.join(dir, "absent.yaml")), /GR10 in rules\/graphic\/review\.yaml, which could not be read/);
    assert.throws(
      () => readHueBands(file("no-gr10.yaml", "- id: GR1\n  threshold: { maxHueDeg: 30 }\n")),
      /^Error: The Brand hue band is read from GR10 in rules\/graphic\/review\.yaml, but that file has no GR10 with threshold maxHueDeg and minChroma\.$/,
    );
    assert.throws(
      () => readHueBands(file("odd.yaml", "- id: GR10\n  threshold: { maxHueDeg: 25, minChroma: 10 }\n")),
      /^Error: GR10 maxHueDeg is 25, which does not divide 360 degrees into whole hue bands; the Brand hue band needs a width that does \(for example 30\)\.$/,
    );
    assert.deepEqual(readHueBands(file("forty.yaml", "- id: GR10\n  threshold: { maxHueDeg: 40, minChroma: 8 }\n")), { width: 40, minChroma: 8, count: 9 });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("importing the variety modules and the measure registry reads no rule file", () => {
  // A copy of src/ with no rules/ beside it: the imports load; reading a band then names the missing file.
  const root = fileURLToPath(new URL("..", import.meta.url));
  // Inside the repo, so yaml and playwright-core resolve from its node_modules (no link to remove afterwards).
  const dir = fs.mkdtempSync(path.join(root, ".norules-"));
  try {
    fs.cpSync(path.join(root, "src"), path.join(dir, "src"), { recursive: true });
    fs.writeFileSync(path.join(dir, "package.json"), fs.readFileSync(path.join(root, "package.json")));
    const probe = path.join(dir, "probe.mjs");
    fs.writeFileSync(
      probe,
      [
        'await import("./src/measure/registry.mjs");',
        'await import("./src/variety/distance.mjs");',
        'const { hueBand } = await import("./src/variety/fingerprint.mjs");',
        'const { varietyData } = await import("./src/measure/variety.mjs");',
        'for (const f of [() => hueBand("#ff0000"), () => varietyData()]) { try { f(); } catch (e) { console.log(e.message); } }',
      ].join("\n"),
    );
    const run = spawnSync(process.execPath, [probe], { encoding: "utf8", cwd: dir });
    assert.equal(run.status, 0, run.stderr);
    const lines = run.stdout.trim().split(/\r?\n/);
    assert.match(lines[0], /^The Brand hue band is read from GR10 in rules\/graphic\/review\.yaml, which could not be read/);
    assert.match(lines[1], /^The variety reader needs rules\/ui\/variety-markers\.yaml, which could not be read/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("buildFingerprint reads the axes from the look, the page fields from the report and the fonts rendered", () => {
  const report = {
    sequence: ["hero:default", "proof:wall"],
    elements: ["button:solid", "card"],
    hero: "default",
    fonts: { display: { declared: "Fraunces", named: true }, text: { declared: "Inter", named: true } },
  };
  const typeReport = {
    families: [{ family: "Inter", glyphs: 900 }, { family: "Fraunces", glyphs: 40 }],
    fallbacks: [],
  };
  const brand = { colors: [{ name: "action", hex: "#23399a" }], fonts: [], symbols: [] };
  const f = buildFingerprint({ look: { axes: { ...AX }, preset: "Swiss", history: "on" }, report, typeReport, brand });
  assert.deepEqual(f, {
    axes: { ...AX },
    sequence: ["hero:default", "proof:wall"],
    elements: ["button:solid", "card"],
    fonts: { display: "Fraunces", text: "Inter" },
    hue: 9,
    hero: "default",
  });
});

test("buildFingerprint reads a bare element id as its default form from the element manifests; an unknown id stays bare", async () => {
  const report = { elements: ["button", "button:solid", "card", "mystery", "tag:outline"] };
  const kitElements = [
    { id: "button", forms: [{ id: "solid", html: null }, { id: "ghost", html: null }] },
    { id: "card", forms: [{ id: "plain", html: null }] },
    { id: "tag", forms: [{ id: "filled", html: null }, { id: "outline", html: null }] },
  ];
  assert.deepEqual(buildFingerprint({ report, kitElements }).elements, ["button:solid", "card:plain", "mystery", "tag:outline"]);
  // Without manifests the pairs stay as read.
  assert.deepEqual(buildFingerprint({ report }).elements, ["button", "button:solid", "card", "mystery", "tag:outline"]);
  // With the kit's own manifests, as loadElements gives them.
  const { loadElements } = await import("../src/components/load.mjs");
  const { elements } = await loadElements();
  const first = elements.find((e) => e.forms.length > 1);
  if (first) {
    assert.deepEqual(buildFingerprint({ report: { elements: [first.id] }, kitElements: elements }).elements, [`${first.id}:${first.forms[0].id}`]);
  }
});

test("buildFingerprint takes the rendered fallback when a declared font did not render, and fills what is missing", () => {
  const report = {
    sequence: [],
    elements: [],
    hero: null,
    fonts: { display: { declared: "Missing Display", named: true }, text: { declared: "sans-serif", named: false } },
  };
  const typeReport = {
    families: [{ family: "Arial", glyphs: 500 }],
    fallbacks: [{ selector: "h1", declared: "Missing Display", rendered: ["Times New Roman"] }],
  };
  const f = buildFingerprint({ look: { axes: { shape: "soft" } }, report, typeReport, brand: undefined });
  assert.deepEqual(f.axes, { shape: "soft", depth: null, type: null, density: null, motion: null, texture: null, ground: null });
  assert.deepEqual(f.fonts, { display: "Times New Roman", text: "sans-serif" });
  assert.equal(f.hue, "neutral");
  assert.equal(f.hero, null);
  const empty = buildFingerprint({});
  assert.deepEqual(empty, {
    axes: { shape: null, depth: null, type: null, density: null, motion: null, texture: null, ground: null },
    sequence: [],
    elements: [],
    fonts: { display: null, text: null },
    hue: "neutral",
    hero: null,
  });
});

test("the markers file is data: ten markers with id, name and what is read, every number our claim, skipped by the rule loader", async () => {
  const data = parse(fs.readFileSync(new URL("../rules/ui/variety-markers.yaml", import.meta.url), "utf8"));
  assert.equal(data.kind, "data");
  assert.deepEqual(data.markers.map((m) => m.id), [
    "violet-glow", "masked-dots", "pill-hero", "tilted-product", "faded-marquee",
    "pricing-trio", "same-entrance", "shimmer-heading", "border-beams", "animated-bento",
  ]);
  for (const m of data.markers) {
    assert.ok(typeof m.name === "string" && m.name.length > 0, m.id);
    assert.ok(typeof m.reads === "string" && m.reads.length > 0, m.id);
  }
  for (const [where, numbers] of [...data.markers.map((m) => [m.id, m.numbers]), ["frozen", data.frozen.numbers]]) {
    for (const [name, n] of Object.entries(numbers)) {
      assert.ok(Number.isFinite(n.value), `${where}.${name}`);
      assert.ok(n.source.startsWith("(our claim)"), `${where}.${name}`);
    }
  }
  // Definitions: a pattern (our claim) or a measuring resolution, never a cutoff.
  const defs = [...data.markers.map((m) => [m.id, m.definitions ?? {}]), ["frozen", data.frozen.definitions ?? {}]];
  for (const [where, definitions] of defs) {
    for (const [name, d] of Object.entries(definitions)) {
      assert.ok(d.value !== undefined, `${where}.${name}`);
      assert.ok(d.source.startsWith("(our claim)") || d.source.startsWith("measuring resolution, not a cutoff"), `${where}.${name}`);
    }
  }
  const pill = data.markers.find((m) => m.id === "pill-hero").definitions;
  assert.equal(pill.edgePx.value, 1);
  assert.equal(data.frozen.definitions.radiusStepPx.value, 0.5);
  const price = data.markers.find((m) => m.id === "pricing-trio").definitions.price;
  const re = new RegExp(price.value, price.flags);
  for (const t of ["$19", "R$ 49", "12 €", "9 kr", "19/mo", "per Year"]) assert.ok(re.test(t), t);
  for (const t of ["19", "Plan for teams", "monthly"]) assert.ok(!re.test(t), t);
  const kit = await loadKit({ dirs: [KIT_RULES_DIR] });
  assert.ok(kit.rules.length > 0);
  assert.ok(!kit.rules.some((r) => r.kind === "data"));
});
