// The options app page: what it is made of, how it reads under check-design, and a keyboard-only decision sent through
// the real server. The server is started with open: false, so no browser of the person is ever opened; the frames are
// synthetic pages drawn here and screenshot in the shared test browser.
import "./helpers/home.mjs";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { checkDesign } from "../src/commands/check-design.mjs";
import { validateDecision } from "../src/options-app/decision.mjs";
import { PAGE_DIR, serveOptions } from "../src/options-app/server.mjs";
import { QUICK_AREAS } from "./helpers/areas.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

const WIDTHS = [1440, 768, 390];
const HEIGHT = 900;
const MD = "# Project\n\n## Goals\n\n- Piece: Home options\n  - Target: ./opts/*.html\n  - Do: choose a direction for the home page\n";

// Six synthetic options, each a different arrangement of the same blocks, with a dark scheme of their own.
const OPTIONS = [
  { file: "option-1-wide.html", body: '<header id="top"><h1>Plain tools for careful work</h1></header><section id="proof"><p>Three studios use it every day.</p></section>', grid: "1fr" },
  { file: "option-2-split.html", body: '<header id="top"><h1>Plain tools</h1><p>For careful work.</p></header><aside id="side"><p>Read the notes</p></aside>', grid: "2fr 1fr" },
  { file: "option-3-stack.html", body: '<section id="lead"><h1>Careful work</h1></section><section id="list"><p>One</p><p>Two</p><p>Three</p></section>', grid: "1fr" },
  { file: "option-4-number.html", body: '<header id="top"><p class="big">36</p><h1>skills in one kit</h1></header>', grid: "1fr 2fr" },
  { file: "option-5-quiet.html", body: '<main id="quiet"><h1>Less, placed well</h1></main>', grid: "1fr" },
  { file: "option-6-columns.html", body: '<section id="a"><h1>Left</h1></section><section id="b"><h1>Right</h1></section>', grid: "1fr 1fr" },
];
const SECTIONS = [
  [{ index: 0, selector: "#top", top: 0, height: 520 }, { index: 1, selector: "#proof", top: 520, height: 380 }],
  [{ index: 0, selector: "#top", top: 0, height: 900 }],
  [{ index: 0, selector: "#lead", top: 0, height: 400 }, { index: 1, selector: "#list", top: 400, height: 500 }],
  [{ index: 0, selector: "#top", top: 0, height: 900 }],
  [{ index: 0, selector: "#quiet", top: 0, height: 900 }],
  [{ index: 0, selector: "#a", top: 0, height: 900 }, { index: 1, selector: "#b", top: 0, height: 900 }],
];
const optionHtml = (o, i) =>
  `<!doctype html><html><head><style>body{margin:0;min-height:100vh;display:grid;grid-template-columns:${o.grid};gap:24px;padding:48px;box-sizing:border-box;font:20px/1.4 system-ui;background:hsl(${i * 50} 40% 94%);color:#111}h1{font-size:${48 + i * 8}px;margin:0}.big{font-size:160px;margin:0}@media (prefers-color-scheme: dark){body{background:hsl(${i * 50} 30% 12%);color:#eee}}</style></head><body>${o.body}</body></html>`;

const made = [];
after(async () => {
  for (const dir of made) await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
});

// A project with LAZULI.md and opts/ laid out as render-options --wait leaves it: options.json with frames and
// sections, and the frame pictures in thumbs/.
async function project() {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli page "));
  made.push(cwd);
  await fs.writeFile(path.join(cwd, "LAZULI.md"), MD);
  const folder = path.join(cwd, "opts");
  await fs.mkdir(path.join(folder, "thumbs"), { recursive: true });
  await fs.writeFile(path.join(folder, "index.html"), "<!doctype html><title>Options</title>");
  const browser = await sharedBrowser();
  const options = [];
  for (const [i, o] of OPTIONS.entries()) {
    const html = optionHtml(o, i);
    await fs.writeFile(path.join(folder, o.file), html);
    const stem = o.file.replace(/\.html$/, "");
    const frames = {};
    for (const w of WIDTHS) {
      const entry = { darkSame: false, note: w < 1440 ? `the option is 1440 px wide; this ${w} px view is a crop` : null, lines: [`scale ${(1.5 + i / 4).toFixed(1)}x text, ${2 + i}x area; empty ${40 + i * 5}%, spread 0.${i + 2}`, i === 3 ? "hints UR2" : "no hints"] };
      for (const scheme of ["light", "dark"]) {
        const context = await browser.newContext({ viewport: { width: w, height: HEIGHT }, colorScheme: scheme });
        const page = await context.newPage();
        await page.setContent(html);
        const name = `${stem}-${w}${scheme === "dark" ? "-dark" : ""}.png`;
        await fs.writeFile(path.join(folder, "thumbs", name), await page.screenshot());
        await context.close();
        entry[scheme] = `thumbs/${name}`;
      }
      frames[String(w)] = entry;
    }
    options.push({ file: o.file, frames, sections: SECTIONS[i] });
  }
  await fs.writeFile(path.join(folder, "options.json"), JSON.stringify({ folder, widths: WIDTHS, height: HEIGHT, options }, null, 2));
  return { cwd, folder };
}

