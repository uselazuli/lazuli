import fs from "node:fs/promises";
import path from "node:path";

// The simulated task: what counts as local, which links name a checkout or payment flow, and what the
// walk may do with each action of a step. The CLI itself never clicks, types or submits anything.

export class TaskInputError extends Error {
  constructor(problems) {
    super(problems.join("\n"));
    this.name = "TaskInputError";
    this.code = "TASK_INPUT";
    this.problems = problems;
  }
}

// Definition, not a cutoff: fixed before any
// site was read, and never edited after a site reading. Words match whole tokens of a URL's path and
// query, lowercased and split on every character that is not a letter or a digit. Plurals, commerce
// words and links that change state with a plain GET (add, remove, delete, logout) stop the walk too;
// signup, register and cadastro stay out (opening a sign-up page only reads it).
export const FLOW_STOP_WORDS = [
  "checkout", "checkouts", "cart", "carrinho", "carrinhos", "payment", "payments", "pay", "pagamento", "pagamentos", "pagar",
  "billing", "cobranca", "cobrança", "buy", "order", "orders", "basket", "bag", "comprar", "compra", "pedido", "finalizar",
  "add", "remove", "delete", "logout", "signout", "unsubscribe", "cancelar",
  // Added later, still before any tuning to a site.
  "pedidos", "sair", "remover", "excluir", "deletar",
];
// Definition, not a cutoff: matched as lowercase substrings of the
// same text, so compounds and camelCase stop too (/onestepcheckout/, /AddToCart, ?checkoutMode=).
// Over-blocking is the safe direction. "cart" alone is not here: it is inside ordinary words.
export const FLOW_STOP_SUBSTRINGS = ["checkout", "payment", "pagamento", "carrinho", "sacola", "addtocart", "add-to-cart", "logout", "logoff", "signout", "unsubscribe", "descadastr"];

export const STOP_CHECKOUT = "a checkout or payment link on a site that is not local";
export const STOP_CONTROL = "a control on a site that is not local: the task does not click, type or submit here";
export const STOP_FORM = "the form posts to a site that is not local";
export const STOP_PAGE = "the page is a checkout or payment page of a site that is not local";
export const LEAVES = "leaves the site";

const WEB = new Set(["http:", "https:", "file:"]);

const parse = (url) => {
  try {
    return new URL(url);
  } catch {
    return null;
  }
};
const tokensOf = (text) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
// Each run of escapes on its own, so one malformed escape never leaves the rest undecoded.
const decode = (text) =>
  text.replace(/(?:%[0-9a-f]{2})+/gi, (run) => {
    try {
      return decodeURIComponent(run);
    } catch {
      return run;
    }
  });
const withoutHash = (url) => String(url).split("#")[0];

// The hosts of this machine. The hooks use it as it is; isLocalTarget adds file: and .test.
export function isLoopbackHost(hostname) {
  return hostname === "localhost" || hostname.endsWith(".localhost") || hostname === "127.0.0.1" || hostname === "[::1]";
}

// Local: a file, or a host of this machine or under .test. Everything else, a staging host included, is not.
export function isLocalTarget(url) {
  const u = parse(url);
  if (!u) return false;
  // A file on another machine (a network share) is not local.
  if (u.protocol === "file:") return u.hostname === "" || u.hostname === "localhost";
  return isLoopbackHost(u.hostname) || u.hostname.endsWith(".test");
}

// A URL whose path or query names a checkout or payment flow, or a link that changes state. A fragment
// that is a route (#/checkout, #!/checkout) is read too; a plain anchor (#checkout) is not.
export function flowStopUrl(url) {
  const u = parse(url);
  const route = u && /^#!?\//.test(u.hash) ? u.hash : "";
  const text = u ? `${decode(u.pathname)} ${decode(u.search)} ${decode(route)}` : decode(String(url));
  return hasStopWord(text);
}

// The stop-word test of flowStopUrl on any text (a URL's decoded path and query, or a control's name):
// a whole token in FLOW_STOP_WORDS or a lowercase substring in FLOW_STOP_SUBSTRINGS.
export function hasStopWord(text) {
  const tokens = new Set(tokensOf(String(text)));
  const lower = String(text).toLowerCase();
  return FLOW_STOP_WORDS.some((w) => tokens.has(w)) || FLOW_STOP_SUBSTRINGS.some((s) => lower.includes(s));
}

// Files have no origin of their own ("null"): a local file links to another local file on the same machine.
const sameOrigin = (u, origin) => (u.protocol === "file:" ? origin === "null" && isLocalTarget(u.href) : u.origin === origin);

// What the walk may do with one action: follow a link, act on a local control, leave the site, or stop.
// local, origin and pageUrl are those of this step's final URL. A link is a link only with an http, https
// or file address that is not this page; a javascript: link, a bare # and a same-page anchor are controls.
export function actOf(action, { local, origin, pageUrl }) {
  const href = action.kind === "link" && typeof action.href === "string" ? action.href : null;
  if (href !== null) {
    const u = parse(href);
    const scheme = u ? u.protocol : null;
    if (scheme !== "javascript:" && !WEB.has(scheme)) {
      return { act: "leave", reason: LEAVES };
    }
    if (scheme !== "javascript:" && withoutHash(href) !== withoutHash(pageUrl)) {
      if (!isLocalTarget(href) && flowStopUrl(href)) {
        return { act: "stop", reason: STOP_CHECKOUT };
      }
      // Only a link that stays on this step's origin is followed, local or not: another origin may be a
      // hosted checkout with no stop word in its address (pay.hotmart.com, pay.kiwify.com.br).
      return sameOrigin(u, origin) ? { act: "follow", reason: null } : { act: "leave", reason: LEAVES };
    }
  }
  if (!local) {
    return { act: "stop", reason: STOP_CONTROL };
  }
  if (typeof action.formAction === "string" && !isLocalTarget(action.formAction)) {
    return { act: "stop", reason: STOP_FORM };
  }
  return { act: "act", reason: null };
}

export const TASK_ID = /^[0-9A-Za-z_-]+$/;
export const noTaskMessage = (taskId) => `No task "${taskId}" under .lazuli/tasks. Run map-page first.`;

export function tasksRoot(cwd) {
  return path.join(path.resolve(cwd), ".lazuli", "tasks");
}

// Finds .lazuli/tasks/*/<taskId>/task.json. The manifest comes back with the absolute dir it was found in
// (never a path stored in the file), folderKey, and target, the first step's target.
export async function findTask(cwd, taskId) {
  if (typeof taskId !== "string" || !TASK_ID.test(taskId)) {
    return null;
  }
  const base = tasksRoot(cwd);
  let keys;
  try {
    keys = await fs.readdir(base);
  } catch {
    return null;
  }
  for (const key of keys.sort()) {
    const dir = path.join(base, key, taskId);
    try {
      const manifest = JSON.parse(await fs.readFile(path.join(dir, "task.json"), "utf8"));
      return { ...manifest, dir, folderKey: key, target: manifest.steps?.[0]?.target ?? null };
    } catch {
      // not in this folder, or unreadable: keep looking
    }
  }
  return null;
}
