// Characterization test: pins the color findings of defects.html at the v0.1
// behavior. Regenerate tests/fixtures/snapshots/defects-findings.json
// (node scripts/snapshot-defects.mjs) only when a plan changes behavior on purpose.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { currentSnapshot } from "../scripts/snapshot-defects.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";
import { QUICK_AREAS } from "./helpers/areas.mjs";

test("defects.html findings match the v0.1 snapshot", { skip: noBrowser }, async () => {
  const file = fileURLToPath(new URL("./fixtures/snapshots/defects-findings.json", import.meta.url));
  const expected = JSON.parse(await fs.readFile(file, "utf8"));
  // The snapshot is color only, so motion and content are not run.
  assert.deepEqual(await currentSnapshot({ browser: await sharedBrowser(), areas: QUICK_AREAS }), expected);
});
