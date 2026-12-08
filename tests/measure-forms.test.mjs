import { test, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { openTarget } from "../src/browser.mjs";
import { measureForms } from "../src/measure/forms.mjs";
import { REST_ID } from "../src/measure/at-rest.mjs";
import { formsEvaluators } from "../src/report/evaluators/forms.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

// Stub rules (not kit data): field-count carries maxFields 6, the others take no threshold.
const stubs = parse(await fs.readFile(new URL("../scripts/stub-rules/forms.yaml", import.meta.url), "utf8"));
const stub = (id) => stubs.find((r) => r.measure === id);
const IDS = ["forms.labels", "forms.autocomplete", "forms.input-mode", "forms.required", "forms.errors", "forms.field-count"];
const LABEL_TAIL = "fields have no visible label (placeholder, title or aria-label alone, or a hidden label).";
const ERROR_NOTE = "No field is marked invalid in this render; error recovery needs a staged error render (the CLI never submits a form).";

let browser;
before(async () => {
  if (noBrowser) return;
  browser = await sharedBrowser();
});

async function onFixture(name, fn, width = 1400) {
  const file = fileURLToPath(new URL(`./fixtures/pages/${name}`, import.meta.url));
  const page = await openTarget(browser, file, width);
  try {
    return await fn(page);
  } finally {
    await page.context().close();
  }
}

// A page built from markup alone, for the counts no fixture needs to carry.
async function onMarkup(html, fn) {
  const context = await browser.newContext({ viewport: { width: 1000, height: 800 } });
  try {
    const page = await context.newPage();
    await page.setContent(html);
    return await fn(page);
  } finally {
    await context.close();
  }
}

const findings = (r, rules = {}) => Object.fromEntries(IDS.map((id) => [id, formsEvaluators[id](rules[id] ?? stub(id), { width: 1400, forms: r })]));

test("stub rules: one per id, maxFields 6 on field-count only", () => {
  assert.deepEqual(stubs.map((r) => r.measure).sort(), [...IDS].sort());
  assert.deepEqual(stub("forms.field-count").threshold, { maxFields: 6 });
  for (const id of IDS.filter((x) => x !== "forms.field-count")) assert.equal(stub(id).threshold, undefined, id);
});

test("forms-signup: labels, autocomplete, keyboards, marks, errors and field count", { skip: noBrowser }, async () => {
  const r = await onFixture("forms-signup.html", (page) => measureForms(page));
  assert.deepEqual(r.forms, [{ selector: "form#signup", questions: 14, fields: 17 }]);
  assert.equal(r.fields, 17);
  assert.equal(r.unnamed, 0);
  // Placeholder only, aria-label only, an sr-only label.
  assert.deepEqual(r.unlabeled, ["the you@example.com field (input#email)", "the Phone field (input#phone)", "the Password field (input#password)"]);
  assert.deepEqual(r.labelSource, {
    "the you@example.com field (input#email)": "placeholder alone",
    "the Phone field (input#phone)": "aria-label alone",
    "the Password field (input#password)": "hidden label",
  });
  // The Company field has aria-label and a painted label: its label is visible.
  assert.ok(!r.unlabeled.some((f) => f.includes("company")));
  assert.deepEqual(r.autocomplete, {
    checked: 7,
    missing: [
      { field: "the Full name field (input#full-name)", expected: "name", found: "" },
      { field: "the you@example.com field (input#email)", expected: "email", found: "" },
      { field: "the Phone field (input#phone)", expected: "tel", found: "" },
      { field: "the CEP field (input#cep)", expected: "postal-code", found: "" },
      { field: "the Company field (input#company)", expected: "organization", found: "" },
      { field: "the City * field (input#city)", expected: "address-level2", found: "" },
      { field: "the Birthday field (input#birth)", expected: "bday", found: "" },
    ],
  });
  assert.deepEqual(r.inputMode, { checked: 3, mismatched: [{ field: "the CEP field (input#cep)", purpose: "numeric" }] });
  // City is required and starred (the one field marked required); the others are optional and Nickname says so.
  assert.deepEqual(r.required, { checked: 1, marked: 1, unmarked: [], markedNotRequired: [] });
  assert.deepEqual(r.errors, { checked: 2, unlinked: ["the Coupon field (input#coupon)"] });
  assert.deepEqual(r.notes, []);

  const f = findings(r);
  assert.equal(f["forms.labels"].level, "hint");
  assert.equal(f["forms.labels"].message, `3 of 17 ${LABEL_TAIL}`);
  assert.deepEqual(f["forms.labels"].evidence, [
    "the you@example.com field (input#email): placeholder alone",
    "the Phone field (input#phone): aria-label alone",
    "the Password field (input#password): hidden label",
  ]);
  assert.equal(f["forms.autocomplete"].level, "hint");
  assert.equal(f["forms.autocomplete"].message, "7 fields that ask for data about the person have no matching autocomplete token.");
  assert.deepEqual(f["forms.autocomplete"].evidence, [
    "the Full name field (input#full-name): expected name, found none",
    "the you@example.com field (input#email): expected email, found none",
    "the Phone field (input#phone): expected tel, found none",
    "the CEP field (input#cep): expected postal-code, found none",
    "the Company field (input#company): expected organization, found none",
    "and 2 more",
  ]);
  assert.equal(f["forms.input-mode"].level, "hint");
  assert.equal(f["forms.input-mode"].message, "1 field opens a keyboard that does not match its data.");
  assert.deepEqual(f["forms.input-mode"].evidence, ["the CEP field (input#cep): numeric data, no numeric keyboard"]);
  assert.equal(f["forms.required"].level, "pass");
  assert.equal(f["forms.required"].message, "Required and optional fields are marked the same way.");
  assert.equal(f["forms.errors"].level, "hint");
  assert.equal(f["forms.errors"].message, "1 field marked invalid has no error message tied to it (aria-describedby or aria-errormessage).");
  assert.deepEqual(f["forms.errors"].evidence, ["the Coupon field (input#coupon)"]);
  assert.equal(f["forms.field-count"].level, "hint");
  assert.equal(f["forms.field-count"].message, "1 form asks more than 6 questions: form#signup asks 14.");
});

test("forms-kinds: only fields that take typed text are checked for autocomplete and keyboards; marks and errors in plural", { skip: noBrowser }, async () => {
  const r = await onFixture("forms-kinds.html", (page) => measureForms(page));
  assert.deepEqual(r.forms, [
    { selector: "form#order", questions: 11, fields: 11 },
    { selector: "(fields outside a form)", questions: 2, fields: 2 },
  ]);
  assert.deepEqual(r.unlabeled, ["the Search field (input#search)"]);
  // The "Email me the news" checkbox has an email purpose by its label and is not checked; an accepted
  // equivalent among several tokens counts.
  assert.deepEqual(r.autocomplete, {
    checked: 5,
    missing: [
      { field: "the Email field (input#o-email)", expected: "email", found: "" },
      { field: "the ZIP code field (input#o-zip)", expected: "postal-code", found: "off" },
    ],
  });
  // The Quantity select is numeric by its name and opens no keyboard: not checked.
  assert.deepEqual(r.inputMode, {
    checked: 4,
    mismatched: [
      { field: "the Email field (input#o-email)", purpose: "email" },
      { field: "the Phone field (input#o-phone)", purpose: "tel" },
    ],
  });
  assert.deepEqual(r.required, {
    checked: 1,
    marked: 1,
    unmarked: ["the Note field (input#o-note)", "the Gift message field (input#o-gift)"],
    markedNotRequired: ["the Name * field (input#o-name)"],
  });
  assert.deepEqual(r.errors, { checked: 2, unlinked: ["the Card note field (input#o-card)", "the Reference field (input#o-ref)"] });
  assert.deepEqual(r.notes, ["2 fields outside a form were not counted as one form."]);

  const f = findings(r);
  assert.equal(f["forms.labels"].message, `1 of 13 ${LABEL_TAIL}`);
  assert.deepEqual(f["forms.labels"].evidence, ["the Search field (input#search): aria-label alone"]);
  assert.equal(f["forms.autocomplete"].message, "2 fields that ask for data about the person have no matching autocomplete token.");
  assert.deepEqual(f["forms.autocomplete"].evidence, [
    "the Email field (input#o-email): expected email, found none",
    "the ZIP code field (input#o-zip): expected postal-code, found off",
  ]);
  assert.equal(f["forms.input-mode"].message, "2 fields open a keyboard that does not match their data.");
  assert.deepEqual(f["forms.input-mode"].evidence, [
    "the Email field (input#o-email): email data, no email keyboard",
    "the Phone field (input#o-phone): tel data, no tel keyboard",
  ]);
  assert.equal(f["forms.required"].level, "hint");
  assert.equal(
    f["forms.required"].message,
    "Required and optional fields are not marked the same way: 2 required fields carry no mark. 1 field is marked required but the form does not require it.",
  );
  assert.equal(f["forms.errors"].message, "2 fields marked invalid have no error message tied to them (aria-describedby or aria-errormessage).");
  // The two fields outside a form are not one form: only form#order is counted.
  assert.equal(f["forms.field-count"].message, "1 form asks more than 6 questions: form#order asks 11.");
});

test("forms-marks: unnamed fields are left to AR1, out of the list and the denominator", { skip: noBrowser }, async () => {
  const r = await onFixture("forms-marks.html", (page) => measureForms(page));
  assert.equal(r.fields, 9);
  assert.equal(r.unnamed, 1);
  assert.deepEqual(r.unlabeled, [
    "the Folded label field (input#m-folded)",
    "the Moved label field (input#m-moved)",
    "the Folded title field (input#m-lb-folded)",
    "the Your title field (input#m-title)",
  ]);
  assert.ok(r.notes.includes("1 field has no name at all; AR1 reports it."), JSON.stringify(r.notes));
  const f = findings(r);
  assert.equal(f["forms.labels"].message, `4 of 8 ${LABEL_TAIL}`);
  assert.deepEqual(f["forms.labels"].evidence, [
    "the Folded label field (input#m-folded): hidden label",
    "the Moved label field (input#m-moved): hidden label",
    "the Folded title field (input#m-lb-folded): hidden aria-labelledby text",
    "the Your title field (input#m-title): title alone",
  ]);
  // Starred and worded marks on fields the form does not require.
  assert.deepEqual(r.required.markedNotRequired, ["the Email * field (input#m-star)"]);
});

test("unnamed and outside notes in plural and singular; a page whose fields are all unnamed has no labels finding", { skip: noBrowser }, async () => {
  const r = await onMarkup('<input id="a" type="text"><input id="b" type="text"><form id="f"><label for="c">City</label><input id="c" type="text"></form>', (page) =>
    measureForms(page),
  );
  assert.ok(r.notes.includes("2 fields have no name at all; AR1 reports them."), JSON.stringify(r.notes));
  assert.ok(r.notes.includes("2 fields outside a form were not counted as one form."), JSON.stringify(r.notes));
  const one = await onMarkup('<input id="a" type="text">', (page) => measureForms(page));
  assert.ok(one.notes.includes("1 field outside a form was not counted as one form."), JSON.stringify(one.notes));
  assert.equal(formsEvaluators["forms.labels"](stub("forms.labels"), { width: 1000, forms: one }), null);
  assert.equal(formsEvaluators["forms.field-count"](stub("forms.field-count"), { width: 1000, forms: one }), null, "no <form>");
});

// The limit H2 states: no login-name purpose, so "Username" alone is not checked, while "User name" reads as a
// name and its username token reads as missing.
test("a login field: Username alone is not checked, User name expects a name token", { skip: noBrowser }, async () => {
  const r = await onMarkup(
    '<form id="f"><label for="u">Username</label><input id="u" type="text"><label for="n">User name</label><input id="n" type="text" autocomplete="username"></form>',
    (page) => measureForms(page),
  );
  assert.deepEqual(r.autocomplete, { checked: 1, missing: [{ field: "the User name field (input#n)", expected: "name", found: "username" }] });
});

test("forms.required: no vacuous pass; with nothing to set against the form, it claims only the required marks", { skip: noBrowser }, async () => {
  // Every field optional, one saying so: nothing marked required, no form with both kinds.
  const optional = await onMarkup(
    '<form id="f"><label for="a">Name (optional)</label><input id="a" type="text"><label for="b">Town</label><input id="b" type="text"></form>',
    (page) => measureForms(page),
  );
  assert.deepEqual(optional.required, { checked: 0, marked: 0, unmarked: [], markedNotRequired: [] });
  assert.equal(formsEvaluators["forms.required"](stub("forms.required"), { width: 1000, forms: optional }), null);
  // Every field required and starred: no form with both kinds, two marks set against the form.
  const starred = await onMarkup(
    '<form id="f"><label for="a">Name *</label><input id="a" type="text" required><label for="b">Town *</label><input id="b" type="text" required></form>',
    (page) => measureForms(page),
  );
  assert.deepEqual(starred.required, { checked: 0, marked: 2, unmarked: [], markedNotRequired: [] });
  const f = formsEvaluators["forms.required"](stub("forms.required"), { width: 1000, forms: starred });
  assert.equal(f.level, "pass");
  assert.equal(f.message, "2 fields marked required are required by the form.");
  const single = { ...starred, required: { ...starred.required, marked: 1 } };
  assert.equal(formsEvaluators["forms.required"](stub("forms.required"), { width: 1000, forms: single }).message, "1 field marked required is required by the form.");
});

test("forms-hidden: reader notes reach the report and hidden fields are never counted", { skip: noBrowser }, async () => {
  const r = await onFixture("forms-hidden.html", (page) => measureForms(page));
  assert.equal(r.fields, 1);
  assert.equal(r.unnamed, 1);
  assert.deepEqual(r.unlabeled, []);
  assert.ok(r.notes.includes("1 embedded frame (iframe) was not read; a form inside one is not counted."), JSON.stringify(r.notes));
  assert.ok(r.notes.includes("1 disabled control was left out."), JSON.stringify(r.notes));
  assert.ok(r.notes.includes("1 field has no name at all; AR1 reports it."), JSON.stringify(r.notes));
  assert.equal(findings(r)["forms.labels"], null);
});

test("forms-none: every evaluator is null and the notes say what was missing", { skip: noBrowser }, async () => {
  const r = await onFixture("forms-none.html", (page) => measureForms(page));
  assert.equal(r.fields, 0);
  assert.deepEqual(r.notes, ["No visible form field on this page.", ERROR_NOTE]);
  const f = findings(r);
  for (const id of IDS) assert.equal(f[id], null, id);
});

test("evaluators: plural field-count, both pass messages, and no threshold means no field-count finding", () => {
  const base = {
    forms: [
      { selector: "form#a", questions: 8, fields: 8 },
      { selector: "form#b", questions: 9, fields: 9 },
      { selector: "form#c", questions: 3, fields: 3 },
    ],
    fields: 20,
    unnamed: 0,
    unlabeled: [],
    labelSource: {},
    autocomplete: { checked: 2, missing: [] },
    inputMode: { checked: 1, mismatched: [] },
    required: { checked: 0, marked: 0, unmarked: [], markedNotRequired: [] },
    errors: { checked: 0, unlinked: [] },
    notes: [],
  };
  const f = findings(base);
  assert.equal(f["forms.field-count"].message, "2 forms ask more than 6 questions: form#a asks 8, form#b asks 9.");
  assert.equal(f["forms.labels"].message, "All 20 fields have a visible label.");
  assert.equal(f["forms.autocomplete"].level, "pass");
  assert.equal(f["forms.input-mode"].level, "pass");
  assert.equal(f["forms.required"], null);
  assert.equal(f["forms.errors"], null);
  const small = { ...base, forms: [{ selector: "form#c", questions: 3, fields: 3 }] };
  assert.equal(findings(small)["forms.field-count"].message, "Every form asks 6 questions or fewer.");
  const bare = { ...stub("forms.field-count"), threshold: undefined };
  assert.equal(formsEvaluators["forms.field-count"](bare, { width: 1, forms: base }), null);
  // A plural markedNotRequired alone, in a page with no form that has both required and optional questions.
  const marks = { ...base, required: { checked: 0, marked: 2, unmarked: [], markedNotRequired: ["x", "y"] } };
  assert.equal(findings(marks)["forms.required"].message, "2 fields are marked required but the form does not require them.");
});

test("the page is left as it was", { skip: noBrowser }, async () => {
  await onFixture("forms-signup.html", async (page) => {
    const state = () =>
      page.evaluate(() => ({
        values: [...document.querySelectorAll("input, select, textarea")].map((el) => [el.value, el.checked, el.selectedIndex]),
        href: location.href,
        history: history.length,
      }));
    const before = await state();
    await measureForms(page);
    assert.deepEqual(await page.evaluate(() => window.__events), { submit: 0, input: 0, change: 0, click: 0, keydown: 0 });
    assert.deepEqual(await state(), before);
    assert.equal(await page.evaluate((id) => document.getElementById(id) === null && !("__lazuliAtRest" in window), REST_ID), true);
  });
});

test("two runs give the same report", { skip: noBrowser }, async () => {
  const [a, b] = await onFixture("forms-signup.html", async (page) => [await measureForms(page), await measureForms(page)]);
  assert.deepEqual(a, b);
});

test("an animated form reads at rest", { skip: noBrowser }, async () => {
  await onFixture("forms-animated.html", async (page) => {
    for (let i = 0; i < 5; i += 1) {
      const r = await measureForms(page);
      assert.equal(r.fields, 1);
      assert.deepEqual(r.unlabeled, [], `run ${i + 1}`);
    }
    // The endless animation plays again after the read.
    assert.equal(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length), 1);
  });
});

// WCAG 1.3.5 input purposes: an email address that is the account's login takes "username", and both tokens
// identify the purpose; "email" stays accepted.
test("an email field that is the login accepts username as well as email", { skip: noBrowser }, async () => {
  const r = await onMarkup(
    '<form id="f"><label for="a">Email address</label><input id="a" type="email" autocomplete="username"><label for="b">Email</label><input id="b" type="email" autocomplete="email"><label for="c">Email</label><input id="c" type="email" autocomplete="tel"></form>',
    (page) => measureForms(page),
  );
  assert.deepEqual(r.autocomplete, { checked: 3, missing: [{ field: "the Email field (input#c)", expected: "email", found: "tel" }] });
});
