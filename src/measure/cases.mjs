import fs from "node:fs/promises";
import { navigatedAway } from "../browser.mjs";
import { restOn, restStill, restOff } from "./at-rest.mjs";
import { bounded } from "./states.mjs";
import { flowStopUrl } from "../project/tasks.mjs";

// Extreme content cases: a script-free snapshot of the rendered page, case pages that load it with page scripts
// off, the guard that keeps every case page read only, the in-page library (in-page/extreme.js) and the pure
// comparison of a case with its base.
//
// Case page mechanism: the case page's context
// has JavaScript disabled and the guard below; the page navigates to the source page's final URL and the guard
// fulfills that one main-frame document request with the snapshot (http, https and file alike), so the page
// keeps the target's URL and relative addresses while its own document never reaches the network or the disk.

// Definitions, not cutoffs (fixed before any page was measured, never edited after a reading).
// A spill, cut or overlap must exceed this many px (subpixel rounding).
export const SLACK_PX = 1;
// A box bleeds when it crosses the left or right edge of the viewport by more than this many px: the
// composition tolerance (the same value as ALIGN_PX in in-page/composition.js, which its bleeds use).
export const ALIGN_PX = 2;
// "centenas de itens": the many case fills each list to this many items.
export const MANY_ITEMS = 300;
// Lists by markup; an element with REPEATED_MIN or more visible element children sharing tag and class list
// is a list too.
export const LIST_SELECTOR = "ul, ol, tbody, [role=list], [role=feed]";
export const REPEATED_MIN = 3;
// The navigation regions of the content reader (the same text as NAV_REGIONS in in-page/composition.js).
export const NAV_REGIONS = "nav, header, footer, [role=navigation], [role=banner], [role=contentinfo]";
// Lists inside these are not lists.
export const NOT_LIST = `${NAV_REGIONS}, [role=menu], [role=menubar], [role=tablist], select, form`;
export const LABEL_SCOPE = "a, button, label, summary, th, [role=button], [role=tab], [role=menuitem], [role=link]";
export const HEADING_SCOPE = "h1, h2, h3, h4, h5, h6, [role=heading]";
// Decorative layers: subtrees hidden from assistive technology are left out of every case, neither changed nor
// read.
export const DECORATIVE = "[aria-hidden=true]";
// A list item is block-level: a child whose computed display is one of these is never an item, so the word or
// letter spans of a heading are not a list.
export const INLINE_ITEMS = ["inline", "inline-block", "inline-flex", "inline-grid"];
// Case samples: our own sentences, case data (Portuguese with accents and one very long dictionary word).
export const LONG_LABEL = "Solicitar orçamento personalizado para minha empresa";
export const LONG_HEADING = "Informações completas sobre atendimento, prazos de entrega e condições especiais de pagamento parcelado";
export const LONG_TEXT =
  "A palavra pneumoultramicroscopicossilicovulcanoconiótico aparece aqui para testar a quebra de linha. Os prazos de entrega, as condições de pagamento e as informações de atendimento mudam conforme a região, a disponibilidade do estoque e a forma de envio escolhida no momento da compra.";
// The words of LONG_TEXT, cycled from the first word.
export const GROWTH_FILL = LONG_TEXT.split(/\s+/);

// Sampling limits, not rule cutoffs; each is noted when it cuts.
export const MAX_LISTS = 6;
export const MAX_CLONE_ELEMENTS = 50000;
export const MAX_RECTS = 5000;
export const MAX_SNAPSHOT_BYTES = 10_000_000;
export const MAX_LISTED = 10;
// Styles, fonts and images kept in memory per width for the case pages.
export const MAX_MEMORY_BYTES = 100_000_000;

export const EXTREME_DEFS = {
  SLACK_PX, ALIGN_PX, MANY_ITEMS, LIST_SELECTOR, REPEATED_MIN, NOT_LIST, LABEL_SCOPE, HEADING_SCOPE, DECORATIVE, INLINE_ITEMS,
  LONG_LABEL, LONG_HEADING, LONG_TEXT, GROWTH_FILL, MAX_LISTS, MAX_CLONE_ELEMENTS, MAX_RECTS,
};

