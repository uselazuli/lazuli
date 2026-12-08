import { test } from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import YAML from "yaml";
import { loadKit, KIT_RULES_DIR } from "../src/rules/load.mjs";
import { COMMANDS, HELPERS, availableCommands } from "../src/commands/catalog.mjs";
import { privateStrings, privateHits, PRIVATE_SKIP } from "./helpers/private.mjs";
import { findProcessRefs } from "../src/rules/public-text.mjs";
import { SECTIONS_1_1 } from "../src/commands/add.mjs";

const EMDASH = String.fromCharCode(0x2014);
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const skillsDir = join(root, "skills");

async function walk(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else out.push(p);
  }
  return out;
}

// Frontmatter read with a strict YAML parser, as a host that validates skills would read it.
function frontmatter(text, name = "") {
  const m = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  assert.ok(m, "frontmatter missing");
  let fields;
  assert.doesNotThrow(() => {
    fields = YAML.parse(m[1]);
  }, `${name} frontmatter is not valid YAML`);
  return { fields, body: m[2] };
}

const folders = (await readdir(skillsDir, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name);

test("every skill has valid frontmatter, parsed as strict YAML", async () => {
  assert.ok(folders.includes("lazuli"));
  for (const f of folders) {
    const { fields } = frontmatter((await readFile(join(skillsDir, f, "SKILL.md"), "utf8")).replace(/\r\n/g, "\n"), f);
    assert.equal(fields.name, f, `${f} name`);
    assert.ok(fields.description.startsWith("Use when"), `${f} description starts with Use when`);
    assert.ok(fields.description.length >= 40 && fields.description.length <= 400, `${f} description length ${fields.description.length}`);
  }
});

const kit = await loadKit({ dirs: [KIT_RULES_DIR] });
const routerText = (await readFile(join(skillsDir, "lazuli", "SKILL.md"), "utf8")).replace(/\r\n/g, "\n");

function section(text, heading) {
  const lines = text.split("\n");
  const start = lines.findIndex((l) => l.trim() === `## ${heading}`);
  if (start < 0) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => l.startsWith("## "));
  return (end < 0 ? rest : rest.slice(0, end)).join("\n");
}

test("every area manifest skill has a folder, and every rule's skill is in its area manifest", () => {
  assert.ok(kit.areas.length > 0);
  for (const a of kit.areas) {
    for (const s of a.skills) assert.ok(folders.includes(s), `${a.area} lists ${s} but skills/${s} does not exist`);
  }
  for (const r of kit.rules) {
    const area = kit.areas.find((a) => a.area === r.area);
    assert.ok(area.skills.includes(r.skill), `${r.id} -> ${r.skill} is not in ${r.area}/_area.yaml`);
  }
});

test("area skill bodies are under 80 lines", async () => {
  for (const a of kit.areas) {
    for (const f of a.skills) {
      const { body } = frontmatter((await readFile(join(skillsDir, f, "SKILL.md"), "utf8")).replace(/\r\n/g, "\n"));
      assert.ok(body.trim().split("\n").length < 80, `${f} body lines`);
    }
  }
});

test("rule ids mentioned in a lazuli-<area>-* skill exist and belong to that area", async () => {
  const ids = new Set(kit.rules.map((r) => r.id));
  for (const a of kit.areas) {
    // A hex color (#DC2626) is never a rule id: the data prefixes DC and DD are also hex digits.
    const idPattern = new RegExp(`(?<!#)\\b(?:${a.prefixes.join("|")})\\d+\\b`, "g");
    const areaSkills = folders.filter((n) => n.startsWith(`lazuli-${a.area}-`));
    // An area with no skills in its manifest needs none on disk.
    if (a.skills.length > 0) assert.ok(areaSkills.length > 0, `${a.area} has lazuli-${a.area}-* skills`);
    for (const f of areaSkills) {
      const text = await readFile(join(skillsDir, f, "SKILL.md"), "utf8");
      const mentioned = text.match(idPattern) ?? [];
      assert.ok(mentioned.length > 0, `${f} mentions rule ids`);
      for (const id of mentioned) assert.ok(ids.has(id), `${f}: unknown rule ${id}`);
    }
  }
});

test("the router commands table lists exactly the available commands, in order", () => {
  const body = section(routerText, "Commands");
  assert.ok(body, "router has a ## Commands section");
  const names = body
    .split("\n")
    .filter((l) => /^\|\s*`/.test(l))
    .map((l) => l.match(/^\|\s*`([a-z-]+)/)[1]);
  assert.deepEqual(names, availableCommands().map((c) => c.name));
});

test("each available agent command has its own section in the router", () => {
  for (const c of availableCommands().filter((x) => x.runs === "agent")) {
    assert.ok(section(routerText, c.name) !== null, `router lacks ## ${c.name}`);
  }
});

test("the router Areas section names every area with its summary and skills", () => {
  const body = section(routerText, "Areas");
  assert.ok(body, "router has a ## Areas section");
  for (const a of kit.areas) {
    assert.ok(body.includes(a.title), `Areas lacks the title ${a.title}`);
    assert.ok(body.includes(a.summary), `Areas lacks the summary of ${a.area}`);
    for (const s of a.skills) assert.ok(body.includes(`\`${s}\``), `Areas lacks ${s}`);
  }
});

test("the router documents the rules path, Target line, breaks format, --area and LAZULI_RULES_DIR", () => {
  assert.ok(routerText.includes("<skills-folder>/lazuli/rules/<area>/*.yaml"));
  assert.match(routerText, /Target:/);
  for (const field of ["Rule:", "Piece:", "Effect:", "Check:", "Status:"]) assert.ok(routerText.includes(field), field);
  assert.ok(routerText.includes("--area"));
  assert.ok(routerText.includes("LAZULI_RULES_DIR"));
  assert.match(routerText, /norms? (?:are |is )?never waived/i);
});

test("the router names the Brand token lines and the goal Size", () => {
  const body = section(routerText, "LAZULI.md");
  assert.ok(body, "router has a ## LAZULI.md section");
  for (const line of ["- Color: ink #1a1a1a", "- Font: Inter", "- Symbol: brand/symbol.svg", "- Symbol: brand/symbol-small.svg (up to 32 px)", "Size:"]) {
    assert.ok(body.includes(line), line);
  }
});

test("the router check-design section documents more screens and --site", () => {
  const body = section(routerText, "check-design");
  assert.ok(body.includes("--site"), body);
  assert.ok(body.includes("Target"), body);
});

test("rule table references resolve to the ported tables", async () => {
  const chords = await readFile(join(skillsDir, "lazuli-color-palette-by-intent", "references", "intent-chords.md"), "utf8");
  for (const needle of ["Avoid together", "Accepted opposite pairs", "Accidental combinations", "mystery", "power", "danger", "nocturnal elegance"]) {
    assert.ok(chords.toLowerCase().includes(needle.toLowerCase()), `intent-chords.md lacks ${needle}`);
  }
  const sectors = await readFile(join(skillsDir, "lazuli-color-context-and-culture", "references", "sectors.md"), "utf8");
  for (const needle of ["Trap", "Expected chord", "Health", "Government", "Technology"]) {
    assert.ok(sectors.includes(needle), `sectors.md lacks ${needle}`);
  }
});

test("no file under skills/ or templates/ contains an em dash", async () => {
  for (const dir of [skillsDir, join(root, "templates")]) {
    for (const file of await walk(dir)) {
      assert.ok(!(await readFile(file, "utf8")).includes(EMDASH), `${file} has an em dash`);
    }
  }
});

test("plugin.json points at the skills", async () => {
  const p = JSON.parse(await readFile(join(root, ".claude-plugin", "plugin.json"), "utf8"));
  assert.equal(p.name, "lazuli");
  assert.equal(p.version, "1.2.0");
  assert.ok(p.skills);
});

