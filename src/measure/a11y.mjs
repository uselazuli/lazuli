import fs from "node:fs/promises";
import { cdpSession } from "../browser.mjs";

// Sampling limits, not rule cutoffs. The report notes when one of them limits the result.
// How many visible interactive elements are measured for target size.
const MAX_TARGETS = 3000;
// Unnamed controls, images and generic links kept in the report, each list on its own.
const MAX_LISTED = 50;
// Unnamed images looked at before the decorative ones are filtered out and the list is cut to MAX_LISTED;
// also the large images read for decorative marks.
const MAX_IMAGE_CANDIDATES = 1000;
// DevTools calls in flight at once.
const CDP_BATCH = 50;
const GLOBAL_KEY = "__lazuliA11y";
// Keyboard pass: Tab presses tried before the report says the rest was not looked at.
const MAX_TAB_STOPS = 20;
// Margin around the focused element's box in the picture compared with and without focus, in CSS px.
const FOCUS_CLIP_GROW = 8;
// Pairs of pictures (without and with focus) taken per element before it is left not judged.
const FOCUS_PAIRS = 3;
// Wall-clock limit of the keyboard passes of one check, shared by all widths, so a page that keeps producing
// new focus targets cannot run the check out of time.
const FOCUS_TOTAL_BUDGET_MS = 45_000;
// Waits after each key: two frames, then running transitions, each capped.
const FRAME_WAIT_CAP_MS = 1_000;
const ANIMATION_WAIT_CAP_MS = 500;
// Elements looked at by the reflow and text spacing passes, and text blocks compared pairwise for overlap.
const MAX_SCANNED = 20_000;
const MAX_TEXT_BLOCKS = 600;

// Roles that need a name to be usable (WCAG 4.1.2). Names come from Chrome's accessibility tree,
// so aria-label, title, aria-labelledby, labels and visually hidden text all count.
const NAMED_ROLES = new Set([
  "button", "link", "textbox", "searchbox", "checkbox", "radio", "combobox", "listbox",
  "menuitem", "tab", "switch", "slider", "spinbutton",
]);

let script;

// Lowercase, collapsed whitespace, no punctuation or symbols at either end ("Click here >>" is "click here").
export const normalizePhrase = (s) => s.toLowerCase().replace(/\s+/g, " ").replace(/^[\s\p{P}\p{S}]+|[\s\p{P}\p{S}]+$/gu, "");

const thresholdOf = (ctx, id) => (ctx?.rules ?? []).find((r) => r.measure === id)?.threshold;

// Describes the DOM nodes the accessibility tree lists, through the protocol.
async function describeNodes(client, backendIds) {
  const out = new Array(backendIds.length).fill(null);
  for (let i = 0; i < backendIds.length; i += CDP_BATCH) {
    await Promise.all(
      backendIds.slice(i, i + CDP_BATCH).map(async (backendNodeId, k) => {
        try {
          const { object } = await client.send("DOM.resolveNode", { backendNodeId });
          const { result } = await client.send("Runtime.callFunctionOn", {
            objectId: object.objectId,
            functionDeclaration: `function () { return globalThis.${GLOBAL_KEY}.infoOf(this); }`,
            returnByValue: true,
          });
          out[i + k] = result.value ?? null;
        } catch {
          out[i + k] = null; // a node that went away between the two calls
        }
      }),
    );
  }
  return out;
}

