import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { brandFont, emptyBrand, isAssetGoal, isOptionsGoal, parseLazuliMd, parseSizes, readLazuliMd, rhythmAt } from "../src/project/lazuli-md.mjs";

const TEMPLATE = fileURLToPath(new URL("../templates/LAZULI.md", import.meta.url));

test("fresh template parses clean", async () => {
  const parsed = parseLazuliMd(await readFile(TEMPLATE, "utf8"));
  assert.equal(parsed.mode, "director");
  assert.equal(parsed.idea, null);
  assert.deepEqual(parsed.goals, []);
  assert.deepEqual(parsed.breaks, []);
  assert.deepEqual(parsed.decisions, []);
  assert.deepEqual(parsed.libraries, []);
  assert.deepEqual(parsed.references, []);
  assert.equal(parsed.moodboard, null);
  assert.deepEqual(parsed.problems, []);
});

test("goals and breaks parse", () => {
  const text = [
    "# LAZULI.md",
    "",
    "## Mode",
    "",
    "delegate",
    "",
    "## Goals",
    "",
    "- Piece: Home",
    "  - Target: ./index.html",
    "  - Understand: what it sells",
    "  - Feel: calm",
    "  - Do: sign up",
    "- Piece: Pricing",
    "  - Understand: the plans",
    "  - Feel: fair",
    "  - Do: pick one",
    "",
    "## Breaks",
    "",
    "- Rule: PA4",
    "  - Piece: Home",
    "  - Effect: louder hero",
    "  - Check: weight map",
    "  - Status: kept",
    "- Rule: RV2",
    "  - Piece: Pricing",
    "  - Effect: tension",
    "  - Check: eyes",
    "  - Status: trying",
    "",
  ].join("\n");
  assert.deepEqual(parseLazuliMd(text), {
    mode: "delegate",
    idea: null,
    audience: null,
    brand: { colors: [], fonts: [], symbols: [] },
    decisions: [],
    libraries: [],
    references: [],
    moodboard: null,
    look: { axes: null, preset: null, history: "on" },
    goals: [
      { piece: "Home", target: "./index.html", understand: "what it sells", feel: "calm", do: "sign up", rhythm: null, rhythmByWidth: [], size: null },
      { piece: "Pricing", target: null, understand: "the plans", feel: "fair", do: "pick one", rhythm: null, rhythmByWidth: [], size: null },
    ],
    breaks: [
      { rule: "PA4", piece: "Home", effect: "louder hero", check: "weight map", status: "kept", target: null },
      { rule: "RV2", piece: "Pricing", effect: "tension", check: "eyes", status: "trying", target: null },
    ],
    problems: [],
  });
});

test("hand-edited file parses", () => {
  const text =
    "\uFEFF# LAZULI.md\r\n\r\n## mode\r\n\r\n<!-- director or delegate -->\r\nDelegate\r\n\r\n## GOALS\r\n\r\n" +
    "* Piece: Home\r\n  * target: https://example.com/\r\n  * Understand: a\r\n  * Feel: b\r\n  * DO: c\r\n";
  const parsed = parseLazuliMd(text);
  assert.equal(parsed.mode, "delegate");
  assert.deepEqual(parsed.goals, [
    { piece: "Home", target: "https://example.com/", understand: "a", feel: "b", do: "c", rhythm: null, rhythmByWidth: [], size: null },
  ]);
  assert.deepEqual(parsed.breaks, []);
  assert.deepEqual(parsed.problems, []);
});

test("a comment holding both mode words does not decide the mode", () => {
  const text = "## Mode\n\n<!-- director: you decide.\ndelegate: the kit decides. -->\n\ndirector\n";
  assert.equal(parseLazuliMd(text).mode, "director");
});

test("missing sections and empty input never throw", () => {
  for (const text of ["", "   \n", "# only a title\n", "## Goals\n", "## Breaks\n- Rule: X\n"]) {
    const parsed = parseLazuliMd(text);
    assert.ok(Array.isArray(parsed.goals) && Array.isArray(parsed.breaks) && Array.isArray(parsed.problems));
  }
  assert.equal(parseLazuliMd("").mode, null);
});

test("placeholder goals are skipped", () => {
  const text = "## Goals\n\n- Piece: (name)\n  - Understand:\n- Piece:\n  - Feel: x\n";
  assert.deepEqual(parseLazuliMd(text).goals, []);
});

test("bad mode is a problem", () => {
  const parsed = parseLazuliMd("## Mode\n\nboth\n");
  assert.equal(parsed.mode, null);
  assert.deepEqual(parsed.problems, ["Mode must be director or delegate"]);
});

test("bad break status is a problem", () => {
  const parsed = parseLazuliMd("## Breaks\n\n- Rule: PA4\n  - Piece: Home\n  - Status: maybe\n");
  assert.equal(parsed.breaks.length, 1);
  assert.equal(parsed.breaks[0].status, null);
  assert.deepEqual(parsed.problems, ["Break PA4: status must be trying, kept, reverted or superseded"]);
});

test("readLazuliMd returns null without a file", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "lazuli-md-"));
  assert.equal(await readLazuliMd(cwd), null);
});

test("readLazuliMd reads LAZULI.md, else lazuli.md", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "lazuli-md-"));
  await writeFile(join(cwd, "lazuli.md"), "## Mode\n\ndelegate\n", "utf8");
  assert.equal((await readLazuliMd(cwd)).mode, "delegate");
  await writeFile(join(cwd, "LAZULI.md"), "## Mode\n\ndirector\n", "utf8");
  assert.equal((await readLazuliMd(cwd)).mode, "director");
});

test("idea is read", () => {
  const text = "## Idea\n\nThe bakery's flour dust becomes a grain texture.\nEvery screen carries it.\n\nSecond paragraph.\n";
  assert.equal(parseLazuliMd(text).idea, "The bakery's flour dust becomes a grain texture. Every screen carries it.");
  const placeholder =
    "## Idea\n\nOne sentence that links something only this client has to a visual device. Every screen carries it.\n\n(write it here)\n\nReal idea.\n";
  assert.equal(parseLazuliMd(placeholder).idea, "Real idea.");
  assert.equal(parseLazuliMd("## Idea\n\n(write it here)\n").idea, null);
  assert.equal(parseLazuliMd("").idea, null);
});

