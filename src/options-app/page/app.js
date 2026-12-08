// The options app page. It reads data.json from the server that served it and opens on the decision: what the person
// is about to send, Send, and every option as a small frame to compare at a glance. One option opens in full in the
// focus view (three widths, light and dark, pins, comments, a variation, sections to combine); two open side by side
// in the compare view. Send posts the decision (version 1) to the same server. Every address is relative to the page,
// so nothing is asked of any other host. The page is built once; later changes update the elements in place, so the
// focus stays where the person left it.

const STEP = 0.02;
const BIG_STEP = 0.1;
const MAX_TEXT = 2000;

const $ = (id) => document.getElementById(id);
const at = () => new Date().toISOString();
const round = (n) => Math.round(n * 1000) / 1000;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const pad = (n) => String(n).padStart(2, "0");

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? "" : value);
  }
  node.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

// A star drawn for this page: five points, filled when pressed (CSS reads aria-pressed).
function starIcon() {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 20 20");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "icon");
  const p = document.createElementNS(ns, "polygon");
  p.setAttribute("points", "10,1.8 12.5,7.2 18.3,7.8 13.9,11.7 15.2,17.5 10,14.5 4.8,17.5 6.1,11.7 1.7,7.8 7.5,7.2");
  svg.append(p);
  return svg;
}

// The page theme, light unless the person asks for dark (kept for the session; ?theme=dark opens it dark).
const themeButton = $("theme");
function setTheme(theme, log) {
  document.documentElement.dataset.theme = theme;
  themeButton.setAttribute("aria-pressed", String(theme === "dark"));
  try {
    sessionStorage.setItem("lazuli-theme", theme);
  } catch {
    // storage may be off; the theme still holds for this view
  }
  if (log) record({ type: "theme", theme });
}
const asked = new URLSearchParams(location.search).get("theme");
let stored = null;
try {
  stored = sessionStorage.getItem("lazuli-theme");
} catch {
  stored = null;
}
setTheme(asked === "dark" || asked === "light" ? asked : stored === "dark" ? "dark" : "light", false);
themeButton.addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  setTheme(next, true);
  say(`The page is ${next} now. The frames stay as they are.`);
});

// The polite status, one on the page and one in each view; an open view makes the rest inert, so only the status in
// front is read. The same words said twice get a trailing no-break space, so they are read again.
const statuses = [...document.querySelectorAll('[role="status"]')];
function say(text) {
  const next = statuses[0].textContent === text ? `${text} ` : text;
  for (const s of statuses) s.textContent = next;
}

const events = [];
function record(event) {
  events.push({ at: at(), ...event });
}

let data;
try {
  const res = await fetch("data.json", { cache: "no-store" });
  if (!res.ok) throw new Error(`the server answered ${res.status}`);
  data = await res.json();
} catch (err) {
  $("lead").textContent = `The options could not be read (${err.message}). Close this page and run the command again.`;
  $("send").disabled = true;
  throw err;
}

const review = data.kind === "review";
const widths = data.widths?.length ? data.widths : [1440, 768, 390];
const view = { width: widths.includes(1440) ? 1440 : widths[0], scheme: "light" };
let sent = false;
let confirmNone = false;
const compareOrder = [];
const compared = [];

const state = new Map(
  data.options.map((o, i) => [o.file, { option: o, number: i + 1, status: "open", starred: false, comments: [], variation: null, sections: new Set(), pin: null, card: {}, nodes: {} }]),
);
const all = () => [...state.values()];

// The desk: the piece, what to do, where the frames come from.
$("tool").textContent = review ? "review" : "options";
document.title = `${data.piece} · Lazuli ${review ? "review" : "options"}`;
$("piece").textContent = data.piece;
$("lead").textContent = review ? "Look at the page, note what should change, then send. Nothing leaves this computer." : "Look at every option, decide, then send. Nothing leaves this computer.";
$("meta").textContent = `${data.folder} · ${plural(data.options.length, review ? "page" : "option")}`;

