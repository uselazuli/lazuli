import { bounded } from "./states.mjs";
import { MANY_ITEMS, MAX_RECTS, caseGuard, judgeCase, loadCase, memoryNote, openCase, recorder, resourceMemory, runCase, snapshotOf } from "./cases.mjs";

// The extreme content measurer: at each width it opens its own page of the target (a normal open), takes a
// script-free snapshot and closes it; then one guarded context (page scripts off, nothing leaves but GET for
// styles, fonts and images, see cases.mjs) where the base copy and each selected case load in a fresh page,
// closed before the next. Only what a case adds to the base is reported. The shared page given to run() is
// never used.

// Caps, not rule cutoffs: one case page (load, inject, read), and one width (source open, snapshot,
// every case). Tests pass ctx.caseCapMs (a number, or one per case name, "base" included) and ctx.widthCapMs.
export const CASE_CAP_MS = 15000;
export const EXTREME_WIDTH_CAP_MS = 60000;

// The cases in the order they run; the list cases share one list search, made on the base copy.
export const CASES = ["growth", "long-text", "empty", "one", "many"];
const LIST_CASES = new Set(["empty", "one", "many"]);

export const SCRIPT_FREE_NOTE =
  "A script-free copy of the page was used: content that a script would change after load, and the app's own empty state, are not in it.";
export const NO_LIST_NOTE = "No list was found outside navigation, so the empty, one-item and many-items cases did not run.";
const RECTS_NOTE = `${MAX_RECTS} text line boxes were read for overlap, not all; later lines were not compared.`;

