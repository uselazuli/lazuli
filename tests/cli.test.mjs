import "./helpers/home.mjs";
import { after, test } from "node:test";
import * as nodeFs from "node:fs";
import * as nodeOs from "node:os";
import * as nodePath from "node:path";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { noBrowser } from "./helpers/browser.mjs";
import { NOT_MOTION } from "./helpers/areas.mjs";
import { COMMANDS, HELPERS, availableCommands } from "../src/commands/catalog.mjs";
import { STRUCTURE_READS } from "../src/commands/compare-designs.mjs";

const bin = fileURLToPath(new URL("../bin/lazuli.mjs", import.meta.url));
const defects = fileURLToPath(new URL("./fixtures/pages/defects.html", import.meta.url));
const AGENT_HEADING = "In your AI agent (type /lazuli <name>):";
// check-design from the CLI records the page fingerprint under <working folder>/.lazuli, so the runs here work in
// a scratch folder and the repository's own .lazuli never gets one (checked by the last test of this file).
const work = nodeFs.mkdtempSync(nodePath.join(nodeOs.tmpdir(), "lazuli-cli-"));
after(() => nodeFs.rmSync(work, { recursive: true, force: true }));
const repoFingerprints = fileURLToPath(new URL("../.lazuli/fingerprints.jsonl", import.meta.url));
const readOrNull = (file) => {
  try {
    return nodeFs.readFileSync(file, "utf8");
  } catch {
    return null;
  }
};
const repoFingerprintsBefore = readOrNull(repoFingerprints);
const run = (...args) => spawnSync(process.execPath, [bin, ...args], { encoding: "utf8", timeout: 90000, cwd: work });

test("check-design on defects.html exits 1 and reports fails", { skip: noBrowser }, () => {
  const r = run("check-design", defects, "--width", "1000", "--area", NOT_MOTION.join(","));
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stdout, /fail/);
});

test("--json prints the result object", { skip: noBrowser }, () => {
  const r = run("check-design", defects, "--width", "1000", "--json", "--area", NOT_MOTION.join(","));
  assert.equal(r.status, 1, r.stderr);
  const parsed = JSON.parse(r.stdout);
  assert.ok(Array.isArray(parsed.findings));
});

// The command names printed under a heading of the usage text, nothing else.
function commandNames(text, heading = "Commands (run here):") {
  const lines = text.split(/\r?\n/);
  const start = lines.indexOf(heading);
  assert.ok(start >= 0, `usage has a ${heading} heading`);
  const names = [];
  for (const line of lines.slice(start + 1)) {
    if (line.trim() === "") break;
    names.push(line.trim().split(/\s+/)[0]);
  }
  return names;
}

test("no args lists exactly the available commands", () => {
  const r = run();
  assert.equal(r.status, 2);
  const text = r.stdout + r.stderr;
  assert.deepEqual(commandNames(text), availableCommands().filter((c) => c.runs === "cli").map((c) => c.name));
  assert.deepEqual(commandNames(text, AGENT_HEADING), availableCommands().filter((c) => c.runs === "agent").map((c) => c.name));
});

test("the top usage lists agent procedures apart from commands", () => {
  const text = run("--help").stdout;
  assert.ok(commandNames(text, AGENT_HEADING).includes("set-goals"), text);
  assert.ok(!commandNames(text).includes("set-goals"), text);
  assert.ok(commandNames(text).includes("check-design"), text);
});

const USAGE_NAMES = ["start-project", "check-design", "add", "show-catalog", "capture", "check-goals", "draft-memo", "list-rules", "render-options", "compare-designs", "map-page", "record-task", "measure-reference", "record-break", "record-decision", "record-library", "record-first-look", "record-review", "install", "install-hooks", "doctor"];
for (const name of USAGE_NAMES) {
  test(`${name} --help prints the ${name} usage and exits 0`, () => {
    for (const flag of ["--help", "-h"]) {
      const r = run(name, flag);
      assert.equal(r.status, 0, r.stderr);
      assert.ok(r.stdout.startsWith(`Usage: lazuli ${name}`), r.stdout);
    }
  });
}

test("add --help prints the element and section usage, and its options that need a value say so", () => {
  const r = run("add", "--help");
  assert.equal(r.status, 0, r.stderr);
  assert.equal(
    r.stdout.replace(/\r\n/g, "\n"),
    "Usage: lazuli add <element|section> [--form <name> | --layout <name>] [--variant <id>] [--look <preset|axis=value,...>] [--ground <light|dark|tinted|contrast>] [--into <dir>] [--inline] [--map role=name,...] [--force]\n       lazuli add --list [--json]\n",
  );
  for (const [flag, line] of [
    ["--form", "--form needs a form name."],
    ["--layout", "--layout needs a layout name."],
    ["--look", "--look needs a preset or axis=value pairs, for example --look Studio."],
    ["--ground", "--ground needs a ground: light, dark, tinted or contrast."],
  ]) {
    const bad = run("add", "sample", flag);
    assert.equal(bad.status, 2);
    assert.equal(bad.stderr.replace(/\r\n/g, "\n").split("\n")[0], line);
  }
  assert.equal(run("add").stderr.replace(/\r\n/g, "\n").split("\n")[0], "add needs an element or section name; lazuli add --list shows them.");
});

test("check-design --help states the .txt rule for --out", () => {
  const r = run("check-design", "--help");
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes("--out <file> writes the text report to a .txt name and the JSON otherwise."), r.stdout);
});

test("--help after other arguments still prints usage before parsing", () => {
  const r = run("capture", "--width", "abc", "--help");
  assert.equal(r.status, 0);
  assert.match(r.stdout, /^Usage: lazuli capture/);
});

test("usage lists every helper under Agent helpers", () => {
  const out = run("--help").stdout;
  const lines = out.split(/\r?\n/);
  const start = lines.indexOf("Agent helpers:");
  assert.ok(start > lines.indexOf("Commands (run here):"), out);
  const shown = [];
  for (const line of lines.slice(start + 1)) {
    if (line.trim() === "") break;
    shown.push(line);
  }
  assert.deepEqual(shown.map((l) => l.trim().split(/\s+/)[0]), HELPERS.map((h) => h.name));
  assert.ok(HELPERS.some((h) => h.name === "record-break") && HELPERS.some((h) => h.name === "record-decision") && HELPERS.some((h) => h.name === "list-rules"));
  const pad = Math.max(...HELPERS.map((h) => h.name.length)) + 2;
  for (const h of HELPERS) assert.ok(shown.includes(`  ${h.name.padEnd(pad)}${h.summary}`), h.name);
  assert.ok(!commandNames(out).includes("record-break"));
});

test("-h exits 0", () => {
  const r = run("-h");
  assert.equal(r.status, 0);
  assert.match(r.stdout, /Usage: lazuli/);
});

test("show-options prints that it runs inside the agent", () => {
  const r = run("show-options");
  assert.equal(r.status, 0);
  assert.match(r.stdout, /This runs inside your AI agent: \/lazuli show-options/);
});

test("the catalog order and availability are pinned", () => {
  assert.deepEqual(
    COMMANDS.map((c) => [c.name, c.runs, c.available]),
    [
      ["start-project", "cli", true],
      ["set-goals", "agent", true],
      ["show-options", "agent", true],
      ["create", "agent", true],
      ["improve", "agent", true],
      ["components", "agent", true],
      ["check-design", "cli", true],
      ["add", "cli", true],
      ["show-catalog", "cli", true],
      ["check-licenses", "cli", true],
      ["break-a-rule", "agent", true],
      ["review-design", "agent", true],
      ["remember-this", "agent", true],
      ["explain-decisions", "agent", true],
    ],
  );
  for (const c of COMMANDS) {
    assert.ok(c.summary.length > 0 && !c.summary.includes(String.fromCharCode(0x2014)), c.name);
  }
});

test("unknown command exits 2", () => {
  assert.equal(run("nope").status, 2);
});

test("agent-only commands print a pointer and exit 0", () => {
  const r = run("set-goals");
  assert.equal(r.status, 0);
  assert.match(r.stdout, /This runs inside your AI agent: \/lazuli set-goals/);
});

test("check-design without a target exits 2", () => {
  assert.equal(run("check-design").status, 2);
});

