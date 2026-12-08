import { BULLET, FIELD, HEADING, SECTION_NAMES, knownSection, stripComments } from "./lazuli-md.mjs";

// Writes one entry of the Breaks, Decisions, Libraries or References log into the text of LAZULI.md and returns the new text.
// Everything the entry does not own stays byte for byte: other sections, comments, hand-written lines
// and the line ending (LF or CRLF), including a file that has no final newline.

const STATUSES = ["trying", "kept", "reverted", "superseded"];
const LIBRARY_STATUSES = ["proposed", "approved", "unblocked", "removed"];
const norm = (s) => String(s ?? "").trim().toLowerCase();
const label = (key) => key.charAt(0).toUpperCase() + key.slice(1);

export class LogInputError extends Error {
  constructor(problems) {
    super(problems.join("\n"));
    this.name = "LogInputError";
    this.code = "LOG_INPUT";
    this.problems = problems;
  }
}

const BREAKS = { section: "breaks", heading: "Breaks", open: "rule", fields: ["piece", "target", "effect", "check", "status"] };
const DECISIONS = { section: "decisions", heading: "Decisions", open: "decision", fields: ["piece", "target", "goal", "rule", "measure"] };
// A library entry is its name alone.
const LIBRARIES = { section: "libraries", heading: "Libraries", open: "library", fields: ["source", "license", "use", "status", "reason"], byName: true };

// Lines keep their own terminator so nothing about them changes unless we edit them.
function splitLines(text) {
  const lines = [];
  const re = /\r\n|\n|\r/g;
  let at = 0;
  let m;
  while ((m = re.exec(text)) !== null) {
    lines.push({ text: text.slice(at, m.index), eol: m[0] });
    at = m.index + m[0].length;
  }
  if (at < text.length) {
    lines.push({ text: text.slice(at), eol: "" });
  }
  return lines;
}

// What the parser sees: comments removed, one string per line.
function visibleLines(lines) {
  const joined = lines.map((l) => l.text).join("\n").replace(new RegExp("^" + String.fromCharCode(0xfeff)), "");
  return stripComments(joined, []).split("\n");
}

// Content ranges { start, end } (end exclusive) of every section with this name, as the parser opens them.
function sectionRanges(vis, name) {
  const opens = [];
  for (let i = 0; i < vis.length; i++) {
    const line = vis[i];
    const heading = HEADING.exec(line);
    const exact = heading ? SECTION_NAMES.find((n) => n === heading[2].toLowerCase()) : undefined;
    const plain = line.trim().toLowerCase();
    const setext = !heading && SECTION_NAMES.includes(plain) && /^[ \t]*(?:=+|-+)[ \t]*$/.test(vis[i + 1] ?? "");
    if (heading && heading[1] === "##") {
      opens.push({ at: i, start: i + 1, name: knownSection(heading[2]) ?? heading[2].toLowerCase() });
    } else if (exact) {
      opens.push({ at: i, start: i + 1, name: exact });
    } else if (setext) {
      opens.push({ at: i, start: i + 2, name: plain });
      i++;
    }
  }
  return opens
    .map((o, n) => ({ ...o, end: n + 1 < opens.length ? opens[n + 1].at : vis.length }))
    .filter((o) => o.name === name);
}

// A bullet read as { indent, key, value }, the way the parser reads it.
function readBullet(line) {
  const bullet = BULLET.exec(line);
  if (!bullet) {
    return null;
  }
  const field = FIELD.exec(bullet[2]);
  let value = field ? field[3] : bullet[2];
  if (field && field[1] && value.endsWith(field[1]) && !value.startsWith(field[1])) {
    value = value.slice(0, -field[1].length).trim();
  }
  return { indent: bullet[1].replace(/\t/g, "    ").length, key: field ? field[2].toLowerCase() : null, value };
}

