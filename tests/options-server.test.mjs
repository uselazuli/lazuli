import "./helpers/home.mjs";
// The options app server of render-options --wait, browser-free: every test injects the opener, so no browser of the
// person is ever started, and every folder is a temp copy with a space in its name.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DECISION_VERSION, decisionEntries, decisionStamp, validateDecision } from "../src/options-app/decision.mjs";
import { openerCommand } from "../src/options-app/open.mjs";
import { MAX_TIMEOUT_MINUTES, PAGE_DIR, abortOnSigint, serveOptions } from "../src/options-app/server.mjs";
import { spawnSync } from "node:child_process";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const FILES = ["option-1.html", "option-2.html", "option-3.html", "option-4.html", "option-5.html", "option-6.html"];
const MD = "# Project\n\n## Goals\n\n- Piece: Home options\n  - Target: ./opts/*.html\n  - Do: pick a direction\n";
const SENT = new Date("2026-12-07T10:00:00.000Z");

const made = [];
after(async () => {
  for (const dir of made) await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
});

// A project folder holding LAZULI.md (when md is given) and opts/, laid out as render-options --wait leaves it.
async function project({ md = MD } = {}) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli app "));
  made.push(cwd);
  if (md !== null) await fs.writeFile(path.join(cwd, "LAZULI.md"), md);
  const folder = path.join(cwd, "opts");
  await fs.mkdir(path.join(folder, "thumbs"), { recursive: true });
  await fs.writeFile(path.join(folder, "index.html"), '<!doctype html><meta name="generator" content="Lazuli render-options"><title>Options</title>');
  const options = [];
  for (const file of FILES) {
    await fs.writeFile(path.join(folder, file), "<!doctype html><title>option</title><main><h1>Option</h1></main>");
    const stem = file.replace(/\.html$/, "");
    const frames = {};
    for (const w of [1440, 768, 390]) {
      await fs.writeFile(path.join(folder, "thumbs", `${stem}-${w}.png`), PNG);
      frames[String(w)] = { light: `thumbs/${stem}-${w}.png`, dark: `thumbs/${stem}-${w}.png`, darkSame: true, note: null, lines: ["no hints"] };
    }
    options.push({ file, frames, sections: [{ index: 0, selector: "main > h1", top: 0, height: 120 }, { index: 1, selector: "#price", top: 120, height: 400 }] });
  }
  await fs.writeFile(path.join(folder, "options.json"), JSON.stringify({ folder, widths: [1440, 768, 390], options }, null, 2));
  return { cwd, folder };
}

function decision(over = {}) {
  return {
    version: 1,
    kind: "options",
    outcome: "pick",
    pick: FILES[0],
    combine: [],
    options: FILES.map((file, i) => ({
      file,
      status: i === 0 ? "picked" : i === 1 ? "rejected" : "open",
      starred: i === 2,
      comments: i === 2 ? [{ text: "The headline sits well", pin: { width: 1440, scheme: "dark", x: 0.4, y: 0.2 } }, { text: "Too quiet below", pin: null }] : [],
      variation: null,
    })),
    compared: [[FILES[0], FILES[2]]],
    events: [
      { at: "2026-12-07T09:58:00.000Z", type: "view", width: 768, scheme: "light" },
      { at: "2026-12-07T09:59:00.000Z", type: "pick", option: FILES[0] },
    ],
    ...over,
  };
}

// The machine the server is told it runs on, with a display. Whether there is a display to open on is read from the
// platform and the environment before the opener is asked, so a test that injects the opener names a machine with one
// instead of reading the runner's: a Linux runner with no DISPLAY would otherwise fall back to the static page.
const WITH_DISPLAY = { platform: "linux", env: { DISPLAY: ":0" } };

// Starts the server with an opener that only records the URL. Resolves once the URL is known (or the run ended).
async function start(opts) {
  const out = [];
  const err = [];
  let opened;
  const urlKnown = new Promise((resolve) => {
    opened = resolve;
  });
  const aborter = new AbortController();
  const done = serveOptions({
    ...WITH_DISPLAY,
    now: () => SENT,
    signal: aborter.signal,
    stdout: (s) => out.push(s),
    stderr: (s) => err.push(s),
    opener: async (url) => {
      opened(url);
      return true;
    },
    ...opts,
  });
  const url = await Promise.race([urlKnown, done.then(() => null)]);
  return { url, done, out, err, stop: () => aborter.abort() };
}

