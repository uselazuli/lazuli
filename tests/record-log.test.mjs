import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { recordBreak, recordDecision, recordLibrary, safe } from "../src/commands/record-log.mjs";
import { parseLazuliMd } from "../src/project/lazuli-md.mjs";
import { gateStatus } from "../src/project/gate.mjs";
import { targetKey } from "../src/project/match.mjs";
import { appendRecord } from "../src/project/records.mjs";

const MIN = 60000;
const DASH = String.fromCharCode(0x2014);

function lazuli({ target = "./index.html" } = {}) {
  return ["# LAZULI.md", "", "## Mode", "", "delegate", "", "## Goals", "", "- Piece: Home", ...(target ? [`  - Target: ${target}`] : []), "  - Understand: a", "  - Feel: b", "  - Do: c", "", "## Breaks", "", "## Decisions", ""].join("\n");
}

async function withProject(opts, fn) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli record log "));
  try {
    await fs.writeFile(path.join(cwd, "LAZULI.md"), lazuli(opts));
    await fs.writeFile(path.join(cwd, "index.html"), "<p>x</p>");
    const old = new Date(Date.now() - 30 * MIN);
    await fs.utimes(path.join(cwd, "index.html"), old, old);
    await fn(cwd);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
}

// A capture of ./index.html taken at capturedAt, with its first look and a review that judged Home.
async function reviewAt(cwd, capturedAt, { captureId = "20261126T100000000Z", verdict = "approve", feel = "met" } = {}) {
  const key = targetKey("./index.html", cwd);
  const dir = path.join(cwd, ".lazuli", "captures", key, captureId);
  await fs.mkdir(dir, { recursive: true });
  const manifest = { target: "./index.html", key, captureId, capturedAt: capturedAt.toISOString(), widths: [1440], dir: path.relative(cwd, dir), targetFile: "index.html", blind: { token: "aaaaaaaaaaaa", dir: path.join(os.tmpdir(), "lz-log-none"), prompt: "x", images: {} } };
  await fs.writeFile(path.join(dir, "capture.json"), JSON.stringify(manifest));
  await appendRecord({ cwd, kind: "first-look", data: { captureId, reader: "fresh agent", answers: [{ width: 1440, about: "a", mainAction: "b", feeling: "c" }] } });
  await appendRecord({ cwd, kind: "review", data: { captureId, reviewer: "fresh agent", verdict, idea: "none", goals: [{ piece: "Home", understand: "met", feel, do: "met", evidence: "seen" }], fixes: verdict === "approve" ? [] : ["one change"] } });
}

