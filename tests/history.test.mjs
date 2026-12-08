import "./helpers/home.mjs";
import { after, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { realpathSync } from "node:fs";
import { MAX_LINES_PER_PAGE, MAX_PROJECTS, SALT_NOTE, compareWithHistory, lazuliHome, pageKey, pageName, projectHash, projectHashes, readHistory, readProjectFingerprints, readSalt, recordFingerprint } from "../src/variety/history.mjs";
import { recentFingerprints } from "../src/look/choose.mjs";
import { readLazuliMd } from "../src/project/lazuli-md.mjs";
import { forgetHistory, setHistory } from "../src/commands/set-history.mjs";
import { distance } from "../src/variety/distance.mjs";

const bin = fileURLToPath(new URL("../bin/lazuli.mjs", import.meta.url));
const made = [];
const tmp = async (prefix) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  made.push(dir);
  return dir;
};
after(() => Promise.all(made.map((dir) => fs.rm(dir, { recursive: true, force: true }))));
const AX = { shape: "straight", depth: "flat", type: "grotesk", density: "regular", motion: "mechanical", texture: "plain", ground: "light" };
const fp = (over = {}) => ({
  axes: { ...AX },
  sequence: ["hero:default", "proof:default", "cta:default"],
  elements: ["button:solid", "card"],
  fonts: { display: "Inter", text: "Inter" },
  hue: 7,
  hero: "default",
  ...over,
});
const hashOf = (n) => createHash("sha256").update(`project ${n}`).digest("hex");
const day = (n) => new Date(Date.UTC(2026, 0, 1) + n * 86400000).toISOString();
const line = (n, over = {}) => JSON.stringify({ fingerprint: fp(), project: hashOf(n), at: day(n), ...over });
const historyFile = (home) => path.join(home, "history.jsonl");

test("lazuliHome is LAZULI_HOME when set, else .lazuli in the home folder", () => {
  const saved = process.env.LAZULI_HOME;
  try {
    process.env.LAZULI_HOME = path.join(os.tmpdir(), "somewhere");
    assert.equal(lazuliHome(), path.join(os.tmpdir(), "somewhere"));
    delete process.env.LAZULI_HOME;
    assert.equal(lazuliHome(), path.join(os.homedir(), ".lazuli"));
  } finally {
    process.env.LAZULI_HOME = saved;
  }
});

const canonical = (p) => (process.platform === "win32" ? p.toLowerCase() : p);

test("the project is the sha256 hex of the real folder, lowercased on Windows", async () => {
  const dir = await tmp("lz-Case-");
  assert.equal(projectHash(dir), createHash("sha256").update(canonical(realpathSync.native(dir))).digest("hex"));
  assert.match(projectHash(dir), /^[0-9a-f]{64}$/);
  // A folder that does not exist falls back to the resolved path.
  const gone = path.join(os.tmpdir(), "lz-no-such-project-folder");
  assert.equal(projectHash(gone), createHash("sha256").update(canonical(path.resolve(gone))).digest("hex"));
});

test("a salted project hash is the sha256 hex of the salt and the real folder", async () => {
  const dir = await tmp("lz-Case-");
  const salt = "ab".repeat(32);
  assert.equal(projectHash(dir, salt), createHash("sha256").update(salt + canonical(realpathSync.native(dir))).digest("hex"));
  assert.notEqual(projectHash(dir, salt), projectHash(dir));
  assert.deepEqual(projectHashes(dir, salt), [projectHash(dir, salt), projectHash(dir)]);
  assert.deepEqual(projectHashes(dir, null), [projectHash(dir)]);
});