test("decisions parse with followed and broken", () => {
  const text = [
    "## Decisions",
    "",
    "- Decision: Calmer hero",
    "  - Piece: Home",
    "  - Goal: feel calm",
    "  - Rule: PA4 followed",
    "  - Measure: weight map, hero 31%",
    "- Decision: Louder price",
    "  - Piece: Pricing",
    "  - Goal: do pick one",
    "  - Rule: RV2 broken",
    "  - Measure: eyes",
    "",
  ].join("\n");
  const parsed = parseLazuliMd(text);
  assert.deepEqual(parsed.decisions, [
    { decision: "Calmer hero", piece: "Home", goal: "feel calm", rule: "PA4", action: "followed", measure: "weight map, hero 31%", target: null },
    { decision: "Louder price", piece: "Pricing", goal: "do pick one", rule: "RV2", action: "broken", measure: "eyes", target: null },
  ]);
  assert.deepEqual(parsed.problems, []);
});

test("a bad decision rule is a problem", () => {
  const text = "## Decisions\n\n- Decision: Hero\n  - Piece: Home\n  - Rule: PA4 maybe\n- Decision: Nav\n  - Rule: PA1 followed\n";
  const parsed = parseLazuliMd(text);
  assert.equal(parsed.decisions[0].rule, "PA4 maybe");
  assert.equal(parsed.decisions[0].action, null);
  assert.equal(parsed.decisions[1].action, "followed");
  assert.deepEqual(parsed.problems, [
    'Decision "Hero": Rule must be a rule id followed by "followed", "broken" or "accepted", or "none"',
    'Decision "Nav": Piece is missing',
  ]);
});

test("a heading with extra text still maps", () => {
  const text = "## Goals (one per page)\n\n- Piece: Home\n  - Feel: calm\n\n## Mode:\n\ndelegate\n";
  const parsed = parseLazuliMd(text);
  assert.equal(parsed.goals.length, 1);
  assert.equal(parsed.goals[0].piece, "Home");
  assert.equal(parsed.mode, "delegate");
  assert.deepEqual(parsed.problems, []);
  assert.equal(parseLazuliMd("## Goalsmith\n\n- Piece: Home\n").goals.length, 0);
});

test("bold field names are read", () => {
  const text = "## Goals\n\n- **Piece:** Home\n  - **Understand:** a\n  - __Feel__: b\n  - **Do**: c\n";
  const parsed = parseLazuliMd(text);
  assert.deepEqual(parsed.goals, [{ piece: "Home", target: null, understand: "a", feel: "b", do: "c", rhythm: null, rhythmByWidth: [], size: null }]);
  assert.deepEqual(parsed.problems, []);
});

test("flat goal fields attach and are named", () => {
  const text = "## Goals\n\n- Piece: Home\n- Understand: a\n- Feel: b\n- Do: c\n";
  const parsed = parseLazuliMd(text);
  assert.deepEqual(parsed.goals, [{ piece: "Home", target: null, understand: "a", feel: "b", do: "c", rhythm: null, rhythmByWidth: [], size: null }]);
  assert.deepEqual(parsed.problems, ['Goal "Home": fields should be indented under Piece; read anyway']);
});

test("flat break and decision fields attach and are named", () => {
  const text = "## Goals\n\n- Piece: Home\n  - Feel: calm\n\n## Breaks\n\n- Rule: PA4\n- Piece: Home\n- Status: kept\n\n## Decisions\n\n- Decision: Hero\n- Piece: Home\n- Rule: PA4 followed\n";
  const parsed = parseLazuliMd(text);
  assert.equal(parsed.breaks[0].piece, "Home");
  assert.equal(parsed.breaks[0].status, "kept");
  assert.equal(parsed.decisions[0].piece, "Home");
  assert.equal(parsed.decisions[0].action, "followed");
  assert.equal(parsed.problems.length, 2);
  assert.match(parsed.problems[0], /^Break PA4: fields should be indented under Rule; read anyway$/);
  assert.match(parsed.problems[1], /^Decision "Hero": fields should be indented under Decision; read anyway$/);
});

test("an unclosed comment does not swallow the rest", () => {
  const text = "## Mode\n\n<!-- director or delegate\ndelegate\n\n## Goals\n\n- Piece: Home\n  - Feel: calm\n";
  const parsed = parseLazuliMd(text);
  assert.equal(parsed.mode, "delegate");
  assert.equal(parsed.goals.length, 1);
  assert.deepEqual(parsed.problems, [
    "LAZULI.md: a comment opened with <!-- on line 3 never closes; the text after it was read",
  ]);
});

test("break placeholders are skipped", () => {
  const text = "## Breaks\n\n- Rule: (rule id, for example PA4)\n  - Piece: (name)\n  - Status: (trying, kept or reverted)\n";
  const parsed = parseLazuliMd(text);
  assert.deepEqual(parsed.breaks, []);
  assert.deepEqual(parsed.problems, []);
  const filled = parseLazuliMd("## Breaks\n\n- Rule: PA4\n  - Status: (trying, kept or reverted)\n");
  assert.equal(filled.breaks[0].status, null);
  assert.deepEqual(filled.problems, []);
});

test("decorated mode lines are read", () => {
  for (const line of ["**delegate**", "Mode: delegate", "delegate.", "- **Mode:** Delegate"]) {
    assert.equal(parseLazuliMd(`## Mode\n\n${line}\n`).mode, "delegate", line);
  }
});

test("lines inside an entry that nothing reads are named", () => {
  const text = "## Goals\n\n- Notes: remember\n- Piece: Home\n  - Colour: blue\n  - Feel: calm\n";
  const parsed = parseLazuliMd(text);
  assert.equal(parsed.goals[0].feel, "calm");
  assert.deepEqual(parsed.problems, [
    'Goals: line not read: "Notes: remember"',
    'Goal "Home": field not read: "Colour: blue"',
  ]);
});

