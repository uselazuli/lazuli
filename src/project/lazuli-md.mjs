import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { AXES, kitLook } from "../look/load.mjs";

const MODES = ["director", "delegate"];
const STATUSES = ["trying", "kept", "reverted", "superseded"];
const LIBRARY_STATUSES = ["proposed", "approved", "unblocked", "removed"];
export const REFERENCE_KINDS = ["site", "moodboard", "gallery"];
export const REFERENCE_ASPECTS = ["palette", "type", "rhythm", "composition", "weight"];
const BEATS = ["breathe", "steady", "accelerate", "climax"];
export const SECTION_NAMES = [
  "platform and constraints",
  "learned rules",
  "product",
  "audience",
  "brand",
  "look",
  "language",
  "mode",
  "idea",
  "goals",
  "breaks",
  "decisions",
  "libraries",
  "references",
  "moodboard",
];
const IDEA_PLACEHOLDER = "One sentence that links something only this client has to a visual device. Every screen carries it.";
// The template sentence, and the one older templates carried, both mean "not written yet".
const AUDIENCE_PLACEHOLDERS = [
  "Who uses it, their age range, country, device and context of use. The simulated task walks the main task as this person.",
  "Who uses it, their age range, country and context of use.",
].map((s) => s.toLowerCase());
export const HEADING = /^(#{1,6})[ \t]+(.*?)[ \t]*$/;
export const BULLET = /^([ \t]*)(?:[-*+]|\d+[.)])[ \t]+(.*)$/;
// A field name, optionally wrapped in bold or italic markers: Piece:, **Piece:**, __Piece__:, *Piece*:
const EMPHASIS = String.raw`(?:\*\*|__|\*|_)?`;
export const FIELD = new RegExp(String.raw`^(${EMPHASIS})([A-Za-z]+)${EMPHASIS}[ \t]*:${EMPHASIS}[ \t]*(.*?)[ \t]*$`);
// "Rhythm up to <width>: <beats>", the map of a goal at that width and below. The width is read by parseGoals.
const RHYTHM_UP_TO = new RegExp(String.raw`^${EMPHASIS}rhythm[ \t]+up[ \t]+to[ \t]+([^:]*?)[ \t]*${EMPHASIS}[ \t]*:${EMPHASIS}[ \t]*(.*?)[ \t]*$`, "i");
const RULE_ACTION = /^([A-Za-z]{2}\d{1,3})[ \t]+(followed|broken|accepted)$/i;
const RULE_NONE = /^none$/i;

function isPlaceholder(value) {
  return /^\(.*\)$/.test(value.trim());
}

function isLive(head) {
  return head.trim() !== "" && !isPlaceholder(head);
}

// Blanks every comment (keeping its line breaks so line numbers stay true). A comment that never
// closes only loses the rest of its own line; the text after it is read and the file is told.
export function stripComments(clean, problems) {
  let out = "";
  let at = 0;
  for (;;) {
    const open = clean.indexOf("<!--", at);
    if (open === -1) {
      return out + clean.slice(at);
    }
    out += clean.slice(at, open);
    const close = clean.indexOf("-->", open + 4);
    if (close !== -1) {
      out += clean.slice(open, close + 3).replace(/[^\n]/g, "");
      at = close + 3;
      continue;
    }
    const line = clean.slice(0, open).split("\n").length;
    problems.push(`LAZULI.md: a comment opened with <!-- on line ${line} never closes; the text after it was read`);
    const end = clean.indexOf("\n", open);
    if (end === -1) {
      return out;
    }
    at = end;
  }
}

// A heading maps to a known section when its text starts with the name and the next character is not a letter.
// The Look takes its exact name only: "## Look and feel" is prose about the look, and its lines are not axis lines.
export function knownSection(heading) {
  const lower = heading.toLowerCase();
  const maps = (name) => (name === "look" ? lower === name : lower.startsWith(name) && !/^[a-z]/.test(lower.slice(name.length)));
  return SECTION_NAMES.find(maps) ?? null;
}

