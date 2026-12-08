// Opens the options app in the person's own browser with the platform opener: start on Windows, open on macOS,
// xdg-open elsewhere. Linux with neither DISPLAY nor WAYLAND_DISPLAY has no display to open it on.
import { spawn as nodeSpawn } from "node:child_process";

// How long the opener may take to say it failed. Some openers stay until the browser closes, so one still running
// after this counts as opened; an operational bound, not a rule number.
const OPENER_GRACE_MS = 5000;

// The command that opens url, or null when there is no display.
export function openerCommand(url, { platform = process.platform, env = process.env } = {}) {
  // The address holds only digits, letters, dots, colons and slashes, so the quoted start line reads it as one argument.
  if (platform === "win32") return { command: "cmd", args: ["/d", "/s", "/c", `"start "" "${url}""`], verbatim: true };
  if (platform === "darwin") return { command: "open", args: [url] };
  if (!env.DISPLAY && !env.WAYLAND_DISPLAY) return null;
  return { command: "xdg-open", args: [url] };
}

// true when the opener started and did not report a failure; false when it could not run or exited with an error.
export function openInBrowser(url, { platform = process.platform, env = process.env, spawn = nodeSpawn } = {}) {
  const cmd = openerCommand(url, { platform, env });
  if (!cmd) return Promise.resolve(false);
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(cmd.command, cmd.args, { stdio: "ignore", detached: platform !== "win32", windowsVerbatimArguments: cmd.verbatim === true, windowsHide: true });
    } catch {
      resolve(false);
      return;
    }
    const timer = setTimeout(() => resolve(true), OPENER_GRACE_MS);
    timer.unref?.();
    child.once("error", () => {
      clearTimeout(timer);
      resolve(false);
    });
    child.once("exit", (code) => {
      clearTimeout(timer);
      resolve(code === 0);
    });
    child.unref?.();
  });
}
