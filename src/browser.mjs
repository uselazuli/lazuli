import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const CHANNELS = ["chrome", "msedge"];
const SETTLE_MS = 300;
const ANIMATION_CAP_MS = 3000;
export const VIEWPORT_HEIGHT = 900;
// Implementation tolerances for the reveal pass, not rule thresholds.
const REVEAL_CAP_MS = 8000;
const REVEAL_STEP_MS = 100;
const REVEAL_IDLE_CAP_MS = 5000;

export class BrowserNotFoundError extends Error {
  constructor(cause) {
    super("Lazuli needs Google Chrome or Microsoft Edge installed.", { cause });
    this.name = "BrowserNotFoundError";
    this.code = "BROWSER_NOT_FOUND";
  }
}

export class FileNotFoundError extends Error {
  constructor(file) {
    super(`File not found: ${file}`);
    this.name = "FileNotFoundError";
    this.code = "FILE_NOT_FOUND";
  }
}

// Page and asset file extensions: a bare "logo.png" is a file name, never the host https://logo.png/.
const PAGE_EXT = /\.(html?|xhtml|svg|php|aspx?|jsp|md|txt|png|ico|jpe?g|webp|gif)$/i;

// "example.com/x" -> https, "localhost:3000" -> http. Anything path-like returns null.
function hostUrl(target) {
  if (/[\s\\]/.test(target) || /^[./~]/.test(target)) return null;
  const first = target.split("/")[0];
  const m = /^([a-z0-9-]+(?:\.[a-z0-9-]+)*)(:\d{1,5})?$/i.exec(first);
  if (!m) return null;
  const host = m[1].toLowerCase();
  const ipv4 = /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
  const local = host === "localhost" || host.endsWith(".localhost") || ipv4;
  if (local) return new URL(`http://${target}`).href;
  if (!host.includes(".") || PAGE_EXT.test(host) || !/\.[a-z]{2,}$/.test(host)) return null;
  return new URL(`https://${target}`).href;
}

export function toUrl(target, cwd = process.cwd()) {
  if (/^(https?|file):\/\//i.test(target)) return target;
  if (!/^[a-zA-Z]:[\\/]/.test(target) && !existsSync(path.resolve(cwd, target))) {
    const url = hostUrl(target);
    if (url) return url;
  }
  // A Windows drive path stays absolute even when running on POSIX.
  if (/^[a-zA-Z]:[\\/]/.test(target) && process.platform !== "win32") {
    return pathToFileURL(path.win32.resolve(target), { windows: true }).href;
  }
  return pathToFileURL(path.resolve(cwd, target)).href;
}

// Resolves the target to a URL and fails fast, without a browser, when a local file is missing.
export function resolveTarget(target, cwd = process.cwd()) {
  const url = toUrl(target, cwd);
  if (url.startsWith("file:")) {
    const file = fileURLToPath(url);
    if (!existsSync(file)) throw new FileNotFoundError(file);
  }
  return url;
}

export async function openBrowser({ launch } = {}) {
  const doLaunch = launch ?? ((channel) => chromium.launch({ channel }));
  let lastError;
  for (const channel of CHANNELS) {
    try {
      return await doLaunch(channel);
    } catch (err) {
      lastError = err; // try the next channel
    }
  }
  throw new BrowserNotFoundError(lastError);
}

// Lazy content (backgrounds, images, scroll reveals) often waits for a real user input and
// then for the element to enter the viewport (lazy-load attributes and page-builder wrappers often work this way).
// Move the mouse, wheel down through the page, return to the top and wait for the downloads.
async function revealLazyContent(page) {
  await page.mouse.move(1, 1);
  const half = VIEWPORT_HEIGHT / 2;
  const end = Date.now() + REVEAL_CAP_MS;
  let stalled = 0;
  while (Date.now() < end && stalled < 3) {
    const { y, max } = await page.evaluate(() => ({
      y: scrollY,
      max: document.documentElement.scrollHeight - innerHeight,
    }));
    if (y >= max - 1) break;
    const before = y;
    await page.mouse.wheel(0, half);
    await page.waitForTimeout(REVEAL_STEP_MS);
    // Three steps without movement: the page does not scroll (an inner scroller, overflow hidden).
    stalled = (await page.evaluate(() => scrollY)) === before ? stalled + 1 : 0;
  }
  await page.evaluate(() => scrollTo({ top: 0, left: 0, behavior: "instant" }));
  // Park the pointer outside the viewport so the top-left element is not measured in :hover.
  await page.mouse.move(-1, -1);
  await page.waitForLoadState("networkidle", { timeout: REVEAL_IDLE_CAP_MS }).catch(() => {});
}

// A DevTools protocol session for the page (Chromium only). The context closing detaches it.
export function cdpSession(page) {
  return page.context().newCDPSession(page);
}

// Callers close the returned page's context via page.context().close().
// opts.height: the viewport height in px, VIEWPORT_HEIGHT when not given.
export async function openTarget(browser, target, width, opts = {}) {
  const context = await browser.newContext({
    viewport: { width, height: opts.height ?? VIEWPORT_HEIGHT },
    // The measurers load the screenshot back into the page as a data: image; a strict CSP would block it.
    bypassCSP: true,
    ...(opts.still === true ? { reducedMotion: "reduce" } : {}),
    // A script-free open (the extreme case pages): no page script runs in any frame of the context.
    ...(opts.noScript === true ? { javaScriptEnabled: false } : {}),
    // A guarded load (map-page), a raw open (motion) and a script-free open block service workers: a request a
    // worker answers never reaches the route.
    ...(opts.navigate || opts.bare === true || opts.noScript === true ? { serviceWorkers: "block" } : {}),
  });
  try {
    // An opt-in navigation guard (map-page, motion): prepare routes the context (and may add init
    // scripts) before any page opens, and navigate replaces the plain goto. Every other command loads the
    // page as before.
    if (opts.prepare) await opts.prepare(context);
    const page = await context.newPage();
    if (opts.navigate) await opts.navigate(page, toUrl(target, opts.cwd));
    else await page.goto(toUrl(target, opts.cwd), { waitUntil: "load" });
    // A raw open (motion) returns at load: no settle, no reveal pass, no wait for animations.
    if (opts.bare === true) return page;
    await page.waitForTimeout(SETTLE_MS);
    await revealLazyContent(page);
    await waitForAnimations(page);
    return page;
  } catch (err) {
    await context.close();
    throw err;
  }
}

// Entrance fades would otherwise be measured half transparent. Wait for running
// finite animations and transitions, capped (an implementation tolerance).
export async function waitForAnimations(page) {
  await page.evaluate(async (cap) => {
    const finite = document.getAnimations().filter((a) => {
      const end = a.effect?.getComputedTiming?.().endTime;
      return a.playState === "running" && Number.isFinite(end);
    });
    await Promise.race([
      Promise.allSettled(finite.map((a) => a.finished)),
      new Promise((r) => setTimeout(r, cap)),
    ]);
  }, ANIMATION_CAP_MS);
}
