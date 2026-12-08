// The options app: a small server on 127.0.0.1 that shows the frames render-options (kind "options") or capture
// (kind "review") made, waits for the person's decision, stores it beside the frames and in LAZULI.md, and prints it
// on stdout. node:http only.
// Bound to 127.0.0.1 on a port the system picks, a random token in every path, Host and Origin checked, a strict
// Content-Security-Policy, every other route 404 and the POST body capped. When it cannot serve or open the page, the
// person gets what the command wrote before (the static index.html of the options, or the capture pictures), and
// stdout says {"mode":"static"}.
import crypto from "node:crypto";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isOptionsGoal, readLazuliMd } from "../project/lazuli-md.mjs";
import { matchGoals } from "../project/match.mjs";
import { writeDecision } from "../project/log.mjs";
import { writeFileAtomic } from "../project/records.mjs";
import { DECISION_VERSION, FRAME_WIDTHS, KINDS, decisionEntries, decisionStamp, validateDecision } from "./decision.mjs";
import { openInBrowser, openerCommand } from "./open.mjs";

export const PAGE_DIR = fileURLToPath(new URL("./page/", import.meta.url));
// The largest decision body taken, the point past which a body is no longer read, and the default wait; operational
// bounds, not rule numbers.
export const MAX_BODY_BYTES = 1024 * 1024;
const HARD_BODY_BYTES = 8 * MAX_BODY_BYTES;
export const DEFAULT_TIMEOUT_MINUTES = 30;
// The longest wait: setTimeout holds at most 2^31 - 1 ms, and a longer delay fires at once. A bound of Node, not tuned.
export const MAX_TIMEOUT_MS = 2 ** 31 - 1;
export const MAX_TIMEOUT_MINUTES = Math.floor(MAX_TIMEOUT_MS / 60000);
export const TIMEOUT_TOO_LONG = `--timeout takes at most ${MAX_TIMEOUT_MINUTES} minutes, the longest wait a Node timer can hold.`;
// The Goal field of the entries a decision writes, by kind (LAZULI.md asks each decision for the goal it serves).
export const DECISION_GOALS = { options: "choose among the options", review: "review the page" };

const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8" };
const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

// Ctrl+C while waiting aborts the wait (exit 3, nothing written); the returned function removes the handler.
export function abortOnSigint(aborter) {
  const handler = () => aborter.abort();
  process.on("SIGINT", handler);
  return () => process.off("SIGINT", handler);
}

// A path as the decision and its entries print it: relative to the project with forward slashes, or the base name
// when it lies outside, so no local folder ends up in a file that is sent on.
function shown(file, cwd) {
  const rel = path.relative(cwd, file);
  return rel === "" || rel.startsWith("..") || path.isAbsolute(rel) ? path.basename(file) : rel.split(path.sep).join("/");
}

// What the page reads at data.json, built from the options (options.json) or the capture (capture.json) of the folder:
// each entry's frames at the three frame widths, with paths relative to the page (frames/<path in the folder>), and
// its sections. frames maps each served path to its file; a path that leaves the folder is not served.
async function loadSource(folder, kind, cwd) {
  const isReview = kind === "review";
  const stored = JSON.parse(await fs.readFile(path.join(folder, isReview ? "capture.json" : "options.json"), "utf8"));
  const entries = isReview ? [{ file: stored.target, frames: stored.frames, sections: [] }] : (stored.options ?? []);
  const frames = new Map();
  const served = (rel) => {
    if (typeof rel !== "string") return null;
    const segments = rel.split(/[\\/]/);
    if (!segments.every((s) => SEGMENT.test(s))) return null;
    const key = segments.join("/");
    frames.set(key, path.join(folder, ...segments));
    return `frames/${key}`;
  };
  const widths = FRAME_WIDTHS.filter((w) => entries.some((o) => o.frames?.[String(w)]));
  const options = entries.map((o) => ({
    file: o.file,
    frames: Object.fromEntries(widths.filter((w) => o.frames?.[String(w)]).map((w) => [String(w), { ...o.frames[String(w)], light: served(o.frames[String(w)].light), dark: served(o.frames[String(w)].dark) }])),
    sections: o.sections ?? [],
  }));
  return { options, widths, frames, target: isReview ? stored.target : null };
}

// The goal the entries name: for options, the options goal of LAZULI.md that covers the folder's files, else the
// folder name; for a review, the first goal of the page, else the page as written. Either fallback comes with a note.
async function pieceOf(folder, files, kind, target, cwd) {
  const md = await readLazuliMd(cwd);
  if (kind === "review") {
    const goal = md ? matchGoals(md, target, cwd)[0] : undefined;
    if (goal) return { piece: goal.piece, note: null };
    return { piece: target, note: md ? `No goal in LAZULI.md covers ${target}; the entries name the page ${target} as the piece.` : null };
  }
  const goal = md ? files.flatMap((f) => matchGoals(md, path.join(folder, f), cwd)).find(isOptionsGoal) : undefined;
  const name = path.basename(folder);
  if (goal) return { piece: goal.piece, note: null };
  return { piece: name, note: md ? `No options goal in LAZULI.md covers ${shown(folder, cwd)}; the entries name the folder ${name} as the piece.` : null };
}

