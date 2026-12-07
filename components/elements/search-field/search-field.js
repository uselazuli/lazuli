// The search field's shortcut: the key named in the input's aria-keyshortcuts (one character, "/" in the catalog)
// moves focus to the search and selects what it holds, unless the person is typing already (in a field, an editable
// region, a textbox, combobox or listbox that takes type-ahead, or composing text with an input method), holds a
// modifier key, or the search is disabled. The attribute is read at each key press, so removing aria-keyshortcuts
// from the input turns the shortcut off (WCAG 2.1.4: a single-key shortcut can be turned off); setting it again
// turns it back on. The first search field on the page with that key takes it.
{
  const typing = (el) =>
    el instanceof Element &&
    el.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="combobox"], [role="searchbox"], [role="listbox"], [role="spinbutton"]');
  const searches = [...document.querySelectorAll('[data-element="search-field"]:not([data-lz-ready])')];
  const inputs = [];
  for (const root of searches) {
    root.setAttribute("data-lz-ready", "");
    const input = root.querySelector('input[data-part="input"]');
    if (input) inputs.push(input);
  }
  if (inputs.length > 0) {
    document.addEventListener("keydown", (e) => {
      if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      const hit = inputs.find((input) => {
        const key = input.getAttribute("aria-keyshortcuts");
        return key !== null && key.length === 1 && key === e.key && !input.disabled && input.isConnected;
      });
      if (!hit) return;
      e.preventDefault();
      hit.focus();
      hit.select();
    });
  }
}
