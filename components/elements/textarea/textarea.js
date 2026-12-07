// The textarea grows with its text: CSS field-sizing does it where the browser has it; elsewhere this script sets the
// height to the text's own height on each input (the CSS min and max heights still apply). The counter form shows
// the count in data-of ("{count} of {max}", written over the first text, which stays as it is with no script), sets
// data-state="near" when NEAR or fewer characters are left and "full" at the limit, and says data-left ("{left}
// characters left", or data-left-one when one is left) in the hidden polite status once at each of NEAR, NEAR / 2
// and 0 left, so typing is not read out key by key.
{
  // How close to the limit the count speaks up, in characters: a design choice (our claim), two short words' room.
  const NEAR = 20;
  const grows = CSS.supports("field-sizing", "content");
  for (const root of document.querySelectorAll('[data-element="textarea"]')) {
    const area = root.querySelector('textarea[data-part="input"]');
    if (root.hasAttribute("data-lz-ready") || !area) continue;
    root.setAttribute("data-lz-ready", "");
    if (!grows) {
      const fit = () => {
        area.style.height = "auto";
        area.style.height = `${area.scrollHeight + area.offsetHeight - area.clientHeight}px`;
      };
      area.addEventListener("input", fit);
      fit();
    }
    const counter = root.querySelector('[data-part="counter"]');
    const status = root.querySelector('[data-part="count-status"]');
    const max = area.maxLength;
    if (!counter || max < 0) continue;
    let said = null;
    const count = () => {
      const n = area.value.length;
      const left = Math.max(0, max - n);
      if (counter.dataset.of) counter.textContent = counter.dataset.of.replace("{count}", n).replace("{max}", max);
      counter.setAttribute("data-state", left === 0 ? "full" : left <= NEAR ? "near" : "idle");
      const step = left === 0 ? 0 : left <= NEAR / 2 ? NEAR / 2 : left <= NEAR ? NEAR : null;
      const words = left === 1 && counter.dataset.leftOne ? counter.dataset.leftOne : counter.dataset.left;
      if (step !== said && step !== null && status && words) status.textContent = words.replace("{left}", left);
      said = step;
    };
    area.addEventListener("input", count);
    count();
  }
}
