// Every element family in forced colors (Windows high contrast), in a real browser. Forced colors drop what most
// state marks are drawn with: grounds turn to the system Canvas, gradients and shadows go. So a state drawn with color
// or a ground alone (a selected row, a current link, a pressed button, a checked box) can vanish there.
// The check: every element in every form, alone on a page in the Swiss look (as visual-check builds it), with forced
// colors on. Every node that carries a state (aria-current, aria-selected, aria-pressed, aria-checked, a checked
// input) must still paint differently from a peer that does not (same tag, role and part, in the same element): a
// border, an outline, a ground or a mark that is not Canvas, a picture, a different color, weight or decoration of its
// text, or a part shown or hidden. For a checked input the label (or the option) it sits in is compared. A state with
// no peer in the form is not compared.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import "./helpers/home.mjs";
import { FAMILIES } from "../src/components/load.mjs";
import { barePage, copyFonts, loadItems, presetLook } from "../scripts/look-pages.mjs";
import { itemScripts } from "../src/commands/show-catalog.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

const dir = await mkdtemp(join(tmpdir(), "lazuli-forced-colors-"));
after(() => rm(dir, { recursive: true, force: true }));
await copyFonts(dir);
const { elements } = await loadItems();
const look = await presetLook("Swiss");

// In the page: what a node and its subtree paint under forced colors, as one string a peer can be compared with.
// Sizes are left out (a peer's text differs); only whether a piece paints, and in which system color.
function stateReport() {
  const probe = document.createElement("div");
  probe.style.cssText = "background-color: Canvas; position: absolute";
  document.body.append(probe);
  const rgb = (c) => (c.match(/[\d.]+/g) ?? []).slice(0, 3).join(",");
  const alpha = (c) => {
    const n = c.match(/[\d.]+/g) ?? [];
    return n.length > 3 ? Number(n[3]) : n.length ? 1 : 0;
  };
  const canvas = rgb(getComputedStyle(probe).backgroundColor);
  probe.remove();
  const shown = (c) => alpha(c) > 0 && rgb(c) !== canvas;
  // A scale with a zero factor (scale: 0.34 0) folds a box to nothing; "none" leaves it whole.
  const flat = (v) => v !== "none" && /(^|\s)0(\s|$)/.test(v);
  // A transform that scales a box to nothing (scaleX(0) reads as matrix(0, 0, 0, 1, 0, 0)).
  const squashed = (t) => {
    const m = t.match(/^matrix\(([^)]*)\)/);
    if (!m) return false;
    const [a, b, c, d] = m[1].split(",").map(Number);
    return (a === 0 && b === 0) || (c === 0 && d === 0);
  };

  function paint(el, pseudo) {
    const s = getComputedStyle(el, pseudo);
    if (pseudo && (s.content === "none" || s.content === "normal")) return "";
    if (s.display === "none" || s.visibility === "hidden" || Number(s.opacity) === 0) return "";
    if (pseudo && (flat(s.scale) || squashed(s.transform) || parseFloat(s.width) === 0 || parseFloat(s.height) === 0)) return "";
    const parts = [];
    for (const side of ["Top", "Right", "Bottom", "Left"]) {
      if (s[`border${side}Style`] !== "none" && parseFloat(s[`border${side}Width`]) > 0 && shown(s[`border${side}Color`])) parts.push(`b${side[0]}:${rgb(s[`border${side}Color`])}`);
    }
    if (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0 && shown(s.outlineColor)) parts.push(`o:${rgb(s.outlineColor)}`);
    if (shown(s.backgroundColor)) parts.push(`bg:${rgb(s.backgroundColor)}`);
    if (s.backgroundImage !== "none") parts.push("img");
    if (pseudo) return parts.length ? `${pseudo}[${parts.join(" ")}]` : "";
    parts.push(`t:${rgb(s.color)}/${s.fontWeight}/${s.textDecorationLine}/${s.fontStyle}`);
    if (el instanceof SVGElement) parts.push("svg");
    return `${el.localName}[${parts.join(" ")}]${paint(el, "::before")}${paint(el, "::after")}`;
  }
  // A checked input is most often hidden or drawn over: what shows its state is the label (or the option) it sits in.
  const shows = (el) => (el.localName === "input" ? (el.closest("label") ?? el.parentElement) : el);
  const subtree = (el) => [shows(el), ...shows(el).querySelectorAll("*")].map((n) => paint(n)).join(" ");

  const STATE = '[aria-current]:not([aria-current="false"]), [aria-selected="true"], [aria-pressed="true"], [aria-checked="true"], [aria-checked="mixed"], input:checked';
  const out = [];
  for (const node of document.querySelectorAll(STATE)) {
    const root = node.closest("[data-element]");
    if (!root || node.closest("[hidden], [popover]:not(:popover-open), dialog:not([open])")) continue;
    const box = node.getBoundingClientRect();
    if (box.width === 0 && box.height === 0) continue;
    const same = (p) =>
      p !== node &&
      p.localName === node.localName &&
      p.getAttribute("role") === node.getAttribute("role") &&
      p.getAttribute("data-part") === node.getAttribute("data-part") &&
      p.getAttribute("type") === node.getAttribute("type") &&
      p.closest("[data-element]") === root &&
      !p.matches(STATE) &&
      p.getBoundingClientRect().width > 0;
    const peer = [...root.querySelectorAll(node.localName)].find(same);
    if (!peer) continue;
    const label = `${root.getAttribute("data-element")} ${root.getAttribute("data-form") ?? ""} ${node.localName}${node.getAttribute("role") ? `[role=${node.getAttribute("role")}]` : ""} "${(node.getAttribute("aria-label") || node.textContent || node.value || "").trim().slice(0, 30)}"`;
    out.push({ label, same: subtree(node) === subtree(peer), state: subtree(node), peer: subtree(peer) });
  }
  return out;
}

