import { copyFile, access } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const TEMPLATE = fileURLToPath(new URL("../../templates/LAZULI.md", import.meta.url));

export async function startProject({ cwd = process.cwd() } = {}) {
  const path = join(cwd, "LAZULI.md");
  try {
    await access(path);
    return { created: false, path };
  } catch {
    // not there yet
  }
  await copyFile(TEMPLATE, path, 1); // COPYFILE_EXCL: never overwrite, even in a race
  return { created: true, path };
}
