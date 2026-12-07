// Patterns for process language that must not reach public kit text: pointers to the author's working
// notes, their ids and their wording. The kit text test and the release check both read this list.
// Names and regex sources are spelled with escapes and character classes so this file never matches
// its own patterns.

// Between the words of a phrase: spaces, or a line break with an optional comment marker, so a phrase
// wrapped across two comment or prose lines is still one match.
const GAP = String.raw`(?:[ \t]*\r?\n[ \t]*(?:\/\/+|#|\*)?[ \t]*|[ \t]+)`;
const words = (...parts) => parts.join(GAP);

export const PROCESS_PATTERNS = [
  { name: "pre\u002dflight", re: /\bpre-?fligh[t]\b/i },
  { name: "pre\u002dflight id", re: /(?<![\w-])P\d{1,2}\b/i },
  { name: "plan letter", re: new RegExp(String.raw`\b(?:sub-)?` + words("plans?", String.raw`[A-K]\b`), "i") },
  { name: "plan task", re: new RegExp(String.raw`\b` + words("Task", String.raw`\d+\b`), "i") },
  // The look preset Ledger (capitalized, singular) is a name in the kit, not a pointer to working notes.
  { name: "ledg\u0065r", re: /\b(?!Ledger\b)[Ll][Ee][Dd][Gg][Ee][r]s?\b/ },
  { name: "rul\u0069ng", re: /\bru[l]ings?\b/i },
  { name: "bat\u0063h", re: /\bbat[c]h(?:es)?\b/i },
  // A letter of working notes is a capital A to H after the word, so "a lot as" stays plain English.
  { name: "lot letter", re: new RegExp(String.raw`\b[Ll]o[t]s?` + GAP + String.raw`[A-H]\b`) },
  { name: "spec answer", re: new RegExp(String.raw`\b` + words("spe[c]", String.raw`\d+(?:\.\d+)*`, String.raw`answers?\b`), "i") },
  // A section number of the design notes, which do not ship: say the thing itself.
  { name: "spec section", re: new RegExp(String.raw`\b` + words("spe[c]", String.raw`\d+(?:\.\d+)*\b`), "i") },
  { name: "process folders", re: /docs[/]superpowers|[.]superpowers/i },
  { name: "internal spec", re: new RegExp(String.raw`\b` + words("Lazuli", String.raw`spec\b`), "i") },
  {
    name: "process wording",
    re: new RegExp(
      [
        words("(?:set|fixed|written|chosen)", "in", "the", "plan"),
        words("the", "plan(?:'s|" + GAP + "leaves)"),
        words("kit", "plan"),
        "control[l]er",
        words("fix", "(?:round|wave)"),
        words("final", "review"),
        words("(?:Minor|Important|Critical)", String.raw`\d+`),
        "roadma[p]",
        words("owner", "decision"),
      ].map((p) => String.raw`\b` + p + String.raw`\b`).join("|"),
      "i",
    ),
  },
];

// Files that must hold matching samples: exempt from the process kind only.
export const PROCESS_EXEMPT = ["src/rules/public-text.mjs", "tests/kit-text.test.mjs"];

// Path prefixes of the release tool and its test, which quote process samples on purpose.
export const PROCESS_SKIP_PREFIXES = ["scripts/release/", "tests/release-"];

export function findProcessRefs(text) {
  // Matched on the whole text, so a phrase may wrap; each match is reported on the line where it starts.
  const all = String(text);
  const found = [];
  for (const { name, re } of PROCESS_PATTERNS) {
    const global = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
    for (const m of all.matchAll(global)) {
      const line = all.slice(0, m.index).split("\n").length;
      found.push({ name, match: m[0].replace(/\s+/g, " "), line });
    }
  }
  return found.sort((a, b) => a.line - b.line);
}
