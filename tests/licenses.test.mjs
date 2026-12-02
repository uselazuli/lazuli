import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { classifyLicense, isUnknownLicense, loadLicensePolicy } from "../src/project/licenses.mjs";

const KIT_POLICY = fileURLToPath(new URL("../policy/licenses.yaml", import.meta.url));
const COMMONS = "The Commons Clause removes the right to sell the library: to charge for a product or service, hosting or support included, whose value comes entirely or substantially from the library. Read its terms before shipping.";
const COPYLEFT = "Changes to the library's own files stay under the MPL, with their source for whoever gets your build; files of your own do not.";
const LGPL = "Your project may keep its own terms, but people must be able to swap in a changed copy of the library, and changes to the library stay under the LGPL.";
const DASH = String.fromCharCode(0x2014);

const { policy } = await loadLicensePolicy(await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-lic-")));
const cls = (text) => classifyLicense(text, policy);

test("the kit policy is read when the project has none, and names its file", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-lic-"));
  const r = await loadLicensePolicy(cwd);
  assert.equal(r.file, KIT_POLICY);
  assert.ok(r.policy.allow.ids.includes("MIT"));
});

test("the kit policy says it is not legal advice, dates its sources and has no em dash", async () => {
  const text = await fs.readFile(KIT_POLICY, "utf8");
  assert.match(text, /not legal advice/);
  assert.match(text, /spdx: "https:\/\/spdx\.org\/licenses\/ \(opened 2026-12-01\)"/);
  assert.match(text, /commons_clause: "https:\/\/commonsclause\.com\/ \(opened 2026-12-01\)"/);
  assert.ok(text.includes('mpl: "https://www.mozilla.org/en-US/MPL/2.0/FAQ/ (opened 2026-12-01, questions 9 and 11)"'));
  assert.ok(text.includes('lgpl_3: "https://raw.githubusercontent.com/spdx/license-list-data/main/text/LGPL-3.0-only.txt (SPDX copy of the license text, opened 2026-12-01, sections 2 and 4)"'));
  assert.ok(text.includes('lgpl_2_1: "(our summary, to verify against the LGPL 2.1 text)"'));
  assert.ok(!text.includes(DASH));
  assert.ok(!/rare\s*ui/i.test(text));
});

test("a project policy file wins and is named", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-lic-"));
  const file = path.join(cwd, ".lazuli", "policy", "licenses.yaml");
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, "allow:\n  ids: [MIT, GPL-3.0-only]\nblock:\n  unknown: true\n");
  const r = await loadLicensePolicy(cwd);
  assert.equal(r.file, file);
  assert.deepEqual(classifyLicense("GPL-3.0-only", r.policy), { class: "allow", message: null, ids: ["GPL-3.0-only"] });
});

test("allowed ids", () => {
  assert.deepEqual(cls("MIT"), { class: "allow", message: null, ids: ["MIT"] });
  assert.deepEqual(cls("Apache-2.0"), { class: "allow", message: null, ids: ["Apache-2.0"] });
  assert.deepEqual(cls("mit"), { class: "allow", message: null, ids: ["MIT"] });
});

test("the Commons Clause is warned with its message, matched in any case", () => {
  assert.deepEqual(cls("MIT + Commons Clause"), { class: "warn", message: COMMONS, ids: ["MIT"] });
  assert.equal(cls("MIT + commons clause").class, "warn");
});

test("MPL is warned with the copyleft message", () => {
  assert.deepEqual(cls("MPL-2.0"), { class: "warn", message: COPYLEFT, ids: ["MPL-2.0"] });
});

test("LGPL is warned with its own message, in every SPDX form", () => {
  for (const id of ["LGPL-2.1-only", "LGPL-2.1-or-later", "LGPL-2.1", "LGPL-3.0-only", "LGPL-3.0-or-later", "LGPL-3.0"]) {
    assert.deepEqual(cls(id), { class: "warn", message: LGPL, ids: [id] });
  }
});

test("the deprecated GPL and AGPL ids are blocked like their current forms", () => {
  for (const id of ["GPL-2.0-or-later", "GPL-2.0", "GPL-3.0", "AGPL-3.0"]) {
    assert.deepEqual(cls(id), { class: "block", message: null, ids: [id] });
    assert.equal(isUnknownLicense(id, policy), false, id);
  }
});

test("strong copyleft, non-commercial and unknown are blocked", () => {
  assert.deepEqual(cls("AGPL-3.0-only"), { class: "block", message: null, ids: ["AGPL-3.0-only"] });
  assert.deepEqual(cls("CC-BY-NC-4.0"), { class: "block", message: null, ids: [] });
  assert.deepEqual(cls(""), { class: "block", message: null, ids: [] });
  assert.deepEqual(cls("   "), { class: "block", message: null, ids: [] });
  assert.deepEqual(cls("Custom license, see LICENSE"), { class: "block", message: null, ids: [] });
  assert.equal(cls("AGPL-3.0-only + Commons Clause").class, "block");
});

test("SPDX expressions: OR takes the most permissive, AND the strictest, WITH keeps its license", () => {
  assert.deepEqual(cls("(MIT OR GPL-3.0-only)"), { class: "allow", message: null, ids: ["MIT", "GPL-3.0-only"] });
  assert.deepEqual(cls("MIT AND AGPL-3.0-only"), { class: "block", message: null, ids: ["MIT", "AGPL-3.0-only"] });
  assert.deepEqual(cls("Apache-2.0 WITH LLVM-exception"), { class: "allow", message: null, ids: ["Apache-2.0"] });
  assert.deepEqual(cls("MIT AND MPL-2.0"), { class: "warn", message: COPYLEFT, ids: ["MIT", "MPL-2.0"] });
  assert.equal(cls("(MIT OR GPL-3.0-only) AND AGPL-3.0-only").class, "block");
  assert.equal(cls("MIT OR").class, "block");
});

test("a match reads spaces, -, _ and + alike, for warn and block", async () => {
  for (const text of ["Commons-Clause+MIT", "MIT + Commons-Clause", "Commons_Clause", "MIT  +  Commons   Clause"]) {
    assert.deepEqual([text, cls(text).class, cls(text).message], [text, "warn", COMMONS]);
  }
  assert.deepEqual(cls("Commons-Clause+MIT").ids, ["MIT"]);
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-lic-"));
  const file = path.join(cwd, ".lazuli", "policy", "licenses.yaml");
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, 'allow:\n  ids: [MIT]\nblock:\n  match: ["non-commercial"]\n  unknown: false\n');
  const { policy: own } = await loadLicensePolicy(cwd);
  assert.equal(classifyLicense("Non Commercial", own).class, "block");
  assert.equal(classifyLicense("Some custom text", own).class, "warn");
});

test("a block from no known license is told apart from a blocked one", () => {
  assert.equal(isUnknownLicense("MIT License", policy), true);
  assert.equal(isUnknownLicense("Apache 2.0", policy), true);
  assert.equal(isUnknownLicense("", policy), true);
  assert.equal(isUnknownLicense("GPL-3.0-only", policy), false);
  assert.equal(isUnknownLicense("CC-BY-NC-4.0", policy), false);
  assert.equal(isUnknownLicense("MIT", policy), false);
});
