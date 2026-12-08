import "./helpers/home.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse, stringify } from "yaml";
import { openTarget } from "../src/browser.mjs";
import { checkDesign } from "../src/commands/check-design.mjs";
import { measureContent } from "../src/measure/content.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

const fixture = (name) => fileURLToPath(new URL(`./fixtures/content/${name}`, import.meta.url));
const stubFile = fileURLToPath(new URL("../scripts/stub-rules/content.yaml", import.meta.url));
const kitArea = fileURLToPath(new URL("../rules/content", import.meta.url));
const WIDTH = 1440;

// The content stub rules as a loadable area: measures, origins, statuses and thresholds come from the stub
// file as written; ids, required text and the hypothesis row are filled in so loadKit accepts them. Only the
// content.* ids are loaded here (terms and extreme register in later tasks).
const stubs = parse(await fs.readFile(stubFile, "utf8")).filter((r) => r.measure.startsWith("content."));
const rules = stubs.map((r, i) => ({
  id: `SC${i + 1}`,
  name: r.name,
  area: "content",
  moment: "review",
  skill: "lazuli-content-interface-writing",
  rule: "A stub rule.",
  why: "A stub needs one rule.",
  origin: r.origin,
  source: "Stub source",
  when_to_break: "Never.",
  break_effect: "None.",
  test: "check-design reads it.",
  example: "A stub.",
  counterexample: "Not a stub.",
  measure: r.measure,
  ...(r.status ? { status: r.status, hypothesis: "H1" } : {}),
  ...(r.threshold ? { threshold: r.threshold } : {}),
}));
const ruleFor = (measure) => rules.find((r) => r.measure === measure);

let rulesDir;
let previous;
before(async () => {
  rulesDir = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-content-rules-"));
  await fs.mkdir(path.join(rulesDir, "content"));
  const area = (await fs.readFile(path.join(kitArea, "_area.yaml"), "utf8")).replace("prefixes: [CW, CV, CR]", "prefixes: [SC]");
  await fs.writeFile(path.join(rulesDir, "content", "_area.yaml"), area);
  await fs.copyFile(path.join(kitArea, "HYPOTHESES.md"), path.join(rulesDir, "content", "HYPOTHESES.md"));
  await fs.writeFile(path.join(rulesDir, "content", "stub.yaml"), stringify(rules));
  previous = process.env.LAZULI_RULES_DIR;
  process.env.LAZULI_RULES_DIR = rulesDir;
});
after(async () => {
  if (previous === undefined) delete process.env.LAZULI_RULES_DIR;
  else process.env.LAZULI_RULES_DIR = previous;
  if (rulesDir) await fs.rm(rulesDir, { recursive: true, force: true });
});