for (const family of FAMILIES.filter((f) => elements.some((e) => e.family === f))) {
  test(`${family}: in forced colors every state still paints apart from its peer, in every form`, { skip: noBrowser, timeout: 300000 }, async () => {
    const context = await (await sharedBrowser()).newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce", forcedColors: "active" });
    const lost = [];
    try {
      const page = await context.newPage();
      for (const item of elements.filter((e) => e.family === family)) {
        const scripts = await itemScripts([item]);
        for (const { id: form } of item.forms) {
          const file = join(dir, `${item.id}--${form}.html`);
          await writeFile(file, await barePage({ item, form, look, theme: "light", rel: "./", scripts }));
          await page.goto(pathToFileURL(file).href, { waitUntil: "load" });
          await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
          for (const r of await page.evaluate(stateReport)) if (r.same) lost.push(`${r.label}: ${r.state}`);
        }
      }
    } finally {
      await context.close();
    }
    assert.deepEqual(lost, [], `${family}: a state that paints like its peer under forced colors`);
  });
}

test("the check sees a state drawn with a ground alone, and passes one drawn with a border", { skip: noBrowser }, async () => {
  const context = await (await sharedBrowser()).newContext({ forcedColors: "active" });
  try {
    const page = await context.newPage();
    await page.setContent(`<style>
      [role=tab] { border: 0; background: white; padding: 4px; }
      [data-element=a] [aria-selected=true] { background: navy; color: white; }
      [data-element=b] [aria-selected=true] { border-block-end: 3px solid navy; }
      </style>
      <div data-element="a" role="tablist"><button role="tab" aria-selected="true">One</button><button role="tab" aria-selected="false">Two</button></div>
      <div data-element="b" role="tablist"><button role="tab" aria-selected="true">One</button><button role="tab" aria-selected="false">Two</button></div>`);
    const report = await page.evaluate(stateReport);
    assert.deepEqual(report.map((r) => [r.label.split(" ")[0], r.same]), [["a", true], ["b", false]]);
  } finally {
    await context.close();
  }
});

