import { readFileSync } from "node:fs";
import { backToTop, cdpSession, toUrl } from "../browser.mjs";
import { flowStopUrl, hasStopWord, isLocalTarget } from "../project/tasks.mjs";
import { restOff, restOn } from "./at-rest.mjs";
import { bounded } from "./states.mjs";

// The motion recorder: one raw open of the target (no settle, no reveal, no animation wait) with the
// motion probe installed before any page script, a load window, a few safe scripted steps and, in a
// frames pass, frame capture. It never touches the page a measurer is given: it opens its own through
// ctx.openPage and closes it. On a page that is not local it only hovers, focuses and scrolls; a click
// runs only on a local page, only on a vetted disclosure control, through clickVetted (the one place that
// clicks). After load every main-frame navigation is aborted and counted, dialogs are dismissed and new
// windows closed, on every host.

// Definitions, not cutoffs, fixed before any page was read.
// The longest load window, longer than the 5 s of WCAG 2.2.2.
export const LOAD_WINDOW_MS = 7000;
// A load window ends early when no animation has run (and, in a frames pass, no frame differing from the
// previous one has come) for this long.
export const QUIET_MS = 1500;
// The longest window after a scripted step, and the quiet that ends it early.
export const STEP_WINDOW_MS = 1000;
export const STEP_QUIET_MS = 300;
// The first-view actions a pass hovers, focuses and (local, disclosure controls only) clicks.
export const MAX_STEP_TARGETS = 3;
// Frames are captured at this share of the viewport size.
export const FRAME_SCALE = 0.5;
// Frame analysis (in-page/frames.js). A channel difference of PIXEL_NOISE levels or less is no change.
export const PIXEL_NOISE = 2;
// Moving content is read on square cells of CELL_PX frame px.
export const CELL_PX = 16;
// A cell moves when it changes in at least MIN_MOVING_SECONDS distinct whole seconds over more than the
// moving rule's maxMovingMs, so one late image is not motion.
export const MIN_MOVING_SECONDS = 3;
// Neighbor runs of a gradient at most BAND_LEVELS levels apart per channel are bands; a larger step is a
// content edge.
export const BAND_LEVELS = 3;
// Measurement constant, not a cutoff: frames from the start of a scripted scroll step to SCROLL_SETTLE_MS
// after its end are not read for flashes (moving content shows opposing changes that are not a flash).
export const SCROLL_SETTLE_MS = 500;
// Measurement constant, not a cutoff: the flash reading looks for content moved by up to MAX_SHIFT_PX frame
// px between two captured frames (96 CSS px at FRAME_SCALE), so a ticker or a sliding carousel is read as
// movement, not as flashing. The reach per second scales with the capture rate (2880 CSS px a second at 30
// frames a second, 960 at 10); faster movement is not read as movement.
export const MAX_SHIFT_PX = 48;
// Filmstrip tiles: the last frame at or before each of these offsets from the phase start.
export const FILM_OFFSETS_MS = [0, 100, 200, 400, 800, 1600];
// Layout shift session window: shifts less than SHIFT_GAP_MS apart, at most SHIFT_WINDOW_MS in total, as the
// web.dev "Cumulative Layout Shift (CLS)" page defines it (https://web.dev/articles/cls).
export const SHIFT_GAP_MS = 1000;
export const SHIFT_WINDOW_MS = 5000;
// Properties that move an element (MOVE_PROPS) and properties that lay the page out again (LAYOUT_PROPS).
export const MOVE_PROPS = [
  "transform", "translate", "scale", "rotate", "top", "left", "right", "bottom",
  "inset", "inset-block", "inset-inline", "inset-block-start", "inset-block-end", "inset-inline-start", "inset-inline-end",
  "offset-distance",
];
export const LAYOUT_PROPS = [
  "width", "height", "min-width", "min-height", "max-width", "max-height",
  "inline-size", "block-size", "min-inline-size", "min-block-size", "max-inline-size", "max-block-size",
  "top", "left", "right", "bottom", "inset-block-start", "inset-block-end", "inset-inline-start", "inset-inline-end",
  "margin-top", "margin-right", "margin-bottom", "margin-left",
  "margin-block-start", "margin-block-end", "margin-inline-start", "margin-inline-end",
  "padding-top", "padding-right", "padding-bottom", "padding-left",
  "padding-block-start", "padding-block-end", "padding-inline-start", "padding-inline-end",
  "border-top-width", "border-right-width", "border-bottom-width", "border-left-width",
  "border-block-start-width", "border-block-end-width", "border-inline-start-width", "border-inline-end-width",
  "font-size", "line-height", "letter-spacing", "flex-basis", "grid-template-columns", "grid-template-rows",
];
// Sampling limits, noted when they cut.
export const MAX_ANIMATIONS = 200;
export const MAX_FRAMES = 900;
export const MAX_GRADIENTS = 8;
// Measurement tolerance, not a cutoff (about three frames at 60 Hz): a timed reading within it of a rule's
// cutoff is not judged; the evaluator gives no finding and a note names the reading, this tolerance and
// the cutoff.
export const TIMING_TOLERANCE_MS = 50;
// Cap, not a cutoff: one pass, open to close.
export const PASS_CAP_MS = 30000;
// Cap, not a cutoff: frame decoding, analysis and filmstrip composition of a frames pass together.
export const ANALYSIS_CAP_MS = 30000;
// Cap, not a cutoff: the whole motion measure, every pass and the analysis together,
// so three pass caps and the analysis cap never add up past it; what it stops is noted as not checked.
export const MOTION_CAP_MS = 90000;
// Whole words of an accessible name that make an action a control that may pause moving content (WCAG 2.2.2).
export const PAUSE_WORDS = ["pause", "pausar", "stop", "parar", "pare", "hide", "ocultar", "esconder"];
// The capture method, chosen once by a probe (a 10 Hz black and white toggle): the screencast saw
// every toggle, so back-to-back screenshots are not used.
export const CAPTURE_METHOD = "screencast";