function request(url, { method = "GET", headers = {}, body, path: p } = {}) {
  const u = new URL(url);
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port: u.port, method, path: p ?? u.pathname, headers: { Host: u.host, ...headers } }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on("error", reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

const post = (url, value, headers = {}) =>
  request(new URL("decision", url).href, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: typeof value === "string" ? value : JSON.stringify(value) });

test("the tests serve the app on a Linux runner that has no display, as they do on any other", async () => {
  const platform = Object.getOwnPropertyDescriptor(process, "platform");
  const display = [process.env.DISPLAY, process.env.WAYLAND_DISPLAY];
  Object.defineProperty(process, "platform", { value: "linux" });
  delete process.env.DISPLAY;
  delete process.env.WAYLAND_DISPLAY;
  try {
    const { folder, cwd } = await project();
    const { url, stop, done } = await start({ folder, cwd });
    assert.match(String(url), /^http:\/\/127\.0\.0\.1:\d+\//, "the app was served and the opener asked");
    stop();
    assert.equal((await done).code, 3);
  } finally {
    Object.defineProperty(process, "platform", platform);
    if (display[0] !== undefined) process.env.DISPLAY = display[0];
    if (display[1] !== undefined) process.env.WAYLAND_DISPLAY = display[1];
  }
});

test("the server listens on 127.0.0.1 only, on a port the system gave, with a token in the path", async () => {
  const { folder, cwd } = await project();
  const { url, stop, done } = await start({ folder, cwd });
  const u = new URL(url);
  assert.equal(u.hostname, "127.0.0.1");
  assert.ok(Number(u.port) > 0);
  assert.match(u.pathname, /^\/[0-9a-f]{32,}\/$/);
  stop();
  assert.equal((await done).code, 3);
});

test("a request without the token, with another Host or another Origin is refused with 403; the same Origin passes", async () => {
  const { folder, cwd } = await project();
  const { url, stop, done } = await start({ folder, cwd });
  const u = new URL(url);
  assert.equal((await request(url, { path: "/" })).status, 403);
  assert.equal((await request(url, { path: "/0123456789abcdef0123456789abcdef/" })).status, 403);
  assert.equal((await request(url, { headers: { Host: `localhost:${u.port}` } })).status, 403);
  assert.equal((await request(url, { headers: { Origin: "http://example.com" } })).status, 403);
  assert.equal((await post(url, decision(), { Origin: `http://localhost:${u.port}` })).status, 403);
  assert.equal((await request(url, { headers: { Origin: `http://127.0.0.1:${u.port}` } })).status, 200);
  stop();
  await done;
});

test("every other route is 404, a path that climbs out of the page folder included", async () => {
  const { folder, cwd } = await project();
  const { url, stop, done } = await start({ folder, cwd });
  assert.equal((await request(new URL("nothing-here", url).href)).status, 404);
  assert.equal((await request(url, { path: `${new URL(url).pathname}..%2F..%2Fpackage.json` })).status, 404);
  assert.equal((await request(new URL("frames/..%5Coptions.json", url).href)).status, 404);
  assert.equal((await request(new URL("frames/option-1.html", url).href)).status, 404);
  assert.equal((await request(url, { method: "DELETE" })).status, 404);
  stop();
  await done;
});

test("the page is served with a strict Content-Security-Policy and no inline script; data and frames come from the folder", async () => {
  const { folder, cwd } = await project();
  const { url, stop, done } = await start({ folder, cwd });
  const page = await request(url);
  assert.equal(page.status, 200);
  assert.match(page.headers["content-type"], /^text\/html/);
  assert.match(page.headers["content-security-policy"], /default-src 'self'/);
  assert.doesNotMatch(page.headers["content-security-policy"], /unsafe-inline/);
  assert.doesNotMatch(page.body.toString(), /<script(?![^>]*\bsrc=)[^>]*>/i);
  const data = JSON.parse((await request(new URL("data.json", url).href)).body.toString());
  assert.equal(data.version, DECISION_VERSION);
  assert.equal(data.kind, "options");
  assert.equal(data.folder, "opts");
  assert.equal(data.piece, "Home options");
  assert.deepEqual(data.widths, [1440, 768, 390]);
  assert.deepEqual(data.options.map((o) => o.file), FILES);
  assert.equal(data.options[0].frames["768"].light, "frames/thumbs/option-1-768.png");
  assert.deepEqual(data.options[0].sections[1], { index: 1, selector: "#price", top: 120, height: 400 });
  const frame = await request(new URL(data.options[0].frames["768"].light, url).href);
  assert.equal(frame.status, 200);
  assert.equal(frame.headers["content-type"], "image/png");
  assert.deepEqual(frame.body, PNG);
  stop();
  await done;
});

test("a valid decision is stored, logged in LAZULI.md, printed alone on stdout, and the server closes", async () => {
  const { folder, cwd } = await project();
  const { url, done, out } = await start({ folder, cwd });
  const res = await post(url, decision({ folder: "elsewhere", sentAt: "1999-01-01T00:00:00.000Z" }));
  assert.equal(res.status, 200);
  const r = await done;
  assert.equal(r.code, 0);
  const file = path.join(folder, "decision-20261207T100000000Z.json");
  assert.equal(r.decisionFile, file);
  const stored = JSON.parse(await fs.readFile(file, "utf8"));
  assert.equal(stored.folder, "opts");
  assert.equal(stored.piece, "Home options");
  assert.equal(stored.sentAt, "2026-12-07T10:00:00.000Z");
  assert.equal(stored.pick, FILES[0]);
  assert.deepEqual(out.join("").trim(), JSON.stringify(stored));
  assert.deepEqual(JSON.parse(out.join("")), stored);
  const md = await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8");
  assert.ok(md.startsWith(MD), md);
  const lines = md.slice(MD.length);
  const measure = "opts/decision-20261207T100000000Z.json";
  for (const entry of [
    "opts, sent 2026-12-07T10:00:00.000Z: picked option-1.html; compared option-1.html with option-3.html; 1 view switch",
    "opts, sent 2026-12-07T10:00:00.000Z: option-2.html rejected",
    'opts, sent 2026-12-07T10:00:00.000Z: option-3.html starred; comment "The headline sits well" pinned at 1440 px dark (0.4, 0.2); comment "Too quiet below"',
  ]) {
    assert.ok(lines.includes(`- Decision: ${entry}\n  - Piece: Home options\n  - Goal: choose among the options\n  - Rule: none\n  - Measure: ${measure}\n`), `${entry}\n---\n${lines}`);
  }
  assert.doesNotMatch(lines, /option-4\.html|option-5\.html|option-6\.html/);
  await assert.rejects(request(url), (e) => e.code === "ECONNREFUSED" || e.code === "ECONNRESET");
});

test("a bad shape gets 400 with the problems and the server stays open", async () => {
  const { folder, cwd } = await project();
  const { url, stop, done, out } = await start({ folder, cwd });
  const bad = await post(url, decision({ version: 2, pick: "missing.html" }));
  assert.equal(bad.status, 400);
  assert.match(bad.body.toString(), /version/);
  assert.equal((await post(url, "{ not json")).status, 400);
  assert.equal((await request(new URL("decision", url).href, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify(decision()) })).status, 415);
  assert.equal((await post(url, JSON.stringify({ pad: "x".repeat(1024 * 1024 + 10) }))).status, 413);
  assert.equal((await request(url)).status, 200);
  stop();
  const r = await done;
  assert.equal(r.code, 3);
  assert.deepEqual(out, []);
  assert.deepEqual((await fs.readdir(folder)).filter((f) => f.startsWith("decision-")), []);
});