test("the first record writes a salt of 32 random bytes to settings.json with one note, and later records keep it", async () => {
  const home = await tmp("lz-h-");
  const cwd = await tmp("lz-p-");
  await fs.writeFile(path.join(home, "settings.json"), JSON.stringify({ other: 1 }));
  assert.equal(await readSalt(home), null);
  const first = await recordFingerprint({ cwd, fingerprint: fp(), home, md: null, page: "index.html", at: day(1) });
  assert.deepEqual(first, { project: true, person: true, notes: [SALT_NOTE] });
  assert.equal(SALT_NOTE, "Added a random salt to the Lazuli settings (settings.json): the history keeps each project as a hash of the salt and its folder, so a hash cannot be matched to a folder without this computer's settings.");
  const settings = JSON.parse(await fs.readFile(path.join(home, "settings.json"), "utf8"));
  assert.match(settings.salt, /^[0-9a-f]{64}$/);
  assert.equal(settings.other, 1);
  assert.equal(await readSalt(home), settings.salt);
  assert.deepEqual((await readHistory(home)).entries.map((e) => e.project), [projectHash(cwd, settings.salt)]);
  const second = await recordFingerprint({ cwd, fingerprint: fp(), home, md: null, page: "index.html", at: day(2) });
  assert.deepEqual(second, { project: true, person: true, notes: [] });
  assert.equal(await readSalt(home), settings.salt);
  // Another home gets another salt, so one folder gives two unrelated hashes.
  const home2 = await tmp("lz-h-");
  await recordFingerprint({ cwd, fingerprint: fp(), home: home2, md: null, page: "index.html" });
  assert.notEqual(await readSalt(home2), settings.salt);
  assert.notEqual((await readHistory(home2)).entries[0].project, projectHash(cwd, settings.salt));
  // A salt that is not 64 hex characters is not one: a new one is written, with the note.
  await fs.writeFile(path.join(home2, "settings.json"), JSON.stringify({ salt: "short" }));
  assert.equal(await readSalt(home2), null);
  assert.deepEqual((await recordFingerprint({ cwd, fingerprint: fp(), home: home2, md: null, page: "index.html" })).notes, [SALT_NOTE]);
  assert.match(await readSalt(home2), /^[0-9a-f]{64}$/);
});

test("an entry written with the unsalted hash still counts as this project, and the next record rewrites it salted", async () => {
  const home = await tmp("lz-h-");
  const cwd = await tmp("lz-p-");
  const salt = "cd".repeat(32);
  await fs.writeFile(path.join(home, "settings.json"), JSON.stringify({ salt }));
  const old = { fingerprint: fp({ hero: "old" }), project: projectHash(cwd), at: day(3) };
  await fs.writeFile(historyFile(home), [line(1), JSON.stringify(old), line(2)].join("\n") + "\n");
  // Read: the unsalted entry is this project, so UV1 never compares the page with the person's own project.
  const { entries } = await readHistory(home);
  const r = compareWithHistory({ fingerprint: fp(), entries, project: projectHashes(cwd, salt), lines: [], page: "index.html" });
  assert.deepEqual(r.recent.map((x) => x.at), [day(2), day(1)]);
  const recent = await recentFingerprints({ cwd, home });
  assert.equal(recent.fingerprints.length, 2);
  assert.ok(recent.fingerprints.every((f) => f.hero !== "old"));
  // Write: the unsalted entry is replaced by one salted entry; the other projects stay as they are.
  const done = await recordFingerprint({ cwd, fingerprint: fp({ hero: "new" }), home, md: null, page: "index.html", at: day(4) });
  assert.deepEqual(done, { project: true, person: true, notes: [] });
  const after = (await readHistory(home)).entries;
  assert.deepEqual(after.map((e) => e.project), [projectHash(cwd, salt), hashOf(2), hashOf(1)]);
  assert.equal(after[0].fingerprint.hero, "new");
  assert.ok(!after.some((e) => e.project === projectHash(cwd)));
});

test("two case spellings of one folder give one project", { skip: process.platform !== "win32" }, async () => {
  const dir = await tmp("lz-Case-");
  assert.equal(projectHash(dir.toUpperCase()), projectHash(dir.toLowerCase()));
  assert.equal(projectHash(dir.toUpperCase()), projectHash(dir));
});

test("a missing or empty history reads as no entry and no note", async () => {
  const home = await tmp("lz-h-");
  assert.deepEqual(await readHistory(home), { entries: [], notes: [] });
  await fs.writeFile(historyFile(home), "");
  assert.deepEqual(await readHistory(home), { entries: [], notes: [] });
  await fs.writeFile(historyFile(home), "\n\n");
  assert.deepEqual(await readHistory(home), { entries: [], notes: [] });
});