async function axReport(page, phrases) {
  const client = await cdpSession(page);
  try {
    await client.send("DOM.enable");
    await client.send("DOM.getDocument", { depth: 0 });
    await client.send("Accessibility.enable");
    const { nodes } = await client.send("Accessibility.getFullAXTree");
    const nameOf = (n) => String(n.name?.value ?? "").trim();
    const live = nodes.filter((n) => !n.ignored && n.backendDOMNodeId != null);
    const unnamed = live.filter((n) => NAMED_ROLES.has(n.role?.value) && nameOf(n) === "");
    const imageNodes = live.filter((n) => n.role?.value === "image" && nameOf(n) === "");
    const generic = phrases.length
      ? live.filter((n) => n.role?.value === "link" && phrases.includes(normalizePhrase(nameOf(n))))
      : [];
    const [u, im, g] = await Promise.all(
      [unnamed.slice(0, MAX_LISTED), imageNodes.slice(0, MAX_IMAGE_CANDIDATES), generic.slice(0, MAX_LISTED)].map((list) =>
        describeNodes(client, list.map((n) => n.backendDOMNodeId)),
      ),
    );
    // The cap on images applies after the decorative ones and the non-images are filtered out.
    const missing = imageNodes
      .slice(0, MAX_IMAGE_CANDIDATES)
      .map((n, i) => im[i])
      .filter((info) => info && info.isImage && !info.decorative);
    return {
      unnamed: unnamed.slice(0, MAX_LISTED).map((n, i) => ({ role: n.role.value, selector: u[i]?.selector ?? "(unknown)" })),
      images: missing.slice(0, MAX_LISTED).map((info) => ({ selector: info.selector, src: info.src.slice(0, 200) })),
      genericLinks: generic.slice(0, MAX_LISTED).map((n, i) => ({ selector: g[i]?.selector ?? "(unknown)", text: nameOf(n) })),
      counts: { unnamed: unnamed.length, images: missing.length, generic: generic.length, imageNodes: imageNodes.length },
    };
  } finally {
    await client.detach().catch(() => {});
  }
}

const call = (expr) => `globalThis.${GLOBAL_KEY}.${expr}`;

// Puts the in-page probes on a page of its own (no page-wide measurements).
async function installProbes(page) {
  const opts = { globalKey: GLOBAL_KEY, minPx: null, maxTargets: 0, clipGrow: FOCUS_CLIP_GROW, helpersOnly: true };
  await page.evaluate(`(${script})(${JSON.stringify(opts)})`);
}

// Two animation frames, then any running transition or animation (capped).
const settle = (page) =>
  page.evaluate(
    async ({ frameCap, animCap }) => {
      const frames = new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      await Promise.race([frames, new Promise((r) => setTimeout(r, frameCap))]);
      const running = document
        .getAnimations()
        .filter((a) => a.playState === "running" && Number.isFinite(a.effect?.getComputedTiming?.().endTime));
      await Promise.race([Promise.allSettled(running.map((a) => a.finished)), new Promise((r) => setTimeout(r, animCap))]);
    },
    { frameCap: FRAME_WAIT_CAP_MS, animCap: ANIMATION_WAIT_CAP_MS },
  );

// WCAG 2.4.7 and 2.4.11: Tab through the page; for each new element compare a picture of its box with and
// without focus, and test whether anything else covers all of it. Stops on a repeat, a trap, nothing
// focusable, MAX_TAB_STOPS presses or the shared time budget. Tab presses spent inside a frame count as
// presses but not as stops (the page only sees the frame element).
async function focusReport(page, notes, budget) {
  const started = Date.now();
  try {
    return await focusPass(page, notes, budget, started);
  } finally {
    budget.spentMs += Date.now() - started;
  }
}

// Pictures compared with and without focus: CSS animations and transitions frozen, and content that
// paints on its own (canvas, video, frames) hidden in both, so only the focus change can differ.
const shot = (page, clip) =>
  page.screenshot({ clip, type: "png", animations: "disabled", style: "canvas, video, iframe, embed, object { visibility: hidden !important; }" });