// The only requests a case page may send: GET for these resource types (plus its own document, served by
// the guard).
const ALLOWED = new Set(["stylesheet", "font", "image"]);
const MB = (bytes) => `${bytes / 1_000_000} MB`;
const plural = (n, one, many) => (n === 1 ? one : many);

let sources;
async function source() {
  sources ??= Promise.all([
    fs.readFile(new URL("./in-page/composition.js", import.meta.url), "utf8"),
    fs.readFile(new URL("./in-page/extreme.js", import.meta.url), "utf8"),
  ]).then(([composition, extreme]) => ({ composition, extreme }));
  return sources;
}

// The library as a page expression: { tag, inject, read }.
export async function extremeLibrary() {
  const { composition, extreme } = await source();
  return `(${extreme})(${composition}, ${JSON.stringify(EXTREME_DEFS)})`;
}

// In the page, at rest: the rendered document cloned without scripts, refresh, inline handlers or the at-rest
// style; CSSOM rules written into their style elements and adopted sheets appended; lazy images and
// frames made eager. Counts of kept shadow hosts, canvases and frames, and of loaded fonts added by script
// (a face the FontFaceSet lets delete is not tied to an @font-face rule; it is put back at once).
function snapshotInPage(composition, restId) {
  const kept = composition({ read: "seen", keepPinned: true });
  const keptSet = new Set(kept);
  const shadows = kept.filter((el) => el.shadowRoot).length;
  const canvases = kept.filter((el) => el.tagName === "CANVAS").length;
  const frames = [...document.querySelectorAll("iframe, frame")].filter((f) => {
    const r = f.getBoundingClientRect();
    return keptSet.has(f.parentElement) && r.width > 0 && r.height > 0;
  }).length;
  let scriptFonts = 0;
  for (const face of [...document.fonts]) {
    if (face.status !== "loaded") continue;
    if (document.fonts.delete(face)) {
      scriptFonts += 1;
      document.fonts.add(face);
    }
  }
  // Cloned into an inert document: nothing in the clone loads (an image or a frame cloned in the page would
  // be requested again).
  const inert = document.implementation.createHTMLDocument("");
  const clone = inert.importNode(document.documentElement, true);
  const styles = [...document.querySelectorAll("style")];
  const copies = [...clone.querySelectorAll("style")];
  styles.forEach((s, i) => {
    try {
      const rules = s.sheet?.cssRules;
      if (rules && copies[i]) copies[i].textContent = [...rules].map((r) => r.cssText).join("\n");
    } catch {
      // a sheet that cannot be read keeps its text
    }
  });
  const adopted = [...(document.adoptedStyleSheets ?? [])].flatMap((sheet) => {
    try {
      return [...sheet.cssRules].map((r) => r.cssText);
    } catch {
      return [];
    }
  });
  if (adopted.length) {
    const style = inert.createElement("style");
    style.textContent = adopted.join("\n");
    (clone.querySelector("head") ?? clone).appendChild(style);
  }
  clone.querySelector(`#${CSS.escape(restId)}`)?.remove();
  for (const el of clone.querySelectorAll("script, noscript")) el.remove();
  // Connection hints open connections to other hosts without a request the guard sees.
  for (const l of clone.querySelectorAll("link[rel]")) {
    if (/(^|\s)(preconnect|dns-prefetch)(\s|$)/i.test(l.getAttribute("rel"))) l.remove();
  }
  for (const m of clone.querySelectorAll("meta")) {
    if ((m.getAttribute("http-equiv") || "").trim().toLowerCase() === "refresh") m.remove();
  }
  for (const el of [clone, ...clone.querySelectorAll("*")]) {
    for (const a of [...el.attributes]) if (/^on/i.test(a.name)) el.removeAttribute(a.name);
  }
  for (const el of clone.querySelectorAll("img, iframe")) el.setAttribute("loading", "eager");
  const doctype = document.doctype ? new XMLSerializer().serializeToString(document.doctype) : "";
  return { html: doctype + clone.outerHTML, shadows, canvases, frames, scriptFonts };
}

