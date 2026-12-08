// The behavior of the data family in a real browser: the sortable table (aria-sort on the head that orders the rows,
// a button in each head, the rows' slide and its reduced-motion fade, the sticky heads of the scrolling box), the tree
// view of the WAI-ARIA practices (its keys and the aria-* they leave, reduced motion), every element with no script,
// and the text values of the sparkline and the ring stat. Each page holds the element alone in the Swiss look on the
// synthetic Brand, with the classic runtime and the element script, as visual-check builds it.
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

const dir = await mkdtemp(join(tmpdir(), "lazuli-elements-data-"));
after(() => rm(dir, { recursive: true, force: true }));
const { elements } = await loadItems();
const byId = (id) => elements.find((e) => e.id === id);

async function pageFor(id, form, { scripts = true, edit = (h) => h, theme = "light" } = {}) {
  const item = byId(id);
  const look = await presetLook("Swiss");
  const html = await barePage({ item, form, look, theme, rel: "./", scripts: scripts ? await itemScripts([item]) : [] });
  const file = join(dir, `${id}--${form}--${Math.random().toString(36).slice(2)}.html`);
  await writeFile(file, edit(html));
  return pathToFileURL(file).href;
}

async function open(url, { reduced = false, js = true, width = 1280, height = 800 } = {}) {
  const context = await (await sharedBrowser()).newContext({ viewport: { width, height }, reducedMotion: reduced ? "reduce" : "no-preference", javaScriptEnabled: js });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url, { waitUntil: "load" });
  return { context, page, errors };
}

await copyFonts(dir);

// Records the properties each element.animate call moves.
const recordAnimate = (page) =>
  page.evaluate(() => {
    window.animated = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      window.animated.push(...(Array.isArray(frames) ? frames.flatMap(Object.keys) : Object.keys(frames)));
      return animate.call(this, frames, options);
    };
  });
const animated = async (page) => [...new Set((await page.evaluate(() => window.animated)).filter((p) => !["offset", "easing", "composite"].includes(p)))].sort();

const tableState = (page) =>
  page.evaluate(() => {
    const root = document.querySelector('[data-element="table"]');
    const heads = [...root.querySelectorAll("thead th")];
    return {
      sort: heads.map((h) => h.getAttribute("aria-sort")),
      amounts: [...root.querySelectorAll("tbody tr")].map((r) => r.cells[3].dataset.value),
      bikes: [...root.querySelectorAll("tbody tr")].map((r) => r.cells[0].textContent),
      sorted: [...root.querySelectorAll("tbody [data-sorted]")].map((c) => c.cellIndex),
      status: root.querySelector('[data-part="sort-status"]')?.textContent ?? null,
    };
  });