// Appends the entries of a decision under ## Decisions; returns a note line when there is nothing to write into.
async function logDecision(decision, decisionFile, cwd) {
  const measure = shown(decisionFile, cwd);
  for (const name of ["LAZULI.md", "lazuli.md"]) {
    const file = path.join(cwd, name);
    let text;
    try {
      text = await fs.readFile(file, "utf8");
    } catch (err) {
      if (err?.code === "ENOENT") continue;
      throw err;
    }
    let next = text;
    for (const entry of decisionEntries(decision)) next = writeDecision(next, { decision: entry.decision, piece: decision.piece, goal: DECISION_GOALS[decision.kind], rule: "none", measure });
    if (next !== text) await writeFileAtomic(file, next);
    return null;
  }
  return `No LAZULI.md here; the decision is only in ${measure}.`;
}

function send(res, status, body, type = "text/plain; charset=utf-8") {
  res.writeHead(status, { "Content-Type": type, "Content-Security-Policy": CSP, "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Cache-Control": "no-store" });
  res.end(body);
}

// Refuses a body too large: the connection closes once the answer is sent, so the rest is never read.
function tooLarge(req, res) {
  res.setHeader("Connection", "close");
  res.on("finish", () => req.destroy());
  send(res, 413, "The decision is larger than the server takes.");
}

