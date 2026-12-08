import { cp, lstat, mkdir, readdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join, relative, resolve, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";

export const DEFAULT_KIT = resolve(fileURLToPath(new URL("../../", import.meta.url)));

// A kit run through npx lives in the npm cache, which npm can clear at any time.
export function isEphemeralKit(kitRoot) {
  return resolve(kitRoot).split(/[\\/]/).includes("_npx");
}

export function defaultTarget() {
  return join(homedir(), ".claude", "skills");
}

// Where install records each folder it installed into, so doctor can find an install made with --target.
// LAZULI_HOME, when set, takes the place of ~/.lazuli.
export function installsFile() {
  return join(process.env.LAZULI_HOME || join(homedir(), ".lazuli"), "installs.json");
}

// The recorded installs: { entries, dropped } (none when the file does not exist; dropped counts entries without a
// readable target and agents folder), or { error } when it cannot be read.
export async function readInstalls(file = installsFile()) {
  let text;
  try {
    text = await readFile(file, "utf8");
  } catch (err) {
    return err?.code === "ENOENT" ? { entries: [], dropped: 0 } : { error: true };
  }
  try {
    const list = JSON.parse(text);
    if (!Array.isArray(list)) return { error: true };
    const entries = list.filter((e) => typeof e?.target === "string" && typeof e?.agentsDir === "string");
    return { entries, dropped: list.length - entries.length };
  } catch {
    return { error: true };
  }
}

// One entry per target, updated in place. A record that cannot be read is started again: it holds only
// what install wrote, and the folders it named still hold their copies.
async function recordInstall({ target, agentsDir, kit }) {
  const file = installsFile();
  const { entries = [] } = await readInstalls(file);
  const same = (e) => norm(resolve(e.target)) === norm(target);
  const entry = { target, agentsDir, kit, at: new Date().toISOString() };
  const at = entries.findIndex(same);
  const next = at === -1 ? [...entries, entry] : entries.map((e, i) => (i === at ? entry : e)).filter((e, i) => i === at || !same(e));
  await mkdir(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  try {
    await rename(tmp, file);
  } catch (err) {
    await rm(tmp, { force: true }).catch(() => {});
    throw err;
  }
}

// Real path of the nearest existing ancestor, plus the part that does not exist yet.
async function realOrNearest(p) {
  let cur = resolve(p);
  const rest = [];
  for (;;) {
    try {
      return join(await realpath(cur), ...rest);
    } catch {
      const up = dirname(cur);
      if (up === cur) return resolve(p);
      rest.unshift(cur.slice(up.length).replace(/^[\\/]/, ""));
      cur = up;
    }
  }
}

const norm = (p) => (process.platform === "win32" ? p.toLowerCase() : p);
const isInside = (child, parent) => {
  const rel = relative(norm(parent), norm(child));
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
};

async function isLink(p) {
  try {
    return (await lstat(p)).isSymbolicLink(); // junctions report as links on Windows
  } catch {
    return false;
  }
}

// Deleting through a symlink or junction would delete its target, and a target inside
// the kit would delete the kit's own skills. Refuse both before anything is touched.
async function guard(target, kit, destinations) {
  if (await isLink(target)) throw new Error(`Refusing to install into ${target}: it is a symlink or junction.`);
  const kitReal = await realOrNearest(kit);
  if (isInside(await realOrNearest(target), kitReal)) {
    throw new Error(`Refusing to install into ${target}: it is inside the Lazuli kit (${kit}).`);
  }
  // A destination that is, or contains, the kit would be deleted before it is copied from.
  for (const dest of destinations) {
    if (isInside(kitReal, await realOrNearest(dest))) {
      throw new Error(`Refusing to install into ${target}: ${dest} is or contains the Lazuli kit (${kit}).`);
    }
  }
}

async function replace(src, dest) {
  if (await isLink(dest)) throw new Error(`Refusing to replace ${dest}: it is a symlink or junction.`);
  await rm(dest, { recursive: true, force: true });
  await cp(src, dest, { recursive: true });
}

// Agents go beside a skills folder (~/.claude/skills gives ~/.claude/agents). For any other target they stay
// inside the folder the person named, and the caller says where to move them.
export function resolveAgentsTarget({ target, agentsTarget }) {
  if (agentsTarget) return { dir: resolve(agentsTarget), beside: true };
  if (basename(resolve(target)) === "skills") return { dir: join(dirname(resolve(target)), "agents"), beside: true };
  return { dir: join(target, "lazuli", "agents"), beside: false };
}

export async function listAgents(kit) {
  try {
    return (await readdir(join(kit, "agents"), { withFileTypes: true })).filter((e) => e.isFile() && /^lazuli-.*\.md$/.test(e.name)).map((e) => e.name);
  } catch {
    return [];
  }
}

// The skill folders the kit ships, by name.
export async function listSkills(kit) {
  return (await readdir(join(kit, "skills"), { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name);
}

export async function install({ target = defaultTarget(), kitRoot = DEFAULT_KIT, agentsTarget } = {}) {
  const KIT = resolve(kitRoot);
  if (isEphemeralKit(KIT)) {
    const err = new Error("Lazuli is running from the npx cache, which npm can clear at any time. Install it for good first: npm i -g @uselazuli/cli, then run lazuli install.");
    err.code = "INSTALL_EPHEMERAL";
    throw err;
  }
  const agentFiles = await listAgents(KIT);
  const agents = resolveAgentsTarget({ target, agentsTarget });
  const skillsDir = join(KIT, "skills");
  const entries = await listSkills(KIT);
  await guard(target, KIT, [
    ...entries.map((name) => join(target, name)),
    join(target, "lazuli", "rules"),
    join(target, "lazuli", "templates"),
    join(target, "lazuli", "components"),
    join(target, "lazuli", "policy"),
  ]);
  if (agentFiles.length > 0) {
    await guard(agents.dir, KIT, agentFiles.map((f) => join(agents.dir, f)));
  }
  await mkdir(target, { recursive: true });
  const installed = [];
  for (const name of entries) {
    const dest = join(target, name);
    await replace(join(skillsDir, name), dest);
    installed.push(dest);
  }
  // Written after the skills loop, which replaces <target>/lazuli.
  const rulesDest = join(target, "lazuli", "rules");
  await replace(join(KIT, "rules"), rulesDest);
  installed.push(rulesDest);
  const templatesDest = join(target, "lazuli", "templates");
  await replace(join(KIT, "templates"), templatesDest);
  installed.push(templatesDest);
  const componentsDest = join(target, "lazuli", "components");
  await replace(join(KIT, "components"), componentsDest);
  installed.push(componentsDest);
  const policyDest = join(target, "lazuli", "policy");
  await replace(join(KIT, "policy"), policyDest);
  installed.push(policyDest);
  // The router skill reads this to run `node "<KIT_PATH>/bin/lazuli.mjs" <command>`.
  const kitFile = join(target, "lazuli", "KIT_PATH");
  await writeFile(kitFile, `${KIT}\n`, "utf8");
  installed.push(kitFile);
  // After the skills loop: a default agents folder inside <target>/lazuli would have been replaced by it.
  if (agentFiles.length > 0) {
    await mkdir(agents.dir, { recursive: true });
    for (const f of agentFiles) {
      const dest = join(agents.dir, f);
      await replace(join(KIT, "agents", f), dest);
      installed.push(dest);
    }
  }
  // Everything is copied by now: a record that cannot be written leaves a working install, and a note.
  try {
    await recordInstall({ target: resolve(target), agentsDir: agents.dir, kit: KIT });
  } catch (err) {
    const reason = String(err?.message ?? err).split(/\r?\n/)[0];
    installed.recordNote = `The install record ${installsFile()} could not be written (${reason}), so lazuli doctor will not see this install in ${resolve(target)} unless it is the default folder.`;
  }
  return installed;
}