// Entries of one section range, grouped exactly as the parser groups them: a head bullet at the base
// indent opens an entry, field bullets (nested or flat, across blank lines) fill it, a base-indent
// bullet that is neither resets it. { head, last (line of its last bullet), end (range end), value,
// fields: { key: { line, value } } }
function scanEntries(vis, range, spec) {
  const bullets = [];
  for (let i = range.start; i < range.end; i++) {
    const b = readBullet(vis[i]);
    if (b !== null) {
      bullets.push({ ...b, i });
    }
  }
  const base = Math.min(...bullets.map((b) => b.indent));
  const found = [];
  let current = null;
  for (const b of bullets) {
    if (b.key === spec.open && b.indent <= base) {
      current = { head: b.i, last: b.i, end: range.end, value: b.value, fields: {} };
      found.push(current);
    } else if (b.key && spec.fields.includes(b.key) && current) {
      current.last = b.i;
      if (!(b.key in current.fields)) {
        current.fields[b.key] = { line: b.i, value: b.value };
      }
    } else if (b.indent > base && current) {
      current.last = b.i;
    } else {
      current = null;
    }
  }
  return found;
}

const leading = (line) => /^[ \t]*/.exec(line)[0];

// Lines right after a field line that wrap its value: indented, not a bullet, not a Key: line.
function continuation(lines, vis, line, end) {
  const out = [];
  for (let j = line + 1; j < end; j++) {
    if (lines[j].text.trim() === "" || !/^[ \t]/.test(vis[j]) || readBullet(vis[j]) !== null || FIELD.test(vis[j].trim())) {
      break;
    }
    out.push(j);
  }
  return out;
}

// True when the end of line k sits inside a closed comment; the entry must go after the comment ends.
function commentEndLine(lines, k) {
  const text = lines.map((l) => l.text).join("\n");
  const ends = [];
  let at = 0;
  for (const l of lines) {
    at += l.text.length + 1;
    ends.push(at - 1);
  }
  let from = 0;
  for (;;) {
    const open = text.indexOf("<!--", from);
    if (open === -1) {
      return null;
    }
    const close = text.indexOf("-->", open + 4);
    if (close === -1) {
      from = text.indexOf("\n", open) === -1 ? text.length : text.indexOf("\n", open);
      continue;
    }
    if (open < ends[k] && close >= ends[k]) {
      return ends.findIndex((e) => e >= close);
    }
    from = close + 3;
  }
}

function insertAfter(lines, after, texts, fileEol) {
  let k = after;
  for (let again = commentEndLine(lines, k); again !== null; again = commentEndLine(lines, k)) {
    k = again;
  }
  const eol = lines[k].eol || fileEol;
  const added = texts.map((text) => ({ text, eol }));
  if (lines[k].eol === "") {
    // The file had no final newline: it gets one here and the last new line ends the file instead.
    lines[k].eol = fileEol;
    added[added.length - 1].eol = "";
  }
  lines.splice(k + 1, 0, ...added);
}

function clean(value, name, problems) {
  const text = String(value).replace(/\s+/g, " ").trim();
  if (text.includes("<!--") || text.includes("-->")) {
    problems.push(`${name} cannot contain <!-- or -->, it would hide text in LAZULI.md.`);
  }
  return text;
}

function fieldLine(key, value) {
  return value === "" ? `- ${label(key)}:` : `- ${label(key)}: ${value}`;
}

