import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";
import { FileNotFoundError, VIEWPORT_HEIGHT, openBrowser, openTarget, toUrl } from "../browser.mjs";
import { MEASURERS } from "../measure/registry.mjs";
import { signatureOf } from "../measure/signature.mjs";
import { REFERENCE_ASPECTS, emptyBrand, readLazuliMd } from "../project/lazuli-md.mjs";
import { writeFileAtomic } from "../project/records.mjs";
import { isLocalTarget } from "../project/tasks.mjs";
import { hopReason, navigationGuard } from "./map-page.mjs";
import { recordReference } from "./record-log.mjs";

// Reads a visual reference once and keeps a link and numbers: .lazuli/references/<key>.json and one
// ## References entry. A page is opened read-only under the map-page navigation guard; an image of the
// moodboard folder is read in place for palette and aspect. No image, crop or encoded copy is ever written.

export class ReferenceInputError extends Error {
  constructor(problems) {
    super(problems.join("\n"));
    this.name = "ReferenceInputError";
    this.code = "REFERENCE_INPUT";
    this.problems = problems;
  }
}

// Sampling limits, not rule cutoffs: the palette keeps its largest colors, and an image is read at most this
// many pixels on its longer side.
const PALETTE_COLORS = 8;
const IMAGE_SIDE = 256;
const PAGE_READERS = ["color", "type", "layout", "rhythm", "weight"];
const PAGE_FIELDS = ["palette", "type", "scaleContrast", "focal", "emptySpace", "pace", "weightOrder", "signature"];
const PAGE_FILE = /\.(?:html?|xhtml)$/i;
const KINDS = ["site", "gallery"];
const GALLERIES = new URL("../../policy/galleries.yaml", import.meta.url);
const DEFAULT_WIDTHS = [1440, 390];

const refuse = (line) => {
  throw new ReferenceInputError([line]);
};
const round = (n) => Math.round(n * 1000) / 1000;
const slash = (p) => p.split(path.sep).join("/");
// A name as the log compares it: inner runs of spaces are one space, case does not count.
const sameName = (a, b) => String(a ?? "").replace(/\s+/g, " ").trim().toLowerCase() === String(b ?? "").replace(/\s+/g, " ").trim().toLowerCase();
const withoutHash = (u) => String(u).split("#")[0];

// The gallery whose host serves this address, from policy/galleries.yaml, or null. A host matches its own name
// with or without a leading "www." or a trailing dot, and any subdomain of it.
export async function galleryOf(url) {
  let host;
  try {
    host = new URL(url).hostname.replace(/\.+$/, "").replace(/^www\./, "");
  } catch {
    return null;
  }
  const policy = parseYaml(await fs.readFile(GALLERIES, "utf8"));
  for (const g of Object.values(policy?.galleries ?? {})) {
    let own;
    try {
      own = new URL(g.site).hostname.replace(/^www\./, "");
    } catch {
      continue;
    }
    if (host === own || host.endsWith(`.${own}`)) return g.name ?? own;
  }
  return null;
}

// The file name of a reference: its name lower case, every run of other characters a hyphen, none at the ends.
export function referenceKey(name) {
  return String(name ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// A Take or Avoid list, given as a comma string or an array: known words, lower case, once each.
function aspects(value, option) {
  if (value === undefined) {
    return undefined;
  }
  const words = (Array.isArray(value) ? value : String(value).split(",")).map((w) => String(w).trim().toLowerCase()).filter((w) => w !== "");
  const unknown = words.find((w) => !REFERENCE_ASPECTS.includes(w));
  if (unknown !== undefined) {
    refuse(`${option} "${unknown}" is not one of ${REFERENCE_ASPECTS.join(", ")}.`);
  }
  return [...new Set(words)];
}

// Keeps finite numbers (rounded), booleans and strings, in arrays and objects; drops anything else, and any string that
// could carry an encoded image.
function numbersAndText(value) {
  if (typeof value === "number") {
    return Number.isFinite(value) ? round(value) : undefined;
  }
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "string") {
    return /data:/i.test(value) ? undefined : value;
  }
  if (Array.isArray(value)) {
    return value.map(numbersAndText).filter((v) => v !== undefined);
  }
  if (value !== null && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      const kept = numbersAndText(v);
      if (kept !== undefined && !(typeof kept === "object" && !Array.isArray(kept) && Object.keys(kept).length === 0)) {
        out[k] = kept;
      }
    }
    return out;
  }
  return undefined;
}