for (const form of ["sort", "sticky-header"]) {
  test(`table ${form}: each head is a button, Enter and a click sort by its column, aria-sort sits on that head alone`, { skip: noBrowser }, async () => {
    const { context, page, errors } = await open(await pageFor("table", form));
    try {
      assert.equal(await page.getByRole("table", { name: /^Repairs booked this month/ }).count(), 1);
      assert.equal(await page.getByRole("region", { name: "Repairs booked this month", exact: true }).count(), 1, "the region is named by the caption's words alone");
      assert.equal(await page.locator("thead th > button").count(), 4);
      // Each button's name is its head's words, and the ordering head's adds the order's word.
      const named = async (expected) => {
        for (const name of expected) {
          assert.equal(await page.getByRole("columnheader").getByRole("button", { name, exact: true }).count(), 1, `a head button named "${name}"`);
        }
      };
      await named(["Bike", "Service", "Booked descending", "Price"]);
      assert.equal(await page.getByRole("button", { name: "Booked descending", exact: true }).count(), 1);
      let s = await tableState(page);
      assert.equal(s.status, "", "nothing is announced before a sort");
      assert.equal(await page.locator('[data-element="table"] > [role="status"]').count(), 1, "one status line in the root");
      assert.deepEqual(s.sort, [null, null, "descending", null]);
      assert.deepEqual(s.amounts, ["140", "65", "48", "30", "35", "15"]);
      assert.deepEqual(s.sorted, [2, 2, 2, 2, 2, 2]);
      assert.match(await page.locator("caption").textContent(), /Column heads are buttons/);
      // The keyboard: Tab reaches the first head button (the box does not scroll at this width in the sort form).
      if (form === "sort") {
        await page.keyboard.press("Tab");
        assert.equal(await page.evaluate(() => document.activeElement.textContent), "Bike");
      }
      await page.getByRole("button", { name: "Price", exact: true }).focus();
      await page.keyboard.press("Enter");
      s = await tableState(page);
      assert.deepEqual(s.sort, [null, null, null, "ascending"]);
      assert.deepEqual(s.amounts, ["15", "30", "35", "48", "65", "140"]);
      assert.deepEqual(s.sorted, [3, 3, 3, 3, 3, 3]);
      assert.equal(s.status, "Sorted by Price, ascending");
      await named(["Bike", "Service", "Booked", "Price ascending"]);
      await page.keyboard.press(" ");
      s = await tableState(page);
      assert.deepEqual(s.sort, [null, null, null, "descending"]);
      assert.deepEqual(s.amounts, ["140", "65", "48", "35", "30", "15"]);
      assert.equal(s.status, "Sorted by Price, descending");
      await named(["Bike", "Service", "Booked", "Price descending"]);
      await page.getByRole("button", { name: "Bike", exact: true }).click();
      s = await tableState(page);
      assert.deepEqual(s.sort, ["ascending", null, null, null]);
      assert.deepEqual(s.bikes, ["Cargo bike", "Folding bike", "Gravel bike", "Kids' bike", "Road bike", "Steel tourer"]);
      assert.equal(s.status, "Sorted by Bike, ascending");
      await named(["Bike ascending", "Service", "Booked", "Price"]);
      await page.getByRole("button", { name: "Booked", exact: true }).click();
      s = await tableState(page);
      assert.deepEqual(s.sort, [null, null, "ascending", null], "a column that did not order the rows rises first");
      assert.deepEqual(s.amounts, ["15", "35", "30", "48", "65", "140"]);
      assert.equal(s.status, "Sorted by Booked, ascending");
      assert.equal(await page.getByRole("button", { name: "Booked ascending", exact: true }).count(), 1, "the accessible name carries the order");
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}

test("table with no script: the heads are words, the rows keep the markup's order and aria-sort its head", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("table", "sort", { scripts: false }), { js: false });
  try {
    assert.equal(await page.locator("thead button").count(), 0);
    const s = await tableState(page);
    assert.deepEqual(s.sort, ["none", "none", "descending", "none"], "the order at rest is the markup's, head by head");
    assert.equal(await page.locator('[data-part="scroll"]').getAttribute("tabindex"), null, "the box is no tab stop until the script finds it scrolls");
    assert.deepEqual(s.amounts, ["140", "65", "48", "30", "35", "15"]);
    assert.doesNotMatch(await page.locator("caption").textContent(), /Column heads are buttons/, "the note is true only with the script");
  } finally {
    await context.close();
  }
});

test("table: the rows slide to their new places with motion, and only fade under reduced motion", { skip: noBrowser }, async () => {
  for (const reduced of [false, true]) {
    const { context, page } = await open(await pageFor("table", "sort"), { reduced });
    try {
      await recordAnimate(page);
      await page.getByRole("button", { name: "Price", exact: true }).click();
      assert.deepEqual(await animated(page), reduced ? ["opacity"] : ["translate"], reduced ? "reduced" : "motion");
      assert.deepEqual((await tableState(page)).amounts, ["15", "30", "35", "48", "65", "140"], "the rows land at once in order");
    } finally {
      await context.close();
    }
  }
});

test("table: while rows slide, the rows that rise pass in front with opaque cells that do not fade in", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("table", "sort"));
  try {
    const mid = await page.evaluate(() => {
      const root = document.querySelector('[data-element="table"]');
      root.querySelector("thead th:nth-child(4) > button").click();
      const rows = [...root.querySelectorAll("tbody tr")];
      return {
        moving: root.hasAttribute("data-moving"),
        front: rows.filter((r) => r.hasAttribute("data-front")).map((r) => [getComputedStyle(r).position, getComputedStyle(r).zIndex]),
        behind: rows.filter((r) => !r.hasAttribute("data-front")).map((r) => getComputedStyle(r).zIndex),
        cells: rows.flatMap((r) => [...r.cells]).map((c) => [getComputedStyle(c).transitionDuration, getComputedStyle(c).backgroundColor]),
      };
    });
    assert.equal(mid.moving, true);
    assert.ok(mid.front.length > 0, "some rows rise");
    for (const [position, z] of mid.front) assert.deepEqual([position, z], ["relative", "1"]);
    for (const z of mid.behind) assert.notEqual(z, "1");
    for (const [duration, bg] of mid.cells) {
      assert.match(duration, /^0s(, 0s)*$/, "no fade of the cell's ground while rows pass");
      // A computed colour is "rgb(r, g, b)", "rgba(r, g, b, a)", "transparent" or a modern "fn(a b c / alpha)".
      const slash = bg.match(/\/\s*([\d.]+)(%?)\)$/);
      const comma = bg.match(/^rgba\((?:[^,]+,){3}\s*([\d.]+)\)$/);
      const alpha = bg === "transparent" ? 0 : slash ? Number(slash[1]) / (slash[2] ? 100 : 1) : comma ? Number(comma[1]) : 1;
      assert.equal(alpha, 1, `an opaque cell (${bg})`);
    }
    await page.waitForFunction(() => !document.querySelector('[data-element="table"]').hasAttribute("data-moving"));
    assert.equal(await page.locator("tbody tr[data-front]").count(), 0, "data-front goes with the move");
  } finally {
    await context.close();
  }
});

