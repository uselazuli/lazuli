import "./helpers/home.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { AXES, KIT_LOOK_DIR, loadLook } from "../src/look/load.mjs";
import { contrastPairs, groundColors, mixedFromColors, pieceGround, resolveLook } from "../src/look/resolve.mjs";
import { evalColor, mix } from "../src/look/color-mix.mjs";
import { drawTexture } from "../src/look/texture.mjs";
import { readLazuliMd } from "../src/project/lazuli-md.mjs";
import { AddInputError, resolveTheme, resolveTokens } from "../src/commands/add.mjs";
import { KIT_RULES_DIR, loadKit } from "../src/rules/load.mjs";

const COMPONENTS = fileURLToPath(new URL("../components/", import.meta.url));
const FIXTURE = fileURLToPath(new URL("./fixtures/components/", import.meta.url));
const VALUES = {
  shape: ["straight", "crisp", "soft", "round", "pill", "squircle", "cut"],
  depth: ["flat", "hairline", "ruled", "layered", "pressed", "offset", "glass"],
  type: ["grotesk", "humanist", "serif", "mono", "contrast", "condensed"],
  density: ["compact", "regular", "airy"],
  motion: ["still", "calm", "springy", "mechanical", "cinematic"],
  texture: ["plain", "grain", "halftone", "grid", "mesh", "dither"],
  ground: ["light", "dark", "tinted", "contrast"],
};
// The twelve presets in order, each as shape, depth, type, density, motion, texture, ground.
const PRESETS = {
  Atelier: "crisp hairline serif airy calm plain light",
  Ledger: "straight ruled mono compact mechanical grid light",
  Circuit: "crisp hairline mono regular mechanical grid dark",
  Tactile: "round pressed humanist regular springy plain tinted",
  Brut: "straight offset grotesk regular mechanical plain contrast",
  Swiss: "straight flat grotesk regular mechanical plain light",
  Press: "crisp ruled serif compact calm halftone tinted",
  Lumen: "soft glass humanist airy calm mesh light",
  Studio: "pill layered humanist airy springy grain tinted",
  Signal: "straight flat mono compact still plain contrast",
  Kinetic: "soft flat contrast airy cinematic plain dark",
  Garden: "squircle layered humanist airy calm grain tinted",
};
// Every token name of the look, by axis.
const LOOK_TOKENS = {
  shape: ["--lz-radius-s", "--lz-radius-m", "--lz-radius-l", "--lz-radius-pill", "--lz-corner", "--lz-cut"],
  depth: ["--lz-border-w", "--lz-line", "--lz-elev-1", "--lz-elev-2", "--lz-elev-3", "--lz-inset", "--lz-blur"],
  type: ["--lz-scale", "--lz-scale-steep", "--lz-weight-display", "--lz-weight-text", "--lz-track-display", "--lz-track-label", "--lz-case-label", "--lz-numerals"],
  density: ["--lz-space", "--lz-control-h", "--lz-measure"],
  motion: ["--lz-dur-1", "--lz-dur-2", "--lz-dur-3", "--lz-ease-out", "--lz-ease-in-out", "--lz-ease-spring", "--lz-stagger"],
  texture: ["--lz-texture"],
  ground: ["--lz-surface-1", "--lz-surface-2", "--lz-surface-3"],
};
const BRAND_TOKENS = ["--lz-ink", "--lz-paper", "--lz-action", "--lz-action-ink", "--lz-accent", "--lz-font-display", "--lz-font-text", "--lz-font-code"];
// The names lazuliMotion.pointer writes on an element; element CSS reads them, the look never sets them.
const POINTER_TOKENS = ["--lz-px", "--lz-py"];
const axesOf = (line) => Object.fromEntries(AXES.map((a, i) => [a, line.split(" ")[i]]));

const look = loadLook();
const fixtureMd = await readLazuliMd(FIXTURE);
const { rules } = await loadKit({ dirs: [KIT_RULES_DIR] });
const RV2 = rules.find((r) => r.id === "RV2").threshold.normal;
// The theme add builds from the Brand, light and dark.
const themeOf = (brand) => {
  const problems = [];
  const theme = resolveTheme(brand, undefined, problems);
  assert.deepEqual(problems, []);
  return theme;
};