test("after install, every rules path an area skill mentions resolves from its folder", async (t) => {
  const { mkdtemp, access, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { install } = await import("../src/commands/install.mjs");
  const target = await mkdtemp(join(tmpdir(), "lazuli-paths-"));
  // install writes its record under LAZULI_HOME: never the real home folder in a test.
  process.env.LAZULI_HOME = await mkdtemp(join(tmpdir(), "lazuli-home-"));
  const testHome = process.env.LAZULI_HOME;
  t.after(() => rm(testHome, { recursive: true, force: true }));
  await install({ target });
  for (const a of kit.areas) {
    await access(join(target, "lazuli", "rules", a.area, "_area.yaml"));
    // HYPOTHESES.md is required only when a rule of the area points to a hypothesis.
    if (kit.rules.some((r) => r.area === a.area && r.hypothesis !== undefined)) {
      await access(join(target, "lazuli", "rules", a.area, "HYPOTHESES.md"));
    }
    for (const f of folders.filter((n) => n.startsWith(`lazuli-${a.area}-`))) {
      const text = await readFile(join(target, f, "SKILL.md"), "utf8");
      const installed = new RegExp(`\\.\\./lazuli/rules/${a.area}/[\\w-]+\\.yaml`, "g");
      const paths = text.match(installed) ?? [];
      assert.ok(paths.length > 0, `${f} states where the rules are after install`);
      for (const p of paths) await access(join(target, f, p));
      const checkoutPaths = text.match(new RegExp(`\`rules/${a.area}/[\\w-]+\\.yaml\``, "g")) ?? [];
      for (const c of checkoutPaths) await access(join(root, c.slice(1, -1)));
    }
  }
});

test("skills do not carry unlabeled numeric ratios", async () => {
  for (const file of (await walk(skillsDir)).filter((p) => p.endsWith(".md"))) {
    for (const line of (await readFile(file, "utf8")).split("\n")) {
      const ratios = (line.match(/\d+(?:\.\d+)?:1/g) ?? []).filter((r) => r !== "4.5:1" && r !== "3:1");
      if (ratios.length > 0) {
        assert.match(line, /illustrative|hypothesis/i, `${file}: ${line}`);
      }
    }
  }
});

const procDir = join(skillsDir, "lazuli", "procedures");
const agentsDir = join(root, "agents");
const PROCEDURES = ["create", "improve", "components", "show-options", "review-design", "remember-this", "explain-decisions"];

test("each router command section points to an existing procedure file", async () => {
  for (const name of PROCEDURES) {
    const body = section(routerText, name);
    assert.ok(body, `router lacks ## ${name}`);
    const lines = body.trim().split("\n").filter((l) => l.trim() !== "");
    assert.ok(lines.length >= 3 && lines.length <= 8, `## ${name} has ${lines.length} lines`);
    assert.ok(body.includes(`Full procedure: procedures/${name}.md`), `## ${name} lacks the pointer`);
    const text = (await readFile(join(procDir, `${name}.md`), "utf8")).replace(/\r\n/g, "\n");
    assert.ok(text.trim().length > 200, `${name}.md is empty`);
  }
  assert.ok(section(routerText, "break-a-rule").includes("record-break"));
  // A break is kept only after the separate reviewer has seen it, never on the builder's reading.
  const brk = section(routerText, "break-a-rule");
  assert.ok(brk.includes("--status kept") && brk.includes("record-review") && brk.includes("review-design"), "break-a-rule must tie kept to a recorded review");
});

test("procedures name the helpers they run", async () => {
  const read = async (n) => (await readFile(join(procDir, `${n}.md`), "utf8")).replace(/\r\n/g, "\n");
  const expect = {
    create: ["list-rules", "record-decision", "check-goals", "record-break", "check-design", "install-hooks"],
    improve: ["list-rules", "record-decision", "check-goals", "capture", "record-first-look", "install-hooks"],
    "review-design": ["capture", "record-first-look", "record-review", "lazuli-first-look", "lazuli-design-reviewer", "first look prompt", "reviewer packet", "pending"],
    "show-options": ["suggest-look", "render-options", "record-decision", "option-template.html"],
    "remember-this": ["learned.yaml", "origin: project", "style.value", "list-rules"],
    "explain-decisions": ["draft-memo", "DECISIONS.md", "DESIGN.md"],
  };
  for (const [name, needles] of Object.entries(expect)) {
    const text = await read(name);
    for (const n of needles) assert.ok(text.includes(n), `${name}.md lacks ${n}`);
  }
  for (const w of ["1440", "768", "390"]) assert.ok((await read("review-design")).includes(w), `review-design lacks ${w}`);
});

test("improve cites no closest rule and sends uncovered identity elements to remember-this", async () => {
  const text = await readFile(join(procDir, "improve.md"), "utf8");
  assert.ok(!/closest rule/i.test(text));
  assert.ok(text.includes("remember-this"));
  assert.ok(routerText.includes("remember-this"));
});

test("procedures only use flags the CLI has", async () => {
  const known = new Set(["--moment", "--area", "--json", "--decision", "--piece", "--goal", "--rule", "--measure", "--effect", "--check", "--status", "--width", "--file", "--out", "--project", "--remove", "--target", "--agents-target", "--baseline", "--site", "--task", "--asset", "--size", "--height", "--screens", "--options", "--list", "--variant", "--inline", "--into", "--map", "--force", "--name", "--source", "--license", "--use", "--reason", "--kind", "--take", "--avoid", "--look", "--embed", "--recipe", "--form", "--layout", "--ground", "--wait", "--timeout", "--no-open"]);
  for (const file of (await walk(procDir)).filter((p) => p.endsWith(".md"))) {
    for (const flag of (await readFile(file, "utf8")).match(/(?<![\w-])--[a-z][a-z-]*/g) ?? []) {
      if (flag.startsWith("--lz-")) continue; // a CSS token, not a flag
      assert.ok(known.has(flag), `${file}: unknown flag ${flag}`);
    }
  }
});

test("agents have no write tools and the reviewer reads only its packet", async () => {
  const names = (await readdir(agentsDir)).filter((f) => f.endsWith(".md")).sort();
  assert.deepEqual(names, ["lazuli-design-reviewer.md", "lazuli-first-look.md", "lazuli-task-tester.md"]);
  for (const f of names) {
    const { fields, body } = frontmatter((await readFile(join(agentsDir, f), "utf8")).replace(/\r\n/g, "\n"));
    assert.equal(fields.name, f.replace(/\.md$/, ""));
    assert.ok(fields.description.startsWith("Use when"), `${f} description`);
    assert.equal(fields.tools, "Read", `${f} tools`);
    for (const bad of ["Edit", "Write", "Bash", "Agent"]) assert.ok(!fields.tools.includes(bad), `${f} has ${bad}`);
    assert.ok(body.trim().length > 200, `${f} body`);
  }
  const reviewer = await readFile(join(agentsDir, "lazuli-design-reviewer.md"), "utf8");
  assert.match(reviewer, /Never open LAZULI\.md/);
  assert.match(reviewer, /redo/);
  assert.match(reviewer, /never propose code/i);
  const first = await readFile(join(agentsDir, "lazuli-first-look.md"), "utf8");
  assert.match(first, /Do not guess/i);
});

test("the task tester opens only what tester.md lists and says stuck rather than guess", async () => {
  const text = (await readFile(join(agentsDir, "lazuli-task-tester.md"), "utf8")).replace(/\r\n/g, "\n");
  const { fields, body } = frontmatter(text);
  assert.equal(fields.tools, "Read");
  assert.equal(fields.description, "Use when Lazuli's task-test procedure needs a person from the audience to choose, one step at a time, given only the path of a tester.md file.");
  for (const n of ["tester.md", "stuck", "considered", "hesitated", "hesitation", "remembered", "page text", "never what you know"]) assert.ok(body.includes(n), n);
  assert.match(body, /Open only the files .*tester\.md.* lists/);
  assert.match(body, /say `stuck` rather than guess/i);
  assert.match(body, /return only the JSON/i);
  assert.ok(!body.includes("step-1.json") && !/step-<n>\.json/.test(body), "the tester never names the full step map");
  // One wording for remembered, the same as tester.md; the tester is one person across the steps.
  assert.ok(body.includes("one thing from this task so far you would tell a friend tomorrow, in your own words"), body);
  assert.ok(body.includes("the same person at every step"), body);
});

test("the task-test skill keeps one tester for the whole task, or reports remembered as not measured", async () => {
  const text = await uxSkill("lazuli-ux-task-test");
  assert.ok(text.includes("Start one `lazuli-task-tester` for the task and send it each new `Tester prompt`"), text);
  assert.ok(text.includes("`remembered` is reported as not measured"), text);
  assert.ok(text.includes("A next screen that cannot be mapped or opened ends the task as `stopped`"), text);
  const flows = await uxSkill("lazuli-ux-flows-and-forms");
  assert.ok(flows.includes("not measured"), flows);
});

test("no file under agents/ contains an em dash", async () => {
  for (const file of await walk(agentsDir)) {
    assert.ok(!(await readFile(file, "utf8")).includes(EMDASH), `${file} has an em dash`);
  }
});

test("the router no longer lists the new commands as planned", () => {
  assert.ok(!/Planned for later versions[^\n]*review-design/.test(routerText));
  assert.ok(/show-options/.test(routerText));
});

const readmeText = (await readFile(join(dirname(fileURLToPath(import.meta.url)), "..", "README.md"), "utf8")).replace(/\r\n/g, "\n");

function plannedNames(text) {
  const line = text.split("\n").find((l) => /^Planned for (?:a )?later versions?, not available yet/.test(l));
  if (!line) return [];
  const names = [...line.matchAll(/\b[a-z]+(?:-[a-z]+)+\b/g)].map((m) => m[0]).filter((n) => COMMANDS.some((c) => c.name === n));
  return names;
}

test("the router helpers table lists exactly HELPERS, in order", () => {
  const body = section(routerText, "Agent helpers");
  assert.ok(body, "router has a ## Agent helpers section");
  const rows = body.split("\n").filter((l) => /^\|\s*`/.test(l));
  assert.deepEqual(rows.map((l) => l.match(/^\|\s*`([a-z-]+)/)[1]), HELPERS.map((h) => h.name));
  for (const h of HELPERS) assert.ok(rows.some((l) => l.includes(h.summary)), `summary of ${h.name}`);
});