const cache = new Map();
async function run(name) {
  if (cache.has(name)) return cache.get(name);
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-content-"));
  try {
    const result = await checkDesign({ target: fixture(name), widths: [WIDTH], cwd, browser: await sharedBrowser() });
    cache.set(name, result);
    return result;
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
}
const findingOf = (result, measure) => result.findings.find((f) => f.ruleId === ruleFor(measure).id);
const report = (result) => result.measures[0].content;
const show = (result) => JSON.stringify({ findings: result.findings, report: report(result), errors: result.measures[0].errors }, null, 1);

// Reads a fixture directly with measureContent (the shared page stays open for the caller).
async function direct(name, fn) {
  const page = await openTarget(await sharedBrowser(), fixture(name), WIDTH);
  try {
    return await fn(page);
  } finally {
    await page.context().close();
  }
}

test("labels gives the generic hint naming Submit, OK and Enviar and not Learn more", { skip: noBrowser }, async () => {
  const result = await run("labels.html");
  const f = findingOf(result, "content.generic-labels");
  assert.equal(f?.level, "hint", show(result));
  assert.ok(f.message.startsWith('3 buttons are named only by a generic word: "Submit", "OK", "Enviar".'), f.message);
  for (const name of ["Submit", "OK", "Enviar"]) assert.ok(f.evidence.some((e) => e.startsWith(`"${name}" (`)), f.evidence.join("\n"));
  assert.ok(!f.message.includes("Learn more") && !f.evidence.some((e) => e.includes("Learn more")), f.evidence.join("\n"));
});

test('labels gives the length hint naming the seven-word button with "7 words"', { skip: noBrowser }, async () => {
  const result = await run("labels.html");
  const f = findingOf(result, "content.label-length");
  assert.equal(f?.level, "hint", show(result));
  assert.ok(f.message.startsWith("1 button uses more than 5 words."), f.message);
  assert.deepEqual(f.evidence, ['"Create my free account now today please" (button.b-long): 7 words']);
});

test("labels mixes title and sentence and reads the uppercase transform", { skip: noBrowser }, async () => {
  const result = await run("labels.html");
  const f = findingOf(result, "content.label-case");
  assert.equal(f?.level, "hint", show(result));
  assert.ok(f.message.startsWith("Buttons mix 3 capitalization styles: sentence (3), title (3), uppercase (1)."), f.message);
  assert.deepEqual(f.evidence, ['sentence: "Create my free account now today please"', 'title: "Book A Visit"', 'uppercase: "save draft"']);
});

test('"Fale com a Maria" reads title and "Terms of Service" reads title', { skip: noBrowser }, async () => {
  const buttons = report(await run("labels.html")).buttons;
  const style = (name) => buttons.find((b) => b.name === name)?.style;
  assert.equal(style("Fale com a Maria"), "title");
  assert.equal(style("Terms of Service"), "title");
  assert.equal(style("Submit"), null);
  // Read from the source text, never from the rendered capitals.
  assert.ok(buttons.some((b) => b.name === "save draft" && b.style === "uppercase"), JSON.stringify(buttons));
});

test('the painted link "Ver planos" counts as a button', { skip: noBrowser }, async () => {
  const r = report(await run("labels.html"));
  assert.ok(r.buttons.some((b) => b.name === "Ver planos" && b.style === "sentence"), JSON.stringify(r.buttons));
  assert.ok(!r.buttons.some((b) => b.name === "Learn more"));
  const learn = r.items.find((i) => i.text === "Learn more");
  assert.equal(learn?.kind, "link");
  assert.equal(r.buttons.length, 10);
});

test("a two-block card link reads its blocks apart and keeps its fragment", { skip: noBrowser }, async () => {
  const r = report(await run("labels.html"));
  const card = r.items.find((i) => i.selector === "a.card");
  assert.equal(card?.text, "Linen shirt From R$ 120", JSON.stringify(r.items));
  // A non-empty fragment is part of the destination.
  assert.ok(card.href.endsWith("/shirt#top"), card.href);
  assert.equal(card.nav, false);
  assert.ok(r.items.some((i) => i.kind === "heading" && i.text === "Linen shirt"));
});

test("errors lists Invalid as generic, ERR_422 as a code alone, and the date message as not naming its field", { skip: noBrowser }, async () => {
  const result = await run("errors.html");
  const f = findingOf(result, "content.errors");
  assert.equal(f?.level, "hint", show(result));
  assert.ok(f.message.startsWith("4 of 5 error messages say too little to act on."), f.message);
  const ev = f.evidence.join("\n");
  assert.ok(f.evidence.includes('"Invalid" on the "Email" field (input#email): a generic phrase, does not name its field'), ev);
  assert.ok(f.evidence.includes('"ERR_422" on the "Phone" field (input#phone): a code alone, does not name its field'), ev);
  assert.ok(f.evidence.includes('"Este campo é obrigatório" on the "Data de nascimento" field (input#birth): does not name its field'), ev);
});

test('"Enter your full name" names its field', { skip: noBrowser }, async () => {
  const r = report(await run("errors.html"));
  const e = r.errors.find((x) => x.text === "Enter your full name");
  assert.equal(e?.field, "Full name");
  assert.equal(e.namesField, true);
  const f = findingOf(await run("errors.html"), "content.errors");
  assert.ok(!f.evidence.some((x) => x.includes("Enter your full name")), f.evidence.join("\n"));
});

test('the alert "Something went wrong" is generic and has no field', { skip: noBrowser }, async () => {
  const result = await run("errors.html");
  const e = report(result).errors.find((x) => x.text === "Something went wrong");
  assert.equal(e?.field, null);
  assert.equal(e.namesField, null);
  assert.ok(findingOf(result, "content.errors").evidence.includes('"Something went wrong" on an alert (div.banner): a generic phrase'));
});

test("the hidden template and the sr-only error are not read", { skip: noBrowser }, async () => {
  const r = report(await run("errors.html"));
  // 4 field messages and 1 alert; the phone message (role alert, tied to its field) is not counted twice.
  assert.equal(r.errors.length, 5, JSON.stringify(r.errors));
  assert.equal(r.errors.filter((e) => e.field !== null).length, 4);
  assert.equal(r.errors.filter((e) => e.text === "Invalid").length, 1);
  assert.equal(r.errors.filter((e) => e.text === "ERR_422").length, 1);
});

test("no-errors gives null with the staged-error note", { skip: noBrowser }, async () => {
  const result = await run("no-errors.html");
  assert.equal(findingOf(result, "content.errors"), undefined, show(result));
  assert.ok(
    report(result).notes.includes("No error message is shown on this render; stage an error state to check the wording (see lazuli-ui-states-and-system)."),
    report(result).notes.join("\n"),
  );
});

test("clean-labels passes generic, length and case", { skip: noBrowser }, async () => {
  const result = await run("clean-labels.html");
  assert.equal(findingOf(result, "content.generic-labels")?.message.startsWith("None of the 3 buttons is named only by a generic word."), true, show(result));
  assert.equal(findingOf(result, "content.label-length")?.message.startsWith("Each of the 3 buttons uses 5 words or fewer."), true, show(result));
  assert.equal(findingOf(result, "content.label-case")?.message.startsWith("The 3 buttons with a readable style share one: sentence."), true, show(result));
  for (const id of ["content.generic-labels", "content.label-length", "content.label-case"]) assert.equal(findingOf(result, id).level, "pass");
});

test("two runs give the same report", { skip: noBrowser }, async () => {
  const ctx = { width: WIDTH, rules };
  await direct("labels.html", async (page) => {
    assert.deepEqual(await measureContent(page, ctx), await measureContent(page, ctx));
  });
  await direct("errors.html", async (page) => {
    assert.deepEqual(await measureContent(page, ctx), await measureContent(page, ctx));
  });
});

test("the shared page is unchanged after the read", { skip: noBrowser }, async () => {
  await direct("errors.html", async (page) => {
    const before = await page.evaluate(() => document.documentElement.outerHTML.length);
    await measureContent(page, { width: WIDTH, rules });
    assert.equal(await page.evaluate(() => document.getElementById("lazuli-at-rest")), null);
    assert.equal(await page.evaluate(() => document.documentElement.outerHTML.length), before);
  });
});

// An icon button named only by aria-label shows no text, so no case is on screen to read: its style is null and
// CR3 leaves it out, whatever the name's own capitals.
test("a control with no rendered text has no capitalization style", { skip: noBrowser }, async () => {
  const context = await (await sharedBrowser()).newContext({ viewport: { width: WIDTH, height: 900 } });
  try {
    const page = await context.newPage();
    await page.setContent(
      '<main><button type="button" aria-label="Show password"><svg width="20" height="20" aria-hidden="true"><circle cx="10" cy="10" r="6"/></svg></button><button type="submit" style="text-transform: uppercase">Sign in</button><button type="button">Send a new code</button></main>',
    );
    const { buttons } = await measureContent(page);
    assert.deepEqual(
      buttons.map((b) => [b.name, b.style]),
      [["Show password", null], ["Sign in", "uppercase"], ["Send a new code", "sentence"]],
    );
  } finally {
    await context.close();
  }
});

// An input button paints its value as its text, so CR3 reads its case; an icon button named only by aria-label
// paints none and stays out.
test("an input button's value is shown text and keeps its style; an aria-label alone does not", { skip: noBrowser }, async () => {
  const context = await (await sharedBrowser()).newContext({ viewport: { width: WIDTH, height: 900 } });
  try {
    const page = await context.newPage();
    await page.setContent(
      '<main><form><input type="submit" value="Create Account"><input type="button" value="send a new code" style="text-transform: uppercase"></form><button type="button" aria-label="Show password"><svg width="20" height="20" aria-hidden="true"><circle cx="10" cy="10" r="6"/></svg></button></main>',
    );
    const { buttons } = await measureContent(page);
    assert.deepEqual(
      buttons.map((b) => [b.name, b.style]),
      [["Create Account", "title"], ["send a new code", "uppercase"], ["Show password", null]],
    );
  } finally {
    await context.close();
  }
});
