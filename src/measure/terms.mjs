import fs from "node:fs/promises";
import { restOn, restOff } from "./at-rest.mjs";
import { WORD, fold } from "./content.mjs";
import { bounded } from "./states.mjs";

// A measurement cap, not a rule value: one screen's at-rest read (style on, read, style off) may take this
// long; past it the screen is named in the could-not-be-read note and the others are compared. Removing the
// at-rest style has its own cap of the same length, so a hung screen costs at most two caps.
export const TERMS_SCREEN_CAP_MS = 15000;

let composition;

const plural = (n, one, many) => (n === 1 ? one : many);
// A curly apostrophe (U+2018, U+2019) reads as a straight one, so "It\u2019s" stays one word.
const straight = (text) => text.replace(/[\u2018\u2019]/g, "'");
const wordsOf = (text) => straight(text).match(WORD) ?? [];
// Digits are not words: a word with no letter never enters a pair, a key or the word count.
const hasLetter = (word) => /\p{L}/u.test(word);
// A spelling's key: the form with hyphens, periods and spaces removed; accents and apostrophes kept, so "it's"
// and "its" are two words.
const keyOf = (form) => form.replace(/[-. ]/g, "");
// One destination: the href with a trailing slash removed.
const destinationOf = (href) => href.replace(/\/$/, "");

// True when the word sequence a is a contiguous run of b.
function inside(a, b) {
  if (a.length > b.length) return false;
  for (let i = 0; i + a.length <= b.length; i += 1) if (a.every((w, j) => w === b[i + j])) return true;
  return false;
}

// Distinct names of one destination after merging: a name whose folded word sequence is a contiguous run of
// a longer surviving name is that name ("contact" inside "contact us"). Longer names are kept first, each
// shorter one goes into the first surviving name (in order of first appearance) that holds it, so "contact us"
// and "contact sales" stay two names. A merged name shows the text first seen among its parts.
function mergeNames(seen) {
  const byLength = [...seen].sort((a, b) => b.words.length - a.words.length || a.first - b.first);
  const groups = [];
  for (const n of byLength) {
    const into = groups.filter((g) => inside(n.words, g.words)).sort((a, b) => a.first - b.first)[0];
    if (into) into.parts.push(n);
    else groups.push({ words: n.words, first: n.first, parts: [n] });
  }
  return groups
    .map((g) => {
      const parts = [...g.parts].sort((a, b) => a.first - b.first);
      const screens = [...new Set(parts.flatMap((p) => p.screens))].sort((a, b) => a - b);
      return { first: parts[0].first, name: parts[0].text, screens, count: parts.reduce((s, p) => s + p.count, 0) };
    })
    .sort((a, b) => a.first - b.first)
    .map(({ name, screens, count }) => ({ name, screens, count }));
}

// Reads the content reader at rest on every screen (fixed and sticky content kept, hidden and clipped content
// left out) and compares, across screens: the names navigation gives one destination, and the ways one term is
// written. Nothing on the page is changed beyond the at-rest style and its removal; no link is followed.
// pages: { target, page }[] in screen order; ctx.screens lists every screen asked for (a screen that could not
// be opened is absent from pages but keeps its index).
export async function measureTerms(pages, ctx = {}) {
  composition ??= await fs.readFile(new URL("./in-page/composition.js", import.meta.url), "utf8");
  const screens = Array.isArray(ctx.screens) && ctx.screens.length ? [...ctx.screens] : pages.map((p) => p.target);
  const notes = [];
  const failed = [];
  const opts = { read: "content", keepPinned: true };
  const capMs = Number.isFinite(ctx.screenCapMs) ? ctx.screenCapMs : TERMS_SCREEN_CAP_MS;

  const read = [];
  const used = new Set();
  for (const { target, page } of pages) {
    let screen = screens.findIndex((s, i) => s === target && !used.has(i));
    if (screen !== -1) used.add(screen);
    else {
      screens.push(target);
      screen = screens.length - 1;
    }
    let out;
    try {
      // Capped (ctx.screenCapMs in tests); the at-rest style is removed on every path, under the same cap.
      const read1 = (async () => {
        await page.evaluate(restOn());
        return page.evaluate(`(${composition})(${JSON.stringify(opts)})`);
      })();
      try {
        out = await bounded(read1, capMs, `reading ${target}`);
      } finally {
        await bounded(Promise.resolve().then(() => page.evaluate(restOff())), capMs, "removing the at-rest style").catch(() => {});
      }
    } catch {
      failed.push(target);
      continue;
    }
    for (const n of out.notes) notes.push(`${target}: ${n}`);
    read.push({ screen, items: out.items });
  }
  read.sort((a, b) => a.screen - b.screen);
  if (failed.length) {
    notes.push(`${failed.length} ${plural(failed.length, "screen", "screens")} could not be read: ${failed.join(", ")}.`);
  }

  // Destinations: links in navigation regions with an href and text of their own, grouped by href.
  let order = 0;
  const byHref = new Map();
  for (const { screen, items } of read) {
    for (const i of items) {
      if (i.kind !== "link" && i.kind !== "button") continue;
      if (!i.nav || !i.href || !i.ownText) continue;
      const words = wordsOf(fold(i.text));
      if (words.length === 0) continue;
      const href = destinationOf(i.href);
      if (!byHref.has(href)) byHref.set(href, { href, links: 0, names: new Map() });
      const d = byHref.get(href);
      d.links += 1;
      const key = words.join(" ");
      if (!d.names.has(key)) d.names.set(key, { words, text: i.text, first: order, screens: [], count: 0 });
      const n = d.names.get(key);
      n.count += 1;
      if (!n.screens.includes(screen)) n.screens.push(screen);
      order += 1;
    }
  }
  const destinations = [...byHref.values()].filter((d) => d.links >= 2).map((d) => ({ href: d.href, names: mergeNames(d.names.values()) }));
  if (destinations.length === 0) notes.push("No destination is linked from navigation more than once, so names were not compared.");

  // Spellings: lowercased words and adjacent word pairs of every item's text, keyed with separators removed.
  const byKey = new Map();
  const words = new Set();
  const add = (form, screen) => {
    const key = keyOf(form);
    if (!byKey.has(key)) byKey.set(key, new Map());
    const forms = byKey.get(key);
    if (!forms.has(form)) forms.set(form, { form, screens: [], count: 0 });
    const f = forms.get(form);
    f.count += 1;
    if (!f.screens.includes(screen)) f.screens.push(screen);
  };
  for (const { screen, items } of read) {
    for (const i of items) {
      const list = wordsOf(i.text.toLowerCase());
      list.forEach((w, k) => {
        if (!hasLetter(w)) return;
        words.add(w);
        add(w, screen);
        const next = list[k + 1];
        if (next !== undefined && hasLetter(next)) add(`${w} ${next}`, screen);
      });
    }
  }
  const spellings = [...byKey]
    .filter(([, forms]) => forms.size >= 2)
    .map(([key, forms]) => ({ key, forms: [...forms.values()].map((f) => ({ ...f, screens: [...f.screens].sort((a, b) => a - b) })) }));

  return { screens, destinations, spellings, words: words.size, notes };
}
