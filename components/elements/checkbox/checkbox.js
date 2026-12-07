// The group form of the checkbox (the WAI-ARIA mixed-state checkbox, on a native input): the parent "all" checkbox
// follows its children. All of them checked: checked; some: mixed (the native indeterminate state, which the browser
// announces as mixed); none: unchecked. Checking the parent checks every enabled child, unchecking it clears them,
// and a mixed parent becomes checked on Space or a click. The parent's option carries data-state (checked, mixed or
// unchecked) as a styling hook, and the group carries --cb-share, the share of the enabled children chosen, which
// sets the length of the mixed dash. The parent row is shown only once this has run (it could not work without it).
for (const root of document.querySelectorAll('[data-element="checkbox"][data-form="group"]')) {
  const parent = root.querySelector(':scope > [data-part="option"][data-role="all"]');
  const all = parent?.querySelector(':scope > input[type="checkbox"]');
  const kids = [...root.querySelectorAll(':scope > [data-part="children"] input[type="checkbox"]')];
  if (root.hasAttribute("data-lz-ready") || !all || kids.length === 0) continue;
  root.setAttribute("data-lz-ready", "");
  const sync = () => {
    const live = kids.filter((k) => !k.disabled);
    const on = live.filter((k) => k.checked).length;
    all.checked = live.length > 0 && on === live.length;
    all.indeterminate = on > 0 && on < live.length;
    parent.setAttribute("data-state", all.indeterminate ? "mixed" : all.checked ? "checked" : "unchecked");
    root.style.setProperty("--cb-share", String(live.length > 0 ? on / live.length : 0));
  };
  all.addEventListener("change", () => {
    for (const k of kids) if (!k.disabled) k.checked = all.checked;
    sync();
  });
  root.addEventListener("change", (e) => {
    if (kids.includes(e.target)) sync();
  });
  sync();
}
