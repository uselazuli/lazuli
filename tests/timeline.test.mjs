import "./helpers/home.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { openTarget } from "../src/browser.mjs";
import { checkDesign } from "../src/commands/check-design.mjs";
import { LOAD_WINDOW_MS, MAX_STEP_TARGETS, motionProbeScript, planSteps, recordPass } from "../src/measure/timeline.mjs";
import { hasStopWord, flowStopUrl } from "../src/project/tasks.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

const fixture = (name) => fileURLToPath(new URL(`./fixtures/motion/${name}`, import.meta.url));
const WIDTH = 1000;

// A ctx as check-design builds it, opening the target in the shared browser; logs collects the console
// lines of every page it opens (the recorder's page is closed when the recording ends).
function ctxFor(browser, target, { route = null, socket = null, height } = {}) {
  const logs = [];
  const ctx = {
    width: WIDTH,
    target,
    cwd: process.cwd(),
    openPage: async (o = {}) => {
      const page = await openTarget(browser, target, o.width ?? WIDTH, {
        still: o.still,
        bare: o.bare,
        height,
        prepare: async (c) => {
          if (route) await c.route("**/*", route);
          if (socket) await c.routeWebSocket(() => true, socket);
          await o.prepare?.(c);
        },
      });
      return page;
    },
  };
  // Console lines arrive on the page; the listener is attached through the context's page event.
  const open = ctx.openPage;
  ctx.openPage = async (o = {}) =>
    open({
      ...o,
      prepare: async (c) => {
        c.on("page", (p) => p.on("console", (m) => logs.push(m.text())));
        await o.prepare?.(c);
      },
    });
  return { ctx, logs };
}

const action = (over) => ({ kind: "button", name: "Open", selector: "button.x", box: { x: 10, y: 10, w: 100, h: 40 }, firstView: true, href: null, form: null, submits: false, formAction: null, disclosure: true, ...over });

test("hasStopWord is the token and substring test of flowStopUrl", () => {
  assert.equal(hasStopWord("Excluir conta"), true);
  assert.equal(hasStopWord("Logout"), true);
  assert.equal(hasStopWord("Add to cart"), true);
  assert.equal(hasStopWord("More details"), false);
  assert.equal(hasStopWord("Padding"), false);
  assert.equal(flowStopUrl("https://shop.example/checkout"), true);
  assert.equal(flowStopUrl("https://shop.example/about"), false);
});

test("planSteps on a page that is not local never clicks", () => {
  const steps = planSteps([action({ name: "One" }), action({ name: "Two", kind: "other" }), action({ name: "Three" })], { local: false });
  assert.deepEqual(steps.map((s) => s.kind), ["hover", "focus", "hover", "focus", "hover", "focus", "scroll"]);
});

test("planSteps clicks only local non-link disclosure controls outside forms", () => {
  const steps = planSteps(
    [
      action({ name: "Link", kind: "link", href: "http://localhost/x" }),
      action({ name: "In form", form: 0 }),
      action({ name: "Plain button", disclosure: false }),
      action({ name: "Submit", submits: true, form: 0 }),
    ],
    { local: true },
  );
  assert.deepEqual(steps.map((s) => `${s.kind} ${s.name}`), [
    "hover Link", "focus Link", "hover In form", "focus In form", "hover Plain button", "focus Plain button", "scroll ",
  ]);
  const clicks = planSteps([action({ name: "Menu" }), action({ name: "Tab", kind: "other" })], { local: true }).filter((s) => s.kind === "click");
  assert.deepEqual(clicks.map((s) => s.name), ["Menu", "Tab"]);
  // A missing disclosure flag is no click.
  const bare = { ...action({ name: "Unknown" }) };
  delete bare.disclosure;
  assert.equal(planSteps([bare], { local: true }).some((s) => s.kind === "click"), false);
});

test("planSteps never clicks names with stop words, but still hovers and focuses them", () => {
  const steps = planSteps([action({ name: "Excluir conta" }), action({ name: "Logout" })], { local: true });
  assert.deepEqual(steps.map((s) => `${s.kind} ${s.name}`), ["hover Excluir conta", "focus Excluir conta", "hover Logout", "focus Logout", "scroll "]);
});

