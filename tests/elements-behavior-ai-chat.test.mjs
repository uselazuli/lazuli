// The behavior of the ai elements (chat-bubble, thinking, tool-call, source-chip, model-picker, approval-card), in a
// real browser: who is speaking said in words, long unbroken text wrapping, the thinking line that stops by 4.8 s and
// at once when reduced motion is asked for (also after load), the tool call as a disclosure with its status in words,
// the source as a named link, the model picker as a labelled native select, and the approval card's two real buttons,
// consequence and summary, with nothing focused by default. Each page holds the element alone in the Swiss look on
// the synthetic Brand, with the classic runtime and the element script, as visual-check builds it.
import "./helpers/home.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { barePage, copyFonts, loadItems, presetLook } from "../scripts/look-pages.mjs";
import { itemScripts } from "../src/commands/show-catalog.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";
import { motionSeen, watchMotion } from "./helpers/motion.mjs";

const dir = await mkdtemp(join(tmpdir(), "lazuli-elements-behavior-ai-"));
after(() => rm(dir, { recursive: true, force: true }));
const { elements } = await loadItems();
const byId = (id) => elements.find((e) => e.id === id);

// One page with the element in a form; extra markup (filled already) can follow it inside the same main.
async function pageFor(id, form, { extra = "", lookName = "Swiss", theme = "light", rtl = false } = {}) {
  const item = byId(id);
  assert.ok(item, `the element ${id} is loaded`);
  const look = await presetLook(lookName);
  let html = await barePage({ item, form, look, theme, rel: "./", scripts: await itemScripts([item]) });
  if (rtl) html = html.replace("<html", '<html dir="rtl"');
  if (extra) html = html.replace("\n</main>", `\n${extra}\n</main>`);
  const file = join(dir, `${id}--${form}--${Math.random().toString(36).slice(2)}.html`);
  await writeFile(file, html);
  return pathToFileURL(file).href;
}

async function open(url, { reduced = false, clock = false, javaScriptEnabled = true, width = 1280 } = {}) {
  const context = await (await sharedBrowser()).newContext({ viewport: { width, height: 800 }, reducedMotion: reduced ? "reduce" : "no-preference", javaScriptEnabled });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  if (clock) await page.clock.install();
  await page.goto(url, { waitUntil: "load" });
  return { context, page, errors };
}

await copyFonts(dir);

// chat-bubble

