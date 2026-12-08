// The history of page fingerprints, kept on this computer only.
//   Per project: <project>/.lazuli/fingerprints.jsonl, the newest MAX_LINES_PER_PAGE lines of each page checked:
//   { page, at, fingerprint }, the page relative to the project (a URL as given).
//   Per person: $LAZULI_HOME/history.jsonl (else ~/.lazuli/history.jsonl): { fingerprint, project, at }, the newest
//   fingerprint of each project, for the MAX_PROJECTS newest projects. project is the sha256 hex of this computer's
//   salt and the resolved project folder, never its path. The salt (32 random bytes, hex) is kept in
//   $LAZULI_HOME/settings.json under "salt", written the first time the history is recorded, so a hash cannot be
//   matched to a folder without that file. A hash cannot be reversed, so entries written before the salt (the
//   folder alone) are moved over as they are met: on read an entry is this project when it holds either hash, and
//   recording the project replaces its entries with one salted entry.
// The person's history is off when ## Look holds "- history: off" or $LAZULI_HOME/settings.json holds history off
// (any case), or when settings.json is there but cannot be read (with a note).
import { realpathSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { distance } from "./distance.mjs";
import { writeFileAtomic } from "../project/records.mjs";

// The history keeps the newest fingerprint of each of the last 50 projects (our claim, row H17 of
// the ui area). A storage limit, not a rule cutoff.
export const MAX_PROJECTS = 50;

// The project file keeps the newest line of each page, so it does not grow with every check. One because no
// reader looks further back: UV2 and suggest-look --recipe compare with what each page is now, and an earlier
// line of a page changed since is no page of the project any more. A storage limit, not a rule cutoff.
export const MAX_LINES_PER_PAGE = 1;

const HISTORY = "history.jsonl";
const SETTINGS = "settings.json";
const PROJECT_FILE = path.join(".lazuli", "fingerprints.jsonl");
const HASH_RE = /^[0-9a-f]{64}$/;

export const SALT_NOTE =
  "Added a random salt to the Lazuli settings (settings.json): the history keeps each project as a hash of the salt and its folder, so a hash cannot be matched to a folder without this computer's settings.";

export const lazuliHome = () => process.env.LAZULI_HOME || path.join(os.homedir(), ".lazuli");

// One folder is one project however it is spelled: the real path (drive and folder case, junctions and links
// resolved), lowercased on Windows where names are case-insensitive; the resolved path when it cannot be read.
export function canonicalFolder(cwd) {
  const resolved = path.resolve(cwd);
  let real;
  try {
    real = realpathSync.native(resolved);
  } catch {
    real = resolved;
  }
  return process.platform === "win32" ? real.toLowerCase() : real;
}

// The project's hash: sha256 of the salt and the canonical folder; the folder alone when there is no salt.
export const projectHash = (cwd, salt) => createHash("sha256").update((salt ?? "") + canonicalFolder(cwd)).digest("hex");

// The hashes an entry of this project may hold: salted, and unsalted from before the salt.
export const projectHashes = (cwd, salt) => [...new Set([projectHash(cwd, salt), projectHash(cwd)])];

const validSalt = (s) => (typeof s === "string" && HASH_RE.test(s) ? s : null);

// The salt from $LAZULI_HOME/settings.json; null when there is none (or it is not 64 hex characters).
export async function readSalt(home = lazuliHome()) {
  return validSalt((await readSettings(home)).salt);
}

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const validDate = (v) => typeof v === "string" && !Number.isNaN(Date.parse(v));

async function readLines(file) {
  try {
    return (await fs.readFile(file, "utf8")).split(/\r?\n/).filter((l) => l.trim() !== "");
  } catch (err) {
    if (err?.code === "ENOENT") return [];
    throw err;
  }
}

// Each line parsed and checked by valid; a line that is not JSON or not valid is skipped, and one note counts them.
async function readJsonl(file, valid, label) {
  const entries = [];
  let bad = 0;
  for (const text of await readLines(file)) {
    let entry;
    try {
      entry = JSON.parse(text);
    } catch {
      bad += 1;
      continue;
    }
    if (valid(entry)) entries.push(entry);
    else bad += 1;
  }
  const notes = bad > 0 ? [`Skipped ${bad} unreadable line${bad === 1 ? "" : "s"} of ${label}.`] : [];
  return { entries, notes };
}

const personEntry = (e) => isObject(e) && isObject(e.fingerprint) && typeof e.project === "string" && HASH_RE.test(e.project) && validDate(e.at);
const projectEntry = (e) => isObject(e) && isObject(e.fingerprint) && typeof e.page === "string" && e.page !== "" && validDate(e.at);

// The person's history: { entries: { fingerprint, project, at }[], notes }. A missing or empty file has no entry.
export function readHistory(home = lazuliHome()) {
  return readJsonl(path.join(home, HISTORY), personEntry, `the Lazuli history (${HISTORY})`);
}

// The project's file: { entries: { page, at, fingerprint }[] (in file order), notes }.
export function readProjectFingerprints(cwd) {
  return readJsonl(path.join(cwd, PROJECT_FILE), projectEntry, `the project's fingerprints (${PROJECT_FILE.replaceAll("\\", "/")})`);
}

// $LAZULI_HOME/settings.json as an object; {} when missing or unreadable.
export async function readSettings(home = lazuliHome()) {
  return (await settingsFile(home)).settings;
}

// { settings, unreadable }: unreadable when the file is there but is not a JSON object or cannot be read.
async function settingsFile(home) {
  let text;
  try {
    text = await fs.readFile(path.join(home, SETTINGS), "utf8");
  } catch (err) {
    return { settings: {}, unreadable: err?.code !== "ENOENT" };
  }
  try {
    const parsed = JSON.parse(text);
    return isObject(parsed) ? { settings: parsed, unreadable: false } : { settings: {}, unreadable: true };
  } catch {
    return { settings: {}, unreadable: true };
  }
}

export async function writeSettings(home, settings) {
  await fs.mkdir(home, { recursive: true });
  await fs.writeFile(path.join(home, SETTINGS), JSON.stringify(settings, null, 2) + "\n");
}

export async function writeHistory(home, entries) {
  await fs.mkdir(home, { recursive: true });
  await writeFileAtomic(path.join(home, HISTORY), entries.map((e) => JSON.stringify(e)).join("\n") + (entries.length > 0 ? "\n" : ""));
}

// The page as the project file keeps it: a local file (a file:// URL included) relative to the project, with
// forward slashes; any other URL as given.
export function pageName(cwd, page) {
  let file = page;
  if (/^file:\/\//i.test(page)) {
    try {
      file = fileURLToPath(page);
    } catch {
      return page;
    }
  } else if (/^[a-z][a-z0-9+.-]*:\/\//i.test(page)) {
    return page;
  }
  return path.relative(path.resolve(cwd), path.resolve(cwd, file)).replaceAll("\\", "/");
}

// Writes the page's fingerprint to the project file (dropping the page's lines past MAX_LINES_PER_PAGE, and lines
// that cannot be read), and puts it in the person's history (replacing the
// project's earlier entry, keeping the MAX_PROJECTS newest projects) unless the history is off.
// Returns { project: true, person, notes } (person: whether the person's history was written).
export async function recordFingerprint({ cwd, fingerprint, home = lazuliHome(), md = null, page, at = new Date().toISOString() }) {
  const file = path.join(cwd, PROJECT_FILE);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const lines = [...(await readProjectFingerprints(cwd)).entries, { page: pageName(cwd, page ?? ""), at, fingerprint }];
  const pageLines = lines.filter((e, i) => lines.slice(i + 1).filter((l) => l.page === e.page).length < MAX_LINES_PER_PAGE);
  await writeFileAtomic(file, pageLines.map((e) => JSON.stringify(e)).join("\n") + "\n");
  if (md?.look?.history === "off") return { project: true, person: false, notes: [] };
  const { settings, unreadable } = await settingsFile(home);
  if (unreadable) {
    return {
      project: true,
      person: false,
      notes: [`The Lazuli settings (${SETTINGS}) could not be read, so the page was not added to the Lazuli history; run lazuli set-history on or off to write them again.`],
    };
  }
  if (String(settings.history ?? "").toLowerCase() === "off") return { project: true, person: false, notes: [] };
  const notes = [];
  let salt = validSalt(settings.salt);
  // A new salt leaves the entries made with an earlier one as other projects: settings.json removed or its salt
  // edited while history.jsonl stays (forget-history removes both), or two first records at once (the last
  // write wins). Each such entry is compared as another project until it drops out of the MAX_PROJECTS newest.
  if (!salt) {
    salt = randomBytes(32).toString("hex");
    await writeSettings(home, { ...settings, salt });
    notes.push(SALT_NOTE);
  }
  const own = projectHashes(cwd, salt);
  const { entries } = await readHistory(home);
  const kept = [{ fingerprint, project: own[0], at }, ...entries.filter((e) => !own.includes(e.project))]
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, MAX_PROJECTS);
  await writeHistory(home, kept);
  return { project: true, person: true, notes };
}

