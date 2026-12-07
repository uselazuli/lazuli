// The behavior of the kinetic text in a real browser: the split reveal, number ticker, word swap, scramble and marker
// each read whole in the first frame and with no script, move only when they first come into view from below (the word
// swap also in the first view, after its first frame), give assistive technology the final text once while they move,
// stop by themselves (the word swap within five seconds), and under reduced motion do not move at all. Each page holds
// the element alone in the Swiss look on the synthetic Brand, with the classic runtime and the element script.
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

const dir = await mkdtemp(join(tmpdir(), "lazuli-elements-behavior-kinetic-text-"));
after(() => rm(dir, { recursive: true, force: true }));
const { elements } = await loadItems();
const byId = (id) => elements.find((e) => e.id === id);

// One page with the element in a form; with `below` the element starts under the first view; `edit` changes the
// page's markup before it is written.
async function pageFor(id, form, { below = false, look = "Swiss", theme = "light", edit = (h) => h } = {}) {
  const item = byId(id);
  let html = edit(await barePage({ item, form, look: await presetLook(look), theme, rel: "./", scripts: await itemScripts([item]) }));
  if (below) html = html.replace('<main class="fixture-family">', '<main class="fixture-family">\n<div style="block-size: 150vh"></div>');
  const file = join(dir, `${id}--${form}--${Math.random().toString(36).slice(2)}.html`);
  await writeFile(file, html);
  return pathToFileURL(file).href;
}

async function open(url, { reduced = false, scripts = true } = {}) {
  const context = await (await sharedBrowser()).newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: reduced ? "reduce" : "no-preference", javaScriptEnabled: scripts });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url, { waitUntil: "load" });
  return { context, page, errors };
}

await copyFonts(dir);
const ROOT = (id) => `[data-element="${id}"]`;
const settle = (page) => page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
const wait = (page, ms) => page.evaluate((t) => new Promise((r) => setTimeout(r, t)), ms);
const scrollTo = (page, id) => page.locator(ROOT(id)).evaluate((el) => el.scrollIntoView({ block: "center" }));

// The text assistive technology gets from an element: its text with aria-hidden and hidden parts left out, spaces
// collapsed. A copy hidden only from sight (clipped) still counts.
const spokenText = (page, id) =>
  page.evaluate((sel) => {
    const walk = (n) => {
      if (n.nodeType === Node.TEXT_NODE) return n.data;
      if (n.nodeType !== Node.ELEMENT_NODE || n.hidden || n.getAttribute("aria-hidden") === "true") return "";
      return [...n.childNodes].map(walk).join("");
    };
    return walk(document.querySelector(sel)).replace(/\s+/g, " ").trim();
  }, ROOT(id));
// The text a sighted reader sees.
const seenText = (page, id) => page.locator(ROOT(id)).evaluate((el) => el.innerText.replace(/\s+/g, " ").trim());
const opacity = (page, id) => page.locator(ROOT(id)).evaluate((el) => Number(getComputedStyle(el).opacity));

// The properties the running animations inside an element move (the runtime builds the ticker's digit columns before
// it puts them in the page, so a watch on the element cannot see them start).
const moving = (page, id) =>
  page.locator(ROOT(id)).evaluate((el) => [...new Set(el.getAnimations({ subtree: true }).flatMap((a) => a.effect.getKeyframes().flatMap((k) => Object.keys(k)).filter((p) => !["offset", "easing", "composite", "computedOffset"].includes(p))))].sort());
const counting = (page) => page.waitForFunction((sel) => document.querySelector(sel).getAttribute("data-state") === "counting", ROOT("number-ticker"));

const SPLIT = "Every bike leaves the stand quieter, cleaner and safer than it came in.";
const SWAP = "Same-week repairs for the bike you ride every day";
const SCRAMBLE = "Your bike is ready to collect";
const MARK = "a free safety check with every service";

test("kinetic text: with no script every element reads its final text whole", { skip: noBrowser }, async () => {
  const cases = [["split-reveal", "lines", SPLIT], ["number-ticker", "figure", "1,284 bikes back on the road this year"], ["word-swap", "rise", SWAP], ["scramble", "resolve", SCRAMBLE], ["marker", "highlight", MARK]];
  for (const [id, form, text] of cases) {
    for (const below of [false, true]) {
      const { context, page } = await open(await pageFor(id, form, { below }), { scripts: false });
      try {
        assert.equal(await seenText(page, id), text, `${id} below=${below}`);
        assert.equal(await spokenText(page, id), text, `${id} below=${below}`);
        assert.equal(await opacity(page, id), 1, id);
      } finally {
        await context.close();
      }
    }
  }
});