const plural = (n, one, many) => (n === 1 ? one : many);
const joined = (list) => (list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`);
const firstLine = (err) => String(err?.message ?? err).split("\n")[0];
const sorted = (o) => Object.fromEntries(Object.keys(o ?? {}).sort().map((k) => [k, o[k]]));

// A case in words, for findings and notes. lists: the lists the case changed; shortLists: the lists the many
// case filled with fewer than MANY_ITEMS items (their counts are in the notes). No per-list count is stated that
// was not measured.
export function caseWords(kind, { growth, lists = 0, shortLists = 0 } = {}) {
  const n = `(${lists} ${plural(lists, "list", "lists")})`;
  if (kind === "growth") return `every text ${growth} times longer, as when the language changes`;
  if (kind === "long-text") return "long Portuguese text in every label, heading and paragraph";
  if (kind === "empty") return `every list emptied ${n}`;
  if (kind === "one") return `one item in every list ${n}`;
  if (shortLists > 0) {
    return `up to ${MANY_ITEMS} items in every list (${lists} ${plural(lists, "list", "lists")}; ${shortLists} ${plural(shortLists, "list got", "lists got")} fewer, see notes)`;
  }
  return `${MANY_ITEMS} items in every list ${n}`;
}

// Runs the selected cases at ctx.width. ctx.rules: the selected rules of this measurer; a case runs only when a
// rule measures it, and growth only with a finite growth threshold in its rule (never from code).
export async function measureExtreme(_page, ctx = {}) {
  const started = Date.now();
  const width = ctx.width;
  const rules = ctx.rules ?? [];
  const rulesOf = (kind) => rules.filter((r) => r.measure === `extreme.${kind}`);
  const growth = rulesOf("growth").map((r) => r.threshold?.growth).find((g) => Number.isFinite(g));
  // "<rule names> was not checked" or "were not checked" (the measure ids when no rule names them).
  const notChecked = (kinds) => {
    const list = kinds.flatMap((k) => {
      const names = rulesOf(k).map((r) => r.name).filter(Boolean);
      return names.length ? names : [`extreme.${k}`];
    });
    return `${joined(list)} ${plural(list.length, "was", "were")} not checked`;
  };
  const capFor = (kind) => {
    const c = ctx.caseCapMs;
    if (Number.isFinite(c)) return c;
    return Number.isFinite(c?.[kind]) ? c[kind] : CASE_CAP_MS;
  };
  const widthCap = Number.isFinite(ctx.widthCapMs) ? ctx.widthCapMs : EXTREME_WIDTH_CAP_MS;

  const cases = Object.fromEntries(CASES.map((k) => [k, { ran: false, breaks: null }]));
  const notes = [];
  const requests = { sent: 0, byType: {} };
  const finish = () => ({ width, cases, requests, notes: [...new Set(notes)], elapsedMs: Date.now() - started });

  const runnable = CASES.filter((k) => rulesOf(k).length > 0);
  if (runnable.includes("growth") && !Number.isFinite(growth)) {
    runnable.splice(runnable.indexOf("growth"), 1);
    notes.push(`The growth case has no growth threshold in its rule; ${notChecked(["growth"])}.`);
  }
  if (runnable.length === 0) return finish();

  // After the width cap nothing the late work does reaches the report, and any context it opens is closed.
  const stop = { stopped: false };
  const note = (text) => {
    if (!stop.stopped && text) notes.push(text);
  };
  const setCase = (kind, value) => {
    if (!stop.stopped) cases[kind] = value;
  };
  const contexts = new Set();
  const track = async (context) => {
    if (stop.stopped) {
      await context.close().catch(() => {});
      throw new Error("extreme content was stopped");
    }
    contexts.add(context);
  };
  const done = new Set();
  const memory = resourceMemory();
  let guard = null;

  const work = async () => {
    // The source: a normal open that records styles, fonts and images, its snapshot, then closed.
    const rec = recorder(memory);
    const source = await ctx.openPage({
      prepare: async (c) => {
        await track(c);
        await rec.prepare(c);
      },
    });
    let snap;
    let url;
    try {
      snap = await snapshotOf(source);
      url = source.url();
    } finally {
      await source.context().close().catch(() => {});
    }
    for (const n of snap.notes) note(n);
    note(SCRIPT_FREE_NOTE);

    // The guarded context: its first page is the base copy (bare and noScript, so no reveal pass runs).
    guard = caseGuard(memory);
    const wantLists = runnable.some((k) => LIST_CASES.has(k));
    let basePage = null;
    let context = null;
    const baseWork = (async () => {
      const p = await ctx.openPage({
        bare: true,
        noScript: true,
        prepare: async (c) => {
          await track(c);
          await guard.install(c);
        },
        navigate: (page) => loadCase(page, url, snap.html, capFor("base")),
      });
      basePage = p;
      context = p.context();
      const base = await runCase(p, "base");
      // The one list search of the list cases, on the base copy after its reading.
      const search = wantLists ? await p.evaluate(() => window.__lazuliExtreme.inject("empty", {})) : null;
      return { base, search };
    })();
    baseWork.catch(() => {});
    let base;
    let lists = 0;
    try {
      const out = await bounded(baseWork, capFor("base"), "the base copy");
      base = out.base;
      lists = out.search?.lists ?? 0;
    } catch (err) {
      note(`The base copy failed: ${firstLine(err)}; ${notChecked(runnable)}.`);
      for (const k of runnable) done.add(k);
      return;
    } finally {
      if (basePage) await basePage.close().catch(() => {});
    }
    if (stop.stopped) return;
    const baseMissing = guard.unserved(basePage);
    if (base.breaks.rectsCut) note(RECTS_NOTE);
    if (wantLists && lists === 0) {
      note(NO_LIST_NOTE);
      for (const k of runnable.filter((x) => LIST_CASES.has(x))) {
        setCase(k, { ran: false, lists: 0, breaks: null });
        done.add(k);
      }
    }

    for (const kind of runnable) {
      if (done.has(kind)) continue;
      if (stop.stopped) return;
      const isList = LIST_CASES.has(kind);
      const cap = capFor(kind);
      let page = null;
      let over = false;
      const caseWork = (async () => {
        const p = await openCase(context, url, snap.html, cap);
        if (over || stop.stopped) {
          await p.close().catch(() => {});
          throw new Error("the case was stopped");
        }
        page = p;
        return runCase(p, kind, kind === "growth" ? { growth } : {});
      })();
      caseWork.catch(() => {});
      try {
        const out = await bounded(caseWork, cap, `the ${kind} case`);
        if (stop.stopped) return;
        const { injected } = out;
        const words = caseWords(kind, { growth, lists: injected.lists, shortLists: injected.shortLists });
        for (const c of injected.cut) note(c);
        if (out.breaks.rectsCut) note(RECTS_NOTE);
        const judged = judgeCase(base.breaks, out.breaks, injected, { caseWords: words, missing: [...baseMissing, ...guard.unserved(page)] });
        // A case that was not compared names its rules.
        if (judged.note) note(judged.note.replace(/, so its breaks are not reported\.$/, `; ${notChecked([kind])}.`));
        setCase(kind, {
          ran: true,
          ...(isList ? { lists: injected.lists } : {}),
          ...(kind === "many" ? { added: injected.added, shortLists: injected.shortLists } : {}),
          breaks: judged.breaks,
        });
      } catch (err) {
        over = true;
        if (stop.stopped) return;
        note(`The ${caseWords(kind, { growth, lists })} case failed: ${firstLine(err)}; ${notChecked([kind])}.`);
        setCase(kind, { ran: true, ...(isList ? { lists } : {}), breaks: null });
      } finally {
        if (page) await page.close().catch(() => {});
        done.add(kind);
      }
    }
  };

  const running = work().then(
    () => null,
    (err) => err,
  );
  try {
    const err = await bounded(running, widthCap, `extreme content at ${width} px`);
    if (err && !stop.stopped) {
      const left = runnable.filter((k) => !done.has(k));
      notes.push(`Extreme content could not run at ${width} px: ${firstLine(err).replace(/\.$/, "")}; ${notChecked(left)}.`);
    }
  } catch {
    // Past the width cap: nothing waits on the late work; the cases it had not finished are named.
    stop.stopped = true;
    const left = runnable.filter((k) => !done.has(k));
    for (const k of left) cases[k] = { ran: false, breaks: null };
    notes.push(`Extreme content stopped at ${width} px after ${((Date.now() - started) / 1000).toFixed(1)} s; ${notChecked(left)}.`);
  } finally {
    stop.stopped = true;
    for (const c of contexts) await c.close().catch(() => {});
  }
  if (guard) {
    const s = guard.state;
    Object.assign(requests, { sent: s.sent, byType: sorted(s.byType), fromMemory: s.fromMemory, passed: s.passed, stops: s.stops });
  }
  const mem = memoryNote(memory);
  if (mem) notes.push(mem);
  if (requests.sent > 0) {
    notes.push(`${requests.sent} ${plural(requests.sent, "request other than styles, fonts and images was", "requests other than styles, fonts and images were")} blocked in the case pages.`);
  }
  return finish();
}