for (const [form, from] of [["received", "Workshop assistant"], ["sent", "You"]]) {
  test(`chat-bubble ${form}: the sender is a word in the accessible text, not only a side or a color`, { skip: noBrowser }, async () => {
    const { context, page, errors } = await open(await pageFor("chat-bubble", form));
    try {
      const root = page.locator('[data-element="chat-bubble"]');
      assert.equal(await root.getAttribute("data-form"), form);
      const from_ = root.locator('[data-part="from"]');
      assert.equal((await from_.textContent()).trim(), from);
      assert.ok(await from_.isVisible(), "the sender's name is shown");
      assert.match(await root.ariaSnapshot(), new RegExp(from));
      assert.equal(await root.locator("time").count(), 1);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}

test("chat-bubble: the two forms sit on opposite sides, and each still names its sender", { skip: noBrowser }, async () => {
  const sent = '<article data-element="chat-bubble" data-form="sent"><p data-part="meta"><span data-part="from">You</span> <time data-part="time" datetime="2026-03-14T10:41">10:41</time></p><div data-part="body"><p>Can you fit my bike in?</p></div></article>';
  const { context, page } = await open(await pageFor("chat-bubble", "received", { extra: sent }));
  try {
    const sides = await page.evaluate(() => {
      const [a, b] = document.querySelectorAll('[data-element="chat-bubble"] [data-part="body"]');
      const main = document.querySelector("main").getBoundingClientRect();
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      return { receivedStart: Math.round(ra.left - main.left), sentEnd: Math.round(main.right - rb.right), sentStart: Math.round(rb.left - main.left) };
    });
    assert.ok(sides.sentStart > sides.receivedStart, `the sent block starts further in: ${JSON.stringify(sides)}`);
  } finally {
    await context.close();
  }
});

for (const form of ["received", "sent"]) {
  test(`chat-bubble ${form} at 390: a long unbroken word wraps inside the message`, { skip: noBrowser }, async () => {
    const { context, page } = await open(await pageFor("chat-bubble", form), { width: 390 });
    try {
      const s = await page.evaluate(() => {
        const body = document.querySelector('[data-element="chat-bubble"] [data-part="body"]');
        body.querySelector("p").textContent = `Track it here: https://workshop.example/track/${"BK4821QT".repeat(20)}`;
        const root = document.querySelector('[data-element="chat-bubble"]').getBoundingClientRect();
        return { overflow: body.scrollWidth - body.clientWidth, right: root.right, page: document.documentElement.scrollWidth, width: innerWidth };
      });
      assert.ok(s.overflow <= 1, `no sideways overflow in the message: ${JSON.stringify(s)}`);
      assert.ok(s.right <= s.width + 1 && s.page <= s.width, `the message stays inside the view: ${JSON.stringify(s)}`);
    } finally {
      await context.close();
    }
  });
}

// thinking

const thinking = (page) =>
  page.evaluate(() => {
    const el = document.querySelector('[data-element="thinking"]');
    return { ready: el.hasAttribute("data-lz-ready"), moving: el.hasAttribute("data-moving"), running: el.getAnimations({ subtree: true }).filter((a) => a.playState === "running").length };
  });

test("thinking: a status in words; it moves while the script runs it, rests on a whole cycle by 4.8 s, and its words never change", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("thinking", "inline"), { clock: true });
  try {
    await page.evaluate(() => {
      window.__changes = 0;
      new MutationObserver((list) => (window.__changes += list.length)).observe(document.querySelector('[data-element="thinking"]'), { subtree: true, childList: true, characterData: true });
    });
    const first = await thinking(page);
    assert.deepEqual({ ready: first.ready, moving: first.moving }, { ready: true, moving: true });
    assert.ok(first.running > 0, "the draft lines move");
    await page.clock.runFor(2000);
    assert.equal((await thinking(page)).moving, true, "still moving at 2 s");
    await page.clock.runFor(2801);
    assert.deepEqual(await thinking(page), { ready: true, moving: false, running: 0 }, "at rest by 4.8 s");
    await page.clock.runFor(10000);
    assert.deepEqual(await thinking(page), { ready: true, moving: false, running: 0 }, "it does not start again on its own");
    assert.equal(await page.evaluate(() => window.__changes), 0, "the words are written once, never re-announced");
    // A full stop kept in the line of text, not drawn, parts the two: heard as two sentences, with no stray space.
    assert.equal(await page.getByRole("status").ariaSnapshot(), "- status: Thinking. Checking the parts list for your bike");
    // No live region that loops: the status is the only live part.
    assert.equal(await page.locator('[data-element="thinking"] [aria-live]').count(), 0);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("thinking under reduced motion: the script runs, nothing moves, the three draft lines stand drawn", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("thinking", "inline"), { reduced: true });
  try {
    assert.deepEqual(await thinking(page), { ready: true, moving: false, running: 0 });
    const lines = await page.evaluate(() => [...document.querySelectorAll('[data-element="thinking"] [data-part="line"]')].map((l) => Math.round(l.getBoundingClientRect().width)));
    assert.equal(lines.length, 3);
    assert.ok(lines.every((w) => w > 0), `each line is drawn: ${lines}`);
    assert.ok(await page.getByRole("status").isVisible());
  } finally {
    await context.close();
  }
});

test("thinking: reduced motion asked for after load stops the motion at once, and nothing moves after", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("thinking", "inline"));
  try {
    assert.equal((await thinking(page)).moving, true);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.waitForFunction(() => !document.querySelector('[data-element="thinking"]').hasAttribute("data-moving"), null, { timeout: 2000 });
    assert.deepEqual(await thinking(page), { ready: true, moving: false, running: 0 });
    await watchMotion(page, '[data-element="thinking"]', { subtree: true });
    await page.evaluate(() => new Promise((done) => setTimeout(done, 300)));
    assert.deepEqual(await motionSeen(page, { none: true }), []);
    // Asked for again with reduced motion still on: it stays still.
    await page.evaluate(() => {
      const el = document.querySelector('[data-element="thinking"]');
      el.hidden = true;
      el.hidden = false;
    });
    await page.evaluate(() => new Promise((done) => setTimeout(done, 100)));
    assert.equal((await thinking(page)).moving, false);
  } finally {
    await context.close();
  }
});

