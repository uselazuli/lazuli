// The private strings for the public-text guards: the hosts of the untracked smoke config (with and without
// www.) and the deny list of .local/private.json, from the shared src/private-strings.mjs. [] when neither
// file exists, so the guards that loop over it skip on a fresh clone.
import { fileURLToPath } from "node:url";
import { privateStrings as readPrivateStrings } from "../../src/private-strings.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
export const PRIVATE_SKIP = "no .local/ config: private-string guard skipped";

export const privateStrings = () => readPrivateStrings(ROOT);

// The private strings found in text (case-insensitive).
export const privateHits = (text, strings) => strings.filter((s) => String(text).toLowerCase().includes(s));
