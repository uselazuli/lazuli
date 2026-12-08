// A section's own script, read without a browser: the loader takes it from <section>.js and says so in script, and
// refuses a script field that disagrees with the file and a layout that opts out of a script the section lacks; add
// writes it last, inline too, and leaves it out of a layout that opts out; the catalog page holds it. Booking is the
// section with a script.
import "./helpers/home.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { KIT_COMPONENTS_DIR, loadPieces } from "../src/components/load.mjs";
import { add } from "../src/commands/add.mjs";
import { KIT_RULES_DIR, loadKit } from "../src/rules/load.mjs";
import { showCatalog } from "../src/commands/show-catalog.mjs";
import { lazuliMdFor, loadItems } from "../scripts/look-pages.mjs";

const dir = await mkdtemp(join(tmpdir(), "lazuli-sections-script-"));
after(() => rm(dir, { recursive: true, force: true }));
const { elements, pieces } = await loadItems();
const section = (id) => pieces.find((p) => p.id === id);
const kit = await loadKit({ dirs: [KIT_RULES_DIR] });
const BOOKING_JS = await readFile(join(KIT_COMPONENTS_DIR, "booking", "booking.js"), "utf8");

const scriptsOf = (markup) => [...markup.matchAll(/<script>\n([\s\S]*?)\n<\/script>/g)].map((m) => m[1]);

test("the loader reads a section's script from <section>.js, says so in script, and leaves it null where there is none", () => {
  const booking = section("booking");
  assert.equal(booking.js, BOOKING_JS);
  assert.equal(booking.script, true);
  assert.deepEqual(booking.layouts.map((l) => [l.id, l.script]), [["default", true], ["week-table", true], ["check", false]], "check opts out");
  assert.equal(section("contact").js, null);
  assert.equal(section("contact").script, false);
  assert.ok(section("contact").layouts.every((l) => l.script === false));
});

// A copy of the booking folder alone, its piece.yaml changed by edit, and the problems the loader gives for it.
async function bookingWith(edit, { dropJs = false } = {}) {
  const root = await mkdtemp(join(dir, "manifest-"));
  await cp(section("booking").dir, join(root, "booking"), { recursive: true });
  const file = join(root, "booking", "piece.yaml");
  await writeFile(file, edit(await readFile(file, "utf8")));
  if (dropJs) await rm(join(root, "booking", "booking.js"));
  const { pieces: loaded, problems } = await loadPieces({ dir: root, elements, rules: kit.rules });
  return { loaded, problems };
}

test("the loader refuses a section whose script field and <section>.js disagree, and a layout that opts out of a script the section lacks", async () => {
  const absent = await bookingWith((t) => t.replace(/^script: true\n/m, ""));
  assert.ok(absent.problems.includes("booking: there is a booking.js, so script must be true"), absent.problems.join("; "));
  const off = await bookingWith((t) => t.replace(/^script: true$/m, "script: false"));
  assert.ok(off.problems.includes("booking: there is a booking.js, so script must be true"), off.problems.join("; "));
  const missing = await bookingWith((t) => t, { dropJs: true });
  assert.ok(missing.problems.includes("booking: script is true, but there is no booking.js"), missing.problems.join("; "));
  const word = await bookingWith((t) => t.replace(/^script: true$/m, "script: yes please"));
  assert.ok(word.problems.includes("booking: script must be true or false"), word.problems.join("; "));
  const optOut = await bookingWith((t) => t.replace(/^script: true\n/m, ""), { dropJs: true });
  assert.ok(optOut.problems.includes("booking: layout check says script: false, but booking has no script to leave out"), optOut.problems.join("; "));
  const fine = await bookingWith((t) => t);
  assert.deepEqual(fine.problems, []);
  assert.equal(fine.loaded[0].js, BOOKING_JS);
});

