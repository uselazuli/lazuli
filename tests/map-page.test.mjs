import "./helpers/home.mjs";
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { actOf, findTask, flowStopUrl, isLocalTarget, FLOW_STOP_WORDS } from "../src/project/tasks.mjs";
import { mapPage, readStep, MAX_ACTIONS } from "../src/commands/map-page.mjs";
import { recordTaskStep } from "../src/commands/record-task.mjs";
import { readRecords } from "../src/project/records.mjs";
import { answer } from "./helpers/task.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

const PAGES = fileURLToPath(new URL("./fixtures/pages/", import.meta.url));
const BIN = fileURLToPath(new URL("../bin/lazuli.mjs", import.meta.url));
const opts = { skip: noBrowser };

const STOP_CONTROL = "a control on a site that is not local: the task does not click, type or submit here";
const STOP_CHECKOUT = "a checkout or payment link on a site that is not local";
const STOP_PAGE = "the page is a checkout or payment page of a site that is not local";
const STOP_FORM = "the form posts to a site that is not local";
const LEAVES = "leaves the site";

const LAZULI = [
  "# LAZULI.md",
  "",
  "## Audience",
  "",
  "Adults in Brazil, 30 to 60, on a phone, booking a visit between other tasks.",
  "",
  "## Goals",
  "",
  "- Piece: Home",
  "  - Target: ./task-home.html",
  "  - Understand: UNDERSTAND-SECRET what the clinic offers",
  "  - Feel: FEEL-SECRET calm",
  "  - Do: send a message",
  "",
  "- Piece: Form",
  "  - Target: ./task-form.html",
  "  - Understand: the form",
  "  - Feel: calm",
  "  - Do: book a visit",
  "",
].join("\n");

const temps = [];
after(async () => {
  for (const d of temps) await fs.rm(d, { recursive: true, force: true });
});

// A project folder with a space in its name, the two task pages and a LAZULI.md.
async function project(md = LAZULI) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli map "));
  temps.push(cwd);
  for (const f of ["task-home.html", "task-form.html"]) await fs.copyFile(path.join(PAGES, f), path.join(cwd, f));
  if (md !== null) await fs.writeFile(path.join(cwd, "LAZULI.md"), md);
  return cwd;
}

const rejectsWith = async (promise, phrase) => {
  await assert.rejects(promise, (err) => {
    assert.equal(err.code, "TASK_INPUT", String(err?.stack ?? err));
    assert.ok(err.problems.some((p) => p.includes(phrase)), JSON.stringify(err.problems));
    return true;
  });
};

// A browser that fails the test if map-page starts anything.
const noBrowserUse = new Proxy({}, { get: () => { throw new Error("the browser was used"); } });

// ---- isLocalTarget, flowStopUrl ----

test("isLocalTarget: file, localhost, loopback, .localhost and .test only", () => {
  for (const u of ["file:///c:/a.html", "http://localhost:3000/", "http://127.0.0.1/", "http://[::1]/", "http://app.localhost/", "http://shop.test/"]) {
    assert.equal(isLocalTarget(u), true, u);
  }
  for (const u of ["https://shop.example.com.br/", "https://staging.example.com/", "http://my.test.example.com/", "not a url"]) {
    assert.equal(isLocalTarget(u), false, u);
  }
});

test("flowStopUrl: stop words on path and query tokens, plurals and state-changing verbs", () => {
  const at = (p) => `https://shop.example${p}`;
  for (const p of ["/checkout", "/carrinho", "/?add-to-cart=12", "/pagamento/", "/checkouts/abc", "/orders", "/?remove_item=3", "/logout", "/conta/finalizar-compra", "/unsubscribe?u=1"]) {
    assert.equal(flowStopUrl(at(p)), true, p);
  }
  for (const p of ["/cartaz", "/payroll-news", "/address", "/orderly-guide", "/signup", "/register", "/cadastro", "/", "/#checkout"]) {
    assert.equal(flowStopUrl(at(p)), false, p);
  }
  // Substrings catch compounds and camelCase; the added whole words catch Portuguese plurals and verbs.
  for (const p of ["/onestepcheckout/", "/AddToCart?productId=3", "/?checkoutMode=10", "/minha-conta/pedidos", "/sacola", "/sair", "/remover-item", "/conta/descadastrar", "/LogOff"]) {
    assert.equal(flowStopUrl(at(p)), true, p);
  }
  for (const p of ["/blog/cartografia", "/sobre"]) assert.equal(flowStopUrl(at(p)), false, p);
  const ctx = { local: false, origin: "https://shop.example", pageUrl: "https://shop.example/" };
  for (const p of ["/blog/cartografia", "/sobre"]) assert.deepEqual(actOf(link(at(p)), ctx), { act: "follow", reason: null }, p);
  assert.deepEqual(actOf(link(at("/onestepcheckout/")), ctx), { act: "stop", reason: STOP_CHECKOUT });
  // The host is not read: only the path, the query and a route fragment. A checkout on another host with
  // no stop word in its address is never followed because it is another origin (actOf: leave).
  assert.equal(flowStopUrl("https://pay.example.com/about"), false);
  assert.equal(flowStopUrl(at("/app#/checkout")), true);
  assert.equal(flowStopUrl(at("/app#!/carrinho")), true);
  // One malformed escape does not hide the rest of the path.
  assert.equal(flowStopUrl(at("/%63heckout/%zz")), true);
  assert.equal(isLocalTarget("file://server/share/a.html"), false);
  assert.equal(isLocalTarget("file://localhost/c:/a.html"), true);
  for (const w of ["checkouts", "payments", "pagamentos", "carrinhos", "buy", "order", "basket", "bag", "comprar", "compra", "pedido", "finalizar", "add", "remove", "delete", "logout", "signout", "unsubscribe", "cancelar"]) {
    assert.ok(FLOW_STOP_WORDS.includes(w), w);
  }
  for (const w of ["signup", "register", "cadastro"]) assert.ok(!FLOW_STOP_WORDS.includes(w), w);
});

// ---- actOf ----

const link = (href) => ({ kind: "link", name: "x", href, formAction: null });
const control = (kind, formAction = null) => ({ kind, name: "x", href: null, formAction });

