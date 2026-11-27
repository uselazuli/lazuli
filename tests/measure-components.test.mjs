import { test, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { openTarget } from "../src/browser.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

const composition = await fs.readFile(new URL("../src/measure/in-page/composition.js", import.meta.url), "utf8");
const look = await fs.readFile(new URL("../src/measure/in-page/look.js", import.meta.url), "utf8").catch(() => "undefined");

let browser;
before(async () => {
  if (noBrowser) return;
  browser = await sharedBrowser();
});

const PROPS = ["border-radius", "background-color", "color"];

// Evaluates the components reader with look.js injected, as the measurers do.
const readComponents = (page, opts) =>
  page.evaluate(`(${composition})(${JSON.stringify({ read: "components", props: PROPS, ...opts })}, ${look})`);

async function onFixture(name, fn, width = 1400) {
  const file = fileURLToPath(new URL(`./fixtures/pages/${name}`, import.meta.url));
  const page = await openTarget(browser, file, width);
  try {
    return await fn(page);
  } finally {
    await page.context().close();
  }
}

const bySignature = (r, sig) => r.components.filter((c) => c.signature === sig);

test("components: kinds, identity signatures and state markers", { skip: noBrowser }, async () => {
  const [kept, pruned] = await onFixture("components.html", async (page) => [
    await readComponents(page, { keepPinned: true }),
    await readComponents(page, {}),
  ]);
  const sigs = kept.components.map((c) => c.signature);

  // Nav links in the sticky header: present only with keepPinned.
  const home = bySignature(kept, "link:home");
  assert.equal(home.length, 1, JSON.stringify(sigs));
  assert.equal(home[0].kind, "link");
  assert.equal(home[0].current, true);
  assert.equal(bySignature(kept, "link:about")[0].current, false);
  assert.equal(bySignature(pruned, "link:home").length, 0);
  assert.equal(bySignature(pruned, "link:about").length, 0);

  // Unlabeled icon button.
  const icon = bySignature(kept, "button:");
  assert.equal(icon.length, 1, JSON.stringify(sigs));
  assert.equal(icon[0].named, false);

  // Painted link, classless button, data-component with its heading, a text field.
  assert.equal(bySignature(kept, "button:start")[0].kind, "button");
  assert.equal(bySignature(kept, "button:start")[0].named, true);
  assert.equal(bySignature(kept, "button:send")[0].kind, "button");
  assert.equal(bySignature(kept, "button:send")[0].selector, "button");
  assert.equal(bySignature(kept, "component:card")[0].kind, "component");
  assert.equal(bySignature(kept, "h3")[0].kind, "heading");
  assert.equal(bySignature(kept, "field:text:email")[0].kind, "field");
  assert.equal(bySignature(kept, "field:text:email")[0].invalid, false);

  // State markers.
  assert.equal(bySignature(kept, "button:locked")[0].disabled, true);
  assert.equal(bySignature(kept, "link:later")[0].disabled, true);
  assert.equal(bySignature(kept, "button:send")[0].disabled, false);
  assert.equal(bySignature(kept, "field:text:phone")[0].invalid, true);

  // Hidden, clipped and off-page content is absent either way; a fixed bar inside an overflow clip is kept.
  for (const r of [kept, pruned]) {
    const s = r.components.map((c) => c.signature);
    assert.ok(!s.includes("button:hidden"), JSON.stringify(s));
    assert.ok(!s.includes("button:clipped"), JSON.stringify(s));
    assert.ok(!s.includes("button:sticky"), JSON.stringify(s));
    assert.ok(!s.includes("link:skip to content"), JSON.stringify(s));
    assert.ok(!s.includes("link:drawer link"), JSON.stringify(s));
  }
  // The skip link (before the left edge) either way; the fixed drawer past the right edge only with
  // keepPinned (without it, the fixed subtree is pruned before).
  assert.ok(kept.notes.includes("2 elements placed outside the page (before its top or left edge, or past its right edge) were not counted."), JSON.stringify(kept.notes));
  assert.ok(pruned.notes.includes("1 element placed outside the page (before its top or left edge, or past its right edge) was not counted."), JSON.stringify(pruned.notes));

  // Accessible names: input value, submit default, img alt, aria-labelledby, hidden and clipped text left out.
  const send = bySignature(kept, "button:send");
  assert.deepEqual(send.map((c) => c.selector), ["button", "input"]);
  assert.equal(send[1].named, true);
  assert.equal(send[1].label, "Send");
  assert.equal(bySignature(kept, "button:submit").length, 1, JSON.stringify(sigs));
  const search = bySignature(kept, "button:search");
  assert.equal(search.length, 1, JSON.stringify(sigs));
  assert.equal(search[0].named, true);
  assert.equal(bySignature(kept, "button:close dialog").length, 1, JSON.stringify(sigs));
  assert.equal(bySignature(kept, "button:x").length, 0);
  assert.equal(bySignature(kept, "button:cart").length, 1, JSON.stringify(sigs));
  assert.equal(bySignature(kept, "button:menu").length, 1, JSON.stringify(sigs));

  // Precedence of the name order.
  assert.equal(bySignature(kept, "button:close menu").length, 1, JSON.stringify(sigs)); // aria-label over visible text
  assert.equal(bySignature(kept, "button:dismiss").length, 0, JSON.stringify(sigs));
  assert.equal(bySignature(kept, "button:save draft").length, 1, JSON.stringify(sigs)); // aria-labelledby over aria-label
  assert.equal(bySignature(kept, "button:store").length, 0, JSON.stringify(sigs));
  const help = bySignature(kept, "link:help center"); // a title-only link
  assert.equal(help.length, 1, JSON.stringify(sigs));
  assert.equal(help[0].named, true);
  const zoom = bySignature(kept, "button:zoom in"); // an image-only button with title and no alt
  assert.equal(zoom.length, 1, JSON.stringify(sigs));
  assert.equal(zoom[0].named, true);
  assert.equal(bySignature(kept, "button:fixed").length, 1, JSON.stringify(sigs));
  assert.equal(bySignature(pruned, "button:fixed").length, 0);

  // data-component on the control itself names it for matching (the signature); the control keeps its kind
  // and its accessible name as label.
  const buy = bySignature(kept, "component:buy");
  assert.equal(buy.length, 1, JSON.stringify(sigs));
  assert.equal(buy[0].kind, "button");
  assert.equal(buy[0].named, true);
  assert.equal(buy[0].label, "Get started");
  assert.ok(!sigs.includes("button:get started"), JSON.stringify(sigs));

  // A control with more descendants than a look with parts reads is noted (E3).
  assert.ok(kept.notes.includes("1 control has more than 20 descendant elements (up to 22); a look with parts reads the first 20."), JSON.stringify(kept.notes));

  // Labels keep the original text (E8).
  assert.equal(bySignature(kept, "button:start")[0].label, "Start");

  // Looks are read on self only.
  assert.equal(bySignature(kept, "button:start")[0].look["self border-radius"], "6px");
  assert.deepEqual(Object.keys(bySignature(kept, "button:send")[0].look).sort(), PROPS.map((p) => `self ${p}`).sort());

  assert.deepEqual(kept.present, { disabled: 2, invalid: 1, busy: 1, alert: 1, status: 1, progressbar: 1 });
  assert.equal(kept.elements, undefined);
});

test("components: a look is null without lookOf", { skip: noBrowser }, async () => {
  const r = await onFixture("components-tailwind-a.html", (page) =>
    page.evaluate(`(${composition})(${JSON.stringify({ read: "components", props: PROPS })})`),
  );
  assert.equal(r.components.length, 1);
  assert.equal(r.components[0].look, null);
});

test("components: the same button under different utility classes is one signature with different looks", { skip: noBrowser }, async () => {
  const a = await onFixture("components-tailwind-a.html", (page) => readComponents(page, {}));
  const b = await onFixture("components-tailwind-b.html", (page) => readComponents(page, {}));
  assert.equal(a.components.length, 1);
  assert.equal(b.components.length, 1);
  assert.equal(a.components[0].signature, "button:get started");
  assert.equal(b.components[0].signature, "button:get started");
  assert.equal(a.components[0].label, "Get started");
  assert.notEqual(a.components[0].selector, b.components[0].selector); // different class lists
  assert.equal(a.components[0].look["self border-radius"], "8px");
  assert.equal(b.components[0].look["self border-radius"], "4px");
});

test("components: elements: true returns the component nodes in the same order", { skip: noBrowser }, async () => {
  const same = await onFixture("components.html", async (page) => {
    const handle = await page.evaluateHandle(`(${composition})(${JSON.stringify({ read: "components", props: PROPS, keepPinned: true, elements: true })}, ${look})`);
    try {
      return await handle.evaluate((r) => r.elements.length === r.components.length && r.elements.every((el) => el instanceof Element));
    } finally {
      await handle.dispose();
    }
  });
  assert.equal(same, true);
});

test("look.js with parts reads ::after and children", { skip: noBrowser }, async () => {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await page.setContent(`<style>
      a.go::after { content: ""; display: inline-block; width: 4px; height: 4px; border-radius: 2px; }
      a.go .ic { border-radius: 3px; }
    </style><a class="go" href="/x"><span class="ic">i</span>Go</a>`);
    const r = await page.evaluate(`(${look})(document.querySelector("a"), ["border-radius"], true)`);
    assert.equal(r["self border-radius"], "0px");
    assert.equal(r["::after border-radius"], "2px");
    assert.equal(r["::before border-radius"], undefined);
    assert.equal(r["child0 border-radius"], "3px");
    const many = await page.evaluate(`(() => {
      const b = document.createElement("button");
      b.innerHTML = "<span></span>".repeat(25);
      document.body.append(b);
      return (${look})(b, ["border-radius"], true);
    })()`);
    assert.ok("child19 border-radius" in many);
    assert.ok(!("child20 border-radius" in many));
    const self = await page.evaluate(`(${look})(document.querySelector("a"), ["border-radius"], false)`);
    assert.deepEqual(Object.keys(self), ["self border-radius"]);
  } finally {
    await context.close();
  }
});
