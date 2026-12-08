import { readFileSync, statSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { withLock, writeFileAtomic } from "./records.mjs";

const EMPTY = () => ({ lastEditAt: null, sessions: {} });
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isTime = (v) => typeof v === "string" && !Number.isNaN(Date.parse(v));

const time = (iso) => Date.parse(iso);

const TAG = /<(?:link|script|img|source|video|audio)\b((?:"[^"]*"|'[^']*'|[^>"'])*)>/gi;
// One attribute at a time, so a quoted value (an alt text that contains src=) is read as one value.
const ATTR = /([^\s"'=<>\/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;

// A reference counts only when, once decoded, it is a plain relative path: no scheme or drive letter, no leading
// slash or backslash (root-relative, UNC), nothing absolute.
function localRef(raw) {
  let ref = raw.trim().replace(/[?#].*$/, "");
  try {
    ref = decodeURIComponent(ref);
  } catch {
    // keep the raw reference
  }
  if (ref === "" || ref.includes("\0") || SCHEME.test(ref) || /^[\\/]/.test(ref) || path.posix.isAbsolute(ref) || path.win32.isAbsolute(ref)) {
    return null;
  }
  return ref;
}

// Local files an HTML page references directly (link href, script src, img src and the like), resolved next to
// the page. Remote, absolute and root-relative references are skipped, and so is any file outside root.
// It does not follow @import, srcset or files those load.
export function linkedFiles(htmlFile, root = path.dirname(htmlFile)) {
  let html;
  try {
    html = readFileSync(htmlFile, "utf8");
  } catch {
    return [];
  }
  const base = path.resolve(root);
  const found = new Set();
  for (const tag of html.matchAll(TAG)) {
    for (const attr of tag[1].matchAll(ATTR)) {
      if (!["href", "src"].includes(attr[1].toLowerCase())) {
        continue;
      }
      const ref = localRef(attr[2] ?? attr[3] ?? attr[4] ?? "");
      if (ref === null) {
        continue;
      }
      const resolved = path.resolve(path.dirname(htmlFile), ref);
      const rel = path.relative(base, resolved);
      if (rel === "" || rel === ".." || rel.startsWith("..\\") || rel.startsWith("../") || path.isAbsolute(rel)) {
        continue;
      }
      found.add(resolved);
    }
  }
  return [...found];
}

// True when the page changed after the capture: its file or a local file it links was written later, or the hook
// recorded an edit later (the latest of the top-level time and every session). A file the page names that does not
// exist or lies outside the project is ignored; an unreadable page file, or an edits.json that could not be read, counts as changed.
export function isStale(manifest, edits, root = manifest.targetFile ? path.dirname(manifest.targetFile) : process.cwd()) {
  const capturedAt = time(manifest.capturedAt);
  if (Number.isNaN(capturedAt) || edits?.corrupt) {
    return true;
  }
  if (manifest.targetFile) {
    try {
      if (statSync(manifest.targetFile).mtimeMs > capturedAt) {
        return true;
      }
    } catch {
      return true;
    }
    for (const f of linkedFiles(manifest.targetFile, root)) {
      try {
        if (statSync(f).mtimeMs > capturedAt) {
          return true;
        }
      } catch {
        // a reference to a file that is not there changes nothing we can see
      }
    }
  }
  const times = [edits?.lastEditAt, ...Object.values(edits?.sessions ?? {}).map((s) => s?.lastEditAt)].filter((t) => typeof t === "string").map(time);
  return times.some((t) => t > capturedAt);
}

function editsFile(cwd) {
  return path.join(path.resolve(cwd), ".lazuli", "edits.json");
}

function parseEdits(text) {
  let parsed;
  try {
    parsed = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    return { ...EMPTY(), corrupt: true };
  }
  if (!isObject(parsed)) {
    return { ...EMPTY(), corrupt: true };
  }
  const sessions = {};
  if (isObject(parsed.sessions)) {
    for (const [id, s] of Object.entries(parsed.sessions)) {
      if (isObject(s) && isTime(s.lastEditAt)) {
        sessions[id] = { files: Array.isArray(s.files) ? s.files.filter((f) => typeof f === "string") : [], lastEditAt: s.lastEditAt };
      }
    }
  }
  return { lastEditAt: isTime(parsed.lastEditAt) ? parsed.lastEditAt : null, sessions };
}

// .lazuli/edits.json, written by the post-edit hook. A missing file reads as no edits; a file that cannot be read
// or is not valid is reported with corrupt: true.
export async function readEdits(cwd = process.cwd()) {
  let text;
  try {
    text = await fs.readFile(editsFile(cwd), "utf8");
  } catch (err) {
    return err?.code === "ENOENT" ? EMPTY() : { ...EMPTY(), corrupt: true };
  }
  return parseEdits(text);
}

export async function recordEdit({ cwd = process.cwd(), sessionId, file }) {
  const target = editsFile(cwd);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await withLock(target, async () => {
    let text = null;
    try {
      text = await fs.readFile(target, "utf8");
    } catch (err) {
      if (err?.code !== "ENOENT") {
        // A file we cannot read may hold valid sessions; never replace it.
        throw new Error(`Cannot read ${target} (${err?.code ?? err?.message}); it was left as it was.`);
      }
    }
    // Text that is not valid JSON holds nothing to keep, so it is replaced.
    const { corrupt, ...edits } = text === null ? EMPTY() : parseEdits(text);
    const at = new Date().toISOString();
    const id = sessionId === undefined || sessionId === null || String(sessionId) === "__proto__" ? "unknown" : String(sessionId);
    const own = Object.hasOwn(edits.sessions, id) ? edits.sessions[id] : { files: [], lastEditAt: at };
    const files = typeof file === "string" && file !== "" && !own.files.includes(file) ? [...own.files, file] : own.files;
    edits.sessions[id] = { files, lastEditAt: at };
    edits.lastEditAt = at;
    await writeFileAtomic(target, JSON.stringify(edits, null, 2));
  });
}