// The view controls: the same two groups on the page and in each view, one pressed button per group.
const syncs = [];
function segment(container, items, isOn, onPick) {
  const buttons = items.map((item) => {
    const b = el("button", { type: "button", class: "seg", "aria-pressed": String(isOn(item.value)), "aria-label": item.label, onclick: () => onPick(item.value) }, item.text);
    container.append(b);
    return { b, value: item.value };
  });
  syncs.push(() => buttons.forEach(({ b, value }) => b.setAttribute("aria-pressed", String(isOn(value)))));
}
for (const box of document.querySelectorAll("[data-widths]")) {
  segment(box, widths.map((w) => ({ value: w, text: String(w), label: `${w} px frames` })), (w) => view.width === w, (w) => setView({ width: w }));
}
for (const box of document.querySelectorAll("[data-schemes]")) {
  segment(
    box,
    [
      { value: "light", text: "Light", label: "Light frames" },
      { value: "dark", text: "Dark", label: "Dark frames" },
    ],
    (s) => view.scheme === s,
    (s) => setView({ scheme: s }),
  );
}

function setView(change) {
  const next = { ...view, ...change };
  if (next.width === view.width && next.scheme === view.scheme) return;
  Object.assign(view, next);
  record({ type: "view", width: view.width, scheme: view.scheme });
  for (const sync of syncs) sync();
  for (const s of all()) updateFrame(s);
  updateCompare();
  say(`Frames at ${view.width} px, ${view.scheme}.`);
}

const frameOf = (option) => option.frames?.[String(view.width)] ?? null;
const frameSrc = (frame) => (frame ? (view.scheme === "dark" ? frame.dark ?? frame.light : frame.light) : null);

const toggle = (label, file, text, onclick) => el("button", { type: "button", class: "toggle", "aria-pressed": "false", "aria-label": `${label} ${file}`, onclick }, text);

// One option in the overview: a small frame, its number and file, where it stands, and the quick decisions.
function buildCard(s) {
  const { option: o, number } = s;
  const file = o.file;
  const c = s.card;
  c.img = el("img", { alt: "", decoding: "async" });
  c.thumb = el("div", { class: "thumb", onclick: () => openFocus(s, c.open) }, c.img);
  c.state = el("p", { class: "state" });
  c.open = el("button", { type: "button", class: "card-open", "aria-label": `Open ${pad(number)} ${file}`, onclick: () => openFocus(s, c.open) }, el("span", { class: "num" }, pad(number)), el("code", { class: "file" }, file));
  c.pick = review ? null : toggle("Pick", file, "Pick", () => togglePick(s));
  c.star = toggle("Star", file, starIcon(), () => toggleStar(s));
  c.star.classList.add("icon-only");
  c.compare = review ? null : toggle("Compare", file, "Compare", () => toggleCompare(s, c.compare));
  c.li = el(
    "li",
    { class: "card", "data-file": file },
    c.thumb,
    el("div", { class: "card-text" }, el("h3", {}, c.open), c.state),
    el("div", { class: "card-actions", role: "group", "aria-label": `Decide on ${file}` }, c.pick, c.star, c.compare),
  );
  return c.li;
}