test("planSteps takes three targets then one scroll", () => {
  assert.equal(MAX_STEP_TARGETS, 3);
  const many = [1, 2, 3, 4, 5].map((i) => action({ name: `B${i}`, disclosure: false }));
  many.splice(1, 0, action({ name: "Below", firstView: false }), action({ name: "Field", kind: "field" }));
  const steps = planSteps(many, { local: false });
  assert.deepEqual(steps.map((s) => s.id), ["s1", "s2", "s3", "s4", "s5", "s6", "s7"]);
  assert.deepEqual(steps.map((s) => `${s.kind} ${s.name}`), ["hover B1", "focus B1", "hover B2", "focus B2", "hover B3", "focus B3", "scroll "]);
});

test("a bare open returns at load without the reveal", { skip: noBrowser }, async () => {
  const browser = await sharedBrowser();
  const bare = await openTarget(browser, fixture("scroll-count.html"), 800, { bare: true });
  try {
    assert.equal(await bare.evaluate(() => window.scrolls), 0);
  } finally {
    await bare.context().close();
  }
  const full = await openTarget(browser, fixture("scroll-count.html"), 800);
  try {
    assert.ok((await full.evaluate(() => window.scrolls)) > 0);
  } finally {
    await full.context().close();
  }
});

test("prepare runs the probe before page scripts", { skip: noBrowser }, async () => {
  const page = await openTarget(await sharedBrowser(), fixture("scroll-count.html"), 800, {
    bare: true,
    prepare: (c) => c.addInitScript(motionProbeScript()),
  });
  try {
    assert.equal(await page.evaluate(() => window.sawProbe), true);
  } finally {
    await page.context().close();
  }
});

test("a local click runs and its navigation is aborted", { skip: noBrowser }, async () => {
  const target = fixture("clicks.html");
  const { ctx, logs } = ctxFor(await sharedBrowser(), target);
  const pass = await recordPass(ctx, {});
  assert.equal(pass.local, true);
  assert.equal(pass.url, pathToFileURL(target).href);
  assert.deepEqual(
    pass.steps.map((s) => `${s.kind} ${s.name}`),
    ["hover Excluir conta", "focus Excluir conta", "hover More details", "focus More details", "click More details", "hover Open menu", "focus Open menu", "click Open menu", "scroll "],
  );
  // Both buttons resolve to button.act: only the box picks the second one.
  assert.deepEqual(pass.steps.filter((s) => s.selector === "button.act").map((s) => `${s.kind} ${s.name}`), ["hover Excluir conta", "focus Excluir conta", "hover More details", "focus More details", "click More details"]);
  assert.equal(logs.filter((l) => l === "lazuli-fixture click more").length, 1);
  assert.equal(logs.filter((l) => l === "lazuli-fixture click away").length, 1);
  // The stop-word button shares its class with "More details" and is never clicked.
  assert.equal(logs.filter((l) => l === "lazuli-fixture click danger").length, 0);
  assert.equal(pass.navigationsBlocked, 1);
});

test("a page that is not local gets only hover, focus and scroll", { skip: noBrowser }, async () => {
  const elsewhere = [];
  const route = async (r) => {
    const u = new URL(r.request().url());
    if (u.hostname === "motion.example") {
      return r.fulfill({ status: 200, contentType: "text/html", body: await fs.readFile(fixture(u.pathname.slice(1))) });
    }
    elsewhere.push(u.href);
    return r.abort();
  };
  const { ctx, logs } = ctxFor(await sharedBrowser(), "http://motion.example/clicks.html", { route });
  const pass = await recordPass(ctx, {});
  assert.equal(pass.local, false);
  const kinds = new Set(pass.steps.map((s) => s.kind));
  assert.deepEqual([...kinds].sort(), ["focus", "hover", "scroll"]);
  assert.equal(logs.filter((l) => l.startsWith("lazuli-fixture click")).length, 0);
  assert.equal(pass.navigationsBlocked, 0);
  assert.deepEqual(elsewhere, []);
  // clicks.html is shorter than the view and nothing in it takes a wheel: the note says it was not scrolled.
  assert.ok(pass.notes.includes("The page is not local: it was hovered and focused; nothing was clicked."), pass.notes.join("\n"));
});