// Implementation intervals and caps, not rule cutoffs: how often a window is polled, and how long a
// DevTools call or a cleanup step may take.
const POLL_MS = 50;
const CDP_CAP_MS = 5000;
const CLEANUP_CAP_MS = 5000;
// Two boxes within this many px are the same box (the vetted action against the live element).
const BOX_PX = 1;
// The snapshot grid of a frames pass, in CSS px: half a frame cell (CELL_PX / FRAME_SCALE / 2), so the
// center of any box of whole cells falls on a grid point. Derived from the definitions above.
const SNAPSHOT_PX = CELL_PX / FRAME_SCALE / 2;

const probeSource = readFileSync(new URL("./in-page/motion-probe.js", import.meta.url), "utf8");
const composition = readFileSync(new URL("./in-page/composition.js", import.meta.url), "utf8");

// The init script: the probe wrapped as an immediately called function with its limits.
export function motionProbeScript() {
  return `(${probeSource})(${JSON.stringify({ maxAnimations: MAX_ANIMATIONS, moveProps: MOVE_PROPS })})`;
}

const read = (page, opts) => page.evaluate(`(${composition})(${JSON.stringify(opts)})`);
const readActions = (page) => read(page, { read: "actions", keepPinned: true, disclosure: true });
const readMotion = (page, from, snapshot = null) => read(page, { read: "motion", keepPinned: true, from, maxGradients: MAX_GRADIENTS, snapshot });

const NOT_LOCAL = "The page is not local: it was hovered, focused and scrolled; nothing was clicked.";
const NOT_LOCAL_UNSCROLLED = "The page is not local: it was hovered and focused; nothing was clicked.";

const STEP_KINDS = new Set(["link", "button", "other"]);

// The steps of a pass: for each of the first MAX_STEP_TARGETS first-view links, buttons and other
// controls that do not submit a form, a hover and a focus step and, only on a local page, a click step
// for a disclosure control (not a link, outside any form, with no stop word in its name); then one
// scroll step. Pure.
export function planSteps(actions, { local }) {
  const targets = (actions ?? []).filter((a) => a.firstView === true && STEP_KINDS.has(a.kind) && a.submits !== true).slice(0, MAX_STEP_TARGETS);
  const steps = [];
  const next = () => `s${steps.length + 1}`;
  for (const a of targets) {
    const base = { selector: a.selector, name: a.name ?? "", box: a.box };
    steps.push({ id: next(), kind: "hover", ...base });
    steps.push({ id: next(), kind: "focus", ...base });
    if (local === true && a.kind !== "link" && a.form === null && a.disclosure === true && !hasStopWord(a.name ?? "")) {
      steps.push({ id: next(), kind: "click", ...base });
    }
  }
  steps.push({ id: next(), kind: "scroll", selector: "html", name: "" });
  return steps;
}