// One option in the focus view: the frame with its pins and measures, the comments, and every decision.
function buildDetail(s) {
  const { option: o, number } = s;
  const file = o.file;
  const n = s.nodes;
  n.img = el("img", { alt: "", decoding: "async" });
  n.pins = el("div", { class: "pins", "aria-hidden": "true" });
  n.marker = el("button", { type: "button", class: "marker", hidden: true, "aria-label": `Pin spot on ${file}`, "aria-describedby": `pinhelp-${number}` });
  n.marker.addEventListener("keydown", (e) => movePin(s, e));
  n.marker.addEventListener("click", (e) => {
    e.stopPropagation();
    if (!sent && s.pin && !s.pin.placed) placePin(s);
  });
  n.frame = el("div", { class: "frame", onclick: (e) => clickPin(s, e) }, n.img, n.pins, n.marker);
  n.caption = el("div", { class: "measures" });
  const stage = el("figure", { class: "stage" }, n.frame, el("figcaption", {}, n.caption));

  n.state = el("p", { class: "state" });
  n.pick = review ? null : toggle("Pick", file, "Pick", () => togglePick(s));
  n.star = toggle("Star", file, "Star", () => toggleStar(s));
  n.star.prepend(starIcon());
  n.reject = review ? null : toggle("Set aside", file, "Set aside", () => toggleReject(s));
  n.compare = review ? null : toggle("Compare", file, "Compare", () => toggleCompare(s, s.card.compare));
  const actions = el("div", { class: "actions", role: "group", "aria-label": `Decide on ${file}` }, n.pick, n.star, n.reject, n.compare);

  const textId = `comment-${number}`;
  n.text = el("textarea", { id: textId, rows: "3", maxlength: String(MAX_TEXT) });
  n.pinButton = el("button", { type: "button", class: "quiet", "aria-label": `Place a pin on ${file}`, onclick: () => startPin(s) }, "Place a pin");
  n.pinNote = el("p", { class: "hint", id: `pinhelp-${number}`, hidden: true }, "A pin marks a spot on the frame shown. Click the frame, move the mark with the arrow keys and press Enter, or set the spot below and place it.");
  const spot = (label, axis) => {
    const id = `pin-${axis}-${number}`;
    const input = el("input", { type: "number", id, min: "0", max: "100", step: "1", inputmode: "numeric", oninput: (e) => setSpot(s, axis, e.target.value) });
    return [input, el("div", { class: "spot" }, el("label", { for: id }, label), input)];
  };
  const [across, acrossField] = spot("Across, % of the frame width", "x");
  const [down, downField] = spot("Down, % of the frame height", "y");
  n.spot = { x: across, y: down };
  n.placeHere = el("button", { type: "button", class: "secondary", "aria-label": `Place the pin on ${file} at this spot`, onclick: () => placePin(s) }, "Place the pin here");
  n.pinFields = el("fieldset", { class: "pin-fields", hidden: true, onkeydown: (e) => {
    if (e.key === "Escape" && s.pin && !s.pin.placed) {
      e.preventDefault();
      e.stopPropagation();
      cancelPin(s, true);
    }
  } }, el("legend", {}, "Pin spot on the frame shown"), acrossField, downField, n.placeHere);
  n.add = el("button", { type: "button", class: "secondary", "aria-label": `Add comment on ${file}`, onclick: () => addComment(s) }, "Add comment");
  const commentForm = el("div", { class: "field" }, el("label", { for: textId }, "Comment"), n.text, n.pinNote, n.pinFields, el("div", { class: "row" }, n.pinButton, n.add));
  n.comments = el("ol", { class: "comments", "aria-label": `Comments on ${file}` });

  const variationId = `variation-${number}`;
  n.variationText = el("textarea", { id: variationId, rows: "3", maxlength: String(MAX_TEXT) });
  n.variationSave = el("button", { type: "button", class: "secondary", "aria-label": `Save the ${review ? "change" : "variation"} of ${file}`, onclick: () => saveVariation(s) }, review ? "Save the change" : "Save the variation");
  n.variationForm = el("div", { class: "field", hidden: true }, el("label", { for: variationId }, review ? "What should change?" : "What should the variation change?"), n.variationText, el("div", { class: "row" }, n.variationSave));
  n.variationShown = el("p", { class: "asked", hidden: true });
  n.variationRemove = el("button", { type: "button", class: "quiet", hidden: true, "aria-label": `Remove the ${review ? "change" : "variation"} of ${file}`, onclick: () => removeVariation(s) }, "Remove the request");
  n.variationAsk = el(
    "button",
    { type: "button", class: "quiet", "aria-expanded": "false", "aria-controls": variationId, "aria-label": review ? `Ask for a change to ${file}` : `Ask for a variation of ${file}`, onclick: () => openVariation(s) },
    review ? "Ask for a change" : "Ask for a variation",
  );
  const variation = el("div", { class: "variation" }, n.variationAsk, n.variationForm, n.variationShown, n.variationRemove);

  let sections = null;
  if (!review && o.sections?.length) {
    const boxes = o.sections.map((sec, i) => {
      const id = `section-${number}-${i}`;
      const box = el("input", { type: "checkbox", id, onchange: (e) => toggleSection(s, i, e.target.checked) });
      return el("li", {}, box, el("label", { for: id }, el("span", {}, `Section ${i + 1}`), el("code", {}, sec.selector), el("span", { class: "dim" }, `${Math.round(sec.height)} px tall at 1440`)));
    });
    sections = el("details", { class: "sections" }, el("summary", {}, `Use sections of this option (${o.sections.length})`), el("ul", {}, ...boxes));
    n.boxes = sections.querySelectorAll("input");
  }

  const panel = el("div", { class: "panel" }, n.state, actions, commentForm, n.comments, variation, sections);
  n.detail = el("div", { class: "detail", "data-file": file, hidden: true }, stage, panel);
  return n.detail;
}

