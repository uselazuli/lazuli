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
import { formatReport } from "../src/report/format.mjs";
import { measureTerms } from "../src/measure/terms.mjs";
import { termsEvaluators } from "../src/report/evaluators/terms.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

const fixture = (name) => fileURLToPath(new URL(`./fixtures/content/${name}`, import.meta.url));
const stubFile = fileURLToPath(new URL("../scripts/stub-rules/content.yaml", import.meta.url));
const kitArea = fileURLToPath(new URL("../rules/content", import.meta.url));
const WIDTH = 1440;

// The two terms stub rules as a loadable area (the pattern of tests/measure-content.test.mjs).
const stubs = parse(await fs.readFile(stubFile, "utf8")).filter((r) => r.measure.startsWith("terms."));
const rules = stubs.map((r, i) => ({
  id: `ST${i + 1}`,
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
  ...(r.status ? { status: r.status, hypothesis: "H5" } : {}),
  ...(r.threshold ? { threshold: r.threshold } : {}),
}));
const ruleFor = (measure) => rules.find((r) => r.measure === measure);

let rulesDir;
let previous;
before(async () => {
  rulesDir = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-terms-rules-"));
  await fs.mkdir(path.join(rulesDir, "content"));
  const area = (await fs.readFile(path.join(kitArea, "_area.yaml"), "utf8")).replace("prefixes: [CW, CV, CR]", "prefixes: [ST]");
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
async function run(...names) {
  const key = names.join("|");
  if (cache.has(key)) return cache.get(key);
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-terms-"));
  try {
    const [target, ...more] = names.map(fixture);
    const result = await checkDesign({ target, screens: more, widths: [WIDTH], cwd, browser: await sharedBrowser() });
    cache.set(key, result);
    return result;
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
}
const findingOf = (result, measure) => result.findings.find((f) => f.ruleId === ruleFor(measure).id);
const report = (result) => result.siteMeasures[0].terms;
const show = (result) => JSON.stringify({ findings: result.findings, report: report(result), errors: result.siteMeasures[0]?.errors }, null, 1);

// Opens the given screens (each { target, url?, route? }) and calls measureTerms directly; closes every context.
async function direct(screens, fn) {
  const browser = await sharedBrowser();
  const pages = [];
  try {
    for (const s of screens) {
      const page = await openTarget(browser, s.url ?? s.target, WIDTH, s.route ? { prepare: (c) => c.route("**/*", s.route) } : {});
      pages.push({ target: s.url ?? s.target, page });
    }
    return await fn(pages);
  } finally {
    for (const { page } of pages) await page.context().close().catch(() => {});
  }
}

test("Pricing and Plans to one page give the same-target hint naming both screens", { skip: noBrowser }, async () => {
  const result = await run("terms-a.html", "terms-b.html");
  const f = findingOf(result, "terms.same-target");
  assert.equal(f?.level, "hint", show(result));
  assert.ok(f.message.startsWith("1 destination is named in more than one way: pricing.html."), f.message);
  assert.deepEqual(f.evidence, ['pricing.html: "Pricing" on terms-a.html; "Plans" on terms-b.html']);
  assert.deepEqual(f.screens, [fixture("terms-a.html"), fixture("terms-b.html")]);
});

test("Contact and Contact us are one name", { skip: noBrowser }, async () => {
  const r = report(await run("terms-a.html", "terms-b.html"));
  const contact = r.destinations.find((d) => d.href.endsWith("/contact.html"));
  assert.ok(contact, JSON.stringify(r.destinations));
  assert.deepEqual(contact.names, [{ name: "Contact", screens: [0], count: 2 }]);
});

test("a card title and View product are not compared", { skip: noBrowser }, async () => {
  const r = report(await run("terms-a.html", "terms-b.html"));
  assert.ok(!r.destinations.some((d) => d.href.endsWith("/shirt.html")), JSON.stringify(r.destinations));
  assert.deepEqual(r.destinations.map((d) => path.basename(d.href)), ["pricing.html", "contact.html"]);
});

test("E-mail and Email, Log in and Login are one term written two ways", { skip: noBrowser }, async () => {
  const result = await run("terms-a.html", "terms-b.html");
  const f = findingOf(result, "terms.spelling");
  assert.equal(f?.level, "hint", show(result));
  assert.ok(f.message.startsWith('2 terms are written in more than one way: "log in" and "login"; "e-mail" and "email".'), f.message);
  assert.deepEqual(f.evidence, ['"log in" on terms-a.html (1); "login" on terms-b.html (1)', '"e-mail" on terms-a.html (1); "email" on terms-b.html (1)']);
});

test('terms-pt-a and terms-pt-b flag "bem-vindo" and "bem vindo" only', { skip: noBrowser }, async () => {
  const result = await run("terms-pt-a.html", "terms-pt-b.html");
  const r = report(result);
  assert.deepEqual(
    r.spellings.map((s) => s.forms.map((x) => x.form)),
    [["bem-vindo", "bem vindo"]],
    JSON.stringify(r.spellings),
  );
  for (const key of ["voce", "você", "esta", "está", "e", "é", "1000", "1000clientes"]) assert.ok(!r.spellings.some((s) => s.key === key), key);
  const f = findingOf(result, "terms.spelling");
  assert.ok(f.message.startsWith('1 term is written in more than one way: "bem-vindo" and "bem vindo".'), f.message);
});

test("curly apostrophes keep it's, we're and we'll apart from its, were and well; E-mail and Email still hint", { skip: noBrowser }, async () => {
  const result = await run("terms-apos-a.html", "terms-apos-b.html");
  const r = report(result);
  assert.deepEqual(r.spellings.map((s) => s.forms.map((x) => x.form)), [["e-mail", "email"]], JSON.stringify(r.spellings));
  for (const word of ["it's", "we're", "we'll", "its", "were", "well"]) assert.ok(r.spellings.every((s) => s.key !== word.replace(/[-. ]/g, "") || s.forms.length < 2), word);
  const f = findingOf(result, "terms.spelling");
  assert.ok(f.message.startsWith('1 term is written in more than one way: "e-mail" and "email".'), f.message);
});

test("one screen gives no terms reading; the same page twice gives the not-measured note", { skip: noBrowser }, async () => {
  const one = await run("terms-a.html");
  assert.deepEqual(one.siteMeasures, []);
  assert.ok(!one.findings.some((f) => f.ruleId.startsWith("ST")), JSON.stringify(one.findings));
  // The note names the site measurer that was skipped, terms, also for a single target.
  const NOTE = "Terms across screens were not measured: they need two or more screens (give more targets or use --site).";
  assert.ok(formatReport(one).includes(NOTE), formatReport(one));
  const twice = await run("terms-a.html", "terms-a.html");
  assert.equal(twice.siteSkipped, true);
  assert.deepEqual(twice.siteMeasures, []);
  assert.deepEqual(twice.siteNotMeasured, ["terms"]);
  assert.ok(!twice.findings.some((f) => f.ruleId.startsWith("ST")), JSON.stringify(twice.findings));
  assert.ok(formatReport(twice).includes(NOTE), formatReport(twice));
});

test("terms-a with terms-same passes same-target", { skip: noBrowser }, async () => {
  const result = await run("terms-a.html", "terms-same.html");
  const f = findingOf(result, "terms.same-target");
  assert.equal(f?.level, "pass", show(result));
  assert.ok(f.message.startsWith("Each of the 2 destinations linked from navigation more than once keeps one name."), f.message);
  const s = findingOf(result, "terms.spelling");
  assert.equal(s?.level, "pass", show(result));
  assert.ok(s.message.startsWith(`No term among ${report(result).words} distinct words is written in two ways.`), s.message);
});

test("one destination linked once gives null with its note", { skip: noBrowser }, async () => {
  const result = await run("terms-b.html", "terms-pt-a.html");
  assert.equal(findingOf(result, "terms.same-target"), undefined, show(result));
  assert.deepEqual(report(result).destinations, []);
  assert.ok(report(result).notes.includes("No destination is linked from navigation more than once, so names were not compared."), show(result));
});

test("a one-page nav of anchors and a logo link pass same-target", { skip: noBrowser }, async () => {
  const one = { target: fixture("terms-onepage.html") };
  const r = await direct([one, one], (pages) => measureTerms(pages, { width: WIDTH }));
  assert.deepEqual(
    r.destinations.map((d) => [d.href.slice(d.href.lastIndexOf("/") + 1), d.names.map((n) => n.name)]),
    [["terms-onepage.html", ["Home"]], ["terms-onepage.html#sobre", ["Sobre"]], ["terms-onepage.html#contato", ["Contato"]], ["terms-onepage.html#trabalho", ["Trabalho"]]],
  );
});

test("a non-local screen is read without clicks", { skip: noBrowser }, async () => {
  const requests = [];
  const route = (file) => async (r) => {
    const u = new URL(r.request().url());
    requests.push(r.request().url());
    if (u.hostname === "terms.example" && (u.pathname === "/" || u.pathname === "/b.html") && r.request().method() === "GET") {
      return r.fulfill({ status: 200, contentType: "text/html", body: await fs.readFile(fixture(file)) });
    }
    return r.abort();
  };
  const remote = await direct(
    [
      { url: "http://terms.example/", route: route("terms-a.html") },
      { url: "http://terms.example/b.html", route: route("terms-b.html") },
    ],
    async (pages) => {
      const out = await measureTerms(pages, { width: WIDTH });
      assert.deepEqual(pages.map((p) => p.page.url()), ["http://terms.example/", "http://terms.example/b.html"]);
      return out;
    },
  );
  // Only the two documents were asked for: no link was followed.
  assert.deepEqual(requests.filter((u) => !u.endsWith("/favicon.ico")), ["http://terms.example/", "http://terms.example/b.html"]);
  const local = await direct([{ target: fixture("terms-a.html") }, { target: fixture("terms-b.html") }], (pages) => measureTerms(pages, { width: WIDTH }));
  const shape = (r) => ({ ...r, screens: null, destinations: r.destinations.map((d) => ({ ...d, href: path.basename(d.href) })) });
  assert.deepEqual(remote.screens, ["http://terms.example/", "http://terms.example/b.html"]);
  assert.deepEqual(shape(remote), shape(local));
});

test("a screen that fails to read is a note and the others are compared", { skip: noBrowser }, async () => {
  const broken = { target: "broken.html", page: { evaluate: async () => { throw new Error("boom"); } } };
  const r = await direct([{ target: fixture("terms-a.html") }, { target: fixture("terms-b.html") }], (pages) =>
    measureTerms([pages[0], broken, pages[1]], { width: WIDTH }),
  );
  assert.ok(r.notes.includes("1 screen could not be read: broken.html."), r.notes.join("\n"));
  assert.deepEqual(r.screens.length, 3);
  const pricing = r.destinations.find((d) => d.href.endsWith("/pricing.html"));
  assert.deepEqual(pricing.names, [{ name: "Pricing", screens: [0], count: 1 }, { name: "Plans", screens: [2], count: 1 }]);
});

// Serves a fixture at http://terms.example/<path> and aborts every other request.
const serve = (file) => async (r) => {
  const u = new URL(r.request().url());
  if (u.hostname === "terms.example" && r.request().method() === "GET" && !u.pathname.endsWith(".ico")) {
    return r.fulfill({ status: 200, contentType: "text/html", body: await fs.readFile(fixture(file)) });
  }
  return r.abort();
};

test('"Home" to "/" and "Contact" to "/#contact" are two destinations; two names for "/#contact" still hint', { skip: noBrowser }, async () => {
  const at = (p, file) => ({ url: `http://terms.example${p}`, route: serve(file) });
  const same = await direct([at("/", "terms-home-a.html"), at("/about.html", "terms-home-a.html")], (pages) => measureTerms(pages, { width: WIDTH }));
  assert.deepEqual(same.destinations.map((d) => [d.href, d.names.map((n) => n.name)]), [["http://terms.example", ["Home"]], ["http://terms.example/#contact", ["Contact"]]]);
  const rule = ruleFor("terms.same-target");
  assert.equal(termsEvaluators["terms.same-target"](rule, { width: WIDTH, terms: same }).level, "pass");
  const two = await direct([at("/", "terms-home-a.html"), at("/about.html", "terms-home-b.html")], (pages) => measureTerms(pages, { width: WIDTH }));
  const f = termsEvaluators["terms.same-target"](rule, { width: WIDTH, terms: two });
  assert.equal(f.level, "hint", JSON.stringify(two));
  assert.ok(f.message.startsWith("1 destination is named in more than one way: /#contact."), f.message);
  assert.deepEqual(f.evidence, ['/#contact: "Contact" on /; "Get in touch" on /about.html']);
});

test("a screen read past its cap is a note and the others are compared", { skip: noBrowser }, async () => {
  const hung = { target: "hung.html", page: { evaluate: () => new Promise(() => {}) } };
  const r = await direct([{ target: fixture("terms-a.html") }, { target: fixture("terms-b.html") }], (pages) =>
    measureTerms([pages[0], hung, pages[1]], { width: WIDTH, screenCapMs: 300 }),
  );
  assert.ok(r.notes.includes("1 screen could not be read: hung.html."), r.notes.join("\n"));
  assert.deepEqual(r.destinations.find((d) => d.href.endsWith("/pricing.html")).names.map((n) => n.name), ["Pricing", "Plans"]);
});

test("two runs give the same report", { skip: noBrowser }, async () => {
  await direct([{ target: fixture("terms-a.html") }, { target: fixture("terms-b.html") }], async (pages) => {
    assert.deepEqual(await measureTerms(pages, { width: WIDTH }), await measureTerms(pages, { width: WIDTH }));
  });
});