test("bullets written with + or a number are read", () => {
  const text = "## Goals\n\n+ Piece: Home\n  + Feel: calm\n2. Piece: Pricing\n   1. Do: pick\n";
  const parsed = parseLazuliMd(text);
  assert.deepEqual(parsed.goals.map((g) => [g.piece, g.feel, g.do]), [
    ["Home", "calm", ""],
    ["Pricing", "", "pick"],
  ]);
  assert.deepEqual(parsed.problems, []);
});

test("Key: value lines without a bullet are named, prose stays silent", () => {
  const text = "## Goals\n\nOne entry per screen or piece: what it must make people feel.\n\nPiece: Home\nFeel: calm\n";
  const parsed = parseLazuliMd(text);
  assert.deepEqual(parsed.goals, []);
  assert.deepEqual(parsed.problems, ['Goals: line not read: "Piece: Home"', 'Goals: line not read: "Feel: calm"']);
});

test("known sections at another heading level are read and named", () => {
  const text = "### Goals\n\n- Piece: Home\n  - Feel: calm\n\n# Mode\n\ndelegate\n";
  const parsed = parseLazuliMd(text);
  assert.equal(parsed.goals.length, 1);
  assert.equal(parsed.mode, "delegate");
  assert.deepEqual(parsed.problems, [
    'LAZULI.md: "### Goals" is not a level-2 heading; its text was read as the goals section',
    'LAZULI.md: "# Mode" is not a level-2 heading; its text was read as the mode section',
  ]);
  assert.deepEqual(parseLazuliMd("# LAZULI.md\n\n### Notes\n").problems, []);
});

test("filled fields under an empty head are named", () => {
  const goal = parseLazuliMd("## Goals\n\n- Piece:\n  - Feel: calm\n  - Do: (pick)\n");
  assert.deepEqual(goal.goals, []);
  assert.deepEqual(goal.problems, ['Goal with no Piece: Feel "calm" was not read']);
  const brk = parseLazuliMd("## Breaks\n\n- Rule:\n  - Effect: louder\n");
  assert.deepEqual(brk.problems, ['Break with no Rule: Effect "louder" was not read']);
  const dec = parseLazuliMd("## Decisions\n\n- Decision: (x)\n  - Measure: eyes\n");
  assert.deepEqual(dec.problems, ['Decision with no Decision: Measure "eyes" was not read']);
});

test("a duplicate field is named", () => {
  const parsed = parseLazuliMd("## Goals\n\n- Piece: Home\n  - Feel: calm\n  - Feel: loud\n");
  assert.equal(parsed.goals[0].feel, "calm");
  assert.deepEqual(parsed.problems, ['Goal "Home": Feel appears twice; the first was used']);
});

test("a field wrapped whole in emphasis loses the closing marker", () => {
  const parsed = parseLazuliMd("## Goals\n\n- **Piece: Home**\n  - __Feel: calm__\n  - **Do**: **pick**\n");
  assert.equal(parsed.goals[0].piece, "Home");
  assert.equal(parsed.goals[0].feel, "calm");
  assert.equal(parsed.goals[0].do, "**pick**");
});

test("a mode naming both words is ambiguous", () => {
  const parsed = parseLazuliMd("## Mode\n\ndirector or delegate\n");
  assert.equal(parsed.mode, null);
  assert.deepEqual(parsed.problems, ["Mode names both director and delegate; keep one"]);
});

test("a subheading that only starts with a section name stays content", () => {
  const a = "## Idea\n\nA grain texture.\n\n### Mode of delivery\n\nWe ship in weekly drops.\n\n## Mode\n\ndirector\n";
  const parsedA = parseLazuliMd(a);
  assert.equal(parsedA.mode, "director");
  assert.equal(parsedA.idea, "A grain texture.");
  assert.deepEqual(parsedA.problems, []);
  const b = "## Goals\n\n- Piece: Home\n  - Feel: calm\n\n### Decisions so far\n\n- Piece: Pricing\n  - Feel: fair\n";
  const parsedB = parseLazuliMd(b);
  assert.deepEqual(parsedB.goals.map((g) => g.piece), ["Home", "Pricing"]);
  assert.deepEqual(parsedB.decisions, []);
});

test("setext headings for known sections are read and named", () => {
  const parsed = parseLazuliMd("Goals\n-----\n\n- Piece: Home\n  - Feel: calm\n\nMode\n====\n\ndelegate\n");
  assert.equal(parsed.goals.length, 1);
  assert.equal(parsed.mode, "delegate");
  assert.equal(parsed.problems.length, 2);
  assert.match(parsed.problems[0], /^LAZULI\.md: "Goals" is underlined, not a level-2 heading/);
});

const rhythmGoal = (line) => `## Goals\n\n- Piece: Home\n  - Feel: calm\n  - Rhythm: ${line}\n`;

test("a rhythm map is read as lowercased beats", () => {
  const parsed = parseLazuliMd(rhythmGoal("Breathe, steady ,ACCELERATE, climax, breathe"));
  assert.deepEqual(parsed.goals[0].rhythm, ["breathe", "steady", "accelerate", "climax", "breathe"]);
  assert.deepEqual(parsed.problems, []);
});

test("an unknown beat leaves the map unread with a problem", () => {
  const parsed = parseLazuliMd(rhythmGoal("breathe, pause, climax"));
  assert.equal(parsed.goals[0].rhythm, null);
  assert.deepEqual(parsed.problems, ['Goal "Home": Rhythm beat "pause" is not one of breathe, steady, accelerate, climax; the map was not read']);
  // A map wrapped onto a second line arrives with an empty last beat and is refused, never read short.
  const wrapped = parseLazuliMd("## Goals\n\n- Piece: Home\n  - Rhythm: breathe, climax,\n    steady\n");
  assert.equal(wrapped.goals[0].rhythm, null);
  assert.ok(wrapped.problems.includes('Goal "Home": Rhythm beat "" is not one of breathe, steady, accelerate, climax; the map was not read'), wrapped.problems.join("\n"));
});

test("zero or two climaxes leave the map unread with a problem", () => {
  for (const line of ["breathe, steady, accelerate", "climax, breathe, Climax"]) {
    const parsed = parseLazuliMd(rhythmGoal(line));
    assert.equal(parsed.goals[0].rhythm, null);
    assert.deepEqual(parsed.problems, ['Goal "Home": Rhythm needs exactly one climax; the map was not read']);
  }
});