test("the timeout ends the wait with code 3 and nothing written", async () => {
  const { folder, cwd } = await project();
  const { done, out, err } = await start({ folder, cwd, timeoutMs: 150 });
  const r = await done;
  assert.equal(r.code, 3);
  assert.equal(r.decision, null);
  assert.deepEqual(out, []);
  assert.match(err.join(""), /No decision was sent/);
  assert.equal(await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8"), MD);
  assert.deepEqual((await fs.readdir(folder)).filter((f) => f.startsWith("decision-")), []);
});

test("a port that cannot be opened falls back to the static index.html and prints mode static", async () => {
  const { folder, cwd } = await project();
  const holder = net.createServer();
  await new Promise((resolve) => holder.listen(0, "127.0.0.1", resolve));
  try {
    const { url, done, out, err } = await start({ folder, cwd, port: holder.address().port });
    assert.equal(url, null);
    const r = await done;
    assert.equal(r.code, 0);
    assert.equal(r.mode, "static");
    assert.equal(out.join(""), '{"mode":"static"}\n');
    assert.ok(err.join("").includes(path.join(folder, "index.html")), err.join(""));
  } finally {
    await new Promise((resolve) => holder.close(resolve));
  }
});

test("an opener that fails or throws falls back to the static page and closes the server", async () => {
  for (const opener of [async () => false, async () => { throw new Error("no opener"); }]) {
    const { folder, cwd } = await project();
    const out = [];
    const err = [];
    let seen;
    const r = await serveOptions({ ...WITH_DISPLAY, folder, cwd, stdout: (s) => out.push(s), stderr: (s) => err.push(s), opener: async (url) => { seen = url; return opener(url); } });
    assert.equal(r.code, 0);
    assert.equal(r.mode, "static");
    assert.equal(out.join(""), '{"mode":"static"}\n');
    assert.match(err.join(""), /could not be opened/);
    await assert.rejects(request(seen));
  }
});

test("with no display the page is not opened and the static page is used; --no-open serves and prints the address", async () => {
  const { folder, cwd } = await project();
  let called = false;
  const out = [];
  const r = await serveOptions({ folder, cwd, platform: "linux", env: {}, stdout: (s) => out.push(s), stderr: () => {}, opener: async () => (called = true) });
  assert.equal(called, false);
  assert.equal(r.mode, "static");
  assert.equal(out.join(""), '{"mode":"static"}\n');

  const err = [];
  const aborter = new AbortController();
  const done = serveOptions({ folder, cwd, platform: "linux", env: {}, open: false, signal: aborter.signal, stdout: () => {}, stderr: (s) => err.push(s), opener: async () => (called = true) });
  for (let i = 0; i < 50 && !/http:\/\/127\.0\.0\.1:\d+\//.test(err.join("")); i++) await new Promise((res) => setTimeout(res, 20));
  const url = err.join("").match(/http:\/\/127\.0\.0\.1:\d+\/[0-9a-f]+\//)[0];
  assert.equal((await request(url)).status, 200);
  aborter.abort();
  assert.equal((await done).code, 3);
  assert.equal(called, false);
});

test("the platform opener: start on Windows, open on macOS, xdg-open with a display, none without one", () => {
  const url = "http://127.0.0.1:5000/abc/";
  assert.deepEqual(openerCommand(url, { platform: "win32", env: {} }), { command: "cmd", args: ["/d", "/s", "/c", `"start "" "${url}""`], verbatim: true });
  assert.deepEqual(openerCommand(url, { platform: "darwin", env: {} }), { command: "open", args: [url] });
  assert.deepEqual(openerCommand(url, { platform: "linux", env: { DISPLAY: ":0" } }), { command: "xdg-open", args: [url] });
  assert.deepEqual(openerCommand(url, { platform: "linux", env: { WAYLAND_DISPLAY: "wayland-0" } }), { command: "xdg-open", args: [url] });
  assert.equal(openerCommand(url, { platform: "linux", env: {} }), null);
});

test("SIGINT aborts the wait: the handler is wired to the aborter and removed after", () => {
  const aborter = new AbortController();
  const before = process.listenerCount("SIGINT");
  const release = abortOnSigint(aborter);
  assert.equal(process.listenerCount("SIGINT"), before + 1);
  process.emit("SIGINT");
  assert.equal(aborter.signal.aborted, true);
  release();
  assert.equal(process.listenerCount("SIGINT"), before);
});

test("no file the page is served from names an http or https address", async () => {
  const found = [];
  async function walk(dir) {
    for (const e of await fs.readdir(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) await walk(p);
      // The SVG namespace names a vocabulary, not an address anything is fetched from.
      else if (/\.(?:html|css|js|svg)$/i.test(e.name) && /https?:\/\//i.test((await fs.readFile(p, "utf8")).replaceAll("http://www.w3.org/2000/svg", ""))) found.push(p);
    }
  }
  await walk(PAGE_DIR);
  assert.deepEqual(found, []);
  assert.ok((await fs.readdir(PAGE_DIR)).includes("index.html"));
});

test("validateDecision names each problem of a bad shape", () => {
  const ctx = { files: FILES, sections: Object.fromEntries(FILES.map((f) => [f, [{ index: 0, selector: "main > h1" }, { index: 1, selector: "#price" }]])), kind: "options" };
  assert.deepEqual(validateDecision(decision(), ctx), []);
  const cases = [
    [{ version: 2 }, /version must be 1/],
    [{ kind: "review" }, /kind must be options/],
    [{ outcome: "maybe" }, /outcome must be/],
    [{ pick: "missing.html" }, /pick names no option/],
    [{ outcome: "none", pick: FILES[0] }, /pick must be null/],
    [{ options: decision().options.slice(1) }, /option-1\.html is missing from options/],
    [{ compared: [[FILES[0], FILES[0]]] }, /compared/],
    [{ events: [{ type: "view" }] }, /events\[0\]/],
    [{ outcome: "combine", pick: null, options: decision().options.map((o) => ({ ...o, status: "open" })), combine: [{ option: FILES[0], section: 5, selector: "x" }] }, /section 5/],
    [{ outcome: "combine", pick: null, options: decision().options.map((o) => ({ ...o, status: "open" })), combine: [] }, /combine needs/],
    [{ outcome: "variation", pick: null, options: decision().options.map((o) => ({ ...o, status: "open" })) }, /variation needs/],
    [{ extra: 1 }, /unknown field extra/],
  ];
  for (const [over, re] of cases) assert.match(validateDecision(decision(over), ctx).join("\n"), re, JSON.stringify(over));
  const badPin = decision();
  badPin.options[2].comments[0].pin = { width: 1440, scheme: "dark", x: 1.2, y: 0.2 };
  assert.match(validateDecision(badPin, ctx).join("\n"), /pin/);
  const hidden = decision();
  hidden.options[2].comments[0].text = "hide <!-- this";
  assert.match(validateDecision(hidden, ctx).join("\n"), /<!--/);
});

test("combine and variation entries quote their sections and notes; the stamp reads the send time", () => {
  assert.equal(decisionStamp("2026-12-07T10:00:00.000Z"), "20261207T100000000Z");
  const d = decision({
    folder: "opts",
    piece: "Home options",
    sentAt: "2026-12-07T10:00:00.000Z",
    outcome: "combine",
    pick: null,
    combine: [{ option: FILES[0], section: 0, selector: "main > h1" }, { option: FILES[1], section: 1, selector: "#price" }],
    compared: [],
    events: [{ at: "x", type: "view" }, { at: "y", type: "view" }],
    options: FILES.map((file) => ({ file, status: "open", starred: false, comments: [], variation: file === FILES[3] ? { note: "warmer ground" } : null })),
  });
  assert.deepEqual(decisionEntries(d).map((e) => e.decision), [
    "opts, sent 2026-12-07T10:00:00.000Z: combined option-1.html section 0 (main > h1), option-2.html section 1 (#price); asked a variation of option-4.html: warmer ground; 2 view switches",
  ]);
  const none = decision({ folder: "opts", sentAt: "2026-12-07T10:00:00.000Z", outcome: "none", pick: null, compared: [], events: [], options: FILES.map((file) => ({ file, status: "open", starred: false, comments: [], variation: null })) });
  assert.deepEqual(decisionEntries(none).map((e) => e.decision), ["opts, sent 2026-12-07T10:00:00.000Z: no option chosen; 0 view switches"]);
});

test("with no options goal the piece is the folder name, with a note; with no LAZULI.md the decision file alone is written", async () => {
  {
    const { folder, cwd } = await project({ md: "# Project\n\n## Goals\n\n- Piece: Home\n  - Target: ./index.html\n" });
    const { url, done, err } = await start({ folder, cwd });
    assert.equal((await post(url, decision())).status, 200);
    const r = await done;
    assert.equal(r.decision.piece, "opts");
    assert.match(err.join(""), /No options goal in LAZULI\.md covers opts; the entries name the folder opts as the piece\./);
    assert.match(await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8"), /- Piece: opts\n/);
  }
  {
    const { folder, cwd } = await project({ md: null });
    const { url, done, err } = await start({ folder, cwd });
    assert.equal((await post(url, decision())).status, 200);
    const r = await done;
    assert.equal(r.code, 0);
    assert.match(err.join(""), /No LAZULI\.md here; the decision is only in opts\/decision-20261207T100000000Z\.json\./);
    await fs.access(r.decisionFile);
  }
});

const bin = fileURLToPath(new URL("../bin/lazuli.mjs", import.meta.url));
const cli = (...args) => spawnSync(process.execPath, [bin, ...args], { encoding: "utf8", timeout: 60000 });

test("--timeout above the longest wait a Node timer holds is refused, by the CLI and by serveOptions", async () => {
  assert.equal(MAX_TIMEOUT_MINUTES, 35791);
  // A folder and a page that do not exist, and --no-open: were the flag ever taken, nothing is rendered or opened.
  const six = path.join(os.tmpdir(), "lazuli no such options folder");
  const message = "--timeout takes at most 35791 minutes, the longest wait a Node timer can hold.";
  for (const args of [["render-options", six, "--wait", "--no-open", "--timeout", "35792"], ["capture", "no-such-page.html", "--wait", "--no-open", "--timeout", "40000"]]) {
    const r = cli(...args);
    assert.equal(r.status, 2, args.join(" "));
    assert.equal(r.stderr.split("\n")[0], message);
    assert.equal(r.stdout, "");
  }
  const { folder, cwd } = await project();
  await assert.rejects(serveOptions({ folder, cwd, timeoutMs: 2 ** 31, opener: async () => true, stdout: () => {}, stderr: () => {} }), (e) => e instanceof RangeError && e.message === message);
});

test("capture takes --wait, --no-open and --timeout; --no-open and --timeout go with --wait", () => {
  for (const [args, message] of [
    [["capture", "no-such-page.html", "--no-open"], "--no-open and --timeout go with --wait."],
    [["capture", "no-such-page.html", "--timeout", "5"], "--no-open and --timeout go with --wait."],
    [["capture", "no-such-page.html", "--wait", "--no-open", "--timeout", "0"], "--timeout needs a number of minutes above 0, for example --timeout 30."],
  ]) {
    const r = cli(...args);
    assert.equal(r.status, 2, args.join(" "));
    assert.equal(r.stderr.split("\n")[0], message);
  }
});

test("a store that fails after Ctrl+C fired still ends the wait with code 3", async () => {
  const { folder, cwd } = await project();
  // The decision file name is taken by a folder, so the store fails.
  await fs.mkdir(path.join(folder, "decision-20261207T100000000Z.json"));
  const aborter = new AbortController();
  const out = [];
  let opened;
  const urlKnown = new Promise((resolve) => (opened = resolve));
  const done = serveOptions({
    ...WITH_DISPLAY,
    folder,
    cwd,
    signal: aborter.signal,
    stdout: (s) => out.push(s),
    stderr: () => {},
    opener: async (u) => (opened(u), true),
    // The send time is read once the decision is taken: Ctrl+C lands while it is being stored.
    now: () => (aborter.abort(), SENT),
  });
  const url = await urlKnown;
  const res = await post(url, decision());
  assert.equal(res.status, 500);
  const r = await Promise.race([done, new Promise((resolve) => setTimeout(() => resolve("hung"), 3000))]);
  assert.notEqual(r, "hung");
  assert.equal(r.code, 3);
  assert.deepEqual(out, []);
  assert.equal(await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8"), MD);
});

test("a body whose Content-Length is past the cap is refused at once with 413", async () => {
  const { folder, cwd } = await project();
  const { url, stop, done } = await start({ folder, cwd });
  const u = new URL(url);
  const res = await new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port: u.port, method: "POST", path: `${u.pathname}decision`, headers: { Host: u.host, "Content-Type": "application/json", "Content-Length": String(64 * 1024 * 1024) } }, (r) => {
      r.resume();
      r.on("end", () => resolve(r.statusCode));
    });
    req.on("error", reject);
    // Only a few bytes are sent: the answer must not wait for the rest.
    req.write("{");
  });
  assert.equal(res, 413);
  assert.equal((await request(url)).status, 200);
  stop();
  await done;
});

test("frames are served by their path in the folder, and data.json keeps to the three frame widths", async () => {
  const { folder, cwd } = await project();
  const stored = JSON.parse(await fs.readFile(path.join(folder, "options.json"), "utf8"));
  const OTHER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9, 9, 9]);
  await fs.mkdir(path.join(folder, "more"), { recursive: true });
  await fs.writeFile(path.join(folder, "more", "option-1-768.png"), OTHER);
  stored.options[1].frames["768"].dark = "more/option-1-768.png";
  stored.options[1].frames["768"].darkSame = false;
  stored.options[0].frames["1600"] = { light: "thumbs/option-1-768.png", dark: "thumbs/option-1-768.png", darkSame: true, note: null, lines: [] };
  stored.widths = [1600, 1440, 768, 390];
  await fs.writeFile(path.join(folder, "options.json"), JSON.stringify(stored));
  const { url, stop, done } = await start({ folder, cwd });
  const data = JSON.parse((await request(new URL("data.json", url).href)).body.toString());
  assert.deepEqual(data.widths, [1440, 768, 390]);
  assert.deepEqual(Object.keys(data.options[0].frames).sort(), ["1440", "390", "768"]);
  assert.equal(data.options[1].frames["768"].dark, "frames/more/option-1-768.png");
  assert.deepEqual((await request(new URL(data.options[1].frames["768"].dark, url).href)).body, OTHER);
  assert.deepEqual((await request(new URL(data.options[0].frames["768"].light, url).href)).body, PNG);
  stop();
  await done;
});

