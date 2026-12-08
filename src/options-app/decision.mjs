// The decision a person sends from the options app (version 1), its validation, its file name and the LAZULI.md
// entries it becomes. The shape:
// { version: 1, kind: "options" | "review", folder, piece, sentAt, outcome: "pick" | "combine" | "variation" | "none",
//   pick: <file> | null, combine: [{ option, section, selector }],
//   options: [{ file, status: "picked" | "rejected" | "open", starred, comments: [{ text, pin: null | { width, scheme, x, y } }],
//               variation: null | { note } }],
//   compared: [[fileA, fileB]], events: [{ at, type, ... }] }
// folder, piece and sentAt are set by the server when the decision arrives; x and y are fractions of the frame (0 to 1);
// section is the index of the section in the option's sections, selector its selector; events lists every action in
// order, a "view" event for each switch of width or scheme. A review (kind "review", capture --wait) lists the one
// captured page as its only option, keeps it open, compares and combines nothing, and ends in variation (a change
// asked, its note on the page) or none.
import { MAX_TEXT_CHARS } from "../project/records.mjs";

export const DECISION_VERSION = 1;
export const KINDS = ["options", "review"];
export const OUTCOMES = ["pick", "combine", "variation", "none"];
export const STATUSES = ["picked", "rejected", "open"];
export const FRAME_WIDTHS = [1440, 768, 390];
export const SCHEMES = ["light", "dark"];
// A bound on the event list so a stuck page cannot grow the file without end; not a rule number.
const MAX_EVENTS = 10000;

const TOP = ["version", "kind", "folder", "piece", "sentAt", "outcome", "pick", "combine", "options", "compared", "events"];
const OPTION = ["file", "status", "starred", "comments", "variation"];
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isFraction = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1;

// A text a person typed: not empty, not too long, and nothing that would hide text in LAZULI.md.
function textProblem(value, where) {
  if (typeof value !== "string" || value.trim() === "") return `${where} must be a text that is not empty.`;
  if (value.length > MAX_TEXT_CHARS) return `${where} is longer than ${MAX_TEXT_CHARS} characters.`;
  if (value.includes("<!--") || value.includes("-->")) return `${where} cannot contain <!-- or -->, it would hide text in LAZULI.md.`;
  return null;
}