test("a corrupt line is skipped with one note", async () => {
  const home = await tmp("lz-h-");
  await fs.writeFile(historyFile(home), [line(1), "{not json", line(2), JSON.stringify({ fingerprint: fp(), project: "projects/shop", at: day(3) }), ""].join("\n"));
  const { entries, notes } = await readHistory(home);
  assert.deepEqual(entries.map((e) => e.project), [hashOf(1), hashOf(2)]);
  assert.equal(notes.length, 1);
  assert.equal(notes[0], "Skipped 2 unreadable lines of the Lazuli history (history.jsonl).");
  await fs.writeFile(historyFile(home), [line(1), "nope"].join("\n"));
  assert.deepEqual((await readHistory(home)).notes, ["Skipped 1 unreadable line of the Lazuli history (history.jsonl)."]);
});

test("a write keeps the newest fingerprint of each of the 50 newest projects and drops bad lines", async () => {
  assert.equal(MAX_PROJECTS, 50);
  const home = await tmp("lz-h-");
  const cwd = await tmp("lz-p-");
  const lines = [];
  for (let n = 1; n <= 51; n += 1) lines.push(line(n));
  lines.splice(10, 0, "corrupt");
  await fs.writeFile(historyFile(home), lines.join("\n") + "\n");
  const before = await readHistory(home);
  assert.equal(before.entries.length, 51);
  const done = await recordFingerprint({ cwd, fingerprint: fp({ hero: "split" }), home, md: null, page: "index.html", at: day(100) });
  assert.deepEqual(done, { project: true, person: true, notes: [SALT_NOTE] });
  const salt = await readSalt(home);
  const after = await readHistory(home);
  assert.deepEqual(after.notes, []);
  assert.equal(after.entries.length, 50);
  assert.equal(after.entries[0].project, projectHash(cwd, salt));
  assert.equal(after.entries[0].fingerprint.hero, "split");
  // The two oldest projects (1 and 2) are dropped; 3 to 51 stay with the new one.
  const kept = new Set(after.entries.map((e) => e.project));
  assert.ok(!kept.has(hashOf(1)) && !kept.has(hashOf(2)) && kept.has(hashOf(3)) && kept.has(hashOf(51)));
  // A second check of the same project replaces its entry.
  await recordFingerprint({ cwd, fingerprint: fp({ hero: "stack" }), home, md: null, page: "index.html", at: day(101) });
  const again = await readHistory(home);
  assert.equal(again.entries.length, 50);
  assert.equal(again.entries.filter((e) => e.project === projectHash(cwd, salt)).length, 1);
  assert.equal(again.entries[0].fingerprint.hero, "stack");
});

test("no history line stores a path, only the project hash", async () => {
  const home = await tmp("lz-h-");
  const cwd = await tmp("lz-secret-name-");
  await recordFingerprint({ cwd, fingerprint: fp(), home, md: null, page: path.join(cwd, "pages", "index.html") });
  const text = await fs.readFile(historyFile(home), "utf8");
  const lines = text.trim().split("\n");
  assert.equal(lines.length, 1);
  const entry = JSON.parse(lines[0]);
  assert.deepEqual(Object.keys(entry).sort(), ["at", "fingerprint", "project"]);
  assert.equal(entry.project, projectHash(cwd, await readSalt(home)));
  assert.match(entry.at, /^\d{4}-\d{2}-\d{2}T/);
  for (const bad of [cwd, cwd.replaceAll("\\", "/"), path.basename(cwd), "index.html", "pages", os.homedir(), os.tmpdir()]) {
    assert.ok(!text.includes(bad) && !text.includes(JSON.stringify(bad).slice(1, -1)), `history holds ${bad}`);
  }
});