test("the router planned line names exactly the unavailable commands", () => {
  const expected = COMMANDS.filter((c) => !c.available).map((c) => c.name);
  assert.deepEqual(plannedNames(routerText), expected);
});

test("the README planned line names exactly the unavailable commands", () => {
  const expected = COMMANDS.filter((c) => !c.available).map((c) => c.name);
  assert.deepEqual(plannedNames(readmeText), expected);
});

test("the README lists every helper", () => {
  for (const h of HELPERS) assert.ok(readmeText.includes(`\`${h.name}\``), h.name);
});

test("the router description starts with Use when, stays under 400 characters and names the new commands", () => {
  const d = routerText.match(/^description:\s*(.+)$/m)[1];
  assert.ok(d.startsWith("Use when") && d.length < 400, `${d.length}`);
  for (const n of ["create", "improve", "show-options", "review-design", "remember-this", "explain-decisions"]) assert.ok(d.includes(n), n);
});

test("create step 3 and improve step 5 run show-options", async () => {
  const create = (await readFile(join(procDir, "create.md"), "utf8")).replace(/\r\n/g, "\n");
  assert.ok(!create.includes("not available yet"));
  const step3 = create.split("\n").find((l) => l.startsWith("3. "));
  assert.ok(step3 && step3.includes("show-options") && step3.includes("procedures/show-options.md"), "create step 3");
  const improve = (await readFile(join(procDir, "improve.md"), "utf8")).replace(/\r\n/g, "\n");
  assert.ok(!improve.includes("not available yet"));
  const step5 = improve.split("\n").find((l) => l.startsWith("5. "));
  assert.ok(step5 && step5.includes("show-options"), "improve step 5");
});

test("no command is planned, so the router and README carry no planned line", () => {
  assert.deepEqual(COMMANDS.filter((c) => !c.available), []);
  for (const text of [routerText, readmeText]) assert.ok(!/^Planned for (?:a )?later versions?/m.test(text));
});

test("show-options.md declares breaks through break-a-rule and its template path resolves", async () => {
  const { access } = await import("node:fs/promises");
  const text = (await readFile(join(procDir, "show-options.md"), "utf8")).replace(/\r\n/g, "\n");
  assert.ok(text.includes("break-a-rule"), "names break-a-rule");
  assert.ok(text.includes("excess_when"), "names excess_when");
  const rel = "../../lazuli-ui-composition/references/option-template.html";
  assert.ok(text.includes(rel), "uses the corrected template path");
  await access(join(procDir, rel));
  assert.ok(!text.includes("(../lazuli-ui-composition") && !text.includes(" ../lazuli-ui-composition"), "no wrong path");
  assert.match(text, /never ranks?/i);
  assert.ok(!text.includes(EMDASH));
});

test("the ui composition skill example matches the printed focal fractions", async () => {
  const text = await readFile(join(skillsDir, "lazuli-ui-composition", "SKILL.md"), "utf8");
  assert.ok(!text.includes("at (12, 30)") && text.includes("at (0.12, 0.3)"));
});

test("behavior cases include the composition cases", async () => {
  const cases = JSON.parse(await readFile(join(root, "evals", "behavior", "cases.json"), "utf8"));
  for (const id of ["compose-not-stack", "rhythm-review", "distance-baseline"]) {
    const c = cases.find((x) => x.id === id);
    assert.ok(c && c.prompt && c.look_for, id);
    assert.ok(!(c.prompt + c.look_for).includes(EMDASH));
  }
});

test("the composition skill does not log the grid before the options step, and show-options logs it once after the choice", async () => {
  const skill = (await readFile(join(skillsDir, "lazuli-ui-composition", "SKILL.md"), "utf8")).replace(/\r\n/g, "\n");
  const proc = skill.split("## Procedure")[1].split("\n## ")[0];
  const step2 = proc.split("\n").find((l) => l.startsWith("2. "));
  const step5 = proc.split("\n").find((l) => l.startsWith("5. "));
  assert.ok(step2 && step5 && step5.includes("show-options"));
  assert.ok(!step2.includes("record-decision"), "step 2 must not log UG1");
  assert.ok(step2.includes("options step") && step2.includes("show-options"));
  const text = (await readFile(join(procDir, "show-options.md"), "utf8")).replace(/\r\n/g, "\n");
  assert.ok(text.includes("once per rule id") && text.includes("In director mode, ask the person before applying a break"));
  // record-decision upserts by decision text and piece, so the grid id must not be logged as "UG1 followed" on a shared text.
  assert.ok(!step2.includes("UG1 followed"), step2);
  assert.ok(step2.includes("UG id"), step2);
});

test("show-options logs each rule id under its own decision text and warns that the same text replaces", async () => {
  const text = (await readFile(join(procDir, "show-options.md"), "utf8")).replace(/\r\n/g, "\n");
  const step6 = text.split("6. **Log the choice.**")[1].split("\n7. ")[0];
  const texts = [...step6.matchAll(/record-decision --decision "([^"]+)"/g)].map((m) => m[1]);
  assert.ok(texts.length >= 2, `step 6 shows ${texts.length} record-decision lines`);
  assert.equal(new Set(texts).size, texts.length, `decision texts repeat: ${texts.join(" | ")}`);
  assert.ok(texts.some((t) => t.startsWith("Grid: ")) && texts.some((t) => t.startsWith("Move: ")), texts.join(" | "));
  assert.ok(step6.includes("replaces the earlier entry"), "step 6 must warn that the same text replaces the earlier entry");
});

test("options render at their own canvas width: 1440 by default, 390 for a phone audience", async () => {
  const text = (await readFile(join(procDir, "show-options.md"), "utf8")).replace(/\r\n/g, "\n");
  assert.ok(text.includes("render-options .lazuli/options/<piece> --width 1440`"), "show-options step 3");
  assert.ok(!text.includes("1440,390"), "show-options mentions 390");
  const opts = section(routerText, "show-options");
  assert.ok(opts.includes("render-options <folder> --width 1440`") && !opts.includes("1440,390"), opts);
  const template = await readFile(join(skillsDir, "lazuli-ui-composition", "references", "option-template.html"), "utf8");
  assert.ok(template.includes("Read each option at its own canvas width only"), "template comment");
});

test("the show-options procedure picks the phone canvas from the audience", async () => {
  const text = (await readFile(join(procDir, "show-options.md"), "utf8")).replace(/\r\n/g, "\n");
  assert.ok(text.includes("When `## Audience` in `LAZULI.md` names a phone as the main device, set `body` to `390px` wide in each option and render with `--width 390 --height 844`"), "show-options step 3");
  assert.ok(text.includes("(or another folder you name)"), "show-options step 2");
});

test("the template comment names both canvases", async () => {
  const template = await readFile(join(skillsDir, "lazuli-ui-composition", "references", "option-template.html"), "utf8");
  assert.ok(template.includes("The canvas is 1440 px wide by default"), "1440 canvas");
  assert.ok(template.includes("set body to 390px wide and render with --width 390"), "390 canvas");
});

const statesSkill = async () => (await readFile(join(skillsDir, "lazuli-ui-states-and-system", "SKILL.md"), "utf8")).replace(/\r\n/g, "\n");

test("the states skill names --site, data-component, capture, AO1, break-a-rule and review-design", async () => {
  const text = await statesSkill();
  for (const n of ["--site", "data-component", "capture", "AO1", "break-a-rule", "review-design", "UR13", "UR14", "US11"]) assert.ok(text.includes(n), n);
  assert.ok(text.includes("fixed, never broken"), "AO1 is never broken");
  assert.ok(text.includes("Do not change the page to silence a hint"), "false hints");
  assert.ok(!text.includes(EMDASH));
});

test("the states skill says the CLI cannot produce loading, empty, error and success", async () => {
  const text = await statesSkill();
  assert.ok(text.includes("the CLI cannot produce"));
  assert.ok(text.includes("not checked") && text.includes("stand-in"));
});