// What the measurers read at one width, as numbers and names only.
function pageReading(m) {
  const r = {};
  if (m.color?.area) r.palette = m.color.area.slice(0, PALETTE_COLORS).map((a) => ({ hex: a.hex, share: a.share }));
  if (m.type) r.type = { families: (m.type.families ?? []).map((f) => f.family), sizes: m.type.scale?.sizesPx ?? [] };
  if (m.layout) {
    r.scaleContrast = { text: m.layout.textRatio, area: m.layout.areaRatio };
    if (m.layout.focal) r.focal = { x: m.layout.focal.x, y: m.layout.focal.y, dominance: m.layout.focal.dominance };
    r.emptySpace = m.layout.emptyShare;
  }
  if (m.rhythm) r.pace = { sections: m.rhythm.sections.map((s) => s.heightVh), climax: m.rhythm.climax?.position };
  // The structure signature compare-designs reads (H1), so a sheet can give an option's distance from this page.
  if (m.layout && m.rhythm) r.signature = signatureOf(m.layout, m.rhythm);
  if (m.weight) r.weightOrder = (m.weight.order ?? []).map((o) => ({ selector: o.selector, score: o.score }));
  // A field with any text that could carry an encoded image is dropped whole, never kept in part.
  for (const field of Object.keys(r)) if (/data:/i.test(JSON.stringify(r[field]))) delete r[field];
  return numbersAndText(r);
}

async function measurePage({ url, widths, cwd, browser }) {
  const readers = MEASURERS.filter((x) => PAGE_READERS.includes(x.name));
  const local = isLocalTarget(url);
  const readings = {};
  const missing = new Set();
  for (const width of widths) {
    const guard = navigationGuard({ start: url, local });
    let page;
    try {
      page = await openTarget(browser, url, width, { cwd, prepare: guard.prepare, navigate: guard.navigate });
    } catch (err) {
      if (guard.state.blocked) refuse(`measure-reference stopped at ${url}: ${guard.state.blocked}.`);
      throw err;
    }
    const loaded = page.url();
    try {
      const ctx = { width, target: url, goals: [], rules: [], brand: emptyBrand(), cwd, options: false, sheets: false };
      const m = {};
      for (const reader of readers) {
        try {
          m[reader.name] = await reader.run(page, ctx);
        } catch {
          m[reader.name] = null;
        }
      }
      if (guard.state.blocked) refuse(`measure-reference stopped at ${url}: ${guard.state.blocked}.`);
      if (withoutHash(page.url()) !== withoutHash(loaded)) refuse(`measure-reference stopped at ${url}: the page moved to ${page.url()} while it was measured.`);
      const reading = pageReading(m);
      for (const field of PAGE_FIELDS) if (!(field in reading)) missing.add(field);
      readings[String(width)] = reading;
    } finally {
      await page.context().close();
    }
  }
  return { widths: readings, notMeasured: PAGE_FIELDS.filter((f) => missing.has(f)) };
}