// The real server with no opener: the address is read from stderr.
async function serve({ cwd, folder, kind = "options" }) {
  const out = [];
  const err = [];
  const aborter = new AbortController();
  const done = serveOptions({ folder, cwd, kind, open: false, signal: aborter.signal, stdout: (s) => out.push(s), stderr: (s) => err.push(s) });
  let url = null;
  for (let i = 0; i < 200 && !url; i++) {
    url = err.join("").match(/http:\/\/127\.0\.0\.1:\d+\/[0-9a-f]+\//)?.[0] ?? null;
    if (!url) await new Promise((r) => setTimeout(r, 20));
  }
  assert.ok(url, `the server printed its address: ${err.join("")}`);
  return { url, done, out, err, stop: () => aborter.abort() };
}

const read = (name) => fs.readFile(path.join(PAGE_DIR, name), "utf8");

test("the page carries its fonts with their licenses, the stone and the small symbol as favicon", async () => {
  const css = await read("app.css");
  const html = await read("index.html");
  for (const family of ["schibsted-grotesk", "jetbrains-mono"]) {
    const ofl = await read(`fonts/${family}/OFL.txt`);
    assert.match(ofl, /SIL OPEN FONT LICENSE Version 1\.1/i, `${family} carries OFL.txt`);
  }
  const urls = [...css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)].map((m) => m[1]);
  assert.ok(urls.some((u) => /schibsted-grotesk\/.+\.woff2$/.test(u)), "app.css loads Schibsted Grotesk");
  assert.ok(urls.some((u) => /jetbrains-mono\/.+\.woff2$/.test(u)), "app.css loads JetBrains Mono");
  for (const u of urls) await fs.access(path.join(PAGE_DIR, u));
  assert.match(css, /font-family:\s*"Schibsted Grotesk"/);
  assert.match(css, /font-family:\s*"JetBrains Mono"/);
  assert.match(html, /<link rel="icon" href="simbolo-simples\.svg" type="image\/svg\+xml">/);
  assert.match(html, /src="stone-128\.png"/);
  await fs.access(path.join(PAGE_DIR, "stone-128.png"));
  // The page is Lazuli's own: no inline script or style, so the strict policy of the server holds.
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/);
  assert.doesNotMatch(html, /\sstyle=/);
});

let shared;
before(async () => {
  if (!noBrowser) shared = await project();
});

test("check-design reads the served page at 1440, 768 and 390, light and dark, with no fail and no hint", { skip: noBrowser, timeout: 900000 }, async () => {
  const server = await serve(shared);
  try {
    const browser = await sharedBrowser();
    const outDir = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-page-report-"));
    made.push(outDir);
    for (const [scheme, target] of [["light", server.url], ["dark", `${server.url}?theme=dark`]]) {
      const r = await checkDesign({ target, cwd: shared.cwd, widths: WIDTHS, browser, areas: QUICK_AREAS, sheets: false, out: path.join(outDir, `report-${scheme}.json`) });
      const found = r.findings.filter((f) => f.level === "fail" || f.level === "hint").map((f) => `${scheme} ${f.level} ${f.ruleId} at ${f.width}: ${f.message}`);
      assert.deepEqual(found, [], `${scheme}: ${found.join("\n")}`);
    }
  } finally {
    server.stop();
    await server.done;
  }
});