test("actOf on a local step: same-origin links follow, other origins leave, controls act", () => {
  const pageUrl = "file:///c:/site/a.html";
  const ctx = { local: true, origin: new URL(pageUrl).origin, pageUrl };
  assert.deepEqual(actOf(link("file:///c:/site/b.html"), ctx), { act: "follow", reason: null });
  // Any other origin leaves, a hosted checkout with no stop word in its address included.
  assert.deepEqual(actOf(link("https://example.com/faq"), ctx), { act: "leave", reason: LEAVES });
  // A hosted checkout with no stop word in its address leaves; with checkoutMode it now stops (substring).
  assert.deepEqual(actOf(link("https://pay.kiwify.com.br/AbCdEf"), ctx), { act: "leave", reason: LEAVES });
  assert.deepEqual(actOf(link("https://pay.hotmart.com/A123?checkoutMode=10"), ctx), { act: "stop", reason: STOP_CHECKOUT });
  assert.deepEqual(actOf(link("http://localhost:3000/"), ctx), { act: "leave", reason: LEAVES });
  assert.deepEqual(actOf(link("file://server/share/b.html"), ctx), { act: "leave", reason: LEAVES });
  const dev = { local: true, origin: "http://localhost:3000", pageUrl: "http://localhost:3000/" };
  assert.deepEqual(actOf(link("http://localhost:3000/about"), dev), { act: "follow", reason: null });
  assert.deepEqual(actOf(link("https://sun.eduzz.com/123456"), dev), { act: "leave", reason: LEAVES });
  assert.deepEqual(actOf(link("mailto:hello@example.com"), ctx), { act: "leave", reason: LEAVES });
  assert.deepEqual(actOf(link("tel:+5531999999999"), ctx), { act: "leave", reason: LEAVES });
  for (const href of ["javascript:void(0)", `${pageUrl}#`, `${pageUrl}#top`, pageUrl]) {
    assert.deepEqual(actOf(link(href), ctx), { act: "act", reason: null }, href);
  }
  for (const kind of ["button", "field", "choice", "select", "other"]) {
    assert.deepEqual(actOf(control(kind), ctx), { act: "act", reason: null }, kind);
    assert.deepEqual(actOf(control(kind, "file:///c:/site/next.html"), ctx), { act: "act", reason: null }, kind);
    assert.deepEqual(actOf(control(kind, "http://localhost:3000/send"), ctx), { act: "act", reason: null }, kind);
    // A local page that posts to a real site: the form is not acted on.
    assert.deepEqual(actOf(control(kind, "https://example.com/book"), ctx), { act: "stop", reason: STOP_FORM }, kind);
  }
  // A local page linking to a real site's checkout: never opened.
  assert.deepEqual(actOf(link("https://shop.example/checkout"), ctx), { act: "stop", reason: STOP_CHECKOUT });
});

test("actOf on a step that is not local: same-origin links follow, every control stops", () => {
  const pageUrl = "https://shop.example/products?id=3";
  const ctx = { local: false, origin: "https://shop.example", pageUrl };
  assert.deepEqual(actOf(link("https://shop.example/about"), ctx), { act: "follow", reason: null });
  assert.deepEqual(actOf(link("https://shop.example/checkout"), ctx), { act: "stop", reason: STOP_CHECKOUT });
  assert.deepEqual(actOf(link("https://shop.example/?add-to-cart=12"), ctx), { act: "stop", reason: STOP_CHECKOUT });
  assert.deepEqual(actOf(link("https://shop.example/logout"), ctx), { act: "stop", reason: STOP_CHECKOUT });
  assert.deepEqual(actOf(link("https://pay.other.example/checkout"), ctx), { act: "stop", reason: STOP_CHECKOUT });
  assert.deepEqual(actOf(link("https://other.example/"), ctx), { act: "leave", reason: LEAVES });
  assert.deepEqual(actOf(link("https://pay.kiwify.com.br/AbCdEf"), ctx), { act: "leave", reason: LEAVES });
  assert.deepEqual(actOf(link("https://shop.example/app#/checkout"), ctx), { act: "stop", reason: STOP_CHECKOUT });
  assert.deepEqual(actOf(link("http://shop.example/about"), ctx), { act: "leave", reason: LEAVES });
  assert.deepEqual(actOf(link("mailto:hello@example.com"), ctx), { act: "leave", reason: LEAVES });
  for (const href of ["javascript:void(0)", `${pageUrl}#`, `${pageUrl}#top`]) {
    assert.deepEqual(actOf(link(href), ctx), { act: "stop", reason: STOP_CONTROL }, href);
  }
  for (const kind of ["button", "field", "choice", "select", "other"]) {
    assert.deepEqual(actOf(control(kind), ctx), { act: "stop", reason: STOP_CONTROL }, kind);
    assert.deepEqual(actOf(control(kind, "https://shop.example/send"), ctx), { act: "stop", reason: STOP_CONTROL }, kind);
  }
});

// ---- readStep on a stubbed page ----

const ACTIONS = [
  { kind: "link", name: "About", selector: "a#a", box: { x: 0, y: 0, w: 10, h: 10 }, firstView: true, href: "https://example.com/about", form: null, submits: false, formAction: null },
  { kind: "link", name: "Elsewhere", selector: "a#b", box: { x: 0, y: 20, w: 10, h: 10 }, firstView: true, href: "https://other.example/", form: null, submits: false, formAction: null },
  { kind: "link", name: "Menu", selector: "a#c", box: { x: 0, y: 40, w: 10, h: 10 }, firstView: true, href: "javascript:void(0)", form: null, submits: false, formAction: null },
  { kind: "button", name: "Open", selector: "button#d", box: { x: 0, y: 60, w: 10, h: 10 }, firstView: false, href: null, form: null, submits: false, formAction: null },
  { kind: "field", name: "Email", selector: "input#e", box: { x: 0, y: 80, w: 10, h: 10 }, firstView: false, href: null, form: 0, submits: false, formAction: "https://example.com/send" },
  { kind: "button", name: "Send", selector: "button#f", box: { x: 0, y: 100, w: 10, h: 10 }, firstView: false, href: null, form: 0, submits: true, formAction: "https://example.com/send" },
];
const stubPage = (url, actions = ACTIONS) => ({
  url: () => url,
  title: async () => "Stub page",
  evaluate: async (expr) => (typeof expr === "string" && expr.includes('"read":"actions"') ? { actions, notes: [] } : undefined),
});

test("a local step that redirects to a real site is not local", async () => {
  // The step asked for a local file; the page's final URL is a real site, so every control stops.
  const step = await readStep({ page: stubPage("https://example.com/"), step: 1, width: 390, target: "./task-home.html" });
  assert.equal(step.local, false);
  assert.equal(step.url, "https://example.com/");
  assert.equal(step.target, "./task-home.html");
  assert.deepEqual(step.actions.map((a) => [a.id, a.act]), [["e1", "follow"], ["e2", "leave"], ["e3", "stop"], ["e4", "stop"], ["e5", "stop"], ["e6", "stop"]]);
  for (const a of step.actions.filter((x) => x.kind !== "link" || x.href.startsWith("javascript:"))) assert.equal(a.reason, STOP_CONTROL);
  assert.deepEqual(step.offered, { firstView: 3, total: 6 });
});

test("a page that lands on a checkout of a site that is not local maps every action as stop", async () => {
  const step = await readStep({ page: stubPage("https://shop.example/checkout"), step: 2, width: 390 });
  assert.ok(step.actions.length > 0);
  assert.equal(step.stopPage, true);
  for (const a of step.actions) assert.deepEqual([a.act, a.reason], ["stop", STOP_PAGE], a.id);
  assert.ok(step.notes.some((n) => n.includes(STOP_PAGE)), JSON.stringify(step.notes));
});

test("the page cannot set an action's id", async () => {
  const step = await readStep({ page: stubPage("https://example.com/", [{ ...ACTIONS[0], id: "e999" }]), step: 1, width: 390 });
  assert.equal(step.actions[0].id, "e1");
  assert.equal(Object.keys(step.actions[0])[0], "id");
});

