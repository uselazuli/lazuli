// The compare slider is a native <input type="range"> over the stage, so the keys are the browser's: Arrow Left and
// Arrow Down move the seam toward the start, Arrow Right and Arrow Up toward the end, Page Up and Page Down take
// bigger steps, Home and End go to the ends, and a press anywhere on the stage puts the seam there. The script lays
// the two pictures over each other (data-lz-ready), keeps the seam in step (--compare on the root, read by the CSS)
// and writes how much of each picture shows into aria-valuetext (data-format: {before} and {after}). Nothing here
// animates: the seam follows the hand, and the grip's lift and press are CSS transitions with a reduced-motion
// version. With no script the two pictures stand side by side and no slider is shown.
{
  for (const root of document.querySelectorAll('[data-element="compare-slider"]')) {
    const input = root.querySelector('input[data-part="input"]');
    if (root.hasAttribute("data-lz-ready") || !input) continue;
    root.setAttribute("data-lz-ready", "");
    const update = () => {
      const min = Number(input.min || 0);
      const max = Number(input.max || 100);
      const before = Math.round(((Number(input.value) - min) / Math.max(1, max - min)) * 100);
      root.style.setProperty("--compare", String(before));
      const format = root.dataset.format;
      if (format) input.setAttribute("aria-valuetext", format.replace("{before}", before).replace("{after}", 100 - before));
    };
    input.addEventListener("input", update);
    update();
  }
}