// The navigation abort of a pass, installed in prepare (before the page opens) at context level and armed
// at load. Until it is armed the page loads as it would (its own redirects included); then every
// main-frame navigation of the page is aborted and counted, and a window the page opens is never loaded
// (closed, counted once). Requests that are not navigations, and iframe navigations, go on through
// route.fallback() to any route registered before it.
// Real sites are read only: on a page that is not local (the target, or where the page is now), every
// request whose method is not GET, HEAD or OPTIONS is aborted and counted (sent), from any frame and of
// any type (navigation, iframe navigation, fetch, XHR, beacon, form), from the first request on; so is
// every request whose address has a stop word (flowStopUrl: a logout, delete, unsubscribe or
// checkout link fired by a hover, an image ping or an iframe; counted as stops), except the load the
// person asked for (the target's main-frame navigations before arming). Every WebSocket of such a
// page is closed before it connects (live, counted apart); on a local page sockets connect as they would.
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
function navigationAbort(startUrl) {
  const state = { page: null, armed: false, blocked: 0, windows: 0, sent: 0, stops: 0, live: 0 };
  const local = () => {
    if (!isLocalTarget(startUrl)) return false;
    const now = state.page ? state.page.url() : "about:blank";
    return now === "about:blank" || isLocalTarget(now);
  };
  const install = async (context) => {
    context.on("page", (p) => {
      if (state.page === null) {
        state.page = p;
        p.on("dialog", (d) => d.dismiss().catch(() => {}));
        p.once("load", () => {
          state.armed = true;
        });
        return;
      }
      state.windows += 1;
      p.close().catch(() => {});
    });
    // context.route never sees a WebSocket. Never connectToServer on a page that is not local.
    await context.routeWebSocket(() => true, (ws) => {
      if (local()) {
        ws.connectToServer();
        return;
      }
      state.live += 1;
      ws.close();
    });
    await context.route("**/*", (route) => {
      const req = route.request();
      let frame = null;
      try {
        frame = req.frame();
      } catch {
        // A navigation whose frame does not exist yet (a window the page opens): fail closed.
        frame = null;
      }
      if (!local()) {
        if (!SAFE_METHODS.has(req.method())) {
          state.sent += 1;
          return route.abort("aborted");
        }
        // The load the person asked for (the target and its redirects, before the guard is armed) is never
        // stopped for its address; the recorder then runs no step on a checkout or payment page.
        const asked = !state.armed && req.isNavigationRequest() && !!frame && frame.parentFrame() === null && frame.page() === state.page;
        if (!asked && flowStopUrl(req.url())) {
          state.stops += 1;
          return route.abort("aborted");
        }
      }
      if (!req.isNavigationRequest()) return route.fallback();
      if (frame && frame.parentFrame() !== null) return route.fallback();
      // "aborted" leaves the page on its document; a plain abort commits the browser's error page.
      if (!frame || frame.page() !== state.page) return route.abort("aborted");
      if (!state.armed) return route.fallback();
      state.blocked += 1;
      return route.abort("aborted");
    });
  };
  return { state, install, arm: () => (state.armed = true) };
}

// The live element of a vetted action: the one element matching its selector whose box is the box read.
function findVetted([selector, box, near]) {
  const close = (a, b) => Math.abs(a - b) <= near;
  let list = [];
  try {
    list = [...document.querySelectorAll(selector)];
  } catch {
    return null;
  }
  const hits = list.filter((el) => {
    const r = el.getBoundingClientRect();
    return close(r.left + scrollX, box.x) && close(r.top + scrollY, box.y) && close(r.width, box.w) && close(r.height, box.h);
  });
  return hits.length === 1 ? hits[0] : null;
}

// The vetted element as a handle (findVetted, run once), or null and a note naming the skipped step.
async function vettedHandle(page, step, notes) {
  const handle = await page.evaluateHandle(findVetted, [step.selector, step.box, BOX_PX]);
  const el = handle.asElement();
  if (el) return el;
  await handle.dispose();
  notes.push(`The ${step.kind} on "${step.name}" (${step.selector}) was skipped: it was not found where it was read.`);
  return null;
}

