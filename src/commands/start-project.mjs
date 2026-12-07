import { copyFile, access, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const TEMPLATE = fileURLToPath(new URL("../../templates/LAZULI.md", import.meta.url));

export const MODES = ["director", "delegate"];

// mode (director or delegate) replaces the first non-empty line after "## Mode" in the copied template.
export async function startProject({ cwd = process.cwd(), mode } = {}) {
  if (mode !== undefined && !MODES.includes(mode)) {
    throw new Error("mode must be director or delegate.");
  }
  const path = join(cwd, "LAZULI.md");
  try {
    await access(path);
    return { created: false, path };
  } catch {
    // not there yet
  }
  await copyFile(TEMPLATE, path, 1); // COPYFILE_EXCL: never overwrite, even in a race
  if (mode !== undefined) {
    const lines = (await readFile(path, "utf8")).split("\n");
    const heading = lines.findIndex((l) => l.trim() === "## Mode");
    const at = heading === -1 ? -1 : lines.findIndex((l, i) => i > heading && l.trim() !== "");
    if (at !== -1) {
      lines[at] = mode;
      await writeFile(path, lines.join("\n"));
    }
  }
  return { created: true, path };
}
