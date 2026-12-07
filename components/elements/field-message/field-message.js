// A field message follows the control that points at it with aria-describedby. Once the person has changed the value
// and left the control (or a form submit fires "invalid"), the browser's own validity decides: invalid writes
// aria-invalid="true" on the control, data-state="invalid" on the message and the text of data-error (or the
// browser's message when there is none); valid again removes aria-invalid and brings back the help text, or the text
// of data-success when the message has one and the control holds a value (the help text is data-help when a script
// has set it, else the words the message started with). While invalid, every keystroke checks
// again, so the message clears the moment the value is right. The message is a polite live region, so each change of
// its words is read once. A project may set data-state and the text itself; this script only reacts to the control.
// The control may be a fieldset (a radio group, choice cards, a rating): then the group is valid when every control
// in it is, a change inside it counts, focus leaving the whole group counts as leaving (moving between its own
// controls does not), aria-invalid goes on the fieldset and on each of its controls, and success needs one control
// checked or filled (a checked control whose value is empty, such as a rating's "no rating", does not count).
{
  const controlOf = (message) =>
    [...document.querySelectorAll("[aria-describedby]")].find((c) => c.getAttribute("aria-describedby").split(/\s+/).includes(message.id));
  for (const message of document.querySelectorAll('[data-element="field-message"]')) {
    const text = message.querySelector(':scope > [data-part="text"]');
    const control = message.id ? controlOf(message) : null;
    if (message.hasAttribute("data-lz-ready") || !text || !control || !("validity" in control)) continue;
    message.setAttribute("data-lz-ready", "");
    const help = text.textContent;
    const group = control instanceof HTMLFieldSetElement;
    const members = () => (group ? [...control.elements].filter((m) => m.willValidate) : [control]);
    const filled = () =>
      group ? members().some((m) => (m.type === "radio" || m.type === "checkbox" ? m.checked && m.value !== "" : m.value !== "")) : control.value !== "";
    let changed = false;
    const show = (state, words) => {
      message.setAttribute("data-state", state);
      if (text.textContent !== words) text.textContent = words;
      // In a group every control carries it too (a screen reader reads it on the radio, not on the group); the
      // fieldset keeps it as the hook for the group's look.
      for (const c of group ? [control, ...members()] : [control]) {
        if (state === "invalid") c.setAttribute("aria-invalid", "true");
        else c.removeAttribute("aria-invalid");
      }
    };
    const check = () => {
      const bad = members().find((m) => !m.validity.valid);
      if (bad) return show("invalid", message.dataset.error || bad.validationMessage);
      const done = message.dataset.success && filled();
      show(done ? "success" : "help", done ? message.dataset.success : (message.dataset.help ?? help));
    };
    control.addEventListener("input", () => {
      changed = true;
      if (message.dataset.state !== "help") check();
    });
    control.addEventListener(group ? "focusout" : "blur", (e) => {
      if (group && control.contains(e.relatedTarget)) return;
      if (changed) check();
    });
    // invalid does not bubble: a group hears it from its controls on the way down.
    control.addEventListener(
      "invalid",
      () => {
        changed = true;
        check();
      },
      group,
    );
  }
}