test("the project file keeps the newest line of each page, the page relative to the project", async () => {
  const home = await tmp("lz-h-");
  const cwd = await tmp("lz-p-");
  await recordFingerprint({ cwd, fingerprint: fp(), home, md: null, page: path.join(cwd, "pages", "index.html"), at: day(1) });
  await recordFingerprint({ cwd, fingerprint: fp(), home, md: null, page: "https://example.com/about", at: day(2) });
  await recordFingerprint({ cwd, fingerprint: fp({ hero: "split" }), home, md: null, page: "pages/index.html", at: day(3) });
  await recordFingerprint({ cwd, fingerprint: fp({ hero: "stack" }), home, md: null, page: "pages/index.dark.html", at: day(4) });
  const { entries, notes } = await readProjectFingerprints(cwd);
  assert.deepEqual(notes, []);
  assert.equal(MAX_LINES_PER_PAGE, 1);
  // A check of a page replaces its earlier line; each copy of a page (light, dark) keeps its own.
  assert.deepEqual(entries.map((e) => e.page), ["https://example.com/about", "pages/index.html", "pages/index.dark.html"]);
  assert.equal(entries[1].fingerprint.hero, "split");
  assert.equal(entries[1].at, day(3));
  const text = await fs.readFile(path.join(cwd, ".lazuli", "fingerprints.jsonl"), "utf8");
  assert.ok(!text.includes(cwd) && !text.includes(cwd.replaceAll("\\", "/")));
});

test("history: off in Look keeps the project file and leaves the person's history alone", async () => {
  const home = await tmp("lz-h-");
  const cwd = await tmp("lz-p-");
  const done = await recordFingerprint({ cwd, fingerprint: fp(), home, md: { look: { axes: null, preset: null, history: "off" } }, page: "index.html" });
  assert.deepEqual(done, { project: true, person: false, notes: [] });
  assert.equal((await readProjectFingerprints(cwd)).entries.length, 1);
  await assert.rejects(fs.access(historyFile(home)));
});

test("a LAZULI.md with history: off under ## Look keeps the person's history unwritten", async () => {
  const home = await tmp("lz-h-");
  const cwd = await tmp("lz-p-");
  await fs.writeFile(path.join(cwd, "LAZULI.md"), "# Project\n\n## Look\n\n- preset: Classic\n- history: Off\n");
  const md = await readLazuliMd(cwd);
  assert.equal(md.look.history, "off");
  assert.deepEqual(await recordFingerprint({ cwd, fingerprint: fp(), home, md, page: "index.html" }), { project: true, person: false, notes: [] });
  assert.equal((await readProjectFingerprints(cwd)).entries.length, 1);
  await assert.rejects(fs.access(historyFile(home)));
});

test("settings.json reads off in any case, and an unreadable one keeps the history off with a note", async () => {
  const home = await tmp("lz-h-");
  const cwd = await tmp("lz-p-");
  await fs.writeFile(path.join(home, "settings.json"), JSON.stringify({ history: "Off" }));
  assert.deepEqual(await recordFingerprint({ cwd, fingerprint: fp(), home, md: null, page: "index.html" }), { project: true, person: false, notes: [] });
  await assert.rejects(fs.access(historyFile(home)));
  await fs.writeFile(path.join(home, "settings.json"), "{ history: off");
  assert.deepEqual(await recordFingerprint({ cwd, fingerprint: fp(), home, md: null, page: "about.html" }), {
    project: true,
    person: false,
    notes: ["The Lazuli settings (settings.json) could not be read, so the page was not added to the Lazuli history; run lazuli set-history on or off to write them again."],
  });
  await assert.rejects(fs.access(historyFile(home)));
  assert.equal((await readProjectFingerprints(cwd)).entries.length, 2);
});

test("a file URL page is kept relative to the project", async () => {
  const cwd = await tmp("lz-p-");
  assert.equal(pageName(cwd, pathToFileURL(path.join(cwd, "pages", "index.html")).href), "pages/index.html");
  assert.equal(pageName(cwd, "https://example.com/about"), "https://example.com/about");
});