// The script-free snapshot of a page opened normally (read at rest; the at-rest style is removed in finally). A page
// that navigates itself during the read is read again once its new document has loaded.
export async function snapshotOf(page) {
  const { composition } = await source();
  const read = async () => {
    try {
      await page.evaluate(restOn());
      return await page.evaluate(`(${snapshotInPage})(${composition}, "lazuli-at-rest")`);
    } finally {
      await page.evaluate(restOff()).catch(() => {});
    }
  };
  let out;
  try {
    out = await read();
  } catch (err) {
    if (!navigatedAway(err)) throw err;
    await page.waitForLoadState("load");
    out = await read();
  }
  if (Buffer.byteLength(out.html, "utf8") > MAX_SNAPSHOT_BYTES) {
    throw new Error(`The page is larger than ${MB(MAX_SNAPSHOT_BYTES)}; extreme content was not checked.`);
  }
  const notes = [];
  if (out.shadows) notes.push(`${out.shadows} ${plural(out.shadows, "shadow root: its content is not in the snapshot.", "shadow roots: their content is not in the snapshot.")}`);
  if (out.canvases) notes.push(`${out.canvases} ${plural(out.canvases, "canvas is blank in the case pages.", "canvases are blank in the case pages.")}`);
  if (out.frames) notes.push(`${out.frames} ${plural(out.frames, "frame is empty in the case pages.", "frames are empty in the case pages.")}`);
  if (out.scriptFonts) notes.push(`${out.scriptFonts} ${plural(out.scriptFonts, "font added by script is not in the case pages.", "fonts added by script are not in the case pages.")}`);
  return { html: out.html, notes };
}

/// Styles, fonts and images by address, shared by the source open and the case pages of one width:
// entries resolve to { status, contentType, body, hops } or null when the body could not be kept. hops: every
// address of the redirect chain, the first one asked for first; the final response is kept under each of them.
// limit: MAX_MEMORY_BYTES (a test may lower it).
export function resourceMemory(limit = MAX_MEMORY_BYTES) {
  return { entries: new Map(), bytes: 0, cut: false, limit };
}

// The final response of a chain, kept within the memory limit; null when it does not fit.
const keepBody = (memory, { status, contentType, body, hops }) => {
  if (memory.bytes + body.length > memory.limit) {
    memory.cut = true;
    return null;
  }
  memory.bytes += body.length;
  return { status, contentType, body, hops };
};

// The redirect chain of a request, the first address asked for first.
const chainOf = (req) => {
  const hops = [];
  for (let r = req; r; r = r.redirectedFrom()) hops.unshift(r.url());
  return hops;
};
const isRedirect = (status, location) => status >= 300 && status < 400 && !!location;

// The note when the memory limit cut, else null.
export function memoryNote(memory) {
  return memory.cut ? `Styles, fonts and images past ${MB(memory.limit)} were not kept for the case pages; some may be missing there.` : null;
}

// The prepare of the source open: it only listens, and keeps every GET style, font and image response. A
// redirect is kept once its chain ends: the final response under every address of the chain.
export function recorder(memory = resourceMemory()) {
  return {
    memory,
    prepare: async (context) => {
      context.on("response", (res) => {
        const req = res.request();
        if (req.method() !== "GET" || !ALLOWED.has(req.resourceType())) return;
        if (isRedirect(res.status(), res.headers().location)) return; // the chain goes on
        const hops = chainOf(req);
        if (hops.every((u) => memory.entries.has(u))) return;
        const kept = res.body().then(
          (body) => keepBody(memory, { status: res.status(), contentType: res.headers()["content-type"] ?? "", body, hops }),
          () => null,
        );
        for (const u of hops) if (!memory.entries.has(u)) memory.entries.set(u, kept);
      });
    },
  };
}