// Tab until the focused element is the one asked for (by its accessible name or label), as a person with a
// keyboard would; never a click. Only controls count: the page body or a view holds every name in its text.
async function tabTo(page, name, { max = 200 } = {}) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press("Tab");
    const here = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || !el.matches("button, textarea, input, select, summary, a[href]")) return "";
      const labelled = el.getAttribute("aria-label") ?? (el.labels?.[0]?.textContent ?? "");
      return `${labelled}|${el.textContent ?? ""}`.replace(/\s+/g, " ").trim();
    });
    if (here.includes(name)) return;
  }
  throw new Error(`no focusable element named "${name}" within ${max} tabs`);
}

const statusText = (page) => page.locator('[role="status"]').first().textContent();

test("a keyboard-only run picks, compares two, opens options to star, pin a comment and ask a variation, and sends a decision of the version 1 shape", { skip: noBrowser, timeout: 300000 }, async () => {
  const { cwd, folder } = await project();
  const server = await serve({ cwd, folder });
  const browser = await sharedBrowser();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const requests = [];
  context.on("request", (r) => requests.push(r.url()));
  try {
    const page = await context.newPage();
    await page.goto(server.url, { waitUntil: "load" });
    await page.locator(".card").first().waitFor();
    // The fonts load from the page folder.
    const fonts = await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([document.fonts.load('400 18px "Schibsted Grotesk"'), document.fonts.load('400 14px "JetBrains Mono"')]);
      return [document.fonts.check('400 18px "Schibsted Grotesk"'), document.fonts.check('400 14px "JetBrains Mono"'), [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family)];
    });
    assert.equal(fonts[0] && fonts[1], true, `fonts loaded: ${JSON.stringify(fonts)}`);
    assert.ok(fonts[2].some((f) => /Schibsted Grotesk/.test(f)) && fonts[2].some((f) => /JetBrains Mono/.test(f)), JSON.stringify(fonts[2]));

    // The frames switch to 768 and to dark.
    await tabTo(page, "768");
    await page.keyboard.press("Space");
    assert.match(await statusText(page), /768/);
    await tabTo(page, "Dark frames");
    await page.keyboard.press("Space");
    assert.match(await statusText(page), /dark/i);

    // Pick option 2, star option 3.
    await tabTo(page, "Pick option-2-split.html");
    await page.keyboard.press("Enter");
    assert.match(await statusText(page), /option-2-split\.html is picked/);
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-pressed")), "true", "focus stays on the pick button");

    // Two options side by side: the second Compare opens them; Escape closes the view.
    await tabTo(page, "Compare option-1-wide.html");
    await page.keyboard.press("Enter");
    await tabTo(page, "Compare option-4-number.html");
    await page.keyboard.press("Enter");
    assert.match(await statusText(page), /Comparing option-1-wide.html with option-4-number.html/);
    assert.equal(await page.evaluate(() => document.getElementById("compare").open), true);
    assert.equal(await page.locator("#compare-frames img").count(), 2);
    await page.keyboard.press("Escape");
    assert.equal(await page.evaluate(() => document.getElementById("compare").open), false);

    // Option 3 opens in full: star it.
    await tabTo(page, "Open 03 option-3-stack.html");
    await page.keyboard.press("Enter");
    assert.equal(await page.evaluate(() => document.getElementById("focus").open), true);
    await tabTo(page, "Star option-3-stack.html");
    await page.keyboard.press("Enter");
    assert.match(await statusText(page), /starred/);

    // A pin on option 3: place it with the arrow keys and Enter, then write the comment.
    await tabTo(page, "Place a pin on option-3-stack.html");
    await page.keyboard.press("Enter");
    for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowRight");
    for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Enter");
    assert.match(await statusText(page), /Pin placed/);
    await page.keyboard.type("The headline needs more room");
    await tabTo(page, "Add comment on option-3-stack.html");
    await page.keyboard.press("Enter");
    assert.match(await statusText(page), /Comment added/);
    const commentText = await page.locator('#focus [data-file="option-3-stack.html"] .comments').textContent();
    assert.match(commentText, /The headline needs more room/);
    assert.match(commentText, /768 px, dark/);

    // Next option twice: a variation of option 5. Escape closes the view.
    await tabTo(page, "Next option");
    await page.keyboard.press("Enter");
    await tabTo(page, "Next option");
    await page.keyboard.press("Enter");
    await tabTo(page, "Ask for a variation of option-5-quiet.html");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Try a warmer ground");
    await tabTo(page, "Save the variation of option-5-quiet.html");
    await page.keyboard.press("Enter");
    assert.match(await statusText(page), /Variation asked/);
    // Option 6 is set aside.
    await tabTo(page, "Next option");
    await page.keyboard.press("Enter");
    await tabTo(page, "Set aside option-6-columns.html");
    await page.keyboard.press("Enter");
    assert.match(await statusText(page), /option-6-columns\.html is set aside/);
    await page.keyboard.press("Escape");
    assert.equal(await page.evaluate(() => document.getElementById("focus").open), false);

    // Send.
    await tabTo(page, "Send the decision");
    await page.keyboard.press("Enter");
    const result = await server.done;
    assert.equal(result.code, 0);
    await page.waitForFunction(() => /Sent/.test(document.querySelector('[role="status"]')?.textContent ?? ""));

    const stored = JSON.parse(await fs.readFile(result.decisionFile, "utf8"));
    assert.deepEqual(JSON.parse(server.out.join("").trim()), stored);
    const files = OPTIONS.map((o) => o.file);
    assert.deepEqual(validateDecision(stored, { files, sections: Object.fromEntries(files.map((f, i) => [f, SECTIONS[i]])), kind: "options" }), []);
    assert.deepEqual(Object.keys(stored), ["version", "kind", "folder", "piece", "sentAt", "outcome", "pick", "combine", "options", "compared", "events"]);
    assert.equal(stored.version, 1);
    assert.equal(stored.piece, "Home options");
    assert.equal(stored.outcome, "pick");
    assert.equal(stored.pick, "option-2-split.html");
    const by = Object.fromEntries(stored.options.map((o) => [o.file, o]));
    assert.equal(by["option-2-split.html"].status, "picked");
    assert.equal(by["option-3-stack.html"].starred, true);
    assert.equal(by["option-3-stack.html"].comments.length, 1);
    const [comment] = by["option-3-stack.html"].comments;
    assert.equal(comment.text, "The headline needs more room");
    assert.equal(comment.pin.width, 768);
    assert.equal(comment.pin.scheme, "dark");
    assert.ok(comment.pin.x > 0.5 && comment.pin.x <= 1 && comment.pin.y < 0.5 && comment.pin.y >= 0, JSON.stringify(comment.pin));
    assert.deepEqual(by["option-5-quiet.html"].variation, { note: "Try a warmer ground" });
    assert.equal(by["option-6-columns.html"].status, "rejected");
    assert.deepEqual(stored.options.filter((o) => o.status === "rejected").map((o) => o.file), ["option-6-columns.html"]);
    const types = stored.events.map((e) => e.type);
    assert.deepEqual(stored.compared, [["option-1-wide.html", "option-4-number.html"]]);
    for (const t of ["view", "pick", "compare", "open", "star", "pin", "comment", "variation", "reject", "close", "send"]) assert.ok(types.includes(t), `events hold ${t}: ${types.join(", ")}`);
    assert.deepEqual(stored.events.filter((e) => e.type === "view").map((e) => [e.width, e.scheme]), [[768, "light"], [768, "dark"]]);
    // LAZULI.md got the entries.
    const md = await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8");
    assert.match(md, /picked option-2-split\.html/);
    assert.match(md, /The headline needs more room/);

    // Every request the page made stayed on 127.0.0.1.
    const port = new URL(server.url).port;
    const away = requests.filter((u) => !u.startsWith(`http://127.0.0.1:${port}/`) && !u.startsWith("data:"));
    assert.deepEqual(away, []);
    assert.ok(requests.length > 0);
  } finally {
    await context.close();
    server.stop();
    await server.done;
  }
});

