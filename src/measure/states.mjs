import fs from "node:fs/promises";
import { cdpSession } from "../browser.mjs";
import { REST_ID, restOn, restStill, restOff } from "./at-rest.mjs";

// A definition, not a cutoff: the computed properties a state is read on (on the control, its ::before,
// ::after and its first descendants). A state that changes only something else reads as no change.
export const STATE_PROPS = [
  "color", "background-color", "background-image", "background-position", "background-size",
  "border-color", "border-width", "border-style", "border-radius",
  "outline-style", "outline-width", "outline-color", "box-shadow",
  "text-decoration-line", "text-decoration-color", "font-weight", "letter-spacing",
  "opacity", "transform", "translate", "scale", "rotate", "filter", "fill", "stroke",
];
// Sampling limit, not a rule cutoff: controls forced per page, one per distinct look (the report notes the cut).
export const MAX_STATE_LOOKS = 40;
// The style element that turns transitions off while looks are read and states forced (running animations
// are finished or stopped, see at-rest.mjs); removed before the measurer returns.
export const FREEZE_ID = REST_ID;
const GROUP = "lazuli-states";
// Implementation tolerance, not a rule cutoff: one DevTools call that takes longer than this fails, so a
// stuck call cannot hold the run (the control is left out with a note; states are still cleared).
export const CDP_TIMEOUT_MS = 5000;
const MARKERS = ["disabled", "invalid", "busy", "alert", "status", "progressbar"];

let composition;
let look;

const plural = (n, one, many) => (n === 1 ? one : many);
// Equal when both looks have the same parts and properties with the same values (an ::after that exists
// only in one of them is a change).
const sameLook = (a, b) => {
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => Object.hasOwn(b, k) && a[k] === b[k]);
};