// Guard state by context, so openCase and loadCase find the guard of the context they open in.
const guards = new WeakMap();
const noHash = (url) => url.replace(/#.*$/, "");
// Implementation limit, not a rule cutoff: redirects followed for one style, font or image (Chrome's own limit).
const MAX_REDIRECTS = 20;

// The guard of the case pages' context (install it in prepare, before any page opens). In every case page, on
// every host: the page's own document is served from the snapshot; any other main-frame navigation is aborted
// (a refresh, a form, a link: none ever leaves); a request whose address has a stop word (flowStopUrl: logout,
// delete, unsubscribe, checkout) is aborted and counted as a stop; a GET for a stylesheet, font or image
// is served from memory (blocked when a hop of its kept redirect chain has a stop word), or passes once per
// width and is kept; everything else is aborted and counted in sent and byType. A file passes with
// route.fallback (routes registered before it still see it). An http or https address passes hop by hop
// through route.fetch with redirects off: the browser follows a redirect outside every route, so each hop is
// checked here (stop word, once per width) and the final response is fulfilled.
// WebSockets are closed before they connect, dialogs dismissed, and a page that is not a case page is closed
// and counted (windows). unserved(page) lists the stylesheets a case page asked for and did not get.
export function caseGuard(memory = resourceMemory()) {
  const state = { sent: 0, byType: {}, stops: 0, windows: 0, sockets: 0, passed: 0, fromMemory: 0 };
  const own = { pages: new Set(), docs: new Map(), expecting: true, tried: new Set(), memory, unserved: new Map() };
  const count = (type) => {
    state.sent += 1;
    state.byType[type] = (state.byType[type] ?? 0) + 1;
  };
  const missed = (page, type, url) => {
    if (type !== "stylesheet" || !page) return;
    if (!own.unserved.has(page)) own.unserved.set(page, new Set());
    own.unserved.get(page).add(url);
  };
  // One pass of an http(s) resource: each hop checked, redirects followed here; the final response, or null
  // when a hop is stopped, was already tried this width, or the chain is too long.
  const passHops = async (route, url) => {
    let current = url;
    const hops = [url];
    for (let i = 0; i <= MAX_REDIRECTS; i++) {
      state.passed += 1;
      const res = await route.fetch({ url: current, method: "GET", maxRedirects: 0 });
      const location = res.headers().location;
      if (!isRedirect(res.status(), location)) {
        return { status: res.status(), contentType: res.headers()["content-type"] ?? "", body: await res.body(), hops };
      }
      const next = new URL(location, current).href;
      if (flowStopUrl(next)) {
        state.stops += 1;
        return null;
      }
      if (own.tried.has(next)) return null;
      own.tried.add(next);
      hops.push(next);
      current = next;
    }
    return null;
  };
  const install = async (context) => {
    guards.set(context, own);
    context.on("page", (p) => {
      // The first page of the context (the open's own page) and each page openCase creates are case pages.
      if (own.expecting) {
        own.expecting = false;
        own.pages.add(p);
        p.on("dialog", (d) => d.dismiss().catch(() => {}));
        return;
      }
      if (own.pages.has(p)) return;
      state.windows += 1;
      p.close().catch(() => {});
    });
    await context.routeWebSocket(() => true, (ws) => {
      state.sockets += 1;
      ws.close();
    });
    await context.route("**/*", async (route) => {
      const req = route.request();
      const url = req.url();
      const type = req.resourceType();
      let frame = null;
      let page = null;
      try {
        frame = req.frame();
        page = frame.page();
      } catch {
        frame = null; // a window the page opens: fail closed below
        page = null;
      }
      try {
        if (req.isNavigationRequest() && (!frame || frame.parentFrame() === null)) {
          const doc = page ? own.docs.get(page) : undefined;
          if (doc && !doc.served && req.method() === "GET" && noHash(url) === doc.url) {
            doc.served = true;
            return await route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: doc.html });
          }
          count(type);
          return await route.abort("aborted");
        }
        if (flowStopUrl(url)) {
          state.stops += 1;
          missed(page, type, url);
          return await route.abort("aborted");
        }
        if (req.method() === "GET" && ALLOWED.has(type)) {
          const entry = memory.entries.get(url);
          const got = entry ? await entry : null;
          if (got) {
            if (got.hops.some((u) => flowStopUrl(u))) {
              state.stops += 1;
              missed(page, type, url);
              return await route.abort("aborted");
            }
            state.fromMemory += 1;
            return await route.fulfill({ status: got.status, contentType: got.contentType, body: got.body });
          }
          if (own.tried.has(url)) {
            missed(page, type, url);
            return await route.abort("aborted");
          }
          own.tried.add(url);
          let settle;
          memory.entries.set(url, new Promise((resolve) => (settle = resolve)));
          if (/^https?:/i.test(url)) {
            const out = await passHops(route, url).catch(() => null);
            if (!out) {
              settle(null);
              missed(page, type, url);
              return await route.abort("aborted");
            }
            const kept = keepBody(memory, out);
            for (const u of out.hops) if (u !== url && !memory.entries.has(u)) memory.entries.set(u, Promise.resolve(kept));
            settle(kept);
            return await route.fulfill({ status: out.status, contentType: out.contentType, body: out.body });
          }
          const done = (r) => r === req;
          const finished = (r) => {
            if (!done(r)) return;
            context.off("requestfinished", finished);
            context.off("requestfailed", failed);
            r.response()
              .then((res) => (res ? res.body().then((body) => keepBody(memory, { status: res.status(), contentType: res.headers()["content-type"] ?? "", body, hops: [url] })) : null))
              .catch(() => null)
              .then(settle);
          };
          const failed = (r) => {
            if (!done(r)) return;
            context.off("requestfinished", finished);
            context.off("requestfailed", failed);
            missed(page, type, url);
            settle(null);
          };
          context.on("requestfinished", finished);
          context.on("requestfailed", failed);
          state.passed += 1;
          return await route.fallback();
        }
        count(type);
        return await route.abort("aborted");
      } catch {
        // The page closed while the request was handled, or the route failed: fail closed.
        await route.abort("aborted").catch(() => {});
      }
    });
  };
  // The stylesheets a case page asked for and did not get (blocked, or not kept for this width), sorted.
  const unserved = (page) => [...(own.unserved.get(page) ?? [])].sort();
  return { state, install, unserved };
}

