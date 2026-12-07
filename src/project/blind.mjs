import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

// Where the blind first-look folders live: the system temp folder, unless that sits inside the project
// (then the reader could find the project from the path), in which case a folder under the home directory.
const FALLBACK_NAME = ".lazuli-tmp";
const BLIND_NAME = /^lz-[0-9a-f]{12}$/;

async function real(p) {
  try {
    return await fs.realpath(p);
  } catch {
    return path.resolve(p);
  }
}

const same = (a, b) => (process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b);

async function inside(root, p) {
  const rel = path.relative(await real(root), await real(p));
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

export async function blindRoot(projectRoot) {
  const tmp = os.tmpdir();
  if (await inside(projectRoot, tmp)) {
    const fallback = path.join(os.homedir(), FALLBACK_NAME);
    await fs.mkdir(fallback, { recursive: true, mode: 0o700 });
    return fallback;
  }
  return tmp;
}

// A new blind folder, lz-<12 hex>, under blindRoot: private to its owner, nothing of the project in its path.
export async function makeBlindFolder(projectRoot) {
  const token = randomBytes(6).toString("hex");
  const dir = path.join(await blindRoot(projectRoot), `lz-${token}`);
  await fs.mkdir(dir, { mode: 0o700 });
  return { token, dir };
}

// Deletes the blind folder a capture.json names, and only that kind of folder: a direct child of the temp
// folder (or the fallback) called lz-<12 hex> that matches the token capture.json stored.
export async function removeBlindFolder(blind) {
  if (typeof blind?.dir !== "string" || typeof blind?.token !== "string" || !path.isAbsolute(blind.dir)) {
    return false;
  }
  const dir = path.resolve(blind.dir);
  const name = path.basename(dir);
  if (!BLIND_NAME.test(name) || name !== `lz-${blind.token}`) {
    return false;
  }
  try {
    const st = await fs.lstat(dir);
    if (st.isSymbolicLink() || !st.isDirectory()) {
      return false;
    }
  } catch {
    return false;
  }
  const parent = await real(path.dirname(dir));
  const roots = [await real(os.tmpdir()), await real(path.join(os.homedir(), FALLBACK_NAME))];
  if (!roots.some((r) => same(r, parent))) {
    return false;
  }
  await fs.rm(dir, { recursive: true, force: true });
  return true;
}