test("set-history off stops the person's history, on starts it again, and forget-history empties it", async () => {
  const home = await tmp("lz-h-");
  const cwd = await tmp("lz-p-");
  await recordFingerprint({ cwd, fingerprint: fp(), home, md: null, page: "index.html" });
  assert.equal((await readHistory(home)).entries.length, 1);
  assert.deepEqual(await setHistory({ home, value: "off" }), { history: "off" });
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(home, "settings.json"), "utf8")), { salt: await readSalt(home), history: "off" });
  const other = await tmp("lz-p-");
  assert.deepEqual(await recordFingerprint({ cwd: other, fingerprint: fp(), home, md: null, page: "index.html" }), { project: true, person: false, notes: [] });
  assert.equal((await readHistory(home)).entries.length, 1);
  await setHistory({ home, value: "on" });
  await recordFingerprint({ cwd: other, fingerprint: fp(), home, md: null, page: "index.html" });
  assert.equal((await readHistory(home)).entries.length, 2);
  assert.match(await readSalt(home), /^[0-9a-f]{64}$/);
  assert.deepEqual(await forgetHistory({ home }), { forgotten: 2, emptied: true });
  assert.deepEqual(await readHistory(home), { entries: [], notes: [] });
  // The salt goes with the history; the other settings stay.
  assert.equal(await readSalt(home), null);
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(home, "settings.json"), "utf8")), { history: "on" });
  // Forgetting a history that does not exist is fine.
  assert.deepEqual(await forgetHistory({ home: await tmp("lz-h-") }), { forgotten: 0, emptied: false });
  // A salt with no history line left is removed too.
  const saltOnly = await tmp("lz-h-");
  await fs.writeFile(path.join(saltOnly, "settings.json"), JSON.stringify({ salt: "ef".repeat(32) }));
  assert.deepEqual(await forgetHistory({ home: saltOnly }), { forgotten: 0, emptied: false });
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(saltOnly, "settings.json"), "utf8")), {});
});

test("set-history keeps the other settings and refuses a value other than on or off", async () => {
  const home = await tmp("lz-h-");
  await fs.writeFile(path.join(home, "settings.json"), JSON.stringify({ other: 1 }));
  await setHistory({ home, value: "off" });
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(home, "settings.json"), "utf8")), { other: 1, history: "off" });
  await assert.rejects(setHistory({ home, value: "maybe" }), /set-history takes on or off/);
});

test("the CLI runs set-history and forget-history in LAZULI_HOME", async () => {
  const home = await tmp("lz-h-");
  const env = { ...process.env, LAZULI_HOME: home };
  const off = spawnSync(process.execPath, [bin, "set-history", "off"], { encoding: "utf8", env });
  assert.equal(off.status, 0, off.stderr);
  assert.equal(off.stdout.trim(), "The Lazuli history is off: check-design no longer adds this computer's projects to it. Each project still keeps its own .lazuli/fingerprints.jsonl.");
  const on = spawnSync(process.execPath, [bin, "set-history", "on"], { encoding: "utf8", env });
  assert.equal(on.status, 0, on.stderr);
  assert.equal(on.stdout.trim(), "The Lazuli history is on: check-design keeps the newest fingerprint of each of your last 50 projects on this computer.");
  const bad = spawnSync(process.execPath, [bin, "set-history", "maybe"], { encoding: "utf8", env });
  assert.equal(bad.status, 2);
  assert.ok(bad.stderr.includes("Usage: lazuli set-history on|off"), bad.stderr);
  const none = spawnSync(process.execPath, [bin, "set-history"], { encoding: "utf8", env });
  assert.equal(none.status, 2);
  await fs.writeFile(historyFile(home), [line(1), line(2)].join("\n") + "\n");
  const forget = spawnSync(process.execPath, [bin, "forget-history"], { encoding: "utf8", env });
  assert.equal(forget.status, 0, forget.stderr);
  assert.equal(forget.stdout.trim(), "Forgot 2 projects from the Lazuli history.");
  assert.deepEqual(await readHistory(home), { entries: [], notes: [] });
  const empty = spawnSync(process.execPath, [bin, "forget-history"], { encoding: "utf8", env });
  assert.equal(empty.stdout.trim(), "The Lazuli history was already empty.");
  await fs.writeFile(historyFile(home), "{not json\nnope\n");
  const corrupt = spawnSync(process.execPath, [bin, "forget-history"], { encoding: "utf8", env });
  assert.equal(corrupt.status, 0, corrupt.stderr);
  assert.equal(corrupt.stdout.trim(), "Emptied the Lazuli history: none of its lines could be read.");
  assert.equal(await fs.readFile(historyFile(home), "utf8"), "");
  const extra = spawnSync(process.execPath, [bin, "forget-history", "now"], { encoding: "utf8", env });
  assert.equal(extra.status, 2);
  assert.ok(extra.stderr.includes("Usage: lazuli forget-history"), extra.stderr);
});

