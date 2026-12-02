import { access, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { DEFAULT_KIT, defaultTarget, installsFile as recordFile, listAgents, listSkills, readInstalls, resolveAgentsTarget } from "./install.mjs";

// Read only: doctor reads files and starts the browser once to find its path, makes no network call and writes no
// file. src/browser.mjs is imported only after playwright-core loads, since it imports playwright-core itself.

// "22.23.4" against ">=22.1": true, false, or null when the range is not a plain >= range.
export function meetsEngine(version, range) {
  const want = /^>=\s*(\d+)(?:\.(\d+))?(?:\.(\d+))?$/.exec(String(range ?? "").trim());
  const have = /^v?(\d+)\.(\d+)\.(\d+)/.exec(String(version));
  if (!want || !have) return null;
  for (let i = 1; i <= 3; i++) {
    const h = Number(have[i]);
    const w = Number(want[i] ?? 0);
    if (h !== w) return h > w;
  }
  return true;
}

// The executable at the start of a Chromium command line, quoted or not ("/Applications/Google Chrome.app/..." has spaces).
export function executableOf(commandLine) {
  const line = String(commandLine ?? "").trim();
  if (line.startsWith('"')) return line.slice(1, line.indexOf('"', 1) === -1 ? undefined : line.indexOf('"', 1));
  const flag = line.indexOf(" --");
  return flag === -1 ? line : line.slice(0, flag);
}

const exists = (p) => access(p).then(() => true, () => false);

async function nodeCheck(kitRoot, nodeVersion) {
  const range = JSON.parse(await readFile(join(kitRoot, "package.json"), "utf8")).engines?.node;
  const meets = meetsEngine(nodeVersion, range);
  const minimum = range?.replace(/^>=\s*/, "");
  return {
    name: "node",
    required: true,
    ok: meets !== false,
    detail: meets === null ? `Node ${nodeVersion} (the kit's Node range ${range} could not be read)` : `Node ${nodeVersion} (the kit needs ${range})`,
    fix: `Install Node ${minimum} or newer (nodejs.org), then run lazuli doctor again.`,
  };
}

async function playwrightCheck(loadPlaywright) {
  try {
    await loadPlaywright();
    let version = "";
    try {
      version = ` ${createRequire(import.meta.url)("playwright-core/package.json").version}`;
    } catch {
      // the version is only shown
    }
    return { name: "playwright-core", required: true, ok: true, detail: `playwright-core${version} loads` };
  } catch (err) {
    return {
      name: "playwright-core",
      required: true,
      ok: false,
      detail: `playwright-core does not load: ${String(err?.message ?? err).split(/\r?\n/)[0]}`,
      fix: "Install the kit again: npm i -g @uselazuli/cli (from a checkout: npm ci).",
    };
  }
}

async function browserCheck(playwrightOk, launch) {
  const fix = "Install Google Chrome or Microsoft Edge, then run lazuli doctor again.";
  if (!playwrightOk) {
    return { name: "browser", required: true, ok: false, detail: "Chrome or Edge was not looked for: playwright-core does not load", fix: "Fix playwright-core first (see above)." };
  }
  const { openBrowser } = await import("../browser.mjs");
  let browser;
  try {
    browser = await openBrowser(launch ? { launch } : {});
  } catch (err) {
    if (err?.code === "BROWSER_NOT_FOUND") return { name: "browser", required: true, ok: false, detail: "No Chrome or Edge found", fix };
    return { name: "browser", required: true, ok: false, detail: `Chrome or Edge did not start: ${String(err?.message ?? err).split(/\r?\n/)[0]}`, fix };
  }
  try {
    const version = browser.version();
    let path = null;
    try {
      const session = await browser.newBrowserCDPSession();
      path = executableOf((await session.send("SystemInfo.getInfo")).commandLine) || null;
    } catch {
      // the path is only shown; the browser started
    }
    return { name: "browser", required: true, ok: true, detail: path ? `Chrome or Edge ${version} at ${path}` : `Chrome or Edge ${version} (its path could not be read)`, path };
  } finally {
    await browser.close().catch(() => {});
  }
}

// The kit's skills and agents found in one skills folder and one agents folder: what is missing, and the lines
// that say so.
async function folderInstall(skills, agents, target, agentsDir) {
  const missingSkills = [];
  for (const s of skills) if (!(await exists(join(target, s, "SKILL.md")))) missingSkills.push(s);
  const missingAgents = [];
  for (const a of agents) if (!(await exists(join(agentsDir, a)))) missingAgents.push(a);
  const parts = [];
  if (missingSkills.length > 0) parts.push(`${missingSkills.length} of ${skills.length} skills missing in ${target}`);
  if (missingAgents.length > 0) parts.push(`${missingAgents.length} of ${agents.length} agents missing in ${agentsDir}`);
  return { ok: parts.length === 0, parts, missing: [...missingSkills, ...missingAgents] };
}

const samePath = (a, b) => {
  const n = (p) => (process.platform === "win32" ? resolve(p).toLowerCase() : resolve(p));
  return n(a) === n(b);
};

// Claude Code's own list of installed plugins ({ plugins: { "<name>@<marketplace>": [{ installPath, ... }] } }),
// read only: true when one entry's installPath is the kit root, false when none is, null when it cannot be read.
async function listedAsPlugin(pluginsFile, kitRoot) {
  try {
    const { plugins } = JSON.parse(await readFile(pluginsFile, "utf8"));
    if (plugins === null || typeof plugins !== "object") return null;
    return Object.values(plugins).some((list) => Array.isArray(list) && list.some((e) => typeof e?.installPath === "string" && samePath(e.installPath, kitRoot)));
  } catch {
    return null;
  }
}

// Looks, in order, at every install recorded by lazuli install, the default folder, and the kit as a Claude Code
// plugin. A folder is named only when it was recorded, is the default, or is listed by Claude Code.
async function installCheck(kitRoot, target, installsFile, pluginsFile) {
  const skills = await listSkills(kitRoot);
  const agents = await listAgents(kitRoot);
  const fixes = ["Run lazuli install (it copies the skills to ~/.claude/skills and the agents to ~/.claude/agents)."];
  const arg = (p) => (/\s/.test(p) ? `"${p}"` : p);
  const installed = (found, detail) => ({ name: "install", required: true, ok: true, detail, found, missing: [] });
  const notFound = [];

  const record = await readInstalls(installsFile);
  if (record.error) notFound.push(`the install record ${installsFile} could not be read`);
  else if (record.entries.length === 0) notFound.push(record.dropped > 0 ? `the install record ${installsFile} holds no readable entry` : `no install recorded in ${installsFile}`);
  for (const e of record.entries ?? []) {
    const r = await folderInstall(skills, agents, e.target, e.agentsDir);
    const how = `found in ${installsFile}, recorded by lazuli install`;
    if (r.ok) return installed({ how: "recorded", target: e.target, agentsDir: e.agentsDir }, `Installed for Claude Code: ${skills.length} skills in ${e.target}, ${agents.length} agents in ${e.agentsDir} (${how})`);
    notFound.push(`recorded in ${installsFile}: ${r.parts.join(", ")}`);
    // An install made with --target (or --agents-target) is repaired with the same options.
    if (!samePath(e.target, target)) {
      const agentsOption = samePath(e.agentsDir, resolveAgentsTarget({ target: e.target }).dir) ? "" : ` --agents-target ${arg(e.agentsDir)}`;
      fixes.push(`For the install recorded in ${e.target}, run lazuli install --target ${arg(e.target)}${agentsOption}.`);
    }
  }

  const agentsDir = resolveAgentsTarget({ target }).dir;
  const atDefault = await folderInstall(skills, agents, target, agentsDir);
  if (atDefault.ok) return installed({ how: "default", target, agentsDir }, `Installed for Claude Code: ${skills.length} skills in ${target}, ${agents.length} agents in ${agentsDir} (found in the default folder)`);
  if (!(record.entries ?? []).some((e) => samePath(e.target, target) && samePath(e.agentsDir, agentsDir))) notFound.push(...atDefault.parts);

  if (await exists(join(kitRoot, ".claude-plugin", "plugin.json"))) {
    const listed = await listedAsPlugin(pluginsFile, kitRoot);
    const root = resolve(kitRoot);
    if (listed) return installed({ how: "plugin", target: root }, `Installed for Claude Code as a plugin: ${skills.length} skills and ${agents.length} agents in ${root} (listed by Claude Code in ${pluginsFile})`);
    notFound.push(listed === null ? `Claude Code's plugin list ${pluginsFile} could not be read` : `the kit is not listed as a plugin in ${pluginsFile}`);
  }

  return { name: "install", required: true, ok: false, detail: `Not installed for Claude Code: ${notFound.join("; ")}`, missing: atDefault.missing, fix: fixes.join(" ") };
}

async function projectCheck(cwd) {
  const file = join(cwd, "LAZULI.md");
  const found = await exists(file);
  return {
    name: "LAZULI.md",
    required: false,
    ok: true,
    detail: found ? `LAZULI.md found in ${cwd}` : `No LAZULI.md in ${cwd}; run lazuli start-project in your project folder to create one`,
  };
}

// Every check, in the order shown. ok is false when a required check is missing.
export async function doctor({
  cwd = process.cwd(),
  kitRoot = DEFAULT_KIT,
  target = defaultTarget(),
  installsFile = recordFile(),
  pluginsFile = join(homedir(), ".claude", "plugins", "installed_plugins.json"),
  nodeVersion = process.versions.node,
  loadPlaywright = () => import("playwright-core"),
  launch,
} = {}) {
  const node = await nodeCheck(kitRoot, nodeVersion);
  const playwright = await playwrightCheck(loadPlaywright);
  const browser = await browserCheck(playwright.ok, launch);
  const checks = [node, playwright, browser, await installCheck(kitRoot, target, installsFile, pluginsFile), await projectCheck(cwd)];
  for (const c of checks) if (c.ok) delete c.fix;
  return { ok: checks.every((c) => c.ok || !c.required), checks };
}

export function formatDoctor({ ok, checks }) {
  const lines = ["Lazuli doctor"];
  for (const c of checks) {
    const status = !c.required ? "info" : c.ok ? "ok" : "missing";
    lines.push(`  ${status.padEnd(9)}${c.detail}`);
    if (c.fix) lines.push(`  ${"".padEnd(9)}Fix: ${c.fix}`);
  }
  const missing = checks.filter((c) => c.required && !c.ok).length;
  lines.push(ok ? "Everything the kit needs is in place." : `${missing} required ${missing === 1 ? "item is" : "items are"} missing; fix ${missing === 1 ? "it" : "them"} and run lazuli doctor again.`);
  return lines.join("\n");
}