test("a page that is not local sends no data: fetch, beacon and an iframe form post are blocked and counted", { skip: noBrowser }, async () => {
  const reached = [];
  const route = async (r) => {
    const req = r.request();
    const u = new URL(req.url());
    reached.push(`${req.method()} ${u.pathname}`);
    if (u.hostname === "motion.example" && req.method() === "GET" && u.pathname.endsWith(".html")) {
      return r.fulfill({ status: 200, contentType: "text/html", body: await fs.readFile(fixture(u.pathname.slice(1))) });
    }
    return r.fulfill({ status: 204, body: "" });
  };
  const { ctx } = ctxFor(await sharedBrowser(), "http://motion.example/sends-data.html", { route });
  const pass = await recordPass(ctx, {});
  assert.ok(pass.steps.some((s) => s.kind === "hover" && s.name === "Hover me"), JSON.stringify(pass.steps));
  assert.deepEqual(reached.filter((r) => !r.startsWith("GET ")), []);
  assert.ok(pass.notes.includes("3 requests that would send data were blocked."), pass.notes.join("\n"));
});

test("a page that is not local reaches no stop-word address and opens no live connection", { skip: noBrowser }, async () => {
  // A socket route registered before the recorder's stands in for the site's socket server (Chrome's
  // local network checks refuse a real loopback server from this host): reaching it is a connection.
  const sockets = [];
  const socket = (ws) => {
    sockets.push(ws.url());
    ws.onMessage((m) => sockets.push(`message ${m}`));
  };
  {
    const reached = [];
    const route = async (r) => {
      const u = new URL(r.request().url());
      reached.push(`${u.pathname}${u.search}`);
      if (u.hostname === "motion.example" && u.pathname.endsWith(".html")) {
        return r.fulfill({ status: 200, contentType: "text/html", body: await fs.readFile(fixture(u.pathname.slice(1))) });
      }
      return r.fulfill({ status: 204, body: "" });
    };
    const { ctx } = ctxFor(await sharedBrowser(), "http://motion.example/stop-urls.html?port=4999", { route, socket });
    const pass = await recordPass(ctx, {});
    assert.ok(pass.steps.some((s) => s.kind === "hover" && s.name === "Hover me"), JSON.stringify(pass.steps));
    assert.deepEqual(reached.filter((p) => !p.startsWith("/stop-urls.html")), []);
    assert.deepEqual(sockets, []);
    assert.ok(pass.notes.includes("3 requests to addresses like cart, checkout or logout were blocked."), pass.notes.join("\n"));
    assert.ok(!pass.notes.some((n) => n.includes("would send data")), pass.notes.join("\n"));
    assert.ok(pass.notes.includes("1 live connection was blocked."), pass.notes.join("\n"));
  }
});

test("a cart page that is not local still loads and records its load motion, with no step", { skip: noBrowser }, async () => {
  const route = async (r) => {
    const u = new URL(r.request().url());
    if (u.hostname === "motion.example") {
      return r.fulfill({ status: 200, contentType: "text/html", body: await fs.readFile(fixture(u.pathname.slice(1))) });
    }
    return r.abort();
  };
  const { ctx } = ctxFor(await sharedBrowser(), "http://motion.example/cart.html", { route });
  const pass = await recordPass(ctx, {});
  assert.equal(pass.url, "http://motion.example/cart.html");
  assert.equal(pass.local, false);
  const loads = pass.animations.filter((a) => a.step === "load" && a.name === "rise");
  assert.equal(loads.length, 1);
  assert.deepEqual(pass.steps, []);
  assert.ok(pass.notes.includes("The page ended on a checkout or payment address of a site that is not local; no step was run."), pass.notes.join("\n"));
  assert.ok(!pass.notes.some((n) => n.includes("addresses like cart")), pass.notes.join("\n"));
});