test("a placeholder rhythm is null and silent", () => {
  for (const line of ["(optional: one beat per section)", ""]) {
    const parsed = parseLazuliMd(rhythmGoal(line));
    assert.equal(parsed.goals[0].rhythm, null);
    assert.deepEqual(parsed.problems, []);
  }
  const absent = parseLazuliMd("## Goals\n\n- Piece: Home\n  - Feel: calm\n");
  assert.equal(absent.goals[0].rhythm, null);
});

const widthGoal = (...lines) => `## Goals\n\n- Piece: Home\n  - Rhythm: climax, steady\n${lines.map((l) => `  - ${l}\n`).join("")}`;

test("Rhythm up to lines are read by width, smallest bound first, and the plain line stays the map above them", () => {
  const parsed = parseLazuliMd(widthGoal("Rhythm up to 1024: Climax, steady, steady", "Rhythm up to 640 px: steady, climax, steady, steady"));
  assert.deepEqual(parsed.problems, []);
  assert.deepEqual(parsed.goals[0].rhythm, ["climax", "steady"]);
  assert.deepEqual(parsed.goals[0].rhythmByWidth, [
    { upTo: 640, beats: ["steady", "climax", "steady", "steady"] },
    { upTo: 1024, beats: ["climax", "steady", "steady"] },
  ]);
  const g = parsed.goals[0];
  assert.deepEqual(rhythmAt(g, 1440), { beats: ["climax", "steady"], upTo: null });
  assert.deepEqual(rhythmAt(g, 1025), { beats: ["climax", "steady"], upTo: null });
  assert.deepEqual(rhythmAt(g, 1024), { beats: ["climax", "steady", "steady"], upTo: 1024 });
  assert.deepEqual(rhythmAt(g, 768), { beats: ["climax", "steady", "steady"], upTo: 1024 });
  assert.deepEqual(rhythmAt(g, 390), { beats: ["steady", "climax", "steady", "steady"], upTo: 640 });
  // No plain line: above every bound there is no map.
  const only = parseLazuliMd("## Goals\n\n- Piece: Home\n  - Rhythm up to 1024: climax, steady\n").goals[0];
  assert.equal(only.rhythm, null);
  assert.equal(rhythmAt(only, 1440), null);
  assert.deepEqual(rhythmAt(only, 390), { beats: ["climax", "steady"], upTo: 1024 });
  assert.deepEqual(parseLazuliMd(rhythmGoal("climax")).goals[0].rhythmByWidth, []);
});

test("Rhythm up to lines: a repeated bound, a bound that is no width and a bad map are named and not read", () => {
  const twice = parseLazuliMd(widthGoal("Rhythm up to 1024: climax, steady, steady", "Rhythm up to 1024px: climax"));
  assert.deepEqual(twice.goals[0].rhythmByWidth, [{ upTo: 1024, beats: ["climax", "steady", "steady"] }]);
  assert.deepEqual(twice.problems, ['Goal "Home": Rhythm up to 1024 appears twice; the first was used']);
  const wide = parseLazuliMd(widthGoal("Rhythm up to tablet: climax", "Rhythm up to 0: climax"));
  assert.deepEqual(wide.goals[0].rhythmByWidth, []);
  assert.deepEqual(wide.problems, [
    'Goal "Home": "Rhythm up to tablet" needs a width in pixels, such as Rhythm up to 1024; the line was not read',
    'Goal "Home": "Rhythm up to 0" needs a width in pixels, such as Rhythm up to 1024; the line was not read',
  ]);
  const bad = parseLazuliMd(widthGoal("Rhythm up to 1024: steady, pause, climax", "Rhythm up to 640: steady, steady"));
  assert.deepEqual(bad.goals[0].rhythmByWidth, []);
  assert.deepEqual(bad.problems, [
    'Goal "Home": Rhythm up to 1024 beat "pause" is not one of breathe, steady, accelerate, climax; the map was not read',
    'Goal "Home": Rhythm up to 640 needs exactly one climax; the map was not read',
  ]);
});

const AUDIENCE_TEMPLATE_OLD = "Who uses it, their age range, country and context of use.";
const AUDIENCE_TEMPLATE_NEW = "Who uses it, their age range, country, device and context of use. The simulated task walks the main task as this person.";

test("audience is read from its section", () => {
  const text = "# LAZULI.md\n\n## Audience\n\nParents of toddlers, 28 to 40, Brazil.\n\nMostly on a phone, one-handed.\n\n## Mode\n\ndirector\n";
  const parsed = parseLazuliMd(text);
  assert.equal(parsed.audience, "Parents of toddlers, 28 to 40, Brazil. Mostly on a phone, one-handed.");
  assert.deepEqual(parsed.problems, []);
});

test("the template audience text is null, and the old template sentence too", async () => {
  const tpl = await readFile(TEMPLATE, "utf8");
  assert.ok(tpl.includes(AUDIENCE_TEMPLATE_NEW));
  assert.equal(parseLazuliMd(tpl).audience, null);
  assert.equal(parseLazuliMd(tpl.replace(AUDIENCE_TEMPLATE_NEW, AUDIENCE_TEMPLATE_OLD)).audience, null);
});

test("an empty or placeholder audience is null", () => {
  assert.equal(parseLazuliMd("## Audience\n\n").audience, null);
  assert.equal(parseLazuliMd("## Audience\n\n(to fill in)\n").audience, null);
});

test("a missing Audience section is null", () => {
  assert.equal(parseLazuliMd("## Mode\n\ndirector\n").audience, null);
});