async function focusPass(page, notes, budget, started) {
  await installProbes(page);
  // Style changes land at once, so the indicator styles compared in-page are the final ones.
  await page.addStyleTag({ content: "*, *::before, *::after { transition: none !important; }" });
  // Timers the page already runs (a clock, a ticker, a carousel autoplay) stop, so the pictures change only
  // with focus. Chrome numbers timers in one sequence; timers the page starts later (on focus) still run.
  await page.evaluate(() => {
    const last = setTimeout(() => {}, 0);
    for (let id = 1; id <= last; id += 1) {
      clearTimeout(id);
      clearInterval(id);
    }
  });
  const out = { checked: 0, judged: 0, invisible: [], obscured: [] };
  let unstable = 0;
  const spent = () => budget.spentMs + (Date.now() - started);

  const visit = async (s) => {
    out.checked += 1;
    const who = { selector: s.selector, label: s.label };
    if (s.obscured) out.obscured.push(who);
    if (!s.clip) return;
    await page.evaluate(call("blurFocus()"));
    await settle(page);
    // Grown to the box that carries the indicator when it is not the element itself (a card ring, a stretched link).
    const clip = await page.evaluate(call(`focusClip(${JSON.stringify({ clip: s.clip })})`));
    const pair = async (first) => {
      if (!first) {
        await page.evaluate(call("blurFocus()"));
        await settle(page);
      }
      const without = await shot(page, clip);
      await page.evaluate(call("refocus()"));
      await settle(page);
      return { without, withFocus: await shot(page, clip) };
    };
    // Equal pictures mean no indicator. A difference counts only when the next pair repeats it exactly;
    // a first picture caught while the page was still repainting is replaced by the next pair. Pairs that
    // keep changing (something moving on its own) leave the element not judged.
    let prev = null;
    for (let k = 0; k < FOCUS_PAIRS; k += 1) {
      const p = await pair(k === 0);
      if (p.withFocus.equals(p.without)) {
        out.judged += 1;
        out.invisible.push(who);
        return;
      }
      if (prev && prev.without.equals(p.without) && prev.withFocus.equals(p.withFocus)) {
        out.judged += 1;
        return;
      }
      prev = p;
    }
    unstable += 1;
  };

  // An element focused on load (autofocus) is a stop before any key is pressed.
  const first = await page.evaluate(call("focusProbe()"));
  if (first.kind === "new") await visit(first);

  let limited = true;
  let outOfTime = false;
  let idle = 0;
  for (let press = 0; press < MAX_TAB_STOPS; press += 1) {
    if (spent() > FOCUS_TOTAL_BUDGET_MS) {
      notes.push(`The keyboard focus check stopped at its ${FOCUS_TOTAL_BUDGET_MS / 1000} s limit (shared by all widths), with ${out.checked} elements checked at this width.`);
      limited = false;
      outOfTime = true;
      break;
    }
    await page.keyboard.press("Tab");
    await settle(page);
    const s = await page.evaluate(call("focusProbe()"));
    if (s.kind === "none") {
      // Focus left the document after the last stop, or the page has nothing the Tab key reaches.
      idle += 1;
      if (out.checked > 0 || idle >= 2) {
        limited = false;
        break;
      }
      continue;
    }
    if (s.kind === "frame") continue;
    if (s.kind === "same") {
      notes.push(`Keyboard focus stayed on ${s.selector} when Tab was pressed (a possible keyboard trap), so the focus check stopped after ${out.checked} ${out.checked === 1 ? "element" : "elements"}.`);
      limited = false;
      break;
    }
    if (s.kind === "seen") {
      limited = false;
      break;
    }
    await visit(s);
  }
  if (limited) {
    // The cap only matters when one more press would still reach something new.
    await page.keyboard.press("Tab");
    await settle(page);
    const more = await page.evaluate(call("focusProbe()"));
    if (more.kind === "new" || more.kind === "frame") notes.push(`The keyboard focus check looked at the first ${MAX_TAB_STOPS} Tab presses only.`);
  }
  if (unstable > 0) {
    notes.push(`${unstable} focused ${unstable === 1 ? "element was" : "elements were"} not compared because the picture around ${unstable === 1 ? "it" : "them"} kept changing without focus.`);
  }
  if (out.judged === 0) {
    notes.push(out.checked === 0 && !outOfTime
      ? "No element took keyboard focus when Tab was pressed, so focus visibility was not judged."
      : `No focused element was compared with and without focus (${out.checked} reached with the Tab key), so focus visibility was not judged.`);
  }
  return out;
}