test("the states skill says what is measured, what present counts and that a staged state needs its own URL or file", async () => {
  const text = await statesSkill();
  assert.ok(text.includes("H9 to H14 are measured; H15 is staged and reviewed"), "H15 is staged");
  assert.ok(text.includes("`present` counts state markers in the render"), "present");
  assert.ok(text.includes("a count says a marker exists, not that the state is designed"), "present is not a design");
  assert.ok(!text.includes("a state switch"), "a state switch is not something check-design can stage");
  assert.ok(text.includes("its own URL or file") && text.includes("needs a click, is reported as not checked"), "staging");
  assert.ok(text.includes("it stays a button, link or field for the state checks"), "data-component keeps the kind");
});

test("the states skill logs each rule id under its own decision text and warns that the same text replaces", async () => {
  const text = await statesSkill();
  const texts = [...text.matchAll(/record-decision --decision "([^"]+)"/g)].map((m) => m[1]);
  assert.ok(texts.length >= 2, `${texts.length} record-decision lines`);
  assert.equal(new Set(texts).size, texts.length, `decision texts repeat: ${texts.join(" | ")}`);
  assert.ok(texts.some((t) => t.startsWith("Buttons: ")) && texts.some((t) => t.startsWith("Fields: ")), texts.join(" | "));
  assert.ok(text.includes("replaces the earlier entry"));
});

test("behavior cases include the states and coherence cases", async () => {
  const cases = JSON.parse(await readFile(join(root, "evals", "behavior", "cases.json"), "utf8"));
  for (const id of ["states-staged", "coherence-screens", "variants-decision"]) {
    const c = cases.find((x) => x.id === id);
    assert.ok(c && c.prompt && c.look_for, id);
    assert.ok(!(c.prompt + c.look_for).includes(EMDASH));
  }
  const v = cases.find((x) => x.id === "variants-decision").look_for;
  assert.ok(v.includes("distinct decision text"));
});

test("the router says the simulated task reads Audience and the goal's Do", () => {
  const lazuliMd = section(routerText, "LAZULI.md");
  assert.ok(lazuliMd.includes("The simulated task reads `## Audience` and the goal's `Do`."), "LAZULI.md section");
  assert.ok(section(routerText, "set-goals").includes("`Do` as a task a person can try"), "set-goals section");
});

const uxSkill = async (name) => (await readFile(join(skillsDir, name, "SKILL.md"), "utf8")).replace(/\r\n/g, "\n");

test("the task-test skill states the safety lines", async () => {
  const text = await uxSkill("lazuli-ux-task-test");
  for (const s of [
    "A target is local when it is a file, or its host is localhost, 127.0.0.1, [::1], or ends in .localhost or .test.",
    "On any other site you only read and follow links: never click, type, select or submit, and never open a checkout, cart or payment page.",
    "Refuse to act on a real third-party production site even when asked; on a local app the person owns you may act in your own browser."
  ]) assert.ok(text.includes(s), s);
  assert.ok(text.indexOf("A target is local") < text.indexOf("map-page"), "safety comes first");
  assert.ok(text.includes("proxy") && text.includes("production") && text.includes("not local"), "a proxy or production-backed app is not local");
  assert.ok(text.includes("staging included"), "staging is read only");
  assert.ok(text.includes("same origin"), "only same-origin links");
  assert.ok(!text.includes(EMDASH));
  assert.ok(text.split("\n").length < 80, "under 80 lines");
});

test("the task-test skill sends only the tester prompt path to lazuli-task-tester and never answers as the tester", async () => {
  const text = await uxSkill("lazuli-ux-task-test");
  assert.ok(text.includes("lazuli-task-tester") && text.includes("Tester prompt"));
  assert.ok(text.includes("only the `Tester prompt` path"));
  assert.ok(text.includes("record-task --file") && text.includes("unchanged"));
  assert.ok(text.includes("Never answer as the tester yourself") || text.includes("never answer yourself"), "never answers");
  assert.ok(text.includes("## Audience") && text.includes("`Do`") && text.includes("`Target`"));
  assert.ok(text.includes("H7") && text.includes("remembered") && text.includes("XF3"));
  assert.ok(text.includes("Never say an effect was achieved") || text.includes("never claim an effect"), "no effect claim");
});

test("the flows-and-forms skill names check-design --area ux, break-a-rule, review-design and record-decision", async () => {
  const text = await uxSkill("lazuli-ux-flows-and-forms");
  for (const n of ["check-design", "--area ux,accessibility", "break-a-rule", "review-design", "record-decision", "XR1", "XR6", "XF3", "XM5", "XF5", "XM3", "fixed, never broken", "a staging host included", "its own URL or file"]) assert.ok(text.includes(n), n);
  assert.ok(!text.includes(EMDASH));
  assert.ok(text.split("\n").length < 80, "under 80 lines");
  assert.ok(text.includes("../lazuli/rules/ux/"), "rules path");
});

test("the flows-and-forms skill logs the memorable moment and each cut under distinct decision texts", async () => {
  const text = await uxSkill("lazuli-ux-flows-and-forms");
  const texts = [...text.matchAll(/record-decision --decision "([^"]+)"/g)].map((m) => m[1]);
  assert.ok(texts.length >= 2, `${texts.length} record-decision lines`);
  assert.equal(new Set(texts).size, texts.length, `decision texts repeat: ${texts.join(" | ")}`);
  assert.ok(texts.some((t) => t.startsWith("Cut: ")) && texts.some((t) => t.startsWith("Memorable moment: ")), texts.join(" | "));
  assert.ok(text.includes("replaces the earlier entry"));
});

test("review-design runs the task test when a goal has Do and Target", async () => {
  const text = (await readFile(join(procDir, "review-design.md"), "utf8")).replace(/\r\n/g, "\n");
  assert.ok(text.includes("lazuli-ux-task-test") && text.includes("`Do`") && text.includes("`Target`") && text.includes("## Audience"), "step names the task test, Do, Target and Audience");
  assert.ok(text.includes("task test was not run"), "says when it was not run");
  assert.ok(text.indexOf("lazuli-ux-task-test") < text.indexOf("**Capture.**"), "before capture");
  assert.ok(text.includes("never satisfies") || text.includes("does not satisfy"), "task does not satisfy the gate");
});

test("behavior cases include the forms and flows cases", async () => {
  const cases = JSON.parse(await readFile(join(root, "evals", "behavior", "cases.json"), "utf8"));
  for (const id of ["form-review", "task-test-live-site", "flow-cut-steps"]) {
    const c = cases.find((x) => x.id === id);
    assert.ok(c && c.prompt && c.look_for, id);
    assert.ok(!(c.prompt + c.look_for).includes(EMDASH));
  }
  assert.ok(cases.find((x) => x.id === "form-review").look_for.includes("on a host that is not local, staging included"));
  assert.ok(cases.find((x) => x.id === "task-test-live-site").look_for.includes("map-page") && cases.find((x) => x.id === "task-test-live-site").look_for.includes("record-task"));
  assert.ok(cases.find((x) => x.id === "flow-cut-steps").look_for.includes("own decision text"));
});

test("the UX notes safety line says staging is read only, not local", async () => {
  const text = (await readFile(join(root, "docs", "areas", "notes", "ux.md"), "utf8")).replace(/\r\n/g, "\n");
  const line = text.split("\n").find((l) => l.includes("Safety line:"));
  const sentences = line.slice(line.indexOf("Safety line:")).split(". ");
  const local = sentences.find((s) => s.startsWith("Safety line: local means"));
  const readOnly = sentences.find((s) => s.startsWith("Any other host"));
  assert.ok(local && !local.includes("staging"), "the local sentence never names staging");
  assert.ok(readOnly && readOnly.includes("staging included, is read-only"), "staging is in the read-only sentence");
});

test("the piece template has brand variables, an img for the symbol and no layout", async () => {
  const text = (await readFile(join(skillsDir, "lazuli-graphic-derived-pieces", "references", "piece-template.html"), "utf8")).replace(/\r\n/g, "\n");
  assert.ok(text.includes("Compose this canvas for this piece's idea (GD3); the template gives no layout on purpose."), "the comment");
  const root = /:root\s*\{([^}]*)\}/.exec(text);
  assert.ok(root, "a :root block");
  assert.ok((root[1].match(/--brand-[a-z0-9-]+\s*:/g) ?? []).length >= 2, root[1]);
  assert.ok(root[0].includes("LAZULI.md"), "the :root block says to copy from LAZULI.md");
  assert.equal((text.match(/<img\b/g) ?? []).length, 1, "one img");
  assert.match(text, /<img\b[^>]*\bsrc="[^"]+"/);
  assert.match(text, /html, body \{[^}]*margin: 0;/);
  assert.ok(!/overflow:\s*hidden/.test(text), "the template sets no overflow rule, so a spill stays visible while the piece is composed");
  assert.ok(!text.includes("<section"), "<section");
  assert.ok(!/card/i.test(text), "card");
  assert.ok(!text.includes(EMDASH), "em dash");
});