test("table: the sort status fills its markers once, drops a missing one alone and keeps a column word literal", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("table", "sort"));
  try {
    const status = async (template, column) =>
      page.evaluate(([t, c]) => {
        const root = document.querySelector('[data-element="table"]');
        root.dataset.sortStatus = t;
        root.querySelector('thead th:nth-child(1) [data-part="head-label"]').textContent = c;
        root.querySelector("thead th:nth-child(1) > button").click();
        return root.querySelector('[role="status"]').textContent;
      }, [template, column]);
    const rising = await page.evaluate(() => document.querySelector('[data-element="table"]').dataset.sortRising);
    const falling = await page.evaluate(() => document.querySelector('[data-element="table"]').dataset.sortFalling);
    assert.equal(await status("Sorted by {column}", "Bike"), "Sorted by Bike", "a template with no order marker keeps its other text");
    assert.equal(await status("Now {order}", "Bike"), "Now " + falling, "a template with no column marker drops only the column (second click, so falling)");
    assert.equal(await status("By {column} ({order})", "A$&B {order}"), "By A$&B {order} (" + rising + ")", "a column word is read literally");
  } finally {
    await context.close();
  }
});

test("table sticky-header: the box scrolls, is a tab stop while it does, and the heads stay on top", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("table", "sticky-header"));
  try {
    const region = page.getByRole("region", { name: /^Repairs booked this month/ });
    assert.equal(await region.getAttribute("tabindex"), "0");
    await region.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    const gap = await page.evaluate(() => {
      const box = document.querySelector('[data-part="scroll"]').getBoundingClientRect();
      const head = document.querySelector("thead th").getBoundingClientRect();
      return Math.abs(head.top - box.top);
    });
    assert.ok(gap < 1, `the heads sit at the top of the box (${gap}px off)`);
  } finally {
    await context.close();
  }
  // In the sort form at this width nothing scrolls, so the box is no tab stop and no end fades.
  const plain = await open(await pageFor("table", "sort"));
  try {
    assert.equal(await plain.page.locator('[data-part="scroll"]').getAttribute("tabindex"), null);
    assert.equal(await plain.page.locator('[data-element="table"]').getAttribute("data-more"), "");
  } finally {
    await plain.context.close();
  }
});