function titleCase(key) {
  return key.charAt(0).toUpperCase() + key.slice(1);
}

// Splits the file into sections keyed by section name; text before the first heading is dropped.
function sections(text, problems) {
  const clean = stripComments(text.replace(/^﻿/, "").replace(/\r\n?/g, "\n"), problems);
  const out = new Map();
  let current = null;
  const lines = clean.split("\n");
  const open = (name) => {
    current = name;
    if (!out.has(current)) {
      out.set(current, []);
    }
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const heading = HEADING.exec(line);
    // Level 2 may carry extra words; any other level opens a section only on the exact name,
    // so a subheading like "### Mode of delivery" stays content of the section it sits in.
    const exact = heading ? SECTION_NAMES.find((name) => name === heading[2].toLowerCase()) : undefined;
    const plain = line.trim().toLowerCase();
    const setext = !heading && SECTION_NAMES.includes(plain) && /^[ \t]*(?:=+|-+)[ \t]*$/.test(lines[i + 1] ?? "");
    if (heading && heading[1] === "##") {
      open(knownSection(heading[2]) ?? heading[2].toLowerCase());
    } else if (exact) {
      problems.push(`LAZULI.md: "${line.trim()}" is not a level-2 heading; its text was read as the ${exact} section`);
      open(exact);
    } else if (setext) {
      problems.push(`LAZULI.md: "${line.trim()}" is underlined, not a level-2 heading; its text was read as the ${plain} section`);
      open(plain);
      i++;
    } else if (current !== null) {
      out.get(current).push(line);
    }
  }
  return out;
}

// Groups bullets: a bullet whose key is `openKey` at the base indent starts an entry; bullets with a
// key in `fields` fill the open entry, nested under it or (flat) beside it. Returns { entries, ignored }:
// each entry is { head, fields, flat }; `ignored` lists bullets nothing read as { kind, text, entry }.
// A key in `lists` (name to pattern) is read from the bullets its pattern matches, every one kept in entry.lists[name]
// as { match, text }, so a field that may repeat (Rhythm up to <width>) is not taken for a duplicate.
function entries(lines, openKey, fields, lists = {}) {
  const bullets = [];
  for (const line of lines) {
    const bullet = BULLET.exec(line);
    if (!bullet) {
      // A Key: value line that is not a bullet cannot open or fill an entry; name it.
      if (FIELD.test(line.trim())) {
        bullets.push({ loose: true, text: line.trim() });
      }
      continue;
    }
    const field = FIELD.exec(bullet[2]);
    const indent = bullet[1].replace(/\t/g, "    ").length;
    const listed = field ? undefined : Object.entries(lists).find(([, re]) => re.test(bullet[2]));
    if (listed) {
      bullets.push({ indent, key: listed[0], list: listed[1].exec(bullet[2]), text: bullet[2].trim() });
      continue;
    }
    let value = field ? field[3] : bullet[2];
    // A field wrapped whole in emphasis, - **Piece: Home**, carries the closing marker in its value.
    if (field && field[1] && value.endsWith(field[1]) && !value.startsWith(field[1])) {
      value = value.slice(0, -field[1].length).trim();
    }
    bullets.push({
      indent,
      key: field ? field[2].toLowerCase() : null,
      value,
      text: bullet[2].trim(),
    });
  }
  const result = [];
  const ignored = [];
  if (bullets.length === 0) {
    return { entries: result, ignored };
  }
  const indents = bullets.filter((b) => !b.loose).map((b) => b.indent);
  const base = indents.length > 0 ? Math.min(...indents) : 0;
  let current = null;
  for (const bullet of bullets) {
    if (bullet.loose) {
      ignored.push({ kind: "line", text: bullet.text, entry: null });
    } else if (bullet.key === openKey && bullet.indent <= base) {
      current = { head: bullet.value, fields: {}, lists: {}, flat: false, dups: [] };
      result.push(current);
    } else if (bullet.list && current) {
      if (bullet.indent <= base) {
        current.flat = true;
      }
      (current.lists[bullet.key] ??= []).push({ match: bullet.list, text: bullet.text });
    } else if (bullet.key && fields.includes(bullet.key) && current) {
      if (bullet.indent <= base) {
        current.flat = true;
      }
      if (bullet.key in current.fields) {
        current.dups.push(bullet.key);
      } else {
        current.fields[bullet.key] = bullet.value;
      }
    } else if (bullet.indent > base && current) {
      ignored.push({ kind: "field", text: bullet.text, entry: current });
    } else {
      current = null;
      ignored.push({ kind: "line", text: bullet.text, entry: null });
    }
  }
  return { entries: result, ignored };
}