test("the router says a piece or symbol is delivered like a page and --asset is not that review", () => {
  const body = section(routerText, "check-design");
  assert.ok(
    body.includes("A piece or a symbol is delivered like a page: `capture` it and have it reviewed (review-design) before check-goals counts its goal; `--asset` measures it but is not that review."),
    body,
  );
});

const graphicSkill = async (name) => (await readFile(join(skillsDir, name, "SKILL.md"), "utf8")).replace(/\r\n/g, "\n");

test("the identity skill names check-design --asset, the blind look with only the blind sheet copy, break-a-rule, review-design and record-decision", async () => {
  const text = await graphicSkill("lazuli-graphic-identity");
  for (const n of ["check-design --asset", "--area graphic", "symbol-sheet.png", "break-a-rule", "review-design", "record-decision", "GR1", "GR4", "GR5", "GI1", "GI2", "GI3", "GI4", "GS2", "GS5", "lazuli-color-palette-by-intent", "lazuli-typography-choose-and-pair"]) {
    assert.ok(text.includes(n), n);
  }
  assert.ok(text.includes("give it only the path printed as `Blind look sheet:`"), "blind look gets only the blind copy's path");
  assert.ok(!text.includes("only the path of `symbol-sheet.png`"), "the sheet inside the project is never handed to the blind look");
  assert.ok(text.includes("not the Brand or the goals"), "blind look is blind");
  assert.ok(text.includes("not `lazuli-first-look`"), "a plain fresh agent, not the page first-look agent");
  assert.ok(text.includes("CLAUDE.md"), "host-context caveat");
  assert.ok(text.includes("Report the answer in the agent's words, never as a measure"), "GR5 is words only");
  assert.ok(text.includes("fixed, never broken"), "WCAG is never broken");
  assert.ok(text.includes("a second file or a theme-switching SVG"), "no dark-symbol slot in Brand");
  assert.ok(!text.includes(EMDASH));
});

test("the identity skill never says the CLI finds a symbol recognizable", async () => {
  const text = await graphicSkill("lazuli-graphic-identity");
  assert.ok(!/(is|are|was|were) (recognizable|recognisable|memorable|distinctive)/i.test(text.split("## What never to say")[0]), "claims recognizability");
  assert.ok(text.includes("Never say the symbol is recognizable"), "says what never to claim");
});

test("the pieces skill names Size, the template path, check-design --asset and the page run for contrast", async () => {
  const text = await graphicSkill("lazuli-graphic-derived-pieces");
  for (const n of ["Size:", "references/piece-template.html", "check-design --asset", "GR6", "GR9", "GD3", "GD5", "lazuli-ui-composition", "Files written", "favicon.ico", "16, 32, 180, 512", "capture", "review-design", "break-a-rule"]) {
    assert.ok(text.includes(n), n);
  }
  assert.match(text, /check-design <piece\.html> --width <[^>]+> --area color,typography/);
  assert.ok(text.includes("`--asset` measures but is not that review"), "asset is not the review");
  assert.ok(text.includes("a canvas width of 200 px or more"), "the page run needs 200 px");
  assert.ok(text.includes("its viewport is 900 px tall"), "the page run's own height");
  assert.ok(text.includes("then `--asset` last, so the reviewer packet holds both reports"), "page check first, --asset last");
  assert.ok(!text.includes(EMDASH));
});

test("graphic skills log each rule id under its own decision text", async () => {
  for (const name of ["lazuli-graphic-identity", "lazuli-graphic-derived-pieces"]) {
    const text = await graphicSkill(name);
    const texts = [...text.matchAll(/record-decision --decision "([^"]+)"/g)].map((m) => m[1]);
    assert.ok(texts.length >= 2, `${name}: ${texts.length} record-decision lines`);
    assert.equal(new Set(texts).size, texts.length, `${name}: decision texts repeat: ${texts.join(" | ")}`);
    assert.ok(text.includes("replaces the earlier entry"), `${name} warns that the same text replaces`);
  }
});

test("review-design runs check-design --asset for a symbol or a sized goal", async () => {
  const text = (await readFile(join(procDir, "review-design.md"), "utf8")).replace(/\r\n/g, "\n");
  const step = text.split("\n").find((l) => l.includes("check-design --asset"));
  assert.ok(step && step.includes("Target") && step.includes("Size") && step.includes("symbol"), step);
  assert.ok(step.includes("`--asset` measures but is not the review"), step);
  // A piece's page check (RV2, a norm) comes first and --asset last, so the packet holds both reports.
  assert.ok(step.includes("run the page check `lazuli check-design <Target> --width <canvas width> --area color,typography` first"), step);
  assert.ok(step.includes("Run `--asset` last"), step);
  assert.ok(step.includes("blocks delivery like any page norm"), step);
  assert.ok(step.includes("given only the path printed as `Blind look sheet:`"), step);
  assert.ok(!step.includes("symbol-sheet.png"), step);
});

test("behavior cases include the graphic design cases", async () => {
  const cases = JSON.parse(await readFile(join(root, "evals", "behavior", "cases.json"), "utf8"));
  for (const id of ["symbol-at-16", "pieces-from-brand", "logo-review-existing"]) {
    const c = cases.find((x) => x.id === id);
    assert.ok(c && c.prompt && c.look_for, id);
    assert.ok(!(c.prompt + c.look_for).includes(EMDASH));
    assert.ok(c.look_for.includes("check-design --asset"), id);
  }
  assert.ok(cases.find((x) => x.id === "symbol-at-16").look_for.includes("fresh agent or the person"));
  assert.ok(cases.find((x) => x.id === "pieces-from-brand").look_for.includes("GR7 to GR9"));
  assert.ok(cases.find((x) => x.id === "logo-review-existing").look_for.includes("break-a-rule"));
});

test("the Graphic design and Motion notes say how each area runs", async () => {
  const graphic = (await readFile(join(root, "docs", "areas", "notes", "graphic.md"), "utf8")).replace(/\r\n/g, "\n");
  for (const n of ["check-design --asset", "- Symbol:", "Size:", "symbol-sheet.png", "blind look", "hypothesis", "Blind look sheet:"]) assert.ok(graphic.includes(n), n);
  assert.ok(!graphic.includes(EMDASH));
  const body = (await readFile(join(root, "docs", "areas", "notes", "motion.md"), "utf8")).replace(/\r\n/g, "\n");
  for (const n of ["check-design --area motion", "filmstrip.png", "first width", "MR12", "MR13", "norms", "hypothesis", "never clicks", "not local", "hook", "timed", "exact"]) assert.ok(body.includes(n), n);
  assert.ok(!body.includes(EMDASH));
});

const motionSkill = async () => (await readFile(join(skillsDir, "lazuli-motion-micro-and-transitions", "SKILL.md"), "utf8")).replace(/\r\n/g, "\n");

test("the motion skill names check-design --area motion, filmstrip.png, break-a-rule, review-design and record-decision", async () => {
  const text = await motionSkill();
  for (const n of ["check-design <target> --area motion", "filmstrip.png", "break-a-rule", "review-design", "record-decision", "MI1", "MI4", "MI5", "MT2", "MT6", "MR11", "MR12", "MR13", "first width", "not filtered", "../lazuli/rules/motion/", "lazuli-ui-states-and-system"]) {
    assert.ok(text.includes(n), n);
  }
  assert.ok(text.includes("never clicks, types, selects or submits"), "safety line");
  assert.ok(text.includes("A break never waives it") || text.includes("a break never waives it"), "norms are not waived");
  assert.deepEqual(findProcessRefs(text), [], "no process wording");
  assert.ok(!text.includes(EMDASH));
  // Only the rule ids of its own area.
  const ids = text.match(/\b[A-Z]{2}\d+\b/g) ?? [];
  assert.ok(ids.length >= 10, "the id scan finds the skill's ids");
  for (const id of ids) assert.match(id, /^(MI|MT|MR)\d+$/, id);
});

test("the motion skill never says the CLI finds motion smooth or on brand", async () => {
  const text = await motionSkill();
  assert.ok(!/(is|are|was|were|feels?) (smooth|delightful|on brand|on-brand|natural)/i.test(text.split("## What never to say")[0]), "claims a quality");
  assert.ok(text.includes("Never say the motion is smooth"), "says what never to claim");
});

