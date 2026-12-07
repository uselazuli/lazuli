// Booking: keeps the booking as it stands true to the form. Whenever a choice changes, each part of the summary
// marked data-sum is written again from what is checked: the service by its name on its card (or the option of the
// select), its price; the day by the long name on its radio (data-day), with its machine date; the time by the
// words of the chosen time; the end from that time and the service's length (data-minutes), written the way the
// time is; a free time of the week by the name of its radio. The note that says the summary shows the booking the
// form starts on (data-sum-note) is hidden, since the summary now follows the form. On a narrow screen the week's
// table is scrolled at once, with no motion, so the chosen time is in view. With no script the summary and the note
// stay as the markup gives them. A layout with no data-sum part is left as it is.
// The summary is deliberately not a live region: it would speak at every tap on a tile. It is read where the person
// looks for it, beside the button; on the week as a table the button is described by the line (aria-describedby), so
// focusing the button reads the booking as it now stands.
{
  const pad = (n) => String(n).padStart(2, "0");
  // A time of day in minutes from its machine form (10:30).
  const minutes = (hhmm) => {
    const [h, m] = hhmm.split(":").map(Number);
    return h * 60 + m;
  };
  // The end time in the writing of the start (10:30 or 10h30), put in place of the time inside the end's words.
  const write = (words, start, total) => {
    const sep = /\d(\D+)\d{2}\b/.exec(start)?.[1] ?? ":";
    return words.replace(/\d{1,2}\D{1,2}\d{2}\b/, `${Math.floor(total / 60)}${sep}${pad(total % 60)}`);
  };
  const said = (el) => el?.textContent.replace(/\s+/g, " ").trim() ?? "";

  for (const root of document.querySelectorAll('section[data-piece="booking"]')) {
    if (root.hasAttribute("data-lz-ready")) continue;
    const form = root.querySelector("form");
    const parts = Object.fromEntries([...root.querySelectorAll("[data-sum]")].map((el) => [el.dataset.sum, el]));
    if (!form || Object.keys(parts).length === 0) continue;
    root.setAttribute("data-lz-ready", "");
    const on = (name) => form.querySelector(`input[name="${name}"]:checked`);

    const update = () => {
      const service = on("service");
      const option = form.querySelector('select[name="service"]')?.selectedOptions[0];
      const card = service?.closest("label");
      const day = on("day");
      const time = on("time");
      const slot = on("slot");
      if (parts.service && (card || option)) parts.service.textContent = card ? said(card.querySelector('[data-part="label"]')) : said(option);
      if (parts.price && card) parts.price.textContent = said(card.querySelector('[data-part="price"]'));
      if (parts.slot && slot) parts.slot.textContent = slot.getAttribute("aria-label");
      if (day && parts.day) {
        parts.day.textContent = day.dataset.day;
        parts.day.setAttribute("datetime", day.value);
      }
      if (day && time && parts.start) {
        const start = said(time.closest("label").querySelector('[class$="__clock"]'));
        parts.start.textContent = start;
        parts.start.setAttribute("datetime", `${day.value}T${time.value}`);
        const length = Number((service ?? option)?.dataset.minutes);
        if (parts.end && length) {
          const total = minutes(time.value) + length;
          parts.end.textContent = write(parts.end.textContent, start, total);
          parts.end.setAttribute("datetime", `${day.value}T${pad(Math.floor(total / 60))}:${pad(total % 60)}`);
        }
      }
    };

    for (const note of root.querySelectorAll("[data-sum-note]")) note.hidden = true;
    form.addEventListener("change", update);
    update();

    // The week's table: the chosen time in view on load, by scrolling its frame at once.
    const frame = root.querySelector('[role="region"]');
    const chosen = frame?.querySelector("input:checked")?.closest("label");
    if (chosen && frame.scrollWidth > frame.clientWidth) {
      const box = frame.getBoundingClientRect();
      const r = chosen.getBoundingClientRect();
      if (r.right > box.right) frame.scrollLeft += r.right - box.right + (box.right - box.left - r.width) / 2;
    }
  }
}