test("thinking: the still motion look turned on after load stops it too", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("thinking", "inline"));
  try {
    assert.equal((await thinking(page)).moving, true);
    await page.evaluate(() => document.documentElement.setAttribute("data-lz-motion", "still"));
    await page.waitForFunction(() => !document.querySelector('[data-element="thinking"]').hasAttribute("data-moving"), null, { timeout: 2000 });
    assert.equal((await thinking(page)).running, 0);
  } finally {
    await context.close();
  }
});

test("thinking at rest: the drawing is a short paragraph (two full lines and a shorter last one), not a sort or filter mark", { skip: noBrowser }, async () => {
  for (const reduced of [false, true]) {
    const { context, page } = await open(await pageFor("thinking", "inline"), { reduced });
    try {
      if (!reduced) await page.waitForFunction(() => !document.querySelector('[data-element="thinking"]').hasAttribute("data-moving"), null, { timeout: 8000 });
      const w = await page.evaluate(() => [...document.querySelectorAll('[data-element="thinking"] [data-part="line"]')].map((l) => Math.round(l.getBoundingClientRect().width * 10) / 10));
      assert.equal(w.length, 3);
      assert.equal(w[0], w[1], `the first two lines are full and equal: ${w}`);
      assert.ok(w[2] > 0 && w[2] <= w[0] * 0.7, `the last line is clearly shorter: ${w}`);
    } finally {
      await context.close();
    }
  }
});

test("thinking with JavaScript off: no motion at all, the words and the drawing shown", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("thinking", "inline"), { javaScriptEnabled: false });
  try {
    const s = await page.evaluate(() => {
      const el = document.querySelector('[data-element="thinking"]');
      return { running: el.getAnimations({ subtree: true }).length, text: el.textContent.replace(/\s+/g, " ").trim() };
    });
    assert.equal(s.running, 0);
    assert.match(s.text, /Thinking/);
  } finally {
    await context.close();
  }
});

// tool-call