// Rewrites only the value of a field line: its bullet, name style, closing emphasis and every comment stay.
// The value goes where the old visible text was; a comment before the value stays before it.
function withValue(raw, key, value) {
  const emphasis = String.raw`(?:\*\*|__|\*|_)?`;
  const re = new RegExp(String.raw`^([ \t]*(?:[-*+]|\d+[.)])[ \t]+(${emphasis})${key}${emphasis}[ \t]*:${emphasis}[ \t]*)(.*)$`, "i");
  const m = re.exec(raw);
  if (!m) {
    return raw;
  }
  const parts = m[3].split(/(<!--.*?(?:-->|$))/);
  const shown = parts.filter((_, n) => n % 2 === 0).join("").trim();
  const closing = m[2] && shown.endsWith(m[2]) && !shown.startsWith(m[2]) ? m[2] : "";
  let placed = false;
  const body = parts.map((p, n) => {
    if (n % 2 === 1 || p.trim() === "") {
      return p;
    }
    if (placed) {
      return "";
    }
    placed = true;
    return `${leading(p)}${value}${closing}${/\s$/.test(p) ? " " : ""}`;
  });
  return placed ? `${m[1]}${body.join("").trimEnd()}` : `${m[1]}${value}${closing}${m[3].trim() === "" ? "" : ` ${m[3].trim()}`}`;
}

// sameTarget(a, b): whether two Target values name the same file; written text compared case-insensitively by default.
function write(text, spec, head, given, problems, sameTarget = (a, b) => norm(a) === norm(b)) {
  const lines = splitLines(text);
  const fileEol = lines.find((l) => l.eol !== "")?.eol ?? "\n";
  const vis = visibleLines(lines);
  const ranges = sectionRanges(vis, spec.section);
  const entries = ranges.flatMap((r) => scanEntries(vis, r, spec));
  // An entry is its head, its piece and its Target: the same rule on two files of one piece is two entries.
  // A name compared by name alone reads inner runs of spaces as one space.
  const same = spec.byName ? (a, b) => norm(a).replace(/\s+/g, " ") === norm(b).replace(/\s+/g, " ") : (a, b) => norm(a) === norm(b);
  const hit = entries.find((e) => same(e.value, head) && (spec.byName || (norm(e.fields.piece?.value) === norm(given.piece) && sameTarget(e.fields.target?.value, given.target))));
  const keys = spec.fields.filter((k) => given[k] !== undefined);

  if (hit) {
    if (problems.length > 0) {
      throw new LogInputError(problems);
    }
    const added = [];
    for (const key of keys) {
      if (key === "piece") {
        continue;
      }
      const have = hit.fields[key];
      // The same file written another way keeps the person's text.
      if (key === "target" && have !== undefined && sameTarget(have.value, given[key])) {
        continue;
      }
      if (have === undefined) {
        added.push(key);
      } else if (have.value !== given[key]) {
        lines[have.line].text = withValue(lines[have.line].text, key, given[key]);
        // The parser reads one line of a value, so wrapped value text and a person's note look the same: never delete either.
        if (continuation(lines, vis, have.line, hit.end).length > 0) {
          throw new LogInputError(["Nothing was written: the field continues on lines Lazuli cannot safely replace."]);
        }
      }
    }
    if (added.length > 0) {
      const last = Math.max(hit.head, ...Object.values(hit.fields).map((f) => f.line));
      const sample = Object.values(hit.fields)[0]?.line;
      const indent = sample === undefined ? `${leading(lines[hit.head].text)}  ` : leading(lines[sample].text);
      insertAfter(lines, last, added.map((k) => `${indent}${fieldLine(k, given[k])}`), fileEol);
    }
    return lines.filter((l) => !l.gone).map((l) => l.text + l.eol).join("");
  }

  const absent = (k) => given[k] === undefined || given[k] === "";
  if (spec === BREAKS && (absent("effect") || absent("check"))) {
    problems.push("A new break needs an effect and a check.");
  }
  if (spec === BREAKS && absent("status")) {
    problems.push("A new break needs a status.");
  }
  if (spec === DECISIONS && (absent("goal") || absent("rule") || absent("measure"))) {
    problems.push("A new decision needs a goal, a rule and a measure.");
  }
  if (spec === LIBRARIES && ["source", "license", "use", "status"].some(absent)) {
    problems.push("A new library needs a source, a license, a use and a status.");
  }
  if (spec.section === "references" && ["source", "kind", "measured"].some(absent)) {
    problems.push("A new reference needs a source, a kind and a measured file.");
  }
  if (problems.length > 0) {
    throw new LogInputError(problems);
  }

  if (entries.length > 0) {
    // Same indent as the entries already there, so the base indent the parser reads does not move.
    const prev = entries[entries.length - 1];
    const sample = Object.values(prev.fields)[0]?.line;
    const headIndent = leading(lines[prev.head].text);
    const fieldIndent = sample === undefined ? `${headIndent}  ` : leading(lines[sample].text);
    const block = [`${headIndent}${fieldLine(spec.open, head)}`, ...keys.map((k) => `${fieldIndent}${fieldLine(k, given[k])}`)];
    // After the notes the person wrote under the previous entry, not between its last bullet and them.
    let after = prev.last;
    while (after + 1 < prev.end && lines[after + 1].text.trim() !== "" && /^[ \t]/.test(lines[after + 1].text) && readBullet(vis[after + 1]) === null) {
      after++;
    }
    insertAfter(lines, after, block, fileEol);
    return lines.map((l) => l.text + l.eol).join("");
  }
  const block = [fieldLine(spec.open, head), ...keys.map((k) => `  ${fieldLine(k, given[k])}`)];
  if (ranges.length > 0) {
    const range = ranges[ranges.length - 1];
    let k = range.start - 1;
    for (let j = range.end - 1; j >= range.start; j--) {
      if (lines[j].text.trim() !== "") {
        k = j;
        break;
      }
    }
    insertAfter(lines, k, ["", ...block], fileEol);
  } else if (lines.length === 0) {
    lines.push(...[`## ${spec.heading}`, "", ...block].map((t) => ({ text: t, eol: fileEol })));
  } else {
    const spacer = lines[lines.length - 1].text.trim() === "" ? [] : [""];
    insertAfter(lines, lines.length - 1, [...spacer, `## ${spec.heading}`, "", ...block], fileEol);
  }
  return lines.map((l) => l.text + l.eol).join("");
}

