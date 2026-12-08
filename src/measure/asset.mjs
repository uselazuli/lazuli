import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveTarget } from "../browser.mjs";
import { matchGoals, targetKey } from "../project/match.mjs";
import { flowStopUrl, isLocalTarget } from "../project/tasks.mjs";

// Sampling limit, not a rule cutoff: an asset larger than this is refused instead of read.
export const MAX_ASSET_BYTES = 10 * 1024 * 1024;
// Implementation tolerances of the remote loader, not rule thresholds.
const MAX_HOPS = 5;
const LOAD_TIMEOUT_MS = 30000;
// Safety limit, not a rule cutoff: one run of an asset measurer (or one capture of an SVG) may take this long
// once its context is open. A hostile file can hold the renderer for minutes; past the limit the context is
// closed (which stops what runs in it) and the run fails with a note.
export const ASSET_RUN_CAP_MS = 60000;

// Runs work() and closes context once, when work ends or when it has not finished within ms (the close stops
// what still runs in it); past ms the run fails with a note naming what. The caller does not close context.
export async function withinCap(context, ms, what, work) {
  let timer;
  let closing = null;
  const close = () => (closing ??= context.close().catch(() => {}));
  const cap = new Promise((_, reject) => {
    timer = setTimeout(() => {
      close();
      reject(new Error(`${what} did not finish within ${ms / 1000} s (a safety limit) and was stopped.`));
    }, ms);
  });
  try {
    return await Promise.race([work(), cap]);
  } finally {
    clearTimeout(timer);
    await close();
  }
}

export class AssetInputError extends Error {
  constructor(message) {
    super(message);
    this.name = "AssetInputError";
    this.code = "ASSET_INPUT";
  }
}

const EXT_MESSAGE = (target) => `check-design --asset reads an SVG, PNG or ICO symbol, or an HTML, PNG, JPG or WebP piece: ${target}.`;
const SIZE_MESSAGE = (target) =>
  `check-design --asset ${target} needs the piece size: add "Size: 1200x630" under the goal whose Target is ${target} in LAZULI.md, or pass --size 1200x630.`;
export const SIZE_IGNORED = "--size does not apply to a symbol; it was ignored.";

const EXT_TYPE = {
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".html": "text/html",
  ".htm": "text/html",
};
const TYPE_EXT = {
  "image/svg+xml": ".svg",
  "image/png": ".png",
  "image/x-icon": ".ico",
  "image/vnd.microsoft.icon": ".ico",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "text/html": ".html",
};

// The extension of the URL path (never the query), lowercase with its dot, or "".
function extOf(url) {
  const last = new URL(url).pathname.split("/").pop() ?? "";
  const m = /\.([a-z0-9]+)$/i.exec(last);
  return m ? `.${m[1].toLowerCase()}` : "";
}

// Kind by extension: an SVG is a symbol; a PNG or ICO is a piece with sizes, else a symbol; an HTML file is a
// piece; a JPG or WebP is a raster piece. A piece needs sizes. explicit: the sizes came from --size.
function build({ target, url, ext, sizes, explicit }) {
  const base = { target, url, ext };
  if (ext === ".svg") {
    return { ...base, kind: "symbol", raster: false, sizes: null, notes: explicit ? [SIZE_IGNORED] : [] };
  }
  if (ext === ".png" || ext === ".ico") {
    return sizes ? { ...base, kind: "piece", raster: true, sizes, notes: [] } : { ...base, kind: "symbol", raster: true, sizes: null, notes: [] };
  }
  const piece = { ".html": false, ".htm": false, ".jpg": true, ".jpeg": true, ".webp": true };
  if (Object.hasOwn(piece, ext)) {
    if (!sizes) throw new AssetInputError(SIZE_MESSAGE(target));
    return { ...base, kind: "piece", raster: piece[ext], sizes, notes: [] };
  }
  throw new AssetInputError(EXT_MESSAGE(target));
}

// Resolves an asset target before any browser starts: a missing local file throws FileNotFoundError. sizes
// (from --size) win over the Size of the goal whose Target is this asset. A web URL whose path has no known
// extension resolves with kind null; assetOfType decides once its bytes are loaded.
export function resolveAsset({ target, sizes = null, cwd = process.cwd(), md = null }) {
  const url = resolveTarget(target, cwd);
  const ext = extOf(url);
  const goalSizes = matchGoals(md, target, cwd).find((g) => Array.isArray(g.size) && g.size.length > 0)?.size ?? null;
  const given = sizes ?? goalSizes;
  if (/^https?:/i.test(url) && !Object.hasOwn(EXT_TYPE, ext)) {
    return { target, url, ext: null, kind: null, raster: null, sizes: given, notes: [] };
  }
  return build({ target, url, ext, sizes: given, explicit: sizes !== null });
}