// The review of one page, as capture --wait leaves it: one card, no pick, set aside or compare; the person stars it,
// pins a comment, asks a change and sends.
test("a keyboard-only review stars the page, pins a comment, asks a change and sends a review decision", { skip: noBrowser, timeout: 300000 }, async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli review page "));
  made.push(cwd);
  await fs.writeFile(path.join(cwd, "LAZULI.md"), "# Project\n\n## Goals\n\n- Piece: Home\n  - Target: ./index.html\n  - Do: book a visit\n");
  const html = optionHtml(OPTIONS[0], 0);
  await fs.writeFile(path.join(cwd, "index.html"), html);
  const folder = path.join(cwd, ".lazuli", "captures", "index-html", "20261207T095000000Z");
  await fs.mkdir(folder, { recursive: true });
  const browser = await sharedBrowser();
  const frames = {};
  for (const w of WIDTHS) {
    frames[String(w)] = { darkSame: false, note: null, lines: [] };
    for (const scheme of ["light", "dark"]) {
      const context = await browser.newContext({ viewport: { width: w, height: HEIGHT }, colorScheme: scheme });
      const shot = await context.newPage();
      await shot.setContent(html);
      const name = `first-${w}${scheme === "dark" ? "-dark" : ""}.png`;
      await fs.writeFile(path.join(folder, name), await shot.screenshot());
      await context.close();
      frames[String(w)][scheme] = name;
    }
  }
  await fs.writeFile(path.join(folder, "capture.json"), JSON.stringify({ target: "index.html", captureId: "20261207T095000000Z", widths: WIDTHS, frames, notes: [] }));
  const server = await serve({ cwd, folder, kind: "review" });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await page.goto(server.url, { waitUntil: "load" });
    await page.locator(".card").first().waitFor();
    assert.equal(await page.locator(".card").count(), 1);
    for (const name of ["Pick index.html", "Set aside index.html", "Compare index.html"]) assert.equal(await page.locator(`[aria-label="${name}"]`).count(), 0, name);

    await tabTo(page, "Star index.html");
    await page.keyboard.press("Enter");
    assert.match(await statusText(page), /index\.html is starred/);
    await tabTo(page, "Open 01 index.html");
    await page.keyboard.press("Enter");
    assert.equal(await page.evaluate(() => document.getElementById("focus").open), true);
    await tabTo(page, "Place a pin on index.html");
    await page.keyboard.press("Enter");
    for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    assert.match(await statusText(page), /Pin placed/);
    await page.keyboard.type("The button hides below the fold");
    await tabTo(page, "Add comment on index.html");
    await page.keyboard.press("Enter");
    assert.match(await statusText(page), /Comment added to index\.html, pinned at 1440 px, light/);
    await tabTo(page, "Ask for a change to index.html");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Make the booking button stand out");
    await tabTo(page, "Save the change of index.html");
    await page.keyboard.press("Enter");
    assert.match(await statusText(page), /Change asked of index\.html/);
    await page.keyboard.press("Escape");
    await tabTo(page, "Send the decision");
    await page.keyboard.press("Enter");
    const result = await server.done;
    assert.equal(result.code, 0);

    const stored = JSON.parse(await fs.readFile(result.decisionFile, "utf8"));
    assert.deepEqual(validateDecision(stored, { files: ["index.html"], kind: "review" }), []);
    assert.equal(stored.kind, "review");
    assert.equal(stored.outcome, "variation");
    assert.deepEqual(stored.compared, []);
    const [one] = stored.options;
    assert.equal(one.status, "open");
    assert.equal(one.starred, true);
    assert.equal(one.comments[0].text, "The button hides below the fold");
    assert.deepEqual([one.comments[0].pin.width, one.comments[0].pin.scheme], [1440, "light"]);
    assert.ok(one.comments[0].pin.y > 0.5, JSON.stringify(one.comments[0].pin));
    assert.deepEqual(one.variation, { note: "Make the booking button stand out" });
    assert.match(await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8"), /Make the booking button stand out/);
  } finally {
    await context.close();
    server.stop();
    await server.done;
  }
});