test("the inventory reads load and hover animations", { skip: noBrowser }, async () => {
  const browser = await sharedBrowser();
  const same = await recordPass(ctxFor(browser, fixture("entrances-same.html")).ctx, {});
  const loads = same.animations.filter((a) => a.step === "load");
  assert.equal(loads.length, 4);
  for (const a of loads) {
    assert.equal(a.kind, "css-animation");
    assert.equal(a.name, "fade-up");
    assert.equal(a.durationMs, 600);
    assert.equal(a.easing, "ease-out");
    assert.deepEqual(a.properties.sort(), ["opacity", "transform"]);
    assert.deepEqual(a.from, { opacity: "0", transform: "translateY(24px)" });
    assert.deepEqual(a.to, { opacity: "1", transform: "none" });
  }
  assert.deepEqual(loads.map((a) => same.targets[a.target].selector), ["div#b1", "div#b2", "div#b3", "div#b4"]);
  const hover = await recordPass(ctxFor(browser, fixture("slow-hover.html")).ctx, {});
  const t = hover.animations.find((a) => a.kind === "css-transition" && a.step === "hover s1");
  assert.ok(t, JSON.stringify(hover.animations));
  assert.equal(t.durationMs, 900);
  assert.equal(t.name, "transform");
  assert.equal(t.easing, "linear");
  assert.equal(hover.targets[t.target].selector, "button.cta");
  // The hover transition runs on the element the step acted on; a load record has no step element.
  assert.equal(t.related, true);
  assert.ok(loads.every((a) => a.related === null));
});

test("a step's records say whether they run on the element it acted on", { skip: noBrowser }, async () => {
  const pass = await recordPass(ctxFor(await sharedBrowser(), fixture("step-related.html")).ctx, {});
  const hover = pass.animations.filter((a) => a.step === "hover s1");
  const own = hover.find((a) => pass.targets[a.target].selector === "button.go");
  const elsewhere = hover.find((a) => pass.targets[a.target].selector === "div#ticker");
  assert.ok(own && elsewhere, JSON.stringify(hover));
  assert.equal(own.related, true);
  assert.equal(elsewhere.related, false);
});

test("hidden and offscreen animated elements are not kept or in view", { skip: noBrowser }, async () => {
  const pass = await recordPass(ctxFor(await sharedBrowser(), fixture("clipped.html")).ctx, { steps: false });
  const clipped = pass.targets.find((t) => t.selector === "div#clipped");
  const far = pass.targets.find((t) => t.selector === "div#far");
  assert.ok(clipped && far, JSON.stringify(pass.targets));
  assert.equal(clipped.kept, false);
  assert.equal(far.inView, false);
});

test("a timed redirect after load is aborted", { skip: noBrowser }, async () => {
  const target = fixture("redirect.html");
  const pass = await recordPass(ctxFor(await sharedBrowser(), target).ctx, { fullWindow: true, steps: false });
  assert.equal(pass.url, pathToFileURL(target).href);
  assert.equal(pass.navigationsBlocked, 1);
  assert.ok(pass.windowMs >= LOAD_WINDOW_MS, String(pass.windowMs));
});

test("a still page ends the load window early", { skip: noBrowser }, async () => {
  const pass = await recordPass(ctxFor(await sharedBrowser(), fixture("still.html")).ctx, {});
  assert.equal(pass.endedEarly, true);
  assert.ok(pass.windowMs < LOAD_WINDOW_MS);
  assert.equal(pass.animations.length, 0);
  assert.equal(pass.frames, null);
  assert.ok(pass.notes.some((n) => /^Recording ended \d+ ms after load; motion that starts later was not read\.$/.test(n)), pass.notes.join("\n"));
});