// WCAG 1.4.10: the document at `width` px, and the outermost boxes that reach past it.
// Animations still moving boxes would make the result depend on timing: the page opens with reduced
// motion, finite animations jump to their end state, endless ones (a spinning badge) are held at their
// first frame, and only boxes past the width in two measurements a few frames apart count.
async function reflowReport(ctx, width, notes) {
  const page = await ctx.openPage({ width, still: true });
  await installProbes(page);
  const held = await page.evaluate(() => {
    let endless = 0;
    for (const a of document.getAnimations()) {
      try {
        if (Number.isFinite(a.effect?.getComputedTiming?.().endTime)) a.finish();
        else {
          a.pause();
          a.currentTime = 0;
          endless += 1;
        }
      } catch { /* an animation that cannot be moved keeps running */ }
    }
    return endless;
  });
  if (held > 0) notes.push(`Reflow measured ${held} endless ${held === 1 ? "animation" : "animations"} at ${held === 1 ? "its" : "their"} first frame.`);
  const probe = () => page.evaluate(call(`reflowProbe(${JSON.stringify({ width, maxScanned: MAX_SCANNED })})`));
  await settle(page);
  const first = await probe();
  await settle(page);
  const r = await probe();
  const offenders = r.offenders.filter((sel) => first.offenders.includes(sel));
  if (r.total > r.scanned) notes.push(`Reflow looked at the first ${r.scanned} of ${r.total} elements.`);
  if (offenders.length > MAX_LISTED) notes.push(`Listed ${MAX_LISTED} of ${offenders.length} elements wider than ${width} px.`);
  return { width, scrollWidth: Math.min(first.scrollWidth, r.scrollWidth), offenders: offenders.slice(0, MAX_LISTED) };
}

// WCAG 1.4.12: the four spacing values forced on a fresh page, compared with the same page before.
async function textSpacingReport(ctx, t, notes) {
  const page = await ctx.openPage();
  await installProbes(page);
  const css =
    `*, *::before, *::after { line-height: ${t.lineHeight} !important; letter-spacing: ${t.letterSpacing}em !important; word-spacing: ${t.wordSpacing}em !important; }` +
    ` p { margin-bottom: ${t.paragraphSpacing}em !important; }`;
  const r = await page.evaluate(call(`spacingProbe(${JSON.stringify({ css, maxScanned: MAX_SCANNED, maxBlocks: MAX_TEXT_BLOCKS })})`));
  if (r.total > r.scanned) notes.push(`Text spacing looked at the first ${r.scanned} of ${r.total} elements.`);
  if (r.totalBlocks > r.blocks) notes.push(`Text spacing compared the first ${r.blocks} of ${r.totalBlocks} text blocks for overlap.`);
  if (r.clipped.length > MAX_LISTED) notes.push(`Listed ${MAX_LISTED} of ${r.clipped.length} clipped elements.`);
  if (r.overlapped.length > MAX_LISTED) notes.push(`Listed ${MAX_LISTED} of ${r.overlapped.length} overlapping text blocks.`);
  return { clipped: r.clipped.slice(0, MAX_LISTED), overlapped: r.overlapped.slice(0, MAX_LISTED) };
}

const positive = (n) => Number.isFinite(n) && n > 0;

// Runs an optional pass; a failure becomes a note and a null result, so the other results survive.
async function optional(label, notes, fn) {
  try {
    return await fn();
  } catch (err) {
    notes.push(`${label} failed: ${err?.message ?? String(err)}`);
    return null;
  }
}

