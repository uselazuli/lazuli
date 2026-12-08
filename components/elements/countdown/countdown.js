// Countdown: says the time left on the visitor's own clock. The part data-part="left" holds, in the markup, one phrase
// that says the day it was counted from, so it is true with no script. Here it is written again from now to the start
// (data-starts on the root): the nearest whole number of days while a day or more is left, then of hours, then the
// minutes still to run (never none), each in the words the root carries ({n} for the number, the singular form when
// the page's language calls for it). From the start until data-ends the part says the words of data-now, and after it
// those of data-passed.
// The words are written when the script starts and again when the person comes back to the page (the tab shown again,
// or the page restored from the back-forward cache), never on a timer. Content that updates on its own while it is
// read falls under WCAG 2.2.2 (pause, stop, hide), which has no five-second exception for updates; a rewrite on the
// person's return follows the person's own action, so nothing changes under them and there is nothing to pause. The
// part is not a live region, so a screen reader is not interrupted. A root whose start or end cannot be read, or whose
// end comes before its start, is left as the markup says.
{
  const MINUTE = 60000;
  const HOUR = 60 * MINUTE;
  const DAY = 24 * HOUR;
  const roots = [];

  for (const root of document.querySelectorAll('[data-element="countdown"]')) {
    if (root.hasAttribute("data-lz-ready")) continue;
    const left = root.querySelector('[data-part="left"]');
    const words = root.dataset;
    const starts = Date.parse(words.starts);
    const ends = Date.parse(words.ends || words.starts);
    if (!left || !Number.isFinite(starts) || !Number.isFinite(ends) || ends < starts) continue;
    root.setAttribute("data-lz-ready", "");
    let plural;
    try {
      plural = new Intl.PluralRules(root.closest("[lang]")?.lang || undefined);
    } catch {
      // A language tag the browser cannot read (such as en_US) falls back to the browser's own language.
      plural = new Intl.PluralRules();
    }
    const say = (one, other, n) => (plural.select(n) === "one" ? one : other).replace("{n}", String(n));

    const text = (now) => {
      if (now >= ends) return words.passed;
      if (now >= starts) return words.now;
      // The unit is chosen by the count it gives, so a moment short of a whole day still reads as that day.
      const rest = starts - now;
      const minutes = Math.ceil(rest / MINUTE);
      if (minutes < 60) return say(words.minute, words.minutes, minutes);
      const hours = Math.round(rest / HOUR);
      if (hours < 24) return say(words.hour, words.hours, hours);
      return say(words.day, words.days, Math.round(rest / DAY));
    };

    const write = () => {
      const next = text(Date.now());
      if (next && left.textContent !== next) left.textContent = next;
    };
    write();
    roots.push(write);
  }

  if (roots.length > 0) {
    const again = () => {
      for (const write of roots) write();
    };
    addEventListener("pageshow", (e) => e.persisted && again());
    document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && again());
  }
}
