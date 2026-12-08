// set-history on|off and forget-history: the person's history of fingerprints ($LAZULI_HOME/history.jsonl).
// Neither touches a project's own .lazuli/fingerprints.jsonl.
import { lazuliHome, readHistory, readSettings, writeHistory, writeSettings } from "../variety/history.mjs";

export class HistoryInputError extends Error {
  constructor(message) {
    super(message);
    this.name = "HistoryInputError";
    this.code = "HISTORY_INPUT";
  }
}

// Writes history on or off into $LAZULI_HOME/settings.json, keeping any other setting there.
export async function setHistory({ home = lazuliHome(), value } = {}) {
  if (value !== "on" && value !== "off") throw new HistoryInputError("set-history takes on or off.");
  await writeSettings(home, { ...(await readSettings(home)), history: value });
  return { history: value };
}

// Empties the person's history and removes the salt of its project hashes from settings.json. Returns how many projects it held (forgotten) and whether anything was there to
// empty (emptied), unreadable lines included.
export async function forgetHistory({ home = lazuliHome() } = {}) {
  const { entries, notes } = await readHistory(home);
  const emptied = entries.length > 0 || notes.length > 0;
  if (emptied) await writeHistory(home, []);
  const settings = await readSettings(home);
  if ("salt" in settings) {
    delete settings.salt;
    await writeSettings(home, settings);
  }
  return { forgotten: entries.length, emptied };
}