export function writeBreak(text, brk, { sameTarget } = {}) {
  const problems = [];
  const rule = clean(brk.rule ?? "", "Rule", problems);
  const piece = clean(brk.piece ?? "", "Piece", problems);
  if (rule === "" || piece === "") {
    problems.push("A break needs a rule and a piece.");
  }
  const given = { piece };
  for (const key of ["target", "effect", "check", "status"]) {
    if (brk[key] !== undefined) {
      given[key] = clean(brk[key], label(key), problems);
    }
  }
  if (given.status !== undefined && given.status !== "" && !STATUSES.includes(given.status)) {
    problems.push("Status must be trying, kept, reverted or superseded.");
  }
  return write(text, BREAKS, rule, given, problems, sameTarget);
}

export function writeDecision(text, d, { sameTarget } = {}) {
  const problems = [];
  const decision = clean(d.decision ?? "", "Decision", problems);
  const piece = clean(d.piece ?? "", "Piece", problems);
  if (decision === "" || piece === "") {
    problems.push("A decision needs a decision text and a piece.");
  }
  const given = { piece };
  for (const key of ["target", "goal", "rule", "measure"]) {
    if (d[key] !== undefined) {
      given[key] = clean(d[key], label(key), problems);
    }
  }
  return write(text, DECISIONS, decision, given, problems, sameTarget);
}

export function writeLibrary(text, lib) {
  const problems = [];
  const name = clean(lib.name ?? "", "Name", problems);
  if (name === "") {
    problems.push("A library needs a name.");
  }
  const given = {};
  for (const key of ["source", "license", "use", "status", "reason"]) {
    if (lib[key] !== undefined) {
      given[key] = clean(lib[key], label(key), problems);
    }
  }
  if (given.status !== undefined && !LIBRARY_STATUSES.includes(given.status)) {
    problems.push("Status must be proposed, approved, unblocked or removed.");
  }
  return write(text, LIBRARIES, name, given, problems);
}