// Serves the frames of a folder (render-options --wait: the options folder, kind "options"; capture --wait: the
// capture folder, kind "review") and waits. Resolves with { code, mode, decision, decisionFile }: code 0 and the
// decision once it is stored, code 0 and mode "static" on fallback, code 3 on timeout, abort or a server error with
// nothing written. stdout gets only the decision JSON (or {"mode":"static"}); notes and the address go to stderr.
// opener(url) resolves true when the page was opened; tests inject it so no browser is ever started.
export async function serveOptions({
  folder,
  cwd = process.cwd(),
  kind = "options",
  timeoutMs = DEFAULT_TIMEOUT_MINUTES * 60 * 1000,
  open = true,
  opener,
  platform = process.platform,
  env = process.env,
  port = 0,
  signal,
  stdout = (s) => process.stdout.write(s),
  stderr = (s) => process.stderr.write(s),
  now = () => new Date(),
}) {
  if (!KINDS.includes(kind)) throw new RangeError(`kind must be ${KINDS.join(" or ")}.`);
  if (!(timeoutMs > 0) || timeoutMs > MAX_TIMEOUT_MS) throw new RangeError(TIMEOUT_TOO_LONG);
  folder = path.resolve(cwd, folder);
  const fallback = (why) => {
    const where = kind === "review" ? `The capture pictures are in ${folder}` : `The static page with every option is ${path.join(folder, "index.html")}`;
    stderr(`${why} ${where}\n`);
    stdout(`${JSON.stringify({ mode: "static" })}\n`);
    return { code: 0, mode: "static", decision: null, decisionFile: null };
  };
  if (open && openerCommand("http://127.0.0.1/", { platform, env }) === null) return fallback("There is no display to open the options app on.");

  const { options, widths, frames, target } = await loadSource(folder, kind, cwd);
  const files = options.map((o) => o.file);
  const sections = Object.fromEntries(options.map((o) => [o.file, o.sections]));
  const { piece, note } = await pieceOf(folder, files, kind, target, cwd);
  const data = { version: DECISION_VERSION, kind, folder: shown(folder, cwd), piece, widths, options };
  const token = crypto.randomBytes(16).toString("hex");
  const server = http.createServer();
  let finish;
  const finished = new Promise((resolve) => {
    finish = resolve;
  });
  // deciding: a valid decision is being stored. ended: the timer, Ctrl+C or a server error came meanwhile; if the
  // store then fails, the wait ends with code 3 instead of waiting for a send that can no longer come.
  let deciding = false;
  let ended = null;
  let bound = 0;
  const stop = (line) => {
    if (deciding) {
      ended ??= line;
      return;
    }
    stderr(`${line}\n`);
    finish({ code: 3, mode: "app", decision: null, decisionFile: null });
  };

  const close = () =>
    new Promise((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections?.();
    });

  async function onDecision(req, res) {
    const type = String(req.headers["content-type"] ?? "");
    if (!/^application\/json\b/i.test(type)) return send(res, 415, "The decision must be sent as application/json.");
    if (Number(req.headers["content-length"]) > MAX_BODY_BYTES) return tooLarge(req, res);
    // A sent body past the cap is read on to the hard bound and dropped, so the answer reaches the page.
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size <= MAX_BODY_BYTES) chunks.push(chunk);
      if (size > HARD_BODY_BYTES) break;
    }
    if (size > MAX_BODY_BYTES) return tooLarge(req, res);
    let body;
    try {
      body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      return send(res, 400, JSON.stringify({ problems: ["The body is not JSON."] }), TYPES[".json"]);
    }
    const problems = validateDecision(body, { files, sections, kind });
    if (problems.length > 0) return send(res, 400, JSON.stringify({ problems }), TYPES[".json"]);
    if (deciding) return send(res, 409, "A decision was already sent.");
    deciding = true;
    const sentAt = now().toISOString();
    const decision = { version: body.version, kind, folder: data.folder, piece, sentAt, outcome: body.outcome, pick: body.pick, combine: body.combine, options: body.options, compared: body.compared, events: body.events };
    const decisionFile = path.join(folder, `decision-${decisionStamp(sentAt)}.json`);
    try {
      await fs.writeFile(decisionFile, `${JSON.stringify(decision, null, 2)}\n`);
    } catch (err) {
      deciding = false;
      send(res, 500, `The decision could not be stored: ${err?.message ?? err}`);
      if (ended) stop(ended);
      return;
    }
    try {
      const missing = await logDecision(decision, decisionFile, cwd);
      if (missing) stderr(`${missing}\n`);
    } catch (err) {
      stderr(`The decision was not added to LAZULI.md: ${err?.message ?? err}\n`);
    }
    send(res, 200, JSON.stringify({ stored: shown(decisionFile, cwd) }), TYPES[".json"]);
    stdout(`${JSON.stringify(decision)}\n`);
    finish({ code: 0, mode: "app", decision, decisionFile });
  }

  async function onFile(res, segments, method) {
    let file;
    if (segments.length === 1 && segments[0] === "") file = path.join(PAGE_DIR, "index.html");
    else if (segments.length === 1 && segments[0] === "data.json") return send(res, 200, method === "HEAD" ? "" : JSON.stringify(data), TYPES[".json"]);
    else if (segments[0] === "frames") file = frames.get(segments.slice(1).join("/"));
    else if (segments.every((s) => SEGMENT.test(s))) file = path.join(PAGE_DIR, ...segments);
    const type = file && TYPES[path.extname(file).toLowerCase()];
    if (!type) return send(res, 404, "Not found.");
    try {
      const body = await fs.readFile(file);
      return send(res, 200, method === "HEAD" ? "" : body, type);
    } catch {
      return send(res, 404, "Not found.");
    }
  }

  server.on("request", (req, res) => {
    const origin = `http://127.0.0.1:${bound}`;
    if (req.headers.host !== `127.0.0.1:${bound}` || (req.headers.origin !== undefined && req.headers.origin !== origin)) return send(res, 403, "Forbidden.");
    const raw = String(req.url ?? "").split(/[?#]/)[0];
    if (!raw.startsWith(`/${token}/`)) return send(res, 403, "Forbidden.");
    let segments;
    try {
      segments = raw.slice(token.length + 2).split("/").map(decodeURIComponent);
    } catch {
      return send(res, 404, "Not found.");
    }
    if (segments.some((s) => s.includes("/") || s.includes("\\") || s === ".." || s === ".")) return send(res, 404, "Not found.");
    const route = segments.join("/");
    const fail = (err) => {
      if (!res.headersSent) send(res, 500, `The server failed: ${err?.message ?? err}`);
    };
    if (req.method === "POST" && route === "decision") return onDecision(req, res).catch(fail);
    if (req.method === "GET" || req.method === "HEAD") return onFile(res, segments, req.method).catch(fail);
    return send(res, 404, "Not found.");
  });

  try {
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, "127.0.0.1", () => {
        server.off("error", reject);
        resolve();
      });
    });
  } catch (err) {
    return fallback(`The options app could not listen on 127.0.0.1 (${err?.code ?? err?.message ?? err}).`);
  }
  // An error once the server listens ends the wait instead of stopping the process with a stack.
  server.on("error", (err) => stop(`The options app stopped: ${err?.message ?? err}`));
  bound = server.address().port;
  const url = `http://127.0.0.1:${bound}/${token}/`;
  if (note) stderr(`${note}\n`);
  stderr(`Options app: ${url}\n`);
  if (open) {
    let opened = false;
    try {
      opened = await (opener ?? ((u) => openInBrowser(u, { platform, env })))(url);
    } catch {
      opened = false;
    }
    if (!opened) {
      await close();
      return fallback("The options app could not be opened in a browser.");
    }
  }

  const minutes = Math.round((timeoutMs / 60000) * 100) / 100;
  const timer = setTimeout(() => stop(`No decision was sent within ${minutes} ${minutes === 1 ? "minute" : "minutes"}; the options app closed.`), timeoutMs);
  const onAbort = () => stop("The options app was stopped before a decision was sent.");
  if (signal?.aborted) onAbort();
  else signal?.addEventListener("abort", onAbort, { once: true });
  const result = await finished;
  clearTimeout(timer);
  signal?.removeEventListener("abort", onAbort);
  await close();
  return { ...result, url };
}