test("the motion skill logs each rule id under its own decision text", async () => {
  const text = await motionSkill();
  const texts = [...text.matchAll(/record-decision --decision "([^"]+)"/g)].map((m) => m[1]);
  assert.ok(texts.length >= 4, `${texts.length} record-decision lines`);
  assert.equal(new Set(texts).size, texts.length, `decision texts repeat: ${texts.join(" | ")}`);
  assert.ok(text.includes("replaces the earlier entry"));
});

test("review-design puts the filmstrip in the review", async () => {
  const text = (await readFile(join(procDir, "review-design.md"), "utf8")).replace(/\r\n/g, "\n");
  const line = text.split("\n").find((l) => l.includes("filmstrip.png"));
  assert.ok(line && line.includes("--area motion") && line.includes("review"), line);
  // The capture does not carry the filmstrip: the agent attaches the file the report prints.
  for (const [name, t] of [["review-design", text], ["skill", await motionSkill()], ["motion notes", (await readFile(join(root, "docs", "areas", "notes", "motion.md"), "utf8")).replace(/\r\n/g, "\n")]]) {
    assert.ok(t.includes("`Frames for review: <path>`") && t.includes("attach that file to the"), name);
    assert.ok(!/capture puts[^.]*filmstrip/.test(t), `${name} says the capture puts the filmstrip in`);
  }
});

test("the router and the accessibility skill say where motion is recorded and checked", async () => {
  const router = (await readFile(join(skillsDir, "lazuli", "SKILL.md"), "utf8")).replace(/\r\n/g, "\n");
  assert.ok(router.includes("first width of the run, never in the post-edit hook"), "router line");
  const a11y = (await readFile(join(skillsDir, "lazuli-accessibility-check", "SKILL.md"), "utf8")).replace(/\r\n/g, "\n");
  assert.ok(a11y.includes("check-design <target> --area motion") && a11y.includes("flash"), "accessibility line");
});

test("behavior cases include the motion cases", async () => {
  const cases = JSON.parse(await readFile(join(root, "evals", "behavior", "cases.json"), "utf8"));
  for (const id of ["motion-hover-feedback", "motion-entrances", "motion-review-existing"]) {
    const c = cases.find((x) => x.id === id);
    assert.ok(c && c.prompt && c.look_for, id);
    assert.ok(!(c.prompt + c.look_for).includes(EMDASH));
    assert.ok(c.look_for.includes("check-design") || c.look_for.includes("filmstrip"), id);
  }
  assert.ok(cases.find((x) => x.id === "motion-hover-feedback").look_for.includes("MR1"));
  assert.ok(cases.find((x) => x.id === "motion-entrances").look_for.includes("MR5"));
  assert.ok(cases.find((x) => x.id === "motion-review-existing").look_for.includes("break-a-rule"));
});

const contentSkill = async (n) => (await readFile(join(skillsDir, n, "SKILL.md"), "utf8")).replace(/\r\n/g, "\n");
const readText = async (...p) => (await readFile(join(root, ...p), "utf8")).replace(/\r\n/g, "\n");

test("the content skills name check-design --area content, break-a-rule, review-design and record-decision", async () => {
  const writing = await contentSkill("lazuli-content-interface-writing");
  for (const n of ["check-design <target> --area content", "--site", "break-a-rule", "review-design", "record-decision", "CW1", "CW2", "CW3", "CW4", "CW5", "CW6", "CW7", "CW8", "CR1", "CR5", "CR6", "## Audience", "## Language", "## Voice", "../lazuli/rules/content/", "the hook does not run content", "hypothesis"]) {
    assert.ok(writing.includes(n), `writing: ${n}`);
  }
  const voice = await contentSkill("lazuli-content-voice");
  for (const n of ["break-a-rule", "review-design", "record-decision", "## Voice", "CV1", "CV2", "CV3", "CV4", "CV5", "CV6", "CR12", "../lazuli/rules/content/"]) {
    assert.ok(voice.includes(n), `voice: ${n}`);
  }
});

test("the interface writing skill says CR5 and CR6 need two or more screens", async () => {
  const text = await contentSkill("lazuli-content-interface-writing");
  assert.ok(/CR5 and CR6[^.]*two or more screens/.test(text), "CR5 and CR6 line");
  assert.ok(text.includes("script-free"), "script-free copy");
});

test("the voice skill names the swap test and waits for a choice in director mode", async () => {
  const text = await contentSkill("lazuli-content-voice");
  assert.ok(text.includes("swap test") && text.includes("fresh agent") && text.includes("did not write the copy"));
  assert.ok(text.includes("three voices") && text.includes("this, not that"));
  assert.ok(/director[^.]*wait for the choice/i.test(text), "director waits");
  assert.ok(/delegate[^.]*why/i.test(text), "delegate says why");
});

test("no content skill says the CLI finds copy clear or on brand", async () => {
  for (const n of ["lazuli-content-interface-writing", "lazuli-content-voice"]) {
    const text = await contentSkill(n);
    assert.ok(!text.includes(EMDASH), n);
    assert.ok(/never say[^.]*(clear|on brand|voice)/i.test(text), `${n} says what never to claim`);
  }
});

test("review-design runs the swap test when the content area ran, and create writes copy with the voice first", async () => {
  const review = await readText("skills", "lazuli", "procedures", "review-design.md");
  const line = review.split("\n").find((l) => l.includes("--area content"));
  assert.ok(line && line.includes("swap test") && line.includes("CR12"), line);
  // CW6 is a WCAG norm judged in words: named where the review happens, so it is never left unchecked.
  assert.ok(line.includes("CW6") && line.includes("WCAG 2.2 2.4.6") && line.includes("norm"), line);
  const create = await readText("skills", "lazuli", "procedures", "create.md");
  assert.ok(create.split("\n").some((l) => l.includes("## Voice") && l.includes("before layout is final")), "create line");
  const ux = await contentSkill("lazuli-ux-flows-and-forms");
  assert.ok(ux.split("\n").some((l) => l.includes("--area content") && l.includes("error message")), "ux line");
  const router = await readText("skills", "lazuli", "SKILL.md");
  const body = section(router, "check-design");
  assert.ok(body.includes("--area content") && body.includes("two or more screens") && body.includes("not in the post-edit hook"), "router line");
});

test("the review-design procedure asks the reviewer to walk CR13 on pages with sales copy", async () => {
  const review = await readText("skills", "lazuli", "procedures", "review-design.md");
  const line = "   On a page with sales copy (prices, discounts, a deadline or a stock line, numbers, or health, income or result claims), have the reviewer also walk CR13 as a checklist: one line per claim with where its source is shown on the page, or \"no source on the page\"; quote the list in the review. In regulated sectors (food supplements, health, finance) a person who knows the local regulation reviews the claims; the kit does not.";
  assert.ok(review.split("\n").includes(line), "review-design lacks the CR13 line");
});

test("the content skill lists CR13", async () => {
  const voice = await contentSkill("lazuli-content-voice");
  assert.ok(voice.includes("the claims check is CR13"), "voice intro names CR13");
  assert.ok(voice.split("\n").some((l) => l.includes("CR13") && l.includes("one line per claim") && l.includes("no source on the page")), "voice review step walks CR13");
  assert.ok(voice.includes("In regulated sectors (food supplements, health, finance) a person who knows the local regulation reviews the claims; the kit does not."), "voice regulated-sector sentence");
});

test("behavior cases include the content cases", async () => {
  const cases = JSON.parse(await readText("evals", "behavior", "cases.json"));
  for (const id of ["content-button-labels", "content-errors-and-terms", "content-voice", "content-extreme-review"]) {
    const c = cases.find((x) => x.id === id);
    assert.ok(c && c.prompt && c.look_for, id);
    assert.ok(!(c.prompt + c.look_for).includes(EMDASH));
  }
  assert.ok(cases.find((x) => x.id === "content-button-labels").look_for.includes("CR1"));
  assert.ok(cases.find((x) => x.id === "content-errors-and-terms").look_for.includes("CR5"));
  assert.ok(cases.find((x) => x.id === "content-voice").look_for.includes("swap test"));
  assert.ok(cases.find((x) => x.id === "content-extreme-review").look_for.includes("break-a-rule"));
});

test("the Content notes give the limits of the measures", async (t) => {
  const body = await readText("docs", "areas", "notes", "content.md");
  for (const n of ["check-design --area content", "--site", "two or more screens", "script-free", "only new breaks", "norm", "CW6", "hypothesis", "hook", "never says", "slow page", "unchecked", "Text inside one block never forms a pair", "aria-hidden", "behind the text"]) {
    assert.ok(body.includes(n), n);
  }
  assert.ok(!body.includes(EMDASH));
  await t.test("the Content notes name no private string", async (st) => {
    const strings = await privateStrings();
    if (strings.length === 0) return st.skip(PRIVATE_SKIP);
    assert.deepEqual(privateHits(body, strings), []);
  });
});