// A reference entry is its name alone. Take and Avoid are written as comma lists.
const REFERENCES = { section: "references", heading: "References", open: "reference", fields: ["source", "kind", "take", "avoid", "measured"], byName: true };
const REFERENCE_KINDS = ["site", "moodboard", "gallery"];

export function writeReference(text, ref) {
  const problems = [];
  const name = clean(ref.name ?? "", "Name", problems);
  if (name === "") {
    problems.push("A reference needs a name.");
  }
  const given = {};
  for (const key of ["source", "kind", "take", "avoid", "measured"]) {
    if (ref[key] !== undefined) {
      given[key] = clean(Array.isArray(ref[key]) ? ref[key].join(", ") : ref[key], label(key), problems);
    }
  }
  if (given.kind !== undefined && !REFERENCE_KINDS.includes(given.kind)) {
    problems.push("Kind must be site, moodboard or gallery.");
  }
  return write(text, REFERENCES, name, given, problems);
}

// ## Look: a preset line replaces every preset and axis line of the section; axis lines replace the lines of
// those axes only and go after the others, so they win over a preset written earlier. Other lines (history,
// comments, notes) stay. With no ## Look, the section goes right after ## Brand, or at the end of the file.
const LOOK_KEYS = ["preset", "shape", "depth", "type", "density", "motion", "texture", "ground"];

export function writeLook(text, { preset, axes = {} }) {
  const lines = splitLines(text);
  const fileEol = lines.find((l) => l.eol !== "")?.eol ?? "\n";
  const vis = visibleLines(lines);
  const given = LOOK_KEYS.slice(1).filter((k) => axes[k] !== undefined);
  const block = [...(preset ? [`- preset: ${preset}`] : []), ...given.map((k) => `- ${k}: ${axes[k]}`)];
  const owned = new Set(preset ? LOOK_KEYS : given);
  const ranges = sectionRanges(vis, "look");
  for (const range of ranges) {
    for (let i = range.start; i < range.end; i++) {
      const b = readBullet(vis[i]);
      if (b === null || b.key === null || !owned.has(b.key)) {
        continue;
      }
      if (vis[i] !== lines[i].text) {
        throw new LogInputError([`Nothing was written: the ## Look line "${vis[i].trim()}" holds a comment Lazuli cannot safely replace.`]);
      }
      lines[i].gone = true;
    }
  }
  const lastFilled = (range) => {
    for (let j = range.end - 1; j >= range.start; j--) {
      if (!lines[j].gone && lines[j].text.trim() !== "") {
        return j;
      }
    }
    return range.start - 1;
  };
  const nextKept = (k) => {
    let n = k + 1;
    while (n < lines.length && lines[n].gone) {
      n++;
    }
    return n;
  };
  // After line q: a blank line before the new lines unless they follow a bullet or a blank line already there,
  // and one after them unless a blank line or the end of the file follows.
  const place = (q, texts, lead) => {
    let at = q;
    if (lead) {
      const n = nextKept(at);
      if (n < lines.length && lines[n].text.trim() === "") {
        at = n;
        lead = false;
      }
    }
    const n = nextKept(at);
    const trail = n < lines.length && lines[n].text.trim() !== "";
    insertAfter(lines, at, [...(lead ? [""] : []), ...texts, ...(trail ? [""] : [])], fileEol);
  };
  if (ranges.length > 0) {
    const range = ranges[ranges.length - 1];
    const q = lastFilled(range);
    place(q, block, !(q >= range.start && readBullet(vis[q]) !== null));
  } else {
    const brand = sectionRanges(vis, "brand");
    const section = ["## Look", "", ...block];
    if (brand.length > 0) {
      place(lastFilled(brand[0]), section, true);
    } else if (lines.length === 0) {
      lines.push(...section.map((t) => ({ text: t, eol: fileEol })));
    } else {
      place(lines.length - 1, section, lines[lines.length - 1].text.trim() !== "");
    }
  }
  return lines.filter((l) => !l.gone).map((l) => l.text + l.eol).join("");
}