// Run on the vetted element itself: its center in viewport coordinates, or why it cannot be acted on.
// With click, also checks that it is still a disclosure control outside any form and link, and that the
// element at its center is it or inside it.
function pointOf(el, click) {
  const r = el.getBoundingClientRect();
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  if (!(x >= 0 && y >= 0 && x < innerWidth && y < innerHeight)) return { why: "its center is outside the screen" };
  if (click) {
    const popup = el.getAttribute("aria-haspopup");
    const disclosure =
      el.tagName === "SUMMARY" || el.hasAttribute("aria-expanded") || el.hasAttribute("aria-controls") || (popup !== null && popup !== "false") || el.getAttribute("role") === "tab";
    if (!disclosure) return { why: "it is not a disclosure control" };
    if (el.form || el.closest("form")) return { why: "it is inside a form" };
    if (el.closest("a[href]")) return { why: "it is inside a link" };
    const hit = document.elementFromPoint(x, y);
    if (!hit || !(hit === el || el.contains(hit))) return { why: "another element is on top of it" };
  }
  return { x, y };
}

const sameBox = (a, b) => !!a && !!b && ["x", "y", "w", "h"].every((k) => Math.abs(a[k] - b[k]) <= BOX_PX);

// The one place the recorder clicks: a local page, the vetted action read again with the same selector,
// name and box (a disclosure control, not a link, outside any form, no stop word), and the element at its
// center is it or inside it. Returns the step's start time, or null and a note when the click is skipped.
async function clickVetted(page, step, mark, notes, live) {
  const skip = (why) => {
    notes.push(`The click on "${step.name}" (${step.selector}) was skipped: ${why}.`);
    return null;
  };
  if (!isLocalTarget(page.url())) return skip("the page is no longer local");
  if (hasStopWord(step.name)) return skip("its name has a stop word");
  const { actions } = await readActions(page);
  const same = actions.filter((a) => a.selector === step.selector && a.name === step.name && sameBox(a.box, step.box));
  if (same.length !== 1) return skip("it was not found again with the same name and box");
  const a = same[0];
  if (a.kind === "link" || a.form !== null || a.submits !== false || a.disclosure !== true) return skip("it is not a disclosure control outside a form");
  const el = await vettedHandle(page, step, notes);
  if (!el) return null;
  try {
    const point = await el.evaluate(pointOf, true);
    if (point.why) return skip(point.why);
    // Residual: check and click are separate round trips, so on a page that animates another element can
    // slide under the point in between (local pages and disclosure controls only).
    const startMs = await mark(el);
    // A pass past its cap never clicks, even with this click already in flight.
    if (live.cancelled) throw new Error("the recording was stopped");
    await page.mouse.click(point.x, point.y);
    return startMs;
  } finally {
    await el.dispose().catch(() => {});
  }
}