// Decides the kind of an asset from the content type of its loaded bytes (a URL with no known extension).
export function assetOfType(asset, type, { sizes = null } = {}) {
  const ext = TYPE_EXT[String(type ?? "").split(";")[0].trim().toLowerCase()];
  if (!ext) throw new AssetInputError(EXT_MESSAGE(asset.target));
  return build({ target: asset.target, url: asset.url, ext, sizes: sizes ?? asset.sizes, explicit: sizes !== null });
}

export function assetDir(cwd, target) {
  return path.join(cwd, ".lazuli", "assets", targetKey(target, cwd));
}

// A loopback or private address, judged by the host name as written (a public name that resolves to a
// private address is not caught).
export function privateHost(hostname) {
  const h = String(hostname).replace(/^\[|\]$/g, "").toLowerCase();
  if (h === "localhost" || h.endsWith(".localhost")) return true;
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  }
  if (h.includes(":")) return h === "::" || h === "::1" || /^f[cd]/.test(h) || /^fe[89ab]/.test(h) || h.startsWith("::ffff:");
  return false;
}

// Why a redirect from one URL to the next is refused, or null when it may be followed: a scheme other than
// http or https, a public host sending to a loopback or private address, or a checkout or payment page.
export function hopRefusal(from, to) {
  let next;
  try {
    next = new URL(to, from);
  } catch {
    return `it redirects to ${to}, which is not an address`;
  }
  if (next.protocol !== "http:" && next.protocol !== "https:") {
    return `it redirects to ${next.href}, which is not an http or https address`;
  }
  if (!privateHost(new URL(from).hostname) && privateHost(next.hostname)) {
    return `it redirects from a public host to the private address ${next.href}`;
  }
  if (!isLocalTarget(next.href) && flowStopUrl(next.href)) {
    return `it redirects to a checkout or payment page, ${next.href}`;
  }
  return null;
}

const tooLarge = (url) => new AssetInputError(`Asset is larger than the ${MAX_ASSET_BYTES / 1024 / 1024} MB limit: ${url}.`);
const cannotLoad = (url, reason) => new AssetInputError(`Asset could not be loaded: ${url}: ${String(reason).replace(/\.$/, "")}.`);

// The asset's bytes and content type. A local file is read from disk; a URL is fetched with the request API
// of a fresh context (never opened as a document, so nothing in it runs or fetches), redirects followed by
// hand. Each GET asks for the first MAX_ASSET_BYTES + 1 bytes with a Range header. The request API reads the
// whole body before it resolves: content-length refuses a large asset before its bytes are handed over, the
// 30 s timeout bounds a body without one, and the length is checked again.
export async function loadAssetBytes(asset, browser) {
  if (asset.url.startsWith("file:")) {
    const file = fileURLToPath(asset.url);
    if ((await fs.stat(file)).size > MAX_ASSET_BYTES) throw tooLarge(asset.url);
    return { bytes: await fs.readFile(file), type: EXT_TYPE[asset.ext ?? extOf(asset.url)] ?? "" };
  }
  const context = await browser.newContext();
  try {
    let current = asset.url;
    for (let hop = 0; ; hop++) {
      let response;
      try {
        // The range is inclusive: a server that honors it sends at most MAX_ASSET_BYTES + 1 bytes, so a larger
        // file is still refused below. A server may ignore it and send the whole file first.
        response = await context.request.get(current, {
          maxRedirects: 0,
          timeout: LOAD_TIMEOUT_MS,
          failOnStatusCode: false,
          headers: { Range: `bytes=0-${MAX_ASSET_BYTES}` },
        });
      } catch (err) {
        throw cannotLoad(asset.url, String(err?.message ?? err).split("\n")[0]);
      }
      const status = response.status();
      const location = response.headers().location;
      if (status >= 300 && status < 400 && location) {
        if (hop >= MAX_HOPS) throw cannotLoad(asset.url, `it redirects more than ${MAX_HOPS} times`);
        const refused = hopRefusal(current, location);
        if (refused) throw cannotLoad(asset.url, refused);
        current = new URL(location, current).href;
        continue;
      }
      if (status < 200 || status > 299) throw new AssetInputError(`Asset could not be loaded: ${asset.url} (status ${status}).`);
      const length = Number(response.headers()["content-length"]);
      if (Number.isFinite(length) && length > MAX_ASSET_BYTES) throw tooLarge(asset.url);
      const bytes = await response.body();
      if (bytes.length > MAX_ASSET_BYTES) throw tooLarge(asset.url);
      return { bytes, type: response.headers()["content-type"] ?? "" };
    }
  } finally {
    await context.close().catch(() => {});
  }
}