test("a table with no sortable column still gets its tab stop and its fade when wider than its box", { skip: noBrowser }, async () => {
  const edit = (h) => h.replace("</head>", '<style>[data-element="table"] table { min-inline-size: 48rem; }</style></head>').replaceAll(/ data-sort(?==|\s|>)(="[^"]*")?/g, "");
  const { context, page } = await open(await pageFor("table", "sort", { edit }), { width: 390 });
  try {
    assert.equal(await page.locator("th[data-sort]").count(), 0, "no head is sortable");
    assert.equal(await page.locator('[data-element="table"]').getAttribute("data-more"), "end");
    assert.equal(await page.locator('[data-part="scroll"]').getAttribute("tabindex"), "0");
  } finally {
    await context.close();
  }
});

test("table wider than its box: the page does not scroll sideways, the box does, and data-more names the end out of view", { skip: noBrowser }, async () => {
  const wide = (h) => h.replace("</head>", '<style>[data-element="table"] table { min-inline-size: 48rem; }</style></head>');
  for (const rtl of [false, true]) {
    const edit = rtl ? (h) => wide(h).replace("<html", '<html dir="rtl"') : wide;
    const { context, page } = await open(await pageFor("table", "sort", { edit }), { width: 390 });
    try {
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "the page keeps its width");
      const more = () => page.locator('[data-element="table"]').getAttribute("data-more");
      assert.equal(await more(), "end");
      assert.equal(await page.locator('[data-part="scroll"]').getAttribute("tabindex"), "0");
      // The fade is a mask on the box (it shows the ground beneath), whole over the caption, at the end out of view.
      const fade = () =>
        page.evaluate(() => {
          const box = document.querySelector('[data-part="scroll"]');
          const cs = getComputedStyle(box);
          const after = getComputedStyle(document.querySelector('[data-element="table"]'), "::after");
          return { mask: cs.maskImage, size: cs.maskSize, top: cs.getPropertyValue("--table-top"), start: cs.getPropertyValue("--table-fade-start"), end: cs.getPropertyValue("--table-fade-end"), caption: document.querySelector("caption").offsetHeight, painted: after.content !== "none" && after.backgroundImage !== "none" };
        });
      let f = await fade();
      assert.match(f.mask, /linear-gradient.*linear-gradient/, "two mask layers: the caption band and the fade");
      assert.equal(f.top, `${f.caption}px`, "the caption band is the caption's height");
      assert.match(f.size, new RegExp(`${f.caption}px`));
      assert.equal(f.painted, false, "no paper overlay is painted over the table");
      // The fade is a registered length, worked out on the table: 2.5em at the table's 16 px text.
      assert.deepEqual([f.start, f.end], ["0px", "40px"]);
      // Midway both ends are out of view, and both fade.
      await page.locator('[data-part="scroll"]').evaluate((el, r) => { el.scrollLeft = (r ? -1 : 1) * (el.scrollWidth - el.clientWidth) / 2; }, rtl);
      await page.waitForFunction(() => document.querySelector('[data-element="table"]').getAttribute("data-more") === "start end");
      f = await fade();
      assert.deepEqual([f.start, f.end], ["40px", "40px"]);
      // A focused box shows its ring whole.
      await page.locator('[data-part="scroll"]').focus();
      assert.deepEqual(await page.locator('[data-part="scroll"]').evaluate((el) => [el.matches(":focus-visible"), getComputedStyle(el).maskImage]), [true, "none"]);
      await page.locator('[data-part="scroll"]').evaluate((el) => el.blur());
      await page.locator('[data-part="scroll"]').evaluate((el, r) => { el.scrollLeft = r ? -el.scrollWidth : el.scrollWidth; }, rtl);
      await page.waitForFunction(() => document.querySelector('[data-element="table"]').getAttribute("data-more") === "start");
      assert.equal(await more(), "start");
    } finally {
      await context.close();
    }
  }
});

const treeState = (page) =>
  page.evaluate(() => {
    const items = [...document.querySelectorAll('[role="treeitem"]')];
    const name = (i) => i.querySelector('[data-part="label"]').textContent;
    return {
      focused: document.activeElement?.getAttribute("role") === "treeitem" ? name(document.activeElement) : null,
      stops: items.filter((i) => i.tabIndex === 0).map(name),
      selected: items.filter((i) => i.hasAttribute("aria-selected")).map((i) => `${name(i)}=${i.getAttribute("aria-selected")}`),
      open: items.filter((i) => i.getAttribute("aria-expanded") === "true").map(name),
      shown: items.filter((i) => i.checkVisibility()).map(name),
    };
  });

