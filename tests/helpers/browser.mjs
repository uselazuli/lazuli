import { after } from "node:test";
import { openBrowser } from "../../src/browser.mjs";

// Browser tests need Google Chrome or Microsoft Edge. When neither is present
// (some CI runners), they skip with this message instead of failing.
// `noBrowser` is false when a browser launches, else the skip reason string.
// The browser launched for detection is kept: every test file launches one
// browser in total, shared through sharedBrowser() and closed by a root-level after().
let kept = null;

async function detect() {
  try {
    kept = await openBrowser();
    return false;
  } catch (err) {
    if (err?.code === "BROWSER_NOT_FOUND") {
      return "no Chrome or Edge found, browser tests skipped";
    }
    throw err;
  }
}

export const noBrowser = await detect();

after(async () => {
  if (kept) {
    const browser = kept;
    kept = null;
    await browser.close();
  }
});

export async function sharedBrowser() {
  if (!kept) throw new Error(noBrowser || "the shared test browser is already closed");
  return kept;
}