// Names, images, language, title, headings, generic links and target size of a page, plus the keyboard
// focus, reflow and text spacing passes when their rules are present (they open pages of their own).
export async function measureA11y(page, ctx) {
  script ??= await fs.readFile(new URL("./in-page/a11y.js", import.meta.url), "utf8");
  const notes = [];
  const minPx = thresholdOf(ctx, "a11y.target-size")?.minPx;
  const rawPhrases = thresholdOf(ctx, "a11y.generic-links")?.phrases;
  const phrases = Array.isArray(rawPhrases) ? rawPhrases.map((p) => normalizePhrase(String(p))).filter(Boolean) : [];

  const minSidePx = thresholdOf(ctx, "a11y.decorative-images")?.minSidePx;

  const treatRule = thresholdOf(ctx, "a11y.image-treatment");
  const treatment = treatRule && Array.isArray(treatRule.filters) ? { filters: treatRule.filters, blends: treatRule.blends === true } : null;
  if (treatment && !Number.isFinite(minSidePx)) {
    notes.push("Treated images were not read: the large image size comes from rule AP6, which was not part of this run.");
  }

  const opts = {
    treatment,
    globalKey: GLOBAL_KEY,
    minPx: Number.isFinite(minPx) ? minPx : null,
    maxTargets: MAX_TARGETS,
    clipGrow: FOCUS_CLIP_GROW,
    minSidePx: Number.isFinite(minSidePx) ? minSidePx : null,
    maxImages: MAX_IMAGE_CANDIDATES,
  };
  try {
    const parts = await page.evaluate(`(${script})(${JSON.stringify(opts)})`);
    if (parts.totalTargets > MAX_TARGETS) {
      notes.push(`Target size was checked for the first ${MAX_TARGETS} of ${parts.totalTargets} interactive elements.`);
    }
    if (parts.totalLarge > MAX_IMAGE_CANDIDATES) {
      notes.push(`Read ${MAX_IMAGE_CANDIDATES} of ${parts.totalLarge} large images for decorative marks.`);
    }
    const ax = await axReport(page, phrases);
    const { unnamed: nu, images: ni, generic: ng, imageNodes } = ax.counts;
    if (nu > MAX_LISTED) notes.push(`Listed ${MAX_LISTED} of ${nu} controls without a name.`);
    if (ni > MAX_LISTED) notes.push(`Listed ${MAX_LISTED} of ${ni} images without a text alternative.`);
    if (imageNodes > MAX_IMAGE_CANDIDATES) notes.push(`Checked ${MAX_IMAGE_CANDIDATES} of ${imageNodes} images without a name.`);
    if (ng > MAX_LISTED) notes.push(`Listed ${MAX_LISTED} of ${ng} generic links.`);
    const wants = (id) => typeof ctx?.openPage === "function" && (ctx.rules ?? []).some((r) => r.measure === id);
    let focus = null;
    if (wants("a11y.focus-visible") || wants("a11y.focus-obscured")) {
      focus = await optional("The keyboard focus check", notes, async () => {
        const budget = typeof ctx.once === "function" ? await ctx.once("a11y.focus-budget", async () => ({ spentMs: 0 })) : { spentMs: 0 };
        return focusReport(await ctx.openPage({ still: true }), notes, budget);
      });
    }
    let reflow = null;
    const width = thresholdOf(ctx, "a11y.reflow")?.width;
    if (wants("a11y.reflow") && positive(width) && typeof ctx.once === "function") {
      reflow = await optional("The reflow check", notes, () => ctx.once("a11y.reflow", () => reflowReport(ctx, width, notes)));
    }
    let textSpacing = null;
    const t = thresholdOf(ctx, "a11y.text-spacing");
    if (wants("a11y.text-spacing") && t && [t.lineHeight, t.paragraphSpacing, t.letterSpacing, t.wordSpacing].every(positive)) {
      textSpacing = await optional("The text spacing check", notes, () => textSpacingReport(ctx, t, notes));
    }
    return {
      title: parts.title,
      lang: parts.lang,
      unnamed: ax.unnamed,
      images: ax.images,
      headings: parts.headings,
      genericLinks: ax.genericLinks,
      targets: parts.targets,
      largeImages: parts.largeImages,
      totalLarge: parts.totalLarge,
      focus,
      reflow,
      textSpacing,
      notes,
    };
  } finally {
    await page.evaluate((key) => { delete globalThis[key]; }, GLOBAL_KEY).catch(() => {});
  }
}