test("check-design on a missing file prints one line and exits 2", () => {
  const r = run("check-design", "no-such-page-here.html");
  assert.equal(r.status, 2);
  const lines = r.stderr.trim().split(/\r?\n/);
  assert.equal(lines.length, 1, r.stderr);
  assert.match(lines[0], /^File not found: .*no-such-page-here\.html$/);
  assert.equal(r.stdout, "");
});

test("check-design --site without LAZULI.md exits 2 and names Target lines", async () => {
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-site-cli-"));
  try {
    const r = spawnSync(process.execPath, [bin, "check-design", defects, "--site", "--width", "1000"], { encoding: "utf8", timeout: 90000, cwd });
    assert.equal(r.status, 2, r.stderr);
    assert.equal(r.stderr.trim(), "check-design --site needs two or more screens: add Target lines to the goals in LAZULI.md or give more targets.");
    assert.equal(r.stdout, "");
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("check-design with a missing second screen exits 2", () => {
  const r = run("check-design", defects, "no-such-second-screen.html");
  assert.equal(r.status, 2, r.stderr);
  const lines = r.stderr.trim().split(/\r?\n/);
  assert.equal(lines.length, 1, r.stderr);
  assert.match(lines[0], /^File not found: .*no-such-second-screen\.html$/);
});

test("a broken rules folder exits 2 with one line", () => {
  const rulesDir = fileURLToPath(new URL("./fixtures/kits/no-manifest", import.meta.url));
  const plain = fileURLToPath(new URL("./fixtures/pages/plain.html", import.meta.url));
  const r = spawnSync(process.execPath, [bin, "check-design", plain], {
    encoding: "utf8",
    timeout: 90000,
    cwd: work,
    env: { ...process.env, LAZULI_RULES_DIR: rulesDir },
  });
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr.split(/\r?\n/)[0], /^Error: Invalid rules:/);
  assert.match(r.stderr, /missing _area\.yaml/);
  assert.ok(!r.stderr.split(/\r?\n/).some((l) => l.includes("    at ")), r.stderr);
});

test("check-design --asset usage errors exit 2 with one message", () => {
  const cases = [
    [["--asset"], "--asset needs a file path or URL of an SVG, PNG or ICO symbol, or an HTML, PNG, JPG or WebP piece."],
    [["--asset", "--json"], "--asset needs a file path or URL of an SVG, PNG or ICO symbol, or an HTML, PNG, JPG or WebP piece."],
    [["page.html", "--asset", "a.svg"], "check-design --asset checks one asset; give no page target with it."],
    [["--asset", "a.svg", "--width", "1440"], "--site and --width do not apply to --asset; a piece takes its size from Size: or --size."],
    [["--asset", "a.svg", "--site"], "--site and --width do not apply to --asset; a piece takes its size from Size: or --size."],
    [["--asset", "og.html", "--size", "big"], "--size needs sizes such as 1200x630 or 16,32,180."],
    [["--asset", "og.html", "--size"], "--size needs sizes such as 1200x630 or 16,32,180."],
    [["page.html", "--size", "1200x630"], "--size only applies with --asset."],
  ];
  for (const [args, message] of cases) {
    const r = run("check-design", ...args);
    assert.equal(r.status, 2, `${args.join(" ")}: ${r.stderr}`);
    assert.equal(r.stderr.split(/\r?\n/)[0], message, args.join(" "));
    assert.equal(r.stdout, "");
  }
});

test("check-design --asset input errors exit 2 with the message", async () => {
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli asset-cli-"));
  try {
    await fs.writeFile(path.join(cwd, "og.html"), "<p>og</p>");
    await fs.writeFile(path.join(cwd, "a.gif"), "GIF89a");
    const at = (...args) => spawnSync(process.execPath, [bin, "check-design", ...args], { encoding: "utf8", timeout: 90000, cwd });
    const piece = at("--asset", "og.html");
    assert.equal(piece.status, 2, piece.stderr);
    assert.equal(piece.stderr.trim(), `check-design --asset og.html needs the piece size: add "Size: 1200x630" under the goal whose Target is og.html in LAZULI.md, or pass --size 1200x630.`);
    const gif = at("--asset", "a.gif");
    assert.equal(gif.status, 2, gif.stderr);
    assert.equal(gif.stderr.trim(), "check-design --asset reads an SVG, PNG or ICO symbol, or an HTML, PNG, JPG or WebP piece: a.gif.");
    const missing = at("--asset", "logo.png");
    assert.equal(missing.status, 2, missing.stderr);
    assert.match(missing.stderr.trim(), /^File not found: .*logo\.png$/);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("bad --width exits 2", () => {
  assert.equal(run("check-design", defects, "--width", "abc").status, 2);
});

test("--help prints usage and exits 0", () => {
  const r = run("--help");
  assert.equal(r.status, 0);
  assert.match(r.stdout, /check-design +Measures a page against the kit's measurable rules/);
  assert.ok(!/check-design.*goals/.test(r.stdout));
});

test("usage aligns every command and setup summary in one column", () => {
  const lines = run("--help").stdout.split(/\r?\n/);
  const block = (title) => {
    const start = lines.indexOf(title);
    const out = [];
    for (const l of lines.slice(start + 1)) {
      if (l.trim() === "") break;
      out.push(l);
    }
    return out;
  };
  const rows = [...block("Commands (run here):"), ...block(AGENT_HEADING), ...block("Setup:")];
  const columns = rows.map((l) => l.match(/^ {2}\S+ +(?=\S)/)[0].length);
  assert.ok(rows.length > 5);
  assert.equal(new Set(columns).size, 1, rows.join("\n"));
  assert.ok(rows.some((l) => l.startsWith("  explain-decisions ")));
});

test("a throwing measurer does not exit 2, it becomes a note", { skip: noBrowser }, () => {
  const preload = new URL("./helpers/weight-throws.mjs", import.meta.url).href;
  const r = spawnSync(process.execPath, ["--import", preload, bin, "check-design", defects, "--width", "1000", "--area", NOT_MOTION.join(",")], {
    encoding: "utf8",
    timeout: 90000,
    cwd: work,
  });
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stdout, /weight: weight measurer failed: boom/);
});

test("--area nope exits 2 and lists known areas", () => {
  const r = run("check-design", defects, "--area", "nope");
  assert.equal(r.status, 2);
  assert.match(r.stderr, /Unknown area nope\. Known areas: .*color/);
});

test("--area color runs", { skip: noBrowser }, () => {
  const r = run("check-design", defects, "--width", "1000", "--area", "color");
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stdout, /Color:/);
});

test("a failed measurer that serves a norm exits 1 and says the norm was not checked", { skip: noBrowser }, () => {
  const preload = new URL("./helpers/color-throws.mjs", import.meta.url).href;
  const plain = fileURLToPath(new URL("./fixtures/pages/plain.html", import.meta.url));
  const r = spawnSync(process.execPath, ["--import", preload, bin, "check-design", plain, "--width", "1000", "--area", NOT_MOTION.join(",")], {
    encoding: "utf8",
    timeout: 90000,
    cwd: work,
  });
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stdout, /1 measurer failed/);
  assert.match(r.stdout, /Norms and learned rules not checked because their measurer failed: .*RV2/);
});

test("the real-site smoke accepts a break finding", async () => {
  const { SHAPE_CHECKS } = await import("../scripts/smoke-real-sites.mjs");
  const result = { findings: [{ ruleId: "PA4", area: "color", level: "break", width: 1440 }] };
  assert.equal(SHAPE_CHECKS[1](result), null);
});

test("the site smoke checks the screens, the coherence reports and the area of site findings", async () => {
  const { siteChecks, unopenedScreen } = await import("../scripts/smoke-real-sites.mjs");
  const SITE_CHECKS = siteChecks(3);
  const ok = {
    screens: ["a", "b", "c"],
    siteMeasures: [{ width: 1440, errors: {}, coherence: { shared: [] }, terms: { screens: [], destinations: [], spellings: [], words: 0, notes: [] } }],
    findings: [
      { ruleId: "UR13", area: "ui", level: "hint", width: 1440, screens: ["a", "b", "c"] },
      { ruleId: "CR6", area: "content", level: "pass", width: 1440, screens: ["a", "b", "c"] },
      { ruleId: "UR1", area: "ui", level: "hint", width: 1440 },
    ],
  };
  assert.deepEqual(SITE_CHECKS.map((c) => c(ok)), SITE_CHECKS.map(() => null));
  const fails = (r) => SITE_CHECKS.map((c) => c(r)).filter((m) => m !== null);
  // The site run reads terms too.
  assert.deepEqual(fails({ ...ok, siteMeasures: [{ ...ok.siteMeasures[0], terms: null, errors: { terms: "x" } }] }), [
    'the first site measure has no terms report with destinations (errors: {"terms":"x"})',
  ]);
  // The screens are counted against the number passed in.
  assert.deepEqual(fails({ ...ok, screens: ["a", "b"] }), ["screens is not an array of 3"]);
  assert.equal(fails({ ...ok, siteMeasures: [{ ...ok.siteMeasures[0], errors: { coherence: "x" }, coherence: null }] }).length, 1);
  assert.equal(fails({ ...ok, findings: [{ ruleId: "X", area: "color", level: "hint", width: 1440, screens: ["a"] }] }).length, 1);
  // A screen that could not be opened is a network problem (exit 3), not a failed check.
  const down = { ...ok, siteMeasures: [{ width: 1440, errors: { coherence: "Screen https://x/ could not be opened: net::ERR_NAME_NOT_RESOLVED" }, coherence: null }] };
  assert.equal(unopenedScreen(down), "Screen https://x/ could not be opened: net::ERR_NAME_NOT_RESOLVED");
  assert.equal(unopenedScreen(ok), null);
  const slow = { ...ok, siteMeasures: [{ width: 1440, errors: { coherence: "Screen https://x/ could not be opened: page.goto: Timeout 30000ms exceeded." }, coherence: null }] };
  assert.equal(unopenedScreen(slow), "Screen https://x/ could not be opened: page.goto: Timeout 30000ms exceeded.");
  // Any other open failure (our own settle or reveal code) is a failure, exit 1, like the single-page path.
  const ours = { ...ok, siteMeasures: [{ ...ok.siteMeasures[0], errors: { coherence: "Screen https://x/ could not be opened: TypeError: x is not a function" }, coherence: null }] };
  assert.equal(unopenedScreen(ours), null);
  assert.equal(fails(ours).length, 1);
});

test("the site smoke passes a valid two-screen run", async () => {
  const { siteChecks } = await import("../scripts/smoke-real-sites.mjs");
  const two = {
    screens: ["a", "b"],
    siteMeasures: [{ width: 1440, errors: {}, coherence: { shared: [] }, terms: { screens: [], destinations: [], spellings: [], words: 0, notes: [] } }],
    findings: [{ ruleId: "UR13", area: "ui", level: "hint", width: 1440, screens: ["a", "b"] }],
  };
  assert.deepEqual(siteChecks(2).map((c) => c(two)), siteChecks(2).map(() => null));
  assert.deepEqual(siteChecks(2).map((c) => c({ ...two, screens: ["a", "b", "c"] })).filter((m) => m !== null), ["screens is not an array of 2"]);
});

test("the smoke wants a forms report in every measure", async () => {
  const { SHAPE_CHECKS } = await import("../scripts/smoke-real-sites.mjs");
  const last = SHAPE_CHECKS.at(-1);
  assert.equal(last({ measures: [{ width: 1440, forms: { fields: 0 } }, { width: 390, forms: { fields: 0 } }] }), null);
  assert.ok(last({ measures: [{ width: 1440, forms: { fields: 0 } }, { width: 390, forms: null, errors: { forms: "x" } }] }).includes("every measures entry has a non-null forms report"));
});

test("the site smoke treats a screen that answers 404 as unreachable", async () => {
  const { unavailableScreen } = await import("../scripts/smoke-real-sites.mjs");
  const seen = [];
  const stub = (statuses) => async (url) => (seen.push(url), { status: statuses[url] ?? 200 });
  const urls = ["https://x.test/", "https://x.test/gone", "https://x.test/c"];
  assert.equal(await unavailableScreen(urls, stub({ "https://x.test/gone": 404 })), "https://x.test/gone answered HTTP 404");
  assert.equal(await unavailableScreen(urls, stub({})), null);
  const throws = async () => {
    throw new Error("getaddrinfo ENOTFOUND x.test");
  };
  assert.equal(await unavailableScreen(urls, throws), "https://x.test/ could not be fetched: getaddrinfo ENOTFOUND x.test");
});

test("a missing rules folder exits 2 with one line", () => {
  const r = spawnSync(process.execPath, [bin, "check-design", defects], {
    encoding: "utf8",
    timeout: 90000,
    cwd: work,
    env: { ...process.env, LAZULI_RULES_DIR: fileURLToPath(new URL("./fixtures/no-such-rules-folder", import.meta.url)) },
  });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^Rules folder not found: /);
  assert.equal(r.stderr.trim().split("\n").length, 1);
});

const badProject = fileURLToPath(new URL("./fixtures/project-rules/bad/learned.yaml", import.meta.url));

async function listRulesCwd(source) {
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-list-"));
  if (source) {
    await fs.mkdir(path.join(cwd, ".lazuli", "rules"), { recursive: true });
    await fs.copyFile(source, path.join(cwd, ".lazuli", "rules", "learned.yaml"));
  }
  return cwd;
}

test("list-rules --moment create lists only create rules", async () => {
  const { loadKit, KIT_RULES_DIR } = await import("../src/rules/load.mjs");
  const kit = await loadKit({ dirs: [KIT_RULES_DIR] });
  const cwd = await listRulesCwd();
  const r = spawnSync(process.execPath, [bin, "list-rules", "--moment", "create"], { encoding: "utf8", cwd });
  assert.equal(r.status, 0, r.stderr);
  const ids = [...r.stdout.matchAll(/^([A-Z]{2}\d{1,3})  /gm)].map((m) => m[1]);
  assert.ok(ids.length > 0);
  for (const id of ids) assert.equal(kit.rules.find((x) => x.id === id)?.moment, "create", id);
  const all = kit.rules.filter((x) => x.moment === "create").length;
  assert.equal(ids.length, all);
});

test("list-rules --json prints rules and projectProblems", async () => {
  const cwd = await listRulesCwd();
  const r = spawnSync(process.execPath, [bin, "list-rules", "--area", "color", "--json"], { encoding: "utf8", cwd });
  assert.equal(r.status, 0, r.stderr);
  const parsed = JSON.parse(r.stdout);
  assert.ok(parsed.rules.length > 0 && parsed.rules.every((x) => x.area === "color"));
  assert.deepEqual(parsed.projectProblems, []);
});

test("list-rules exits 1 and names a broken learned rule", async () => {
  const cwd = await listRulesCwd(badProject);
  const r = spawnSync(process.execPath, [bin, "list-rules", "--area", "project"], { encoding: "utf8", cwd });
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stdout, /LR3  Learned three: /);
  assert.match(r.stdout, /why is required/);
  assert.match(r.stdout, /PA9/);
});

test("list-rules --area project with no learned rules says so and exits 0", async () => {
  const cwd = await listRulesCwd();
  const r = spawnSync(process.execPath, [bin, "list-rules", "--area", "project"], { encoding: "utf8", cwd });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /No learned rules yet./);
});