test("the step map keeps the first MAX_ACTIONS actions and says so", async () => {
  const many = Array.from({ length: MAX_ACTIONS + 5 }, (_, i) => ({ ...ACTIONS[0], selector: `a#n${i}` }));
  const step = await readStep({ page: stubPage("file:///c:/a.html", many), step: 1, width: 390 });
  assert.equal(step.actions.length, MAX_ACTIONS);
  assert.equal(step.actions.at(-1).id, `e${MAX_ACTIONS}`);
  assert.ok(step.notes.includes(`The map keeps the first ${MAX_ACTIONS} of ${MAX_ACTIONS + 5} actions on this page.`), JSON.stringify(step.notes));
});

// ---- refusals before any browser ----

test("a checkout URL that is not local exits before a browser starts", async () => {
  const cwd = await project();
  await rejectsWith(mapPage({ target: "https://shop.example/checkout", piece: "Home", cwd, browser: noBrowserUse }), "map-page does not open checkout or payment pages of a site that is not local: https://shop.example/checkout.");
  await rejectsWith(mapPage({ target: "https://shop.example/?add-to-cart=12", piece: "Home", cwd, browser: noBrowserUse }), "map-page does not open checkout or payment pages of a site that is not local:");
});

test("start without Audience, without the piece, or with an empty Do names the line to write", async () => {
  const noAudience = await project(LAZULI.replace("Adults in Brazil, 30 to 60, on a phone, booking a visit between other tasks.", ""));
  await rejectsWith(mapPage({ target: "./task-home.html", piece: "Home", cwd: noAudience, browser: noBrowserUse }), "## Audience");
  const cwd = await project();
  await rejectsWith(mapPage({ target: "./task-home.html", piece: "Pricing", cwd, browser: noBrowserUse }), "Piece: Pricing");
  const noDo = await project(LAZULI.replace("  - Do: send a message", "  - Do:"));
  await rejectsWith(mapPage({ target: "./task-home.html", piece: "Home", cwd: noDo, browser: noBrowserUse }), 'Goal "Home" has no Do: line');
  const noFile = await project(null);
  await rejectsWith(mapPage({ target: "./task-home.html", piece: "Home", cwd: noFile, browser: noBrowserUse }), "No LAZULI.md");
  await rejectsWith(mapPage({ target: "./task-home.html", cwd, browser: noBrowserUse }), "--piece");
  await rejectsWith(mapPage({ target: "./task-home.html", piece: "Home", task: "x", cwd, browser: noBrowserUse }), "not both");
  await rejectsWith(mapPage({ piece: "Home", cwd, browser: noBrowserUse }), "map-page needs a URL or an HTML file path to start a task.");
});

test("a task id that is not a plain name is refused", async () => {
  const cwd = await project();
  for (const id of ["..\\x", "../../x", "a/b", ""]) {
    assert.equal(await findTask(cwd, id), null, id);
  }
  await rejectsWith(mapPage({ task: "..\\x", cwd, browser: noBrowserUse }), 'No task "..\\x" under .lazuli/tasks. Run map-page first.');
});

// ---- stubbed browser: cleanup and a page that moves ----

// A browser whose one page answers what openTarget, readStep and the screenshots ask. moved is the URL the
// page reports once a screenshot was taken. gotoErrors are thrown by the next gotos, one each. With
// responses (url -> { status, location }), goto runs the context's route handler as the browser would for
// a main-frame navigation: fetched lists every URL the handler fetched, and an abort fails the goto.
// reveal: { error, navTo } makes the reveal pass throw error, after the page asked for a navigation to navTo
// (when given), as a script navigation during the scroll would.
function stubBrowser({ url, moved = null, failRead = false, actions = ACTIONS.slice(0, 2), gotoErrors = [], responses = null, reveal = null }) {
  const state = { closed: false, shots: 0, gotos: [], fetched: [], current: null };
  let handler = null;
  const frame = { parentFrame: () => null };
  const ask = async (target) => {
      let outcome = "none";
      await handler({
        request: () => ({ url: () => target, method: () => "GET", isNavigationRequest: () => true, frame: () => frame }),
        fetch: async () => {
          state.fetched.push(target);
          const r = responses[target] ?? { status: 200 };
          return { status: () => r.status, headers: () => (r.location ? { location: r.location } : {}) };
        },
        fulfill: async () => {
          outcome = "fulfilled";
          state.current = target;
        },
        abort: async () => {
          outcome = "aborted";
        },
        fallback: async () => {},
        continue: async () => {},
      });
      return outcome;
  };
  const page = {
    goto: async (target) => {
      state.gotos.push(target);
      if (gotoErrors.length > 0) throw new Error(gotoErrors.shift());
      if (!handler || !responses) return;
      if ((await ask(target)) === "aborted") throw new Error("net::ERR_ABORTED");
    },
    waitForTimeout: async () => {},
    waitForLoadState: async () => {},
    mouse: {
      move: async () => {
        if (!reveal) return;
        if (reveal.navTo && handler) await ask(reveal.navTo);
        throw new Error(reveal.error);
      },
      wheel: async () => {},
    },
    viewportSize: () => ({ width: 390, height: 900 }),
    title: async () => "Stub",
    url: () => (moved && state.shots > 0 ? moved : state.current ?? url),
    screenshot: async () => {
      state.shots += 1;
      return Buffer.from([0x89, 0x50, 0x4e, 0x47]);
    },
    evaluate: async (expr) => {
      if (typeof expr === "string" && expr.includes('"read":"actions"')) {
        if (failRead) throw new Error("the reader failed");
        return { actions, notes: [] };
      }
      return typeof expr === "function" ? { y: 0, max: 0, w: 390, h: 900 } : undefined;
    },
  };
  const context = { newPage: async () => page, close: async () => { state.closed = true; }, route: async (_pattern, fn) => { handler = fn; } };
  page.context = () => context;
  frame.page = () => page;
  return { browser: { newContext: async () => context }, state };
}

test("a page that moves while it is mapped writes no step", async () => {
  const cwd = await project();
  const url = pathToFileURL(path.join(cwd, "task-home.html")).href;
  const { browser, state } = stubBrowser({ url, moved: "https://elsewhere.example/" });
  await rejectsWith(mapPage({ target: "./task-home.html", piece: "Home", cwd, browser }), "The page moved to another address while it was mapped: https://elsewhere.example/.");
  assert.equal(state.closed, true);
  await assert.rejects(fs.readdir(path.join(cwd, ".lazuli", "tasks")), { code: "ENOENT" });
});

test("the context closes when reading the step fails", async () => {
  const cwd = await project();
  const url = pathToFileURL(path.join(cwd, "task-home.html")).href;
  const { browser, state } = stubBrowser({ url, failRead: true });
  await assert.rejects(mapPage({ target: "./task-home.html", piece: "Home", cwd, browser }), /the reader failed/);
  assert.equal(state.closed, true);
  await assert.rejects(fs.readdir(path.join(cwd, ".lazuli", "tasks")), { code: "ENOENT" });
});