function updateFrame(s) {
  const frame = frameOf(s.option);
  const src = frameSrc(frame);
  for (const img of [s.nodes.img, s.card.img]) {
    if (src) {
      if (img.getAttribute("src") !== src) img.src = src;
      img.hidden = false;
    } else {
      img.hidden = true;
    }
  }
  const alt = src ? `${s.option.file} at ${view.width} px, ${view.scheme}` : "";
  s.nodes.img.alt = alt;
  s.card.img.alt = alt;
  const lines = [];
  if (!frame) lines.push(`No frame at ${view.width} px.`);
  else {
    for (const line of frame.lines ?? []) lines.push(line);
    if (frame.note) lines.push(frame.note);
    if (view.scheme === "dark" && frame.darkSame) lines.push("same in dark");
  }
  s.nodes.caption.replaceChildren(...lines.map((l) => el("span", {}, l)));
  drawPins(s);
}

function drawPins(s) {
  const n = s.nodes;
  const shown = [];
  s.comments.forEach((c, i) => {
    if (c.pin && c.pin.width === view.width && c.pin.scheme === view.scheme) shown.push(pinDot(c.pin, String(i + 1), "pin"));
  });
  if (s.pin?.placed && s.pin.width === view.width && s.pin.scheme === view.scheme) shown.push(pinDot(s.pin, "+", "pin pin-new"));
  n.pins.replaceChildren(...shown);
  if (s.pin && !s.pin.placed) placeMarker(s);
}

function pinDot(p, label, cls) {
  const dot = el("span", { class: cls }, label);
  dot.style.setProperty("--x", String(p.x));
  dot.style.setProperty("--y", String(p.y));
  return dot;
}

function stateWords(s) {
  const words = [s.status === "picked" ? "Picked" : s.status === "rejected" ? "Set aside" : "Open"];
  if (s.starred) words.push("starred");
  if (s.comments.length) words.push(plural(s.comments.length, "comment"));
  if (s.variation) words.push(review ? "change asked" : "variation asked");
  if (s.sections.size) words.push(`${plural(s.sections.size, "section")} to combine`);
  return words.join(" · ");
}

function updateState(s) {
  const n = s.nodes;
  const c = s.card;
  const words = stateWords(s);
  n.state.textContent = words;
  c.state.textContent = words;
  const comparing = compareOrder.includes(s.option.file);
  for (const node of [c.li, n.detail]) {
    node.dataset.status = s.status;
    node.toggleAttribute("data-starred", s.starred);
  }
  for (const set of [n, c]) {
    set.pick?.setAttribute("aria-pressed", String(s.status === "picked"));
    set.star.setAttribute("aria-pressed", String(s.starred));
    set.compare?.setAttribute("aria-pressed", String(comparing));
  }
  n.reject?.setAttribute("aria-pressed", String(s.status === "rejected"));
  if (n.boxes) n.boxes.forEach((box, i) => (box.checked = s.sections.has(i)));
  n.variationShown.hidden = !s.variation;
  n.variationRemove.hidden = !s.variation;
  if (s.variation) n.variationShown.textContent = `${review ? "Change asked" : "Variation asked"}: ${s.variation.note}`;
  n.variationAsk.textContent = s.variation ? (review ? "Edit the change" : "Edit the variation") : review ? "Ask for a change" : "Ask for a variation";
  updateSummary();
}

function updateComments(s) {
  const n = s.nodes;
  n.comments.replaceChildren(
    ...s.comments.map((c, i) => {
      const where = c.pin ? `Pin ${i + 1} at ${c.pin.width} px, ${c.pin.scheme}, ${Math.round(c.pin.x * 100)}% across, ${Math.round(c.pin.y * 100)}% down` : "No pin";
      const remove = el("button", { type: "button", class: "quiet small", "aria-label": `Remove comment ${i + 1} on ${s.option.file}`, onclick: () => removeComment(s, i) }, "Remove");
      return el("li", {}, el("p", {}, c.text), el("p", { class: "where" }, where), remove);
    }),
  );
  drawPins(s);
}

function guard() {
  if (!sent) return true;
  say("The decision was sent; this page no longer changes it.");
  return false;
}