// The problems of a decision, as lines; [] when it holds. ctx: files (the option files of the folder, each listed
// exactly once), sections (file to its sections, when known) and kind (the kind the server was started for).
export function validateDecision(d, { files, sections = {}, kind = "options" }) {
  const problems = [];
  if (!isObject(d)) return ["The decision must be a JSON object."];
  for (const key of Object.keys(d)) if (!TOP.includes(key)) problems.push(`unknown field ${key}.`);
  if (d.version !== DECISION_VERSION) problems.push(`version must be ${DECISION_VERSION}.`);
  if (d.kind !== kind) problems.push(`kind must be ${kind}.`);
  if (!OUTCOMES.includes(d.outcome)) problems.push(`outcome must be ${OUTCOMES.join(", ")}.`);
  const known = new Set(files);

  if (!Array.isArray(d.options)) {
    problems.push("options must be a list.");
  } else {
    const seen = new Set();
    d.options.forEach((o, i) => {
      const at = `options[${i}]`;
      if (!isObject(o)) return problems.push(`${at} must be an object.`);
      for (const key of Object.keys(o)) if (!OPTION.includes(key)) problems.push(`${at} has an unknown field ${key}.`);
      if (!known.has(o.file)) problems.push(`${at}.file names no option of the folder.`);
      else if (seen.has(o.file)) problems.push(`${o.file} is listed twice in options.`);
      seen.add(o.file);
      if (!STATUSES.includes(o.status)) problems.push(`${at}.status must be ${STATUSES.join(", ")}.`);
      if (typeof o.starred !== "boolean") problems.push(`${at}.starred must be true or false.`);
      if (!Array.isArray(o.comments)) {
        problems.push(`${at}.comments must be a list.`);
      } else {
        o.comments.forEach((c, j) => {
          const cat = `${at}.comments[${j}]`;
          if (!isObject(c)) return problems.push(`${cat} must be an object.`);
          const t = textProblem(c.text, `${cat}.text`);
          if (t) problems.push(t);
          const p = c.pin;
          if (p !== null && (!isObject(p) || !FRAME_WIDTHS.includes(p.width) || !SCHEMES.includes(p.scheme) || !isFraction(p.x) || !isFraction(p.y))) {
            problems.push(`${cat}.pin must be null or { width: ${FRAME_WIDTHS.join(" | ")}, scheme: light | dark, x and y from 0 to 1 }.`);
          }
        });
      }
      if (o.variation !== null) {
        if (!isObject(o.variation)) problems.push(`${at}.variation must be null or { note }.`);
        else {
          const t = textProblem(o.variation.note, `${at}.variation.note`);
          if (t) problems.push(t);
        }
      }
    });
    for (const file of files) if (!seen.has(file)) problems.push(`${file} is missing from options.`);
  }
  const options = Array.isArray(d.options) ? d.options.filter(isObject) : [];
  const picked = options.filter((o) => o.status === "picked").map((o) => o.file);
  // A review shows one page: a person stars, comments, pins and asks a change, and never picks, rejects, compares or
  // combines.
  if (kind === "review") {
    if (d.outcome !== "variation" && d.outcome !== "none") problems.push("a review takes the outcome variation or none.");
    if (options.some((o) => o.status !== "open")) problems.push("a review keeps the page open: status must be open.");
    if (Array.isArray(d.compared) && d.compared.length > 0) problems.push("a review compares nothing: compared must be empty.");
  }

  if (d.outcome === "pick") {
    if (!known.has(d.pick)) problems.push("pick names no option of the folder.");
    else if (picked.length !== 1 || picked[0] !== d.pick) problems.push("the picked option must be the only one with status picked.");
  } else if (d.pick !== null) {
    problems.push("pick must be null unless the outcome is pick.");
  } else if (picked.length > 0) {
    problems.push("status picked goes with the outcome pick.");
  }

  if (!Array.isArray(d.combine)) {
    problems.push("combine must be a list.");
  } else {
    if (d.outcome === "combine" && d.combine.length === 0) problems.push("combine needs at least one section.");
    if (d.outcome !== "combine" && d.combine.length > 0) problems.push("combine must be empty unless the outcome is combine.");
    d.combine.forEach((c, i) => {
      const at = `combine[${i}]`;
      if (!isObject(c) || !known.has(c.option)) return problems.push(`${at}.option names no option of the folder.`);
      const list = sections[c.option];
      if (!Number.isInteger(c.section) || c.section < 0) problems.push(`${at}.section must be a whole number.`);
      else if (Array.isArray(list) && !list[c.section]) problems.push(`${at}: ${c.option} has no section ${c.section}.`);
      else if (typeof c.selector !== "string" || (Array.isArray(list) && list[c.section].selector !== c.selector)) problems.push(`${at}.selector must be the selector of section ${c.section} of ${c.option}.`);
    });
  }
  if (d.outcome === "variation" && !options.some((o) => o.variation !== null)) problems.push("the outcome variation needs a variation note on at least one option.");

  if (!Array.isArray(d.compared) || d.compared.some((p) => !Array.isArray(p) || p.length !== 2 || !known.has(p[0]) || !known.has(p[1]) || p[0] === p[1])) {
    problems.push("compared must be a list of pairs of two different option files.");
  }
  if (!Array.isArray(d.events)) {
    problems.push("events must be a list.");
  } else if (d.events.length > MAX_EVENTS) {
    problems.push(`events holds more than ${MAX_EVENTS} entries.`);
  } else {
    d.events.forEach((e, i) => {
      if (!isObject(e) || typeof e.at !== "string" || typeof e.type !== "string" || e.type === "") problems.push(`events[${i}] needs at (a time) and type.`);
    });
  }
  return problems;
}

// The name part of decision-<stamp>.json: the send time with its separators removed (20261207T100000000Z).
export const decisionStamp = (sentAt) => String(sentAt).replace(/[-:.]/g, "");

const pinText = (p) => `pinned at ${p.width} px ${p.scheme} (${p.x}, ${p.y})`;
const quote = (s) => `"${String(s).replace(/\s+/g, " ").trim()}"`;

// The decision texts of the ## Decisions entries: one for the outcome, then one per option that got a reject, a star,
// a comment or a pin. Each starts with the folder and the send time, so a later send never replaces an earlier one.
// View switches are counted in the outcome entry, not listed.
export function decisionEntries(d) {
  const head = `${d.folder}, sent ${d.sentAt}: `;
  const review = d.kind === "review";
  const parts = [];
  if (d.outcome === "pick") parts.push(`picked ${d.pick}`);
  else if (d.outcome === "combine") parts.push(`combined ${d.combine.map((c) => `${c.option} section ${c.section} (${c.selector})`).join(", ")}`);
  else if (d.outcome === "none") parts.push(review ? "no change asked" : "no option chosen");
  for (const o of d.options) if (o.variation) parts.push(`asked a ${review ? "change" : "variation"} of ${o.file}: ${o.variation.note.replace(/\s+/g, " ").trim()}`);
  if (d.compared.length > 0) parts.push(`compared ${d.compared.map(([a, b]) => `${a} with ${b}`).join(", ")}`);
  const views = d.events.filter((e) => e.type === "view").length;
  parts.push(`${views} view ${views === 1 ? "switch" : "switches"}`);
  const entries = [{ decision: head + parts.join("; ") }];
  for (const o of d.options) {
    const said = [];
    if (o.status === "rejected") said.push("rejected");
    if (o.starred) said.push("starred");
    for (const c of o.comments) said.push(`comment ${quote(c.text)}${c.pin ? ` ${pinText(c.pin)}` : ""}`);
    if (said.length > 0) entries.push({ decision: `${head}${o.file} ${said.join("; ")}` });
  }
  return entries;
}