// Loads a case page of a guarded context: its main document is html at url (the source page's final URL),
// then load, then document.fonts.ready, then the at-rest style. Registered with the guard before navigation.
// The whole load is bounded by capMs.
export async function loadCase(page, url, html, capMs) {
  const own = guards.get(page.context());
  if (!own) throw new Error("a case page needs a context with the case guard installed");
  if (!/^(https?|file):/i.test(url)) throw new Error(`A case page cannot be opened at ${url}.`);
  own.pages.add(page);
  own.docs.set(page, { url: noHash(url), html, served: false });
  const work = (async () => {
    await page.goto(url, { waitUntil: "load" });
    if (!own.docs.get(page).served) throw new Error("the case page was not served from the snapshot");
    await page.evaluate(() => document.fonts.ready.then(() => true));
    await page.evaluate(restOn());
    return page;
  })();
  work.catch(() => {});
  return bounded(work, capMs, "the case page");
}

// A new case page in the guarded context (see loadCase); closed when it fails or runs past capMs.
export async function openCase(context, url, html, capMs) {
  const own = guards.get(context);
  if (!own) throw new Error("a case page needs a context with the case guard installed");
  own.expecting = true;
  let page;
  try {
    page = await context.newPage();
  } finally {
    own.expecting = false;
  }
  own.pages.add(page);
  try {
    return await loadCase(page, url, html, capMs);
  } catch (err) {
    await page.close().catch(() => {});
    throw err;
  }
}

// One case on a loaded case page: tag, inject, the at-rest walk again, read.
export async function runCase(page, kind, params = {}) {
  await page.evaluate(`window.__lazuliExtreme = ${await extremeLibrary()}; window.__lazuliExtreme.tag()`);
  const injected = await page.evaluate(([k, p]) => window.__lazuliExtreme.inject(k, p), [kind, params]);
  await page.evaluate(restStill());
  const breaks = await page.evaluate(() => window.__lazuliExtreme.read());
  return { injected, breaks };
}