test("tool-call: a native disclosure; Enter and Space on the summary open and close it; the status is a word", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("tool-call", "row"));
  try {
    const root = page.locator('[data-element="tool-call"]');
    assert.equal(await root.evaluate((el) => el.tagName), "DETAILS");
    const summary = root.locator("summary");
    assert.match((await summary.textContent()).replace(/\s+/g, " "), /Done/);
    assert.equal(await root.evaluate((el) => el.open), false, "closed at rest");
    await summary.focus();
    await page.keyboard.press("Enter");
    assert.equal(await root.evaluate((el) => el.open), true);
    await root.locator('[data-part="detail"]').waitFor({ state: "visible", timeout: 2000 });
    await page.keyboard.press("Space");
    assert.equal(await root.evaluate((el) => el.open), false);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("tool-call: the chevron turns when it opens, and at once under reduced motion", { skip: noBrowser }, async () => {
  for (const reduced of [false, true]) {
    const { context, page } = await open(await pageFor("tool-call", "row"), { reduced });
    try {
      await watchMotion(page, '[data-element="tool-call"] [data-part="chevron"]');
      await page.locator('[data-element="tool-call"] summary').click();
      const seen = await motionSeen(page, { none: reduced });
      if (reduced) assert.deepEqual(seen, [], "nothing moves under reduced motion");
      else assert.ok(seen.length > 0, "the chevron turns");
      const turned = await page.evaluate(() => getComputedStyle(document.querySelector('[data-element="tool-call"] [data-part="chevron"]')).rotate);
      assert.notEqual(turned, "none", "the open chevron is turned");
    } finally {
      await context.close();
    }
  }
});

// The ground under the pointer, as rgb, read through a canvas so any color syntax compares.
const rgbOf = (page, css) =>
  page.evaluate((c) => {
    const x = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    x.fillStyle = c;
    x.fillRect(0, 0, 1, 1);
    return [...x.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  }, css);
const luminance = ([r, g, b]) => {
  const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const ratio = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

for (const lookName of ["Swiss", "Studio", "Circuit"]) {
  for (const theme of ["light", "dark"]) {
    test(`tool-call ${lookName} ${theme}: hovering the summary changes the frame's edge, not only the ground`, { skip: noBrowser }, async () => {
      const { context, page } = await open(await pageFor("tool-call", "row", { lookName, theme }));
      try {
        const edge = () => page.locator('[data-element="tool-call"]').evaluate((el) => getComputedStyle(el).borderTopColor);
        await page.mouse.move(0, 0);
        const rest = await rgbOf(page, await edge());
        await page.locator('[data-element="tool-call"] summary').hover();
        // Read once the edge's transition has run out.
        await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
        const hover = await rgbOf(page, await edge());
        const r = ratio(rest, hover);
        assert.ok(r >= 1.4, `the edge takes the action color on hover: rest ${rest}, hover ${hover}, ratio ${r.toFixed(2)}`);
      } finally {
        await context.close();
      }
    });
  }
}

for (const rtl of [false, true]) {
  test(`tool-call ${rtl ? "right to left" : "left to right"}: the chevron points to the end edge closed and down open`, { skip: noBrowser }, async () => {
    const { context, page } = await open(await pageFor("tool-call", "row", { rtl }), { reduced: true });
    try {
      // The chevron's tip in its own drawing points to +x; apply the computed rotate and scale (CSS order: rotate, then scale).
      const tip = () =>
        page.evaluate(() => {
          const cs = getComputedStyle(document.querySelector('[data-element="tool-call"] [data-part="chevron"]'));
          const deg = cs.rotate === "none" ? 0 : parseFloat(cs.rotate);
          const [sx, sy = sx] = cs.scale === "none" ? [1, 1] : cs.scale.split(" ").map(Number);
          const p = new DOMMatrix().rotate(deg).scale(sx, sy).transformPoint(new DOMPoint(1, 0));
          return [Math.round(p.x), Math.round(p.y)];
        });
      assert.deepEqual(await tip(), [rtl ? -1 : 1, 0], "closed: toward the end edge");
      await page.locator('[data-element="tool-call"] summary').click();
      assert.deepEqual(await tip(), [0, 1], "open: down");
    } finally {
      await context.close();
    }
  });
}

// source-chip

test("source-chip: a real link named by its title and host; the mark is hidden from assistive technology", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("source-chip", "chip"));
  try {
    const link = page.getByRole("link", { name: "Brake pad wear guide, parts.example", exact: true });
    assert.equal(await link.count(), 1);
    assert.equal(await link.evaluate((el) => el.tagName), "A");
    assert.ok((await link.getAttribute("href")).length > 0);
    assert.equal(await page.locator('[data-element="source-chip"] [data-part="mark"]').getAttribute("aria-hidden"), "true");
    const box = await link.boundingBox();
    assert.ok(box.height >= 24, `24 px tall at least: ${box.height}`);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("source-chip number: the shown numeral is in the link's name, with the title read after it", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("source-chip", "number"));
  try {
    const link = page.getByRole("link", { name: "1 Brake pad wear guide, parts.example", exact: true });
    assert.equal(await link.count(), 1);
    const box = await link.boundingBox();
    assert.ok(box.height >= 24 && box.width >= 24, `24 px at least: ${JSON.stringify(box)}`);
  } finally {
    await context.close();
  }
});

test("source-chip pressed: the letter tile stays visible on the pressed ground", { skip: noBrowser }, async () => {
  for (const theme of ["light", "dark"]) {
    const { context, page } = await open(await pageFor("source-chip", "chip", { theme }));
    try {
      const link = page.locator('[data-element="source-chip"]');
      await link.hover();
      await page.mouse.down();
      const [chip, tile] = await link.evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el.querySelector('[data-part="mark"]')).backgroundColor]);
      const r = ratio(await rgbOf(page, chip), await rgbOf(page, tile));
      // Released off the link, so the press does not follow it.
      await page.mouse.move(0, 0);
      await page.mouse.up();
      assert.ok(r >= 1.15, `${theme}: the tile differs from the pressed chip: ${chip} vs ${tile}, ratio ${r.toFixed(2)}`);
    } finally {
      await context.close();
    }
  }
});

