// The strings public text and smoke logs must never hold: the hosts of the real test sites (with and without
// www.) and the deny list of the untracked .local/private.json. Shared by the test guards
// (tests/helpers/private.mjs), the smoke log and the release check, so there is one copy of the rule.
import { readFile } from "node:fs/promises";
import path from "node:path";

export const PRIVATE_TOKEN = "<private>";

async function readJson(file) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch (err) {
    if (err?.code === "ENOENT") return null;
    throw err;
  }
}

// The host of each URL, lower case, with and without a leading www. Values that are not URLs are left out.
export function hostVariants(urls) {
  const out = new Set();
  for (const url of urls) {
    let host;
    try {
      host = new URL(url).hostname.toLowerCase();
    } catch {
      continue;
    }
    const bare = host.replace(/^www\./, "");
    out.add(bare);
    out.add(`www.${bare}`);
  }
  return [...out];
}

// The deny list of <root>/.local/private.json, lower case; [] when the file does not exist.
export async function readDeny(root) {
  const priv = await readJson(path.join(root, ".local", "private.json"));
  return (priv?.deny ?? []).filter((s) => typeof s === "string" && s.trim() !== "").map((s) => s.toLowerCase());
}

// Every URL of a smoke config shape ({ sites, screens, task }), tolerant of missing parts.
export const configUrls = (config) => [...(config?.sites ?? []).map((s) => s?.url), ...(config?.screens ?? []), config?.task?.url].filter((u) => typeof u === "string");

// The hosts of <root>/.local/smoke.json plus the deny list; [] when neither file exists.
export async function privateStrings(root) {
  const smoke = await readJson(path.join(root, ".local", "smoke.json"));
  return [...new Set([...hostVariants(configUrls(smoke)), ...(await readDeny(root))])];
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// A scrubber for log text: the origin of every known host (http or https, with or without www., any port)
// is removed so only the path is left, then every private string left is replaced with PRIVATE_TOKEN,
// case-insensitively. addHost(url) learns a host met at run time, such as the target of a redirect.
export function makeScrubber({ urls = [], deny = [] } = {}) {
  const hosts = new Set(hostVariants(urls).map((h) => h.replace(/^www\./, "")));
  const strings = new Set(deny.map((s) => s.toLowerCase()));
  let origin;
  let other;
  const rebuild = () => {
    const bare = [...hosts].sort((a, b) => b.length - a.length).map(escape);
    origin = bare.length ? new RegExp(`https?://(?:www\\.)?(?:${bare.join("|")})(?::\\d+)?`, "gi") : null;
    const all = [...hostVariants([...hosts].map((h) => `https://${h}/`)), ...strings].sort((a, b) => b.length - a.length).map(escape);
    other = all.length ? new RegExp(all.join("|"), "gi") : null;
  };
  rebuild();
  const scrub = (text) => {
    let t = String(text);
    if (origin) t = t.replace(origin, "");
    if (other) t = t.replace(other, PRIVATE_TOKEN);
    return t;
  };
  scrub.addHost = (url) => {
    const [h] = hostVariants([url]);
    if (h && !hosts.has(h)) {
      hosts.add(h);
      rebuild();
    }
  };
  return scrub;
}