// A walk on a site that is not local, with a stubbed browser: step 1 on start (the page's final URL is
// given), then each continue lands on the URL given to it.
const SHOP = [
  { kind: "link", name: "Buy", selector: "a#buy", box: { x: 0, y: 0, w: 10, h: 10 }, firstView: true, href: "https://www.shop.example/r/abc", form: null, submits: false, formAction: null },
  { kind: "link", name: "About", selector: "a#about", box: { x: 0, y: 20, w: 10, h: 10 }, firstView: true, href: "https://www.shop.example/about", form: null, submits: false, formAction: null },
  { kind: "button", name: "Menu", selector: "button#menu", box: { x: 0, y: 40, w: 10, h: 10 }, firstView: true, href: null, form: null, submits: false, formAction: null },
];
async function shopWalk() {
  const cwd = await project(LAZULI.replace("./task-home.html", "https://shop.example/"));
  // The start URL redirects from the apex to www during its own load: step 1 maps normally there.
  const { manifest, step } = await mapPage({ target: "https://shop.example/", piece: "Home", cwd, browser: stubBrowser({ url: "https://www.shop.example/", actions: SHOP }).browser });
  assert.equal(step.stopPage, false);
  assert.deepEqual(step.actions.map((a) => a.act), ["follow", "follow", "stop"]);
  const file = path.join(manifest.dir, "task.json");
  const answerFor = async (n, chose) => {
    const m = await readJson(file);
    await fs.writeFile(file, JSON.stringify({ ...m, answers: [...m.answers, { taskId: manifest.taskId, step: n, tester: "t", chose, considered: [], hesitated: false, hesitation: "", why: "", outcome: "continue", remembered: "" }] }, null, 2));
  };
  return { cwd, id: manifest.taskId, answerFor };
}

test("a followed link that redirects to another origin is never loaded and the task closes stopped", async () => {
  const { cwd, id, answerFor } = await shopWalk();
  await answerFor(1, "e1");
  // The same-origin link redirects server-side to a hosted checkout with no stop word in its address.
  const { browser, state } = stubBrowser({ url: "https://www.shop.example/r/abc", actions: SHOP, responses: { "https://www.shop.example/r/abc": { status: 302, location: "https://pay.kiwify.com.br/AbCdEf" } } });
  const r = await mapPage({ task: id, cwd, browser });
  const reason = "a navigation was stopped before it loaded: it goes to another site (https://pay.kiwify.com.br), not https://www.shop.example";
  assert.deepEqual(state.fetched, ["https://www.shop.example/r/abc"]);
  assert.deepEqual(state.gotos, ["https://www.shop.example/r/abc"]);
  assert.equal(state.shots, 0);
  assert.equal(state.closed, true);
  assert.deepEqual(r.closed, { outcome: "stopped", reason });
  assert.ok(r.summary.startsWith('Task "send a message" stopped after 2 steps;'), r.summary);
  const map = await readJson(path.join(r.manifest.dir, "step-2.json"));
  assert.equal(map.stopPage, true);
  assert.deepEqual(map.actions, []);
  assert.ok(map.notes.includes(`Every action is stop: ${reason}.`), JSON.stringify(map.notes));
  await assert.rejects(fs.access(path.join(r.manifest.dir, "step-2.png")), { code: "ENOENT" });
  const saved = await readJson(path.join(r.manifest.dir, "task.json"));
  assert.equal(saved.closed.outcome, "stopped");
  assert.equal((await readRecords(cwd, "https://shop.example/")).length, 1);
  // A closed task takes no next step.
  await rejectsWith(mapPage({ task: id, cwd, browser: noBrowserUse }), "is closed (stopped)");
});

test("step 1: an apex to www redirect is followed; another host or a checkout ends the task stopped", async () => {
  const www = stubBrowser({ url: "https://shop.example/", actions: SHOP, responses: { "https://shop.example/": { status: 301, location: "https://www.shop.example/" } } });
  const cwd = await project(LAZULI.replace("./task-home.html", "https://shop.example/"));
  const ok = await mapPage({ target: "https://shop.example/", piece: "Home", cwd, browser: www.browser });
  assert.deepEqual(www.state.gotos, ["https://shop.example/", "https://www.shop.example/"]);
  assert.equal(ok.closed, null);
  assert.equal(ok.step.url, "https://www.shop.example/");
  assert.equal(ok.step.stopPage, false);
  for (const [location, why] of [
    ["https://pay.kiwify.com.br/AbCdEf", "it goes to another site (https://pay.kiwify.com.br), not shop.example"],
    ["https://www.shop.example/checkout", "it is a checkout or payment page of a site that is not local"],
  ]) {
    const off = stubBrowser({ url: "https://shop.example/", actions: SHOP, responses: { "https://shop.example/": { status: 302, location } } });
    const dir = await project(LAZULI.replace("./task-home.html", "https://shop.example/"));
    const r = await mapPage({ target: "https://shop.example/", piece: "Home", cwd: dir, browser: off.browser });
    assert.deepEqual(off.state.fetched, ["https://shop.example/"]);
    assert.equal(off.state.shots, 0);
    assert.deepEqual(r.closed, { outcome: "stopped", reason: `a navigation was stopped before it loaded: ${why}` });
    const records = await readRecords(dir, "https://shop.example/");
    assert.equal(records.length, 1);
    assert.equal(records[0].data.steps.length, 1);
    assert.equal(records[0].data.tester, "");
  }
});

test("a next screen that cannot be opened twice closes the task stopped; once is retried", async () => {
  const { cwd, id, answerFor } = await shopWalk();
  await answerFor(1, "e2");
  const flaky = stubBrowser({ url: "https://www.shop.example/about", actions: SHOP, gotoErrors: ["net::ERR_CONNECTION_RESET at https://www.shop.example/about"] });
  const once = await mapPage({ task: id, cwd, browser: flaky.browser });
  assert.equal(once.closed, null);
  assert.equal(once.step.step, 2);
  assert.equal(flaky.state.gotos.length, 2);

  const w2 = await shopWalk();
  await w2.answerFor(1, "e2");
  const pdf = stubBrowser({ url: "https://www.shop.example/about", actions: SHOP, gotoErrors: ["Download is starting\nCall log: x", "Download is starting\nCall log: x"] });
  const r = await mapPage({ task: w2.id, cwd: w2.cwd, browser: pdf.browser });
  assert.equal(pdf.state.gotos.length, 2);
  assert.deepEqual(r.closed, { outcome: "stopped", reason: 'the next page could not be mapped: "Download is starting"' });
  const records = await readRecords(w2.cwd, "https://shop.example/");
  assert.equal(records.length, 1);
  assert.equal(records[0].data.outcome, "stopped");
  assert.equal(records[0].data.tester, "t");
  assert.equal((await readJson(path.join(r.manifest.dir, "task.json"))).closed.outcome, "stopped");
});

test("a page whose address changes on the same site while mapped is written with a note", async () => {
  const { cwd, id, answerFor } = await shopWalk();
  await answerFor(1, "e2");
  const { browser } = stubBrowser({ url: "https://www.shop.example/about", moved: "https://www.shop.example/about?lang=pt", actions: SHOP });
  const r = await mapPage({ task: id, cwd, browser });
  assert.equal(r.closed, null);
  assert.ok(r.step.notes.includes("The address changed on the same site while the page was mapped: https://www.shop.example/about?lang=pt."), JSON.stringify(r.step.notes));
});