// A capture folder as capture --wait leaves it: capture.json with its frames, under .lazuli/captures.
const REVIEW_MD = "# Project\n\n## Goals\n\n- Piece: Home\n  - Target: ./index.html\n  - Do: book a visit\n";
async function captured() {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli review "));
  made.push(cwd);
  await fs.writeFile(path.join(cwd, "LAZULI.md"), REVIEW_MD);
  await fs.writeFile(path.join(cwd, "index.html"), "<!doctype html><title>page</title>");
  const dir = path.join(cwd, ".lazuli", "captures", "index-html", "20261207T095000000Z");
  await fs.mkdir(dir, { recursive: true });
  const frames = {};
  for (const w of [1440, 768, 390]) {
    await fs.writeFile(path.join(dir, `first-${w}.png`), PNG);
    await fs.writeFile(path.join(dir, `first-${w}-dark.png`), PNG);
    frames[String(w)] = { light: `first-${w}.png`, dark: `first-${w}-dark.png`, darkSame: false, note: null, lines: [] };
  }
  await fs.writeFile(path.join(dir, "capture.json"), JSON.stringify({ target: "index.html", captureId: "20261207T095000000Z", widths: [1440, 768, 390], frames, notes: [] }));
  return { cwd, dir };
}

const reviewDecision = (over = {}) => ({
  version: 1,
  kind: "review",
  outcome: "variation",
  pick: null,
  combine: [],
  options: [{ file: "index.html", status: "open", starred: true, comments: [{ text: "The button hides", pin: { width: 390, scheme: "light", x: 0.5, y: 0.9 } }], variation: { note: "make the booking button stand out" } }],
  compared: [],
  events: [{ at: "2026-12-07T09:59:00.000Z", type: "view", width: 390, scheme: "light" }],
  ...over,
});

