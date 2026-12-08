import fs from "node:fs/promises";
import { restOn, restOff } from "./at-rest.mjs";

let composition;

const plural = (n, one, many) => (n === 1 ? one : many);

// Definitions, not cutoffs (fixed before any page was read, never edited after a reading).
// A word after the first counts for the capitalization style only when it has this many letters or more,
// so "of", "to", "a" and "de" are neutral.
export const CASE_WORD_LETTERS = 4;
// A message names its field when the two share a folded word of this many letters or more.
export const MIN_WORD_LETTERS = 3;
// A word keeps an inner hyphen, period or apostrophe: "e-mail" is one word.
export const WORD = /[\p{L}\p{N}]+(?:[-.'][\p{L}\p{N}]+)*/gu;

export const NO_MESSAGE_NOTE =
  "No error message is shown on this render; stage an error state to check the wording (see lazuli-ui-states-and-system).";

const wordsOf = (text) => text.match(WORD) ?? [];
const lettersOf = (word) => [...word].filter((c) => /\p{L}/u.test(c)).length;
// Folding: lowercase, Unicode NFD with combining marks removed; used for field-name matching only.
export const fold = (text) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

// A button's capitalization style: from text-transform first (capitalize reads as title), else from the
// source text of a name of two or more words. null when no style can be read.
export function styleOf(name, transform) {
  if (transform === "uppercase") return "uppercase";
  if (transform === "lowercase") return "lowercase";
  if (transform === "capitalize") return "title";
  const words = wordsOf(name);
  if (words.length < 2) return null;
  const later = words.slice(1).filter((w) => lettersOf(w) >= CASE_WORD_LETTERS);
  if (later.length === 0) return null;
  const upper = (w) => w[0] !== w[0].toLowerCase();
  const lower = (w) => w[0] !== w[0].toUpperCase();
  if (later.every(upper)) return "title";
  if (later.every(lower)) return "sentence";
  return null;
}

// True when the folded message and the folded field name share a word of MIN_WORD_LETTERS letters or more.
export function namesField(text, field) {
  const own = new Set(wordsOf(fold(field)).filter((w) => lettersOf(w) >= MIN_WORD_LETTERS));
  return wordsOf(fold(text)).some((w) => own.has(w));
}

// Buttons, links, headings and labels with their text as written, and the visible error messages (field
// messages from the forms reader, then alerts), read at rest; the page is never changed beyond the at-rest
// style and its removal.
export async function measureContent(page) {
  composition ??= await fs.readFile(new URL("./in-page/composition.js", import.meta.url), "utf8");
  let read;
  let forms;
  try {
    await page.evaluate(restOn());
    read = await page.evaluate(`(${composition})(${JSON.stringify({ read: "content", keepPinned: true })})`);
    forms = await page.evaluate(`(${composition})(${JSON.stringify({ read: "forms", keepPinned: true })})`);
  } finally {
    await page.evaluate(restOff()).catch(() => {});
  }
  const notes = [...read.notes];

  const buttons = read.items
    .filter((i) => i.kind === "button")
    // A control that paints no text of its own (named only by aria-label, aria-labelledby, an image alt or a title)
    // has no case on screen: its style is null, so CR3 leaves it out. An input button's value counts as its text.
    // Known blind spot: text painted only by a ::before or ::after content is not read, so CR3 skips it too.
    .map((i) => ({ name: i.text, selector: i.selector, words: wordsOf(i.text).length, style: i.ownText === false ? null : styleOf(i.text, i.transform) }));

  const fields = forms.forms.flatMap((f) => f.fields).filter((f) => f.invalid);
  const errors = [
    ...fields
      .filter((f) => f.errorText)
      .map((f) => ({ text: f.errorText, selector: f.selector, field: f.name, namesField: namesField(f.errorText, f.name) })),
    ...read.alerts.map((a) => ({ text: a.text, selector: a.selector, field: null, namesField: null })),
  ];
  if (errors.length === 0) notes.push(NO_MESSAGE_NOTE);
  const silent = fields.filter((f) => !f.errorText).length;
  if (silent) {
    notes.push(`${silent} ${plural(silent, "invalid field has no message tied to it; XR5 lists it.", "invalid fields have no message tied to them; XR5 lists them.")}`);
  }

  return { buttons, items: read.items, errors, notes };
}