test("tree: Tab reaches the chosen item, the arrows, Home, End, a letter, Enter and * as the WAI-ARIA tree view", { skip: noBrowser }, async () => {
  const { context, page, errors } = await open(await pageFor("tree", "guides"));
  try {
    assert.equal(await page.getByRole("tree", { name: "Parts we stock", exact: true }).count(), 1);
    let s = await treeState(page);
    assert.deepEqual(s.open, ["Brakes", "Disc brakes"]);
    assert.deepEqual(s.shown, ["Brakes", "Disc brakes", "Disc pads", "Rotors", "Hoses and fluid", "Rim brakes", "Drivetrain", "Wheels and tyres", "Lights and locks"]);
    assert.deepEqual(s.stops, ["Disc pads"]);
    assert.deepEqual(s.selected, ["Disc pads=true"]);
    await page.keyboard.press("Tab");
    assert.equal((await treeState(page)).focused, "Disc pads");
    const step = async (key, focused) => {
      await page.keyboard.press(key);
      s = await treeState(page);
      assert.equal(s.focused, focused, `${key} goes to ${focused}`);
      assert.deepEqual(s.stops, [focused], "the focused item is the only tab stop");
    };
    await step("ArrowDown", "Rotors");
    await step("ArrowDown", "Hoses and fluid");
    await step("ArrowDown", "Rim brakes");
    assert.equal(await page.getByRole("treeitem", { name: "Rim brakes" }).getAttribute("aria-expanded"), "false");
    await step("ArrowRight", "Rim brakes");
    assert.equal(await page.getByRole("treeitem", { name: "Rim brakes" }).getAttribute("aria-expanded"), "true", "Right opens a closed branch");
    await step("ArrowRight", "Rim pads");
    await step("ArrowRight", "Rim pads");
    await step("ArrowLeft", "Rim brakes");
    await step("ArrowLeft", "Rim brakes");
    assert.equal(await page.getByRole("treeitem", { name: "Rim brakes" }).getAttribute("aria-expanded"), "false", "Left closes an open branch");
    await step("ArrowLeft", "Brakes");
    await step("ArrowUp", "Brakes");
    await step("End", "Lights and locks");
    await step("Home", "Brakes");
    await step("w", "Wheels and tyres");
    await page.keyboard.press("Enter");
    s = await treeState(page);
    assert.deepEqual(s.selected, ["Wheels and tyres=true"], "Enter chooses, on one item alone");
    assert.ok(s.open.includes("Wheels and tyres"), "Enter opens a branch");
    await page.keyboard.press("Enter");
    assert.ok(!(await treeState(page)).open.includes("Wheels and tyres"), "Enter again closes it");
    await page.keyboard.press("*");
    s = await treeState(page);
    for (const b of ["Brakes", "Drivetrain", "Wheels and tyres"]) assert.ok(s.open.includes(b), `* opens ${b}`);
    await step("ArrowLeft", "Wheels and tyres");
    await step("ArrowLeft", "Wheels and tyres");
    // Closing a branch that holds the tab stop gives the stop to the branch.
    await page.getByRole("treeitem", { name: "Chains" }).locator('[data-part="row"]').click();
    s = await treeState(page);
    assert.deepEqual(s.selected, ["Chains=true"]);
    await page.getByRole("treeitem", { name: "Drivetrain" }).locator(':scope > [data-part="row"]').click();
    s = await treeState(page);
    assert.ok(!s.open.includes("Drivetrain"), "a click closes an open branch");
    assert.deepEqual(s.stops, ["Drivetrain"]);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test("tree in a right-to-left page: Left opens and Right closes", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("tree", "guides", { edit: (h) => h.replace("<html", '<html dir="rtl"') }));
  try {
    await page.getByRole("treeitem", { name: "Drivetrain" }).focus();
    await page.keyboard.press("ArrowLeft");
    assert.equal(await page.getByRole("treeitem", { name: "Drivetrain" }).getAttribute("aria-expanded"), "true");
    await page.keyboard.press("ArrowRight");
    assert.equal(await page.getByRole("treeitem", { name: "Drivetrain" }).getAttribute("aria-expanded"), "false");
  } finally {
    await context.close();
  }
});

test("tree with no script: every branch shows open and every item shows", { skip: noBrowser }, async () => {
  const { context, page } = await open(await pageFor("tree", "guides", { scripts: false }), { js: false });
  try {
    const s = await page.evaluate(() => {
      const root = document.querySelector('[data-element="tree"]');
      return {
        shown: [...root.querySelectorAll('[data-part="item"]')].filter((i) => i.checkVisibility()).length,
        roles: [...root.querySelectorAll("[role]")].map((e) => e.getAttribute("role")),
        stops: root.querySelectorAll("[tabindex]").length,
        states: root.querySelectorAll("[aria-expanded], [aria-selected]").length,
        turned: [...root.querySelectorAll('[data-part="chevron"]')].map((c) => getComputedStyle(c).rotate),
      };
    });
    assert.equal(s.shown, 16);
    assert.deepEqual(s.roles, [], "plain nested lists: no tree role claims keys that are not there");
    assert.equal(s.stops, 0);
    assert.equal(s.states, 0);
    assert.equal(await page.getByRole("list", { name: "Parts we stock", exact: true }).count(), 1);
    for (const r of s.turned) assert.match(r, /^(90deg|0.25turn)$/, "every chevron shows its branch open");
  } finally {
    await context.close();
  }
});

test("tree: an opening group fades in with motion; under reduced motion it shows at once and the chevron turns at once", { skip: noBrowser }, async () => {
  for (const reduced of [false, true]) {
    const { context, page } = await open(await pageFor("tree", "guides"), { reduced });
    try {
      await recordAnimate(page);
      await page.getByRole("treeitem", { name: "Drivetrain" }).focus();
      await page.keyboard.press("ArrowRight");
      const s = await treeState(page);
      assert.ok(s.open.includes("Drivetrain") && s.shown.includes("Chains"), "the branch opened");
      assert.deepEqual(await animated(page), reduced ? [] : ["opacity"], reduced ? "reduced" : "motion");
      const turn = await page.locator('[aria-expanded] [data-part="chevron"]').first().evaluate((el) => getComputedStyle(el).transitionDuration);
      if (reduced) assert.equal(turn, "0s");
      else assert.notEqual(turn, "0s");
    } finally {
      await context.close();
    }
  }
});

test("sparkline and ring stat: a group named by the label, the value in words, the drawing hidden from assistive tech", { skip: noBrowser }, async () => {
  for (const [id, form, label, words] of [
    ["sparkline", "line", "Bookings this week", ["38", "bookings", "Up from 29 last week. Saturday was the busiest day, with 9."]],
    ["ring-stat", "dial", "Repairs ready on the promised day", ["92", "%", "46 of 50 bikes this month, three more than in November."]],
  ]) {
    const { context, page } = await open(await pageFor(id, form));
    try {
      const group = page.getByRole("group", { name: label, exact: true });
      assert.equal(await group.count(), 1, id);
      const text = await group.innerText();
      for (const w of words) assert.ok(text.includes(w), `${id}: ${w}`);
      assert.equal(await group.locator("svg").getAttribute("aria-hidden"), "true");
      if (id === "ring-stat") {
        const dash = await page.locator('[data-part="ring-fill"]').evaluate((el) => getComputedStyle(el).strokeDasharray);
        assert.match(dash, /^(calc\()?0\.92\d*(px)?\)?, 2(px)?$/, `the arc is the share (${dash})`);
      }
    } finally {
      await context.close();
    }
  }
});

test("definition-list: the leader's dots hold on a dark ground as on a light one", { skip: noBrowser }, async () => {
  for (const theme of ["light", "dark"]) {
    const { context, page } = await open(await pageFor("definition-list", "leaders", { theme }));
    try {
      const { leader, line } = await page.evaluate(() => {
        // Any color as sRGB channels from 0 to 1 and its alpha, through a color-mix in srgb the browser resolves.
        const probe = document.body.appendChild(document.createElement("i"));
        const rgba = (color) => {
          probe.style.color = `color-mix(in srgb, ${color} 100%, transparent)`;
          const c = getComputedStyle(probe).color;
          const n = c.match(/-?[\d.]+(e-?\d+)?/g).map(Number);
          const [r, g, b, a = 1] = c.startsWith("color(") ? n : [...n.slice(0, 3).map((v) => v / 255), n[3]];
          return [r, g, b, a];
        };
        const root = document.querySelector('[data-element="definition-list"]');
        const paper = rgba(getComputedStyle(root).getPropertyValue("--lz-paper").trim());
        // A translucent color is read as it shows, laid over the paper.
        const lum = (color) => {
          const [r, g, b, a] = rgba(color);
          const lin = [r, g, b].map((v, i) => v * a + paper[i] * (1 - a)).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
          return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
        };
        const ground = lum(getComputedStyle(root).getPropertyValue("--lz-paper").trim());
        const ratio = (color) => {
          const [x, y] = [lum(color), ground].sort((m, n) => n - m);
          return (x + 0.05) / (y + 0.05);
        };
        const dots = getComputedStyle(root.querySelector("dt"), "::after").borderBlockEndColor;
        return { leader: ratio(dots), line: ratio(getComputedStyle(root).getPropertyValue("--lz-line").trim()) };
      });
      assert.ok(leader > line * 1.3 && leader >= 1.8, `${theme}: leader ${leader.toFixed(2)}:1 against the paper, line ${line.toFixed(2)}:1`);
    } finally {
      await context.close();
    }
  }
});