test("split-reveal: in the first view it stands still; below it rises in on view and is read as one heading throughout", { skip: noBrowser }, async () => {
  for (const form of ["lines", "words"]) {
    let { context, page, errors } = await open(await pageFor("split-reveal", form));
    try {
      assert.equal(await page.locator(ROOT("split-reveal")).getAttribute("data-lz-ready"), "");
      assert.equal(await opacity(page, "split-reveal"), 1);
      assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
    ({ context, page, errors } = await open(await pageFor("split-reveal", form, { below: true })));
    try {
      await watchMotion(page, ROOT("split-reveal"), { subtree: true });
      await scrollTo(page, "split-reveal");
      const seen = await motionSeen(page);
      assert.ok(seen.includes("transform") && seen.includes("opacity"), `${form}: ${seen}`);
      // While the words move, the heading's text is the sentence, and its name in the accessibility tree is too.
      const words = await page.locator(`${ROOT("split-reveal")} .lz-word`).count();
      assert.ok(words > 1, `${form}: the words move in their own boxes`);
      assert.equal(await spokenText(page, "split-reveal"), SPLIT);
      assert.equal(await page.getByRole("heading", { name: SPLIT, exact: true }).count(), 1);
      await settle(page);
      await page.waitForFunction((sel) => !document.querySelector(sel).querySelector(".lz-word"), ROOT("split-reveal"));
      assert.equal(await page.locator(ROOT("split-reveal")).evaluate((el) => el.childNodes.length), 1, "plain text again");
      assert.equal(await opacity(page, "split-reveal"), 1);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});

test("split-reveal: under reduced motion it is there at once below the view, and nothing moves", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("split-reveal", "lines", { below: true }), { reduced: true });
  try {
    assert.equal(await page.locator(ROOT("split-reveal")).getAttribute("data-lz-ready"), "", "the script ran");
    assert.equal(await opacity(page, "split-reveal"), 1, "not hidden while below");
    await watchMotion(page, ROOT("split-reveal"), { subtree: true });
    await scrollTo(page, "split-reveal");
    assert.deepEqual(await motionSeen(page, { none: true }), []);
    assert.equal(await seenText(page, "split-reveal"), SPLIT);
  } finally {
    await context.close();
  }
});

test("number-ticker: it counts from 0 when it comes into view from below, reads the figure once, and ends on it", { skip: noBrowser }, async () => {
  let { context, page, errors } = await open(await pageFor("number-ticker", "figure"));
  try {
    assert.equal(await page.evaluate(() => document.getAnimations().length), 0, "in the first view it does not count");
    assert.equal(await page.locator(`${ROOT("number-ticker")} [data-part="value"]`).textContent(), "1,284");
  } finally {
    await context.close();
  }
  ({ context, page, errors } = await open(await pageFor("number-ticker", "figure", { below: true })));
  try {
    const root = page.locator(ROOT("number-ticker"));
    assert.equal(await root.locator('[data-part="value"]').textContent(), "1,284", "the final figure before it counts");
    await scrollTo(page, "number-ticker");
    await counting(page);
    assert.deepEqual(await moving(page, "number-ticker"), ["transform"]);
    assert.equal(await spokenText(page, "number-ticker"), "1,284 bikes back on the road this year");
    await page.waitForFunction((sel) => !document.querySelector(sel).hasAttribute("data-state"), ROOT("number-ticker"), { timeout: 5000 });
    assert.equal(await root.locator('[data-part="value"]').evaluate((v) => v.childNodes.length === 1 && v.textContent), "1,284");
    // A new figure set on the root counts from where it stands.
    await root.evaluate((el) => el.setAttribute("data-value", "1,290"));
    await counting(page);
    assert.deepEqual(await moving(page, "number-ticker"), ["transform"]);
    assert.equal(await spokenText(page, "number-ticker"), "1,290 bikes back on the road this year");
    await page.waitForFunction((sel) => !document.querySelector(sel).hasAttribute("data-state"), ROOT("number-ticker"), { timeout: 5000 });
    assert.equal(await root.locator('[data-part="value"]').textContent(), "1,290");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("number-ticker: under reduced motion it never counts and a new figure is written at once", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("number-ticker", "figure", { below: true }), { reduced: true });
  try {
    const root = page.locator(ROOT("number-ticker"));
    assert.equal(await root.getAttribute("data-lz-ready"), "", "the script ran");
    await scrollTo(page, "number-ticker");
    await root.evaluate((el) => el.setAttribute("data-value", "1,290"));
    await wait(page, 100);
    assert.deepEqual(await page.evaluate(() => document.getAnimations().length), 0);
    assert.equal(await root.locator('[data-part="value"]').textContent(), "1,290");
    assert.equal(await root.getAttribute("data-state"), null);
  } finally {
    await context.close();
  }
});

test("word-swap: the first frame reads the resting sentence; it swaps through the earlier words, read once, and rests within 5 s", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("word-swap", "rise"));
  try {
    const start = Date.now();
    // The sentence keeps its shape: the swapping words wrap as one unit at rest and while they move.
    const shape = () => page.locator(ROOT("word-swap")).evaluate((el) => { const r = el.getBoundingClientRect(); const w = el.querySelector('[data-part="word"]').getBoundingClientRect(); return [r.height, Math.round(w.top), Math.round(w.left)]; });
    const rest = await shape();
    // Assistive technology reads the resting sentence at every moment, and the words on the way never.
    const seen = new Set();
    let swapped = false;
    while (Date.now() - start < 6000) {
      assert.equal(await spokenText(page, "word-swap"), SWAP);
      const shown = await page.locator(`${ROOT("word-swap")} [data-part="option"][data-state="in"]`).allTextContents();
      for (const s of shown) seen.add(s);
      if (await page.locator(ROOT("word-swap")).getAttribute("data-state")) {
        swapped = true;
        assert.deepEqual(await shape(), rest);
      }
      else if (swapped) break;
      await wait(page, 80);
    }
    const took = Date.now() - start;
    assert.ok(swapped, "it played");
    assert.ok(seen.has("road bikes") && seen.has("cargo bikes"), [...seen].join(", "));
    assert.ok(took < 5500, `rested after ${took} ms`);
    assert.equal(await seenText(page, "word-swap"), SWAP);
    assert.equal(await page.locator(`${ROOT("word-swap")} [data-part="word"]`).evaluate((w) => w.childNodes.length === 1 && w.textContent), "the bike you ride every day");
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("word-swap: the swap moves with transitions, and under reduced motion it never swaps", { skip: noBrowser }, async () => {
  for (const reduced of [false, true]) {
    const { context, page } = await open(await pageFor("word-swap", "rise", { below: true }), { reduced });
    try {
      assert.equal(await page.locator(ROOT("word-swap")).getAttribute("data-lz-ready"), "", "the script ran");
      await watchMotion(page, ROOT("word-swap"), { subtree: true });
      await scrollTo(page, "word-swap");
      if (reduced) {
        await wait(page, 2000);
        assert.deepEqual(await motionSeen(page, { none: true }), []);
        assert.equal(await page.locator(ROOT("word-swap")).getAttribute("data-state"), null);
        assert.equal(await seenText(page, "word-swap"), SWAP);
      } else {
        const props = await motionSeen(page);
        assert.ok(props.includes("transform") && props.includes("opacity"), props.join());
      }
    } finally {
      await context.close();
    }
  }
});

test("scramble: in the first view it stays whole; below it settles on view within a second, read once, nothing reflows", { skip: noBrowser }, async () => {
  let { context, page, errors } = await open(await pageFor("scramble", "resolve"));
  try {
    await wait(page, 300);
    assert.equal(await page.locator(ROOT("scramble")).getAttribute("data-state"), null);
    assert.equal(await page.locator(ROOT("scramble")).evaluate((el) => el.childNodes.length), 1);
  } finally {
    await context.close();
  }
  ({ context, page, errors } = await open(await pageFor("scramble", "resolve", { below: true })));
  try {
    const root = page.locator(ROOT("scramble"));
    const box = await root.boundingBox();
    await scrollTo(page, "scramble");
    await page.waitForFunction((sel) => document.querySelector(sel).getAttribute("data-state") === "resolving", ROOT("scramble"));
    const start = Date.now();
    assert.ok((await root.locator("[data-glyph]").count()) > 0, "letters show stand-ins");
    assert.equal(await spokenText(page, "scramble"), SCRAMBLE);
    // A stand-in is a letter of the line.
    const glyphs = await root.locator("[data-glyph]").evaluateAll((all) => all.map((g) => g.getAttribute("data-glyph")));
    assert.ok(glyphs.every((g) => SCRAMBLE.includes(g)), glyphs.join(""));
    const during = await root.boundingBox();
    assert.equal(during.height, box.height, "the line keeps its height");
    await page.waitForFunction((sel) => !document.querySelector(sel).hasAttribute("data-state"), ROOT("scramble"), { timeout: 3000 });
    assert.ok(Date.now() - start < 1500, `settled after ${Date.now() - start} ms`);
    assert.equal(await root.evaluate((el) => el.childNodes.length === 1 && el.textContent), SCRAMBLE);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("scramble: under reduced motion it never scrambles", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("scramble", "resolve", { below: true }), { reduced: true });
  try {
    assert.equal(await page.locator(ROOT("scramble")).getAttribute("data-lz-ready"), "", "the script ran");
    await scrollTo(page, "scramble");
    await wait(page, 300);
    assert.equal(await page.locator(ROOT("scramble")).getAttribute("data-state"), null);
    assert.equal(await page.locator(`${ROOT("scramble")} [data-glyph]`).count(), 0);
    assert.equal(await seenText(page, "scramble"), SCRAMBLE);
  } finally {
    await context.close();
  }
});

test("marker: drawn at rest in the first view; below it waits undrawn and draws itself on view; reduced motion shows it drawn", { skip: noBrowser }, async () => {
  for (const form of ["highlight", "underline"]) {
    let { context, page } = await open(await pageFor("marker", form));
    try {
      assert.equal(await page.locator(ROOT("marker")).getAttribute("data-state"), null);
      assert.notEqual(await page.locator(ROOT("marker")).evaluate((m) => getComputedStyle(m).backgroundSize.split(" ")[0]), "0%");
    } finally {
      await context.close();
    }
    ({ context, page } = await open(await pageFor("marker", form, { below: true })));
    try {
      const root = page.locator(ROOT("marker"));
      assert.equal(await root.getAttribute("data-state"), "waiting");
      await watchMotion(page, ROOT("marker"));
      await scrollTo(page, "marker");
      assert.deepEqual(await motionSeen(page), ["background-size"]);
      assert.equal(await root.getAttribute("data-state"), "drawn");
      assert.equal(await spokenText(page, "marker"), MARK);
    } finally {
      await context.close();
    }
    ({ context, page } = await open(await pageFor("marker", form, { below: true }), { reduced: true }));
    try {
      const root = page.locator(ROOT("marker"));
      assert.equal(await root.getAttribute("data-lz-ready"), "", "the script ran");
      assert.equal(await root.getAttribute("data-state"), null);
      await watchMotion(page, ROOT("marker"));
      await scrollTo(page, "marker");
      assert.deepEqual(await motionSeen(page, { none: true }), []);
      assert.notEqual(await root.evaluate((m) => getComputedStyle(m).backgroundSize.split(" ")[0]), "0%");
    } finally {
      await context.close();
    }
  }
});

test("scramble and word-swap: reduced motion or the still look turned on after load, before the element comes into view, stops the play", { skip: noBrowser }, async () => {
  for (const [id, form, text] of [["scramble", "resolve", SCRAMBLE], ["word-swap", "rise", SWAP]]) {
    for (const how of ["reduce", "still"]) {
      const { context, page, errors } = await open(await pageFor(id, form, { below: true }));
      try {
        assert.equal(await page.locator(ROOT(id)).getAttribute("data-lz-ready"), "", `${id} ${how}: the script ran`);
        if (how === "reduce") await page.emulateMedia({ reducedMotion: "reduce" });
        else await page.evaluate(() => document.documentElement.setAttribute("data-lz-motion", "still"));
        await watchMotion(page, ROOT(id), { subtree: true });
        // Every state the root takes is recorded, so a play that ends before the check is still seen.
        await page.locator(ROOT(id)).evaluate((el) => {
          window.__states = [];
          new MutationObserver(() => window.__states.push(el.getAttribute("data-state"))).observe(el, { attributes: true, attributeFilter: ["data-state"] });
        });
        await scrollTo(page, id);
        await wait(page, 400);
        assert.deepEqual(await motionSeen(page, { none: true }), [], `${id} ${how}: nothing moved`);
        assert.deepEqual(await page.evaluate(() => window.__states), [], `${id} ${how}: it never played`);
        assert.equal(await page.locator(ROOT(id)).getAttribute("data-state"), null, `${id} ${how}`);
        assert.equal(await page.locator(`${ROOT(id)} [data-glyph], ${ROOT(id)} [data-part="stack"]`).count(), 0, `${id} ${how}`);
        assert.equal(await seenText(page, id), text, `${id} ${how}: the final text shows`);
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
      }
    }
  }
});

test("word-swap: however many words and however slow the timing, the swaps fit in the limit and it rests within 5 s", { skip: noBrowser }, async () => {
  // Twelve earlier words under the cinematic timing (Kinetic): thirteen swaps of --lz-dur-2 would pass the limit.
  const many = Array.from({ length: 12 }, (_, i) => `<span>bike number ${i + 1}</span>`).join("");
  const { context, page, errors } = await open(await pageFor("word-swap", "rise", { look: "Kinetic", edit: (h) => h.replace(/(<span data-part="earlier" hidden>)[\s\S]*?(<\/span><\/p>)/, `$1${many}$2`) }));
  try {
    const start = Date.now();
    await page.waitForFunction((sel) => document.querySelector(sel).getAttribute("data-state") === "swapping", ROOT("word-swap"));
    const { options, dur, last } = await page.locator(ROOT("word-swap")).evaluate((el) => {
      const all = el.querySelectorAll('[data-part="option"]');
      const m = /^([\d.]+)(m?s)$/.exec(getComputedStyle(el).getPropertyValue("--lz-dur-2").trim());
      return { options: all.length, dur: parseFloat(m[1]) * (m[2] === "s" ? 1000 : 1), last: all[all.length - 1].textContent };
    });
    assert.equal(dur, 400, "the cinematic timing");
    assert.ok(options >= 2, `${options} words`);
    assert.ok(options * dur <= 4500, `${options} swaps of ${dur} ms`);
    // Each word is held at least half a second, long enough to read: fewer words, never shorter holds.
    assert.ok(options * (dur + 500) <= 4500, `${options} swaps of ${dur} ms, each word held 500 ms or more`);
    const gaps = await page.locator(ROOT("word-swap")).evaluate(
      (el) =>
        new Promise((done) => {
          const at = [];
          new MutationObserver((list) => {
            for (const m of list) if (m.target.getAttribute("data-state") === "in") at.push(performance.now());
            if (!el.hasAttribute("data-state")) done(at.slice(1).map((t, i) => t - at[i]));
          }).observe(el, { attributes: true, subtree: true, attributeFilter: ["data-state"] });
        }),
    );
    assert.ok(gaps.length > 0 && Math.min(...gaps) >= dur + 500 - 20, `a word shows for at least 500 ms: ${gaps.map(Math.round)}`);
    assert.equal(last, "the bike you ride every day", "it rests on the resting words");
    assert.ok(Date.now() - start < 5500, `rested after ${Date.now() - start} ms`);
    assert.equal(await seenText(page, "word-swap"), SWAP);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("scramble: a stand-in is about as wide as the letter it stands in for, so it never covers its neighbours", { skip: noBrowser }, async () => {
  for (const look of ["Swiss", "Studio", "Circuit"]) {
    const { context, page } = await open(await pageFor("scramble", "resolve", { below: true, look }));
    try {
      await scrollTo(page, "scramble");
      await page.waitForFunction((sel) => document.querySelector(sel).getAttribute("data-state") === "resolving", ROOT("scramble"));
      const wide = [];
      for (let k = 0; k < 6; k++) {
        const found = await page.locator(ROOT("scramble")).evaluate((el) =>
          [...el.querySelectorAll("[data-glyph]")].map((s) => [s.textContent, s.getAttribute("data-glyph"), s.getBoundingClientRect().width, parseFloat(getComputedStyle(s, "::after").width)]).filter(([, , w, g]) => g > w * 1.2 + 1),
        );
        wide.push(...found.map(([c, g, w, gw]) => `${g} over ${c} (${gw.toFixed(1)} > ${w.toFixed(1)})`));
        await wait(page, 50);
      }
      assert.deepEqual(wide, [], look);
    } finally {
      await context.close();
    }
  }
});

test("marker: the ink keeps 4.5:1 on the wash, and the wash stands clearly apart from the paper, light and dark, every look and form", { skip: noBrowser }, async () => {
  for (const look of ["Swiss", "Studio", "Circuit"]) {
    for (const theme of ["light", "dark"]) {
      for (const form of ["highlight", "underline"]) {
        const { context, page } = await open(await pageFor("marker", form, { look, theme }));
        try {
          const r = await page.locator(ROOT("marker")).evaluate((el) => {
            const canvas = document.createElement("canvas");
            canvas.width = 1;
            canvas.height = 1;
            const ctx = canvas.getContext("2d", { willReadFrequently: true });
            const rgb = (c) => {
              ctx.clearRect(0, 0, 1, 1);
              ctx.fillStyle = c;
              ctx.fillRect(0, 0, 1, 1);
              return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
            };
            const probe = (value) => {
              const p = document.createElement("span");
              p.style.backgroundColor = value;
              el.append(p);
              const c = getComputedStyle(p).backgroundColor;
              p.remove();
              return rgb(c);
            };
            const lum = (c) => {
              const [R, G, B] = c.map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
              return 0.2126 * R + 0.7152 * G + 0.0722 * B;
            };
            const ratio = (a, b) => { const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x); return (l1 + 0.05) / (l2 + 0.05); };
            const wash = probe("var(--marker-wash)");
            const paper = probe("var(--lz-paper)");
            const ink = rgb(getComputedStyle(el).color);
            return { ink: ratio(ink, wash), apart: ratio(wash, paper) };
          });
          const name = `${look} ${theme} ${form}`;
          assert.ok(r.ink >= 4.5, `${name}: ink on wash ${r.ink.toFixed(2)}:1`);
          assert.ok(r.apart >= 1.6, `${name}: wash against paper ${r.apart.toFixed(2)}:1`);
        } finally {
          await context.close();
        }
      }
    }
  }
});

test("print: a marker still waiting prints drawn, and a word swap or scramble caught mid-move prints its final text", { skip: noBrowser }, async () => {
  for (const form of ["highlight", "underline"]) {
    const { context, page } = await open(await pageFor("marker", form, { below: true }));
    try {
      assert.equal(await page.locator(ROOT("marker")).getAttribute("data-state"), "waiting");
      await page.emulateMedia({ media: "print" });
      assert.equal(await page.locator(ROOT("marker")).evaluate((m) => getComputedStyle(m).backgroundSize.split(" ")[0]), "100%", form);
    } finally {
      await context.close();
    }
  }
  {
    const { context, page } = await open(await pageFor("word-swap", "rise"));
    try {
      await page.waitForFunction((sel) => document.querySelector(sel).querySelector('[data-part="option"][data-state="in"]')?.textContent === "road bikes", ROOT("word-swap"));
      await page.emulateMedia({ media: "print" });
      assert.equal(await seenText(page, "word-swap"), SWAP);
    } finally {
      await context.close();
    }
  }
  {
    const { context, page } = await open(await pageFor("scramble", "resolve", { below: true }));
    try {
      await scrollTo(page, "scramble");
      await page.waitForFunction((sel) => document.querySelector(sel).getAttribute("data-state") === "resolving", ROOT("scramble"));
      assert.ok((await page.locator(`${ROOT("scramble")} [data-glyph]`).count()) > 0, "caught mid-move");
      await page.emulateMedia({ media: "print" });
      const shown = await page.locator(ROOT("scramble")).evaluate((el) =>
        [...el.querySelectorAll("[data-glyph]")].filter((s) => getComputedStyle(s, "::after").content !== "none" || getComputedStyle(s).color === "rgba(0, 0, 0, 0)").length,
      );
      assert.equal(shown, 0, "no stand-in prints");
    } finally {
      await context.close();
    }
  }
});
