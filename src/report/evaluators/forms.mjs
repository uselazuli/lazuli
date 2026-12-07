import { makeFinding } from "../finding.mjs";
import { listed } from "../evidence.mjs";
import { OUTSIDE } from "../../measure/forms.mjs";

const plural = (n, one, many) => (n === 1 ? one : many);
// What was not compared is noted by the measurer (no field, no invalid field, nameless fields); the
// evaluators then return null, never a vacuous pass.

function labels(rule, m) {
  const r = m.forms;
  const named = r ? r.fields - r.unnamed : 0;
  if (!r || !(named > 0)) return null;
  const n = r.unlabeled.length;
  if (n > 0) {
    return makeFinding(
      rule,
      m.width,
      "hint",
      `${n} of ${named} fields have no visible label (placeholder, title or aria-label alone, or a hidden label).`,
      listed(r.unlabeled.map((f) => `${f}: ${r.labelSource[f]}`)),
    );
  }
  return makeFinding(rule, m.width, "pass", `All ${named} fields have a visible label.`);
}

function autocomplete(rule, m) {
  const r = m.forms?.autocomplete;
  if (!r || !(r.checked > 0)) return null;
  const n = r.missing.length;
  if (n > 0) {
    return makeFinding(
      rule,
      m.width,
      "hint",
      `${n} ${plural(n, "field that asks for data about the person has", "fields that ask for data about the person have")} no matching autocomplete token.`,
      listed(r.missing.map((x) => `${x.field}: expected ${x.expected}, found ${x.found || "none"}`)),
    );
  }
  return makeFinding(rule, m.width, "pass", `All ${r.checked} fields that ask for data about the person carry a matching autocomplete token.`);
}

function inputMode(rule, m) {
  const r = m.forms?.inputMode;
  if (!r || !(r.checked > 0)) return null;
  const n = r.mismatched.length;
  if (n > 0) {
    return makeFinding(
      rule,
      m.width,
      "hint",
      `${n} ${plural(n, "field opens a keyboard that does not match its data.", "fields open a keyboard that does not match their data.")}`,
      listed(r.mismatched.map((x) => `${x.field}: ${x.purpose} data, no ${x.purpose} keyboard`)),
    );
  }
  return makeFinding(rule, m.width, "pass", `All ${r.checked} fields for email, phone or numeric data open a matching keyboard.`);
}

function required(rule, m) {
  const r = m.forms?.required;
  if (!r || (!(r.checked > 0) && !(r.marked > 0))) return null;
  const parts = [];
  const u = r.unmarked.length;
  const x = r.markedNotRequired.length;
  if (u > 0) parts.push(`Required and optional fields are not marked the same way: ${u} required ${plural(u, "field carries", "fields carry")} no mark.`);
  if (x > 0) parts.push(`${x} ${plural(x, "field is marked required but the form does not require it.", "fields are marked required but the form does not require them.")}`);
  if (parts.length) return makeFinding(rule, m.width, "hint", parts.join(" "), listed([...r.unmarked, ...r.markedNotRequired]));
  if (r.checked > 0) return makeFinding(rule, m.width, "pass", "Required and optional fields are marked the same way.");
  // No form with both kinds of question: only the required marks were set against the form.
  return makeFinding(rule, m.width, "pass", `${r.marked} ${plural(r.marked, "field marked required is", "fields marked required are")} required by the form.`);
}

function errors(rule, m) {
  const r = m.forms?.errors;
  if (!r || !(r.checked > 0)) return null;
  const n = r.unlinked.length;
  if (n > 0) {
    return makeFinding(
      rule,
      m.width,
      "hint",
      `${n} ${plural(n, "field marked invalid has no error message tied to it", "fields marked invalid have no error message tied to them")} (aria-describedby or aria-errormessage).`,
      listed(r.unlinked),
    );
  }
  return makeFinding(rule, m.width, "pass", `All ${r.checked} fields marked invalid have an error message tied to them.`);
}

// Each <form> only: the fields outside a form mix unrelated controls (a header search, a footer
// newsletter), so they are not one form (the measurer notes them).
function fieldCount(rule, m) {
  const r = m.forms;
  const max = rule.threshold?.maxFields;
  if (!r || !Number.isFinite(max)) return null;
  const forms = r.forms.filter((f) => f.selector !== OUTSIDE);
  if (!forms.length) return null;
  const over = forms.filter((f) => f.questions > max);
  if (over.length) {
    const n = over.length;
    return makeFinding(
      rule,
      m.width,
      "hint",
      `${n} ${plural(n, "form asks", "forms ask")} more than ${max} questions: ${over.map((f) => `${f.selector} asks ${f.questions}`).join(", ")}.`,
    );
  }
  return makeFinding(rule, m.width, "pass", `Every form asks ${max} questions or fewer.`);
}

export const formsEvaluators = {
  "forms.labels": labels,
  "forms.autocomplete": autocomplete,
  "forms.input-mode": inputMode,
  "forms.required": required,
  "forms.errors": errors,
  "forms.field-count": fieldCount,
};