test("brand tokens are read from the Brand section", () => {
  const text = [
    "## Brand",
    "",
    "Calm and exact, like a harbour logbook.",
    "",
    "- Color: ink #1A1A1A",
    "- Personality: calm",
    "- Color: #23399A",
    "",
    "Logos already fixed:",
    "",
    "* Font: Inter",
    "- Font: Source Serif 4 (text)",
    "- Color: sea #0aF",
    "- Symbol: brand/symbol.svg",
    "- Symbol: brand/symbol small.svg (up to 32 px)",
    "- **Color: sand #F5E6C8**",
    "- Symbol: (path or URL)",
    "- Color: (name and hex)",
    "",
  ].join("\n");
  const parsed = parseLazuliMd(text);
  assert.deepEqual(parsed.brand, {
    colors: [
      { name: "ink", hex: "#1a1a1a" },
      { name: "", hex: "#23399a" },
      { name: "sea", hex: "#00aaff" },
      { name: "sand", hex: "#f5e6c8" },
    ],
    fonts: [{ name: "Inter", role: null }, { name: "Source Serif 4", role: "text" }],
    symbols: [
      { file: "brand/symbol.svg", upTo: null },
      { file: "brand/symbol small.svg", upTo: 32 },
    ],
  });
  assert.deepEqual(parsed.problems, []);
});

test("the template Brand text gives empty tokens", async () => {
  const tpl = await readFile(TEMPLATE, "utf8");
  assert.deepEqual(parseLazuliMd(tpl).brand, { colors: [], fonts: [], symbols: [] });
  assert.deepEqual(parseLazuliMd("").brand, { colors: [], fonts: [], symbols: [] });
  assert.deepEqual(parseLazuliMd("## Brand\n\nWarm, plain, local.\n").brand, { colors: [], fonts: [], symbols: [] });
});

test("the empty brand is a fresh object each time", () => {
  const a = emptyBrand();
  assert.deepEqual(a, { colors: [], fonts: [], symbols: [] });
  a.colors.push({ name: "x", hex: "#000000" });
  assert.deepEqual(emptyBrand(), { colors: [], fonts: [], symbols: [] });
});

test("a bad color, a second main symbol and a bad range are named problems", () => {
  const text = [
    "## Brand",
    "",
    "- Color: warm and calm",
    "- Color: ink #1a1a1a1",
    "- Symbol: brand/a.svg",
    "- Symbol: brand/b.svg",
    "- Symbol: brand/c.svg (16 to 32 px)",
    "- Symbol: brand/d.svg (up to 0 px)",
    "",
  ].join("\n");
  const parsed = parseLazuliMd(text);
  assert.deepEqual(parsed.brand, { colors: [], fonts: [], symbols: [{ file: "brand/a.svg", upTo: null }] });
  assert.deepEqual(parsed.problems, [
    'Brand: "Color: warm and calm" needs a hex color such as #23399A; it was not read',
    'Brand: "Color: ink #1a1a1a1" needs a hex color such as #23399A; it was not read',
    'Brand: only one Symbol line can be the main symbol (the others say up to <n> px); "brand/b.svg" was not read',
    'Brand: "Symbol: brand/c.svg (16 to 32 px)" has a size range that is not "(up to <n> px)"; it was not read',
    'Brand: "Symbol: brand/d.svg (up to 0 px)" has a size range that is not "(up to <n> px)"; it was not read',
  ]);
});

test("sizes parse squares, canvases and mixed lists", () => {
  const sq = (n) => ({ width: n, height: n });
  assert.deepEqual(parseSizes("16, 32, 180, 512"), [sq(16), sq(32), sq(180), sq(512)]);
  assert.deepEqual(parseSizes("1200x630"), [{ width: 1200, height: 630 }]);
  assert.deepEqual(parseSizes("1080x1080, 1080x1920"), [sq(1080), { width: 1080, height: 1920 }]);
  assert.deepEqual(parseSizes("16, 16x16, 32, 16"), [sq(16), sq(32)]);
  assert.deepEqual(parseSizes("16,4000"), [sq(16), sq(4000)]);
  for (const bad of ["0", "12", "5000x10", "abc", "", "16, 32,", "16 32", "1200 x 630", "16.5", "-16", "4001"]) {
    assert.equal(parseSizes(bad), null, bad);
  }
});

test("a goal Size is read and a bad one is a named problem", () => {
  const text = [
    "## Goals",
    "",
    "- Piece: Open Graph image",
    "  - Target: ./pieces/og.html",
    "  - Size: 1200x630",
    "- Piece: Favicon set",
    "  - Size: (derived pieces only: the canvas in pixels)",
    "- Piece: Post",
    "  - Size: 1080 by 1080",
    "",
  ].join("\n");
  const parsed = parseLazuliMd(text);
  assert.deepEqual(
    parsed.goals.map((g) => g.size),
    [[{ width: 1200, height: 630 }], null, null],
  );
  assert.deepEqual(parsed.problems, ['Goal "Post": Size "1080 by 1080" is not a list such as 1200x630 or 16, 32, 180; it was not read']);
});

test("a piece or symbol goal is an asset goal; a page goal is not", () => {
  const goal = (target, size = null) => ({ piece: "x", target, understand: "", feel: "", do: "", rhythm: null, rhythmByWidth: [], size });
  assert.equal(isAssetGoal(goal("./og.html", [{ width: 1200, height: 630 }])), true);
  for (const t of ["brand/symbol.svg", "a.PNG", "favicon.ico", "x.jpg", "x.jpeg", "x.webp", "https://e.com/logo.svg?v=2"]) {
    assert.equal(isAssetGoal(goal(t)), true, t);
  }
  for (const t of ["./index.html", "https://example.com/", null, "./svg-guide.html"]) {
    assert.equal(isAssetGoal(goal(t)), false, String(t));
  }
});

test("LAZULI.md with an accepted decision and a none decision parses with no problem", () => {
  const text = "## Decisions\n\n- Decision: Long lines stay\n  - Piece: Home\n  - Goal: g\n  - Rule: tr1 accepted\n  - Measure: m\n- Decision: Ship in two steps\n  - Piece: Home\n  - Goal: g\n  - Rule: None\n  - Measure: m\n";
  const parsed = parseLazuliMd(text);
  assert.deepEqual(parsed.problems, []);
  assert.deepEqual(parsed.decisions.map((d) => [d.rule, d.action]), [["TR1", "accepted"], ["none", "none"]]);
});