// Names what a section's bullets left unread. Placeholder entries (empty head or text in
// parentheses) are skipped silently, with whatever sits under them.
function ignoredProblems(found, ignored, section, label) {
  const live = new Set(found.filter((e) => isLive(e.head)));
  return ignored
    .filter((i) => i.entry === null || live.has(i.entry))
    .map((i) => (i.kind === "field" ? `${label(i.entry)}: field not read: "${i.text}"` : `${section}: line not read: "${i.text}"`));
}

// A placeholder entry stays silent only while its fields are empty or in parentheses.
function orphanProblems(entry, noun, openName) {
  return Object.entries(entry.fields)
    .filter(([, value]) => value.trim() !== "" && !isPlaceholder(value))
    .map(([key, value]) => `${noun} with no ${openName}: ${titleCase(key)} "${value.trim()}" was not read`);
}

function dupProblems(entry, label) {
  return entry.dups.map((key) => `${label}: ${titleCase(key)} appears twice; the first was used`);
}

function parseMode(lines, problems) {
  const first = lines.map((l) => l.trim()).find((l) => l !== "");
  if (first === undefined) {
    return null;
  }
  const words = first.toLowerCase().match(/[a-z]+/g) ?? [];
  if (words.includes("director") && words.includes("delegate")) {
    problems.push("Mode names both director and delegate; keep one");
    return null;
  }
  const value = first
    .replace(/^[-*][ \t]+/, "")
    .replace(/[*_`]/g, "")
    .replace(/^mode[ \t]*:/i, "")
    .trim()
    .replace(/[.!]+$/, "")
    .trim()
    .toLowerCase();
  if (MODES.includes(value)) {
    return value;
  }
  problems.push("Mode must be director or delegate");
  return null;
}

// Paragraphs of a section: runs of non-blank lines, each joined by a space.
function paragraphsOf(lines) {
  const paragraphs = [];
  let open = [];
  for (const line of [...lines, ""]) {
    if (line.trim() === "") {
      if (open.length > 0) {
        paragraphs.push(open.join(" "));
        open = [];
      }
    } else {
      open.push(line.trim());
    }
  }
  return paragraphs;
}

function parseIdea(lines) {
  const idea = paragraphsOf(lines).find((p) => p.toLowerCase() !== IDEA_PLACEHOLDER.toLowerCase() && !isPlaceholder(p));
  return idea ?? null;
}

// The audience: every paragraph that is not the template sentence or a placeholder, joined by a space.
function parseAudience(lines) {
  const own = paragraphsOf(lines).filter((p) => !AUDIENCE_PLACEHOLDERS.includes(p.toLowerCase()) && !isPlaceholder(p));
  return own.length > 0 ? own.join(" ") : null;
}

// The rhythm map: one beat per section, top to bottom, exactly one climax. A placeholder or an empty
// value is null and silent; a map with an unknown beat or without exactly one climax is null and named.
function parseRhythm(piece, value, problems, label = "Rhythm") {
  if (value === undefined || value.trim() === "" || isPlaceholder(value)) {
    return null;
  }
  // An empty beat is kept so a map wrapped onto a second line is refused instead of read short.
  const beats = value.split(",").map((b) => b.trim());
  const unknown = beats.find((b) => !BEATS.includes(b.toLowerCase()));
  if (unknown !== undefined) {
    problems.push(`Goal "${piece}": ${label} beat "${unknown}" is not one of breathe, steady, accelerate, climax; the map was not read`);
    return null;
  }
  const lower = beats.map((b) => b.toLowerCase());
  if (lower.filter((b) => b === "climax").length !== 1) {
    problems.push(`Goal "${piece}": ${label} needs exactly one climax; the map was not read`);
    return null;
  }
  return lower;
}

// The "Rhythm up to <width>" lines of a goal, smallest width first. A width that is not a whole number of pixels above
// 0, a width given twice or a map parseRhythm refuses is named, and that line is not read.
function parseRhythmByWidth(piece, found, problems) {
  const maps = [];
  for (const { match } of found ?? []) {
    const width = /^(\d+)(?:[ \t]*px)?$/i.exec(match[1]);
    if (!width || Number(width[1]) < 1) {
      problems.push(`Goal "${piece}": "Rhythm up to ${match[1]}" needs a width in pixels, such as Rhythm up to 1024; the line was not read`);
      continue;
    }
    const upTo = Number(width[1]);
    if (maps.some((m) => m.upTo === upTo)) {
      problems.push(`Goal "${piece}": Rhythm up to ${upTo} appears twice; the first was used`);
      continue;
    }
    const beats = parseRhythm(piece, match[2], problems, `Rhythm up to ${upTo}`);
    if (beats) {
      maps.push({ upTo, beats });
    }
  }
  return maps.sort((a, b) => a.upTo - b.upTo);
}

// The map a goal declares for a page measured at `width` px: the Rhythm up to line with the smallest width that holds
// it, else the plain Rhythm line; null when neither applies. upTo names the line read (null for the plain one).
export function rhythmAt(goal, width) {
  const line = Number.isFinite(width) ? (goal?.rhythmByWidth ?? []).find((m) => width <= m.upTo) : undefined;
  if (line) {
    return { beats: line.beats, upTo: line.upTo };
  }
  return Array.isArray(goal?.rhythm) && goal.rhythm.length > 0 ? { beats: goal.rhythm, upTo: null } : null;
}

// A canvas side in pixels: 16 is the smallest favicon size, 4000 a bound no piece reaches.
const MIN_SIDE = 16;
const MAX_SIDE = 4000;

// A comma list of canvases, <w>x<h> or <n> for a square. Null for anything else, an empty item included,
// so a list wrapped onto a second line is refused instead of read short. Duplicates are dropped, order kept.
export function parseSizes(text) {
  if (typeof text !== "string") {
    return null;
  }
  const sizes = [];
  for (const item of text.split(",").map((s) => s.trim())) {
    const m = /^(\d+)(?:x(\d+))?$/i.exec(item);
    if (!m) {
      return null;
    }
    const width = Number(m[1]);
    const height = m[2] === undefined ? width : Number(m[2]);
    if (![width, height].every((n) => n >= MIN_SIDE && n <= MAX_SIDE)) {
      return null;
    }
    if (!sizes.some((s) => s.width === width && s.height === height)) {
      sizes.push({ width, height });
    }
  }
  return sizes;
}

function parseSize(piece, value, problems) {
  if (value === undefined || value.trim() === "" || isPlaceholder(value)) {
    return null;
  }
  const sizes = parseSizes(value);
  if (sizes === null) {
    problems.push(`Goal "${piece}": Size "${value.trim()}" is not a list such as 1200x630 or 16, 32, 180; it was not read`);
  }
  return sizes;
}

// A goal that names a derived piece (it has a Size) or a symbol or image file. It is not a screen:
// --site and the post-edit hook leave it out.
export function isAssetGoal(goal) {
  if (goal?.size) {
    return true;
  }
  const target = String(goal?.target ?? "").replace(/[?#].*$/, "");
  return /\.(?:svg|png|ico|jpe?g|webp)$/i.test(target);
}

// A goal whose Target holds a * covers a folder of option files (Target: ./options/*.html). It is not a
// screen and it is never gated: an option review never counts for the page.
export function isOptionsGoal(goal) {
  return typeof goal?.target === "string" && goal.target.includes("*");
}

// An optional Target of a break or decision: one file the entry applies to, or null.
const entryTarget = (value) => (value && value.trim() !== "" && !isPlaceholder(value) ? value.trim() : null);

// The glob of an options goal is matched against paths relative to the project: an absolute path, a drive, a
// file:// or a web URL matches no file.
const relativeGlob = (target) => !/^(?:[\\/]|[a-z][a-z0-9+.-]*:)/i.test(target.trim());

export function emptyBrand() {
  return { colors: [], fonts: [], symbols: [] };
}

// The Brand font that serves a role ("display", "text" or "code"): the first Font written with that role, else,
// for display and text, the first Font with no role; null when the Brand has neither. A Font with no role never
// serves code: code is set in the code Font, or in ui-monospace, then the browser's monospace.
export function brandFont(brand, role) {
  const fonts = brand?.fonts ?? [];
  return (fonts.find((f) => f.role === role) ?? (role === "code" ? undefined : fonts.find((f) => f.role === null)))?.name ?? null;
}

// Brand tokens: bullets labelled exactly Color, Font or Symbol, anywhere in ## Brand. Prose, other
// bullets and placeholders are ignored; a token line that cannot be read is named.
function parseBrand(lines, problems) {
  const brand = emptyBrand();
  let plainFonts = 0;
  for (const line of lines) {
    const bullet = BULLET.exec(line);
    const field = bullet ? FIELD.exec(bullet[2]) : null;
    if (!field) {
      continue;
    }
    const label = field[2].toLowerCase();
    if (!["color", "font", "symbol"].includes(label)) {
      continue;
    }
    let value = field[3];
    // A token wrapped whole in emphasis, - **Color: ink #1a1a1a**, carries the closing marker in its value.
    if (field[1] && value.endsWith(field[1]) && !value.startsWith(field[1])) {
      value = value.slice(0, -field[1].length).trim();
    }
    if (value === "" || isPlaceholder(value)) {
      continue;
    }
    const text = bullet[2].trim();
    if (label === "color") {
      // A note after the hex, after a space or a mark such as "(" or ",", is left out: "- Color: action #23399A
      // (navy, buttons)" reads #23399a.
      const m = /^(?:(.*?)[ \t]+)?#([0-9a-f]{3}|[0-9a-f]{6})(?:[ \t]*[(,;][^]*|[ \t]+[^]*)?$/i.exec(value);
      if (!m) {
        problems.push(`Brand: "${text}" needs a hex color such as #23399A; it was not read`);
        continue;
      }
      const digits = m[2].length === 3 ? [...m[2]].map((c) => c + c).join("") : m[2];
      brand.colors.push({ name: (m[1] ?? "").trim(), hex: `#${digits.toLowerCase()}` });
    } else if (label === "font") {
      const role = /^(.*?)[ \t]+\(([^()]*)\)$/.exec(value);
      const word = role ? role[2].trim().toLowerCase() : null;
      if (role && (word === "display" || word === "text" || word === "code")) {
        brand.fonts.push({ name: role[1].trim(), role: word });
      } else if (role) {
        problems.push(`Brand: "${text}" has a role that is not (display), (text) or (code); it was read without a role`);
        brand.fonts.push({ name: role[1].trim(), role: null });
      } else {
        if (plainFonts > 0) {
          problems.push(`Brand: "${text}" has no role and another Font with no role came first; write (display) or (text)`);
        }
        plainFonts += 1;
        brand.fonts.push({ name: value, role: null });
      }
    } else {
      const range = /^(.*?)[ \t]+\(([^()]*)\)$/.exec(value);
      let file = value;
      let upTo = null;
      if (range) {
        const m = /^up to (\d+) px$/i.exec(range[2].trim());
        if (!m || Number(m[1]) < 1) {
          problems.push(`Brand: "${text}" has a size range that is not "(up to <n> px)"; it was not read`);
          continue;
        }
        file = range[1].trim();
        upTo = Number(m[1]);
      }
      if (upTo === null && brand.symbols.some((s) => s.upTo === null)) {
        problems.push(`Brand: only one Symbol line can be the main symbol (the others say up to <n> px); "${file}" was not read`);
        continue;
      }
      brand.symbols.push({ file, upTo });
    }
  }
  return brand;
}