// Runs in a blank page: the bytes are decoded from memory, never loaded from a file or an address.
async function readImage({ b64, type, side, colors }) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const bitmap = await createImageBitmap(new Blob([bytes], { type }));
  const W = bitmap.width;
  const H = bitmap.height;
  const k = Math.min(1, side / Math.max(W, H));
  const w = Math.max(1, Math.round(W * k));
  const h = Math.max(1, Math.round(H * k));
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const px = ctx.getImageData(0, 0, w, h).data;
  // Four bits per channel, as the page palette is read; each bucket keeps its mean real color.
  const buckets = new Map();
  let total = 0;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] === 0) continue;
    const key = ((px[i] >> 4) << 8) | ((px[i + 1] >> 4) << 4) | (px[i + 2] >> 4);
    let b = buckets.get(key);
    if (!b) buckets.set(key, (b = { n: 0, r: 0, g: 0, b: 0 }));
    b.n++;
    b.r += px[i];
    b.g += px[i + 1];
    b.b += px[i + 2];
    total++;
  }
  const hex = (b) => "#" + [b.r, b.g, b.b].map((v) => Math.round(v / b.n).toString(16).padStart(2, "0")).join("");
  const palette = [...buckets.values()]
    .sort((a, b) => b.n - a.n)
    .slice(0, colors)
    .map((b) => ({ hex: hex(b), share: total > 0 ? b.n / total : 0 }));
  return { width: W, height: H, palette };
}

function imageType(bytes) {
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 12 && bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return null;
}

const inside = (dir, file) => {
  const rel = path.relative(dir, file);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
};

// The image's place: inside the moodboard folder, read for real paths so a link cannot lead out of it.
async function moodboardImage({ target, file, md, cwd }) {
  if (md.moodboard === null) {
    refuse(`${target} is not inside a moodboard folder: LAZULI.md names none under ## Moodboard; only images there are read.`);
  }
  let dir;
  try {
    dir = await fs.realpath(path.resolve(cwd, md.moodboard));
  } catch {
    refuse(`The moodboard folder ${md.moodboard} named under ## Moodboard does not exist.`);
  }
  const real = await fs.realpath(file);
  if (!inside(dir, real)) {
    refuse(`${target} is not inside the moodboard folder ${md.moodboard}; only images there are read.`);
  }
  const bytes = await fs.readFile(real);
  const type = imageType(bytes);
  if (type === null) {
    refuse(`${target} is not a PNG, JPEG or WebP image; only those are read.`);
  }
  return { dir, real, bytes, type };
}

async function measureImage({ bytes, type, browser }) {
  const context = await browser.newContext({ serviceWorkers: "block" });
  try {
    // Nothing in this blank page may fetch anything.
    await context.route("**/*", (route) => route.abort());
    const page = await context.newPage();
    const r = await page.evaluate(readImage, { b64: bytes.toString("base64"), type, side: IMAGE_SIDE, colors: PALETTE_COLORS });
    return numbersAndText({ palette: r.palette, aspect: r.height > 0 ? r.width / r.height : undefined });
  } finally {
    await context.close();
  }
}