// The focus view: one option at a time, with the previous and next ones a key away.
const focusDialog = $("focus");
let current = null;
let focusOpener = null;
function showDetail(s) {
  if (current) current.nodes.detail.hidden = true;
  current = s;
  s.nodes.detail.hidden = false;
  $("focus-title").textContent = `${review ? "Page" : `Option ${pad(s.number)}`} · ${s.option.file}`;
}
function openFocus(s, opener) {
  if (compareDialog.open) compareDialog.close();
  focusOpener = opener ?? null;
  showDetail(s);
  if (!focusDialog.open) focusDialog.showModal();
  $("focus-title").focus();
  record({ type: "open", option: s.option.file });
}
function step(by) {
  const list = all();
  const next = list[(list.indexOf(current) + by + list.length) % list.length];
  showDetail(next);
  focusOpener = next.card.open;
  $("focus-title").focus();
  record({ type: "open", option: next.option.file });
  say(`Option ${pad(next.number)}, ${next.option.file}.`);
}
$("focus-prev").addEventListener("click", () => step(-1));
$("focus-next").addEventListener("click", () => step(1));
$("focus-close").addEventListener("click", () => focusDialog.close());
focusDialog.addEventListener("close", () => record({ type: "close", view: "focus" }));
focusDialog.addEventListener("close", () => {
  if (current?.pin && !current.pin.placed) cancelPin(current, false);
  (focusOpener ?? current?.card.open)?.focus();
});
if (data.options.length < 2) {
  $("focus-prev").hidden = true;
  $("focus-next").hidden = true;
}

function togglePick(s) {
  if (!guard()) return;
  const file = s.option.file;
  if (s.status === "picked") {
    s.status = "open";
    record({ type: "unpick", option: file });
    updateState(s);
    return say(`${file} is no longer picked.`);
  }
  let cleared = 0;
  for (const other of all()) {
    if (other !== s && other.status === "picked") other.status = "open";
    cleared += other.sections.size;
    other.sections.clear();
    if (other !== s) updateState(other);
  }
  s.status = "picked";
  record({ type: "pick", option: file });
  updateState(s);
  say(`${file} is picked.${cleared ? ` The ${plural(cleared, "section")} chosen to combine ${cleared === 1 ? "was" : "were"} cleared.` : ""}`);
}

function toggleReject(s) {
  if (!guard()) return;
  const file = s.option.file;
  if (s.status === "rejected") {
    s.status = "open";
    record({ type: "restore", option: file });
    updateState(s);
    return say(`${file} is back among the open options.`);
  }
  const wasPicked = s.status === "picked";
  s.status = "rejected";
  record({ type: "reject", option: file });
  updateState(s);
  say(`${file} is set aside.${wasPicked ? " It is no longer picked." : ""}`);
}

function toggleStar(s) {
  if (!guard()) return;
  s.starred = !s.starred;
  record({ type: s.starred ? "star" : "unstar", option: s.option.file });
  updateState(s);
  say(`${s.option.file} is ${s.starred ? "starred" : "no longer starred"}.`);
}

// Comparing: Compare on two options opens them side by side; a third replaces the first chosen.
const compareDialog = $("compare");
let compareOpener = null;
const compareShow = el("button", { type: "button", class: "secondary", id: "compare-show", hidden: true, onclick: () => {
  record({ type: "compare-show" });
  openCompare(compareShow);
} }, "Show the comparison");
$("compare-note").after(compareShow);

function toggleCompare(s, opener) {
  if (!guard()) return;
  const file = s.option.file;
  const i = compareOrder.indexOf(file);
  let dropped = null;
  if (i >= 0) compareOrder.splice(i, 1);
  else {
    compareOrder.push(file);
    if (compareOrder.length > 2) dropped = compareOrder.shift();
  }
  for (const other of all()) updateState(other);
  updateCompare();
  if (compareOrder.length === 2) {
    const pair = [...compareOrder].sort();
    if (!compared.some(([a, b]) => a === pair[0] && b === pair[1])) compared.push(pair);
    record({ type: "compare", options: [...compareOrder] });
    openCompare(opener);
    say(`Comparing ${compareOrder[0]} with ${compareOrder[1]}.${dropped ? ` ${dropped} left the comparison.` : ""}`);
  } else if (compareOrder.length === 1) {
    say(`${compareOrder[0]} is ready to compare. Choose Compare on one more option.`);
  } else {
    record({ type: "compare-stop" });
    say("Nothing is compared.");
  }
}

function openCompare(opener) {
  if (compareOrder.length < 2) return;
  if (focusDialog.open) {
    focusOpener = null;
    focusDialog.close();
  }
  compareOpener = opener ?? null;
  updateCompare();
  if (!compareDialog.open) compareDialog.showModal();
  $("compare-title").focus();
}