test("the look data loads with no problem and holds the seven axes with their values", () => {
  assert.deepEqual(look.problems, []);
  assert.deepEqual(AXES, ["shape", "depth", "type", "density", "motion", "texture", "ground"]);
  assert.equal(KIT_LOOK_DIR, join(COMPONENTS, "look"));
  for (const axis of AXES) assert.deepEqual(Object.keys(look.axes[axis]), VALUES[axis], axis);
});

test("every axis value maps every token of its axis to a value", () => {
  for (const axis of AXES) {
    for (const value of VALUES[axis]) {
      const tokens = look.axes[axis][value];
      assert.deepEqual(Object.keys(tokens).sort(), [...LOOK_TOKENS[axis]].sort(), `${axis} ${value}`);
      for (const [k, v] of Object.entries(tokens)) assert.ok(typeof v === "string" && v.trim() !== "", `${axis} ${value} ${k}`);
    }
  }
});

test("the twelve presets of the spec and Classic each name a valid value on each axis", () => {
  assert.deepEqual(Object.keys(look.presets), [...Object.keys(PRESETS), "Classic"]);
  for (const [name, line] of Object.entries(PRESETS)) assert.deepEqual(look.presets[name], axesOf(line), name);
  for (const [name, axes] of Object.entries(look.presets)) {
    assert.deepEqual(Object.keys(axes), AXES, name);
    for (const axis of AXES) assert.ok(VALUES[axis].includes(axes[axis]), `${name} ${axis} ${axes[axis]}`);
  }
});

test("every measured number in axes.yaml has a source and the values of the plan", () => {
  const scale = { grotesk: "1.25", humanist: "1.2", serif: "1.333", mono: "1.2", contrast: "1.5", condensed: "1.414" };
  for (const [v, n] of Object.entries(scale)) {
    assert.equal(look.axes.type[v]["--lz-scale"], n, v);
    assert.equal(look.sources.type[v]["--lz-scale"], "(our claim)", v);
  }
  // A steep scale reaches at its step 4 the size a mild one reaches at step 6: a reading of the scale, our claim too.
  const steep = { grotesk: "no", humanist: "no", serif: "no", mono: "no", contrast: "yes", condensed: "yes" };
  for (const [v, yes] of Object.entries(steep)) {
    assert.equal(look.axes.type[v]["--lz-scale-steep"], yes, v);
    assert.equal(look.sources.type[v]["--lz-scale-steep"], "(our claim)", v);
  }
  const density = { compact: ["60ch", "36px"], regular: ["66ch", "44px"], airy: ["72ch", "52px"] };
  for (const [v, [measure, control]] of Object.entries(density)) {
    assert.equal(look.axes.density[v]["--lz-measure"], measure, v);
    assert.equal(look.axes.density[v]["--lz-control-h"], control, v);
    assert.equal(look.sources.density[v]["--lz-measure"], "TR1: within 45 to 90 characters; the value is our claim", v);
    assert.equal(look.sources.density[v]["--lz-control-h"], "AO3: at least 24 px; the value is our claim", v);
  }
  const motion = { still: [0, 0, 0, 0], calm: [120, 240, 400, 40], springy: [140, 280, 400, 50], mechanical: [80, 160, 240, 30], cinematic: [160, 400, 800, 80] };
  for (const [v, ms] of Object.entries(motion)) {
    const t = look.axes.motion[v];
    const s = look.sources.motion[v];
    assert.deepEqual([t["--lz-dur-1"], t["--lz-dur-2"], t["--lz-dur-3"], t["--lz-stagger"]], ms.map((n) => `${n}ms`), v);
    assert.equal(s["--lz-dur-1"], "MR1: within 400 ms; the value is our claim", v);
    assert.equal(s["--lz-dur-2"], "MR1: within 400 ms; the value is our claim", v);
    assert.equal(s["--lz-dur-3"], "MR2: within 1000 ms; the value is our claim", v);
    assert.equal(s["--lz-stagger"], "(our claim); the runtime keeps a staggered entrance within MR2 (1000 ms)", v);
  }
  // Only measured numbers, and the steep reading of the scale, carry a source: spacing, radii, shadows, textures and
  // curves are design choices.
  const measured = new Set(["--lz-scale", "--lz-scale-steep", "--lz-measure", "--lz-control-h", "--lz-dur-1", "--lz-dur-2", "--lz-dur-3", "--lz-stagger"]);
  for (const axis of AXES) {
    for (const value of VALUES[axis]) {
      for (const token of Object.keys(look.sources[axis]?.[value] ?? {})) assert.ok(measured.has(token), `${axis} ${value} ${token}`);
      for (const token of LOOK_TOKENS[axis].filter((t) => measured.has(t))) assert.ok(look.sources[axis][value][token], `${axis} ${value} ${token}`);
    }
  }
  assert.deepEqual(look.mixes, { tinted: { "paper-toward-action": 8 }, contrast: { apart: 40 } });
});