test("compareWithHistory leaves out the project's own entry and lists the others newest first", () => {
  const own = hashOf(99);
  const page = fp();
  const entries = [
    { fingerprint: fp(), project: own, at: day(9) },
    { fingerprint: fp({ hero: "split" }), project: hashOf(1), at: day(1) },
    { fingerprint: fp({ hero: "split", sequence: [] }), project: hashOf(2), at: day(5) },
  ];
  const lines = [
    { page: "index.html", at: day(1), fingerprint: fp({ sequence: ["hero:a"] }) },
    { page: "about.html", at: day(2), fingerprint: fp({ sequence: ["hero:a"] }) },
    { page: "about.html", at: day(3), fingerprint: fp({ sequence: ["hero:b"] }) },
  ];
  const r = compareWithHistory({ fingerprint: page, entries, project: own, lines, page: "index.html" });
  assert.deepEqual(r.recent, [
    { at: day(5), distance: Math.round(distance(page, entries[2].fingerprint) * 1e4) / 1e4 },
    { at: day(1), distance: 0.15 },
  ]);
  assert.deepEqual(r.pages, [{ page: "about.html", sequence: ["hero:b"] }]);
});

test("the light and dark copies of one page are one page: UV2 compares a copy with neither of its own copies, and another page once", () => {
  const seq = (s) => fp({ sequence: s });
  const lines = [
    { page: "themes/01-swiss.light.html", at: day(1), fingerprint: seq(["hero:a", "cta:a"]) },
    { page: "themes/01-swiss.dark.html", at: day(2), fingerprint: seq(["hero:a", "cta:a"]) },
    { page: "themes/02-brut.light.html", at: day(3), fingerprint: seq(["hero:b"]) },
    { page: "themes/02-brut.dark.html", at: day(4), fingerprint: seq(["hero:c"]) },
    { page: "pages/03-index.html?theme=dark", at: day(5), fingerprint: seq(["hero:d"]) },
    { page: "pages/03-index.html?theme=light", at: day(6), fingerprint: seq(["hero:e"]) },
    { page: "dark/index.html", at: day(7), fingerprint: seq(["hero:f"]) },
    { page: "light/index.html", at: day(8), fingerprint: seq(["hero:g"]) },
  ];
  const r = compareWithHistory({ fingerprint: seq(["hero:a", "cta:a"]), entries: [], project: hashOf(1), lines, page: "themes/01-swiss.dark.html" });
  assert.deepEqual(r.pages, [
    { page: "themes/02-brut.dark.html", sequence: ["hero:c"] },
    { page: "pages/03-index.html?theme=light", sequence: ["hero:e"] },
    { page: "light/index.html", sequence: ["hero:g"] },
  ]);
  // The words light and dark elsewhere in a name do not make a copy.
  const other = compareWithHistory({ fingerprint: seq(["x"]), entries: [], project: hashOf(1), lines: [{ page: "darkroom.html", at: day(1), fingerprint: seq(["x"]) }, { page: "lightbox.html", at: day(1), fingerprint: seq(["x"]) }], page: "room.html" });
  assert.deepEqual(other.pages.map((p) => p.page), ["darkroom.html", "lightbox.html"]);
});

test("the trade-off of reading a light or dark folder as a scheme copy: two pages kept apart only by such a folder count as one page", () => {
  assert.equal(pageKey("site/light/about.html"), pageKey("site/dark/about.html"));
  assert.equal(pageKey("light/index.html"), pageKey("dark/index.html"));
  // A folder of another name, or light and dark inside a longer folder name, keeps the pages apart.
  assert.notEqual(pageKey("site/light/about.html"), pageKey("site/print/about.html"));
  assert.notEqual(pageKey("lightroom/about.html"), pageKey("darkroom/about.html"));
  const seq = (s) => fp({ sequence: s });
  const r = compareWithHistory({ fingerprint: seq(["hero:a"]), entries: [], project: hashOf(1), lines: [{ page: "dark/about.html", at: day(1), fingerprint: seq(["hero:b"]) }], page: "light/about.html" });
  assert.deepEqual(r.pages, []);
});