function updateCompare() {
  const note = $("compare-note");
  if (review) {
    note.textContent = "";
    return;
  }
  note.textContent = compareOrder.length === 0 ? "Compare: choose two options." : compareOrder.length === 1 ? `Compare: ${compareOrder[0]} and one more.` : `Comparing ${compareOrder.join(" and ")}.`;
  compareShow.hidden = compareOrder.length < 2;
  if (compareOrder.length < 2) {
    if (compareDialog.open) compareDialog.close();
    return;
  }
  $("compare-title").textContent = `Comparing at ${view.width} px, ${view.scheme}`;
  $("compare-frames").replaceChildren(
    ...compareOrder.map((file) => {
      const s = state.get(file);
      const src = frameSrc(frameOf(s.option));
      const open = el("button", { type: "button", class: "quiet", "aria-label": `Open ${file} in full`, onclick: () => openFocus(s, s.card.open) }, "Open in full");
      return el(
        "figure",
        { "data-status": s.status },
        src ? el("img", { src, alt: `${file} at ${view.width} px, ${view.scheme}` }) : el("p", {}, `No frame at ${view.width} px.`),
        el("figcaption", {}, el("span", { class: "num" }, pad(s.number)), el("code", { class: "file" }, file), open),
      );
    }),
  );
}
$("compare-stop").addEventListener("click", () => {
  if (!guard()) return;
  compareOrder.length = 0;
  for (const s of all()) updateState(s);
  record({ type: "compare-stop" });
  compareOpener = all()[0]?.card.compare ?? null;
  updateCompare();
  say("Nothing is compared.");
});
$("compare-close").addEventListener("click", () => compareDialog.close());
compareDialog.addEventListener("close", () => record({ type: "close", view: "compare" }));
compareDialog.addEventListener("close", () => {
  const back = compareOpener && compareOpener.isConnected && !compareOpener.closest("dialog:not([open])") ? compareOpener : compareShow.hidden ? all()[0]?.card.compare : compareShow;
  back?.focus();
});

// Pins: Place a pin shows a mark in the middle of the frame and moves the focus to it; the arrow keys move it
// (Shift for larger steps), Enter places it and moves the focus to the comment, Escape cancels. A click on the frame
// places it where the click was.
function startPin(s) {
  if (!guard()) return;
  s.pin = { x: 0.5, y: 0.5, placed: false };
  s.nodes.marker.hidden = false;
  s.nodes.pinNote.hidden = false;
  s.nodes.pinFields.hidden = false;
  placeMarker(s);
  s.nodes.marker.focus();
  say(`Move the mark with the arrow keys and press Enter, click the frame, or set the spot in Across and Down and choose Place the pin here, to pin the ${view.width} px ${view.scheme} frame. Escape cancels.`);
}

function placeMarker(s) {
  const m = s.nodes.marker;
  m.style.setProperty("--x", String(s.pin.x));
  m.style.setProperty("--y", String(s.pin.y));
  m.setAttribute("aria-label", `Pin spot on ${s.option.file}, ${Math.round(s.pin.x * 100)}% across, ${Math.round(s.pin.y * 100)}% down`);
  for (const axis of ["x", "y"]) {
    const value = String(Math.round(s.pin[axis] * 100));
    if (s.nodes.spot[axis].value !== value && document.activeElement !== s.nodes.spot[axis]) s.nodes.spot[axis].value = value;
  }
}

function setSpot(s, axis, value) {
  const n = Number(value);
  if (!s.pin || s.pin.placed || value === "" || !Number.isFinite(n)) return;
  s.pin[axis] = round(Math.min(1, Math.max(0, n / 100)));
  placeMarker(s);
}

function cancelPin(s, focus) {
  s.pin = null;
  s.nodes.marker.hidden = true;
  s.nodes.pinNote.hidden = true;
  s.nodes.pinFields.hidden = true;
  record({ type: "pin-cancel", option: s.option.file });
  if (focus) s.nodes.pinButton.focus();
  say("No pin placed.");
}

function movePin(s, e) {
  if (!s.pin || s.pin.placed) return;
  const by = e.shiftKey ? BIG_STEP : STEP;
  const moves = { ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, -by], ArrowDown: [0, by] };
  if (moves[e.key]) {
    e.preventDefault();
    const [dx, dy] = moves[e.key];
    s.pin.x = round(Math.min(1, Math.max(0, s.pin.x + dx)));
    s.pin.y = round(Math.min(1, Math.max(0, s.pin.y + dy)));
    placeMarker(s);
  } else if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    placePin(s);
  } else if (e.key === "Escape") {
    // Escape here cancels the pin and leaves the view open.
    e.preventDefault();
    e.stopPropagation();
    cancelPin(s, true);
  }
}