// The 1.1 numbers, read from the 1.1 CSS rather than written here: the 1.1 pages kept for the Classic pin hold it.
// (The kit CSS now reads these numbers from the tokens.)
async function oneOne() {
  const pin = (id) => readFile(fileURLToPath(new URL(`./fixtures/classic-pin/pages/${id}.html`, import.meta.url)), "utf8");
  const hero = await pin("hero");
  const cta = await pin("cta");
  const rule = (css, selector) => css.slice(css.indexOf(`${selector} {`)).split("}")[0];
  const prop = (css, selector, name) => new RegExp(`\\n\\s*${name}:\\s*([^;]+);`).exec(rule(css, selector))[1].trim();
  return {
    scale: /on a ([\d.]+) scale/.exec(hero)[1],
    radius: prop(hero, ".hero__action", "border-radius"),
    ctaRadius: prop(cta, ".cta__action", "border-radius"),
    border: /border-bottom: ([\d.]+rem) solid/.exec(rule(hero, ".hero__frame"))[1],
    line: /border-bottom: [\d.]+rem solid (.+)$/m.exec(rule(hero, ".hero__frame"))[1].replace(/;$/, ""),
    space: prop(hero, ".hero__action", "padding").split(" ")[0],
    control: prop(hero, ".hero__action", "min-height"),
    measure: prop(hero, ".hero__lede", "max-width"),
    weight: prop(hero, ".hero__title", "font-weight"),
    track: prop(cta, ".cta__title", "letter-spacing"),
  };
}

test("Classic resolves to the 1.1 numbers read from the 1.1 CSS", async () => {
  const n = await oneOne();
  assert.equal(n.radius, n.ctaRadius);
  const r = resolveLook({ axes: look.presets.Classic, preset: "Classic", history: "on" }, { brand: fixtureMd.brand, theme: themeOf(fixtureMd.brand) });
  const t = r.tokens;
  assert.equal(t["--lz-scale"], n.scale);
  assert.equal(n.scale, "1.333");
  for (const k of ["--lz-radius-s", "--lz-radius-m", "--lz-radius-l"]) assert.equal(t[k], n.radius, k);
  assert.equal(t["--lz-border-w"], n.border);
  assert.equal(t["--lz-line"], n.line);
  assert.equal(t["--lz-space"], n.space);
  assert.equal(t["--lz-control-h"], n.control);
  assert.equal(t["--lz-measure"], n.measure);
  assert.equal(t["--lz-weight-display"], n.weight);
  assert.equal(t["--lz-track-display"], n.track);
  for (const k of ["--lz-elev-1", "--lz-elev-2", "--lz-elev-3", "--lz-inset"]) assert.equal(t[k], "none", k);
  for (const k of ["--lz-dur-1", "--lz-dur-2", "--lz-dur-3", "--lz-stagger"]) assert.equal(t[k], "0ms", k);
  assert.equal(t["--lz-texture"], "none");
  assert.deepEqual(r.notes, []);
  // The color and font tokens come first, as 1.1 wrote them, then the look.
  const light = resolveTokens(fixtureMd.brand);
  assert.deepEqual(Object.keys(t).slice(0, Object.keys(light).length), Object.keys(light));
  for (const [k, v] of Object.entries(light)) assert.equal(t[k], v, k);
  assert.deepEqual(Object.keys(t).slice(Object.keys(light).length).sort(), Object.values(LOOK_TOKENS).flat().sort());
  assert.deepEqual(r.dark, themeOf(fixtureMd.brand).dark);
});