test("add writes the section script last and lists it last, puts it last inline after the runtime and the element scripts, and leaves it out of a layout that opts out", async () => {
  const project = await mkdtemp(join(dir, "add-"));
  await writeFile(join(project, "LAZULI.md"), await lazuliMdFor("Swiss"));
  const r = await add({ piece: "booking", cwd: project });
  assert.equal(r.scripts.at(-1), "lazuli/booking.js", r.scripts.join(", "));
  assert.ok(r.scripts.length > 1, "the runtime and the element scripts come first");
  assert.match(await readFile(join(project, "lazuli", "booking.js"), "utf8"), /section\[data-piece="booking"\]/);
  const inline = scriptsOf((await add({ piece: "booking", inline: true, cwd: project })).markup);
  assert.ok(inline.length > 1, "the runtime and the element scripts are inline too");
  assert.equal(inline.at(-1), BOOKING_JS.trimEnd(), "the section script comes last");
  assert.match(inline[0], /lazuliMotion/, "the runtime comes first");
  const week = await add({ piece: "booking", layout: "week-table", cwd: project, force: true });
  assert.equal(week.scripts.at(-1), "lazuli/booking.js");
  const other = await mkdtemp(join(dir, "add-check-"));
  await writeFile(join(other, "LAZULI.md"), await lazuliMdFor("Swiss"));
  const check = await add({ piece: "booking", layout: "check", cwd: other });
  assert.ok(!check.scripts.includes("lazuli/booking.js"), check.scripts.join(", "));
  assert.ok(!(await readdir(join(other, "lazuli"))).includes("booking.js"), "check writes no booking.js");
  const checkInline = (await add({ piece: "booking", layout: "check", inline: true, cwd: other })).markup;
  assert.ok(!checkInline.includes(BOOKING_JS.trimEnd()), "check inline holds no booking script");
});

// Event keeps its time left through the countdown element, so the section has no script of its own: add writes the
// element's script for the countdown layout (inline too) and nothing of the kind for a layout with nothing to count.
test("event has no section script: add writes the countdown element's script for the countdown layout only", async () => {
  const event = section("event");
  assert.equal(event.js, null);
  assert.equal(event.script, false);
  assert.ok(event.layouts.every((l) => l.script === false));
  const COUNTDOWN_JS = await readFile(join(KIT_COMPONENTS_DIR, "elements", "countdown", "countdown.js"), "utf8");
  const project = await mkdtemp(join(dir, "add-event-"));
  await writeFile(join(project, "LAZULI.md"), await lazuliMdFor("Swiss"));
  const r = await add({ piece: "event", layout: "countdown", cwd: project });
  assert.ok(r.scripts.includes("lazuli/countdown.js"), r.scripts.join(", "));
  assert.ok(!r.scripts.includes("lazuli/event.js"), r.scripts.join(", "));
  assert.ok((await readFile(join(project, "lazuli", "countdown.js"), "utf8")).endsWith(COUNTDOWN_JS), "the element's script, under its header line");
  assert.ok(!(await readdir(join(project, "lazuli"))).includes("event.js"), "no event.js");
  const inline = scriptsOf((await add({ piece: "event", layout: "countdown", inline: true, cwd: project })).markup);
  assert.ok(inline.includes(COUNTDOWN_JS.trimEnd()), "the countdown script is inline");
  const other = await mkdtemp(join(dir, "add-event-default-"));
  await writeFile(join(other, "LAZULI.md"), await lazuliMdFor("Swiss"));
  const plain = await add({ piece: "event", cwd: other });
  assert.ok(!plain.scripts.some((s) => /countdown|event/.test(s)), plain.scripts.join(", "));
});

test("the catalog page holds the section script", async () => {
  const project = await mkdtemp(join(dir, "catalog-"));
  await writeFile(join(project, "LAZULI.md"), await lazuliMdFor("Swiss"));
  const r = await showCatalog({ cwd: project });
  assert.ok((await readFile(r.file, "utf8")).includes(BOOKING_JS.trimEnd()), "booking.js in the catalog page");
});