// ---- comparison (pure) ----
const originOf = (id) => id.split("~")[0];
const isCopy = (id) => id !== originOf(id);

// True when a case page loaded fonts, images or stylesheets differently from the base: a face loaded in one and loading or failed in the other, a stylesheet present in both that
// holds a different number of rules (a sheet that failed to load holds none), or an image present in both (by original) that failed in only one.
export function loadsDiffer(base, kase) {
  const faces = (b) => {
    const m = new Map();
    for (const f of b.fonts ?? []) {
      const at = f.lastIndexOf(": ");
      m.set(f.slice(0, at), f.slice(at + 2));
    }
    return m;
  };
  const fb = faces(base);
  const fk = faces(kase);
  for (const [face, status] of fb) {
    const other = fk.get(face);
    if (other !== undefined && (status === "loaded") !== (other === "loaded")) return true;
  }
  const sheets = (b) => new Map((b.sheets ?? []).map((s) => [s.href, s.rules]));
  const sb = sheets(base);
  const sk = sheets(kase);
  for (const [href, rules] of sb) if (sk.has(href) && sk.get(href) !== rules) return true;
  const present = new Set((kase.kept ?? []).map(originOf));
  const baseKept = new Set(base.kept ?? []);
  const bb = new Set((base.brokenImages ?? []).map(originOf));
  const bk = new Set((kase.brokenImages ?? []).map(originOf));
  for (const id of new Set([...bb, ...bk])) {
    if (baseKept.has(id) && present.has(id) && bb.has(id) !== bk.has(id)) return true;
  }
  return false;
}

