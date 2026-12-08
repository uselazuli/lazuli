import { test, before } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { openTarget } from "../src/browser.mjs";
import { measureWeight } from "../src/measure/weight.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

let browser;
before(async () => {
  if (noBrowser) return;
  browser = await sharedBrowser();
});

async function measure(name, opts, width = 1000) {
  const file = fileURLToPath(new URL(`./fixtures/pages/${name}`, import.meta.url));
  const page = await openTarget(browser, file, width);
  try {
    return await measureWeight(page, opts);
  } finally {
    await page.context().close();
  }
}

test("strong CTA is the heaviest element", { skip: noBrowser }, async () => {
  const r = await measure("weight-strong-cta.html");
  assert.equal(r.primary.rank, 1);
  assert.equal(r.order[0].label, "Get started");
  assert.equal(r.order[0].score, 1);
});

test("buried CTA ranks below the loud image", { skip: noBrowser }, async () => {
  const r = await measure("weight-buried-cta.html");
  assert.ok(r.primary.rank > 2, `rank was ${r.primary.rank}`);
  assert.equal(r.order[0].label, "Decoration");
});

test("blurPx defaults to 20 and echoes the option", { skip: noBrowser }, async () => {
  assert.equal((await measure("weight-strong-cta.html")).blurPx, 20);
  assert.equal((await measure("weight-strong-cta.html", { blurPx: 8 })).blurPx, 8);
});

test("order is at most 5 entries with scores in 0..1 and readable selectors", { skip: noBrowser }, async () => {
  const r = await measure("weight-buried-cta.html");
  assert.ok(r.order.length <= 5);
  for (const e of r.order) {
    assert.ok(e.score >= 0 && e.score <= 1);
    assert.ok(e.selector.length > 0 && e.selector.length < 60);
  }
});

test("page without candidates returns an empty order and null primary", { skip: noBrowser }, async () => {
  const r = await measure("transparent-bg.html");
  assert.deepEqual(r.order, []);
  assert.equal(r.primary, null);
});

test("a viewport-filling image is ranked and outweighs a small button", { skip: noBrowser }, async () => {
  const r = await measure("weight-fullbleed.html");
  assert.equal(r.order[0].label, "Full bleed hero");
  assert.ok(r.primary.rank > 1, `rank was ${r.primary.rank}`);
});

test("blurPx is clamped to a finite range", { skip: noBrowser }, async () => {
  assert.equal((await measure("weight-strong-cta.html", { blurPx: 100000 })).blurPx, 100);
  assert.equal((await measure("weight-strong-cta.html", { blurPx: -3 })).blurPx, 1);
  assert.equal((await measure("weight-strong-cta.html", { blurPx: NaN })).blurPx, 20);
});

test("a link styled as a button is the primary action", { skip: noBrowser }, async () => {
  const r = await measure("weight-styled-link-cta.html");
  assert.ok(r.primary, "expected a primary");
  assert.equal(r.primary.rank, 1, JSON.stringify(r));
  assert.equal(r.order[0].label, "Book now");
});

test("defects page: header CTA and sub-44px buttons are not guessed as the main action", { skip: noBrowser }, async () => {
  const r = await measure("defects.html");
  assert.equal(r.primary, null, JSON.stringify(r.primary));
  assert.match(r.primaryReason, /data-primary|44/);
});

test("a hamburger button in the header is skipped; the real CTA is chosen", { skip: noBrowser }, async () => {
  const r = await measure("weight-header-menu.html");
  assert.ok(r.primary, "expected a primary");
  assert.match(r.primary.selector, /cta/);
  assert.equal(r.primary.explicit, false);
});

test("a button smaller than 44x44 is skipped", { skip: noBrowser }, async () => {
  const r = await measure("weight-tiny-button.html");
  assert.ok(r.primary, "expected a primary");
  assert.match(r.primary.selector, /cta/);
});

test("data-primary is reported as explicit", { skip: noBrowser }, async () => {
  const r = await measure("weight-strong-cta.html");
  assert.equal(r.primary.explicit, true);
});

test("a padded transparent nav link is neither primary nor a candidate", { skip: noBrowser }, async () => {
  const r = await measure("weight-transparent-nav-link.html");
  assert.ok(r.primary, "expected a primary");
  assert.ok(r.primary.selector.includes("go"), r.primary.selector);
  assert.ok(!r.order.some((e) => e.label === "Pricing"), JSON.stringify(r.order));
});

const pa11 = { id: "PA11", measure: "weight.order", origin: "source", status: "hypothesis", hypothesis: "H9" };
async function weightFinding(name) {
  const { evaluate } = await import("../src/report/evaluate.mjs");
  const weight = await measure(name);
  return { weight, finding: evaluate([pa11], [{ width: 1000, weight }])[0] };
}

test("a sticky bar's button is not the guessed main action", { skip: noBrowser }, async () => {
  const r = await measure("weight-sticky-bar.html");
  assert.ok(r.primary, "expected a primary");
  assert.match(r.primary.selector, /cta/);
  assert.equal(r.primary.label, "Start free");
});

test("the weight finding states the bottom edge in the first view", { skip: noBrowser }, async () => {
  const { weight, finding } = await weightFinding("weight-place.html");
  assert.deepEqual([weight.primary.top, weight.primary.bottom, weight.primary.viewportPx], [200, 260, 900]);
  assert.ok(finding.message.includes(" Its bottom edge is at 260 px of the 900 px first view."), finding.message);
});

test("a main action below the first view states where it starts", { skip: noBrowser }, async () => {
  const { finding } = await weightFinding("weight-below-fold.html");
  assert.ok(finding.message.includes(" It starts at 1200 px, below the 900 px first view."), finding.message);
});

test("a sticky buying column beside the pictures is a part of the page: its button is the guessed main action", { skip: noBrowser }, async () => {
  const r = await measure("weight-sticky-column.html");
  assert.ok(r.primary, r.primaryReason);
  assert.equal(r.primary.label, "Add to cart");
});

test("a text link underlined with a bottom border is neither the guessed main action nor a candidate", { skip: noBrowser }, async () => {
  const r = await measure("weight-underline-link.html");
  assert.ok(r.primary, "expected a primary");
  assert.match(r.primary.selector, /go/, JSON.stringify(r.primary));
  assert.ok(!r.order.some((e) => e.label === "Read how the plan works"), JSON.stringify(r.order));
});