test("a page that moves to another site while a continue is mapped closes the task stopped", async () => {
  const { cwd, id, answerFor } = await shopWalk();
  await answerFor(1, "e2");
  const { browser } = stubBrowser({ url: "https://www.shop.example/about", moved: "https://elsewhere.example/", actions: SHOP });
  const r = await mapPage({ task: id, cwd, browser });
  assert.deepEqual(r.closed, { outcome: "stopped", reason: "the page moved to another site while it was mapped (https://elsewhere.example)" });
  assert.equal((await readRecords(cwd, "https://shop.example/")).length, 1);
});

test("a walk that starts on a file names the file when a page leaves it", async () => {
  const shop = stubPage("http://localhost:3000/", SHOP);
  const step = await readStep({ page: shop, step: 2, width: 390, home: "null", homeName: "the local file C:\\site\\a.html" });
  assert.equal(step.actions[0].reason, "the page left the site: it is on http://localhost:3000, not on the local file C:\\site\\a.html");
  assert.ok(!step.actions[0].reason.includes("null"));
});

test("a continue to a page of the same origin maps normally", async () => {
  const { cwd, id, answerFor } = await shopWalk();
  await answerFor(1, "e2");
  const { step } = await mapPage({ task: id, cwd, browser: stubBrowser({ url: "https://www.shop.example/about", actions: SHOP }).browser });
  assert.equal(step.stopPage, false);
  // The About link is this page now, so it is a control.
  assert.deepEqual(step.actions.map((a) => a.act), ["follow", "stop", "stop"]);
});

test("readStep: with no home (step 1) the final origin is the site; with a home another origin stops", async () => {
  const shop = stubPage("https://www.shop.example/", SHOP);
  assert.equal((await readStep({ page: shop, step: 1, width: 390 })).stopPage, false);
  assert.equal((await readStep({ page: shop, step: 2, width: 390, home: "https://www.shop.example" })).stopPage, false);
  const off = await readStep({ page: shop, step: 2, width: 390, home: "https://shop.example" });
  assert.equal(off.stopPage, true);
  assert.ok(off.actions.every((a) => a.act === "stop"));
});

// ---- real browser ----

const readJson = async (file) => JSON.parse(await fs.readFile(file, "utf8"));

test("step 1 on task-home.html writes both images and a numbered map", opts, async () => {
  const cwd = await project();
  const browser = await sharedBrowser();
  const { manifest, step } = await mapPage({ target: "./task-home.html", piece: "Home", cwd, browser });
  assert.ok(path.isAbsolute(manifest.dir));
  for (const f of ["step-1.png", "step-1-marked.png", "step-1.json", "step-1.tester.json", "tester.md", "task.json"]) {
    await fs.access(path.join(manifest.dir, f));
  }
  const png = await fs.readFile(path.join(manifest.dir, "step-1-marked.png"));
  assert.equal(png.subarray(1, 4).toString(), "PNG");
  const map = await readJson(path.join(manifest.dir, "step-1.json"));
  assert.deepEqual(map, step);
  assert.equal(map.local, true);
  assert.equal(map.width, 390);
  assert.deepEqual(
    map.actions.map((a) => [a.id, a.selector, a.act]),
    [
      ["e1", "a#nav-about", "follow"],
      ["e2", "a#nav-prices", "follow"],
      ["e3", "button#hamburger", "act"],
      ["e4", "a#hero-cta", "follow"],
      // A same-page anchor is a control; a mailto link leaves.
      ["e5", "a#hero-role", "act"],
      // Another origin leaves, even from a local page.
      ["e6", "a#far-link", "leave"],
      ["e7", "a#mail", "leave"],
    ],
  );
  assert.equal(map.offered.firstView, map.actions.filter((a) => a.firstView).length);
  assert.equal(map.offered.total, 7);
  const saved = await readJson(path.join(manifest.dir, "task.json"));
  assert.equal(saved.taskId, manifest.taskId);
  assert.equal(saved.piece, "Home");
  assert.equal(saved.task, "send a message");
  assert.equal(saved.audience, "Adults in Brazil, 30 to 60, on a phone, booking a visit between other tasks.");
  assert.equal(saved.closed, null);
  assert.deepEqual(saved.answers, []);
  assert.deepEqual(saved.steps, [{ n: 1, target: "./task-home.html", url: map.url, local: true, map: "step-1.json", first: "step-1.png", marked: "step-1-marked.png" }]);
  const found = await findTask(cwd, manifest.taskId);
  assert.equal(found.target, "./task-home.html");
  assert.equal(found.dir, manifest.dir);
  assert.equal(path.basename(path.dirname(found.dir)), found.folderKey);
});

test("continuing a task follows only the chosen link", opts, async () => {
  const cwd = await project();
  const browser = await sharedBrowser();
  const { manifest } = await mapPage({ target: "./task-home.html", piece: "Home", cwd, browser, width: 1000 });
  const id = manifest.taskId;
  await rejectsWith(mapPage({ task: id, cwd, browser: noBrowserUse }), "Step 1 of task");
  const file = path.join(manifest.dir, "task.json");
  const answer = (chose, outcome = "continue") => ({ taskId: id, step: 1, tester: "t", chose, considered: [], hesitated: false, hesitation: "", why: "", outcome, remembered: "" });
  const write = async (a) => fs.writeFile(file, JSON.stringify({ ...(await readJson(file)), answers: [a] }, null, 2));

  // A follow takes its address from the map; another URL is refused, naming the step.
  await write(answer("e4"));
  await rejectsWith(mapPage({ task: id, target: "./task-home.html", cwd, browser: noBrowserUse }), "Step 1 chose e4");
  await rejectsWith(mapPage({ task: id, width: 390, cwd, browser: noBrowserUse }), "keeps its width");
  // An action on a local page needs the screen it leads to, and only a local one.
  await write(answer("e3"));
  await rejectsWith(mapPage({ task: id, cwd, browser: noBrowserUse }), "Step 1 chose e3");
  await rejectsWith(mapPage({ task: id, target: "https://example.com/", cwd, browser: noBrowserUse }), "is not local");
  // A leave ends the walk.
  await write(answer("e7"));
  await rejectsWith(mapPage({ task: id, cwd, browser: noBrowserUse }), "Step 1 chose e7");
  await write(answer("e99"));
  await rejectsWith(mapPage({ task: id, cwd, browser: noBrowserUse }), "is not in the map of step 1");

  await write(answer("e4"));
  const { step, manifest: m2 } = await mapPage({ task: id, cwd, browser });
  assert.equal(step.step, 2);
  assert.equal(step.width, 1000);
  assert.equal(step.url, pathToFileURL(path.join(cwd, "task-form.html")).href);
  assert.equal(m2.steps.length, 2);
  // On a local page that posts to a real site, the form's controls stop; the local form's button acts.
  const acts = Object.fromEntries(step.actions.map((a) => [a.selector, [a.act, a.reason]]));
  for (const s of ["input#visitor", "input#agree", "select#day", "button#send", "input#img-send", "button#reset-btn"]) assert.deepEqual(acts[s], ["stop", STOP_FORM], s);
  for (const s of ["button#next", "input#search", "summary#faq", "div#tab"]) assert.deepEqual(acts[s], ["act", null], s);
  const tester = await fs.readFile(path.join(m2.dir, "tester.md"), "utf8");
  assert.ok(tester.includes('Step 1: you chose e4 ("Book now").'), tester);

  // A closed task takes no new step.
  await fs.writeFile(file, JSON.stringify({ ...(await readJson(file)), closed: { outcome: "done", at: "2026-11-26T00:00:00.000Z", reason: "" } }, null, 2));
  await rejectsWith(mapPage({ task: id, cwd, browser: noBrowserUse }), "is closed");
});

