// The password field's reveal toggle shows and hides the password: aria-pressed="true" shows it (the input becomes
// type text), "false" hides it; the button keeps its name and focus stays on it, and the caret and selection in the
// input stay where they were. The toggle is disabled whenever the input is. A submit of the form hides it
// again, so the browser never stores the shown text as plain text. The strength form rates the password as it is
// typed, from 0 (empty) to 4, and writes data-level on the meter and the word of that level (data-weak, data-fair,
// data-good, data-strong) into its polite text, only when the level changes. The rating is a rough guide, not a
// check: length counts most (8, 12 and 16 characters each add a step) and mixing three kinds of character
// (lowercase, uppercase, digits, symbols) adds one; under 8 characters it stays weak (our claim). The form decides
// what it accepts, through minlength and the field message.
{
  const rate = (text) => {
    if (text === "") return 0;
    const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z\d]/].filter((re) => re.test(text)).length;
    if (text.length < 8) return 1;
    return Math.min(4, (text.length >= 12) + (text.length >= 16) + (kinds >= 3) + 1);
  };
  const WORDS = ["", "weak", "fair", "good", "strong"];
  for (const root of document.querySelectorAll('[data-element="password-field"]')) {
    const input = root.querySelector('input[data-part="input"]');
    const reveal = root.querySelector('[data-part="reveal"]');
    if (root.hasAttribute("data-lz-ready") || !input) continue;
    root.setAttribute("data-lz-ready", "");
    if (reveal) {
      const set = (shown) => {
        reveal.setAttribute("aria-pressed", String(shown));
        // A change of type can put the caret at the start: keep where it was, and the selection with its direction.
        // After a pointer press on the key the browser resets it once more when it next lays the page out, so the
        // range is set again on the next frame.
        const { selectionStart: start, selectionEnd: end, selectionDirection: way } = input;
        input.type = shown ? "text" : "password";
        if (start === null) return;
        const keep = () => input.setSelectionRange(start, end, way ?? "none");
        keep();
        requestAnimationFrame(keep);
      };
      reveal.addEventListener("click", () => {
        if (!reveal.disabled) set(reveal.getAttribute("aria-pressed") !== "true");
      });
      input.form?.addEventListener("submit", () => set(false));
      // The toggle is disabled with the input, now and whenever the input's disabled changes.
      const sync = () => {
        reveal.disabled = input.disabled;
      };
      new MutationObserver(sync).observe(input, { attributes: true, attributeFilter: ["disabled"] });
      sync();
    }
    const meter = root.querySelector('[data-part="strength"]');
    const words = meter?.querySelector('[data-part="strength-text"]');
    if (!meter || !words) continue;
    const first = words.textContent;
    const update = () => {
      const level = rate(input.value);
      if (meter.getAttribute("data-level") === String(level)) return;
      meter.setAttribute("data-level", String(level));
      words.textContent = level === 0 ? first : meter.dataset[WORDS[level]] || first;
    };
    input.addEventListener("input", update);
    update();
  }
}
