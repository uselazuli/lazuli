import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseHypotheses } from "../src/rules/hypotheses.mjs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { KIT_RULES_DIR, RulesDirNotFoundError, loadKit } from "../src/rules/load.mjs";

const kit = (name) => fileURLToPath(new URL(`./fixtures/kits/${name}`, import.meta.url));

test("parseHypotheses reads the color file", async () => {
  const text = await readFile(new URL("../rules/color/HYPOTHESES.md", import.meta.url), "utf8");
  const map = parseHypotheses(text);
  assert.equal(map.size, 21);
  assert.match(map.get("H9").principle, /PA11/);
  assert.deepEqual(Object.keys(map.get("H1")).sort(), ["id", "limit", "principle", "validate"]);
});

test("parseHypotheses accepts CRLF and BOM", () => {
  const text = "\uFEFF# T\r\n\r\n| ID | P | L | V |\r\n|---|---|---|---|\r\n| H1 | pr1 | l1 | v1 |\r\n| H12 | pr2 | l2 | v2 |\r\n";
  const map = parseHypotheses(text);
  assert.deepEqual([...map.keys()], ["H1", "H12"]);
  assert.equal(map.get("H12").validate, "v2");
});

test("parseHypotheses rejects duplicates", () => {
  const text = "| H3 | a | b | c |\n| H3 | d | e | f |\n";
  assert.throws(() => parseHypotheses(text), /duplicate hypothesis H3/);
});

test("loadKit loads two areas in order", async () => {
  const k = await loadKit({ dirs: [kit("good")] });
  assert.deepEqual(k.areas.map((a) => a.area), ["alpha", "beta"]);
  assert.deepEqual(k.rules.map((r) => r.id).sort(), ["AA1", "BB1"]);
  assert.equal(k.hypotheses.get("alpha").size, 1);
  assert.ok(k.areas[0].dir.endsWith("alpha"));
});

test("loadKit names a folder without manifest", async () => {
  await assert.rejects(loadKit({ dirs: [kit("no-manifest")] }), (e) => {
    assert.match(e.message, /^Invalid rules:/);
    assert.match(e.message, /alpha: missing _area\.yaml/);
    return true;
  });
});

test("loadKit rejects a prefix not in the manifest", async () => {
  await assert.rejects(
    loadKit({ dirs: [kit("wrong-prefix")] }),
    /ZZ1: prefix ZZ is not listed in alpha\/_area\.yaml/,
  );
});

test("loadKit rejects a prefix claimed twice", async () => {
  await assert.rejects(loadKit({ dirs: [kit("prefix-clash")] }), /prefix AA is claimed by alpha and beta/);
});

test("loadKit rejects an unknown hypothesis id", async () => {
  await assert.rejects(
    loadKit({ dirs: [kit("missing-hypothesis")] }),
    /AA1: hypothesis H3 is not in alpha\/HYPOTHESES\.md/,
  );
});

test("loadKit rejects an area defined in two dirs", async () => {
  await assert.rejects(
    loadKit({ dirs: [kit("good"), kit("wrong-prefix")] }),
    /area alpha is defined twice/,
  );
});

test("loadKit loads the real kit", async () => {
  const k = await loadKit({ dirs: [KIT_RULES_DIR] });
  assert.ok(k.areas.some((a) => a.area === "color"));
  assert.equal(k.rules.filter((r) => r.area === "color").length, 36);
  assert.equal(k.hypotheses.get("color").size, 21);
});

const proj = (name) => fileURLToPath(new URL(`./fixtures/project-rules/${name}`, import.meta.url));

test("loadKit names a missing rules folder", async () => {
  const nope = join(tmpdir(), "lazuli-kit-no-such-folder", "nope");
  await assert.rejects(loadKit({ dirs: [nope] }), (e) => {
    assert.equal(e.code, "RULES_DIR_NOT_FOUND");
    assert.ok(e instanceof RulesDirNotFoundError);
    assert.match(e.message, /^Rules folder not found: .*nope$/);
    return true;
  });
});