test("the page is left as it was", opts, async () => {
  const cwd = await project();
  const real = await sharedBrowser();
  const seen = {};
  const state = (page) =>
    page.evaluate(() => ({
      values: [...document.querySelectorAll("input, select, textarea")].map((el) => [el.value, el.checked, el.selectedIndex]),
      href: location.href,
      history: history.length,
    }));
  // The real browser, watched: the state right after the load and right before the context closes.
  const browser = {
    newContext: async (o) => {
      const ctx = await real.newContext(o);
      const newPage = ctx.newPage.bind(ctx);
      ctx.newPage = async () => {
        const page = await newPage();
        const goto = page.goto.bind(page);
        page.goto = async (...args) => {
          const r = await goto(...args);
          seen.before = await state(page);
          return r;
        };
        return page;
      };
      const close = ctx.close.bind(ctx);
      ctx.close = async () => {
        const page = ctx.pages()[0];
        seen.after = await state(page);
        seen.events = await page.evaluate(() => window.__events);
        seen.marks = await page.evaluate(() => document.getElementById("lazuli-map-marks") !== null);
        seen.rest = await page.evaluate(() => document.getElementById("lazuli-at-rest") !== null);
        return close();
      };
      return ctx;
    },
  };
  await mapPage({ target: "./task-form.html", piece: "Form", cwd, browser });
  assert.deepEqual(seen.events, { submit: 0, input: 0, change: 0, click: 0, keydown: 0 });
  assert.deepEqual(seen.after, seen.before);
  assert.equal(seen.marks, false);
  assert.equal(seen.rest, false);
});

test("tester.md names only the step files", opts, async () => {
  const cwd = await project();
  const browser = await sharedBrowser();
  const { manifest } = await mapPage({ target: "./task-home.html", piece: "Home", cwd, browser });
  const text = await fs.readFile(path.join(manifest.dir, "tester.md"), "utf8");
  for (const f of ["step-1.png", "step-1-marked.png", "step-1.tester.json"]) assert.ok(text.includes(path.join(manifest.dir, f)), f);
  for (const bad of ["step-1.json", "task.json", "LAZULI.md", "report.json", "UNDERSTAND-SECRET", "FEEL-SECRET", "Decision", "Break"]) assert.ok(!text.includes(bad), bad);
  assert.ok(text.includes("You only choose. Nothing is clicked, typed or submitted for you on a site that is not local."));
  assert.ok(text.includes("Adults in Brazil, 30 to 60"));
  assert.ok(text.includes("send a message"));
  assert.ok(text.includes(`{"taskId": "${manifest.taskId}", "step": 1, "tester": "<who you are>", "chose": "<id>|null", "considered": [], "hesitated": true|false, "hesitation": "", "why": "", "outcome": "continue|done|stuck", "remembered": ""}`), text);
  assert.ok(text.includes("page text"), text);
  assert.ok(text.includes("- remembered: one thing from this task so far you would tell a friend tomorrow, in your own words, or empty."), text);
  assert.ok(text.includes("The earlier screens are ones you already saw: you are the same person at every step."), text);
  const tester = await readJson(path.join(manifest.dir, "step-1.tester.json"));
  assert.equal(tester.step, 1);
  for (const a of tester.actions) {
    assert.deepEqual(Object.keys(a), ["id", "kind", "name", "box", "firstView", "href"]);
  }
  assert.ok(!JSON.stringify(tester).includes(LEAVES));
});

// ---- the navigation guard against real servers on hosts that are not local ----

// Generous bound on the /popup hold (see guardServers); the window is normally closed within a few hundred ms.
const POPUP_BOUND_MS = 10000;

// Waits for the second server of a pair. When it cannot listen (macOS has only 127.0.0.1 on loopback, so
// 127.0.0.2 and 127.0.0.3 fail), the first server is closed before the error goes on to the test's skip:
// a server left listening keeps the test process alive after its last test, and the run never ends.
async function closeOnFail(first, second) {
  try {
    return await second;
  } catch (err) {
    await new Promise((r) => first.close(r));
    throw err;
  }
}

// Two servers on loopback addresses the walk treats as not local (only 127.0.0.1 is local): a site and a
// foreign pay page. Each records every request it gets, so a page that never loaded never shows up.
// The hosts are parameters only so a test can make a bind fail on a machine where every alias binds.
async function guardServers(siteHost = "127.0.0.2", payHost = "127.0.0.3") {
  const hits = { site: [], pay: [] };
  const ports = {};
  // /popup holds its load on /hold until its page has closed the window it opened (it calls /closed), or
  // POPUP_BOUND_MS at most, so the window's navigation has been aborted (and counted) before the page loads.
  // The browser sends a window's navigation again about a second after the first abort; the guard counts
  // the window once.
  let release;
  const closed = new Promise((r) => (release = r));
  const html = (body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>t</title></head><body>${body}</body></html>`;
  const make = (host, name, routes) =>
    new Promise((resolve, reject) => {
      const server = http.createServer(async (req, res) => {
        hits[name].push(req.url);
        if (req.url === "/closed") release();
        const r = routes(req.url);
        if (r.wait) await r.wait;
        if (r.location) {
          res.writeHead(302, { Location: r.location });
          res.end();
          return;
        }
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        res.end(html(r.body));
      });
      server.once("error", reject);
      server.listen(0, host, () => resolve(server));
    });
  const site = await make(siteHost, "site", (url) => {
    if (url === "/r/abc") return { location: `http://127.0.0.3:${ports.pay}/AbCdEf` };
    if (url === "/js") return { body: `<a id="home" href="/">Home</a><script>addEventListener("load", () => setTimeout(() => { location.href = "http://127.0.0.3:${ports.pay}/js"; }, 20));</script>` };
    // After the load, a same-site script navigation that redirects (to a page of the same site).
    if (url === "/late") return { body: `<a id="home" href="/">Home</a><script>addEventListener("load", () => setTimeout(() => { location.href = "/hop"; }, 20));</script>` };
    if (url === "/hop") return { location: "/about" };
    if (url === "/to-about") return { location: `http://127.0.0.2:${ports.site}/about` };
    // A window opened on another site at load.
    // The window shows the browser's error page once its navigation is aborted; reading its address then
    // throws, and the page closes it.
    if (url === "/popup") {
      return {
        body: `<a id="home" href="/">Home</a><img src="/hold" alt=""><script>
const w = window.open("http://127.0.0.3:${ports.pay}/AbCdEf", "_blank");
const t = setInterval(() => {
  let gone = !w || w.closed;
  try { gone = gone || w.location.href !== "about:blank"; } catch { gone = true; }
  if (gone) { clearInterval(t); if (w) w.close(); fetch("/closed"); }
}, 10);
</script>`,
      };
    }
    if (url === "/hold") return { wait: Promise.race([closed, new Promise((r) => setTimeout(r, POPUP_BOUND_MS).unref())]), body: "" };
    if (url === "/closed") return { body: "" };
    return { body: '<a id="buy" href="/r/abc">Buy</a> <a id="about" href="/about">About</a>' };
  });
  const pay = await closeOnFail(site, make(payHost, "pay", () => ({ body: "<p>Pay</p><script>fetch('/ran')</script>" })));
  ports.site = site.address().port;
  ports.pay = pay.address().port;
  const close = () => Promise.all([site, pay].map((s) => new Promise((r) => s.close(r))));
  return { hits, base: `http://127.0.0.2:${ports.site}`, close };
}

