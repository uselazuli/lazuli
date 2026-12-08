import fs from "node:fs/promises";
import { restOn, restOff } from "./at-rest.mjs";
import { describeControls } from "./states.mjs";

let composition;

const plural = (n, one, many) => (n === 1 ? one : many);

// Definitions, not cutoffs (fixed before any site was read). Autocomplete is
// checked on every field but the ones that take no typed or chosen value about the person (a box to tick,
// a file, a slider, a color); a keyboard is checked only on fields that open one when typed into.
const NO_AUTOFILL = new Set(["checkbox", "radio", "file", "range", "color"]);
const KEYBOARD = new Set(["text", "search", "email", "tel", "url", "number", "password"]);
const takesAutofill = (f) => !NO_AUTOFILL.has(f.type);
const opensKeyboard = (f) => f.tag === "textarea" || (f.tag === "input" && KEYBOARD.has(f.type));
// Accepted autocomplete tokens per purpose: the purpose token and its equivalents. An email address that is the
// account login takes "username" (WCAG 2.1 SC 1.3.5, input purposes for user interface components, and HTML
// autofill: the username token names the login identifier whatever its form), so both identify an email field.
const ACCEPTED = {
  email: ["email", "username"],
  "street-address": ["street-address", "address-line1"],
  name: ["name", "given-name", "family-name"],
  tel: ["tel", "tel-national"],
  bday: ["bday", "bday-day", "bday-month", "bday-year"],
};
const acceptedFor = (purpose) => ACCEPTED[purpose] ?? [purpose];
// The keyboard each kind of data needs, by type or inputmode.
const KEYBOARDS = {
  email: { types: ["email"], modes: ["email"] },
  tel: { types: ["tel"], modes: ["tel"] },
  numeric: { types: ["number", "tel"], modes: ["numeric", "decimal", "tel"] },
};
const keyboardFor = (f) => (f.purpose === "email" ? "email" : f.purpose === "tel" ? "tel" : f.numeric ? "numeric" : null);
// Where a field's only name comes from, when no label is seen.
const SOURCE = { placeholder: "placeholder alone", "aria-label": "aria-label alone", title: "title alone", label: "hidden label", labelledby: "hidden aria-labelledby text" };

export const NO_FIELD_NOTE = "No visible form field on this page.";
export const NO_INVALID_NOTE = "No field is marked invalid in this render; error recovery needs a staged error render (the CLI never submits a form).";
// The reader's group for fields outside any form.
export const OUTSIDE = "(fields outside a form)";

// Questions of one form for the required check: each field once, the radios or checkboxes of one group
// once (required when any of them is, marked as the first marked one). A group's mark written on its
// legend is not read.
function questionsOf(fields) {
  const out = [];
  const groups = new Map();
  for (const f of fields) {
    if (f.group === null) {
      out.push({ name: f.name, required: f.required, marked: f.marked });
      continue;
    }
    const q = groups.get(f.group);
    if (q) {
      q.required ||= f.required;
      q.marked ??= f.marked;
      continue;
    }
    const fresh = { name: f.name, required: f.required, marked: f.marked };
    groups.set(f.group, fresh);
    out.push(fresh);
  }
  return out;
}

// Forms read at rest, never filled, clicked or submitted: visible labels, autocomplete tokens, keyboards,
// required marks, error links and questions per form. The only page writes are the at-rest style and
// its removal.
export async function measureForms(page) {
  composition ??= await fs.readFile(new URL("./in-page/composition.js", import.meta.url), "utf8");
  let raw;
  try {
    await page.evaluate(restOn());
    raw = await page.evaluate(`(${composition})(${JSON.stringify({ read: "forms", keepPinned: true })})`);
  } finally {
    await page.evaluate(restOff()).catch(() => {});
  }

  // Copies named for the report, so the reader's Field.name is never overwritten.
  const all = raw.forms.flatMap((form) => form.fields.map((field) => ({ field, kind: "field", label: field.name, selector: field.selector })));
  describeControls(all);
  const nameOf = new Map(all.map((c) => [c.field, c.name]));
  const fields = all.map((c) => ({ ...c.field, name: c.name, named: c.field.name !== "" }));
  const notes = [...raw.notes];

  // Nameless fields belong to AR1 (the accessibility tree); they are out of this list.
  const unlabeled = fields.filter((f) => f.named && !f.visibleLabel);
  const labelSource = Object.fromEntries(unlabeled.map((f) => [f.name, SOURCE[f.nameFrom] ?? f.nameFrom]));

  const autofill = fields.filter((f) => f.purpose !== null && takesAutofill(f));
  const missing = autofill
    .filter((f) => {
      const tokens = f.autocomplete.split(/\s+/).filter(Boolean);
      return f.autocomplete === "" || f.autocomplete === "off" || !acceptedFor(f.purpose).some((t) => tokens.includes(t));
    })
    .map((f) => ({ field: f.name, expected: f.purpose, found: f.autocomplete }));

  const keyed = fields.filter((f) => opensKeyboard(f) && keyboardFor(f) !== null);
  const mismatched = keyed
    .filter((f) => {
      const k = KEYBOARDS[keyboardFor(f)];
      return !k.types.includes(f.type) && !k.modes.includes(f.inputmode);
    })
    .map((f) => ({ field: f.name, purpose: keyboardFor(f) }));

  // Required marks: only in a form that has both required and optional questions; a field marked
  // required that the form does not require is listed whatever the form.
  let checked = 0;
  const unmarked = [];
  for (const form of raw.forms) {
    if (form.selector === OUTSIDE) continue;
    const qs = questionsOf(form.fields.map((f) => ({ ...f, name: nameOf.get(f) })));
    const req = qs.filter((q) => q.required);
    const opt = qs.filter((q) => !q.required);
    if (!req.length || !opt.length) continue;
    checked += 1;
    if (req.every((q) => q.marked === "required") || opt.every((q) => q.marked === "optional")) continue;
    unmarked.push(...req.filter((q) => q.marked !== "required").map((q) => q.name));
  }
  const required = {
    checked,
    // Fields marked required, each set against whether the form requires it (markedNotRequired).
    marked: fields.filter((f) => f.marked === "required").length,
    unmarked,
    markedNotRequired: fields.filter((f) => f.marked === "required" && !f.required).map((f) => f.name),
  };

  const invalid = fields.filter((f) => f.invalid);
  const errors = { checked: invalid.length, unlinked: invalid.filter((f) => f.errorText === null).map((f) => f.name) };

  const unnamed = fields.filter((f) => !f.named).length;
  if (fields.length === 0) notes.push(NO_FIELD_NOTE);
  if (unnamed > 0) notes.push(`${unnamed} ${plural(unnamed, "field has no name at all; AR1 reports it.", "fields have no name at all; AR1 reports them.")}`);
  if (errors.checked === 0) notes.push(NO_INVALID_NOTE);
  const outside = raw.forms.find((f) => f.selector === OUTSIDE);
  if (outside) {
    const n = outside.fields.length;
    notes.push(`${n} ${plural(n, "field outside a form was", "fields outside a form were")} not counted as one form.`);
  }

  return {
    forms: raw.forms.map((f) => ({ selector: f.selector, questions: f.questions, fields: f.fields.length })),
    fields: fields.length,
    unnamed,
    unlabeled: unlabeled.map((f) => f.name),
    labelSource,
    autocomplete: { checked: autofill.length, missing },
    inputMode: { checked: keyed.length, mismatched },
    required,
    errors,
    notes,
  };
}