test("a review decision has one page, no pick, compare or combine, and asks a change or nothing", () => {
  const ctx = { files: ["index.html"], kind: "review" };
  assert.deepEqual(validateDecision(reviewDecision(), ctx), []);
  assert.deepEqual(validateDecision(reviewDecision({ outcome: "none", options: [{ ...reviewDecision().options[0], variation: null }] }), ctx), []);
  for (const [over, re] of [
    [{ outcome: "pick", pick: "index.html", options: [{ ...reviewDecision().options[0], status: "picked" }] }, /a review takes the outcome variation or none/],
    [{ options: [{ ...reviewDecision().options[0], status: "rejected" }] }, /a review keeps the page open/],
    [{ outcome: "combine", combine: [{ option: "index.html", section: 0, selector: "main" }] }, /a review takes the outcome variation or none/],
  ]) {
    assert.match(validateDecision(reviewDecision(over), ctx).join("\n"), re, JSON.stringify(over));
  }
  const entries = decisionEntries({ ...reviewDecision(), folder: ".lazuli/captures/index-html/20261207T095000000Z", piece: "Home", sentAt: "2026-12-07T10:00:00.000Z" });
  assert.deepEqual(entries.map((e) => e.decision), [
    ".lazuli/captures/index-html/20261207T095000000Z, sent 2026-12-07T10:00:00.000Z: asked a change of index.html: make the booking button stand out; 1 view switch",
    '.lazuli/captures/index-html/20261207T095000000Z, sent 2026-12-07T10:00:00.000Z: index.html starred; comment "The button hides" pinned at 390 px light (0.5, 0.9)',
  ]);
  const none = decisionEntries({ ...reviewDecision({ outcome: "none", events: [] }), options: [{ file: "index.html", status: "open", starred: false, comments: [], variation: null }], folder: "c", piece: "Home", sentAt: "t" });
  assert.deepEqual(none.map((e) => e.decision), ["c, sent t: no change asked; 0 view switches"]);
});

