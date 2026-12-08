// A form an element's manifest lists under no-script-forms needs no script: add writes neither the element's script
// nor the motion runtime for it and prints no script to load, while the element's other forms keep both.
import "./helpers/home.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { add, formatAdd } from "../src/commands/add.mjs";

const fixtureMd = fileURLToPath(new URL("./fixtures/add/LAZULI.md", import.meta.url));

async function withProject(fn) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli add form "));
  try {
    await fs.writeFile(path.join(cwd, "LAZULI.md"), await fs.readFile(fixtureMd, "utf8"));
    await fn(cwd);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
}

test("add table --form plain writes no script and no runtime and prints no script line", async () => {
  await withProject(async (cwd) => {
    const r = await add({ piece: "table", form: "plain", cwd });
    const dir = path.join(cwd, "lazuli");
    assert.deepEqual(r.written, ["tokens.css", "table.css"].map((f) => path.join(dir, f)));
    assert.deepEqual(r.scripts, []);
    assert.doesNotMatch(formatAdd(r), /Load the scripts/);
    assert.match(r.markup, /data-form="plain"/);
    assert.deepEqual(await fs.readdir(dir).then((f) => f.sort()), ["table.css", "tokens.css"]);
  });
});

test("add table --form sort still writes its script and the runtime", async () => {
  await withProject(async (cwd) => {
    const r = await add({ piece: "table", form: "sort", cwd });
    const dir = path.join(cwd, "lazuli");
    assert.deepEqual(r.written, ["tokens.css", "table.css", "lazuli-motion.js", "table.js"].map((f) => path.join(dir, f)));
    assert.match(formatAdd(r), /Load the scripts in this order: .*lazuli-motion\.js.*table\.js/);
  });
});

// The loader refuses a no-script-forms that is not a list, on an element with no script, or naming a form the element
// does not have; a good one loads and is kept on the element.
const { loadElements } = await import("../src/components/load.mjs");
const sampleDir = fileURLToPath(new URL("./fixtures/components-loader/good/elements", import.meta.url));

async function loadWith(edit) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli no-script-forms "));
  try {
    await fs.cp(sampleDir, dir, { recursive: true });
    const file = path.join(dir, "sample", "element.yaml");
    await fs.writeFile(file, edit(await fs.readFile(file, "utf8")));
    if (!/^script: true$/m.test(await fs.readFile(file, "utf8"))) await fs.rm(path.join(dir, "sample", "sample.js"));
    return await loadElements({ dir });
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}
const withKey = (value) => (text) => text.replace("forms: [solid, quiet]\n", `forms: [solid, quiet]\nno-script-forms: ${value}\n`);

test("no-script-forms: a list of the element's forms loads and is kept", async () => {
  const r = await loadWith(withKey("[quiet]"));
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.elements[0].noScriptForms, ["quiet"]);
});

test("no-script-forms: refused when it is not a list", async () => {
  const r = await loadWith(withKey("quiet"));
  assert.deepEqual(r.problems, ["sample: no-script-forms must be a list of form names"]);
});

test("no-script-forms: refused when the element has no script", async () => {
  const r = await loadWith((t) => withKey("[quiet]")(t).replace("script: true\n", "script: false\n"));
  assert.deepEqual(r.problems, ["sample: no-script-forms names forms with no script, so script must be true"]);
});

test("no-script-forms: refused when a name is not one of the element's forms", async () => {
  const r = await loadWith(withKey("[quiet, loud]"));
  assert.deepEqual(r.problems, ["sample: no-script-forms names loud, which is not one of its forms"]);
});
