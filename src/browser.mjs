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
// Implementation tolerances, not rule thresholds: the scroll is taken as at rest when the position, read every
// REST_STEP_MS, has not changed for REST_QUIET_MS (read from here, not by page timers, which do not run in a
// script-free open; a move too small to change the position read passes for rest); the return to the top is
// repeated for at most TOP_CAP_MS. REST_QUIET_MS is our claim: on a macOS runner a page the open had returned to
// the top was read 12 px down before the measure began; that the move came after the old rest of three equal reads
// 40 ms apart (80 ms) is inferred from the log, not observed.
const REST_STEP_MS = 40;
const REST_QUIET_MS = 500;
const TOP_CAP_MS = 3000;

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

// Every channel starts with software raster and compositing, so every machine draws through one path. Seen on a
// macOS runner: two runs on one page read a gradient's steps and a symbol's edge contrast differently, and those
// readings matched the values Chrome gives when it rasterizes on a GPU, not in software; that the GPU caused the
// difference is inferred, not watched. --disable-gpu and not only --disable-gpu-rasterization: compositing (where
// screenshots come from) and a page's own canvas follow their own switches and would stay on the GPU.
// No --enable-features or --disable-features here: Chrome keeps only the last one, which would drop
// playwright's own list.
export const LAUNCH_ARGS = Object.freeze(["--disable-gpu"]);

export async function openBrowser({ launch } = {}) {
  const doLaunch = launch ?? ((channel, args) => chromium.launch({ channel, args }));
  let lastError;
  for (const channel of CHANNELS) {
    try {
      return await doLaunch(channel, [...LAUNCH_ARGS]);
    } catch (err) {
      lastError = err; // try the next channel
    }
  }
  throw new BrowserNotFoundError(lastError);
}

// Lazy content (backgrounds, images, scroll reveals) often waits for a real user input and
// then for the element to enter the viewport (lazy-load attributes and page-builder wrappers often work this way).
// Pictures and frames marked loading="lazy" are asked for at once instead (the wheel pass stops at REVEAL_CAP_MS on a
// long page and never moves an inner scroller such as a carousel track), before the pass and again after it for any
// the pass added. Move the mouse, wheel down through the page, return to the top and wait for the downloads and for
// every picture to be decoded, both within REVEAL_IDLE_CAP_MS: a picture still missing then is measured as drawn.
// The cap on this wait is unchanged; a page whose lazy pictures were never fetched before may now use all of it.
// A wheel never
// asks for more than the room left below: past the end, macOS answers with an elastic bounce that can carry
// the page off the top again after the return. Returns whether the page wheeled and whether it was brought back
// to the top.
async function revealLazyContent(page) {
  await loadEagerly(page);
  await page.mouse.move(1, 1);
  const half = VIEWPORT_HEIGHT / 2;
  const end = Date.now() + REVEAL_CAP_MS;
  let stalled = 0;
  let wheeled = false;
  while (Date.now() < end && stalled < 3) {
    const { y, max } = await page.evaluate(() => ({
      y: scrollY,
      max: document.documentElement.scrollHeight - innerHeight,
    }));
    if (y >= max - 1) break;
    const before = y;
    await page.mouse.wheel(0, Math.min(half, max - y));
    wheeled = true;
    await page.waitForTimeout(REVEAL_STEP_MS);
    // Three steps without movement: the page does not scroll (an inner scroller, overflow hidden).
    stalled = (await page.evaluate(() => scrollY)) === before ? stalled + 1 : 0;
  }
  let atTop = true;
  if (wheeled) atTop = await backToTop(page);
  else await page.evaluate(() => scrollTo({ top: 0, left: 0, behavior: "instant" }));
  // Park the pointer outside the viewport so the top-left element is not measured in :hover.
  await page.mouse.move(-1, -1);
  await loadEagerly(page);
  await Promise.all([
    page.waitForLoadState("networkidle", { timeout: REVEAL_IDLE_CAP_MS }).catch(() => {}),
    picturesDecoded(page, REVEAL_IDLE_CAP_MS),
  ]);
  return { wheeled, atTop };
}

const loadEagerly = (page) =>
  page.evaluate(() => {
    for (const el of document.querySelectorAll("img, iframe")) if (el.loading === "lazy") el.loading = "eager";
  });

// Waits until every picture of the page is loaded and decoded (or has failed), for at most ms. The cap is kept here,
// not by a page timer, which does not run in a script-free open.
async function picturesDecoded(page, ms) {
  const read = page.evaluate(() => Promise.all([...document.images].map((img) => img.decode().catch(() => {}))));
  read.catch(() => {}); // a read the cap leaves behind ends with the page
  let timer;
  try {
    await Promise.race([read, new Promise((resolve) => { timer = setTimeout(resolve, ms); })]);
  } finally {
    clearTimeout(timer);
  }
}

// The pages openTarget could not bring back to the top after the reveal pass: they are measured where they are.
const offTopPages = new WeakSet();
export const offTop = (page) => offTopPages.has(page);
export const OFF_TOP_NOTE = "The page did not come back to the top after the scroll that loads lazy content; it was measured where it was.";

const scrollPos = (page) => page.evaluate(() => [scrollX, scrollY]);

// The scroll position once it has stopped changing for REST_QUIET_MS (quiet: true), or where it was at end, a
// Date.now() time (quiet: false).
async function scrollAtRest(page, end) {
  let pos = await scrollPos(page);
  let since = Date.now();
  while (Date.now() - since < REST_QUIET_MS) {
    if (Date.now() >= end) return { pos, quiet: false };
    await page.waitForTimeout(REST_STEP_MS);
    const now = await scrollPos(page);
    if (now[0] !== pos[0] || now[1] !== pos[1]) since = Date.now();
    pos = now;
  }
  return { pos, quiet: true };
}

// Back to the top after wheel scrolling: a scroll still moving when the page is sent to the top (an animated
// wheel still running, a smooth scroller's easing, an elastic bounce) can carry it off the top again, so the return
// is repeated until the position read stays at the top, for at most TOP_CAP_MS. Returns false when it did not.
export async function backToTop(page) {
  const end = Date.now() + TOP_CAP_MS;
  do {
    await page.evaluate(() => scrollTo({ top: 0, left: 0, behavior: "instant" }));
    const { pos, quiet } = await scrollAtRest(page, end);
    if (quiet && pos[0] === 0 && pos[1] === 0) return true;
  } while (Date.now() < end);
  return false;
}

// A DevTools protocol session for the page (Chromium only). The context closing detaches it.
export function cdpSession(page) {
  return page.context().newCDPSession(page);
}

// A page read cut off because the page navigated itself (a meta refresh, a script redirect).
export const navigatedAway = (err) => /Execution context was destroyed|because of a navigation/.test(err?.message ?? "");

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
    const settle = async () => {
      await page.waitForTimeout(SETTLE_MS);
      const reveal = await revealLazyContent(page);
      await waitForAnimations(page);
      // The networkidle and animation waits come after the return to the top: a page the reveal pass wheeled is
      // read again at the end, and sent back (or marked) if it moved in that time.
      let atTop = reveal.atTop;
      if (reveal.wheeled && atTop) {
        const [x, y] = await scrollPos(page);
        if (x !== 0 || y !== 0) atTop = await backToTop(page);
      }
      return atTop;
    };
    let atTop;
    try {
      atTop = await settle();
    } catch (err) {
      // A page that navigates itself while it settles is settled again once its new document has loaded.
      if (!navigatedAway(err)) throw err;
      await page.waitForLoadState("load");
      atTop = await settle();
    }
    if (!atTop) offTopPages.add(page);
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