const trying = (cwd, extra = {}) => recordBreak({ cwd, rule: "PA4", piece: "Home", effect: "The blue carries the brand.", check: "The reviewer sees the blue as the brand.", status: "trying", ...extra });
const keep = (cwd, extra = {}) => recordBreak({ cwd, rule: "PA4", piece: "Home", status: "kept", ...extra });
const statusOf = async (cwd) => parseLazuliMd(await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8")).breaks.map((b) => b.status);

async function refused(promise, pattern) {
  await assert.rejects(promise, (err) => {
    assert.equal(err.code, "RECORD_INVALID");
    assert.match(err.message, pattern);
    assert.ok(!err.message.includes(DASH));
    return true;
  });
}

test("kept with no review after the break was set is refused and nothing is written", async () => {
  await withProject({}, async (cwd) => {
    await trying(cwd);
    const before = await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8");
    await refused(keep(cwd), /^Break PA4 on Home cannot be kept yet: no review of this piece was recorded on a capture taken after the break was last set\. Run review-design/);
    assert.equal(await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8"), before);
  });
});

test("a review of a capture taken before the break was set does not count", async () => {
  await withProject({}, async (cwd) => {
    await reviewAt(cwd, new Date(Date.now() - 5 * MIN));
    await trying(cwd);
    await refused(keep(cwd), /no review of this piece was recorded on a capture taken after/);
    assert.deepEqual(await statusOf(cwd), ["trying"]);
  });
});

test("trying, then a review, then kept: written, and the gate passes", async () => {
  await withProject({}, async (cwd) => {
    await trying(cwd);
    await reviewAt(cwd, new Date(Date.now() + 1000));
    // The capture is in the future of the stamp but the page file is older than it, so the review stays fresh.
    const r = await keep(cwd);
    assert.equal(r.status, "kept");
    assert.deepEqual(await statusOf(cwd), ["kept"]);
    const md = parseLazuliMd(await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8"));
    assert.equal((await gateStatus({ cwd, md })).passed, true);
    // Kept again with nothing changed is a no-op, not a new refusal.
    await keep(cwd);
    assert.deepEqual(await statusOf(cwd), ["kept"]);
  });
});

test("setting the break again after the review asks for a new review", async () => {
  await withProject({}, async (cwd) => {
    await trying(cwd);
    await reviewAt(cwd, new Date(Date.now() + 1000));
    await new Promise((r) => setTimeout(r, 1100));
    await trying(cwd, { effect: "A new effect." });
    await refused(keep(cwd), /no review of this piece was recorded/);
  });
});

test("kept that changes the effect or the check is refused", async () => {
  await withProject({}, async (cwd) => {
    await trying(cwd);
    await reviewAt(cwd, new Date(Date.now() + 1000));
    await refused(keep(cwd, { effect: "Something else." }), /the effect would change\. Record the change with --status trying/);
    await refused(keep(cwd, { effect: "Something else.", check: "Other." }), /the effect and check would change/);
    assert.deepEqual(await statusOf(cwd), ["trying"]);
  });
});

test("a break that was never recorded cannot start as kept", async () => {
  await withProject({}, async (cwd) => {
    await refused(keep(cwd, { effect: "e", check: "c" }), /record it with --status trying first/);
    assert.deepEqual(await statusOf(cwd), []);
  });
});

test("a break written without record-break has no time and is refused until set again", async () => {
  await withProject({}, async (cwd) => {
    const file = path.join(cwd, "LAZULI.md");
    await fs.writeFile(file, (await fs.readFile(file, "utf8")).replace("## Breaks\n", "## Breaks\n\n- Rule: PA4\n  - Piece: Home\n  - Effect: e\n  - Check: c\n  - Status: trying\n"));
    await reviewAt(cwd, new Date(Date.now() + 1000));
    await refused(keep(cwd), /Lazuli has no record of when this break was last set\. Run record-break again with --status trying/);
  });
});

test("a piece with no Target cannot keep a break", async () => {
  await withProject({ target: null }, async (cwd) => {
    await trying(cwd);
    await refused(keep(cwd), /"Home" has no Target, so no review can check the declared effect/);
  });
});

test("reverted needs no review", async () => {
  await withProject({}, async (cwd) => {
    await trying(cwd);
    await recordBreak({ cwd, rule: "PA4", piece: "Home", status: "reverted" });
    assert.deepEqual(await statusOf(cwd), ["reverted"]);
  });
});

test("a breaks.json that holds no times is read as empty, never as a crash", async () => {
  await withProject({}, async (cwd) => {
    await trying(cwd);
    for (const text of ['{"breaks": null}', "[1]", "{ not json"]) {
      await fs.writeFile(path.join(cwd, ".lazuli", "breaks.json"), text);
      await refused(keep(cwd), /Lazuli has no record of when this break was last set/);
    }
  });
});

test("a reverted break cannot go straight to kept", async () => {
  await withProject({}, async (cwd) => {
    await trying(cwd);
    await recordBreak({ cwd, rule: "PA4", piece: "Home", status: "reverted" });
    await reviewAt(cwd, new Date(Date.now() + 1000));
    await refused(keep(cwd), /cannot be kept yet: it is reverted\. Set it to trying again with record-break --status trying/);
    assert.deepEqual(await statusOf(cwd), ["reverted"]);
  });
});

test("a latest review with verdict redo or a missed level does not let the break be kept", async () => {
  await withProject({}, async (cwd) => {
    await trying(cwd);
    await reviewAt(cwd, new Date(Date.now() + 1000), { verdict: "redo" });
    await refused(keep(cwd), /the latest review of this piece has verdict redo/);
    await reviewAt(cwd, new Date(Date.now() + 2000), { captureId: "20261126T110000000Z", verdict: "fix", feel: "missed" });
    await refused(keep(cwd), /the latest review judged feel missed for this piece/);
    assert.deepEqual(await statusOf(cwd), ["trying"]);
  });
});

const decide = (cwd, rule, decision = "Long lines stay") => recordDecision({ cwd, decision, piece: "Home", goal: "feel calm", rule, measure: "seen" });
const decisionsOf = async (cwd) => parseLazuliMd(await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8")).decisions;

test('record-decision accepts "TR1 accepted" and "none"', async () => {
  await withProject({}, async (cwd) => {
    await decide(cwd, "tr1 accepted");
    await decide(cwd, "none", "Ship in two steps");
    assert.deepEqual((await decisionsOf(cwd)).map((d) => [d.decision, d.rule, d.action]), [["Long lines stay", "TR1", "accepted"], ["Ship in two steps", "none", "none"]]);
  });
});

test('"AP1 accepted" is refused as a norm', async () => {
  await withProject({}, async (cwd) => {
    await assert.rejects(decide(cwd, "AP1 accepted"), (err) => err.code === "RECORD_INPUT" && err.message === "AP1 is a norm and cannot be accepted. Fix it instead.");
    assert.deepEqual(await decisionsOf(cwd), []);
  });
});

test("record-break --rule PA11,RV9 writes two entries", async () => {
  await withProject({}, async (cwd) => {
    const r = await recordBreak({ cwd, rule: "PA11, rv9", piece: "Home", effect: "The photo leads.", check: "Reviewer sees the photo first.", status: "trying" });
    assert.deepEqual(r.rules, ["PA11", "RV9"]);
    const md = parseLazuliMd(await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8"));
    assert.deepEqual(md.breaks.map((b) => b.rule), ["PA11", "RV9"]);
    assert.ok(!r.notes.some((n) => n.includes("share the measure")));
  });
});

test("record-break --rule PA11 names RV9 as sharing weight.order", async () => {
  await withProject({}, async (cwd) => {
    const r = await recordBreak({ cwd, rule: "PA11", piece: "Home", effect: "The photo leads.", check: "Reviewer sees the photo first.", status: "trying" });
    assert.ok(r.notes.includes("RV9 share the measure of PA11 (weight.order), so the same finding is reported under them; add them to --rule to break them too."), r.notes.join("|"));
  });
});

test("record-break --rule with a norm in the list writes nothing", async () => {
  await withProject({}, async (cwd) => {
    await assert.rejects(recordBreak({ cwd, rule: "PA11,AP1", piece: "Home", effect: "e", check: "c", status: "trying" }), /AP1 is a norm and cannot be broken/);
    assert.deepEqual(parseLazuliMd(await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8")).breaks, []);
  });
});

const OPTIONS_MD = ["# LAZULI.md", "", "## Goals", "", "- Piece: Options", "  - Target: ./options/*.html", "  - Understand: a", "  - Feel: b", "  - Do: c", "", "## Breaks", "", "## Decisions", ""].join("\n");

async function withOptions(fn) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli record log "));
  try {
    await fs.writeFile(path.join(cwd, "LAZULI.md"), OPTIONS_MD);
    await fs.mkdir(path.join(cwd, "options"), { recursive: true });
    for (const f of ["a.html", "b.html"]) await fs.writeFile(path.join(cwd, "options", f), "<p>x</p>");
    await fs.writeFile(path.join(cwd, "index.html"), "<p>x</p>");
    await fn(cwd);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
}

test("record-break --target outside the glob is refused", async () => {
  await withOptions(async (cwd) => {
    const args = { cwd, rule: "PA11", piece: "options", effect: "e", check: "c", status: "trying" };
    await assert.rejects(recordBreak({ ...args, target: "./index.html" }), (err) => err.code === "RECORD_INPUT" && err.message === '--target ./index.html is not covered by the goal "Options".');
    await assert.rejects(
      recordDecision({ cwd, decision: "d", piece: "Options", goal: "g", rule: "none", measure: "m", target: "./index.html" }),
      (err) => err.code === "RECORD_INPUT" && err.message === '--target ./index.html is not covered by the goal "Options".',
    );
    const md = () => fs.readFile(path.join(cwd, "LAZULI.md"), "utf8");
    assert.equal(await md(), OPTIONS_MD);
    // Inside the glob it is written relative to the project with forward slashes, and each file keeps its own entry.
    await recordBreak({ ...args, target: "options/a.html" });
    await recordBreak({ ...args, target: "./options/b.html" });
    await recordDecision({ cwd, decision: "d", piece: "Options", goal: "g", rule: "none", measure: "m", target: "options/a.html" });
    const parsed = parseLazuliMd(await md());
    assert.deepEqual(parsed.problems, []);
    assert.deepEqual(parsed.breaks.map((b) => [b.rule, b.target]), [["PA11", "options/a.html"], ["PA11", "options/b.html"]]);
    assert.deepEqual(parsed.decisions.map((d) => d.target), ["options/a.html"]);
    // Setting the status again for one file changes that entry only.
    await recordBreak({ cwd, rule: "PA11", piece: "Options", status: "reverted", target: "options/a.html" });
    assert.deepEqual(parseLazuliMd(await md()).breaks.map((b) => b.status), ["reverted", "trying"]);
  });
});

test("record-break and record-decision refuse a glob in --target", async () => {
  await withOptions(async (cwd) => {
    const md = () => fs.readFile(path.join(cwd, "LAZULI.md"), "utf8");
    await assert.rejects(
      recordBreak({ cwd, rule: "PA11", piece: "Options", effect: "e", check: "c", status: "trying", target: "./options/*.html" }),
      (err) => err.code === "RECORD_INPUT" && err.message === "--target takes one file, not a glob: ./options/*.html.",
    );
    await assert.rejects(
      recordDecision({ cwd, decision: "d", piece: "Options", goal: "g", rule: "none", measure: "m", target: "./options/*.html" }),
      (err) => err.code === "RECORD_INPUT" && err.message === "--target takes one file, not a glob: ./options/*.html.",
    );
    assert.equal(await md(), OPTIONS_MD);
  });
});

test("--target is compared in one form: ./a, a and the absolute path are the same file", async () => {
  await withOptions(async (cwd) => {
    const args = { cwd, rule: "PA11", piece: "Options", effect: "e", check: "c", status: "trying" };
    const md = async () => parseLazuliMd(await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8"));
    await recordBreak({ ...args, target: "./options/a.html" });
    await recordBreak({ ...args, target: "options/a.html", status: "reverted" });
    await recordBreak({ ...args, target: path.join(cwd, "options", "a.html"), status: "trying" });
    assert.deepEqual((await md()).breaks.map((b) => [b.target, b.status]), [["options/a.html", "trying"]]);
    // Kept with the other form finds the break and its time, and asks for the review.
    await refused(
      recordBreak({ cwd, rule: "PA11", piece: "Options", status: "kept", target: "./options/a.html" }),
      /^Break PA11 on Options cannot be kept yet: no review of this piece was recorded on a capture taken after the break was last set\./,
    );
    await recordDecision({ cwd, decision: "d", piece: "Options", goal: "g", rule: "none", measure: "m", target: "./options/b.html" });
    await recordDecision({ cwd, decision: "d", piece: "Options", goal: "g2", rule: "none", measure: "m", target: "options/b.html" });
    assert.deepEqual((await md()).decisions.map((d) => [d.target, d.goal]), [["options/b.html", "g2"]]);
  });
});

test("an entry written by hand with ./ is the same entry, and its Target line is kept as written", async () => {
  await withOptions(async (cwd) => {
    const file = path.join(cwd, "LAZULI.md");
    await fs.writeFile(file, OPTIONS_MD.replace("## Breaks\n", "## Breaks\n\n- Rule: PA11\n  - Piece: Options\n  - Target: ./options/a.html\n  - Effect: e\n  - Check: c\n  - Status: trying\n"));
    await recordBreak({ cwd, rule: "PA11", piece: "Options", status: "reverted", target: "options/a.html" });
    const text = await fs.readFile(file, "utf8");
    assert.ok(text.includes("  - Target: ./options/a.html\n"), text);
    assert.deepEqual(parseLazuliMd(text).breaks.map((b) => [b.target, b.status]), [["./options/a.html", "reverted"]]);
  });
});

test("kept without --target on an options goal says to name the option file", async () => {
  await withOptions(async (cwd) => {
    await recordBreak({ cwd, rule: "PA11", piece: "Options", effect: "e", check: "c", status: "trying" });
    await refused(
      recordBreak({ cwd, rule: "PA11", piece: "Options", status: "kept" }),
      /^Break PA11 on Options cannot be kept yet: "Options" covers option files \(\.\/options\/\*\.html\); a break on it is kept per file: give --target <option file>\.$/,
    );
  });
});

test("record-break --rule pa11,PA11 writes one entry", async () => {
  await withProject({}, async (cwd) => {
    const r = await recordBreak({ cwd, rule: "pa11,PA11", piece: "Home", effect: "The photo leads.", check: "Reviewer sees the photo first.", status: "trying" });
    assert.deepEqual(r.rules, ["PA11"]);
    assert.deepEqual(parseLazuliMd(await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8")).breaks.map((b) => b.rule), ["PA11"]);
  });
});

test("record-break --status superseded on a piece with no goal changes only the status", async () => {
  await withProject({}, async (cwd) => {
    await trying(cwd);
    const file = path.join(cwd, "LAZULI.md");
    const text = await fs.readFile(file, "utf8");
    await fs.writeFile(file, text.replace("- Piece: Home\n  - Target: ./index.html", "- Piece: Elsewhere\n  - Target: ./index.html"));
    const before = parseLazuliMd(await fs.readFile(file, "utf8")).breaks[0];
    const stamps = await fs.readFile(path.join(cwd, ".lazuli", "breaks.json"), "utf8");
    const r = await recordBreak({ cwd, rule: "pa4", piece: "home", status: "superseded" });
    assert.equal(r.status, "superseded");
    const after = parseLazuliMd(await fs.readFile(file, "utf8")).breaks;
    assert.equal(after.length, 1);
    assert.deepEqual(after[0], { ...before, status: "superseded" });
    assert.equal(await fs.readFile(path.join(cwd, ".lazuli", "breaks.json"), "utf8"), stamps);
  });
});

test("record-break --status superseded with no entry is refused and writes nothing", async () => {
  await withProject({}, async (cwd) => {
    const before = await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8");
    await assert.rejects(recordBreak({ cwd, rule: "PA4", piece: "Home", status: "superseded" }), (err) => {
      assert.equal(err.code, "RECORD_INPUT");
      assert.equal(err.message, "No break PA4 on Home to supersede.");
      return true;
    });
    assert.equal(await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8"), before);
  });
});

test("a superseded break cannot go straight to kept", async () => {
  await withProject({}, async (cwd) => {
    await trying(cwd);
    await recordBreak({ cwd, rule: "PA4", piece: "Home", status: "superseded" });
    await reviewAt(cwd, new Date(Date.now() + 1000));
    await refused(keep(cwd), /cannot be kept yet: it is superseded\. Set it to trying again with record-break --status trying/);
    assert.deepEqual(await statusOf(cwd), ["superseded"]);
  });
});

test("record-break --status superseded with --effect or --check is refused and writes nothing", async () => {
  await withProject({}, async (cwd) => {
    await trying(cwd);
    const before = await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8");
    for (const extra of [{ effect: "New effect" }, { check: "New check" }]) {
      await assert.rejects(recordBreak({ cwd, rule: "PA4", piece: "Home", status: "superseded", ...extra }), (err) => {
        assert.equal(err.code, "RECORD_INPUT");
        assert.equal(err.message, "--status superseded changes only the status; give no --effect or --check.");
        return true;
      });
    }
    assert.equal(await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8"), before);
    assert.deepEqual(await statusOf(cwd), ["trying"]);
  });
});

const BLOCKED = 'AGPL-3.0-only is blocked by the license policy; record it as unblocked with --reason "<your words, date>" if the person allows it.';
const lib = (cwd, extra = {}) => recordLibrary({ cwd, name: "Radix Primitives", source: "https://github.com/radix-ui/primitives", license: "MIT", use: "dialogs of the account pages", status: "proposed", ...extra });
const libsOf = async (cwd) => parseLazuliMd(await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8")).libraries;

test("record-library writes a new entry under a new ## Libraries and keeps the rest", async () => {
  await withProject({}, async (cwd) => {
    await trying(cwd);
    const before = parseLazuliMd(await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8"));
    const r = await lib(cwd);
    assert.equal(r.status, "proposed");
    assert.equal(r.decision, null);
    const after = parseLazuliMd(await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8"));
    assert.deepEqual(after.libraries, [{ name: "Radix Primitives", source: "https://github.com/radix-ui/primitives", license: "MIT", use: "dialogs of the account pages", status: "proposed", reason: "" }]);
    assert.deepEqual([after.goals, after.breaks, after.decisions, after.problems], [before.goals, before.breaks, before.decisions, []]);
  });
});

test("record-library updates the entry by name and prints the decision command for approved", async () => {
  await withProject({}, async (cwd) => {
    await lib(cwd);
    const r = await lib(cwd, { name: "radix primitives", status: "approved" });
    assert.deepEqual((await libsOf(cwd)).map((l) => [l.name, l.status]), [["Radix Primitives", "approved"]]);
    assert.equal(r.decision, "lazuli record-decision --decision 'Library Radix Primitives approved, license MIT' --piece '<goal piece>' --goal '<the goal it serves>' --rule none --measure 'the license policy reads MIT as allowed'");
  });
});

test("record-library refuses approved for a blocked license and writes nothing", async () => {
  await withProject({}, async (cwd) => {
    const before = await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8");
    await assert.rejects(lib(cwd, { license: "AGPL-3.0-only", status: "approved" }), (err) => err.code === "RECORD_INPUT" && err.message === BLOCKED);
    assert.equal(await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8"), before);
  });
});

test("record-library refuses unblocked without a reason, and writes unblocked with one", async () => {
  await withProject({}, async (cwd) => {
    const before = await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8");
    await assert.rejects(lib(cwd, { license: "AGPL-3.0-only", status: "unblocked" }), (err) => err.code === "RECORD_INPUT" && err.message === '--status unblocked needs --reason "<the person\'s words, date>".');
    assert.equal(await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8"), before);
    const r = await lib(cwd, { license: "AGPL-3.0-only", status: "unblocked", reason: 'The client said "yes", 2026-12-01' });
    assert.deepEqual((await libsOf(cwd)).map((l) => [l.status, l.reason]), [["unblocked", 'The client said "yes", 2026-12-01']]);
    assert.equal(r.decision, `lazuli record-decision --decision 'Library Radix Primitives unblocked, license AGPL-3.0-only: The client said "yes", 2026-12-01' --piece '<goal piece>' --goal '<the goal it serves>' --rule none --measure 'the license policy reads AGPL-3.0-only as blocked'`);
    assert.deepEqual(parseLazuliMd(await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8")).problems, []);
  });
});

test("record-library prints the warning for a warned license and refuses an unknown status", async () => {
  await withProject({}, async (cwd) => {
    const r = await lib(cwd, { license: "MIT + Commons Clause" });
    assert.equal(r.class, "warn");
    assert.equal(r.message, "The Commons Clause removes the right to sell the library: to charge for a product or service, hosting or support included, whose value comes entirely or substantially from the library. Read its terms before shipping.");
    await assert.rejects(lib(cwd, { status: "kept" }), (err) => err.code === "RECORD_INPUT" && err.message === "--status must be proposed, approved, unblocked or removed.");
  });
});

test("record-break and record-decision keep ## Libraries as it was", async () => {
  await withProject({}, async (cwd) => {
    await lib(cwd, { status: "approved" });
    const libs = await libsOf(cwd);
    await trying(cwd);
    await recordDecision({ cwd, decision: "One blue", piece: "Home", goal: "g", rule: "none", measure: "m" });
    assert.deepEqual(await libsOf(cwd), libs);
    await lib(cwd, { name: "Second", status: "proposed" });
    const md = parseLazuliMd(await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8"));
    assert.deepEqual(md.libraries.map((l) => l.name), ["Radix Primitives", "Second"]);
    assert.equal(md.breaks.length, 1);
    assert.equal(md.decisions.length, 1);
  });
});

test("record-library writes after the template's placeholder entry and the template stays clean", async () => {
  const tpl = await fs.readFile(new URL("../templates/LAZULI.md", import.meta.url), "utf8");
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli record lib "));
  try {
    await fs.writeFile(path.join(cwd, "LAZULI.md"), tpl);
    await lib(cwd);
    const md = parseLazuliMd(await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8"));
    assert.deepEqual(md.libraries.map((l) => l.name), ["Radix Primitives"]);
    assert.deepEqual(md.problems, []);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("record-library names an unknown license apart from a blocked one when approved is refused", async () => {
  await withProject({}, async (cwd) => {
    const before = await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8");
    await assert.rejects(
      lib(cwd, { license: "MIT License", status: "approved" }),
      (err) => err.code === "RECORD_INPUT" && err.message === 'MIT License is not a license the policy knows; write its SPDX id (for example MIT or Apache-2.0), or record it as unblocked with --reason "<your words, date>" if the person allows it.',
    );
    assert.equal(await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8"), before);
  });
});

test("record-library: a proposed entry with a blocked or unknown license gets one line", async () => {
  await withProject({}, async (cwd) => {
    const blocked = await lib(cwd, { license: "GPL-3.0-only" });
    assert.deepEqual(blocked.notes, ['GPL-3.0-only is blocked by the license policy; it can be approved only as unblocked with --reason "<your words, date>".']);
    const unknown = await lib(cwd, { name: "Other", license: "Apache 2.0" });
    assert.deepEqual(unknown.notes, ["Apache 2.0 is not a license the policy knows; write its SPDX id (for example MIT or Apache-2.0)."]);
    assert.deepEqual((await lib(cwd, { name: "Third" })).notes, []);
  });
});

test("record-library refuses unblocked for a license that is not blocked and writes nothing", async () => {
  await withProject({}, async (cwd) => {
    const before = await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8");
    await assert.rejects(lib(cwd, { status: "unblocked", reason: "asked, 2026-12-01" }), (err) => err.code === "RECORD_INPUT" && err.message === "MIT is not blocked by the license policy; record it as approved.");
    assert.equal(await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8"), before);
  });
});

test("record-library without a license reads the license the entry holds", async () => {
  await withProject({}, async (cwd) => {
    await lib(cwd);
    const r = await recordLibrary({ cwd, name: "Radix Primitives", status: "approved" });
    assert.equal(r.class, "allow");
    assert.deepEqual((await libsOf(cwd)).map((l) => [l.license, l.status]), [["MIT", "approved"]]);
    await lib(cwd, { name: "Chart kit", license: "AGPL-3.0-only" });
    await assert.rejects(recordLibrary({ cwd, name: "Chart kit", status: "approved" }), (err) => err.message.startsWith("AGPL-3.0-only is blocked by the license policy"));
  });
});

test("record-library prints no command when a value holds a single quote", async () => {
  await withProject({}, async (cwd) => {
    const r = await lib(cwd, { name: "Bob's kit", status: "approved" });
    assert.equal(r.decision, null);
    assert.deepEqual(r.notes, ["The name, license or reason holds a single quote, so no record-decision command is printed; log the choice by hand with record-decision --rule none."]);
  });
});

test("safe refuses a write that changes ## Libraries while writing another log", () => {
  const before = parseLazuliMd("## Breaks\n\n## Libraries\n\n- Library: A\n  - Status: proposed\n");
  const after = parseLazuliMd("## Breaks\n\n- Rule: PA4\n  - Piece: Home\n  - Status: trying\n\n## Libraries\n\n- Library: A\n  - Status: approved\n");
  const isTarget = (b) => b.rule === "PA4";
  assert.equal(safe(before, after, "breaks", isTarget, () => true), false);
  const kept = parseLazuliMd("## Breaks\n\n- Rule: PA4\n  - Piece: Home\n  - Status: trying\n\n## Libraries\n\n- Library: A\n  - Status: proposed\n");
  assert.equal(safe(before, kept, "breaks", isTarget, () => true), true);
});

test("safe refuses a write that changes ## References or ## Moodboard while writing another log, and a reference write that changes ## Libraries", () => {
  const isLib = (l) => l.name === "A";
  const base = "## Libraries\n\n- Library: A\n  - Status: proposed\n\n## References\n\n- Reference: R\n  - Kind: site\n\n## Moodboard\n\nboards\n";
  const before = parseLazuliMd(base);
  assert.equal(safe(before, parseLazuliMd(base.replace("Kind: site", "Kind: gallery")), "libraries", isLib, () => true), false);
  assert.equal(safe(before, parseLazuliMd(base.replace("\nboards\n", "\nother\n")), "libraries", isLib, () => true), false);
  const isRef = (r) => r.name === "R";
  assert.equal(safe(before, parseLazuliMd(base.replace("Status: proposed", "Status: approved")), "references", isRef, () => true), false);
  assert.equal(safe(before, parseLazuliMd(base.replace("Kind: site", "Kind: gallery")), "references", isRef, () => true), true);
});