test("a server redirect to another origin is aborted before the foreign page loads", opts, async (t) => {
  let s;
  try {
    s = await guardServers();
  } catch {
    t.skip("127.0.0.2 and 127.0.0.3 cannot be bound on this machine");
    return;
  }
  try {
    const cwd = await project(LAZULI.replace("./task-home.html", `${s.base}/`));
    const browser = await sharedBrowser();
    const one = await mapPage({ target: `${s.base}/`, piece: "Home", cwd, browser });
    assert.equal(one.step.local, false);
    const buy = one.step.actions.find((a) => a.selector === "a#buy");
    assert.equal(buy.act, "follow");
    await fs.writeFile(path.join(cwd, "a.json"), JSON.stringify(answer(one.manifest.taskId, 1, { chose: buy.id })));
    assert.equal((await recordTaskStep({ cwd, file: "a.json" })).next, `map-page --task ${one.manifest.taskId}`);
    const two = await mapPage({ task: one.manifest.taskId, cwd, browser });
    assert.equal(two.closed.outcome, "stopped");
    assert.ok(two.closed.reason.startsWith("a navigation was stopped before it loaded: it goes to another site (http://127.0.0.3:"), two.closed.reason);
    assert.deepEqual(s.hits.pay, []);
    assert.ok(s.hits.site.includes("/r/abc"));
  } finally {
    await s.close();
  }
});

test("a script navigation to another origin is aborted and the task closes stopped (CLI)", opts, async (t) => {
  let s;
  try {
    s = await guardServers();
  } catch {
    t.skip("127.0.0.2 and 127.0.0.3 cannot be bound on this machine");
    return;
  }
  try {
    const cwd = await project(LAZULI.replace("./task-home.html", `${s.base}/js`));
    // Async: the servers live in this process, so a blocking spawn would leave them unable to answer.
    const run = await promisify(execFile)(process.execPath, [BIN, "map-page", `${s.base}/js`, "--piece", "Home"], { encoding: "utf8", cwd }).then((r) => ({ status: 0, ...r }), (e) => ({ status: e.code, stdout: e.stdout, stderr: e.stderr }));
    assert.equal(run.status, 0, run.stderr);
    assert.ok(run.stdout.startsWith('Task "send a message" stopped after 1 step;'), run.stdout);
    assert.deepEqual(s.hits.pay, []);
    const records = await readRecords(cwd, `${s.base}/js`);
    assert.equal(records.length, 1);
    assert.ok(records[0].data.reason.startsWith("a navigation was stopped before it loaded: it goes to another site (http://127.0.0.3:"), records[0].data.reason);
  } finally {
    await s.close();
  }
});

// ---- a two-step walk end to end (moved from record-task.test.mjs, so that file starts no browser) ----

test("a two-step walk end to end", opts, async () => {
  const cwd = await project(LAZULI.replace("  - Do: send a message", "  - Do: book a visit"));
  const browser = await sharedBrowser();
  const send = async (data) => {
    await fs.writeFile(path.join(cwd, "a.json"), JSON.stringify(data));
    return recordTaskStep({ cwd, file: "a.json" });
  };
  const one = await mapPage({ target: "./task-home.html", piece: "Home", cwd, browser });
  const id = one.manifest.taskId;
  const hero = one.step.actions.find((a) => a.selector === "a#hero-cta");
  const first = await send(answer(id, 1, { chose: hero.id, considered: ["e1"] }));
  assert.equal(first.next, `map-page --task ${id}`);
  const two = await mapPage({ task: id, cwd, browser });
  assert.equal(two.step.step, 2);
  const done = await send(answer(id, 2, { chose: null, outcome: "done", remembered: "the big green button" }));
  assert.equal(done.closed.outcome, "done");
  const records = await readRecords(cwd, "./task-home.html");
  assert.equal(records.length, 1);
  const data = records[0].data;
  assert.equal(data.steps.length, 2);
  assert.deepEqual(data.steps.map((s) => [s.offered, s.total]), [[one.step.offered.firstView, one.step.offered.total], [two.step.offered.firstView, two.step.offered.total]]);
  assert.equal(data.steps[0].chosenName, "Book now");
  assert.equal(data.steps[1].chose, null);
  assert.equal(data.steps[1].scrolled, false);
});

test("a redirect the page starts after it loaded is not followed and the task closes stopped", opts, async (t) => {
  let s;
  try {
    s = await guardServers();
  } catch {
    t.skip("127.0.0.2 and 127.0.0.3 cannot be bound on this machine");
    return;
  }
  try {
    const cwd = await project(LAZULI.replace("./task-home.html", `${s.base}/late`));
    const r = await mapPage({ target: `${s.base}/late`, piece: "Home", cwd, browser: await sharedBrowser() });
    assert.deepEqual(r.closed, { outcome: "stopped", reason: "a navigation was stopped before it loaded: it redirects, and the walk follows a redirect only while it opens the page" });
    assert.ok(!s.hits.site.includes("/about"), JSON.stringify(s.hits.site));
  } finally {
    await s.close();
  }
});

test("a window the page opens on another site never loads", opts, async (t) => {
  let s;
  try {
    s = await guardServers();
  } catch {
    t.skip("127.0.0.2 and 127.0.0.3 cannot be bound on this machine");
    return;
  }
  try {
    const cwd = await project(LAZULI.replace("./task-home.html", `${s.base}/popup`));
    const r = await mapPage({ target: `${s.base}/popup`, piece: "Home", cwd, browser: await sharedBrowser() });
    assert.equal(r.closed, null);
    assert.deepEqual(s.hits.pay, []);
    assert.ok(r.step.notes.includes("1 window the page opened was not loaded."), JSON.stringify(r.step.notes));
  } finally {
    await s.close();
  }
});

// ---- the guard on local targets ----