test("an axis written after Classic gets the axis value, not the 1.1 number", () => {
  const axes = { ...look.presets.Classic, shape: "pill" };
  const t = resolveLook({ axes, preset: "Classic", history: "on" }, { brand: fixtureMd.brand, theme: themeOf(fixtureMd.brand) }).tokens;
  assert.equal(t["--lz-radius-s"], look.axes.shape.pill["--lz-radius-s"]);
  assert.equal(t["--lz-scale"], "1.333");
});

test("every preset resolves every token of the contract", () => {
  const theme = themeOf(fixtureMd.brand);
  for (const name of Object.keys(look.presets)) {
    const r = resolveLook({ axes: look.presets[name], preset: name, history: "on" }, { brand: fixtureMd.brand, theme });
    for (const k of Object.values(LOOK_TOKENS).flat()) assert.ok(r.tokens[k], `${name} ${k}`);
  }
});

test("the oklab mix matches known points and reads nested mixes and var() references", () => {
  assert.equal(mix("#000000", "#ffffff", 100), "#000000");
  assert.equal(mix("#000000", "#ffffff", 0), "#ffffff");
  assert.equal(mix("#c2381b", "#c2381b", 37), "#c2381b");
  // Midpoints as browsers compute color-mix(in oklab, ...): grey and a chroma point.
  assert.equal(mix("#000000", "#ffffff", 50), "#636363");
  assert.equal(mix("#ff0000", "#0000ff", 50), "#8c53a2");
  assert.equal(evalColor("color-mix(in oklab, #ffffff 60%, black)"), mix("#ffffff", "#000000", 60));
  const vars = { "--lz-paper": "color-mix(in oklab, #e8ebee 92%, #c2381b)", "--lz-ink": "#15191d" };
  assert.equal(evalColor("color-mix(in oklab, var(--lz-paper) 96%, var(--lz-ink))", vars), mix(mix("#e8ebee", "#c2381b", 92), "#15191d", 96));
});

test("ground tinted and contrast on the fixture Brand pass RV2 for every pair, light and dark", () => {
  const theme = themeOf(fixtureMd.brand);
  for (const ground of ["light", "dark", "tinted", "contrast"]) {
    const g = groundColors(theme, ground);
    for (const mode of ["light", "dark"]) {
      const pairs = contrastPairs(g[mode]);
      assert.deepEqual(pairs.map((p) => p.pair), ["ink on paper", "ink on surface-1", "ink on surface-2", "ink on surface-3", "action-ink on action"], `${ground} ${mode}`);
      for (const p of pairs) assert.ok(p.ratio >= RV2, `${ground} ${mode} ${p.pair} ${p.ratio}`);
    }
  }
});

test("ground values mix by the amounts in axes.yaml", () => {
  const theme = themeOf(fixtureMd.brand);
  const tinted = groundColors(theme, "tinted");
  assert.equal(tinted.light["--lz-paper"], "color-mix(in oklab, #e8ebee 92%, #c2381b)");
  assert.equal(tinted.dark["--lz-paper"], "color-mix(in oklab, #121518 92%, #f06a48)");
  const contrast = groundColors(theme, "contrast");
  assert.equal(contrast.light["--lz-ink"], "color-mix(in oklab, #15191d 60%, black)");
  assert.equal(contrast.light["--lz-paper"], "color-mix(in oklab, #e8ebee 60%, white)");
  assert.equal(contrast.dark["--lz-ink"], "color-mix(in oklab, #e4e7ea 60%, white)");
  assert.equal(contrast.dark["--lz-paper"], "color-mix(in oklab, #121518 60%, black)");
  assert.equal(tinted.light["--lz-surface-2"], "color-mix(in oklab, var(--lz-paper) 92%, var(--lz-ink))");
  const light = groundColors(theme, "light");
  assert.equal(light.light["--lz-paper"], "#e8ebee");
  assert.equal(light.dark["--lz-paper"], "#121518");
});