function clickPin(s, e) {
  if (sent || !s.pin || s.pin.placed || e.target === s.nodes.marker) return;
  const box = s.nodes.img.getBoundingClientRect();
  if (box.width === 0 || box.height === 0) return;
  s.pin.x = round(Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)));
  s.pin.y = round(Math.min(1, Math.max(0, (e.clientY - box.top) / box.height)));
  placePin(s);
}

function placePin(s) {
  if (!guard() || !s.pin || s.pin.placed) return;
  Object.assign(s.pin, { placed: true, width: view.width, scheme: view.scheme });
  s.nodes.marker.hidden = true;
  s.nodes.pinNote.hidden = true;
  s.nodes.pinFields.hidden = true;
  record({ type: "pin", option: s.option.file, width: view.width, scheme: view.scheme, x: s.pin.x, y: s.pin.y });
  drawPins(s);
  s.nodes.text.focus();
  say(`Pin placed at ${Math.round(s.pin.x * 100)}% across, ${Math.round(s.pin.y * 100)}% down on the ${view.width} px ${view.scheme} frame. Write the comment and add it.`);
}

function addComment(s) {
  if (!guard()) return;
  const text = s.nodes.text.value.trim();
  if (!text) {
    s.nodes.text.focus();
    return say("Write the comment first.");
  }
  if (text.includes("<!--") || text.includes("-->")) return say("A comment cannot hold <!-- or -->.");
  const pin = s.pin?.placed ? { width: s.pin.width, scheme: s.pin.scheme, x: s.pin.x, y: s.pin.y } : null;
  s.comments.push({ text, pin });
  s.pin = null;
  s.nodes.text.value = "";
  record({ type: "comment", option: s.option.file, pinned: pin !== null });
  updateComments(s);
  updateState(s);
  say(`Comment added to ${s.option.file}${pin ? `, pinned at ${pin.width} px, ${pin.scheme}` : ""}.`);
}

function removeComment(s, i) {
  if (!guard()) return;
  s.comments.splice(i, 1);
  record({ type: "comment-remove", option: s.option.file });
  updateComments(s);
  updateState(s);
  const buttons = s.nodes.comments.querySelectorAll("button");
  (buttons[Math.min(i, buttons.length - 1)] ?? s.nodes.text).focus();
  say(`Comment ${i + 1} on ${s.option.file} removed.`);
}

function openVariation(s) {
  if (!guard()) return;
  const n = s.nodes;
  n.variationForm.hidden = false;
  n.variationAsk.setAttribute("aria-expanded", "true");
  if (s.variation) n.variationText.value = s.variation.note;
  n.variationText.focus();
}

function saveVariation(s) {
  if (!guard()) return;
  const n = s.nodes;
  const note = n.variationText.value.trim();
  if (!note) {
    n.variationText.focus();
    return say("Write what should change first.");
  }
  if (note.includes("<!--") || note.includes("-->")) return say("A note cannot hold <!-- or -->.");
  s.variation = { note };
  n.variationForm.hidden = true;
  n.variationAsk.setAttribute("aria-expanded", "false");
  record({ type: "variation", option: s.option.file });
  updateState(s);
  n.variationAsk.focus();
  say(`${review ? "Change asked" : "Variation asked"} of ${s.option.file}.`);
}

function removeVariation(s) {
  if (!guard()) return;
  s.variation = null;
  s.nodes.variationText.value = "";
  record({ type: "variation-remove", option: s.option.file });
  updateState(s);
  s.nodes.variationAsk.focus();
  say(`The request on ${s.option.file} is removed.`);
}

function toggleSection(s, i, on) {
  if (!guard()) {
    updateState(s);
    return;
  }
  const sec = s.option.sections[i];
  if (on) s.sections.add(i);
  else s.sections.delete(i);
  let unpicked = null;
  if (on) {
    for (const other of all()) {
      if (other.status === "picked") {
        other.status = "open";
        unpicked = other.option.file;
        updateState(other);
      }
    }
  }
  record({ type: "section", option: s.option.file, section: i, selector: sec.selector, on });
  updateState(s);
  say(`Section ${i + 1} of ${s.option.file} ${on ? "goes into" : "left"} the combination.${unpicked ? ` ${unpicked} is no longer picked: a combination replaces the pick.` : ""}`);
}