test("a 1.0.1 LAZULI.md parses with no new problem", async () => {
  const parsed = parseLazuliMd(await readFile(fileURLToPath(new URL("./fixtures/lazuli-md/filled-1.0.1.md", import.meta.url)), "utf8"));
  assert.deepEqual(parsed.problems, []);
  assert.deepEqual(parsed.goals.map((g) => [g.piece, g.target, isOptionsGoal(g)]), [["Home", "./index.html", false], ["Open Graph", "./og.html", false]]);
  assert.deepEqual(parsed.breaks, [{ rule: "PA11", piece: "Home", effect: "a dark sea band on top anchors the page", check: "check-design on ./index.html and a separate reviewer", status: "trying", target: null }]);
  assert.deepEqual(parsed.decisions, [{ decision: "Grid: twelve columns, the wave crosses them", piece: "Home", goal: "calm", rule: "UG1", action: "followed", measure: "the options sheet", target: null }]);
});

test("a break and a decision read an optional Target; a goal with * is an options goal", () => {
  const text = [
    "## Goals",
    "",
    "- Piece: Options",
    "  - Target: ./options/*.html",
    "",
    "## Breaks",
    "",
    "- Rule: PA11",
    "  - Piece: Options",
    "  - Target: ./options/a.html",
    "  - Effect: e",
    "  - Check: c",
    "  - Status: trying",
    "",
    "## Decisions",
    "",
    "- Decision: d",
    "  - Piece: Options",
    "  - Target: ./options/b.html",
    "  - Goal: g",
    "  - Rule: none",
    "  - Measure: m",
    "",
  ].join("\n");
  const parsed = parseLazuliMd(text);
  assert.deepEqual(parsed.problems, []);
  assert.equal(isOptionsGoal(parsed.goals[0]), true);
  assert.equal(isOptionsGoal({ piece: "Home", target: "./index.html" }), false);
  assert.equal(isOptionsGoal({ piece: "Loose", target: null }), false);
  assert.equal(parsed.breaks[0].target, "./options/a.html");
  assert.equal(parsed.decisions[0].target, "./options/b.html");
});

test("a glob in a break or decision Target and an options goal that is not a relative path are problems", () => {
  const text = [
    "## Goals",
    "",
    "- Piece: Far",
    "  - Target: https://example.com/options/*.html",
    "- Piece: Abs",
    "  - Target: /work/options/*.html",
    "- Piece: Url",
    "  - Target: file:///work/options/*.html",
    "- Piece: Near",
    "  - Target: options/*.html",
    "",
    "## Breaks",
    "",
    "- Rule: PA11",
    "  - Piece: Near",
    "  - Target: ./options/*.html",
    "  - Effect: e",
    "  - Check: c",
    "  - Status: trying",
    "",
    "## Decisions",
    "",
    "- Decision: d",
    "  - Piece: Near",
    "  - Target: options/*.html",
    "  - Goal: g",
    "  - Rule: none",
    "  - Measure: m",
    "",
  ].join("\n");
  assert.deepEqual(parseLazuliMd(text).problems, [
    'Goal "Far": Target https://example.com/options/*.html covers option files but is not a relative path, so it matches no file',
    'Goal "Abs": Target /work/options/*.html covers option files but is not a relative path, so it matches no file',
    'Goal "Url": Target file:///work/options/*.html covers option files but is not a relative path, so it matches no file',
    "Break PA11: Target ./options/*.html holds a *, but a break names one file, so it never applies",
    'Decision "d": Target options/*.html holds a *, but a decision names one file, so it never applies',
  ]);
});

const GOAL_HOME = "## Goals\n\n- Piece: Home\n  - Target: ./index.html\n  - Understand: a\n  - Feel: b\n  - Do: c\n\n";

test("a live break whose piece matches no goal is a problem line", () => {
  for (const status of ["trying", "kept"]) {
    const parsed = parseLazuliMd(`${GOAL_HOME}## Breaks\n\n- Rule: PA4\n  - Piece: Pricing\n  - Status: ${status}\n`);
    assert.deepEqual(parsed.problems, ['Break PA4: Piece "Pricing" matches no goal under ## Goals, so it never applies. If the piece is gone, set its status to superseded with record-break.']);
  }
  const same = parseLazuliMd(`${GOAL_HOME}## Breaks\n\n- Rule: PA4\n  - Piece: home\n  - Status: kept\n`);
  assert.deepEqual(same.problems, []);
});

test("a superseded break on a missing piece is no problem", () => {
  const parsed = parseLazuliMd(`${GOAL_HOME}## Breaks\n\n- Rule: PA4\n  - Piece: Pricing\n  - Status: superseded\n`);
  assert.equal(parsed.breaks[0].status, "superseded");
  assert.deepEqual(parsed.problems, []);
});

test("a superseded break on a piece that still has a goal is no problem", () => {
  const parsed = parseLazuliMd(`${GOAL_HOME}## Breaks

- Rule: PA4
  - Piece: Home
  - Status: superseded
`);
  assert.equal(parsed.breaks[0].status, "superseded");
  assert.deepEqual(parsed.problems, []);
});

const brandOf = (...fontLines) => parseLazuliMd(["## Brand", "", ...fontLines.map((l) => `- ${l}`), ""].join("\n"));

test("Font with (display) and (text) roles", () => {
  const p = brandOf("Font: Satoshi (display)", "Font: Inter (text)");
  assert.deepEqual(p.brand.fonts, [{ name: "Satoshi", role: "display" }, { name: "Inter", role: "text" }]);
  assert.deepEqual(p.problems, []);
  assert.equal(brandFont(p.brand, "display"), "Satoshi");
  assert.equal(brandFont(p.brand, "text"), "Inter");
});

test("a Font with no role serves both roles", () => {
  const p = brandOf("Font: Inter");
  assert.deepEqual(p.problems, []);
  assert.equal(brandFont(p.brand, "display"), "Inter");
  assert.equal(brandFont(p.brand, "text"), "Inter");
  assert.equal(brandFont(emptyBrand(), "text"), null);
  const q = brandOf("Font: Inter", "Font: Satoshi (display)");
  assert.equal(brandFont(q.brand, "display"), "Satoshi");
  assert.equal(brandFont(q.brand, "text"), "Inter");
});

test("two role-less Fonts: the first serves both and the second is named", () => {
  const p = brandOf("Font: Inter", "Font: Georgia");
  assert.deepEqual(p.problems, ['Brand: "Font: Georgia" has no role and another Font with no role came first; write (display) or (text)']);
  assert.equal(brandFont(p.brand, "display"), "Inter");
  assert.equal(brandFont(p.brand, "text"), "Inter");
});

