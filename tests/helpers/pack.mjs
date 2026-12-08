// The paths npm would put in the package of root, read from a local dry run (no registry, no lifecycle scripts).
import { spawn } from "node:child_process";

export function packFileList(root) {
  const args = ["pack", "--dry-run", "--json", "--ignore-scripts"];
  // Under npm the script runs with npm_execpath set: run that npm with this node. Otherwise the npm on the
  // PATH, which on Windows is a .cmd file that needs a shell.
  const [cmd, argv, shell] = process.env.npm_execpath
    ? [process.execPath, [process.env.npm_execpath, ...args], false]
    : ["npm", args, process.platform === "win32"];
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, argv, { cwd: root, shell, stdio: ["ignore", "pipe", "pipe"] });
    const out = [];
    const err = [];
    child.stdout.on("data", (d) => out.push(d));
    child.stderr.on("data", (d) => err.push(d));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) return reject(new Error(`npm pack --dry-run failed in ${root} (exit ${code}): ${Buffer.concat(err).toString("utf8").trim()}`));
      try {
        const [result] = JSON.parse(Buffer.concat(out).toString("utf8"));
        resolve(result.files.map((f) => f.path.replace(/\\/g, "/")));
      } catch (e) {
        reject(new Error(`npm pack --dry-run printed no JSON in ${root}: ${e.message}`));
      }
    });
  });
}