function combineList() {
  const list = [];
  for (const s of all()) {
    for (const i of [...s.sections].sort((a, b) => a - b)) list.push({ option: s.option.file, section: i, selector: s.option.sections[i].selector });
  }
  return list.sort((a, b) => a.section - b.section);
}

function outcome() {
  const picked = all().find((s) => s.status === "picked");
  if (picked) return { outcome: "pick", pick: picked.option.file };
  if (combineList().length) return { outcome: "combine", pick: null };
  if (all().some((s) => s.variation)) return { outcome: "variation", pick: null };
  return { outcome: "none", pick: null };
}

function updateSummary() {
  confirmNone = false;
  const list = all();
  const o = outcome();
  const parts = [];
  if (o.outcome === "pick") parts.push(`${o.pick} picked`);
  if (o.outcome === "combine") {
    const chosen = combineList();
    parts.push(`${plural(chosen.length, "section")} from ${plural(new Set(chosen.map((c) => c.option)).size, "option")} combined`);
  }
  const rejected = list.filter((s) => s.status === "rejected").length;
  const starred = list.filter((s) => s.starred).length;
  const comments = list.reduce((n, s) => n + s.comments.length, 0);
  const variations = list.filter((s) => s.variation).length;
  if (rejected) parts.push(`${rejected} set aside`);
  if (starred) parts.push(`${starred} starred`);
  if (comments) parts.push(plural(comments, "comment"));
  if (variations) parts.push(plural(variations, review ? "change asked" : "variation asked", review ? "changes asked" : "variations asked"));
  $("summary").textContent = parts.length ? `${parts.join(", ")}.` : review ? "Nothing noted yet." : "Nothing chosen yet.";
}

let sending = false;
async function send() {
  if (sent) return say("The decision was already sent.");
  if (sending) return;
  const button = $("send");
  const o = outcome();
  // Sending nothing is a real answer, so it takes a second press.
  if (o.outcome === "none" && !confirmNone) {
    confirmNone = true;
    return say(review ? "Nothing is noted. Press Send again to say the page needs no change." : "Nothing is chosen. Press Send again to say none of these fit.");
  }
  const decision = {
    version: data.version,
    kind: data.kind,
    outcome: o.outcome,
    pick: o.pick,
    combine: o.outcome === "combine" ? combineList() : [],
    options: all().map((s) => ({ file: s.option.file, status: s.status, starred: s.starred, comments: s.comments.map((c) => ({ text: c.text, pin: c.pin })), variation: s.variation })),
    compared: compared.map((p) => [...p]),
    events: [...events, { at: at(), type: "send" }],
  };
  sending = true;
  button.setAttribute("aria-disabled", "true");
  say("Sending.");
  try {
    return await post(decision, o, button);
  } finally {
    sending = false;
  }
}

async function post(decision, o, button) {
  try {
    const res = await fetch("decision", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(decision) });
    const body = await res.text();
    if (!res.ok) {
      button.removeAttribute("aria-disabled");
      let problems = body;
      try {
        problems = JSON.parse(body).problems.join(" ");
      } catch {
        // a plain text answer
      }
      return say(`Not sent: ${problems}`);
    }
    sent = true;
    events.push(decision.events.at(-1));
    document.body.dataset.sent = "";
    let where = "";
    try {
      where = JSON.parse(body).stored;
    } catch {
      where = "";
    }
    $("send").querySelector(".send-label").textContent = "Decision sent";
    $("summary").textContent = `${o.outcome === "none" ? (review ? "No change asked." : "None of these.") : $("summary").textContent} You can close this page.`;
    say(`Sent. The decision is saved${where ? ` as ${where}` : ""}. You can close this page.`);
  } catch (err) {
    button.removeAttribute("aria-disabled");
    say(`Not sent: ${err.message}. The command may have stopped; run it again.`);
  }
}
$("send").addEventListener("click", send);
$("send-again").addEventListener("click", send);

// The small Send in the view bar shows only once the large one has scrolled out of sight.
new IntersectionObserver(([entry]) => {
  $("send-again").hidden = entry.isIntersecting;
}).observe($("send"));

const cards = $("cards");
const body = $("focus-body");
for (const s of all()) {
  cards.append(buildCard(s));
  body.append(buildDetail(s));
  updateFrame(s);
  updateState(s);
}
updateCompare();
updateSummary();
document.body.dataset.ready = "";