test("loadKit rejects a flat rules folder", async () => {
  await assert.rejects(loadKit({ dirs: [kit("flat")] }), (e) => {
    assert.match(e.message, /^Invalid rules:/);
    assert.match(e.message, /rule files sit directly in this folder \(PA\.yaml\)/);
    assert.match(e.message, /each area needs its own folder with _area\.yaml/);
    return true;
  });
});

test("loadKit loads project rules as the project area", async () => {
  const k = await loadKit({ dirs: [KIT_RULES_DIR], projectDir: proj("good") });
  const last = k.areas.at(-1);
  assert.equal(last.area, "project");
  assert.equal(last.title, "Learned rules");
  assert.equal(last.order, 1000);
  assert.deepEqual(last.prefixes, ["LR"]);
  assert.deepEqual(last.skills, []);
  assert.equal(last.dir, proj("good"));
  const ids = k.rules.map((r) => r.id);
  assert.ok(ids.includes("LR1") && ids.includes("LR2"));
  assert.deepEqual(k.projectProblems, []);
});

test("loadKit skips bad project rules and names them", async () => {
  const k = await loadKit({ dirs: [kit("good")], projectDir: proj("bad") });
  assert.deepEqual(k.rules.filter((r) => r.area === "project").map((r) => r.id), ["LR3"]);
  assert.equal(k.projectProblems.length, 2);
  assert.ok(k.projectProblems.some((p) => /why is required/.test(p)));
  assert.ok(k.projectProblems.some((p) => /PA9/.test(p)));
});

test("broken project YAML is a project problem", async () => {
  const k = await loadKit({ dirs: [kit("good")], projectDir: proj("broken-yaml") });
  assert.equal(k.projectProblems.length, 1);
  assert.match(k.projectProblems[0], /invalid YAML/);
  assert.ok(!k.areas.some((a) => a.area === "project"));
});

test("a missing projectDir adds nothing", async () => {
  const k = await loadKit({ dirs: [kit("good")], projectDir: join(tmpdir(), "lazuli-no-such-project-rules") });
  assert.ok(!k.areas.some((a) => a.area === "project"));
  assert.deepEqual(k.projectProblems, []);
});

async function withTemp(fn) {
  const dir = await mkdtemp(join(tmpdir(), "lazuli-proj-"));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test("a learned rule cannot be a norm", async () => {
  await withTemp(async (dir) => {
    const good = await readFile(join(proj("good"), "learned.yaml"), "utf8");
    await writeFile(join(dir, "norm.yaml"), good.replace("origin: project", "origin: norm"));
    const k = await loadKit({ dirs: [kit("good")], projectDir: dir });
    assert.equal(k.projectProblems.length, 1);
    assert.match(k.projectProblems[0], /LR1: a learned rule cannot be a norm/);
  });
});

test("a project rule with a kit rule id is a duplicate id", async () => {
  await withTemp(async (dir) => {
    const good = await readFile(join(proj("good"), "learned.yaml"), "utf8");
    await writeFile(join(dir, "dup.yaml"), good.replace("id: LR1", "id: AA1"));
    const k = await loadKit({ dirs: [kit("good")], projectDir: dir });
    assert.equal(k.projectProblems.length, 1);
    assert.match(k.projectProblems[0], /duplicate id AA1/);
    assert.ok(k.rules.some((r) => r.id === "LR2"));
  });
});

test("a project rules path that is a file is a project problem", async () => {
  await withTemp(async (dir) => {
    const file = join(dir, "rules");
    await writeFile(file, "x");
    const k = await loadKit({ dirs: [kit("good")], projectDir: file });
    assert.equal(k.projectProblems.length, 1);
    assert.match(k.projectProblems[0], /not a folder/);
  });
});

test("a kit dirs entry that is a file gives a one-line error", async () => {
  await withTemp(async (dir) => {
    const file = join(dir, "rules");
    await writeFile(file, "x");
    await assert.rejects(loadKit({ dirs: [file] }), (e) => {
      assert.equal(e.code, "RULES_DIR_NOT_FOUND");
      assert.match(e.message, /^Rules path is not a folder: /);
      return true;
    });
  });
});