// A local app on 127.0.0.1 and a pay page on 127.0.0.3, which the walk treats as not local.
async function localServers(payHost = "127.0.0.3") {
  const hits = { app: [], pay: [] };
  const ports = {};
  const html = (body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>t</title></head><body>${body}</body></html>`;
  const make = (host, name, routes) =>
    new Promise((resolve, reject) => {
      const server = http.createServer((req, res) => {
        hits[name].push(req.url);
        const r = routes(req.url);
        if (r.location) {
          res.writeHead(302, { Location: r.location });
          res.end();
          return;
        }
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        res.end(html(r.body));
      });
      server.once("error", reject);
      server.listen(0, host, () => resolve(server));
    });
  const app = await make("127.0.0.1", "app", (url) => {
    if (url === "/r/abc") return { location: `http://127.0.0.3:${ports.pay}/AbCdEf` };
    if (url === "/go") return { location: "/home" };
    return { body: '<a id="about" href="/about">About</a>' };
  });
  const pay = await closeOnFail(app, make(payHost, "pay", () => ({ body: "<p>Pay</p><script>fetch('/ran')</script>" })));
  ports.app = app.address().port;
  ports.pay = pay.address().port;
  const close = () => Promise.all([app, pay].map((s) => new Promise((r) => s.close(r))));
  return { hits, base: `http://127.0.0.1:${ports.app}`, payBase: `http://127.0.0.3:${ports.pay}`, close };
}

// 192.0.2.1 is a documentation address (RFC 5737) that no machine has, so binding it fails everywhere, as
// 127.0.0.3 does on macOS.
test("when the second address cannot be bound, no test server is left listening", async () => {
  const open = () => process.getActiveResourcesInfo().filter((r) => r === "TCPServerWrap").length;
  // A closed server (and the one whose bind failed) gives its handle back a few ticks later, so the count
  // is read again for up to 2 seconds; a server still listening never gives it back.
  const settled = async (most) => {
    for (let i = 0; i < 100 && open() > most; i++) await new Promise((r) => setTimeout(r, 20));
    return open();
  };
  const before = open();
  await assert.rejects(localServers("192.0.2.1"), { code: "EADDRNOTAVAIL" });
  assert.ok((await settled(before)) <= before, "the server on 127.0.0.1 is still listening");
  let s;
  try {
    s = await guardServers("127.0.0.2", "192.0.2.1");
  } catch {}
  // On macOS 127.0.0.2 fails first and nothing listens; elsewhere 127.0.0.2 binds and must be closed again.
  assert.equal(s, undefined, "192.0.2.1 was bound");
  assert.ok((await settled(before)) <= before, "the server on 127.0.0.2 is still listening");
});

test("a local app that redirects to a host that is not local is aborted before that host loads", opts, async (t) => {
  let s;
  try {
    s = await localServers();
  } catch {
    t.skip("127.0.0.3 cannot be bound on this machine");
    return;
  }
  try {
    const cwd = await project(LAZULI.replace("./task-home.html", `${s.base}/r/abc`));
    const r = await mapPage({ target: `${s.base}/r/abc`, piece: "Home", cwd, browser: await sharedBrowser() });
    assert.equal(r.closed.outcome, "stopped");
    assert.ok(r.closed.reason.startsWith("a navigation was stopped before it loaded: it leaves the local app for a site that is not local (http://127.0.0.3:"), r.closed.reason);
    assert.deepEqual(s.hits.pay, []);
    const map = await readJson(path.join(r.manifest.dir, "step-1.json"));
    assert.equal(map.stopPage, true);
    assert.deepEqual(map.actions, []);
  } finally {
    await s.close();
  }
});

test("a local app that redirects to another local page maps that page", opts, async (t) => {
  let s;
  try {
    s = await localServers();
  } catch {
    t.skip("127.0.0.3 cannot be bound on this machine");
    return;
  }
  try {
    const cwd = await project(LAZULI.replace("./task-home.html", `${s.base}/go`));
    const r = await mapPage({ target: `${s.base}/go`, piece: "Home", cwd, browser: await sharedBrowser() });
    assert.equal(r.closed, null);
    assert.equal(r.step.url, `${s.base}/home`);
    assert.equal(r.step.local, true);
    assert.deepEqual(r.step.actions.map((a) => a.act), ["follow"]);
  } finally {
    await s.close();
  }
});

test("a file whose script navigates to a host that is not local is aborted", opts, async (t) => {
  let s;
  try {
    s = await localServers();
  } catch {
    t.skip("127.0.0.3 cannot be bound on this machine");
    return;
  }
  try {
    const cwd = await project();
    await fs.writeFile(path.join(cwd, "leave.html"), `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>t</title></head><body><a href="task-form.html">Form</a><script>addEventListener("load", () => setTimeout(() => { location.href = "${s.payBase}/AbCdEf"; }, 20));</script></body></html>`);
    const r = await mapPage({ target: "./leave.html", piece: "Home", cwd, browser: await sharedBrowser() });
    assert.equal(r.closed.outcome, "stopped");
    assert.ok(r.closed.reason.startsWith("a navigation was stopped before it loaded: it leaves the local app for a site that is not local (http://127.0.0.3:"), r.closed.reason);
    assert.deepEqual(s.hits.pay, []);
  } finally {
    await s.close();
  }
});

test("a navigation stopped during the reveal pass closes with the guard's reason; a reveal bug is thrown", async () => {
  const { cwd, id, answerFor } = await shopWalk();
  await answerFor(1, "e2");
  const about = "https://www.shop.example/about";
  const blocked = stubBrowser({ url: about, actions: SHOP, responses: { [about]: { status: 200 } }, reveal: { navTo: "https://pay.kiwify.com.br/AbCdEf", error: "Execution context was destroyed" } });
  const r = await mapPage({ task: id, cwd, browser: blocked.browser });
  assert.deepEqual(r.closed, { outcome: "stopped", reason: "a navigation was stopped before it loaded: it goes to another site (https://pay.kiwify.com.br), not https://www.shop.example" });
  assert.ok(!blocked.state.fetched.includes("https://pay.kiwify.com.br/AbCdEf"));

  const w2 = await shopWalk();
  await w2.answerFor(1, "e2");
  const bug = stubBrowser({ url: about, actions: SHOP, reveal: { error: "the reveal pass has a bug" } });
  await assert.rejects(mapPage({ task: w2.id, cwd: w2.cwd, browser: bug.browser }), /the reveal pass has a bug/);
  assert.equal(bug.state.gotos.length, 1, "not retried as a navigation failure");
  assert.equal((await readJson(path.join(w2.cwd, ".lazuli", "tasks", (await fs.readdir(path.join(w2.cwd, ".lazuli", "tasks")))[0], w2.id, "task.json"))).closed, null);
});

test("on a site that is not local, an allowed redirect at step 1 is followed in a real browser", opts, async (t) => {
  let s;
  try {
    s = await guardServers();
  } catch {
    t.skip("127.0.0.2 and 127.0.0.3 cannot be bound on this machine");
    return;
  }
  try {
    const cwd = await project(LAZULI.replace("./task-home.html", `${s.base}/to-about`));
    const r = await mapPage({ target: `${s.base}/to-about`, piece: "Home", cwd, browser: await sharedBrowser() });
    assert.equal(r.closed, null);
    assert.equal(r.step.url, `${s.base}/about`);
    assert.equal(r.step.stopPage, false);
  } finally {
    await s.close();
  }
});
