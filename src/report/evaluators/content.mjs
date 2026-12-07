import { makeFinding } from "../finding.mjs";
import { listed } from "../evidence.mjs";
import { normalizePhrase } from "../../measure/a11y.mjs";

const plural = (n, one, many) => (n === 1 ? one : many);
const buttonsWord = (n) => plural(n, "button", "buttons");
const phrasesOf = (rule) =>
  Array.isArray(rule.threshold?.phrases) ? rule.threshold.phrases.map((p) => normalizePhrase(String(p))).filter(Boolean) : [];
// What was not compared is noted by the measurer (no error message); the evaluators then return null, never a
// vacuous pass.

function genericLabels(rule, m) {
  const buttons = m.content?.buttons;
  if (!Array.isArray(buttons) || buttons.length === 0) return null;
  const phrases = phrasesOf(rule);
  const n = buttons.length;
  const generic = buttons.filter((b) => phrases.includes(normalizePhrase(b.name)));
  if (generic.length) {
    const k = generic.length;
    return makeFinding(
      rule,
      m.width,
      "hint",
      `${k} ${plural(k, "button is", "buttons are")} named only by a generic word: ${generic.map((b) => `"${b.name}"`).join(", ")}.`,
      listed(generic.map((b) => `"${b.name}" (${b.selector})`)),
    );
  }
  return makeFinding(rule, m.width, "pass", `None of the ${n} ${buttonsWord(n)} is named only by a generic word.`);
}

function labelLength(rule, m) {
  const buttons = m.content?.buttons;
  if (!Array.isArray(buttons) || buttons.length === 0) return null;
  const max = rule.threshold?.maxWords;
  const n = buttons.length;
  const long = buttons.filter((b) => b.words > max);
  if (long.length) {
    const k = long.length;
    return makeFinding(
      rule,
      m.width,
      "hint",
      `${k} ${plural(k, "button uses", "buttons use")} more than ${max} words.`,
      listed(long.map((b) => `"${b.name}" (${b.selector}): ${b.words} words`)),
    );
  }
  return makeFinding(rule, m.width, "pass", `Each of the ${n} ${buttonsWord(n)} uses ${max} words or fewer.`);
}

function labelCase(rule, m) {
  const styled = (m.content?.buttons ?? []).filter((b) => b.style !== null);
  if (styled.length < 2) return null;
  // Styles in order of first appearance in document order.
  const styles = new Map();
  for (const b of styled) {
    if (!styles.has(b.style)) styles.set(b.style, { count: 0, first: b });
    styles.get(b.style).count += 1;
  }
  if (styles.size > 1) {
    const list = [...styles];
    return makeFinding(
      rule,
      m.width,
      "hint",
      `Buttons mix ${list.length} capitalization styles: ${list.map(([s, v]) => `${s} (${v.count})`).join(", ")}.`,
      listed(list.map(([s, v]) => `${s}: "${v.first.name}"`)),
    );
  }
  const n = styled.length;
  return makeFinding(rule, m.width, "pass", `The ${n} ${buttonsWord(n)} with a readable style share one: ${styled[0].style}.`);
}

// A code alone: no lowercase letter and at least one digit ("ERR_422", "500").
const codeAlone = (text) => !/\p{Ll}/u.test(text) && /\p{N}/u.test(text);

function errors(rule, m) {
  const list = m.content?.errors;
  if (!Array.isArray(list) || list.length === 0) return null;
  const phrases = phrasesOf(rule);
  const short = [];
  for (const e of list) {
    const reasons = [];
    if (phrases.includes(normalizePhrase(e.text))) reasons.push("a generic phrase");
    if (codeAlone(e.text)) reasons.push("a code alone");
    if (e.field !== null && e.namesField === false) reasons.push("does not name its field");
    if (reasons.length) short.push({ e, reasons });
  }
  const n = list.length;
  if (short.length) {
    const where = (e) => (e.field === null ? "an alert" : `the "${e.field}" field`);
    return makeFinding(
      rule,
      m.width,
      "hint",
      `${short.length} of ${n} error ${plural(n, "message says", "messages say")} too little to act on.`,
      listed(short.map(({ e, reasons }) => `"${e.text}" on ${where(e)} (${e.selector}): ${reasons.join(", ")}`)),
    );
  }
  return makeFinding(
    rule,
    m.width,
    "pass",
    `None of the ${n} error ${plural(n, "message is", "messages is")} a generic phrase or a code alone, and each one tied to a field names it.`,
  );
}

export const contentEvaluators = {
  "content.generic-labels": genericLabels,
  "content.label-length": labelLength,
  "content.label-case": labelCase,
  "content.errors": errors,
};