test("an unknown Font role is named and read without a role", () => {
  const p = brandOf("Font: Inter (heading)");
  assert.deepEqual(p.problems, ['Brand: "Font: Inter (heading)" has a role that is not (display), (text) or (code); it was read without a role']);
  assert.deepEqual(p.brand.fonts, [{ name: "Inter", role: null }]);
});

test("a Font value with a comma keeps the comma", () => {
  const p = brandOf("Font: Georgia, serif (display)");
  assert.deepEqual(p.brand.fonts, [{ name: "Georgia, serif", role: "display" }]);
  assert.equal(brandFont(p.brand, "display"), "Georgia, serif");
  assert.deepEqual(p.problems, []);
});

test("libraries parse with their fields, statuses and reason", () => {
  const text = [
    "## Libraries",
    "",
    "- Library: Radix Primitives",
    "  - Source: https://github.com/radix-ui/primitives",
    "  - License: MIT",
    "  - Use: dialogs and menus of the account pages",
    "  - Status: approved",
    "- Library: Chart kit",
    "  - Source: https://example.com/chart-kit",
    "  - License: AGPL-3.0-only",
    "  - Use: the usage chart",
    "  - Status: Unblocked",
    "  - Reason: the client said yes, 2026-12-01",
    "- Library: Old menu",
    "  - Status: removed",
    "  - Reason: (why)",
    "",
  ].join("\n");
  const parsed = parseLazuliMd(text);
  assert.deepEqual(parsed.libraries, [
    { name: "Radix Primitives", source: "https://github.com/radix-ui/primitives", license: "MIT", use: "dialogs and menus of the account pages", status: "approved", reason: "" },
    { name: "Chart kit", source: "https://example.com/chart-kit", license: "AGPL-3.0-only", use: "the usage chart", status: "unblocked", reason: "the client said yes, 2026-12-01" },
    { name: "Old menu", source: "", license: "", use: "", status: "removed", reason: "" },
  ]);
  assert.deepEqual(parsed.problems, []);
});

test("a library with an unknown status or unblocked without a Reason is named", () => {
  const text = "## Libraries\n\n- Library: A\n  - Status: maybe\n- Library: B\n  - Status: unblocked\n- Library: C\n  - Status: unblocked\n  - Reason: (the person's words and the date)\n";
  const parsed = parseLazuliMd(text);
  assert.deepEqual(parsed.libraries.map((l) => [l.name, l.status]), [["A", null], ["B", "unblocked"], ["C", "unblocked"]]);
  assert.deepEqual(parsed.problems, [
    'Library "A": status must be proposed, approved, unblocked or removed',
    'Library "B": status unblocked needs a Reason',
    'Library "C": status unblocked needs a Reason',
  ]);
});

test("a placeholder library stays silent; unread lines and flat fields are named", () => {
  assert.deepEqual(parseLazuliMd("## Libraries\n\n- Library: (name)\n  - Source: (link)\n  - Note: x\n").problems, []);
  const parsed = parseLazuliMd("## Libraries\n\n- Library: A\n  - Source: s\n  - Note: x\n- Use: menus\nLicense: MIT\n- stray\n");
  assert.deepEqual(parsed.libraries.map((l) => [l.name, l.use]), [["A", "menus"]]);
  assert.deepEqual(parsed.problems, [
    'Library "A": fields should be indented under Library; read anyway',
    'Library "A": field not read: "Note: x"',
    'Libraries: line not read: "License: MIT"',
    'Libraries: line not read: "stray"',
  ]);
  assert.deepEqual(parseLazuliMd("## Libraries\n\n- Library:\n  - License: MIT\n").problems, ['Library with no Library: License "MIT" was not read']);
});

test("references parse with their kind and the Take and Avoid lists", () => {
  const text = [
    "## References",
    "",
    "- Reference: calm editorial opening",
    "  - Source: https://example.com",
    "  - Kind: site",
    "  - Take: type, Rhythm, type",
    "  - Avoid: palette",
    "  - Measured: .lazuli/references/calm-editorial-opening.json",
    "- Reference: Blue swatch",
    "  - Source: moodboard/swatch.png",
    "  - Kind: Moodboard",
    "  - Take: (what to lean on)",
    "- Reference: Listed site",
    "  - Source: https://example.org",
    "  - Kind: gallery",
    "",
  ].join("\n");
  const parsed = parseLazuliMd(text);
  assert.deepEqual(parsed.references, [
    { name: "calm editorial opening", source: "https://example.com", kind: "site", take: ["type", "rhythm"], avoid: ["palette"], measured: ".lazuli/references/calm-editorial-opening.json" },
    { name: "Blue swatch", source: "moodboard/swatch.png", kind: "moodboard", take: [], avoid: [], measured: "" },
    { name: "Listed site", source: "https://example.org", kind: "gallery", take: [], avoid: [], measured: "" },
  ]);
  assert.deepEqual(parsed.problems, []);
});

test("a reference with an unknown kind or an unknown Take or Avoid word is named", () => {
  const text = "## References\n\n- Reference: A\n  - Kind: blog\n  - Take: type, mood\n  - Avoid: Colour\n";
  const parsed = parseLazuliMd(text);
  assert.deepEqual(parsed.references, [{ name: "A", source: "", kind: null, take: ["type"], avoid: [], measured: "" }]);
  assert.deepEqual(parsed.problems, [
    'Reference "A": Kind must be site, moodboard or gallery',
    'Reference "A": Take "mood" is not one of palette, type, rhythm, composition, weight; it was not read',
    'Reference "A": Avoid "Colour" is not one of palette, type, rhythm, composition, weight; it was not read',
  ]);
});