// In the page: whether the box (or its pseudo element) paints something forced colors keep, a ground or a border that
// is not Canvas, or a picture.
function marks(list) {
  const probe = document.createElement("div");
  probe.style.cssText = "background-color: Canvas";
  document.body.append(probe);
  const canvas = getComputedStyle(probe).backgroundColor;
  probe.remove();
  const shown = (c) => !/rgba\([^)]*,\s*0\)$/.test(c) && c !== "transparent" && c !== canvas;
  return list.map(([selector, pseudo]) => {
    const el = document.querySelector(selector);
    if (!el) return [selector, pseudo, "missing"];
    const s = getComputedStyle(el, pseudo);
    const border = ["Top", "Right", "Bottom", "Left"].some((d) => s[`border${d}Style`] !== "none" && parseFloat(s[`border${d}Width`]) > 0 && shown(s[`border${d}Color`]));
    return [selector, pseudo, shown(s.backgroundColor) || border || s.backgroundImage !== "none"];
  });
}

// One element in one form on its page; with headings, every in-page link gets a heading to point to.
async function marksOn(id, form, list, { prepare = () => {}, headings = false } = {}) {
  const item = elements.find((e) => e.id === id);
  const file = join(dir, `${id}--${form}--marks.html`);
  let html = await barePage({ item, form, look, theme: "light", rel: "./", scripts: await itemScripts([item]) });
  if (headings) {
    const ids = [...new Set([...html.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]))];
    const sections = ids.map((h) => `<section><h2 id="${h}">${h}</h2><p style="min-block-size: 100vh">Text.</p></section>`);
    html = html.replace("\n</main>", `\n${sections.join("\n")}\n</main>`);
  }
  await writeFile(file, html);
  const context = await (await sharedBrowser()).newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce", forcedColors: "active" });
  try {
    const page = await context.newPage();
    await page.goto(pathToFileURL(file).href, { waitUntil: "load" });
    await page.evaluate(prepare);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    return await page.evaluate(marks, list);
  } finally {
    await context.close();
  }
}

test("side-nav in forced colors: the mark on the guide, the page on top's rule and a closed group's rule still show", { skip: noBrowser }, async () => {
  const guide = await marksOn("side-nav", "groups", [['[data-element="side-nav"] [data-part="group"] a[aria-current="page"]', "::before"]]);
  // The page moved to the top link, then into a group that is closed.
  const top = await marksOn("side-nav", "groups", [['[data-element="side-nav"] > ul > li > a[aria-current="page"]', null]], { prepare: () => {
    document.querySelector('[aria-current="page"]').removeAttribute("aria-current");
    document.querySelector('[data-element="side-nav"] > ul > li > a').setAttribute("aria-current", "page");
  } });
  const closed = await marksOn("side-nav", "groups", [['[data-part="group"]:not([open]):has([aria-current="page"]) > summary', null]], { prepare: () => {
    document.querySelector('[aria-current="page"]').closest("details").open = false;
  } });
  for (const [selector, pseudo, on] of [...guide, ...top, ...closed]) assert.equal(on, true, `${selector} ${pseudo ?? ""}`);
});

test("toc in forced colors: the mark on the rail still shows", { skip: noBrowser }, async () => {
  const seen = await marksOn("toc", "rail", [['[data-element="toc"] > [data-part="mark"][data-on]', null]], { headings: true });
  for (const [selector, pseudo, on] of seen) assert.equal(on, true, `${selector} ${pseudo ?? ""}`);
});

test("divider in forced colors: the rule, the label's strokes and the ornament's lines and stone still show", { skip: noBrowser }, async () => {
  const seen = [
    ...(await marksOn("divider", "rule", [['[data-element="divider"]', null]])),
    ...(await marksOn("divider", "labeled", [['[data-element="divider"]', "::before"], ['[data-element="divider"]', "::after"]])),
    ...(await marksOn("divider", "ornament", [['[data-element="divider"]', null], ['[data-element="divider"]', "::after"]])),
  ];
  for (const [selector, pseudo, on] of seen) assert.equal(on, true, `${selector} ${pseudo ?? ""}`);
});