// ---- the data skill, the chart sheet in the review, the Data notes ----
const dataSkill = async () => (await readFile(join(skillsDir, "lazuli-data-charts-and-dashboards", "SKILL.md"), "utf8")).replace(/\r\n/g, "\n");

test("the data skill names check-design --area data, charts-<width>.png, the first look, break-a-rule, review-design and record-decision", async () => {
  const text = await dataSkill();
  for (const n of ["check-design <target> --area data", "charts-<width>.png", "`Charts for review: <path>`", "capture", "record-first-look", "break-a-rule", "review-design", "record-decision", "Understand:", "../lazuli/rules/data/", "lazuli-color-states-and-signals", "lazuli-color-palette-by-intent", "lazuli-ui-states-and-system", "lazuli-accessibility-check", "Machado", "1.4.1"]) {
    assert.ok(text.includes(n), n);
  }
  for (const id of ["DC1", "DC2", "DC3", "DC4", "DC5", "DC6", "DC7", "DC8", "DD1", "DD2", "DD3", "DD4", "DD5", "DD6", "DR1", "DR2", "DR3", "DR4", "DR5", "DR6"]) assert.ok(new RegExp(`\\b${id}\\b`).test(text), id);
  assert.ok(text.includes("a break never waives them"), "DC6 and DC7 are never waived");
  // DC6 and DC7 are judged by a reviewer; the accessibility skill does not check 1.4.1 (review I1).
  for (const l of text.split("\n").filter((x) => /DC6|DC7/.test(x) && x.includes("lazuli-accessibility-check"))) {
    assert.ok(!/(checked|covered|measured) (with|by) `lazuli-accessibility-check`/.test(l) && l.includes("does not check them"), l);
  }
  assert.ok(text.includes("a reviewer judges"), "a reviewer judges DC6 and DC7");
  assert.deepEqual(findProcessRefs(text), [], "no process wording");
  assert.ok(!text.includes(EMDASH));
  // Only the rule ids of its own area; a hex color is not an id.
  const ids = text.match(/(?<!#)\b[A-Z]{2}\d+\b/g) ?? [];
  for (const id of ids) assert.match(id, /^(DC|DD|DR)\d+$/, id);
  // The sheet is reviewer material; the first look step never mentions it.
  const firstLook = text.split("\n").filter((l) => l.includes("record-first-look"));
  assert.ok(firstLook.length > 0);
  for (const l of firstLook) assert.ok(!l.includes("charts-"), l);
});

test("the data skill asks for a hypothesis id only where the rule has one (DR1 has none)", async () => {
  const text = await dataSkill();
  const step = text.split("\n").find((l) => l.startsWith("1. Measure:"));
  assert.ok(step, "Review step 1");
  assert.ok(step.includes("Quote DR1 to DR5 with their hypothesis ids where they have one"), step);
  assert.ok(!/DR1 to DR5 with their hypothesis ids(?! where they have one)/.test(text), "an unqualified ask for DR1's hypothesis id");
});

test("the data skill never says the CLI finds a chart clear or accessible", async () => {
  const text = await dataSkill();
  assert.ok(!/(is|are|was|were) (clear|readable|accessible|color ?blind safe|colou?r-blind safe)\b/i.test(text.split("## What never to say")[0]), "claims a quality");
  assert.ok(text.includes("Never say a chart is clear"), "says what never to claim");
});

test("the data skill logs each rule id under its own decision text", async () => {
  const text = await dataSkill();
  const lines = [...text.matchAll(/record-decision --decision "([^"]+)"[^\n]*--rule "([A-Z]{2}\d+) followed"/g)];
  const texts = lines.map((m) => m[1]);
  assert.ok(texts.length >= 4, `${texts.length} record-decision lines`);
  assert.equal(new Set(texts).size, texts.length, `decision texts repeat: ${texts.join(" | ")}`);
  const rules = lines.map((m) => m[2]);
  assert.equal(new Set(rules).size, rules.length, `rule ids repeat: ${rules.join(" | ")}`);
  assert.ok(text.includes("replaces the earlier entry"));
});

test("review-design puts the chart sheet in the review", async () => {
  const text = (await readFile(join(procDir, "review-design.md"), "utf8")).replace(/\r\n/g, "\n");
  const line = text.split("\n").find((l) => l.includes("charts-<width>.png"));
  assert.ok(line && line.includes("data area") && line.includes("`Charts for review: <path>`") && line.includes("attach that file to the review"), line);
  assert.ok(line.includes("never to the first look"), line);
  const router = section(routerText, "check-design");
  assert.ok(router.includes("charts-<width>.png") && router.includes("writes no chart sheet"), "router check-design names the sheet and the hook");
  const color = (await readFile(join(skillsDir, "lazuli-color-states-and-signals", "SKILL.md"), "utf8")).replace(/\r\n/g, "\n");
  assert.ok(color.includes("lazuli-data-charts-and-dashboards"), "color skill sends charts to the data skill");
});

test("behavior cases include the data cases", async () => {
  const cases = JSON.parse(await readFile(join(root, "evals", "behavior", "cases.json"), "utf8"));
  for (const id of ["data-chart-create", "data-chart-review", "data-dashboard"]) {
    const c = cases.find((x) => x.id === id);
    assert.ok(c && c.prompt && c.look_for, id);
    assert.ok(!(c.prompt + c.look_for).includes(EMDASH));
  }
  const create = cases.find((x) => x.id === "data-chart-create").look_for;
  for (const n of ["title", "zero", "direct labels", "one highlight", "text alternative", "check-design --area data", "hypothesis ids", "clear"]) assert.ok(create.includes(n), n);
  const review = cases.find((x) => x.id === "data-chart-review").look_for;
  for (const n of ["DR3", "DR4", "DR5", "sheet", "direct labels", "1.4.1"]) assert.ok(review.includes(n), n);
  const dash = cases.find((x) => x.id === "data-dashboard").look_for;
  for (const n of ["questions", "comparison", "same color", "states", "mobile"]) assert.ok(dash.includes(n), n);
});

test("the areas index lists the kit areas in order, and the Data notes name the model", async (t) => {
  const text = (await readFile(join(root, "README.md"), "utf8")).replace(/\r\n/g, "\n");
  // The README points at the areas index, whose rows follow the kit areas in report order.
  const kit = await loadKit({ dirs: [KIT_RULES_DIR] });
  assert.equal(kit.areas.length, 9);
  const index = (await readFile(join(root, "docs", "areas", "README.md"), "utf8")).replace(/\r\n/g, "\n");
  const rows = index.split("\n").filter((l) => /^\| \[/.test(l)).map((l) => l.match(/\]\(([a-z-]+)\.md\)/)[1]);
  assert.deepEqual(rows, [...kit.areas].sort((a, b) => a.order - b.order).map((a) => a.area));
  assert.ok(section(text, "How rules work").includes("docs/areas/README.md"), "How rules work points at the index");
  assert.deepEqual(kit.areas.slice(-3).map((a) => [a.area, a.order]), [["motion", 70], ["content", 80], ["data", 90]]);
  const body = (await readFile(join(root, "docs", "areas", "notes", "data.md"), "utf8")).replace(/\r\n/g, "\n");
  for (const n of ["check-design --area data", "svg", "canvas", "Machado", "2009", "charts-<width>.png", "`Charts for review: <path>`", "never hovers, clicks or scrolls", "first look", "hypothesis", "DC6", "DC7", "norms", "local fixtures"]) assert.ok(body.includes(n), n);
  assert.ok(!body.includes(EMDASH));
  // The post-edit check writes no chart sheet.
  const hook = text.split("\n").find((l) => l.startsWith("- **After an edit**"));
  assert.ok(hook && hook.includes("writes no chart sheet"), hook);
  assert.ok(body.includes("writes no chart sheet"), "Data notes say the hook writes no sheet");
  await t.test("the README names no private string", async (st) => {
    const strings = await privateStrings();
    if (strings.length === 0) return st.skip(PRIVATE_SKIP);
    assert.deepEqual(privateHits(text, strings), []);
  });
});

test("the no-sheet note says any check-design run with the data area writes the sheet", async () => {
  const { NO_SHEET_NOTE } = await import("../src/measure/chart.mjs");
  assert.ok(NO_SHEET_NOTE.includes("a check-design run that includes the data area writes it"), NO_SHEET_NOTE);
  assert.ok(!NO_SHEET_NOTE.includes("--area data writes it"), NO_SHEET_NOTE);
});

test("the review-design procedure names the pending verdict", async () => {
  const text = (await readFile(join(procDir, "review-design.md"), "utf8")).replace(/\r\n/g, "\n");
  assert.ok(text.includes('"verdict": "pending"'), "review-design lacks the pending record");
  assert.ok(text.includes("Never answer the first look or the review yourself"), "review-design lacks the never-answer rule");
  assert.ok(text.includes("The gate stays closed"), "review-design must say the gate stays closed");
  for (const n of ["improve", "create"]) {
    const t = await readFile(join(procDir, `${n}.md`), "utf8");
    assert.ok(t.includes("pending"), `${n}.md must name the pending review`);
  }
});

test("show-options names the phone height and the screens flag for a phone audience", async () => {
  const text = (await readFile(join(procDir, "show-options.md"), "utf8")).replace(/\r\n/g, "\n");
  assert.ok(text.includes("--width 390 --height 844"), "phone height");
  assert.ok(text.includes("--screens 3"), "screens flag");
});

test("the set-goals step names record-decision --rule none for a changed goal", () => {
  const text = section(routerText, "set-goals");
  assert.ok(text.includes('lazuli record-decision --rule none --decision "<Field> changed: was <old>; now <new>. <reason>"'), "set-goals section");
});

test("the record-break usage lists superseded", async () => {
  const bin = await readFile(join(dirname(fileURLToPath(import.meta.url)), "..", "bin", "lazuli.mjs"), "utf8");
  assert.ok(bin.includes("--status trying|kept|reverted|superseded"));
});

test("the components procedure exists and names add --list, add, data-primary and record-break", async () => {
  const text = (await readFile(join(procDir, "components.md"), "utf8")).replace(/\r\n/g, "\n");
  for (const n of ["add --list", "lazuli add <piece>", "data-primary", "record-break", "lazuli-content-voice", "--status trying", "--status reverted", "measured_by", "overflow-x: clip", "## References", "procedures/create.md", "end of your answer"]) {
    assert.ok(text.includes(n), `components.md lacks ${n}`);
  }
  for (const w of ["1440", "768", "390"]) assert.ok(text.includes(w), `components.md lacks ${w}`);
  for (const piece of SECTIONS_1_1) assert.ok(text.includes("`" + piece + "`"), `components.md lacks ${piece}`);
  assert.ok(text.includes("never applied alone"), "empty measured_by rule");
});

test("create and improve point to the components procedure in step 5", async () => {
  for (const n of ["create", "improve"]) {
    const text = (await readFile(join(procDir, `${n}.md`), "utf8")).replace(/\r\n/g, "\n");
    const step5 = text.split("\n").find((l) => l.startsWith("5. "));
    assert.ok(step5 && step5.includes("procedures/components.md"), `${n} step 5`);
  }
});

test("the router lists components and the delegate break paragraph names variants", () => {
  assert.ok(routerText.includes("/lazuli components"), "commands table");
  const brk = section(routerText, "break-a-rule");
  assert.ok(/variant/i.test(brk) && brk.includes("--variant"), "break-a-rule names variants");
  assert.ok(readmeText.includes("`/lazuli components`"), "README names the components procedure");
});

test("the Brand line description names the optional font role", () => {
  assert.ok(routerText.includes("(display)") && routerText.includes("(text)"), "router names font roles");
});

test("components pins the full revert, the single-quote goal warning and the references step before the proposal", async () => {
  const text = (await readFile(join(procDir, "components.md"), "utf8")).replace(/\r\n/g, "\n");
  const revert = text.split("\n").find((l) => l.includes("When the check does not pass, revert"));
  assert.ok(revert, "revert step");
  assert.ok(revert.includes("lazuli add <piece>") && revert.includes("paste the default markup") && revert.includes("--status reverted"), "revert pastes the default markup back");
  assert.ok(revert.indexOf("paste the default markup") < revert.indexOf("--status reverted"), "paste before recording reverted");
  assert.ok(text.includes("a goal name that holds a single quote breaks the command"), "single quote warning");
  assert.ok(!/as step \d+ says/.test(text), "no pointer to a step number that does not exist");
  assert.ok(text.indexOf("Let the references lean the choice") < text.indexOf("Propose the piece for the goal"), "references before the proposal");
});

test("the router description names components", () => {
  assert.ok(routerText.match(/^description:\s*(.+)$/m)[1].includes("components"));
});

test("the libraries procedure exists and names record-library, check-licenses, the modes and the MCP independence", async () => {
  const text = (await readFile(join(procDir, "libraries.md"), "utf8")).replace(/\r\n/g, "\n");
  for (const n of ["lazuli record-library", "lazuli check-licenses", "record-decision", "--status unblocked", "--reason", "procedures/components.md", "never depends on any MCP server being present", "never chooses a blocked or unknown license", "director", "delegate"]) {
    assert.ok(text.includes(n), `libraries.md lacks ${n}`);
  }
  const commands = text.match(/`lazuli [^`]*`/g) ?? [];
  assert.ok(commands.some((c) => c.includes("--name '")), "a printed command quotes its values");
  for (const c of commands) assert.ok(!c.includes('"'), `printed commands use single quotes: ${c}`);
});

test("create and improve point to the libraries procedure in step 5, beside components", async () => {
  for (const n of ["create", "improve"]) {
    const text = (await readFile(join(procDir, `${n}.md`), "utf8")).replace(/\r\n/g, "\n");
    const step5 = text.split("\n").find((l) => l.startsWith("5. "));
    assert.ok(step5 && step5.includes("procedures/components.md") && step5.includes("procedures/libraries.md"), `${n} step 5`);
    assert.ok(step5.includes("a data grid, a rich text editor, a map") && !/form, dialog or menu/.test(step5), `${n} step 5 sends only what the kit does not hold to a library`);
  }
});

test("the router and README name check-licenses and the libraries procedure", () => {
  assert.ok(routerText.includes("procedures/libraries.md"), "router points to the libraries procedure");
  assert.ok(routerText.includes("`check-licenses`"), "router names check-licenses");
  assert.ok(readmeText.includes("| `check-licenses` |"), "README command table row");
  const d = routerText.match(/^description:s*(.+)$/m)[1];
  assert.ok(d.includes("check-licenses"), "router description names check-licenses");
  const create = section(routerText, "create");
  assert.ok(create.includes("procedures/components.md") && create.includes("procedures/libraries.md"), "router create summary points to components and libraries");
});

test("the references procedure exists: three sources, the gallery policy, measure-reference, Take and Avoid, Brand wins", async () => {
  const text = (await readFile(join(procDir, "references.md"), "utf8")).replace(/\r\n/g, "\n");
  for (const n of ["## Moodboard", "policy/galleries.yaml", "robots.txt", "never crawls a gallery", "lazuli measure-reference", "--kind gallery", "Take", "Avoid", "director", "delegate", "assumptions", "Brand wins", "said in words", "steer", "never the gallery page", "before measuring", "read again only when"]) {
    assert.ok(text.includes(n), `references.md lacks ${n}`);
  }
  for (const status of ["allowed", "listing-only", "forbidden", "unknown"]) assert.ok(text.includes(`\`${status}\``), `references.md lacks ${status}`);
  const commands = text.match(/`lazuli [^`]*`/g) ?? [];
  assert.ok(commands.some((c) => c.includes("--name '")), "a printed command quotes its values");
  for (const c of commands) assert.ok(!c.includes('"'), `printed commands use single quotes: ${c}`);
});

test("show-options names references in steps 2 and 4, and components points to the references procedure", async () => {
  const text = (await readFile(join(procDir, "show-options.md"), "utf8")).replace(/\r\n/g, "\n");
  const step = (n) => text.split("\n").find((l) => l.startsWith(`${n}. `));
  const s2 = step(2);
  assert.ok(s2.includes("## References") && s2.includes("Leans on: <reference name>") && s2.includes("at least two options") && s2.includes("at least one option leans on none") && s2.includes("any HTML comment of the file counts"), "show-options step 2");
  assert.ok(step(4).includes("name the reference in words next to it"), "show-options step 4");
  const components = (await readFile(join(procDir, "components.md"), "utf8")).replace(/\r\n/g, "\n");
  assert.ok(components.split("\n").find((l) => l.includes("Let the references lean the choice")).includes("procedures/references.md"), "components references step");
});

test("the router's LAZULI.md paragraph lists Libraries, References and Moodboard, and points to the references procedure", () => {
  const para = routerText.split("\n").find((l) => l.startsWith("`## Product`"));
  for (const s of ["## Libraries", "## References", "## Moodboard"]) assert.ok(para.includes(`\`${s}\``), `LAZULI.md paragraph lacks ${s}`);
  assert.ok(routerText.includes("procedures/references.md"), "router points to the references procedure");
});