test("a placeholder reference stays silent; unread lines and flat fields are named", () => {
  assert.deepEqual(parseLazuliMd("## References\n\n- Reference: (name)\n  - Kind: (site)\n  - Note: x\n").problems, []);
  const parsed = parseLazuliMd("## References\n\n- Reference: A\n  - Source: s\n  - Note: x\n- Kind: site\nTake: type\n- stray\n");
  assert.deepEqual(parsed.references.map((r) => [r.name, r.kind]), [["A", "site"]]);
  assert.deepEqual(parsed.problems, [
    'Reference "A": fields should be indented under Reference; read anyway',
    'Reference "A": field not read: "Note: x"',
    'References: line not read: "Take: type"',
    'References: line not read: "stray"',
  ]);
  assert.deepEqual(parseLazuliMd("## References\n\n- Reference:\n  - Kind: site\n").problems, ['Reference with no Reference: Kind "site" was not read']);
});

test("the moodboard is one line: a placeholder is silent, a second line is named", () => {
  assert.equal(parseLazuliMd("## Moodboard\n\n(the path of your moodboard folder)\n").moodboard, null);
  assert.equal(parseLazuliMd("## Moodboard\n\n- `D:/boards/bakery`\n").moodboard, "D:/boards/bakery");
  const parsed = parseLazuliMd("## Moodboard\n\n./moodboard\nand some notes\n");
  assert.equal(parsed.moodboard, "./moodboard");
  assert.deepEqual(parsed.problems, ['Moodboard: line not read: "and some notes"']);
});

test("## Look reads axis lines, a preset, an override after it and history off", () => {
  const axes = parseLazuliMd("## Look\n\n- shape: pill\n- depth: flat\n").look;
  assert.deepEqual(axes, { axes: { shape: "pill", depth: "flat" }, preset: null, history: "on" });
  const studio = parseLazuliMd("## Look\n\n- preset: Studio\n");
  assert.deepEqual(studio.look, {
    axes: { shape: "pill", depth: "layered", type: "humanist", density: "airy", motion: "springy", texture: "grain", ground: "tinted" },
    preset: "Studio",
    history: "on",
  });
  assert.deepEqual(studio.problems, []);
  const over = parseLazuliMd("## Look\n\n- preset: studio\n- Ground: Dark\n- history: off\n").look;
  assert.deepEqual(over, {
    axes: { shape: "pill", depth: "layered", type: "humanist", density: "airy", motion: "springy", texture: "grain", ground: "dark" },
    preset: "Studio",
    history: "off",
  });
  assert.deepEqual(parseLazuliMd("## Look\n\n- history: off\n").look, { axes: null, preset: null, history: "off" });
  assert.deepEqual(parseLazuliMd("# none\n").look, { axes: null, preset: null, history: "on" });
});

test("only a heading that reads exactly Look is the Look", () => {
  const feel = parseLazuliMd("## Look and feel\n\n- preset: Brut\n- shape: pill\n");
  assert.deepEqual(feel.look, { axes: null, preset: null, history: "on" });
  assert.deepEqual(feel.problems, []);
  assert.equal(parseLazuliMd("## look\n\n- preset: Brut\n").look.preset, "Brut");
});

test("## Look names an unknown value with its line and an unknown axis", () => {
  const parsed = parseLazuliMd("## Look\n\n- shape: blobby\n- sparkle: high\n- motion: calm\n");
  assert.deepEqual(parsed.look, { axes: { motion: "calm" }, preset: null, history: "on" });
  assert.deepEqual(parsed.problems, [
    'Look: "shape: blobby" names shape value blobby; the values are straight, crisp, soft, round, pill, squircle, cut',
    'Look: unknown axis "sparkle"',
  ]);
  assert.deepEqual(parseLazuliMd("## Look\n\n- preset: Nope\n").problems, [
    'Look: "preset: Nope" names preset value Nope; the values are Atelier, Ledger, Circuit, Tactile, Brut, Swiss, Press, Lumen, Studio, Signal, Kinetic, Garden, Classic',
  ]);
});

test("the template Look block is a comment that names suggest-look", async () => {
  const text = await readFile(TEMPLATE, "utf8");
  const block = text.slice(text.indexOf("## Look"), text.indexOf("\n## ", text.indexOf("## Look") + 1));
  assert.ok(block.includes("lazuli suggest-look"), block);
  assert.equal(block.split("\n").filter((l) => l.startsWith("<!--")).length, 1, block);
  assert.deepEqual(parseLazuliMd(text).look, { axes: null, preset: null, history: "on" });
});

test("a Font with (code) is the code font: it serves neither display nor text, and a role-less Font does not serve code", () => {
  const p = brandOf("Font: Satoshi (display)", "Font: Inter (text)", "Font: JetBrains Mono, monospace (code)");
  assert.deepEqual(p.problems, []);
  assert.deepEqual(p.brand.fonts[2], { name: "JetBrains Mono, monospace", role: "code" });
  assert.equal(brandFont(p.brand, "code"), "JetBrains Mono, monospace");
  assert.equal(brandFont(p.brand, "display"), "Satoshi");
  assert.equal(brandFont(p.brand, "text"), "Inter");
  const q = brandOf("Font: IBM Plex Mono (code)", "Font: Inter");
  assert.deepEqual(q.problems, []);
  assert.equal(brandFont(q.brand, "display"), "Inter");
  assert.equal(brandFont(q.brand, "text"), "Inter");
  assert.equal(brandFont(q.brand, "code"), "IBM Plex Mono");
  assert.equal(brandFont(brandOf("Font: Inter").brand, "code"), null);
});

test("a Color line with a note after the hex reads the hex and leaves the note out; a line with no valid hex is still refused", () => {
  const p = parseLazuliMd(["## Brand", "", "- Color: action #23399A (navy, buttons)", "- Color: ink #1a1a1a text and rules", "- Color: paper #fff, the page", ""].join("\n"));
  assert.deepEqual(p.problems, []);
  assert.deepEqual(p.brand.colors, [
    { name: "action", hex: "#23399a" },
    { name: "ink", hex: "#1a1a1a" },
    { name: "paper", hex: "#ffffff" },
  ]);
  for (const bad of ["Color: navy (buttons)", "Color: ink #1a1a1a1 (dark)", "Color: ink #12345g", "Color: ink #1a1a1ax note"]) {
    const q = parseLazuliMd(["## Brand", "", `- ${bad}`, ""].join("\n"));
    assert.deepEqual(q.problems, [`Brand: "${bad}" needs a hex color such as #23399A; it was not read`], bad);
    assert.deepEqual(q.brand.colors, []);
  }
});