test("frames arrive for the toggle", { skip: noBrowser }, async () => {
  const pass = await recordPass(ctxFor(await sharedBrowser(), fixture("flash-probe.html")).ctx, { frames: true, steps: false });
  assert.equal(pass.frames.method, "screencast");
  const firstSecond = pass.frames.frames.filter((f) => f.t >= pass.loadMs && f.t < pass.loadMs + 1000);
  assert.ok(firstSecond.length >= 3, `frames in the first second: ${firstSecond.length}`);
  assert.ok(pass.frames.frames.every((f) => Buffer.isBuffer(f.png) && f.png.subarray(1, 4).toString() === "PNG"));
});

test("a hover lift then focus still records the focus animation", { skip: noBrowser }, async () => {
  const pass = await recordPass(ctxFor(await sharedBrowser(), fixture("hover-lift.html")).ctx, {});
  assert.deepEqual(pass.steps.map((s) => s.kind), ["hover", "focus", "scroll"]);
  assert.ok(!pass.notes.some((n) => n.startsWith("The focus on")), pass.notes.join("\n"));
  const focus = pass.animations.filter((a) => a.step === "focus s2" && a.related === true);
  assert.ok(focus.some((a) => a.kind === "css-transition" && a.name === "box-shadow"), JSON.stringify(pass.animations));
});

test("a scroll step records when scrolling stopped", { skip: noBrowser }, async () => {
  const pass = await recordPass(ctxFor(await sharedBrowser(), fixture("bands.html")).ctx, { steps: true });
  const scroll = pass.steps.find((s) => s.kind === "scroll");
  assert.ok(scroll && scroll.scrollEndMs >= scroll.startMs && scroll.scrollEndMs <= scroll.endMs, JSON.stringify(pass.steps));
});

test("gradient shots are taken back at the top after the scroll step", { skip: noBrowser }, async () => {
  const pass = await recordPass(ctxFor(await sharedBrowser(), fixture("bands.html")).ctx, { frames: true, gradients: true });
  assert.ok(pass.steps.some((s) => s.kind === "scroll"));
  assert.deepEqual(pass.gradientShots.map((g) => g.selector), ["div#bands", "div#smooth"]);
  const bands = pass.gradientShots[0];
  // The first view's box (body padding 24 px), not the box after the scroll.
  assert.deepEqual(bands.box, { x: 24, y: 24, width: 800, height: 120 });
  assert.ok(Buffer.isBuffer(bands.png) && bands.png.subarray(1, 4).toString() === "PNG");
  // The page rests at the top for every clip: scrollX and scrollY read before and after the clip are all 0.
  for (const g of pass.gradientShots) assert.deepEqual(g.scroll, [0, 0, 0, 0], g.selector);
});

test("a pass past its cap rejects and closes its context", { skip: noBrowser }, async () => {
  const browser = await sharedBrowser();
  const before = browser.contexts().length;
  await assert.rejects(recordPass(ctxFor(browser, fixture("entrances-same.html")).ctx, { capMs: 1 }), /the recording took longer than 1 ms/);
  assert.equal(browser.contexts().length, before);
});