// ## Look edited in place for a --look given over a look already written, so no line written by hand is lost: a
// preset changes the value of the preset line where it is (with no preset line, it goes before the first axis line,
// so the axis lines written by hand still change it). An axis is written after the last preset line, since a preset
// overrides the axis lines above it: an axis line after the last preset line changes its value where it is; with no
// such line, a new line goes after the last line of the section, and a line for that axis above the preset stays as
// written. Every other line stays byte for byte. A line whose value already says the same is left as it is. Returns
// the text unchanged when nothing differs.
export function changeLook(text, { preset = null, axes = {} }) {
  const lines = splitLines(text);
  const fileEol = lines.find((l) => l.eol !== "")?.eol ?? "\n";
  const vis = visibleLines(lines);
  const ranges = sectionRanges(vis, "look");
  if (ranges.length === 0) {
    return writeLook(text, { preset, axes });
  }
  const found = new Map(LOOK_KEYS.map((k) => [k, []]));
  let written = 0;
  for (const range of ranges) {
    for (let i = range.start; i < range.end; i++) {
      const b = readBullet(vis[i]);
      if (b !== null && b.key !== null && found.has(b.key) && b.value.trim() !== "") {
        found.get(b.key).push({ at: i, value: b.value.replace(/[*_`]/g, "").trim() });
        written += 1;
      }
    }
  }
  // A section with no preset or axis line yet is written as writeLook writes it.
  if (written === 0) {
    return writeLook(text, { preset, axes });
  }
  const setValue = (key, value, from = -1) => {
    for (const { at, value: old } of found.get(key).filter((x) => x.at > from)) {
      if (old.toLowerCase() !== value.toLowerCase()) lines[at].text = withValue(lines[at].text, key, value);
    }
  };
  const added = [];
  let inserted = false;
  if (preset) {
    if (found.get("preset").length > 0) {
      setValue("preset", preset);
    } else {
      const first = Math.min(...LOOK_KEYS.slice(1).flatMap((k) => found.get(k).map((x) => x.at)));
      lines.splice(first, 0, { text: `- preset: ${preset}`, eol: lines[first].eol || fileEol });
      // The lines after it moved down by one.
      for (const list of found.values()) for (const x of list) if (x.at >= first) x.at += 1;
      found.get("preset").push({ at: first, value: preset });
      inserted = true;
    }
  }
  const lastPreset = Math.max(-1, ...found.get("preset").map((x) => x.at));
  for (const key of LOOK_KEYS.slice(1)) {
    if (axes[key] === undefined) continue;
    if (found.get(key).some((x) => x.at > lastPreset)) setValue(key, axes[key], lastPreset);
    else added.push(`- ${key}: ${axes[key]}`);
  }
  if (added.length > 0) {
    const range = ranges[ranges.length - 1];
    const shift = inserted ? 1 : 0;
    let last = range.start - 1;
    for (let j = range.end - 1 + shift; j >= range.start; j--) {
      if (lines[j].text.trim() !== "") {
        last = j;
        break;
      }
    }
    insertAfter(lines, last, added, fileEol);
  }
  return lines.map((l) => l.text + l.eol).join("");
}

// The preset and axis lines of ## Look in file order: { key, value }[] (value as written, emphasis removed).
export function lookLines(text) {
  const vis = visibleLines(splitLines(text));
  const out = [];
  for (const range of sectionRanges(vis, "look")) {
    for (let i = range.start; i < range.end; i++) {
      const b = readBullet(vis[i]);
      if (b !== null && b.key !== null && LOOK_KEYS.includes(b.key) && b.value.trim() !== "") out.push({ key: b.key, value: b.value.replace(/[*_`]/g, "").trim() });
    }
  }
  return out;
}