// After a wheel: the page time scrollY stopped changing (two animation frames in a row with the same value
// after it moved), or the step's start when the page cannot scroll; at most STEP_WINDOW_MS after the start.
function scrollEnd([y0, start, maxMs]) {
  return new Promise((resolve) => {
    if (document.documentElement.scrollHeight <= innerHeight) {
      resolve(start);
      return;
    }
    let last = y0;
    let lastChange = start;
    let moved = false;
    const tick = () => {
      const now = performance.now();
      if (scrollY !== last) {
        last = scrollY;
        lastChange = now;
        moved = true;
      } else if (moved) {
        resolve(lastChange);
        return;
      }
      if (now - start >= maxMs) {
        resolve(lastChange);
        return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

// The wheel of a scroll step, in px: the viewport height, cut to the room left below when the page scrolls, so
// the wheel never pushes past the end (macOS answers that with an elastic bounce, motion the page never made).
// On a page that does not scroll, the full wheel when the root or the body clips its overflow (a page that moves
// its content itself; a clipped root does not bounce, our claim, not seen on macOS) or a scroller under the pointer
// can take it. Else 0 here: wheelFor decides for a page that listens for the wheel.
function wheelOf([x, y, height]) {
  const root = document.documentElement;
  if (root.scrollHeight > innerHeight) return Math.max(0, Math.min(height, root.scrollHeight - innerHeight - scrollY));
  const clips = (el) => el && ["hidden", "clip"].includes(getComputedStyle(el).overflowY);
  if (clips(root) || clips(document.body)) return height;
  for (let el = document.elementFromPoint(x, y); el && el !== root; el = el.parentElement) {
    const overflow = getComputedStyle(el).overflowY;
    if ((overflow === "auto" || overflow === "scroll" || overflow === "overlay") && el.scrollHeight > el.clientHeight) return height;
  }
  return 0;
}

const WHEEL_EVENTS = new Set(["wheel", "mousewheel", "DOMMouseScroll"]);

// Whether the page listens for the wheel anywhere (on the window, or the document and any element in it): a
// script that moves the page on the wheel. Read through DevTools, so the page is not changed.
async function listensToWheel(page) {
  const client = await cdpSession(page);
  try {
    for (const [expression, depth] of [["window", 0], ["document", -1]]) {
      const { result } = await client.send("Runtime.evaluate", { expression });
      const { listeners } = await client.send("DOMDebugger.getEventListeners", { objectId: result.objectId, depth, pierce: true });
      if (listeners.some((l) => WHEEL_EVENTS.has(l.type))) return true;
    }
    return false;
  } finally {
    await client.detach().catch(() => {});
  }
}

// The scroll step's wheel: { px, rootScrolls }. wheelOf's wheel when it finds something to take it; else, on a
// page that listens for the wheel (its own scroll), the full wheel with rootScrolls false: the root cannot take it
// (it does not scroll, or is at its end) and does not clip, so the system's elastic overscroll may show after it.
async function wheelFor(page, width, height) {
  const px = await page.evaluate(wheelOf, [width / 2, height / 2, height]);
  if (px > 0) return { px, rootScrolls: true };
  return (await listensToWheel(page)) ? { px: height, rootScrolls: false } : { px: 0, rootScrolls: true };
}

const OVERSCROLL_NOTE = "The page listens for the wheel but its root could not take it, so the full wheel went to the page: motion read after the wheel may include the system's elastic overscroll.";

// The handle a hover vetted, kept for the focus step on the same action: a hover that moves the element
// (a lift) leaves it off its read box, and focus needs no pointer. Clicks always vet
// again by the box.
const heldKey = (step) => JSON.stringify([step.selector, step.name, step.box]);

// Hover: the pointer over the vetted element's center. Focus: element.focus() on the same element (no key
// event), through the handle its hover vetted when there is one. Scroll: one wheel of the page's viewport height from
// the viewport center (wheelFor), none when nothing can take it (step.wheelPx says which); step.scrollEndMs is
// when scrollY stopped changing. Returns the start time, or null.
async function runStep(page, step, mark, notes, live, held) {
  if (step.kind === "click") return clickVetted(page, step, mark, notes, live);
  if (step.kind === "scroll") {
    const { width, height } = page.viewportSize();
    const y0 = await page.evaluate(() => scrollY);
    const wheel = await wheelFor(page, width, height);
    step.wheelPx = wheel.px;
    step.rootScrolls = wheel.rootScrolls;
    const startMs = await mark();
    await page.mouse.move(width / 2, height / 2);
    if (step.wheelPx > 0) await page.mouse.wheel(0, step.wheelPx);
    step.scrollEndMs = await page.evaluate(scrollEnd, [y0, startMs, STEP_WINDOW_MS]);
    return startMs;
  }
  if (step.kind === "hover") {
    const el = await vettedHandle(page, step, notes);
    if (!el) return null;
    const point = await el.evaluate(pointOf, false);
    if (point.why) {
      await el.dispose().catch(() => {});
      notes.push(`The hover on "${step.name}" (${step.selector}) was skipped: ${point.why}.`);
      return null;
    }
    held.set(heldKey(step), el);
    const startMs = await mark(el);
    await page.mouse.move(point.x, point.y);
    return startMs;
  }
  const kept = held.get(heldKey(step));
  held.delete(heldKey(step));
  const el = kept && (await kept.evaluate((e) => e.isConnected).catch(() => false)) ? kept : await vettedHandle(page, step, notes);
  if (kept && el !== kept) await kept.dispose().catch(() => {});
  if (!el) return null;
  step.handle = el;
  const startMs = await mark(el);
  await el.evaluate((e) => e.focus({ preventScroll: true }));
  return startMs;
}

// After a step: the pointer parks off the page, a focused element is blurred, and two animation frames
// pass so a reverse transition is recorded under this step.
async function releaseStep(page, step) {
  if (step.kind === "hover" || step.kind === "scroll" || step.kind === "click") await page.mouse.move(-1, -1);
  if (step.handle) {
    await step.handle.evaluate((e) => e.blur()).catch(() => {});
    await step.handle.dispose().catch(() => {});
    delete step.handle;
  }
  await page.evaluate(() => new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
    setTimeout(resolve, 100);
  }));
}

const poll = (page) => page.evaluate(() => [performance.now(), window.__lazuliMotion.running()]);

// Waits from start (page ms) until maxMs has passed, or until nothing has run (no running animation and,
// with a capture, no differing frame) for quietMs. Returns the page time it ended at.
async function windowFrom(page, start, { maxMs, quietMs, capture }) {
  let lastActive = start;
  for (;;) {
    const [t, running] = await poll(page);
    if (running > 0) lastActive = t;
    const change = capture ? capture.lastChange() : null;
    const quietSince = Math.max(lastActive, change ?? -Infinity);
    if (t - start >= maxMs) return t;
    if (quietMs !== null && t - quietSince >= quietMs) return t;
    await page.waitForTimeout(POLL_MS);
  }
}

// Frame capture through the DevTools screencast (PNG at FRAME_SCALE, every frame acked). t is the frame's
// time on the page's timeline (its wall time minus the page's timeOrigin); at most MAX_FRAMES are kept.
// lastChange() is the time of the last frame whose PNG bytes differ from the previous frame's. stop() gives
// { method, frames, cut, seen }: seen counts every frame that came, kept or not.
export async function startFrames(page) {
  const client = await cdpSession(page);
  const timeOrigin = await page.evaluate(() => performance.timeOrigin);
  const { width, height } = page.viewportSize();
  const frames = [];
  let cut = false;
  let seen = 0;
  let open = true;
  let previous = null;
  let lastChange = null;
  client.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    client.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
    if (!open) return;
    seen += 1;
    const png = Buffer.from(data, "base64");
    // metadata.timestamp is the frame's wall time in seconds since the epoch.
    const wall = typeof metadata?.timestamp === "number" ? metadata.timestamp * 1000 : Date.now();
    const t = Math.round(wall - timeOrigin);
    if (previous === null || !png.equals(previous)) lastChange = t;
    previous = png;
    if (frames.length >= MAX_FRAMES) {
      cut = true;
      return;
    }
    frames.push({ t, png });
  });
  await bounded(
    client.send("Page.startScreencast", { format: "png", maxWidth: Math.round(width * FRAME_SCALE), maxHeight: Math.round(height * FRAME_SCALE), everyNthFrame: 1 }),
    CDP_CAP_MS,
    "Page.startScreencast",
  );
  let stopped = null;
  return {
    lastChange: () => lastChange,
    stop() {
      stopped ??= (async () => {
        await bounded(client.send("Page.stopScreencast"), CDP_CAP_MS, "Page.stopScreencast").catch(() => {});
        open = false;
        await client.detach().catch(() => {});
        return { method: CAPTURE_METHOD, frames, cut, seen };
      })();
      return stopped;
    },
  };
}

const plural = (n, one, many) => (n === 1 ? one : many);

async function record(ctx, o) {
  const { guard, live } = o;
  const notes = [];
  const page = await ctx.openPage({ bare: true, still: o.reduced, prepare: o.prepare });
  guard.arm();
  const info = await page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0];
    return { loadMs: nav && nav.loadEventStart > 0 ? nav.loadEventStart : performance.now(), probe: typeof window.__lazuliMotion === "object" && window.__lazuliMotion !== null };
  });
  if (!info.probe) throw new Error("the motion probe did not run on the page");
  const loadMs = info.loadMs;
  if (o.frames) live.capture = await startFrames(page);

  const ended = await windowFrom(page, loadMs, { maxMs: LOAD_WINDOW_MS, quietMs: o.fullWindow ? null : QUIET_MS, capture: live.capture });
  const windowMs = Math.round(ended - loadMs);
  const targets = [];
  const first = await readMotion(page, 0);
  targets.push(...first.targets);
  notes.push(...first.notes.filter((n) => !n.includes("gradients on the screen")));

  // Local is read from where the page ended after load (a local start may redirect to a hosted page).
  const url = page.url();
  const local = isLocalTarget(url);
  const { actions } = await readActions(page);
  let planned = [];
  if (o.steps) {
    if (!local && flowStopUrl(url)) {
      notes.push("The page ended on a checkout or payment address of a site that is not local; no step was run.");
    } else {
      planned = planSteps(actions, { local });
      if (!local) notes.push(NOT_LOCAL);
    }
  }
  const steps = [];
  let lastEnd = ended;
  const held = new Map();
  try {
    for (const step of planned) {
      // A pass past its cap runs no further step (no click after the pass has rejected).
      if (live.cancelled) throw new Error("the recording was stopped");
      // el: the vetted element a hover, focus or click acts on, so each record says whether it runs on it.
      const mark = (el = null) => page.evaluate(([label, on]) => window.__lazuliMotion.mark(label, on), [`${step.kind} ${step.id}`, el]);
      const startMs = await runStep(page, step, mark, notes, live, held);
      if (startMs === null) continue;
      await windowFrom(page, startMs, { maxMs: STEP_WINDOW_MS, quietMs: STEP_QUIET_MS, capture: live.capture });
      await releaseStep(page, step);
      const endMs = await page.evaluate(() => performance.now());
      lastEnd = endMs;
      steps.push({
        id: step.id, kind: step.kind, selector: step.selector, name: step.name, startMs: Math.round(startMs), endMs: Math.round(endMs),
        ...(step.kind === "scroll" ? { scrollEndMs: Math.round(step.scrollEndMs), wheelPx: step.wheelPx, ...(step.rootScrolls ? {} : { rootScrolls: false }) } : {}),
      });
      targets.push(...(await readMotion(page, targets.length)).targets);
    }
  } finally {
    for (const h of held.values()) await h.dispose().catch(() => {});
  }
  // A page with nothing to scroll got no wheel: the note says so.
  if (steps.some((st) => st.kind === "scroll" && st.wheelPx === 0)) {
    const at = notes.indexOf(NOT_LOCAL);
    if (at >= 0) notes[at] = NOT_LOCAL_UNSCROLLED;
    notes.push("The page had nothing to scroll, so no wheel was sent.");
  }
  if (steps.some((st) => st.kind === "scroll" && st.rootScrolls === false)) notes.push(OVERSCROLL_NOTE);
  // Shift sources or late animations recorded after the last read.
  targets.push(...(await readMotion(page, targets.length)).targets);

  let frames = null;
  if (live.capture) {
    frames = await live.capture.stop();
    live.capture = null;
  }
  // A frames pass reads the page as the load window left it: back at the top, with the
  // capture stopped. The snapshot first (endless motion still running), then the gradients at rest.
  let snapshot = null;
  let gradientShots = null;
  if (o.snapshot || o.gradients) {
    // At rest at the top: a scroll still moving would shift what the snapshot and the clips read.
    if (!(await backToTop(page))) {
      const read = [o.gradients ? "the gradients" : null, o.snapshot ? "the snapshot" : null].filter(Boolean);
      notes.push(`The page did not stay at the top before ${read.join(" and ")} ${read.length > 1 ? "were" : "was"} read; ${read.length > 1 ? "they were" : "it was"} read where the page was.`);
    }
    await page.evaluate(() => new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
      setTimeout(resolve, 100);
    }));
  }
  if (o.snapshot) {
    const read = await readMotion(page, 0, SNAPSHOT_PX);
    snapshot = { targets: read.targets, points: read.points, media: read.media };
  }
  if (o.gradients) gradientShots = await shootGradients(page);
  const data = await page.evaluate(() => {
    const m = window.__lazuliMotion;
    return { animations: m.animations, longFrames: m.longFrames, longFrameApi: m.longFrameApi, shifts: m.shifts, timeOrigin: m.timeOrigin, cut: m.cut };
  });
  if (data.cut > 0) notes.push(`The first ${MAX_ANIMATIONS} animations were recorded; ${data.cut} later ${plural(data.cut, "one was", "ones were")} not read.`);
  if (guard.state.sent > 0) notes.push(`${guard.state.sent} ${plural(guard.state.sent, "request that would send data was", "requests that would send data were")} blocked.`);
  if (guard.state.stops > 0) notes.push(`${guard.state.stops} ${plural(guard.state.stops, "request to an address like cart, checkout or logout was", "requests to addresses like cart, checkout or logout were")} blocked.`);
  if (guard.state.live > 0) notes.push(`${guard.state.live} ${plural(guard.state.live, "live connection was", "live connections were")} blocked.`);
  if (guard.state.windows > 0) notes.push(`${guard.state.windows} ${plural(guard.state.windows, "window", "windows")} the page opened ${plural(guard.state.windows, "was", "were")} closed unloaded.`);
  notes.push(`Recording ended ${Math.round(lastEnd - loadMs)} ms after load; motion that starts later was not read.`);
  return {
    url: page.url(),
    local,
    timeOrigin: data.timeOrigin,
    loadMs: Math.round(loadMs),
    windowMs,
    endedEarly: windowMs < LOAD_WINDOW_MS,
    steps,
    actions,
    animations: data.animations,
    targets,
    longFrames: data.longFrames,
    longFrameApi: data.longFrameApi,
    shifts: data.shifts,
    frames,
    snapshot,
    gradientShots,
    navigationsBlocked: guard.state.blocked,
    notes,
  };
}