test("a piece's own ground: light and dark keep their pair in every mode, tinted and contrast mix the pair each mode shows", () => {
  const theme = themeOf(fixtureMd.brand);
  const page = { light: groundColors(theme, "light"), dark: groundColors(theme, "dark") };
  assert.deepEqual(pieceGround(theme, "dark"), { light: page.dark.dark, dark: page.dark.dark });
  assert.deepEqual(pieceGround(theme, "light"), { light: page.light.light, dark: page.light.light });
  for (const ground of ["tinted", "contrast"]) assert.deepEqual(pieceGround(theme, ground), groundColors(theme, ground));
  assert.throws(() => pieceGround({ ...theme, dark: null, darkNames: [] }, "dark", undefined, "--ground dark puts the piece on the dark pair"), (err) => {
    assert.ok(err.problems[0].startsWith("--ground dark puts the piece on the dark pair, but ## Brand has no dark colors."), err.problems[0]);
    return true;
  });
});

test("the tokens mixed from the colors or the surfaces are found through every step, in token order", () => {
  const tokens = {
    "--lz-ink": "#111111",
    "--lz-font-text": "Inter, sans-serif",
    "--lz-line": "color-mix(in oklab, var(--lz-ink) 22%, transparent)",
    "--lz-radius-s": "0rem",
    "--lz-edge": "0 0 0 1px var(--lz-line)",
    "--lz-wash": "var(--lz-surface-2)",
    "--lz-gap": "var(--lz-space-3)",
  };
  assert.deepEqual(mixedFromColors(tokens), {
    "--lz-line": "color-mix(in oklab, var(--lz-ink) 22%, transparent)",
    "--lz-edge": "0 0 0 1px var(--lz-line)",
    "--lz-wash": "var(--lz-surface-2)",
  });
});

test("ground dark with no dark Brand lines throws naming the three lines", () => {
  const light = { light: resolveTokens(fixtureMd.brand), dark: null };
  assert.throws(() => groundColors(light, "dark"), (err) => {
    assert.ok(err instanceof AddInputError);
    assert.equal(err.code, "ADD_INPUT");
    const text = err.problems.join("\n");
    for (const line of ["- Color: ink dark", "- Color: paper dark", "- Color: action dark"]) assert.ok(text.includes(line), line);
    return true;
  });
});

test("ground dark opens in the dark pair and keeps the light pair for a light toggle", () => {
  const theme = themeOf(fixtureMd.brand);
  const r = resolveLook({ axes: { ...look.presets.Classic, ground: "dark" }, preset: null, history: "on" }, { brand: fixtureMd.brand, theme });
  assert.equal(r.tokens["--lz-paper"], "#121518");
  assert.equal(r.tokens["--lz-ink"], "#e4e7ea");
  assert.equal(r.dark, null);
  assert.equal(r.light["--lz-paper"], "#e8ebee");
});

test("glass on a plain texture renders as layered and says so", () => {
  const theme = themeOf(fixtureMd.brand);
  const axes = { ...look.presets.Lumen, texture: "plain" };
  const sansBrand = { ...fixtureMd.brand, fonts: [{ name: "Geist, sans-serif", role: null }] };
  const r = resolveLook({ axes, preset: null, history: "on" }, { brand: sansBrand, theme });
  assert.deepEqual(r.notes, ["depth glass needs something behind it; texture is plain, so it renders as layered."]);
  for (const k of LOOK_TOKENS.depth) assert.equal(r.tokens[k], look.axes.depth.layered[k], k);
  const lumen = resolveLook({ axes: look.presets.Lumen, preset: "Lumen", history: "on" }, { brand: sansBrand, theme });
  assert.equal(lumen.tokens["--lz-blur"], look.axes.depth.glass["--lz-blur"]);
  assert.ok(!lumen.notes.some((n) => n.startsWith("depth glass")));
});