// What a case adds to its base (both Breaks read at the same width). A copy (x~c) is compared through its
// original x; a flag counts only when the base element did not have it; lost: text elements kept in the base,
// still in the case DOM (not removed), not kept in the case and cut away entirely by a hidden or clip box;
// an overlap counts only when the base had none between the same originals and both members had every
// line box read in the base and in the case. Copies of one original are reported once, with
// "(<n> copies)" after the text; texts carry the base text of the original and bleedsAtRest, true when the
// original's box crossed the viewport's left or right edge in the base. overflowX: the sideways scroll the case
// adds (null on a page that hides its sideways overflow); clippedX: on such a page, how much further the content
// runs past the clipped right edge. wide: the texts whose right edge passes the viewport in the case and did not
// at rest, or passes it further than at rest, listed only when the case adds one of the two. restBleeds: how many texts of the
// base bleed at rest, the kept texts that bleed plus restDecorative (null when the base reading has no bleed fields);
// restSideways: the base scrolls sideways at rest (overflowX past ALIGN_PX on a page that does not hide it), where no text bleeds.
export function compareBreaks(base, kase, injected = { removed: [] }) {
  const baseText = new Map(base.texts.map((t) => [t.id, t]));
  const baseKept = new Set(base.kept);
  const removed = new Set(injected.removed ?? []);
  const caseKept = new Set(kase.kept);
  const caseText = new Map(kase.texts.map((t) => [t.id, t]));

  // Group flagged ids by original, counting the copies among them.
  const group = (ids, extra = () => ({})) => {
    const byOrigin = new Map();
    for (const id of ids) {
      const o = originOf(id);
      const g = byOrigin.get(o) ?? { id: o, copies: 0, first: id };
      if (isCopy(id)) g.copies += 1;
      byOrigin.set(o, g);
    }
    return [...byOrigin.values()].map((g) => describe(g.id, g.copies, caseText.get(g.first), extra(g.first)));
  };
  const describe = (o, copies, fallback, extra = {}) => {
    const b = baseText.get(o) ?? fallback;
    const suffix = copies > 0 ? ` (${copies} ${plural(copies, "copy", "copies")})` : "";
    return { id: o, selector: b?.selector ?? "", text: `${b?.text ?? ""}${suffix}`, bleedsAtRest: baseText.get(o)?.bleeds === true, ...extra };
  };

  const spills = group(kase.texts.filter((t) => t.spills && !baseText.get(originOf(t.id))?.spills).map((t) => t.id));
  const cut = group(
    kase.texts.filter((t) => t.cut && !baseText.get(originOf(t.id))?.cut).map((t) => t.id),
    (id) => ({ cut: caseText.get(id).cut }),
  );
  const lost = group(
    (kase.away ?? []).filter((id) => {
      const o = originOf(id);
      return baseKept.has(o) && baseText.has(o) && !removed.has(id) && !caseKept.has(id);
    }),
  );

  const whole = (b, id) => b.texts.find((t) => t.id === id)?.whole !== false;
  const baseWhole = new Set(base.texts.filter((t) => t.whole !== false).map((t) => t.id));
  const pairKey = (a, b) => [a, b].sort((x, y) => x.localeCompare(y, "en", { numeric: true }));
  const basePairs = new Set(base.overlaps.map(([a, b]) => pairKey(originOf(a), originOf(b)).join("|")));
  const newPairs = new Map();
  for (const [a, b] of kase.overlaps) {
    const [oa, ob] = pairKey(originOf(a), originOf(b));
    const key = `${oa}|${ob}`;
    if (basePairs.has(key)) continue;
    if (!baseWhole.has(oa) || !baseWhole.has(ob) || !whole(kase, a) || !whole(kase, b)) continue;
    const g = newPairs.get(key) ?? { oa, ob, ca: new Set(), cb: new Set() };
    for (const id of [a, b]) {
      if (!isCopy(id)) continue;
      if (originOf(id) === oa) g.ca.add(id);
      else g.cb.add(id);
    }
    newPairs.set(key, g);
  }
  const overlaps = [...newPairs.values()].map((g) => [
    describe(g.oa, g.ca.size, caseText.get(g.oa)),
    describe(g.ob, g.cb.size, caseText.get(g.ob)),
  ]);

  const grew = (k, b) => (Number.isFinite(k) && Number.isFinite(b) && k - b > SLACK_PX ? k - b : null);
  const overflowX = grew(kase.overflowX, base.overflowX);
  const clippedX = grew(kase.clippedX, base.clippedX);
  // Past the right edge in the case and not at rest, or further past it than at rest.
  const newlyPast = (t) => {
    const b = baseText.get(originOf(t.id));
    return !b?.pastRight || grew(t.right, b.right) !== null;
  };
  const wide = overflowX === null && clippedX === null ? [] : group(kase.texts.filter((t) => t.pastRight && newlyPast(t)).map((t) => t.id));
  const restBleeds = Array.isArray(base.restDecorative) || base.texts.some((t) => "bleeds" in t) ? base.texts.filter((t) => t.bleeds).length + (base.restDecorative?.length ?? 0) : null;
  const restSideways = Number.isFinite(base.overflowX) && base.overflowX > ALIGN_PX;
  return { overflowX, clippedX, spills, cut, lost, overlaps, wide, restBleeds, restSideways };
}

// The verdict of one case: breaks are reported only when every stylesheet was
// served to the base and the case page (missing: the guard's unserved lists of both pages) and the two pages
// loaded fonts, images and stylesheets alike; otherwise breaks is null and the note says why. caseWords names
// the case in the note.
export function judgeCase(base, kase, injected, { caseWords, missing = [] }) {
  const sheets = [...new Set(missing)].sort();
  if (sheets.length) {
    const what = sheets.length === 1 ? `the stylesheet ${sheets[0]}` : `${sheets.length} stylesheets (${sheets.join(", ")})`;
    return { breaks: null, note: `The ${caseWords} case could not be checked: ${what} could not be loaded in its case pages, so its breaks are not reported.` };
  }
  if (loadsDiffer(base, kase)) {
    return { breaks: null, note: `The ${caseWords} case loaded fonts, images or stylesheets differently from the base copy, so its breaks are not reported.` };
  }
  return { breaks: compareBreaks(base, kase, injected), note: null };
}