test("the review app serves one capture, takes the decision into the capture folder and logs it under the page's goal", async () => {
  const { cwd, dir } = await captured();
  const { url, done, out } = await start({ folder: dir, cwd, kind: "review" });
  const data = JSON.parse((await request(new URL("data.json", url).href)).body.toString());
  assert.equal(data.kind, "review");
  assert.equal(data.piece, "Home");
  assert.equal(data.folder, ".lazuli/captures/index-html/20261207T095000000Z");
  assert.deepEqual(data.widths, [1440, 768, 390]);
  assert.deepEqual(data.options.map((o) => o.file), ["index.html"]);
  assert.equal(data.options[0].frames["390"].dark, "frames/first-390-dark.png");
  assert.deepEqual(data.options[0].sections, []);
  assert.equal((await request(new URL(data.options[0].frames["390"].dark, url).href)).status, 200);
  assert.equal((await request(new URL("frames/capture.json", url).href)).status, 404);
  assert.equal((await post(url, reviewDecision({ kind: "options" }))).status, 400);
  assert.equal((await post(url, reviewDecision())).status, 200);
  const r = await done;
  assert.equal(r.code, 0);
  assert.equal(r.decisionFile, path.join(dir, "decision-20261207T100000000Z.json"));
  assert.deepEqual(JSON.parse(out.join("")), JSON.parse(await fs.readFile(r.decisionFile, "utf8")));
  const md = await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8");
  assert.ok(md.includes("- Decision: .lazuli/captures/index-html/20261207T095000000Z, sent 2026-12-07T10:00:00.000Z: asked a change of index.html: make the booking button stand out; 1 view switch\n  - Piece: Home\n  - Goal: review the page\n  - Rule: none\n  - Measure: .lazuli/captures/index-html/20261207T095000000Z/decision-20261207T100000000Z.json\n"), md);
});

test("the review app falls back to the capture folder when it cannot be opened", async () => {
  const { cwd, dir } = await captured();
  const out = [];
  const err = [];
  const r = await serveOptions({ ...WITH_DISPLAY, folder: dir, cwd, kind: "review", stdout: (s) => out.push(s), stderr: (s) => err.push(s), opener: async () => false });
  assert.equal(r.mode, "static");
  assert.equal(out.join(""), '{"mode":"static"}\n');
  assert.ok(err.join("").includes(`The capture pictures are in ${dir}`), err.join(""));
});