test("list-rules --moment nope exits 2", () => {
  const r = spawnSync(process.execPath, [bin, "list-rules", "--moment", "nope"], { encoding: "utf8" });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /moment/i);
});

test("list-rules --area nope exits 2", () => {
  const r = spawnSync(process.execPath, [bin, "list-rules", "--area", "nope"], { encoding: "utf8" });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /Unknown area nope/);
});

test("a failed style measurer exits 1 and names the learned rule that was not checked", { skip: noBrowser }, async () => {
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-stylefail-"));
  try {
    await fs.mkdir(path.join(cwd, ".lazuli", "rules"), { recursive: true });
    await fs.copyFile(fileURLToPath(new URL("./fixtures/project-rules/style/learned.yaml", import.meta.url)), path.join(cwd, ".lazuli", "rules", "learned.yaml"));
    const page = fileURLToPath(new URL("./fixtures/pages/plain.html", import.meta.url));
    const preload = new URL("./helpers/style-throws.mjs", import.meta.url).href;
    const r = spawnSync(process.execPath, ["--import", preload, bin, "check-design", page, "--width", "1000", "--area", "project"], { encoding: "utf8", timeout: 90000, cwd });
    assert.equal(r.status, 1, r.stderr);
    assert.match(r.stdout, /Norms and learned rules not checked because their measurer failed: LR1\./);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

async function recordCwd(t, withFile = true) {
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-record-"));
  t.after(() => fs.rm(cwd, { recursive: true, force: true }));
  if (withFile) {
    const template = await fs.readFile(fileURLToPath(new URL("../templates/LAZULI.md", import.meta.url)), "utf8");
    await fs.writeFile(path.join(cwd, "LAZULI.md"), template.replace("- Piece: (name)", "- Piece: Home"));
  }
  // shown: the file as the command names it, from its own cwd. On macOS the temp folder /var is a link to
  // /private/var and a child process sees the real path; Windows keeps the path as given.
  const seen = spawnSync(process.execPath, ["-p", "process.cwd()"], { encoding: "utf8", cwd }).stdout.trim();
  return { cwd, file: path.join(cwd, "LAZULI.md"), shown: path.join(seen, "LAZULI.md") };
}

const breakArgs = ["record-break", "--rule", "PA4", "--piece", "Home", "--effect", "The blue carries the brand.", "--check", "Asked three people.", "--status", "trying"];

test("record-break writes the entry", async (t) => {
  const fs = await import("node:fs/promises");
  const { parseLazuliMd } = await import("../src/project/lazuli-md.mjs");
  const { cwd, file } = await recordCwd(t);
  const before = await fs.readFile(file, "utf8");
  const r = spawnSync(process.execPath, [bin, ...breakArgs], { encoding: "utf8", cwd });
  assert.equal(r.status, 0, r.stderr);
  const after = await fs.readFile(file, "utf8");
  const parsed = parseLazuliMd(after);
  assert.deepEqual(parsed.breaks.map((b) => [b.rule, b.piece, b.effect, b.check, b.status]), [["PA4", "Home", "The blue carries the brand.", "Asked three people.", "trying"]]);
  assert.deepEqual(parsed.goals.map((g) => g.piece), ["Home"]);
  assert.ok(after.length > before.length && after.startsWith(before.slice(0, before.indexOf("## Breaks"))));
  const again = spawnSync(process.execPath, [bin, "record-break", "--rule", "pa4", "--piece", "home", "--status", "reverted"], { encoding: "utf8", cwd });
  assert.equal(again.status, 0, again.stderr);
  const second = parseLazuliMd(await fs.readFile(file, "utf8"));
  assert.equal(second.breaks.length, 1);
  assert.equal(second.breaks[0].status, "reverted");
  assert.equal(second.breaks[0].effect, "The blue carries the brand.");
});

test("record-break on a norm exits 2", async (t) => {
  const { loadKit, KIT_RULES_DIR } = await import("../src/rules/load.mjs");
  const kit = await loadKit({ dirs: [KIT_RULES_DIR] });
  const norm = kit.rules.find((x) => x.area === "accessibility" && x.origin === "norm");
  const { cwd } = await recordCwd(t);
  const args = breakArgs.map((a) => (a === "PA4" ? norm.id : a));
  const r = spawnSync(process.execPath, [bin, ...args], { encoding: "utf8", cwd });
  assert.equal(r.status, 2);
  assert.equal(r.stderr.trim(), `${norm.id} is a norm and cannot be broken. Fix it instead.`);
});

test("record-break with an unknown piece exits 2 and lists goals", async (t) => {
  const { cwd } = await recordCwd(t);
  const r = spawnSync(process.execPath, [bin, ...breakArgs.map((a) => (a === "Home" ? "Pricing" : a))], { encoding: "utf8", cwd });
  assert.equal(r.status, 2);
  assert.equal(r.stderr.trim(), 'Piece "Pricing" is not a goal in LAZULI.md. Goals: Home.');
});

test("record-break with an unknown rule, no LAZULI.md or missing options exits 2", async (t) => {
  const { cwd } = await recordCwd(t);
  const unknown = spawnSync(process.execPath, [bin, ...breakArgs.map((a) => (a === "PA4" ? "ZZ99" : a))], { encoding: "utf8", cwd });
  assert.equal(unknown.status, 2);
  assert.equal(unknown.stderr.trim(), "Unknown rule ZZ99.");
  const none = await recordCwd(t, false);
  const missing = spawnSync(process.execPath, [bin, ...breakArgs], { encoding: "utf8", cwd: none.cwd });
  assert.equal(missing.status, 2);
  assert.equal(missing.stderr.trim(), "No LAZULI.md here. Run lazuli start-project first.");
  const bare = spawnSync(process.execPath, [bin, "record-break", "--rule", "PA4"], { encoding: "utf8", cwd });
  assert.equal(bare.status, 2);
  assert.match(bare.stderr, /--piece/);
  assert.match(bare.stderr, /--status/);
  const fresh = spawnSync(process.execPath, [bin, "record-break", "--rule", "PA4", "--piece", "Home", "--status", "kept"], { encoding: "utf8", cwd });
  assert.equal(fresh.status, 2);
  assert.match(fresh.stderr, /new break needs an effect and a check/);
  assert.ok(!/\n\s+at /.test(fresh.stderr), fresh.stderr);
});

test("record-break --status kept with no review exits 2 and names what is missing", async (t) => {
  const fs = await import("node:fs/promises");
  const { cwd, file } = await recordCwd(t);
  assert.equal(spawnSync(process.execPath, [bin, ...breakArgs], { encoding: "utf8", cwd }).status, 0);
  const before = await fs.readFile(file, "utf8");
  const r = spawnSync(process.execPath, [bin, "record-break", "--rule", "PA4", "--piece", "Home", "--status", "kept"], { encoding: "utf8", cwd });
  assert.equal(r.status, 2);
  assert.match(r.stderr.trim(), /^Break PA4 on Home cannot be kept yet: /);
  assert.ok(!/\n\s+at /.test(r.stderr), r.stderr);
  assert.equal(await fs.readFile(file, "utf8"), before);
});

test("record-decision writes the entry", async (t) => {
  const fs = await import("node:fs/promises");
  const { parseLazuliMd } = await import("../src/project/lazuli-md.mjs");
  const { cwd, file } = await recordCwd(t);
  const args = ["record-decision", "--decision", "Use a single blue", "--piece", "Home", "--goal", "feel calm", "--rule", "pa4 followed", "--measure", "one hue"];
  const r = spawnSync(process.execPath, [bin, ...args], { encoding: "utf8", cwd });
  assert.equal(r.status, 0, r.stderr);
  const parsed = parseLazuliMd(await fs.readFile(file, "utf8"));
  assert.deepEqual(parsed.decisions.map((d) => [d.decision, d.piece, d.goal, d.rule, d.action, d.measure]), [["Use a single blue", "Home", "feel calm", "PA4", "followed", "one hue"]]);
  const bad = spawnSync(process.execPath, [bin, ...args.map((a) => (a === "pa4 followed" ? "PA4 maybe" : a))], { encoding: "utf8", cwd });
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /--rule needs a rule id and followed, broken or accepted/);
});

const CONSOLE = ["--rule", "PA4", "--piece", "Home", "--effect", "e", "--check", "c", "--status", "kept"];

test("record-break on a file that is not UTF-8 exits 2 and leaves it byte for byte", async (t) => {
  const fs = await import("node:fs/promises");
  const { cwd, file } = await recordCwd(t);
  const bytes = Buffer.concat([await fs.readFile(file), Buffer.from([0x0a, 0x63, 0x61, 0x66, 0xe9, 0x0a])]);
  await fs.writeFile(file, bytes);
  const r = spawnSync(process.execPath, [bin, "record-break", ...CONSOLE], { encoding: "utf8", cwd });
  assert.equal(r.status, 2);
  assert.equal(r.stderr.trim(), "LAZULI.md is not UTF-8; nothing was written.");
  assert.ok(bytes.equals(await fs.readFile(file)));
});

test("record-decision whose entry the parser would drop exits 2 and writes nothing", async (t) => {
  const fs = await import("node:fs/promises");
  const { cwd, file } = await recordCwd(t);
  const before = await fs.readFile(file);
  const r = spawnSync(process.execPath, [bin, "record-decision", "--decision", "(maybe)", "--piece", "Home", "--goal", "g", "--rule", "PA4 followed", "--measure", "m"], { encoding: "utf8", cwd });
  assert.equal(r.status, 2);
  assert.equal(r.stderr.trim(), "Nothing was written: the change would alter other entries.");
  assert.ok(before.equals(await fs.readFile(file)));
});

test("record-break into an indented, loose log keeps the entries already there", async (t) => {
  const fs = await import("node:fs/promises");
  const { parseLazuliMd } = await import("../src/project/lazuli-md.mjs");
  const { cwd, file } = await recordCwd(t);
  const base = await fs.readFile(file, "utf8");
  const loose = base.replace("## Breaks", "## Breaks\n\n  - Rule: PA5\n\n    - Piece: Home\n    - Effect: old\n    - Check: asked\n    - Status: trying\n");
  await fs.writeFile(file, loose);
  const r = spawnSync(process.execPath, [bin, ...breakArgs], { encoding: "utf8", cwd });
  assert.equal(r.status, 0, r.stderr);
  const parsed = parseLazuliMd(await fs.readFile(file, "utf8"));
  assert.deepEqual(parsed.breaks.map((b) => [b.rule, b.piece, b.effect, b.status]), [["PA5", "Home", "old", "trying"], ["PA4", "Home", "The blue carries the brand.", "trying"]]);
  const again = spawnSync(process.execPath, [bin, "record-break", "--rule", "PA5", "--piece", "Home", "--status", "reverted"], { encoding: "utf8", cwd });
  assert.equal(again.status, 0, again.stderr);
  const second = parseLazuliMd(await fs.readFile(file, "utf8"));
  assert.deepEqual(second.breaks.map((b) => [b.rule, b.effect, b.status]), [["PA5", "old", "reverted"], ["PA4", "The blue carries the brand.", "trying"]]);
});

test("record-break updates the first of two entries with the same rule and piece and says so", async (t) => {
  const fs = await import("node:fs/promises");
  const { parseLazuliMd } = await import("../src/project/lazuli-md.mjs");
  const { cwd, file } = await recordCwd(t);
  const base = await fs.readFile(file, "utf8");
  const twice = "- Rule: PA4\n  - Piece: Home\n  - Effect: one\n  - Check: c\n  - Status: trying\n- Rule: PA4\n  - Piece: Home\n  - Effect: two\n  - Check: c\n  - Status: trying\n";
  await fs.writeFile(file, base.replace("## Breaks", "## Breaks\n\n" + twice));
  const r = spawnSync(process.execPath, [bin, "record-break", "--rule", "PA4", "--piece", "Home", "--status", "reverted"], { encoding: "utf8", cwd });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr.trim(), "Another entry for PA4 on Home was left as it was.");
  assert.deepEqual(parseLazuliMd(await fs.readFile(file, "utf8")).breaks.map((b) => [b.effect, b.status]), [["one", "reverted"], ["two", "trying"]]);
});

test("capture on a missing file prints one line and exits 2", () => {
  const r = run("capture", "no-such-page-here.html");
  assert.equal(r.status, 2);
  const lines = r.stderr.trim().split(/\r?\n/);
  assert.equal(lines.length, 1, r.stderr);
  assert.match(lines[0], /^File not found: .*no-such-page-here\.html$/);
  assert.equal(r.stdout, "");
});

test("capture without a target or with a bad width exits 2", () => {
  assert.equal(run("capture").status, 2);
  const r = run("capture", defects, "--width", "12");
  assert.equal(r.status, 2);
  assert.match(r.stderr, /--width needs a comma list/);
});

// The first look prompt path inside the line "  1. First look: give <path> to a reader who has not seen the project."
const promptOf = (stdout) => stdout.match(/^  1\. First look: give (.+) to a reader who has not seen the project\.$/m)[1];

test("capture prints the four steps in order and the pending line", { skip: noBrowser }, async () => {
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-capture-cli-"));
  try {
    const r = spawnSync(process.execPath, [bin, "capture", defects, "--width", "390"], { encoding: "utf8", cwd, timeout: 90000 });
    assert.equal(r.status, 0, r.stderr);
    const lines = r.stdout.trim().split(/\r?\n/);
    const promptFile = promptOf(r.stdout);
    const dir = lines[0].replace(/^Capture folder: /, "");
    assert.equal(lines.length, 8, r.stdout);
    assert.match(lines[0], /^Capture folder: /);
    assert.equal(lines[1], "Next, in this order:");
    assert.equal(lines[2], `  1. First look: give ${promptFile} to a reader who has not seen the project.`);
    assert.equal(lines[3], "  2. lazuli record-first-look --file <answers.json>");
    assert.equal(lines[4], `  3. Review: give ${path.join(dir, "review.md")} to a separate reviewer; it reads the stored first look.`);
    assert.equal(lines[5], "  4. lazuli record-review --file <verdict.json>");
    assert.equal(lines[6], 'No reader or reviewer available: record the review as pending (verdict "pending" with a reason). The gate stays closed.');
    assert.equal(lines[7], "The first look folder is outside the project on purpose and lives until record-first-look removes it. If the system cleaned it first, run capture again.");
    assert.ok(promptFile.endsWith("first-look.md"));
    await fs.access(promptFile);
    await fs.rm(path.dirname(promptFile), { recursive: true, force: true });
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("capture prints the folder and the first-look path", { skip: noBrowser }, async () => {
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-capture-cli-"));
  try {
    const r = spawnSync(process.execPath, [bin, "capture", defects, "--width", "390"], { encoding: "utf8", cwd, timeout: 90000 });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout.split(/\r?\n/)[0], /^Capture folder: /);
    const promptFile = promptOf(r.stdout);
    assert.ok(promptFile.endsWith("first-look.md"));
    await fs.access(promptFile);
    await fs.rm(path.dirname(promptFile), { recursive: true, force: true });
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("capture with a repeated width captures it once", { skip: noBrowser }, async () => {
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-capture-cli-"));
  try {
    const r = spawnSync(process.execPath, [bin, "capture", defects, "--width", "390,390"], { encoding: "utf8", cwd, timeout: 90000 });
    assert.equal(r.status, 0, r.stderr);
    const promptFile = promptOf(r.stdout);
    assert.deepEqual((await fs.readdir(path.dirname(promptFile))).sort(), ["1.png", "first-look.md"]);
    await fs.rm(path.dirname(promptFile), { recursive: true, force: true });
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("record-review with invalid JSON exits 2 with one line", async () => {
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-record-cli-"));
  try {
    await fs.writeFile(path.join(cwd, "bad.json"), "{ nope");
    const r = spawnSync(process.execPath, [bin, "record-review", "--file", "bad.json"], { encoding: "utf8", cwd });
    assert.equal(r.status, 2);
    const lines = r.stderr.trim().split(/\r?\n/);
    assert.equal(lines.length, 1, r.stderr);
    assert.match(lines[0], /^bad\.json is not valid JSON: /);
    assert.equal(r.stdout, "");
    const gone = spawnSync(process.execPath, [bin, "record-first-look", "--file", "missing.json"], { encoding: "utf8", cwd });
    assert.equal(gone.status, 2);
    assert.match(gone.stderr.trim(), /^Cannot read missing\.json: ENOENT\.$/);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("record-first-look prints each problem on its own line and exits 2", async () => {
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-record-cli-"));
  try {
    await fs.writeFile(path.join(cwd, "a.json"), JSON.stringify({ captureId: "20990101T000000000Z" }));
    const r = spawnSync(process.execPath, [bin, "record-first-look", "--file", "a.json"], { encoding: "utf8", cwd });
    assert.equal(r.status, 2);
    assert.match(r.stderr.trim(), /^No capture "20990101T000000000Z" under \.lazuli\/captures\. Run capture first\.$/);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("record-first-look with several problems prints one per line", async () => {
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const { targetKey } = await import("../src/project/match.mjs");
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-record-cli-"));
  try {
    const id = "20261126T100000000Z";
    const dir = path.join(cwd, ".lazuli", "captures", targetKey("./index.html", cwd), id);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, "capture.json"), JSON.stringify({ target: "./index.html", key: targetKey("./index.html", cwd), captureId: id, widths: [1440, 390], dir: ".", blind: null }));
    await fs.writeFile(path.join(cwd, "a.json"), JSON.stringify({ captureId: id, reader: "", answers: [] }));
    const r = spawnSync(process.execPath, [bin, "record-first-look", "--file", "a.json"], { encoding: "utf8", cwd });
    assert.equal(r.status, 2);
    assert.deepEqual(r.stderr.trim().split(/\r?\n/), ["reader is required.", "No answer for width 1440.", "No answer for width 390."]);
    assert.equal(r.stdout, "");
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("check-goals exits 1 with the delegate line", async () => {
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-goals-cli-"));
  try {
    await fs.writeFile(path.join(cwd, "LAZULI.md"), "## Mode\n\ndelegate\n\n## Goals\n\n- Piece: Home\n  - Target: ./index.html\n  - Understand: a\n  - Feel: b\n  - Do: c\n- Piece: Footer\n  - Understand: a\n  - Feel: b\n  - Do: c\n");
    const r = spawnSync(process.execPath, [bin, "check-goals"], { encoding: "utf8", cwd });
    assert.equal(r.status, 1, r.stderr);
    assert.match(r.stdout, /Mode: delegate/);
    assert.match(r.stdout, /Home .*\[not-checked\]/);
    assert.match(r.stdout, /Footer .*\[no-target\]/);
    assert.match(r.stdout, /Home: no recorded check\./);
    assert.ok(r.stdout.trimEnd().endsWith("Gate open. Delivery waits until these checks pass."), r.stdout);
    const one = spawnSync(process.execPath, [bin, "check-goals", "./other.html"], { encoding: "utf8", cwd });
    assert.equal(one.status, 1, one.stderr);
    const many = spawnSync(process.execPath, [bin, "check-goals", "a", "b"], { encoding: "utf8", cwd });
    assert.equal(many.status, 2);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("check-goals in director mode ends with the director line", async () => {
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-goals-cli-"));
  try {
    await fs.writeFile(path.join(cwd, "LAZULI.md"), "## Goals\n\n- Piece: Home\n  - Target: ./index.html\n  - Understand: a\n  - Feel: b\n  - Do: c\n");
    const r = spawnSync(process.execPath, [bin, "check-goals"], { encoding: "utf8", cwd });
    assert.equal(r.status, 1, r.stderr);
    assert.ok(r.stdout.trimEnd().endsWith("Gate open. You decide whether to deliver."), r.stdout);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("check-goals exits 2 without LAZULI.md", async () => {
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-goals-cli-"));
  try {
    const r = spawnSync(process.execPath, [bin, "check-goals"], { encoding: "utf8", cwd });
    assert.equal(r.status, 2);
    assert.equal(r.stderr.trim().split(/\r?\n/).length, 1, r.stderr);
    assert.match(r.stderr, /No LAZULI\.md/);
    assert.equal(r.stdout, "");
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("check-goals exits 1 for a target no goal has, and for a project with no Target at all", async () => {
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-goals-cli-"));
  try {
    await fs.writeFile(path.join(cwd, "LAZULI.md"), "## Goals\n\n- Piece: Home\n  - Target: ./index.html\n  - Understand: a\n  - Feel: b\n  - Do: c\n");
    const r = spawnSync(process.execPath, [bin, "check-goals", "./other.html"], { encoding: "utf8", cwd });
    assert.equal(r.status, 1, r.stderr);
    assert.match(r.stdout, /No goal in LAZULI\.md has this Target: \.\/other\.html/);
    await fs.writeFile(path.join(cwd, "LAZULI.md"), "## Mode\n\nmaybe\n\n## Goals\n\n- Piece: Footer\n  - Understand: a\n  - Feel: b\n  - Do: c\n");
    const n = spawnSync(process.execPath, [bin, "check-goals"], { encoding: "utf8", cwd });
    assert.equal(n.status, 1, n.stderr);
    assert.match(n.stdout, /No goal has a Target, so nothing can be gated\./);
    assert.match(n.stdout, /LAZULI\.md: /);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

// linked: the review is recorded through a link to the project (a junction on Windows) and check-goals runs in
// the real folder, as on macOS, where the temp folder /var is a link to /private/var and a child process sees the real path.
for (const linked of [false, true]) test(`check-goals exits 0 and says the gate passed when every goal has a fresh approved review${linked ? ", recorded through a linked path" : ""}`, async () => {
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const { appendRecord } = await import("../src/project/records.mjs");
  const { targetKey } = await import("../src/project/match.mjs");
  const real = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-goals-pass-"));
  const cwd = linked ? `${real}-link` : real;
  if (linked) await fs.symlink(real, cwd, process.platform === "win32" ? "junction" : "dir");
  try {
    await fs.writeFile(path.join(cwd, "LAZULI.md"), "## Mode\n\ndelegate\n\n## Goals\n\n- Piece: Home\n  - Target: ./index.html\n  - Understand: a\n  - Feel: b\n  - Do: c\n");
    await fs.writeFile(path.join(cwd, "index.html"), "<p>x</p>");
    const old = new Date(Date.now() - 600000);
    await fs.utimes(path.join(cwd, "index.html"), old, old);
    const captureId = "20261126T100000000Z";
    const key = targetKey("./index.html", cwd);
    const dir = path.join(cwd, ".lazuli", "captures", key, captureId);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, "capture.json"), JSON.stringify({ target: "./index.html", key, captureId, capturedAt: new Date(Date.now() - 300000).toISOString(), widths: [1440], dir: path.relative(cwd, dir), targetFile: "index.html", blind: { token: "aaaaaaaaaaaa", dir: path.join(os.tmpdir(), "lz-cli-none"), prompt: "x", images: {} } }));
    await appendRecord({ cwd, kind: "first-look", data: { captureId, reader: "r", answers: [{ width: 1440, about: "a", mainAction: "b", feeling: "c" }] } });
    await appendRecord({ cwd, kind: "review", data: { captureId, reviewer: "r", verdict: "approve", idea: "none", goals: [{ piece: "Home", understand: "met", feel: "met", do: "met", evidence: "seen" }], fixes: [] } });
    const r = spawnSync(process.execPath, [bin, "check-goals"], { encoding: "utf8", cwd: real });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.ok(r.stdout.trimEnd().endsWith("Gate passed: every goal with a Target has a fresh approved review."), r.stdout);
    assert.ok(!r.stdout.includes("Gate open"), r.stdout);
  } finally {
    // The link alone, never recursively: a recursive remove would follow it into the project.
    if (linked) await fs.rm(cwd);
    await fs.rm(real, { recursive: true, force: true });
  }
});

test("list-rules exits 1 and names a learned style.value rule with a bad threshold", async () => {
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const cwd = await listRulesCwd();
  try {
    const good = await fs.readFile(fileURLToPath(new URL("./fixtures/project-rules/style/learned.yaml", import.meta.url)), "utf8");
    await fs.mkdir(path.join(cwd, ".lazuli", "rules"), { recursive: true });
    await fs.writeFile(path.join(cwd, ".lazuli", "rules", "learned.yaml"), good.replace(/threshold: .*/, "threshold: { selector: p }"));
    const r = spawnSync(process.execPath, [bin, "list-rules", "--area", "project"], { encoding: "utf8", cwd });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /LR1/);
    assert.match(r.stdout, /threshold\.property must be text/);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("draft-memo exits 1 and lists gaps", async () => {
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-memo-cli-"));
  try {
    const none = spawnSync(process.execPath, [bin, "draft-memo"], { encoding: "utf8", cwd });
    assert.equal(none.status, 2);
    assert.match(none.stderr, /No LAZULI\.md here/);
    await fs.writeFile(path.join(cwd, "LAZULI.md"), "## Goals\n\n- Piece: Home\n  - Target: ./index.html\n  - Understand: a\n  - Feel: b\n  - Do: c\n\n## Decisions\n\n- Decision: Ghost\n  - Piece: Home\n  - Goal: g\n  - Rule: ZZ99 followed\n  - Measure: m\n");
    const r = spawnSync(process.execPath, [bin, "draft-memo"], { encoding: "utf8", cwd });
    assert.equal(r.status, 1, r.stderr);
    const file = path.join(cwd, ".lazuli", "decisions-draft.md");
    assert.ok(r.stdout.includes(file), r.stdout);
    assert.match(r.stdout, /Decision "Ghost": unknown rule ZZ99\./);
    assert.match(await fs.readFile(file, "utf8"), /^# Decisions\n/);
    const out = spawnSync(process.execPath, [bin, "draft-memo", "--out", "memo.md"], { encoding: "utf8", cwd });
    assert.equal(out.status, 1, out.stderr);
    assert.match(await fs.readFile(path.join(cwd, "memo.md"), "utf8"), /## Gaps/);
    const bad = spawnSync(process.execPath, [bin, "draft-memo", "--nope"], { encoding: "utf8", cwd });
    assert.equal(bad.status, 2);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("draft-memo for a target no goal has exits 1 and says so", async () => {
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-memo-cli2-"));
  try {
    await fs.writeFile(path.join(cwd, "LAZULI.md"), "## Goals\n\n- Piece: Home\n  - Target: ./index.html\n  - Understand: a\n  - Feel: b\n  - Do: c\n");
    const r = spawnSync(process.execPath, [bin, "draft-memo", "./other.html"], { encoding: "utf8", cwd });
    assert.equal(r.status, 1, r.stderr);
    assert.match(r.stdout, /No goal in LAZULI\.md has this Target: \.\/other\.html/);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("hook stop with stdin from a temp project exits 0", async () => {
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli hook cli "));
  try {
    await fs.writeFile(path.join(cwd, "LAZULI.md"), "## Mode\n\ndelegate\n\n## Goals\n\n- Piece: Home\n  - Target: ./index.html\n  - Understand: a\n  - Feel: b\n  - Do: c\n");
    const input = { session_id: "s1", cwd, hook_event_name: "Stop", stop_hook_active: false };
    const quiet = spawnSync(process.execPath, [bin, "hook", "stop"], { encoding: "utf8", input: JSON.stringify(input), timeout: 30000 });
    assert.equal(quiet.status, 0, quiet.stderr);
    assert.equal(quiet.stdout, "");
    await fs.mkdir(path.join(cwd, ".lazuli"));
    await fs.writeFile(path.join(cwd, ".lazuli", "edits.json"), JSON.stringify({ lastEditAt: new Date().toISOString(), sessions: { s1: { files: [], lastEditAt: new Date().toISOString() } } }));
    const r = spawnSync(process.execPath, [bin, "hook", "stop"], { encoding: "utf8", input: JSON.stringify(input), timeout: 30000 });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout).decision, "block");
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("hook stop --project reads the project when the session cwd is a subfolder", async () => {
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli hook project "));
  try {
    await fs.writeFile(path.join(root, "LAZULI.md"), "## Mode\n\ndelegate\n\n## Goals\n\n- Piece: Home\n  - Target: ./index.html\n  - Understand: a\n  - Feel: b\n  - Do: c\n");
    await fs.mkdir(path.join(root, ".lazuli"));
    await fs.writeFile(path.join(root, ".lazuli", "edits.json"), JSON.stringify({ lastEditAt: new Date().toISOString(), sessions: { s1: { files: [], lastEditAt: new Date().toISOString() } } }));
    const sub = path.join(root, "src", "pages");
    await fs.mkdir(sub, { recursive: true });
    const input = JSON.stringify({ session_id: "s1", cwd: sub, hook_event_name: "Stop", stop_hook_active: false });
    // Without --project the subfolder has no LAZULI.md and the gate is silent: the case --project fixes.
    const before = spawnSync(process.execPath, [bin, "hook", "stop"], { encoding: "utf8", input, cwd: sub, timeout: 30000 });
    assert.equal(before.status, 0, before.stderr);
    assert.equal(before.stdout, "");
    const r = spawnSync(process.execPath, [bin, "hook", "stop", "--project", root], { encoding: "utf8", input, cwd: sub, timeout: 30000 });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout).decision, "block");
    // --project with no value falls back to the input cwd and never fails.
    const bare = spawnSync(process.execPath, [bin, "hook", "stop", "--project"], { encoding: "utf8", input, cwd: sub, timeout: 30000 });
    assert.equal(bare.status, 0, bare.stderr);
    assert.equal(bare.stdout, "");
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("check-design stops itself at LAZULI_DEADLINE_MS on a page that never loads", { skip: noBrowser }, async () => {
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli deadline "));
  try {
    const page = path.join(dir, "hang.html");
    await fs.writeFile(page, "<p>x</p><script>for (;;) {}</script>");
    const started = Date.now();
    const r = spawnSync(process.execPath, [bin, "check-design", page, "--width", "1440", "--json"], { encoding: "utf8", cwd: dir, timeout: 60000, env: { ...process.env, LAZULI_DEADLINE_MS: "3000" } });
    assert.equal(r.status, 2, r.stderr);
    assert.match(r.stderr, /check-design stopped: it ran past its deadline of 3 s\./);
    assert.ok(Date.now() - started < 25000, `took ${Date.now() - started} ms`);
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
});

test("hook post-edit with invalid stdin exits 0 with a systemMessage", () => {
  for (const event of ["post-edit", "stop", "nope"]) {
    const r = spawnSync(process.execPath, [bin, "hook", event], { encoding: "utf8", input: "{ not json", timeout: 30000 });
    assert.equal(r.status, 0, r.stderr);
    assert.match(JSON.parse(r.stdout).systemMessage, /^Lazuli /);
  }
});

test("usage lists install-hooks and not hook", () => {
  const out = run("--help").stdout;
  const lines = out.split(/\r?\n/);
  const setup = lines.slice(lines.indexOf("Setup:") + 1);
  assert.ok(setup.some((l) => l.trim().startsWith("install-hooks ")), out);
  assert.ok(!lines.some((l) => /^\s+hook\s/.test(l)), out);
  assert.ok(!COMMANDS.some((c) => c.name === "hook") && !HELPERS.some((h) => h.name === "hook"));
});

test("render-options with five files exits 2 and names 6 to 9", () => {
  // The count is checked before any browser starts and nothing is written, so the fixture folder is used as is.
  const five = fileURLToPath(new URL("./fixtures/options/five/", import.meta.url));
  const r = run("render-options", five);
  assert.equal(r.status, 2, r.stdout);
  assert.match(r.stderr, /Found 5 option files/);
  assert.match(r.stderr, /6 to 9/);
  const none = run("render-options");
  assert.equal(none.status, 2);
  assert.match(none.stderr, /render-options needs/);
  assert.ok(none.stderr.includes("Usage: lazuli render-options <folder> [--width 1440,390] [--height <px>] [--screens <n>]"), none.stderr);
});

test("render-options prints the crop note for a template rendered narrower than its canvas", { skip: noBrowser }, async () => {
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-options-cli-"));
  try {
    const template = fileURLToPath(new URL("../skills/lazuli-ui-composition/references/option-template.html", import.meta.url));
    for (let i = 1; i <= 6; i++) await fs.copyFile(template, path.join(dir, `option-${i}.html`));
    const r = run("render-options", dir, "--width", "390");
    assert.equal(r.status, 0, r.stderr);
    const rows = r.stdout.split("\n").filter((l) => l.startsWith("option-"));
    assert.equal(rows.length, 6, r.stdout);
    for (const l of rows) assert.ok(l.includes("The option is wider than 390 px; this view is a crop and its bleeds are not meaningful."), l);
    assert.ok(r.stdout.includes(`Page with every option: ${path.join(dir, "index.html")}`), r.stdout);
    const embedded = run("render-options", dir, "--width", "390", "--embed");
    assert.equal(embedded.status, 0, embedded.stderr);
    assert.ok((await fs.readFile(path.join(dir, "index.html"), "utf8")).includes('src="data:image/png;base64,'), "embedded");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("compare-designs without --baseline exits 2", () => {
  const plain = fileURLToPath(new URL("./fixtures/pages/plain.html", import.meta.url));
  const r = run("compare-designs", plain);
  assert.equal(r.status, 2, r.stdout);
  assert.match(r.stderr, /--baseline/);
  const bare = run("compare-designs", plain, "--baseline");
  assert.equal(bare.status, 2, bare.stdout);
  assert.match(bare.stderr, /--baseline/);
  // The same page as baseline and a missing baseline file both stop before a browser starts.
  const same = run("compare-designs", plain, "--baseline", plain);
  assert.equal(same.status, 2, same.stdout);
  assert.equal(same.stderr.trim(), "The baseline is the same page as the target; compare against a page made without the kit for the same brief.");
  const missing = fileURLToPath(new URL("./fixtures/pages/no-such-baseline.html", import.meta.url));
  const gone = run("compare-designs", plain, "--baseline", missing);
  assert.equal(gone.status, 2, gone.stdout);
  assert.equal(gone.stderr.trim(), `File not found: ${missing}`);
});

test("map-page with neither --piece nor --task exits 2", () => {
  const page = fileURLToPath(new URL("./fixtures/pages/task-home.html", import.meta.url));
  const r = run("map-page", page);
  assert.equal(r.status, 2, r.stdout);
  assert.match(r.stderr, /--piece <name>/);
  const wide = run("map-page", page, "--piece", "Home", "--width", "390,768");
  assert.equal(wide.status, 2, wide.stdout);
  assert.ok(wide.stderr.includes("--width needs one pixel width, for example --width 390."), wide.stderr);
});

test("map-page with a missing file exits 2", () => {
  const missing = fileURLToPath(new URL("./fixtures/pages/no-such-task.html", import.meta.url));
  const r = run("map-page", missing, "--piece", "Home");
  assert.equal(r.status, 2, r.stdout);
  assert.equal(r.stderr.trim(), `File not found: ${missing}`);
});

test("map-page never prints a link of the page", { skip: noBrowser }, async () => {
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli map cli "));
  try {
    await fs.writeFile(path.join(cwd, "LAZULI.md"), "# LAZULI.md\n\n## Audience\n\nAdults on a phone.\n\n## Goals\n\n- Piece: Home\n  - Target: ./home.html\n  - Do: book a visit\n");
    await fs.writeFile(path.join(cwd, "home.html"), '<!doctype html><title>Home</title><a href="next.html?q=$(touch x);rm">Next</a>');
    const r = spawnSync(process.execPath, [bin, "map-page", "./home.html", "--piece", "Home"], { encoding: "utf8", cwd, timeout: 90000 });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /^Task [0-9A-Za-z]+, step 1: 1 actions, 1 in the first view\.\nTester prompt: .+tester\.md\n$/);
    assert.ok(!(r.stdout + r.stderr).includes("$("), r.stdout + r.stderr);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("--height 50, --height abc and --height with --asset exit 2 with the usage message", () => {
  const msg = "--height needs a whole number of px from 100 to 10000.";
  for (const bad of ["50", "abc", "10001", "844.5"]) {
    const r = run("check-design", defects, "--height", bad);
    assert.equal(r.status, 2, bad);
    assert.ok(r.stderr.includes(msg), r.stderr);
    assert.match(r.stderr, /Usage: lazuli check-design/);
  }
  const missing = run("check-design", defects, "--height");
  assert.equal(missing.status, 2);
  assert.ok(missing.stderr.includes(msg), missing.stderr);
  const asset = run("check-design", "--asset", defects, "--height", "844");
  assert.equal(asset.status, 2);
  assert.ok(asset.stderr.includes("--height does not apply to --asset"), asset.stderr);
  const five = fileURLToPath(new URL("./fixtures/options/five/", import.meta.url));
  const opt = run("render-options", five, "--height", "50");
  assert.equal(opt.status, 2);
  assert.ok(opt.stderr.includes(msg), opt.stderr);
  const screens = run("render-options", five, "--screens", "0");
  assert.equal(screens.status, 2);
  assert.match(screens.stderr, /--screens needs a whole number/);
});

test("render-options --screens taller than 10000 px exits 2 with the figures", () => {
  const six = fileURLToPath(new URL("./fixtures/options/six/", import.meta.url));
  const r = run("render-options", six, "--height", "844", "--screens", "12");
  assert.equal(r.status, 2, r.stdout);
  assert.ok(r.stderr.includes("--screens 12 at 844 px is taller than 10000 px."), r.stderr);
});

test("the USAGE of render-options and check-design lists --height, and render-options lists --screens", () => {
  const options = run("render-options", "--help");
  assert.ok(options.stdout.includes("Usage: lazuli render-options <folder> [--width 1440,390] [--height <px>] [--screens <n>] [--baseline <url-or-path>] [--embed] [--json]"), options.stdout);
  assert.ok(options.stdout.includes("Also writes index.html in the folder, a page with every option that opens from disk; --embed puts the pictures inside it, so the one file can be sent."), options.stdout);
  assert.ok(run("check-design", "--help").stdout.includes("[--width 1440,390] [--height <px>] [--area"), "check-design usage");
});

test("render-options --baseline prints the structure caveat once after the option lines", { skip: noBrowser }, async () => {
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const six = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-caveat-cli-"));
  try {
  await fs.cp(fileURLToPath(new URL("./fixtures/options/six/", import.meta.url)), six, { recursive: true });
  const baseline = fileURLToPath(new URL("./fixtures/pages/rhythm-sequence.html", import.meta.url));
  const withBase = run("render-options", six, "--width", "1440", "--baseline", baseline);
  assert.equal(withBase.status, 0, withBase.stderr);
  assert.equal(withBase.stdout.split(STRUCTURE_READS).length - 1, 1, withBase.stdout);
  const lines = withBase.stdout.split("\n");
  assert.ok(lines.findIndex((l) => l === STRUCTURE_READS) > lines.reduce((m, l, i) => (l.startsWith("option-") ? i : m), -1), withBase.stdout);
  const without = run("render-options", six, "--width", "1440");
  assert.equal(without.status, 0, without.stderr);
  assert.ok(!without.stdout.includes(STRUCTURE_READS), without.stdout);
  } finally {
    await fs.rm(six, { recursive: true, force: true });
  }
});

test("record-library on the command line: warned prints the warning, blocked approved exits 2 and writes nothing", async (t) => {
  const fs = await import("node:fs/promises");
  const { cwd, file, shown } = await recordCwd(t);
  const base = ["record-library", "--name", "Kit", "--source", "https://example.com/kit", "--use", "menus"];
  const warned = spawnSync(process.execPath, [bin, ...base, "--license", "MIT + Commons Clause", "--status", "approved"], { encoding: "utf8", cwd });
  assert.equal(warned.status, 0, warned.stderr);
  assert.equal(warned.stdout.replace(/\r\n/g, "\n"), [
    `Recorded library Kit (approved) in ${shown}`,
    "The Commons Clause removes the right to sell the library: to charge for a product or service, hosting or support included, whose value comes entirely or substantially from the library. Read its terms before shipping.",
    "Log the choice as a decision:",
    "lazuli record-decision --decision 'Library Kit approved, license MIT + Commons Clause' --piece '<goal piece>' --goal '<the goal it serves>' --rule none --measure 'the license policy reads MIT + Commons Clause as warned'",
    "",
  ].join("\n"));
  const before = await fs.readFile(file, "utf8");
  const blocked = spawnSync(process.execPath, [bin, ...base, "--license", "GPL-3.0-only", "--status", "approved"], { encoding: "utf8", cwd });
  assert.equal(blocked.status, 2);
  assert.equal(blocked.stderr.trim(), 'GPL-3.0-only is blocked by the license policy; record it as unblocked with --reason "<your words, date>" if the person allows it.');
  assert.equal(await fs.readFile(file, "utf8"), before);
});

// Keep this test last: it reads what the CLI runs above left behind.
test("the CLI runs above record fingerprints in their own folder, never in the repository's .lazuli", () => {
  assert.equal(readOrNull(repoFingerprints), repoFingerprintsBefore);
  if (!noBrowser) assert.ok(nodeFs.existsSync(nodePath.join(work, ".lazuli", "fingerprints.jsonl")));
});