// model-picker

test("model-picker: a native select with a visible label; the keyboard picks a model", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("model-picker", "compact"));
  try {
    const select = page.getByLabel("Model");
    assert.equal(await select.evaluate((el) => el.tagName), "SELECT");
    assert.ok(await page.locator('[data-element="model-picker"] label').isVisible(), "the label is shown");
    assert.equal(await select.locator("option").count(), 3);
    assert.equal(await select.inputValue(), "brisk");
    await select.focus();
    // Space opens the picker on every system; Enter does not on macOS (there the arrows open it instead).
    await page.keyboard.press("Space");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    assert.equal(await select.inputValue(), "balanced");
    const box = await select.boundingBox();
    assert.ok(box.height >= 24, `24 px tall at least: ${box.height}`);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

// approval-card

test("approval-card: a named form with the consequence in words, a summary, and two real buttons; nothing focused at load, the safe choice first", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("approval-card", "card"));
  try {
    const form = page.getByRole("form", { name: "Cancel Dana's Saturday booking?" });
    assert.equal(await form.count(), 1);
    const described = await form.evaluate((el) => document.getElementById(el.getAttribute("aria-describedby")).textContent.replace(/\s+/g, " ").trim());
    assert.match(described, /Cannot be undone/);
    assert.match(described, /goes back on sale/);
    assert.equal(await form.locator('[data-part="summary"] dt').count(), 3);
    const buttons = form.getByRole("button");
    assert.equal(await buttons.count(), 2);
    assert.deepEqual(await buttons.evaluateAll((list) => list.map((b) => [b.tagName, b.type, b.textContent.trim()])), [
      ["BUTTON", "submit", "Keep booking"],
      ["BUTTON", "submit", "Cancel booking"],
    ]);
    assert.equal(await page.evaluate(() => document.activeElement === document.body), true, "nothing takes focus at load");
    assert.equal(await page.locator("[autofocus]").count(), 0);
    // The description as assistive technology gets it: the badge's word and the sentence, parted by a full stop, no stray space.
    const cdp = await context.newCDPSession(page);
    const { nodes } = await cdp.send("Accessibility.getFullAXTree");
    const node = nodes.find((n) => n.role?.value === "form");
    assert.equal(node?.description?.value, "Cannot be undone. The 9:00 slot goes back on sale and Dana gets a text saying the booking is off.");
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), "Keep booking", "the first stop is the safe choice");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

for (const width of [1440, 390]) {
  test(`approval-card at ${width}: the consequence sentence starts on its own start edge, not wrapped under the badge`, { skip: noBrowser }, async () => {
    const { context, page } = await open(await pageFor("approval-card", "card"), { width });
    try {
      const s = await page.evaluate(() => {
        const p = document.querySelector('[data-element="approval-card"] [data-part="consequence"]');
        const words = p.querySelector('[data-part="words"]');
        const start = p.getBoundingClientRect().left + parseFloat(getComputedStyle(p).paddingLeft);
        const lines = [...words.getClientRects()].map((r) => Math.round(r.left - start));
        return { lines };
      });
      assert.ok(s.lines.length > 0 && s.lines.every((x) => Math.abs(x) <= 1), `every line of the sentence starts at the same edge: ${JSON.stringify(s)}`);
    } finally {
      await context.close();
    }
  });
}
