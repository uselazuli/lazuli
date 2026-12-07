// Event: keeps the line of time left true on the visitor's own clock. The line (data-countdown) holds, in the markup,
// one phrase that says the day it was counted from, so it is true with no script. Here it is written again from now
// to the start (data-starts): the nearest whole number of days while a day or more is left, then of hours, then the
// minutes still to run (never none), each in the words the line carries ({n} for the number, the singular form when
// the language calls for it). While the day runs, until data-ends, the line says the words of data-now, and after it
// those of data-passed. The words are written at the turn of each minute and only when they change, so a screen
// reader is not interrupted and nothing moves; the line is not a live region. A layout with no line is left as it is.
{
  const MINUTE = 60000;
  const HOUR = 60 * MINUTE;
  const DAY = 24 * HOUR;

  for (const root of document.querySelectorAll('section[data-piece="event"]')) {
    if (root.hasAttribute("data-lz-ready")) continue;
    const line = root.querySelector("[data-countdown]");
    if (!line) continue;
    const starts = Date.parse(line.dataset.starts);
    const ends = Date.parse(line.dataset.ends || line.dataset.starts);
    if (!Number.isFinite(starts) || !Number.isFinite(ends)) continue;
    root.setAttribute("data-lz-ready", "");
    const plural = new Intl.PluralRules(line.closest("[lang]")?.lang || undefined);
    const say = (one, other, n) => (plural.select(n) === "one" ? one : other).replace("{n}", String(n));

    const words = (now) => {
      if (now >= ends) return line.dataset.passed;
      if (now >= starts) return line.dataset.now;
      // The unit is chosen by the count it gives, so a moment short of a whole day still reads as that day.
      const left = starts - now;
      const minutes = Math.ceil(left / MINUTE);
      if (minutes < 60) return say(line.dataset.minute, line.dataset.minutes, minutes);
      const hours = Math.round(left / HOUR);
      if (hours < 24) return say(line.dataset.hour, line.dataset.hours, hours);
      return say(line.dataset.day, line.dataset.days, Math.round(left / DAY));
    };

    const write = () => {
      const now = Date.now();
      const text = words(now);
      if (line.textContent !== text) line.textContent = text;
      // The next turn of the minute, until the day is over.
      if (now < ends) setTimeout(write, MINUTE - (now % MINUTE));
    };
    write();
  }
}