// The visible gradients at rest (restOn, restOff in finally), each one lossless PNG clip at device scale 1,
// the box rounded inward to whole px: { selector, box, png, scroll }[], scroll the page's [scrollX, scrollY] read
// just before and just after the clip (a page off the top, or still moving, shows there).
async function shootGradients(page) {
  await page.evaluate(restOn());
  try {
    const { gradients } = await readMotion(page, Number.MAX_SAFE_INTEGER);
    const shots = [];
    for (const g of gradients) {
      const x = Math.ceil(g.box.x);
      const y = Math.ceil(g.box.y);
      const width = Math.floor(g.box.x + g.box.w) - x;
      const height = Math.floor(g.box.y + g.box.h) - y;
      if (width <= 0 || height <= 0) continue;
      const box = { x, y, width, height };
      const before = await page.evaluate(() => [scrollX, scrollY]);
      const png = await page.screenshot({ clip: box, type: "png" });
      const after = await page.evaluate(() => [scrollX, scrollY]);
      shots.push({ selector: g.selector, box, png, scroll: [...before, ...after] });
    }
    return shots;
  } finally {
    await page.evaluate(restOff()).catch(() => {});
  }
}

// One recording of the target, under capMs. The context is captured in prepare, so a cap that fires while
// the page is still opening closes it too; capture and context are closed in finally, every time.
// gradients: after the window, with the capture stopped, one lossless clip of each visible gradient at rest
// (Pass.gradientShots). snapshot: the target boxes, the element at each point of a grid and the media
// controls, read back at the top once the capture stopped (Pass.snapshot).
export async function recordPass(ctx, { reduced = false, steps = true, frames = false, fullWindow = false, gradients = false, snapshot = false, capMs = PASS_CAP_MS } = {}) {
  // The target decides local before the page exists; a target that cannot be read is not local.
  let startUrl = null;
  try {
    startUrl = toUrl(ctx.target, ctx.cwd);
  } catch {
    startUrl = null;
  }
  const guard = navigationAbort(startUrl);
  const live = { context: null, capture: null, cancelled: false };
  const prepare = async (context) => {
    live.context = context;
    if (live.cancelled) throw new Error("the recording was stopped");
    await context.addInitScript(motionProbeScript());
    await guard.install(context);
  };
  const work = record(ctx, { reduced, steps, frames, fullWindow, gradients, snapshot, prepare, guard, live });
  // After a cap the work runs on against a closed context; its rejection is expected.
  work.catch(() => {});
  try {
    return await bounded(work, capMs, "the recording");
  } finally {
    live.cancelled = true;
    if (live.capture) await bounded(live.capture.stop(), CLEANUP_CAP_MS, "stopping the capture").catch(() => {});
    if (live.context) await bounded(live.context.close(), CLEANUP_CAP_MS, "closing the recording").catch(() => {});
    // A cap that fired before the page opened: the open gives up in prepare and closes its own context.
    await bounded(work, CLEANUP_CAP_MS, "the recording").catch(() => {});
    if (live.context) await live.context.close().catch(() => {});
  }
}
