import { test, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { openTarget } from "../src/browser.mjs";
import { actOf } from "../src/project/tasks.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

const composition = await fs.readFile(new URL("../src/measure/in-page/composition.js", import.meta.url), "utf8");

let browser;
before(async () => {
  if (noBrowser) return;
  browser = await sharedBrowser();
});

// Evaluates one reader of the composition library, as the measurers do.
const read = (page, name) => page.evaluate(`(${composition})(${JSON.stringify({ read: name, keepPinned: true })})`);

async function onFixture(name, fn, width = 1400) {
  const file = fileURLToPath(new URL(`./fixtures/pages/${name}`, import.meta.url));
  const page = await openTarget(browser, file, width);
  try {
    return await fn(page);
  } finally {
    await page.context().close();
  }
}

const byId = (report, id) => report.forms.flatMap((f) => f.fields).find((f) => f.selector === `${f.tag}#${id}`);
const pick = (f) => ({ nameFrom: f.nameFrom, visibleLabel: f.visibleLabel, purpose: f.purpose, numeric: f.numeric, marked: f.marked, errorText: f.errorText });

test("forms reader: signup fields with name source, visible label, purpose, marks and errors", { skip: noBrowser }, async () => {
  const r = await onFixture("forms-signup.html", (page) => read(page, "forms"));
  assert.equal(r.forms.length, 1);
  assert.equal(r.forms[0].selector, "form#signup");
  assert.equal(r.fields, 17);
  assert.equal(r.unnamed, 0);
  // Text fields, the textarea and the select one each; the radios of `plan` one; the checkboxes of `topics` one.
  assert.equal(r.forms[0].questions, 14);
  assert.deepEqual(r.notes, []);

  const expect = {
    "full-name": { nameFrom: "label", visibleLabel: true, purpose: "name", numeric: false, marked: null, errorText: null },
    email: { nameFrom: "placeholder", visibleLabel: false, purpose: "email", numeric: false, marked: null, errorText: null },
    phone: { nameFrom: "aria-label", visibleLabel: false, purpose: "tel", numeric: false, marked: null, errorText: null },
    cep: { nameFrom: "label", visibleLabel: true, purpose: "postal-code", numeric: true, marked: null, errorText: null },
    password: { nameFrom: "label", visibleLabel: false, purpose: null, numeric: false, marked: null, errorText: null },
    company: { nameFrom: "aria-label", visibleLabel: true, purpose: "organization", numeric: false, marked: null, errorText: null },
    "plan-basic": { nameFrom: "label", visibleLabel: true, purpose: null, numeric: false, marked: null, errorText: null },
    about: { nameFrom: "label", visibleLabel: true, purpose: null, numeric: false, marked: null, errorText: null },
    country: { nameFrom: "label", visibleLabel: true, purpose: null, numeric: false, marked: null, errorText: null },
    city: { nameFrom: "label", visibleLabel: true, purpose: "address-level2", numeric: false, marked: "required", errorText: null },
    nickname: { nameFrom: "label", visibleLabel: true, purpose: null, numeric: false, marked: "optional", errorText: null },
    birth: { nameFrom: "label", visibleLabel: true, purpose: "bday", numeric: false, marked: null, errorText: "Use the format DD/MM/YYYY." },
    coupon: { nameFrom: "label", visibleLabel: true, purpose: null, numeric: false, marked: null, errorText: null },
  };
  for (const [id, want] of Object.entries(expect)) {
    const f = byId(r, id);
    assert.ok(f, `field ${id} listed`);
    assert.deepEqual(pick(f), want, id);
  }

  const password = byId(r, "password");
  assert.equal(password.name, "Password", "an sr-only label still names the field");
  assert.equal(password.labelText, "");
  const company = byId(r, "company");
  assert.equal(company.name, "Company");
  assert.equal(company.labelText, "Company name");
  // A label wrapping a select: the option text is not part of the name.
  assert.equal(byId(r, "country").name, "Country");
  assert.equal(byId(r, "country").autocomplete, "country");
  assert.equal(byId(r, "country").tag, "select");
  assert.equal(byId(r, "cep").inputmode, "");
  assert.equal(byId(r, "city").required, true);
  assert.equal(byId(r, "city").labelText, "City *");
  assert.equal(byId(r, "birth").invalid, true);
  assert.equal(byId(r, "coupon").invalid, true);
  assert.equal(byId(r, "full-name").invalid, false);
  assert.equal(byId(r, "plan-pro").group, "plan");
  assert.equal(byId(r, "topic-tips").group, "topics");
  assert.equal(byId(r, "about").group, null);
  assert.equal(byId(r, "email").type, "email");
  assert.ok(!r.forms[0].fields.some((f) => f.selector === "button#create"), "the submit button is no field");
});

test("forms reader: marks, hidden labels and labelledby", { skip: noBrowser }, async () => {
  const r = await onFixture("forms-marks.html", (page) => read(page, "forms"));
  const f = (id) => byId(r, id);
  // `*` counts as a character anywhere in the label; the words match whole tokens.
  assert.equal(f("m-star").marked, "required");
  assert.equal(f("m-star").required, false);
  assert.equal(f("m-word").marked, "required");
  assert.equal(f("m-word").required, true, "aria-required counts as required");
  assert.equal(f("m-opt").marked, "optional");

  // A label in a collapsed parent and a label moved off the page name the field but are not visible.
  assert.deepEqual([f("m-folded").name, f("m-folded").nameFrom, f("m-folded").visibleLabel, f("m-folded").labelText], ["Folded label", "label", false, ""]);
  assert.deepEqual([f("m-moved").name, f("m-moved").visibleLabel], ["Moved label", false]);

  assert.deepEqual([f("m-lb").name, f("m-lb").nameFrom, f("m-lb").visibleLabel, f("m-lb").labelText], ["Shown title", "labelledby", true, "Shown title"]);
  assert.deepEqual([f("m-lb-folded").name, f("m-lb-folded").nameFrom, f("m-lb-folded").visibleLabel], ["Folded title", "labelledby", false]);
  assert.deepEqual([f("m-title").name, f("m-title").nameFrom, f("m-title").visibleLabel], ["Your title", "title", false]);

  const none = f("m-nothing");
  assert.deepEqual([none.name, none.nameFrom, none.visibleLabel, none.labelText], ["", "", false, ""]);
  assert.equal(none.purpose, "tel", "whatsapp in the name attribute");
  assert.equal(none.numeric, true, "number in the name attribute");
  assert.equal(r.unnamed, 1);
});

test("forms reader: hidden, clipped, off-page, disabled and framed fields are left out", { skip: noBrowser }, async () => {
  const r = await onFixture("forms-hidden.html", (page) => read(page, "forms"));
  assert.equal(r.forms.length, 1);
  assert.deepEqual(r.forms[0].fields.map((f) => f.selector), ["input#nameless"]);
  assert.equal(r.fields, 1);
  assert.equal(r.unnamed, 1);
  assert.equal(r.forms[0].questions, 1);
  assert.ok(r.notes.includes("1 embedded frame (iframe) was not read; a form inside one is not counted."), JSON.stringify(r.notes));
  assert.ok(r.notes.includes("1 disabled control was left out."), JSON.stringify(r.notes));
});

test("custom controls: a checkbox, radio or file input hidden by its own style is read through its visible label", { skip: noBrowser }, async () => {
  const [forms, acts, faces] = await onFixture("forms-custom.html", async (page) => [
    await read(page, "forms"),
    await read(page, "actions"),
    await page.evaluate(() =>
      Object.fromEntries(
        ["bs-agree", "size-s", "size-m", "notify", "cv"].map((id) => {
          const r = document.getElementById(`${id}-face`).getBoundingClientRect();
          return [id, { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height }];
        }),
      ),
    ),
  ]);
  const ids = ["bs-agree", "size-s", "size-m", "notify", "cv"];
  assert.equal(forms.forms.length, 1);
  const fields = forms.forms[0].fields;
  // Bootstrap 4 custom checkbox, Bootstrap 5 button radios, a Tailwind sr-only peer toggle, a styled file
  // upload. Not counted: display none, a hidden label, a faded or collapsed parent, a transparent text
  // field, a transparent checkbox with no label.
  assert.deepEqual(fields.map((f) => f.selector), ids.map((id) => `input#${id}`));
  assert.ok(fields.every((f) => f.custom === true && f.visibleLabel === true));
  assert.deepEqual(fields.map((f) => f.name), ["I agree to the terms", "Small", "Medium", "Notify me", "Upload your CV"]);
  assert.equal(fields[0].required, true);
  assert.equal(forms.forms[0].questions, 4, "the two size radios are one question");
  assert.ok(forms.notes.includes("5 custom controls read through their visible label."), JSON.stringify(forms.notes));

  assert.deepEqual(acts.actions.map((a) => [a.selector, a.kind]), [
    ["input#bs-agree", "choice"],
    ["input#size-s", "choice"],
    ["input#size-m", "choice"],
    ["input#notify", "choice"],
    ["input#cv", "field"],
  ]);
  for (const a of acts.actions) assert.deepEqual(a.box, faces[a.selector.slice("input#".length)], `${a.selector} box is its label's box`);
  assert.ok(acts.notes.includes("5 custom controls read through their visible label."), JSON.stringify(acts.notes));
});

test("custom controls: a plain field is not custom", { skip: noBrowser }, async () => {
  const r = await onFixture("forms-signup.html", (page) => read(page, "forms"));
  assert.ok(r.forms[0].fields.every((f) => f.custom === false));
});

test("forms reader: a page with no form", { skip: noBrowser }, async () => {
  const r = await onFixture("forms-none.html", (page) => read(page, "forms"));
  assert.deepEqual(r.forms, []);
  assert.equal(r.fields, 0);
  assert.equal(r.unnamed, 0);
  assert.deepEqual(r.notes, []);
});

test("actions reader: visible links and buttons in document order, first view, absolute hrefs", { skip: noBrowser }, async () => {
  const [r, url] = await onFixture("task-home.html", async (page) => [await read(page, "actions"), page.url()]);
  const abs = (h) => new URL(h, url).href;
  assert.deepEqual(
    r.actions.map((a) => [a.selector, a.kind, a.name, a.firstView, a.href]),
    [
      ["a#nav-about", "link", "About", true, abs("about.html")],
      ["a#nav-prices", "link", "Prices", true, abs("/prices")],
      ["button#hamburger", "button", "Open menu", true, null],
      // A painted link and a role=button link are links: they have an href.
      ["a#hero-cta", "link", "Book now", true, abs("task-form.html")],
      ["a#hero-role", "link", "More", true, abs("#more")],
      ["a#far-link", "link", "FAQ", false, "https://example.com/faq"],
      // A non-web scheme is kept as it is, so a later step can mark it as leaving.
      ["a#mail", "link", "Write to us", false, "mailto:hello@example.com"],
    ],
  );
  for (const a of r.actions) {
    assert.equal(a.form, null);
    assert.equal(a.submits, false);
    assert.equal(a.formAction, null);
    assert.ok(a.box.w > 0 && a.box.h > 0, a.selector);
  }
  assert.ok(r.actions.find((a) => a.selector === "a#far-link").box.y > 2000, "page coordinates");
  assert.deepEqual(r.notes, []);
});

test("actions reader: form controls, submits, form index and form action", { skip: noBrowser }, async () => {
  const [r, forms, url] = await onFixture("task-form.html", async (page) => [await read(page, "actions"), await read(page, "forms"), page.url()]);
  assert.deepEqual(forms.forms.map((f) => f.selector), ["form#book", "(fields outside a form)"]);
  const book = "https://example.com/book";
  assert.deepEqual(
    r.actions.map((a) => [a.selector, a.kind, a.name, a.form, a.submits, a.formAction]),
    [
      ["input#visitor", "field", "Your name", 0, false, book],
      ["input#agree", "choice", "I agree", 0, false, book],
      ["select#day", "select", "Day", 0, false, book],
      // A button with no type submits its form.
      ["button#send", "button", "Send", 0, true, book],
      ["input#img-send", "button", "Go", 0, true, book],
      ["button#reset-btn", "button", "Clear", 0, false, book],
      // Its form has no visible field, so no forms-reader index, but it still submits, to its own formaction.
      ["button#next", "button", "Next", null, true, new URL("next.html", url).href],
      ["input#search", "field", "Search", null, false, null],
      ["summary#faq", "other", "Questions", null, false, null],
      ["div#tab", "other", "Tab one", null, false, null],
    ],
  );
  assert.ok(r.notes.includes("1 embedded frame (iframe) was not read; a link or control inside one is not mapped."), JSON.stringify(r.notes));
  assert.ok(r.notes.includes("1 disabled control was left out."), JSON.stringify(r.notes));
});

test("actions reader: a control of a form whose default button has a formaction posts where that button does", { skip: noBrowser }, async () => {
  const [r, url] = await onFixture("task-formaction.html", async (page) => [await read(page, "actions"), page.url()]);
  const send = "https://example.com/send";
  // Enter in the field submits through the default button, so the field posts where that button does.
  assert.deepEqual(
    r.actions.map((a) => [a.selector, a.submits, a.formAction]),
    [
      ["input#who", false, send],
      ["button#go", true, send],
      ["button#clear", false, send],
      ["input#mail", false, "https://example.com/pic"],
      ["input#pic-go", true, "https://example.com/pic"],
    ],
  );
  assert.ok(url.startsWith("file:"));
  const local = { local: true, origin: "null", pageUrl: url };
  for (const a of r.actions) assert.deepEqual(actOf(a, local), { act: "stop", reason: "the form posts to a site that is not local" }, a.selector);
});

test("the readers only read: no event fires and no value changes", { skip: noBrowser }, async () => {
  for (const name of ["forms-signup.html", "task-form.html"]) {
    await onFixture(name, async (page) => {
      const state = () =>
        page.evaluate(() => ({
          values: [...document.querySelectorAll("input, select, textarea")].map((el) => [el.value, el.checked, el.selectedIndex]),
          href: location.href,
          history: history.length,
        }));
      const before = await state();
      await read(page, "forms");
      await read(page, "actions");
      assert.deepEqual(await page.evaluate(() => window.__events), { submit: 0, input: 0, change: 0, click: 0, keydown: 0 }, name);
      assert.deepEqual(await state(), before, name);
    });
  }
});

test("forms and actions readers give the same result on two runs", { skip: noBrowser }, async () => {
  const [a, b] = await onFixture("forms-signup.html", async (page) => [
    [await read(page, "forms"), await read(page, "actions")],
    [await read(page, "forms"), await read(page, "actions")],
  ]);
  assert.deepEqual(a, b);
});