// measureReference({ target, name, kind, take, avoid, widths, cwd, browser }) -> { file, key, entry, notes }.
// The JSON (builder's call): a page { name, source, kind, measuredAt, height, widths: { "<w>": reading }, notMeasured }
// (height: the viewport height it was read at),
// an image { name, source, kind, measuredAt, palette, aspect, notMeasured }.
export async function measureReference({ target, name, kind: givenKind = "site", take, avoid, widths: givenWidths, cwd = process.cwd(), browser: givenBrowser } = {}) {
  const widths = givenWidths ?? DEFAULT_WIDTHS;
  const root = path.resolve(cwd);
  if (typeof target !== "string" || target.trim() === "") refuse("measure-reference needs a URL, an HTML file or an image of the moodboard folder.");
  if (typeof name !== "string" || name.trim() === "") refuse("measure-reference needs --name <text>.");
  if (/data:/i.test(name)) refuse('--name cannot hold "data:".');
  if (!KINDS.includes(givenKind)) refuse("--kind must be site or gallery.");
  const label = name.replace(/\s+/g, " ").trim();
  const key = referenceKey(name);
  if (key === "") refuse(`--name "${name}" needs a letter or a digit, so the reference has a file name.`);
  if (!Array.isArray(widths) || widths.length === 0 || widths.some((w) => !(Number.isInteger(w) && w >= 200 && w <= 4000))) {
    refuse("--width needs a comma list of pixel widths, for example --width 1440,390.");
  }
  const takeList = aspects(take, "--take");
  const avoidList = aspects(avoid, "--avoid");
  const md = await readLazuliMd(root);
  if (!md) refuse("No LAZULI.md here. Run lazuli start-project first.");
  // Two names can share one file name (an accent, a sign): the second would replace the first's measurements.
  const measured = `.lazuli/references/${key}.json`;
  const holder = md.references.find((r) => !sameName(r.name, label) && r.measured.replace(/\\/g, "/").replace(/^\.\//, "").toLowerCase() === measured);
  if (holder) refuse(`Reference "${holder.name}" already keeps its measurements in ${measured}; give this reference another --name.`);

  const url = toUrl(target, root);
  let image = null;
  let source = url;
  if (url.startsWith("file:")) {
    const file = fileURLToPath(url);
    if (!existsSync(file)) throw new FileNotFoundError(file);
    const rel = path.relative(root, file);
    source = rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel) ? slash(rel) : file;
    if (!PAGE_FILE.test(file)) {
      if (givenKind === "gallery") refuse("--kind gallery reads a site, not an image.");
      if (givenWidths !== undefined) refuse("--width reads a page at those widths; an image is read once, at its own size.");
      image = await moodboardImage({ target, file, md, cwd: root });
    }
  } else {
    if (/data:/i.test(url)) refuse(`measure-reference does not open ${url}: it could carry an encoded image.`);
    const why = hopReason(url, { start: url, local: isLocalTarget(url) });
    if (why) refuse(`measure-reference does not open ${url}: ${why}.`);
    const gallery = await galleryOf(url);
    if (gallery) refuse(`${url} is a page of ${gallery}; a gallery page itself is never measured. Measure the original site it lists, with --kind gallery.`);
  }

  const browser = givenBrowser ?? (await openBrowser());
  let read;
  try {
    read = image ? await measureImage({ ...image, browser }) : await measurePage({ url, widths: [...new Set(widths)], cwd: root, browser });
  } finally {
    if (!givenBrowser) await browser.close();
  }
  const kind = image ? "moodboard" : givenKind;
  const notMeasured = image ? PAGE_FIELDS.filter((f) => f !== "palette") : read.notMeasured;
  const body = image
    ? { name: label, source, kind, measuredAt: new Date().toISOString(), palette: read.palette ?? [], aspect: read.aspect, notMeasured }
    : { name: label, source, kind, measuredAt: new Date().toISOString(), height: VIEWPORT_HEIGHT, widths: read.widths, notMeasured };
  const file = path.join(root, ".lazuli", "references", `${key}.json`);

  const notes = [];
  // A moodboard inside the project keeps its images out of git: one .gitignore holding *, written once.
  // The moodboard folder is a real path; the project is read the same way, so the line names it from the project.
  const realRoot = image ? await fs.realpath(root) : root;
  const ignore = image && inside(realRoot, image.dir) ? path.join(image.dir, ".gitignore") : null;
  const recorded = await recordReference({
    cwd: root,
    name: label,
    source,
    kind,
    measured,
    ...(takeList !== undefined ? { take: takeList } : {}),
    ...(avoidList !== undefined ? { avoid: avoidList } : {}),
    beforeWrite: async () => {
      await fs.mkdir(path.dirname(file), { recursive: true });
      await writeFileAtomic(file, `${JSON.stringify(numbersAndText(body), null, 2)}\n`);
      if (ignore && !existsSync(ignore)) {
        await fs.writeFile(ignore, "*\n");
        notes.push(`Wrote ${slash(path.relative(realRoot, ignore))} holding *, so git leaves the moodboard images out.`);
      }
    },
  });
  return { file, key, entry: recorded.entry, path: recorded.path, notes: [...notes, ...recorded.notes] };
}