test("a type value the Brand fonts cannot carry is kept, with a note", () => {
  const theme = themeOf(fixtureMd.brand);
  const brand = { ...fixtureMd.brand, fonts: [{ name: "Geist, sans-serif", role: null }] };
  const at = (type) => resolveLook({ axes: { ...look.presets.Swiss, type }, preset: null, history: "on" }, { brand, theme });
  assert.deepEqual(at("serif").notes, ["type serif changes how type is used; the Brand fonts are not serif."]);
  assert.deepEqual(at("mono").notes, ["type mono changes how type is used; the Brand fonts are not monospace."]);
  assert.deepEqual(at("condensed").notes, ["type condensed changes how type is used; the Brand fonts are not condensed."]);
  assert.deepEqual(at("grotesk").notes, []);
  assert.deepEqual(at("humanist").notes, []);
  assert.equal(at("serif").tokens["--lz-scale"], "1.333");
  // The fixture Brand display font is Lora, a serif.
  assert.deepEqual(resolveLook({ axes: look.presets.Atelier, preset: "Atelier", history: "on" }, { brand: fixtureMd.brand, theme }).notes, []);
});

test("textures are drawn by the kit: a gradient or an inline SVG, never a file", () => {
  assert.equal(drawTexture("plain"), "none");
  for (const name of ["grain", "halftone", "grid", "mesh", "dither"]) {
    const v = drawTexture(name);
    assert.ok(/^(url\("data:image\/svg\+xml,|(repeating-)?(linear|radial|conic)-gradient\()/.test(v), `${name}: ${v}`);
    assert.ok(!/https?:/.test(v.replace("http://www.w3.org/2000/svg", "")), name);
    assert.equal(look.axes.texture[name]["--lz-texture"], v, name);
  }
});

test("components/tokens.css names every token of the contract, each with a comment line", async () => {
  const text = await readFile(join(COMPONENTS, "tokens.css"), "utf8");
  const all = [...BRAND_TOKENS, ...Object.values(LOOK_TOKENS).flat(), ...POINTER_TOKENS];
  assert.deepEqual([...new Set(text.match(/--lz-[a-z0-9-]+/g))].sort(), [...all].sort());
  for (const t of all) assert.ok(new RegExp(`^\\s+${t}\\s+\\S`, "m").test(text), t);
  assert.equal(text.replace(/\/\*[\s\S]*?\*\//g, "").trim(), "", "only a comment");
});

test("no em dash in the look files", async () => {
  const files = [
    ...(await readdir(join(COMPONENTS, "look"))).map((f) => join(COMPONENTS, "look", f)),
    ...(await readdir(fileURLToPath(new URL("../src/look/", import.meta.url)))).map((f) => fileURLToPath(new URL(`../src/look/${f}`, import.meta.url))),
    join(COMPONENTS, "tokens.css"),
  ];
  for (const f of files) assert.ok(!(await readFile(f, "utf8")).includes(String.fromCharCode(0x2014)), f);
});

test("an axis line with an unknown value says the line was not used, not that it is missing", () => {
  const theme = themeOf(fixtureMd.brand);
  const problems = ['Look: "shape: blobby" names shape value blobby; the values are straight, crisp, soft, round, pill, squircle, cut'];
  const axes = { ...look.presets.Swiss };
  delete axes.shape;
  const brand = { ...fixtureMd.brand, fonts: [{ name: "Geist, sans-serif", role: null }] };
  const r = resolveLook({ axes, preset: null, history: "on" }, { brand, theme, problems });
  assert.deepEqual(r.notes, ["## Look: the shape line names no shape value, so it takes the Classic value crisp."]);
  const missing = resolveLook({ axes, preset: null, history: "on" }, { brand, theme });
  assert.deepEqual(missing.notes, ["## Look has no line for shape, so it takes the Classic value crisp."]);
});

test("ground dark with dark colors under other names names them and --map", () => {
  const theme = { light: resolveTokens(fixtureMd.brand), dark: null, darkNames: ["navy dark"] };
  assert.throws(() => groundColors(theme, "dark"), (err) => {
    assert.deepEqual(err.problems, [
      '## Look sets ground: dark, but ## Brand has dark colors (navy dark) and none of them is read for ink, paper or action. Name them "<role> dark", map them with --map "ink dark=<name>", or add the lines "- Color: ink dark #ECEBE6", "- Color: paper dark #111318" and "- Color: action dark #8FA3F0".',
    ]);
    return true;
  });
});

test("the type note covers every type value, judging the display font for headlines", () => {
  const theme = themeOf(fixtureMd.brand);
  const noteAt = (fonts, type) => resolveLook({ axes: { ...look.presets.Swiss, type }, preset: null, history: "on" }, { brand: { ...fixtureMd.brand, fonts }, theme }).notes;
  const serifOnly = [{ name: "Lora, serif", role: null }];
  const sans = [{ name: "Geist, sans-serif", role: null }];
  assert.deepEqual(noteAt(serifOnly, "grotesk"), ["type grotesk changes how type is used; the Brand fonts are not sans-serif."]);
  assert.deepEqual(noteAt(serifOnly, "humanist"), ["type humanist changes how type is used; the Brand fonts are not sans-serif."]);
  assert.deepEqual(noteAt(sans, "grotesk"), []);
  assert.deepEqual(noteAt(sans, "serif"), ["type serif changes how type is used; the Brand fonts are not serif."]);
  assert.deepEqual(noteAt(sans, "contrast"), ["type contrast changes how type is used; the Brand fonts are not serif or display."]);
  assert.deepEqual(noteAt(serifOnly, "contrast"), []);
  // Serif display over a sans text font: the display font is judged for the display role, one note that names it.
  const mixed = [{ name: "Lora, serif", role: "display" }, { name: "Geist, sans-serif", role: "text" }];
  assert.deepEqual(noteAt(mixed, "grotesk"), ["type grotesk changes how type is used; the Brand display font is not sans-serif."]);
  // A monospace face whose name holds a sans family name is a monospace face, not a sans.
  const robotoMono = [{ name: "Roboto Mono", role: null }];
  assert.deepEqual(noteAt(robotoMono, "grotesk"), ["type grotesk changes how type is used; the Brand fonts are not sans-serif."]);
  assert.deepEqual(noteAt(robotoMono, "mono"), []);
  assert.deepEqual(noteAt(mixed, "serif"), []);
  // Classic reproduces 1.1 and keeps its exemption.
  assert.deepEqual(resolveLook({ axes: look.presets.Classic, preset: "Classic", history: "on" }, { brand: { ...fixtureMd.brand, fonts: serifOnly }, theme }).notes, []);
});

test("the swatch page of Brut says the fixture Brand display font does not carry its type", async () => {
  const { swatchBody } = await import("../scripts/contact-sheet.mjs");
  const { presetLook } = await import("../scripts/look-pages.mjs");
  const brut = await presetLook("Brut");
  const html = await swatchBody(brut, [], []);
  assert.ok(html.includes(`<p class="lzs-note lzs-type-note">type ${brut.axes.type} changes how type is used; the Brand display font is not sans-serif.</p>`), html.slice(0, 400));
});

test("the code of the code block is set in the Brand code font, through --lz-font-code", async () => {
  const css = await readFile(join(COMPONENTS, "elements", "code-block", "code-block.css"), "utf8");
  const sheet = /\[data-element="code-block"\] \[data-part="sheet"\] \{([^}]*)\}/.exec(css)[1];
  assert.match(sheet, /font-family: var\(--lz-font-code\);/);
  const code = /\[data-element="code-block"\] \[data-part="sheet"\] > code \{([^}]*)\}/.exec(css)[1];
  assert.match(code, /font-family: inherit;/);
});