// The promise, or a rejection after ms.
export function bounded(promise, ms, what) {
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what} took longer than ${ms} ms`)), ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

async function send(client, method, params) {
  const out = await bounded(client.send(method, params), CDP_TIMEOUT_MS, method);
  if (out?.exceptionDetails) throw new Error(`${method}: ${out.exceptionDetails.exception?.description ?? out.exceptionDetails.text}`);
  return out;
}

// Each control in words for the report: its accessible name and its selector, numbered in document order
// when other controls share the kind, the name and the selector, so two controls never read the same.
export function describeControls(controls) {
  const keyOf = (c) => `${c.kind}\n${c.label}\n${c.selector}`;
  const total = new Map();
  for (const c of controls) total.set(keyOf(c), (total.get(keyOf(c)) ?? 0) + 1);
  const seen = new Map();
  for (const c of controls) {
    const k = keyOf(c);
    seen.set(k, (seen.get(k) ?? 0) + 1);
    const base = !c.label ? `an unlabeled ${c.kind}` : c.kind === "field" ? `the ${c.label} field` : `the "${c.label}" ${c.kind}`;
    c.name = `${base} (${c.selector}${total.get(k) > 1 ? `, number ${seen.get(k)} of ${total.get(k)}` : ""})`;
  }
}

// The first peer of the same kind whose self look is identical, among the allowed peers.
const alikeOf = (list, peers) => {
  let checked = 0;
  let lonely = 0;
  const alike = [];
  for (const c of list) {
    const same = peers.filter((p) => p.kind === c.kind);
    if (same.length === 0) {
      lonely += 1;
      continue;
    }
    checked += 1;
    const twin = same.find((p) => sameLook(p.look, c.look));
    if (twin) alike.push({ control: c.name, like: twin.name });
  }
  return { checked, alike, lonely };
};

// Forces :hover and :active on one visible, enabled button or link per distinct look and compares the look
// with the look at rest; compares disabled controls with enabled peers and aria-invalid fields with valid
// ones. Through DevTools: never clicks, never sets an attribute; a style element that turns transitions
// off is added and removed, running animations are finished or stopped (the endless ones played again),
// and every forced state is cleared before it returns.
export async function measureStates(page) {
  composition ??= await fs.readFile(new URL("./in-page/composition.js", import.meta.url), "utf8");
  look ??= await fs.readFile(new URL("./in-page/look.js", import.meta.url), "utf8");
  const client = await cdpSession(page);
  const forced = new Set();
  let frozen = false;
  try {
    await send(client, "DOM.enable");
    await send(client, "DOM.getDocument", { depth: 0 });
    await send(client, "CSS.enable");
    await send(client, "Runtime.enable");
    frozen = true;
    await send(client, "Runtime.evaluate", { expression: restOn() });

    const opts = { read: "components", props: STATE_PROPS, keepPinned: true, elements: true };
    const { result: reader } = await send(client, "Runtime.evaluate", { expression: `(${composition})(${JSON.stringify(opts)}, ${look})`, objectGroup: GROUP });
    const { result: data } = await send(client, "Runtime.callFunctionOn", {
      objectId: reader.objectId,
      functionDeclaration: "function () { return { components: this.components, present: this.present, notes: this.notes }; }",
      returnByValue: true,
    });
    const { components, present, notes: readerNotes } = data.value;
    const { result: lookFn } = await send(client, "Runtime.evaluate", { expression: look, objectGroup: GROUP });
    const { result: limitOut } = await send(client, "Runtime.callFunctionOn", {
      objectId: lookFn.objectId,
      functionDeclaration: "function () { return this.descendants; }",
      returnByValue: true,
    });
    const limit = limitOut.value;

    const indexed = components.map((c, index) => ({ ...c, index }));
    const controls = indexed.filter((c) => c.kind === "button" || c.kind === "link" || c.kind === "field");
    describeControls(controls);
    const notes = [];
    if (controls.length === 0) notes.push("No visible control, link or field to read states on.");
    // The reader's descendant note counts every control on the page; this measurer notes only the ones it reads.
    notes.push(...readerNotes.filter((n) => !n.includes("descendant elements")));

    // Hover and pressed: one representative per distinct (kind, self look), first in document order.
    const reps = [];
    const keys = new Set();
    for (const c of controls) {
      if ((c.kind !== "button" && c.kind !== "link") || c.disabled) continue;
      const key = `${c.kind} ${JSON.stringify(c.look)}`;
      if (keys.has(key)) continue;
      keys.add(key);
      reps.push(c);
    }
    const looks = reps.length;
    if (looks > MAX_STATE_LOOKS) notes.push(`Hover and pressed states were read on the first ${MAX_STATE_LOOKS} of ${looks} distinct control looks.`);
    const hover = { checked: 0, unchanged: [] };
    const active = { checked: 0, unchanged: [] };
    const cut = [];
    const failed = [];
    for (const c of reps.slice(0, MAX_STATE_LOOKS)) {
      let nodeId = null;
      try {
        const { result: el } = await send(client, "Runtime.callFunctionOn", {
          objectId: reader.objectId,
          functionDeclaration: "function (i) { return this.elements[i]; }",
          arguments: [{ value: c.index }],
          objectGroup: GROUP,
        });
        ({ nodeId } = await send(client, "DOM.requestNode", { objectId: el.objectId }));
        const read = async () =>
          (
            await send(client, "Runtime.callFunctionOn", {
              objectId: el.objectId,
              functionDeclaration: "function (look, props) { return { look: look(this, props, true), descendants: this.querySelectorAll('*').length }; }",
              arguments: [{ objectId: lookFn.objectId }, { value: STATE_PROPS }],
              returnByValue: true,
            })
          ).result.value;
        const force = async (states) => {
          if (states.length) forced.add(nodeId);
          await send(client, "CSS.forcePseudoState", { nodeId, forcedPseudoClasses: states });
          if (!states.length) forced.delete(nodeId);
          // A forced state can start animations: stopped again before the read (see at-rest.mjs).
          else await send(client, "Runtime.evaluate", { expression: restStill() });
        };
        const rest = await read();
        await force(["hover"]);
        const hovered = await read();
        await force([]);
        // :active is forced alone: a style written for :hover:active is not seen (noted in the report).
        await force(["active"]);
        const pressed = await read();
        await force([]);
        if (rest.descendants > limit) cut.push(rest.descendants);
        hover.checked += 1;
        active.checked += 1;
        if (sameLook(rest.look, hovered.look)) hover.unchanged.push(c.name);
        if (sameLook(rest.look, pressed.look)) active.unchanged.push(c.name);
      } catch {
        // The control is left out; its forced state, if any, is cleared now (and again in finally).
        failed.push(c.name);
        if (nodeId !== null && forced.has(nodeId)) {
          await bounded(client.send("CSS.forcePseudoState", { nodeId, forcedPseudoClasses: [] }), CDP_TIMEOUT_MS, "clear")
            .then(() => forced.delete(nodeId))
            .catch(() => {});
        }
      }
    }
    if (cut.length) {
      notes.push(`Descendants were read on the first ${limit} of ${Math.max(...cut)} for ${cut.length} ${plural(cut.length, "control", "controls")}.`);
    }
    if (failed.length) {
      notes.push(
        `Hover and pressed states could not be read on ${failed.length} ${plural(failed.length, "control", "controls")} (a DevTools call failed or took longer than ${CDP_TIMEOUT_MS / 1000} s): ${failed.join(", ")}.`,
      );
    }
    if (active.checked > 0) notes.push("Pressed states were read with :active forced alone; a style written for :hover:active is not seen.");

    // Disabled against enabled peers, aria-invalid against valid peers, of the same kind.
    const disabled = alikeOf(
      controls.filter((c) => c.disabled && (c.kind === "button" || c.kind === "field")),
      controls.filter((c) => !c.disabled && !c.invalid),
    );
    const invalid = alikeOf(
      controls.filter((c) => c.invalid && c.kind === "field"),
      controls.filter((c) => !c.disabled && !c.invalid),
    );
    if (disabled.lonely) {
      notes.push(`${disabled.lonely} disabled ${plural(disabled.lonely, "control had", "controls had")} no enabled control of the same kind to compare with.`);
    }
    if (invalid.lonely) {
      notes.push(`${invalid.lonely} ${plural(invalid.lonely, "field marked aria-invalid had", "fields marked aria-invalid had")} no valid field to compare with.`);
    }
    const marked = MARKERS.filter((k) => present[k] > 0);
    if (marked.length) notes.push(`State markers in this render: ${marked.map((k) => `${k} ${present[k]}`).join(", ")}`);

    return {
      controls: controls.length,
      looks,
      hover,
      active,
      disabled: { checked: disabled.checked, alike: disabled.alike },
      invalid: { checked: invalid.checked, alike: invalid.alike },
      present,
      notes,
    };
  } finally {
    // Each step on its own: one failing does not skip the rest. Forced states are cleared and styles
    // recomputed while transitions are still off, so nothing animates back after the style is gone.
    // Every call bounded, so a stuck one cannot hold the run.
    const quiet = (method, params) => bounded(client.send(method, params), CDP_TIMEOUT_MS, method).catch(() => {});
    for (const nodeId of forced) await quiet("CSS.forcePseudoState", { nodeId, forcedPseudoClasses: [] });
    if (frozen) await quiet("Runtime.evaluate", { expression: restOff() });
    await quiet("Runtime.releaseObjectGroup", { objectGroup: GROUP });
    await bounded(client.detach(), CDP_TIMEOUT_MS, "detach").catch(() => {});
  }
}