// Distances are kept to 4 decimals: a measuring resolution against float noise, not a cutoff.
const round = (d) => Math.round(d * 1e4) / 1e4;

// The page a file or URL is a copy of, as UV2 compares pages: one page written in a light and a dark copy is one
// page. The scheme is read where a copy names it: a last name part before the extension (index.light.html,
// index-dark.html, index_dark.html), a folder named light or dark (dark/index.html), or a theme, scheme or
// color-scheme query value or a #light or #dark fragment (index.html?theme=dark). Light and dark inside a longer
// word (darkroom.html) are not read. The trade-off: any folder named light or dark is read as a scheme copy, so
// two pages kept apart only by such a folder (site/light/about.html and site/dark/about.html, designed as different
// pages) count as one page, and UV2 compares neither with the other. Real copies in light and dark folders are
// common enough in option folders, and a project that names two different pages that way is rare (our claim).
export function pageKey(page) {
  const SCHEME = "(?:light|dark)";
  const [, file = page, query = ""] = /^([^?#]*)(.*)$/.exec(String(page)) ?? [];
  const keyFile = file
    .replace(new RegExp(`[._-]${SCHEME}(?=\\.[a-z0-9]+$)`, "i"), "")
    .replace(new RegExp(`(^|/)${SCHEME}(?=/)`, "ig"), "$1*");
  const keyQuery = query
    .replace(new RegExp(`([?&])(?:theme|scheme|color-scheme)=${SCHEME}(?=&|#|$)`, "ig"), "$1")
    .replace(new RegExp(`#${SCHEME}$`, "i"), "")
    .replace(/[?&]+(?=#|$)/, "")
    .replace(/\?&+/, "?");
  return keyFile + keyQuery;
}

// What UV1 and UV2 read: recent, every other project of the person's history, newest first, with its distance
// from this page ({ at, distance }), project being this project's hash or hashes (projectHashes); pages, the newest line of every other page of the project ({ page, sequence }).
// Pages are told apart by pageKey: the light and dark copies of one page are that page, never two.
export function compareWithHistory({ fingerprint, entries = [], project, lines = [], page }) {
  const own = [project].flat();
  const recent = entries
    .filter((e) => !own.includes(e.project))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .map((e) => ({ at: e.at, distance: round(distance(fingerprint, e.fingerprint)) }));
  const ownPage = pageKey(page);
  const newest = new Map();
  for (const l of lines) {
    const key = pageKey(l.page);
    if (key === ownPage) continue;
    const seen = newest.get(key);
    if (!seen || Date.parse(l.at) >= Date.parse(seen.at)) newest.set(key, l);
  }
  const pages = [...newest.values()].map((l) => ({ page: l.page, sequence: [...(l.fingerprint.sequence ?? [])] }));
  return { recent, pages };
}