test("the shared page is never touched", { skip: noBrowser }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-motion-"));
  try {
    const seen = {};
    const stub = {
      name: "motion-stub",
      scope: "page",
      ids: ["motion-stub.x"],
      run: async (page, ctx) => {
        seen.cwd = ctx.cwd;
        seen.pass = await recordPass(ctx, {});
        seen.shared = await page.evaluate(() => [scrollY, window.hovers]);
        return {};
      },
      evaluators: {},
    };
    await checkDesign({ target: fixture("scroll-count.html"), widths: [WIDTH], cwd, browser: await sharedBrowser(), measurers: [stub], allMeasurers: true });
    assert.equal(seen.cwd, cwd);
    assert.ok(seen.pass.steps.some((s) => s.kind === "hover" && s.name === "Hover counter"));
    assert.deepEqual(seen.shared, [0, 0]);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

// The wheels a pass sends (page.mouse.wheel calls, read outside the page: a wheel listener in it would change
// what the step sends).
async function wheelsOf(name, height) {
  const wheels = [];
  const { ctx } = ctxFor(await sharedBrowser(), fixture(name), { height });
  const open = ctx.openPage;
  ctx.openPage = async (o = {}) => {
    const page = await open(o);
    const wheel = page.mouse.wheel.bind(page.mouse);
    page.mouse.wheel = (dx, dy) => {
      wheels.push(dy);
      return wheel(dx, dy);
    };
    return page;
  };
  const pass = await recordPass(ctx, {});
  const step = pass.steps.find((s) => s.kind === "scroll");
  assert.ok(step, name);
  assert.equal(step.wheelPx, wheels[0] ?? 0, name);
  return { wheels, pass };
}

// A wheel past the end of the page, or on a page with nothing to scroll, moves nothing on Windows and Linux,
// but macOS answers it with an elastic bounce: motion the page never made.
test("the scroll step never wheels past the end: none on a page with nothing to scroll, the room left on a short one", { skip: noBrowser }, async () => {
  const still = await wheelsOf("still.html");
  assert.deepEqual(still.wheels, []);
  assert.ok(still.pass.notes.includes("The page had nothing to scroll, so no wheel was sent."), still.pass.notes.join("\n"));
  // scroll-count is 4400 px tall (200 px of padding around 4000): 400 px of room in a 4000 px view.
  const short = await wheelsOf("scroll-count.html", 4000);
  assert.deepEqual(short.wheels, [400]);
  assert.ok(!short.pass.notes.includes("The page had nothing to scroll, so no wheel was sent."), short.pass.notes.join("\n"));
});

// A page that moves its content itself on the wheel (a clipped root, or only a wheel listener) still gets the full
// wheel, so its scroll-linked motion is recorded.
const OVERSCROLL_NOTE = "The page listens for the wheel but its root could not take it, so the full wheel went to the page: motion read after the wheel may include the system's elastic overscroll.";

// A clipped root takes the wheel as the page's own (no flag). A wheel listener on a root that cannot take the wheel
// (it does not scroll, or is at its end) still gets the full wheel, flagged rootScrolls false with the note.
test("the scroll step still wheels a page that moves its content on the wheel: a clipped root, or a wheel listener", { skip: noBrowser }, async () => {
  for (const [name, flagged] of [["wheel-jacked.html", false], ["wheel-listener.html", true]]) {
    const { wheels, pass } = await wheelsOf(name);
    assert.deepEqual(wheels, [900], name);
    const step = pass.steps.find((x) => x.kind === "scroll");
    assert.equal(step.rootScrolls, flagged ? false : undefined, name);
    assert.equal(pass.notes.includes(OVERSCROLL_NOTE), flagged, `${name}: ${pass.notes.join("\n")}`);
    const moved = pass.animations.filter((a) => a.step === step.kind + " " + step.id && a.properties.includes("transform"));
    assert.deepEqual(moved.map((a) => pass.targets[a.target]?.selector), ["div#track"], `${name}: ${JSON.stringify(pass.animations)}`);
  }
});

test("a wheel listener on a page already at its end gets the full wheel with the flag and the note", { skip: noBrowser }, async () => {
  const { wheels, pass } = await wheelsOf("wheel-at-end.html");
  assert.deepEqual(wheels, [900]);
  assert.equal(pass.steps.find((x) => x.kind === "scroll").rootScrolls, false);
  assert.ok(pass.notes.includes(OVERSCROLL_NOTE), pass.notes.join("\n"));
});

test("the scroll step is one wheel of the page's viewport height", { skip: noBrowser }, async () => {
  for (const height of [400, 844]) {
    const ys = [];
    const { ctx } = ctxFor(await sharedBrowser(), fixture("scroll-count.html"), { height });
    const open = ctx.openPage;
    ctx.openPage = (o = {}) =>
      open({
        ...o,
        prepare: async (c) => {
          await c.exposeFunction("__lazuliTestY", (y) => ys.push(y));
          await c.addInitScript(() => addEventListener("scroll", () => window.__lazuliTestY(scrollY)));
          await o.prepare?.(c);
        },
      });
    const pass = await recordPass(ctx, {});
    assert.ok(pass.steps.some((s) => s.kind === "scroll"), `height ${height}`);
    assert.equal(Math.max(...ys), height, `height ${height}: ${JSON.stringify(ys)}`);
  }
});