// ## Look: "- <axis>: <value>" lines, "- preset: <Name>" (the seven axes of the preset; an axis line after it
// changes that axis) and "- history: off". An unknown axis or value is named with the allowed values.
function parseLook(lines, problems) {
  const { axes: values, presets } = kitLook();
  const look = { axes: null, preset: null, history: "on" };
  const named = (line, key, value, allowed) => problems.push(`Look: "${line}" names ${key} value ${value}; the values are ${allowed.join(", ")}`);
  for (const line of lines) {
    const bullet = BULLET.exec(line);
    const field = bullet ? FIELD.exec(bullet[2]) : null;
    if (!field || field[3] === "" || isPlaceholder(field[3])) {
      continue;
    }
    const text = bullet[2].trim();
    const key = field[2].toLowerCase();
    const value = field[3].replace(/[*_`]/g, "").trim();
    if (key === "preset") {
      const name = Object.keys(presets).find((p) => p.toLowerCase() === value.toLowerCase());
      if (name === undefined) {
        named(text, "preset", value, Object.keys(presets));
        continue;
      }
      look.preset = name;
      look.axes = { ...look.axes, ...presets[name] };
    } else if (key === "history") {
      const v = value.toLowerCase();
      if (v === "on" || v === "off") {
        look.history = v;
      } else {
        named(text, "history", value, ["on", "off"]);
      }
    } else if (AXES.includes(key)) {
      const v = value.toLowerCase();
      if (values[key][v] === undefined) {
        named(text, key, value, Object.keys(values[key]));
        continue;
      }
      look.axes = { ...look.axes, [key]: v };
    } else {
      problems.push(`Look: unknown axis "${field[2]}"`);
    }
  }
  return look;
}

function parseGoals(lines, problems) {
  const { entries: found, ignored } = entries(lines, "piece", ["target", "understand", "feel", "do", "rhythm", "size"], { rhythmUpTo: RHYTHM_UP_TO });
  const goals = [];
  for (const entry of found) {
    const piece = entry.head.trim();
    if (!isLive(piece)) {
      problems.push(...orphanProblems(entry, "Goal", "Piece"));
      continue;
    }
    problems.push(...dupProblems(entry, `Goal "${piece}"`));
    if (entry.flat) {
      problems.push(`Goal "${piece}": fields should be indented under Piece; read anyway`);
    }
    const f = entry.fields;
    if (f.target && f.target.includes("*") && !relativeGlob(f.target)) {
      problems.push(`Goal "${piece}": Target ${f.target.trim()} covers option files but is not a relative path, so it matches no file`);
    }
    goals.push({
      piece,
      target: f.target ? f.target : null,
      understand: f.understand ?? "",
      feel: f.feel ?? "",
      do: f.do ?? "",
      rhythm: parseRhythm(piece, f.rhythm, problems),
      rhythmByWidth: parseRhythmByWidth(piece, entry.lists.rhythmUpTo, problems),
      size: parseSize(piece, f.size, problems),
    });
  }
  problems.push(...ignoredProblems(found, ignored, "Goals", (e) => `Goal "${e.head.trim()}"`));
  return goals;
}

function parseBreaks(lines, problems) {
  const { entries: found, ignored } = entries(lines, "rule", ["piece", "target", "effect", "check", "status"]);
  const breaks = [];
  for (const entry of found) {
    const rule = entry.head.trim();
    if (!isLive(rule)) {
      problems.push(...orphanProblems(entry, "Break", "Rule"));
      continue;
    }
    problems.push(...dupProblems(entry, `Break ${rule}`));
    if (entry.flat) {
      problems.push(`Break ${rule}: fields should be indented under Rule; read anyway`);
    }
    const f = entry.fields;
    let status = null;
    if (f.status && !isPlaceholder(f.status)) {
      const value = f.status.toLowerCase();
      if (STATUSES.includes(value)) {
        status = value;
      } else {
        problems.push(`Break ${rule}: status must be trying, kept, reverted or superseded`);
      }
    }
    const target = entryTarget(f.target);
    if (target?.includes("*")) {
      problems.push(`Break ${rule}: Target ${target} holds a *, but a break names one file, so it never applies`);
    }
    breaks.push({ rule, piece: f.piece ?? "", effect: f.effect ?? "", check: f.check ?? "", status, target });
  }
  problems.push(...ignoredProblems(found, ignored, "Breaks", (e) => `Break ${e.head.trim()}`));
  return breaks;
}

function parseDecisions(lines, problems) {
  const { entries: found, ignored } = entries(lines, "decision", ["piece", "target", "goal", "rule", "measure"]);
  const decisions = [];
  for (const entry of found) {
    const decision = entry.head.trim();
    if (!isLive(decision)) {
      problems.push(...orphanProblems(entry, "Decision", "Decision"));
      continue;
    }
    problems.push(...dupProblems(entry, `Decision "${decision}"`));
    if (entry.flat) {
      problems.push(`Decision "${decision}": fields should be indented under Decision; read anyway`);
    }
    const f = entry.fields;
    const written = (f.rule ?? "").trim();
    const match = RULE_ACTION.exec(written);
    const none = RULE_NONE.test(written);
    if (!match && !none) {
      problems.push(`Decision "${decision}": Rule must be a rule id followed by "followed", "broken" or "accepted", or "none"`);
    }
    const piece = f.piece ?? "";
    if (piece.trim() === "") {
      problems.push(`Decision "${decision}": Piece is missing`);
    }
    if (entryTarget(f.target)?.includes("*")) {
      problems.push(`Decision "${decision}": Target ${entryTarget(f.target)} holds a *, but a decision names one file, so it never applies`);
    }
    decisions.push({
      decision,
      piece,
      goal: f.goal ?? "",
      rule: match ? match[1].toUpperCase() : none ? "none" : written,
      action: match ? match[2].toLowerCase() : none ? "none" : null,
      measure: f.measure ?? "",
      target: entryTarget(f.target),
    });
  }
  problems.push(...ignoredProblems(found, ignored, "Decisions", (e) => `Decision "${e.head.trim()}"`));
  return decisions;
}

function parseLibraries(lines, problems) {
  const { entries: found, ignored } = entries(lines, "library", ["source", "license", "use", "status", "reason"]);
  const libraries = [];
  for (const entry of found) {
    const name = entry.head.trim();
    if (!isLive(name)) {
      problems.push(...orphanProblems(entry, "Library", "Library"));
      continue;
    }
    problems.push(...dupProblems(entry, `Library "${name}"`));
    if (entry.flat) {
      problems.push(`Library "${name}": fields should be indented under Library; read anyway`);
    }
    const f = entry.fields;
    let status = null;
    if (f.status && !isPlaceholder(f.status)) {
      const value = f.status.toLowerCase();
      if (LIBRARY_STATUSES.includes(value)) {
        status = value;
      } else {
        problems.push(`Library "${name}": status must be proposed, approved, unblocked or removed`);
      }
    }
    const reason = f.reason && !isPlaceholder(f.reason) ? f.reason : "";
    if (status === "unblocked" && reason.trim() === "") {
      problems.push(`Library "${name}": status unblocked needs a Reason`);
    }
    libraries.push({ name, source: f.source ?? "", license: f.license ?? "", use: f.use ?? "", status, reason });
  }
  problems.push(...ignoredProblems(found, ignored, "Libraries", (e) => `Library "${e.head.trim()}"`));
  return libraries;
}

// A Take or Avoid list: known words, lower case, once each; an unknown word is named and left out.
function parseAspects(name, key, value, problems) {
  if (value === undefined || value.trim() === "" || isPlaceholder(value)) {
    return [];
  }
  const out = [];
  for (const word of value.split(",").map((s) => s.trim()).filter((s) => s !== "")) {
    const lower = word.toLowerCase();
    if (!REFERENCE_ASPECTS.includes(lower)) {
      problems.push(`Reference "${name}": ${key} "${word}" is not one of ${REFERENCE_ASPECTS.join(", ")}; it was not read`);
    } else if (!out.includes(lower)) {
      out.push(lower);
    }
  }
  return out;
}

const written = (value) => (value && !isPlaceholder(value) ? value : "");

function parseReferences(lines, problems) {
  const { entries: found, ignored } = entries(lines, "reference", ["source", "kind", "take", "avoid", "measured"]);
  const references = [];
  for (const entry of found) {
    const name = entry.head.trim();
    if (!isLive(name)) {
      problems.push(...orphanProblems(entry, "Reference", "Reference"));
      continue;
    }
    problems.push(...dupProblems(entry, `Reference "${name}"`));
    if (entry.flat) {
      problems.push(`Reference "${name}": fields should be indented under Reference; read anyway`);
    }
    const f = entry.fields;
    let kind = null;
    if (f.kind && !isPlaceholder(f.kind)) {
      const value = f.kind.trim().toLowerCase();
      if (REFERENCE_KINDS.includes(value)) {
        kind = value;
      } else {
        problems.push(`Reference "${name}": Kind must be site, moodboard or gallery`);
      }
    }
    references.push({
      name,
      source: written(f.source),
      kind,
      take: parseAspects(name, "Take", f.take, problems),
      avoid: parseAspects(name, "Avoid", f.avoid, problems),
      measured: written(f.measured),
    });
  }
  problems.push(...ignoredProblems(found, ignored, "References", (e) => `Reference "${e.head.trim()}"`));
  return references;
}

// The moodboard folder: the first line that is not a placeholder (a bullet marker and backticks dropped).
// Any other line is named.
function parseMoodboard(lines, problems) {
  let folder = null;
  for (const line of lines.map((l) => l.trim()).filter((l) => l !== "")) {
    const text = line.replace(/^(?:[-*+]|\d+[.)])[ \t]+/, "").replace(/^`(.*)`$/, "$1").trim();
    if (text === "" || isPlaceholder(text)) {
      continue;
    }
    if (folder === null) {
      folder = text;
    } else {
      problems.push(`Moodboard: line not read: "${line}"`);
    }
  }
  return folder;
}

export function parseLazuliMd(text) {
  const problems = [];
  const found = sections(typeof text === "string" ? text : "", problems);
  const mode = parseMode(found.get("mode") ?? [], problems);
  const idea = parseIdea(found.get("idea") ?? []);
  const audience = parseAudience(found.get("audience") ?? []);
  const brand = parseBrand(found.get("brand") ?? [], problems);
  const look = parseLook(found.get("look") ?? [], problems);
  const goals = parseGoals(found.get("goals") ?? [], problems);
  const breaks = parseBreaks(found.get("breaks") ?? [], problems);
  const pieces = new Set(goals.map((g) => g.piece.trim().toLowerCase()));
  for (const b of breaks) {
    if ((b.status === "trying" || b.status === "kept") && !pieces.has(b.piece.trim().toLowerCase())) {
      problems.push(`Break ${b.rule}: Piece "${b.piece}" matches no goal under ## Goals, so it never applies. If the piece is gone, set its status to superseded with record-break.`);
    }
  }
  const decisions = parseDecisions(found.get("decisions") ?? [], problems);
  const libraries = parseLibraries(found.get("libraries") ?? [], problems);
  const references = parseReferences(found.get("references") ?? [], problems);
  const moodboard = parseMoodboard(found.get("moodboard") ?? [], problems);
  return { mode, idea, audience, brand, look, goals, breaks, decisions, libraries, references, moodboard, problems };
}

export async function readLazuliMd(cwd = process.cwd()) {
  for (const name of ["LAZULI.md", "lazuli.md"]) {
    try {
      return parseLazuliMd(await readFile(join(cwd, name), "utf8"));
    } catch (error) {
      if (error?.code !== "ENOENT" && error?.code !== "EISDIR") {
        throw error;
      }
    }
  }
  return null;
}