// By the mouse and the accessibility tree, as a screen reader reaches the page: every control is found by its role and
// name and activated with a click. Option 4 is set aside, a pin is set in the Across and Down fields and placed by a
// click on the mark (a screen reader in browse mode clicks, it sends no Enter), a second by Place the pin here, and two
// sections of two options are combined.
test("by role and click: set aside, two pins set by their fields, sections of two options combined, sent as a combine decision", { skip: noBrowser, timeout: 300000 }, async () => {
  const { cwd, folder } = await project();
  const server = await serve({ cwd, folder });
  const browser = await sharedBrowser();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto(server.url, { waitUntil: "load" });
    await page.locator(".card").first().waitFor();
    const view = page.locator("#focus");
    const close = () => view.getByRole("button", { name: "Close", exact: true }).click();

    await page.getByRole("button", { name: "Open 04 option-4-number.html" }).click();
    await view.getByRole("button", { name: "Set aside option-4-number.html" }).click();
    assert.match(await statusText(page), /option-4-number\.html is set aside/);
    await close();

    await page.getByRole("button", { name: "Open 01 option-1-wide.html" }).click();
    await view.getByRole("button", { name: "Place a pin on option-1-wide.html" }).click();
    await view.getByRole("spinbutton", { name: "Across, % of the frame width" }).fill("25");
    await view.getByRole("spinbutton", { name: "Down, % of the frame height" }).fill("75");
    const mark = view.getByRole("button", { name: "Pin spot on option-1-wide.html, 25% across, 75% down" });
    assert.equal(await mark.count(), 1, "the mark names the spot set in the fields");
    await mark.click();
    assert.match(await statusText(page), /Pin placed at 25% across, 75% down on the 1440 px light frame/);
    await view.getByRole("textbox", { name: "Comment" }).fill("Move the proof up");
    await view.getByRole("button", { name: "Add comment on option-1-wide.html" }).click();
    assert.match(await statusText(page), /Comment added to option-1-wide\.html, pinned at 1440 px, light/);
    await view.getByRole("button", { name: "Place a pin on option-1-wide.html" }).click();
    await view.getByRole("spinbutton", { name: "Across, % of the frame width" }).fill("10");
    await view.getByRole("spinbutton", { name: "Down, % of the frame height" }).fill("20");
    await view.getByRole("button", { name: "Place the pin on option-1-wide.html at this spot" }).click();
    assert.match(await statusText(page), /Pin placed at 10% across, 20% down/);
    await view.getByRole("textbox", { name: "Comment" }).fill("Less air above the title");
    await view.getByRole("button", { name: "Add comment on option-1-wide.html" }).click();
    await view.locator(".detail:not([hidden])").getByText("Use sections of this option (2)").click();
    await view.getByRole("checkbox", { name: /^Section 1 #top/ }).check();
    assert.match(await statusText(page), /Section 1 of option-1-wide\.html goes into the combination/);
    await close();

    await page.getByRole("button", { name: "Open 03 option-3-stack.html" }).click();
    await view.locator(".detail:not([hidden])").getByText("Use sections of this option (2)").click();
    await view.getByRole("checkbox", { name: /^Section 2 #list/ }).check();
    await close();

    await page.getByRole("button", { name: /^Send the decision/ }).click();
    const result = await server.done;
    assert.equal(result.code, 0);
    const stored = JSON.parse(await fs.readFile(result.decisionFile, "utf8"));
    const files = OPTIONS.map((o) => o.file);
    assert.deepEqual(validateDecision(stored, { files, sections: Object.fromEntries(files.map((f, i) => [f, SECTIONS[i]])), kind: "options" }), []);
    assert.equal(stored.outcome, "combine");
    assert.equal(stored.pick, null);
    assert.deepEqual(stored.combine, [
      { option: "option-1-wide.html", section: 0, selector: "#top" },
      { option: "option-3-stack.html", section: 1, selector: "#list" },
    ]);
    const by = Object.fromEntries(stored.options.map((o) => [o.file, o]));
    assert.equal(by["option-4-number.html"].status, "rejected");
    assert.deepEqual(stored.options.filter((o) => o.status !== "open").map((o) => [o.file, o.status]), [["option-4-number.html", "rejected"]]);
    assert.deepEqual(by["option-1-wide.html"].comments, [
      { text: "Move the proof up", pin: { width: 1440, scheme: "light", x: 0.25, y: 0.75 } },
      { text: "Less air above the title", pin: { width: 1440, scheme: "light", x: 0.1, y: 0.2 } },
    ]);
    const types = stored.events.map((e) => e.type);
    for (const t of ["open", "reject", "pin", "comment", "section", "close", "send"]) assert.ok(types.includes(t), `events hold ${t}: ${types.join(", ")}`);
    assert.deepEqual(stored.events.filter((e) => e.type === "section").map((e) => [e.option, e.section, e.selector, e.on]), [["option-1-wide.html", 0, "#top", true], ["option-3-stack.html", 1, "#list", true]]);
    const md = await fs.readFile(path.join(cwd, "LAZULI.md"), "utf8");
    assert.match(md, /option-4-number\.html/);
    assert.match(md, /#list/);
  } finally {
    await context.close();
    server.stop();
    await server.done;
  }
});
