import "./helpers/home.mjs";
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { add, formatAdd, listPieces, resolveTokens } from "../src/commands/add.mjs";
import { recordBreak } from "../src/commands/record-log.mjs";
import { parseLazuliMd } from "../src/project/lazuli-md.mjs";
import { kitLook } from "../src/look/load.mjs";
import { resolveLook } from "../src/look/resolve.mjs";
import { axisValues, chooseLook, proposeLooks, seedOf } from "../src/look/choose.mjs";
import { writeLook } from "../src/project/log.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

const bin = fileURLToPath(new URL("../bin/lazuli.mjs", import.meta.url));
// The loader fixture holds a section and an element both named sample; add refuses a name that is both, so the
// section tests read a copy holding the section alone and the element tests a copy holding the element alone.
const good = fileURLToPath(new URL("./fixtures/components-loader/good", import.meta.url));
const scratch = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli add kit "));
after(() => fs.rm(scratch, { recursive: true, force: true }));
const componentsDir = path.join(scratch, "sections");
await fs.cp(path.join(good, "sample"), path.join(componentsDir, "sample"), { recursive: true });
// The section copy paints a panel on surface-3, so add reads the ink on that surface against RV2.
await fs.appendFile(path.join(componentsDir, "sample", "sample.css"), ".sample__panel {\n  background: var(--lz-surface-3);\n}\n");
const elementsDir = path.join(scratch, "elements");
await fs.cp(path.join(good, "elements"), path.join(elementsDir, "elements"), { recursive: true });
const twoPieces = fileURLToPath(new URL("./fixtures/add/components", import.meta.url));
const fixtureMd = fileURLToPath(new URL("./fixtures/add/LAZULI.md", import.meta.url));
const pkg = JSON.parse(await fs.readFile(new URL("../package.json", import.meta.url), "utf8"));
const ENV = { ...process.env, LAZULI_COMPONENTS_DIR: componentsDir };
const cli = (args, cwd) => spawnSync(process.execPath, [bin, ...args], { encoding: "utf8", cwd, env: ENV });
const PIN_LIGHT = 'The piece follows the visitor\'s light or dark setting. On a site that is light only, <html data-theme="light"> pins it to light.';
const NO_DARK ='No dark colors in ## Brand, so the piece renders light only. Add lines such as "- Color: paper dark #111318" for ink, paper and action.';

// A project folder holding the fixture LAZULI.md, or that file with its ## Brand lines replaced.
async function withProject(brand, fn) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli add "));
  try {
    let text = await fs.readFile(fixtureMd, "utf8");
    if (brand) text = text.replace(/## Brand\n[\s\S]*?\n## Mode/, `## Brand\n\n${brand.join("\n")}\n\n## Mode`);
    await fs.writeFile(path.join(cwd, "LAZULI.md"), text);
    await fn(cwd);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
}

const brandOf = (lines) => parseLazuliMd(`## Brand\n\n${lines.join("\n")}\n`).brand;
const LIGHT = ["- Color: ink #1a1a1a", "- Color: paper #faf7f0", "- Color: action #23399a", "- Font: Satoshi (display)", "- Font: Inter (text)"];

async function rejects(promise, problems) {
  await assert.rejects(promise, (err) => {
    assert.equal(err.code, "ADD_INPUT");
    assert.deepEqual(err.problems, problems);
    return true;
  });
}

test("tokens resolve by Color name, fonts by role, and action-ink is the Brand color with the higher contrast", () => {
  assert.deepEqual(resolveTokens(brandOf(LIGHT)), {
    "--lz-ink": "#1a1a1a",
    "--lz-paper": "#faf7f0",
    "--lz-action": "#23399a",
    "--lz-action-ink": "#faf7f0",
    "--lz-font-display": '"Satoshi", sans-serif',
    "--lz-font-text": '"Inter", sans-serif',
    "--lz-font-code": "ui-monospace, monospace",
  });
});

test("--map names the Brand color for a role, an accent is read when named, and a font with a comma is written as is", () => {
  const brand = brandOf(["- Color: graphite #222222", "- Color: chalk #ffffff", "- Color: lapis #23399a", "- Color: accent #c8553d", "- Font: Georgia, serif"]);
  assert.deepEqual(resolveTokens(brand, { ink: "graphite", paper: "Chalk", action: "lapis" }), {
    "--lz-ink": "#222222",
    "--lz-paper": "#ffffff",
    "--lz-action": "#23399a",
    "--lz-action-ink": "#ffffff",
    "--lz-accent": "#c8553d",
    "--lz-font-display": "Georgia, serif",
    "--lz-font-text": "Georgia, serif",
    "--lz-font-code": "ui-monospace, monospace",
  });
});

test("a Brand color name in another case maps to its role", () => {
  const brand = brandOf(["- Color: Ink #1a1a1a", "- Color: PAPER #faf7f0", "- Color: Action #23399a", "- Font: Inter"]);
  assert.equal(resolveTokens(brand)["--lz-action"], "#23399a");
  assert.equal(resolveTokens(brand)["--lz-paper"], "#faf7f0");
});

test("one Font with no role serves both font tokens; with two, the first serves both and the parser names the second", async () => {
  const one = resolveTokens(brandOf(["- Color: ink #1a1a1a", "- Color: paper #faf7f0", "- Color: action #23399a", "- Font: Inter"]));
  assert.equal(one["--lz-font-display"], '"Inter", sans-serif');
  assert.equal(one["--lz-font-text"], '"Inter", sans-serif');
  const brand = ["- Color: ink #1a1a1a", "- Color: paper #faf7f0", "- Color: action #23399a", "- Font: Inter", "- Font: Satoshi"];
  await withProject(brand, async (cwd) => {
    const r = await add({ piece: "sample", cwd, componentsDir });
    const tokens = await fs.readFile(path.join(cwd, "lazuli", "tokens.css"), "utf8");
    assert.ok(tokens.includes('  --lz-font-display: "Inter", sans-serif;\n  --lz-font-text: "Inter", sans-serif;\n'), tokens);
    assert.deepEqual(r.notes.filter((n) => n.startsWith("Brand:")), ['Brand: "Font: Satoshi" has no role and another Font with no role came first; write (display) or (text)']);
  });
});

test("an unknown --map color or role exits 2 naming it", async () => {
  await withProject(null, async (cwd) => {
    await rejects(add({ piece: "sample", cwd, componentsDir, map: "action=lapis" }), ["--map action=lapis names a color that is not in ## Brand. Brand colors: ink, paper, action, ink dark, paper dark, action dark."]);
    await rejects(add({ piece: "sample", cwd, componentsDir, map: "button=action" }), ['--map names the role "button", which is not a role. Roles: ink, paper, action, accent, and each of them followed by " dark".']);
    await rejects(add({ piece: "sample", cwd, componentsDir, map: "action" }), ["--map takes role=name pairs separated by commas, for example --map action=lapis,ink=graphite."]);
    const r = cli(["add", "sample", "--map", "action=lapis"], cwd);
    assert.equal(r.status, 2);
    assert.equal(r.stderr.trim(), "--map action=lapis names a color that is not in ## Brand. Brand colors: ink, paper, action, ink dark, paper dark, action dark.");
  });
});

test("a missing role exits 2 naming the line to write, and nothing is written", async () => {
  await withProject(["- Color: ink #1a1a1a", "- Color: paper #faf7f0", "- Font: Inter"], async (cwd) => {
    await rejects(add({ piece: "sample", cwd, componentsDir }), ['## Brand has no color for action. Add a line such as "- Color: action #23399A", or map one with --map action=<name>.']);
    await assert.rejects(fs.access(path.join(cwd, "lazuli")));
  });
  await withProject(["- Color: ink #1a1a1a", "- Color: paper #faf7f0", "- Color: action #23399a"], async (cwd) => {
    await rejects(add({ piece: "sample", cwd, componentsDir }), ['## Brand has no font. Add a line such as "- Font: Inter", which serves both display and text, or one Font with (display) and one with (text).']);
  });
});

test("a partial dark set exits 2 naming each missing dark line", async () => {
  await withProject([...LIGHT, "- Color: paper dark #111318"], async (cwd) => {
    await rejects(add({ piece: "sample", cwd, componentsDir }), [
      '## Brand has dark colors, but none for ink dark. Add a line such as "- Color: ink dark #ECEBE6", or map one with --map "ink dark=<name>".',
      '## Brand has dark colors, but none for action dark. Add a line such as "- Color: action dark #8FA3F0", or map one with --map "action dark=<name>".',
    ]);
  });
});

// The look tokens a project with no ## Look gets (Classic), after the color and font tokens; their values are
// pinned in look.test.mjs.
function classicLines() {
  const brand = brandOf(LIGHT);
  const { tokens } = resolveLook({ axes: kitLook().presets.Classic, preset: "Classic", history: "on" }, { brand, theme: { light: resolveTokens(brand), dark: null } });
  return Object.entries(tokens).filter(([k]) => !k.startsWith("--lz-font-") && !["--lz-ink", "--lz-paper", "--lz-action", "--lz-action-ink"].includes(k)).map(([k, v]) => `  ${k}: ${v};`);
}

function headerOf(text) {
  const nl = text.indexOf("\n");
  return { first: text.slice(0, nl), hash: createHash("sha256").update(text.slice(nl + 1)).digest("hex").slice(0, 16) };
}

test("tokens.css holds light on :root and dark under the scheme query and data-theme, each file with its hash note", async () => {
  await withProject(null, async (cwd) => {
    const r = await add({ piece: "sample", cwd, componentsDir });
    assert.deepEqual(r.written, [path.join(cwd, "lazuli", "tokens.css"), path.join(cwd, "lazuli", "sample.css")]);
    const tokens = await fs.readFile(path.join(cwd, "lazuli", "tokens.css"), "utf8");
    const t = headerOf(tokens);
    assert.equal(t.first, `/* Lazuli tokens ${pkg.version} sha256-${t.hash} */`);
    const dark = "  --lz-ink: #ecebe6;\n  --lz-paper: #111318;\n  --lz-action: #8fa3f0;\n  --lz-action-ink: #111318;\n";
    assert.equal(
      tokens.slice(tokens.indexOf("\n") + 1),
      [
        ":root {",
        "  --lz-ink: #1a1a1a;",
        "  --lz-paper: #faf7f0;",
        "  --lz-action: #23399a;",
        "  --lz-action-ink: #faf7f0;",
        '  --lz-font-display: "Satoshi", sans-serif;',
        '  --lz-font-text: "Inter", sans-serif;',
        "  --lz-font-code: ui-monospace, monospace;",
        ...classicLines(),
        "}",
        "@media (prefers-color-scheme: dark) {",
        '  :root:not([data-theme="light"]) {',
        dark.replace(/^/gm, "  ").trimEnd(),
        "  }",
        "}",
        ':root[data-theme="dark"] {',
        dark.trimEnd(),
        "}",
        "",
      ].join("\n"),
    );
    const css = await fs.readFile(path.join(cwd, "lazuli", "sample.css"), "utf8");
    const c = headerOf(css);
    assert.equal(c.first, `/* Lazuli sample ${pkg.version} sha256-${c.hash} */`);
    assert.ok(css.includes(".sample__action {"), css);
    assert.ok(!r.notes.includes(NO_DARK));
    assert.ok(r.notes.includes(PIN_LIGHT), r.notes.join("\n"));
    assert.deepEqual(r.slots, ["headline", "lede", "action-label", "action-href"]);
    assert.equal(r.recordBreak, null);
    assert.deepEqual(r.contrast, { ratio: r.contrast.ratio, passes: true, dark: { ratio: r.contrast.dark.ratio, passes: true } });
  });
});

test("without dark lines the tokens are light only and add says so", async () => {
  await withProject(LIGHT, async (cwd) => {
    const r = await add({ piece: "sample", cwd, componentsDir });
    const tokens = await fs.readFile(path.join(cwd, "lazuli", "tokens.css"), "utf8");
    assert.ok(!tokens.includes("prefers-color-scheme") && !tokens.includes("data-theme"), tokens);
    assert.ok(r.notes.includes(NO_DARK), r.notes.join("\n"));
    assert.ok(!r.notes.includes(PIN_LIGHT), r.notes.join("\n"));
  });
});

test("the CLI prints the markup alone on stdout, the slots and data-primary line on stderr", async () => {
  await withProject(null, async (cwd) => {
    const r = cli(["add", "sample"], cwd);
    assert.equal(r.status, 0, r.stderr);
    const markup = (await fs.readFile(path.join(componentsDir, "sample", "sample.html"), "utf8")).trim();
    assert.equal(r.stdout.replace(/\r\n/g, "\n"), `${markup}\n`);
    assert.ok(r.stderr.replace(/\r\n/g, "\n").endsWith("Fill these slots with real copy: headline, lede, action-label, action-href\nMark the main action with data-primary.\n"), r.stderr);
  });
});

test("--into writes under that folder only", async () => {
  await withProject(null, async (cwd) => {
    const r = await add({ piece: "sample", cwd, componentsDir, into: "site" });
    assert.deepEqual(r.written, [path.join(cwd, "site", "lazuli", "tokens.css"), path.join(cwd, "site", "lazuli", "sample.css")]);
    await assert.rejects(fs.access(path.join(cwd, "lazuli")));
  });
});

test("--inline prints exactly one section with its scoped tokens and writes nothing", async () => {
  await withProject(null, async (cwd) => {
    const r = await add({ piece: "sample", cwd, componentsDir, inline: true });
    assert.deepEqual(r.written, []);
    await assert.rejects(fs.access(path.join(cwd, "lazuli")));
    const text = r.markup.trim();
    assert.equal(text.match(/<section\b/g).length, 1);
    assert.ok(text.startsWith('<section data-piece="sample" class="sample">\n<style>\nsection[data-piece="sample"] {\n  --lz-ink: #1a1a1a;'), text);
    assert.ok(text.includes('@media (prefers-color-scheme: dark) {\n  :root:not([data-theme="light"]) section[data-piece="sample"] {\n    --lz-ink: #ecebe6;'), text);
    assert.ok(text.includes(':root[data-theme="dark"] section[data-piece="sample"] {\n  --lz-ink: #ecebe6;'), text);
    assert.ok(text.includes(".sample__action {") && text.endsWith("</section>"), text);
    assert.ok(!text.includes(":root {"), text);
  });
});

const EDITED = (p) => `${p} was edited by hand (its content no longer matches the note on its first line); nothing was written. Use --force to replace it.`;

test("an edited piece CSS is refused with nothing written, and --force replaces it", async () => {
  await withProject(null, async (cwd) => {
    await add({ piece: "sample", cwd, componentsDir });
    const file = path.join(cwd, "lazuli", "sample.css");
    const tokensFile = path.join(cwd, "lazuli", "tokens.css");
    await fs.appendFile(file, ".mine { gap: 1rem; }\n");
    const tokensBefore = await fs.readFile(tokensFile, "utf8");
    // A changed Brand would change tokens.css, so an unchanged tokens.css after the refusal shows nothing was written.
    const md = path.join(cwd, "LAZULI.md");
    await fs.writeFile(md, (await fs.readFile(md, "utf8")).replace("- Color: action #23399a", "- Color: action #7a1f3d"));
    await rejects(add({ piece: "sample", cwd, componentsDir, variant: "sample-standoff" }), [EDITED(path.join("lazuli", "sample.css"))]);
    assert.ok((await fs.readFile(file, "utf8")).includes(".mine"));
    assert.equal(await fs.readFile(tokensFile, "utf8"), tokensBefore);
    const out = cli(["add", "sample"], cwd);
    assert.equal(out.status, 2);
    assert.equal(out.stderr.trim(), EDITED(path.join("lazuli", "sample.css")));
    await add({ piece: "sample", cwd, componentsDir, force: true });
    assert.ok(!(await fs.readFile(file, "utf8")).includes(".mine"));
  });
});

test("a second piece replaces an unchanged tokens.css and is refused by an edited one", async () => {
  await withProject(null, async (cwd) => {
    await add({ piece: "sample", cwd, componentsDir: twoPieces });
    const tokensFile = path.join(cwd, "lazuli", "tokens.css");
    const again = await add({ piece: "band", cwd, componentsDir: twoPieces, map: "action=action dark,action dark=action" });
    assert.ok(again.written.includes(tokensFile) && again.written.includes(path.join(cwd, "lazuli", "band.css")));
    assert.ok((await fs.readFile(tokensFile, "utf8")).includes("  --lz-action: #8fa3f0;\n"));
    await fs.access(path.join(cwd, "lazuli", "sample.css"));
    await fs.writeFile(tokensFile, (await fs.readFile(tokensFile, "utf8")).replace("#8fa3f0", "#000000"));
    await rejects(add({ piece: "band", cwd, componentsDir: twoPieces }), [EDITED(path.join("lazuli", "tokens.css"))]);
  });
});

test("a file turned to CRLF line endings still matches its note and is replaced without --force", async () => {
  await withProject(null, async (cwd) => {
    await add({ piece: "sample", cwd, componentsDir });
    for (const name of ["tokens.css", "sample.css"]) {
      const file = path.join(cwd, "lazuli", name);
      await fs.writeFile(file, (await fs.readFile(file, "utf8")).replace(/\n/g, "\r\n"));
    }
    const r = await add({ piece: "sample", cwd, componentsDir });
    assert.equal(r.written.length, 2);
    assert.ok(!(await fs.readFile(path.join(cwd, "lazuli", "sample.css"), "utf8")).includes("\r\n"));
  });
});

test("a file with no Lazuli note is refused with its own line", async () => {
  await withProject(null, async (cwd) => {
    await fs.mkdir(path.join(cwd, "lazuli"));
    await fs.writeFile(path.join(cwd, "lazuli", "sample.css"), ".mine { gap: 1rem; }\n");
    await rejects(add({ piece: "sample", cwd, componentsDir }), [
      `${path.join("lazuli", "sample.css")} has no Lazuli note on its first line, so add did not write it; nothing was written. Use --force to replace it.`,
    ]);
    await assert.rejects(fs.access(path.join(cwd, "lazuli", "tokens.css")));
  });
});

test("--inline takes no --into or --force", async () => {
  await withProject(null, async (cwd) => {
    await rejects(add({ piece: "sample", cwd, componentsDir, inline: true, into: "site" }), ["--inline writes no file, so it takes no --into."]);
    await rejects(add({ piece: "sample", cwd, componentsDir, inline: true, force: true }), ["--inline writes no file, so it takes no --force."]);
    assert.equal(cli(["add", "sample", "--inline", "--force"], cwd).status, 2);
  });
});

test("dark values follow a mapped name: graphite dark serves ink dark when ink is mapped to graphite", async () => {
  const brand = ["- Color: graphite #222222", "- Color: cream #faf7f0", "- Color: lapis #23399a", "- Color: graphite dark #ecebe6", "- Color: cream dark #111318", "- Color: lapis dark #8fa3f0", "- Font: Inter"];
  await withProject(brand, async (cwd) => {
    const r = await add({ piece: "sample", cwd, componentsDir, map: "ink=graphite,paper=cream,action=lapis" });
    assert.ok(!r.notes.some((n) => n.includes("renders light only")), r.notes.join("\n"));
    const tokens = await fs.readFile(path.join(cwd, "lazuli", "tokens.css"), "utf8");
    assert.ok(tokens.includes(':root[data-theme="dark"] {\n  --lz-ink: #ecebe6;\n  --lz-paper: #111318;\n  --lz-action: #8fa3f0;\n'), tokens);
  });
  await withProject(["- Color: ink #1a1a1a", "- Color: paper #faf7f0", "- Color: action #23399a", "- Color: lapis dark #8fa3f0", "- Font: Inter"], async (cwd) => {
    const r = await add({ piece: "sample", cwd, componentsDir });
    assert.ok(!r.notes.includes(NO_DARK));
    assert.ok(
      r.notes.includes('## Brand has dark colors (lapis dark), but none of them is read for ink, paper or action, so the piece renders light only. Name them "<role> dark", or map them with --map "ink dark=<name>".'),
      r.notes.join("\n"),
    );
  });
});

test("the record-break command wraps each value in single quotes, so quotes and $ stay literal", async () => {
  await withProject(null, async (cwd) => {
    const r = await add({ piece: "band", variant: "band-loud", cwd, componentsDir: twoPieces });
    assert.equal(r.recordBreak, "lazuli record-break --rule UR3 --piece '<goal>' --effect 'The \"one\" price of $49 reads first.' --check 'check-design on the page (UR3 at level break)' --status trying");
  });
});

test("an action slot is found inside a numbered slot name", () => {
  const out = formatAdd({ markup: "<section></section>", slots: ["plan-1-name", "plan-1-action-label"], recordBreak: null });
  assert.ok(out.endsWith("Mark the main action with data-primary."), out);
  assert.ok(!out.includes("<section"), out);
  assert.ok(!formatAdd({ markup: "<section></section>", slots: ["transaction"], recordBreak: null }).includes("data-primary"));
});

// The arguments of a printed command line: bare words and single-quoted strings.
const argsOf = (line) => [...line.matchAll(/'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2]);

test("--variant appends the variant CSS and prints a record-break command that record-break accepts", async () => {
  await withProject(null, async (cwd) => {
    const r = await add({ piece: "sample", cwd, componentsDir, variant: "sample-bleed" });
    const css = await fs.readFile(path.join(cwd, "lazuli", "sample.css"), "utf8");
    assert.equal(headerOf(css).first, `/* Lazuli sample variant sample-bleed ${pkg.version} sha256-${headerOf(css).hash} */`);
    assert.ok(css.indexOf(".sample__action {") < css.indexOf("margin-right: -20vw;"), css);
    assert.ok(r.markup.includes("sample--bleed") && !r.markup.includes("{{lede}}"), r.markup);
    assert.deepEqual(r.slots, ["headline", "action-label", "action-href"]);
    assert.equal(
      r.recordBreak,
      "lazuli record-break --rule UC1 --piece '<goal>' --effect 'The headline runs past the edge and the page shouts one fact.' --check 'check-design --area content on the page (the UC1 bleed read by CR7 and CR8), plus a separate reviewer' --status trying",
    );
    const args = argsOf(r.recordBreak.replace("<goal>", "Hero"));
    assert.deepEqual(args.slice(0, 2), ["lazuli", "record-break"]);
    const opts = {};
    for (let i = 2; i < args.length; i += 2) opts[args[i].slice(2)] = args[i + 1];
    const done = await recordBreak({ cwd, ...opts });
    assert.deepEqual(done.rules, ["UC1"]);
  });
});

test("--variant names where its effect comes from", async () => {
  await withProject(null, async (cwd) => {
    const own = cli(["add", "sample", "--variant", "sample-bleed"], cwd);
    assert.equal(own.status, 0, own.stderr);
    const lines = own.stderr.replace(/\r\n/g, "\n").trimEnd().split("\n");
    assert.equal(lines.at(-1), "The effect is the piece's own, written in its piece.yaml.");
    assert.ok(lines.at(-2).startsWith("lazuli record-break --rule UC1 "), lines.at(-2));
    const rule = cli(["add", "sample", "--variant", "sample-standoff"], cwd);
    assert.equal(rule.status, 0, rule.stderr);
    assert.equal(rule.stderr.replace(/\r\n/g, "\n").trimEnd().split("\n").at(-1), "The effect is the break_effect of rule UR3.");
  });
});

test("an unknown piece or variant exits 2", async () => {
  await withProject(null, async (cwd) => {
    await rejects(add({ piece: "nope", cwd, componentsDir }), ['Unknown element or section "nope". Elements: none. Sections: sample.']);
    await rejects(add({ piece: "sample", variant: "nope", cwd, componentsDir }), ['Section sample has no variant "nope". Variants: sample-standoff, sample-bleed.']);
    await rejects(add({ piece: "sample", cwd, componentsDir: good }), ['"sample" names both an element and a section in this catalog, so add cannot tell which to place.']);
    const r = cli(["add", "nope"], cwd);
    assert.equal(r.status, 2);
    assert.ok(r.stderr.startsWith('Unknown element or section "nope". Elements: '), r.stderr);
  });
});

test("--list groups the elements by family, then the sections, with forms, layouts and variants; --json gives the same", async () => {
  const text = [
    "Elements, by family:",
    "  actions",
    "    sample  Sample",
    "      rules: AO3, RV2",
    "      forms: solid, quiet",
    "      variants: sample-standoff (breaks UR3)",
    "Sections:",
    "  sample  One line leads the view.",
    "    rules: UR1, UR3, RV2",
    "    layouts: default (variants sample-standoff, sample-bleed)",
    "    variants: sample-standoff (breaks UR3), sample-bleed (breaks UC1)",
  ].join("\n");
  assert.equal(await listPieces({ componentsDir: good }), text);
  const out = spawnSync(process.execPath, [bin, "add", "--list"], { encoding: "utf8", env: { ...process.env, LAZULI_COMPONENTS_DIR: good } });
  assert.equal(out.status, 0, out.stderr);
  assert.equal(out.stdout.replace(/\r\n/g, "\n"), `${text}\n`);
  assert.equal(await listPieces({ componentsDir }), ["Elements: none.", ...text.split("\n").slice(6)].join("\n"));
  assert.deepEqual(JSON.parse(await listPieces({ componentsDir: good, json: true })), [
    {
      kind: "element",
      id: "sample",
      name: "Sample",
      family: "actions",
      rules: ["AO3", "RV2"],
      forms: ["solid", "quiet"],
      variants: [{ id: "sample-standoff", breaks: "UR3", measured_by: ["UR3"] }],
    },
    {
      kind: "section",
      id: "sample",
      name: "Sample",
      effect: "One line leads the view.",
      hypothesis: "CH1",
      rules: ["UR1", "UR3", "RV2"],
      layouts: [{ id: "default", variants: ["sample-standoff", "sample-bleed"] }],
      variants: [
        { id: "sample-standoff", breaks: "UR3", measured_by: ["UR3"] },
        { id: "sample-bleed", breaks: "UC1", measured_by: ["CR7", "CR8"] },
      ],
    },
  ]);
});

test("action text under the contrast minimum is still written and the ratio is printed", async () => {
  await withProject(["- Color: ink #555555", "- Color: paper #ffffff", "- Color: action #888888", "- Font: Inter"], async (cwd) => {
    const r = await add({ piece: "sample", cwd, componentsDir });
    assert.equal(r.written.length, 2);
    assert.deepEqual(r.contrast, { ratio: 3.54, passes: false });
    assert.ok(r.notes.includes("Action text contrast is 3.54:1 on #888888, under 4.5 (RV2); check-design will fail it."), r.notes.join("\n"));
    assert.ok((await fs.readFile(path.join(cwd, "lazuli", "tokens.css"), "utf8")).includes("  --lz-action-ink: #ffffff;\n"));
  });
});

test("add without a LAZULI.md exits 2", async () => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli add none "));
  try {
    await rejects(add({ piece: "sample", cwd, componentsDir }), ["No LAZULI.md here. Run lazuli start-project first, then write the Brand colors and fonts in it."]);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test("the dark contrast line says in dark", async () => {
  await withProject([...LIGHT, "- Color: ink dark #555555", "- Color: paper dark #ffffff", "- Color: action dark #888888"], async (cwd) => {
    const r = await add({ piece: "sample", cwd, componentsDir });
    assert.deepEqual(r.contrast.dark, { ratio: 3.54, passes: false });
    assert.ok(r.notes.includes("Action text contrast is 3.54:1 on #888888 in dark, under 4.5 (RV2); check-design will fail it."), r.notes.join("\n"));
  });
});

// A project folder with the fixture LAZULI.md, its Brand lines and its ## Look lines replaced.
async function withLook(brand, lookLines, fn) {
  await withProject(brand, async (cwd) => {
    const file = path.join(cwd, "LAZULI.md");
    const text = await fs.readFile(file, "utf8");
    await fs.writeFile(file, text.replace("## Look\n\n- preset: Classic\n", `## Look\n\n${lookLines.join("\n")}\n`));
    await fn(cwd);
  });
}

test("ground dark on a Brand with no dark lines stops add naming the three lines, and writes nothing", async () => {
  await withLook(LIGHT, ["- preset: Swiss", "- ground: dark"], async (cwd) => {
    await rejects(add({ piece: "sample", cwd, componentsDir }), [
      '## Look sets ground: dark, but ## Brand has no dark colors. Add the lines "- Color: ink dark #ECEBE6", "- Color: paper dark #111318" and "- Color: action dark #8FA3F0".',
    ]);
    await assert.rejects(fs.access(path.join(cwd, "lazuli")));
  });
});

test("## Look writes its tokens after the color and font tokens, the dark block keeping the colors only", async () => {
  await withLook(null, ["- preset: Studio"], async (cwd) => {
    const r = await add({ piece: "sample", cwd, componentsDir });
    const tokens = await fs.readFile(path.join(cwd, "lazuli", "tokens.css"), "utf8");
    const root = tokens.slice(tokens.indexOf(":root {"), tokens.indexOf("}\n"));
    assert.ok(root.includes("  --lz-paper: color-mix(in oklab, #faf7f0 92%, #23399a);\n"), root);
    assert.ok(root.indexOf("--lz-font-text") < root.indexOf("--lz-radius-s"), root);
    assert.ok(root.includes(`  --lz-radius-s: ${kitLook().axes.shape.pill["--lz-radius-s"]};\n`), root);
    assert.ok(tokens.includes(':root[data-theme="dark"] {\n  --lz-ink: #ecebe6;\n  --lz-paper: color-mix(in oklab, #111318 92%, #8fa3f0);\n'), tokens);
    assert.ok(!r.notes.some((n) => n.startsWith("Text contrast of")), r.notes.join("\n"));
  });
});

test("a mixed ground that drops ink under RV2 is still written, with the RV2 line", async () => {
  const grey = ["- Color: ink #666666", "- Color: paper #ffffff", "- Color: action #23399a", "- Font: Inter"];
  await withLook(grey, ["- preset: Studio"], async (cwd) => {
    const r = await add({ piece: "sample", cwd, componentsDir });
    assert.ok(r.written.length === 2);
    assert.ok(r.notes.some((n) => /^Text contrast of ink on surface-3 is [\d.]+:1 under ground tinted, under 4\.5 \(RV2\); check-design will fail it\.$/.test(n)), r.notes.join("\n"));
  });
});

test("ground dark says the piece opens dark and writes the light pin block", async () => {
  await withLook(null, ["- preset: Circuit"], async (cwd) => {
    const r = await add({ piece: "sample", cwd, componentsDir });
    assert.ok(r.notes.includes('The piece opens dark; <html data-theme="light"> pins it to light.'), r.notes.join("\n"));
    assert.ok(!r.notes.includes(PIN_LIGHT), r.notes.join("\n"));
    const tokens = await fs.readFile(path.join(cwd, "lazuli", "tokens.css"), "utf8");
    assert.ok(tokens.includes(":root {\n  --lz-ink: #ecebe6;\n  --lz-paper: #111318;\n"), tokens);
    assert.ok(tokens.endsWith(':root[data-theme="light"] {\n  --lz-ink: #1a1a1a;\n  --lz-paper: #faf7f0;\n  --lz-action: #23399a;\n  --lz-action-ink: #faf7f0;\n}\n'), tokens);
    assert.ok(!tokens.includes("prefers-color-scheme"), tokens);
  });
});

test("an unknown Look value is named once and the note says the line was not used", async () => {
  await withLook(null, ["- preset: Swiss", "- texture: velvet"], async (cwd) => {
    const r = await add({ piece: "sample", cwd, componentsDir });
    assert.ok(r.notes.includes('Look: "texture: velvet" names texture value velvet; the values are plain, grain, halftone, grid, mesh, dither'), r.notes.join("\n"));
    assert.ok(!r.notes.some((n) => n.startsWith("## Look")), r.notes.join("\n"));
  });
});

test("a missing axis after an unknown value says the line names no value", async () => {
  await withLook(null, ["- shape: blobby", "- depth: flat", "- type: grotesk", "- density: regular", "- motion: calm", "- texture: plain", "- ground: light"], async (cwd) => {
    const r = await add({ piece: "sample", cwd, componentsDir });
    assert.ok(r.notes.includes("## Look: the shape line names no shape value, so it takes the Classic value crisp."), r.notes.join("\n"));
    assert.ok(!r.notes.some((n) => n.startsWith("## Look has no line")), r.notes.join("\n"));
  });
});

test("a surface pair is read only where the written CSS paints on that surface: a 1.1 default under Classic gets the paper line alone", async () => {
  const grey = ["- Color: ink #6e6e6e", "- Color: paper #ffffff", "- Color: action #23399a", "- Font: Inter"];
  await withLook(grey, ["- preset: Classic"], async (cwd) => {
    const r = await add({ piece: "hero", cwd });
    assert.ok(!r.notes.some((n) => /^Text contrast of ink on surface-/.test(n)), r.notes.join("\n"));
    const sample = await add({ piece: "sample", cwd, componentsDir, force: true });
    assert.ok(sample.notes.some((n) => /^Text contrast of ink on surface-3 is [\d.]+:1 under ground light, under 4\.5 \(RV2\); check-design will fail it\.$/.test(n)), sample.notes.join("\n"));
  });
});

test("ground light reads ink on the surfaces against RV2 too", async () => {
  const grey = ["- Color: ink #6e6e6e", "- Color: paper #ffffff", "- Color: action #23399a", "- Font: Inter"];
  await withLook(grey, ["- preset: Swiss"], async (cwd) => {
    const r = await add({ piece: "sample", cwd, componentsDir });
    assert.ok(r.notes.some((n) => /^Text contrast of ink on surface-3 is [\d.]+:1 under ground light, under 4\.5 \(RV2\); check-design will fail it\.$/.test(n)), r.notes.join("\n"));
  });
});


// --- Elements, the look chooser and --look ------------------------------------------------------------------

// The fixture LAZULI.md with its ## Look block removed, the mode set, and the Brand replaced when given.
async function withNoLook({ mode = "delegate", brand = null } = {}, fn) {
  await withProject(brand, async (cwd) => {
    const file = path.join(cwd, "LAZULI.md");
    const text = (await fs.readFile(file, "utf8")).replace("## Look\n\n- preset: Classic\n\n", "").replace("## Mode\n\ndelegate\n", `## Mode\n\n${mode}\n`);
    await fs.writeFile(file, text);
    await fn(cwd, file);
  });
}

// The text of a LAZULI.md with its ## Look section (heading to the next heading) taken out.
const withoutLook = (text) => text.replace(/## Look\n[\s\S]*?(?=\n## |$)/, "");

test("an element writes its CSS, its script and the motion runtime, each with its hash note, and prints the scripts to load", async () => {
  await withProject(null, async (cwd) => {
    const r = await add({ piece: "sample", cwd, componentsDir: elementsDir });
    const dir = path.join(cwd, "lazuli");
    assert.deepEqual(r.written, ["tokens.css", "sample.css", "lazuli-motion.js", "sample.js"].map((f) => path.join(dir, f)));
    const runtime = await fs.readFile(new URL("../components/runtime/lazuli-motion.js", import.meta.url), "utf8");
    const js = await fs.readFile(path.join(elementsDir, "elements", "sample", "sample.js"), "utf8");
    for (const [name, label, body] of [["lazuli-motion.js", "lazuli-motion", runtime], ["sample.js", "sample", js]]) {
      const text = await fs.readFile(path.join(dir, name), "utf8");
      const h = headerOf(text);
      assert.equal(h.first, `/* Lazuli ${label} ${pkg.version} sha256-${h.hash} */`);
      assert.equal(text.slice(text.indexOf("\n") + 1), body);
    }
    const css = await fs.readFile(path.join(dir, "sample.css"), "utf8");
    assert.equal(headerOf(css).first, `/* Lazuli sample ${pkg.version} sha256-${headerOf(css).hash} */`);
    assert.equal(r.markup, '<button type="button" class="sample" data-element="sample" data-form="solid" data-size="m">{{label}}</button>');
    assert.deepEqual(r.slots, ["label"]);
    assert.deepEqual(r.look, { axes: kitLook().presets.Classic, source: "LAZULI.md" });
    assert.equal(r.exit, 0);
    assert.ok(r.notes.includes('The look\'s motion is still: put data-lz-motion="still" on <html>, so the motion runtime keeps every element at rest.'), r.notes.join("\n"));
    assert.equal(
      formatAdd(r),
      'Fill these slots with real copy: label\nLink the stylesheets in this order: lazuli/tokens.css, lazuli/sample.css\nLoad the scripts in this order: <script type="module" src="lazuli/lazuli-motion.js"></script> <script type="module" src="lazuli/sample.js"></script>',
    );
    // An edited script is refused like any file add wrote.
    await fs.appendFile(path.join(dir, "sample.js"), "// mine\n");
    await rejects(add({ piece: "sample", cwd, componentsDir: elementsDir }), [EDITED(path.join("lazuli", "sample.js"))]);
  });
});

test("--form picks the form, an unknown form exits 2 naming the forms, and --layout and --form go with their own kind", async () => {
  await withProject(null, async (cwd) => {
    const r = await add({ piece: "sample", form: "quiet", cwd, componentsDir: elementsDir });
    assert.ok(r.markup.startsWith('<button type="button" class="sample" data-element="sample" data-form="quiet" '), r.markup);
    await rejects(add({ piece: "sample", form: "loud", cwd, componentsDir: elementsDir }), ['Element sample has no form "loud". Forms: solid, quiet.']);
    await rejects(add({ piece: "sample", layout: "split", cwd, componentsDir: elementsDir }), ["--layout goes with a section; sample is an element, which takes --form."]);
    await rejects(add({ piece: "sample", form: "quiet", cwd, componentsDir }), ["--form goes with an element; sample is a section, which takes --layout."]);
    await rejects(add({ piece: "sample", layout: "split", cwd, componentsDir }), ['Section sample has no layout "split". Layouts: default.']);
    const out = spawnSync(process.execPath, [bin, "add", "sample", "--form", "loud"], { encoding: "utf8", cwd, env: { ...process.env, LAZULI_COMPONENTS_DIR: elementsDir } });
    assert.equal(out.status, 2);
    assert.equal(out.stderr.trim(), 'Element sample has no form "loud". Forms: solid, quiet.');
  });
});

// A section with a default layout and a split layout that uses the stamp element.
const layoutsDir = path.join(scratch, "layouts");
await fs.cp(fileURLToPath(new URL("./fixtures/components-loader/layouts", import.meta.url)), layoutsDir, { recursive: true });
const kitFile = (...p) => fs.readFile(path.join(layoutsDir, "sample", ...p), "utf8");

test("--list and --json give the variants each layout takes", async () => {
  const text = await listPieces({ componentsDir: layoutsDir });
  assert.ok(text.split("\n").includes("    layouts: default (variants sample-standoff, sample-bleed), split (variants sample-standoff)"), text);
  const section = JSON.parse(await listPieces({ componentsDir: layoutsDir, json: true })).find((x) => x.kind === "section");
  assert.deepEqual(section.layouts, [
    { id: "default", variants: ["sample-standoff", "sample-bleed"] },
    { id: "split", variants: ["sample-standoff"] },
  ]);
});

test("--layout writes the default CSS followed by the layout CSS and gives the layout markup", async () => {
  await withProject(null, async (cwd) => {
    const file = path.join(cwd, "lazuli", "sample.css");
    const r = await add({ piece: "sample", layout: "split", cwd, componentsDir: layoutsDir });
    assert.equal(r.markup, (await kitFile("layouts", "split.html")).trim());
    const css = await fs.readFile(file, "utf8");
    assert.equal(headerOf(css).first, `/* Lazuli sample layout split ${pkg.version} sha256-${headerOf(css).hash} */`);
    assert.equal(css.slice(css.indexOf("\n") + 1), `${(await kitFile("sample.css")).trimEnd()}\n\n${(await kitFile("layouts", "split.css")).trimEnd()}\n`);
    // Naming the default layout is the same as naming none.
    const named = await add({ piece: "sample", layout: "default", cwd, componentsDir: layoutsDir });
    const namedCss = await fs.readFile(file, "utf8");
    const plain = await add({ piece: "sample", cwd, componentsDir: layoutsDir });
    assert.equal(await fs.readFile(file, "utf8"), namedCss);
    assert.equal(named.markup, plain.markup);
    assert.equal(headerOf(namedCss).first, `/* Lazuli sample ${pkg.version} sha256-${headerOf(namedCss).hash} */`);
    await rejects(add({ piece: "sample", layout: "card", cwd, componentsDir: layoutsDir }), ['Section sample has no layout "card". Layouts: default, split.']);
    assert.ok((await listPieces({ componentsDir: layoutsDir })).includes("    layouts: default (variants sample-standoff, sample-bleed), split (variants sample-standoff)\n"));
  });
});

test("--layout takes only the variants the layout lists, after the layout CSS", async () => {
  await withProject(null, async (cwd) => {
    const r = await add({ piece: "sample", layout: "split", variant: "sample-standoff", cwd, componentsDir: layoutsDir });
    assert.equal(r.markup, (await kitFile("layouts", "split.html")).trim());
    assert.ok(r.recordBreak.startsWith("lazuli record-break --rule UR3 "), r.recordBreak);
    const css = await fs.readFile(path.join(cwd, "lazuli", "sample.css"), "utf8");
    assert.equal(headerOf(css).first, `/* Lazuli sample layout split variant sample-standoff ${pkg.version} sha256-${headerOf(css).hash} */`);
    const parts = [await kitFile("sample.css"), await kitFile("layouts", "split.css"), await kitFile("variants", "sample-standoff.css")];
    assert.equal(css.slice(css.indexOf("\n") + 1), `${parts.map((p) => p.trimEnd()).join("\n\n")}\n`);
    await rejects(add({ piece: "sample", layout: "split", variant: "sample-bleed", cwd, componentsDir: layoutsDir }), [
      'Section sample, layout split, takes no variant "sample-bleed". Variants for this layout: sample-standoff.',
    ]);
  });
});

test("a variant with its own markup on another layout writes default, layout and variant CSS and gives the layout's markup for it", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli layouts "));
  try {
    await fs.cp(layoutsDir, dir, { recursive: true });
    const manifest = path.join(dir, "sample", "piece.yaml");
    await fs.writeFile(manifest, (await fs.readFile(manifest, "utf8")).replace("    elements: [stamp]\n    variants: [sample-standoff]", "    elements: [stamp]\n    variants: [sample-standoff, sample-bleed]"));
    const stamp = path.join(dir, "elements", "stamp", "element.yaml");
    await fs.writeFile(stamp, (await fs.readFile(stamp, "utf8")).replace("rules: [AO3]", "rules: [AO3, UC1]"));
    const bleedOnSplit = '<section data-piece="sample" class="sample sample--split sample--bleed">\n  <h1 class="sample__headline">{{headline}}</h1>\n</section>\n';
    await fs.mkdir(path.join(dir, "sample", "layouts", "split"));
    await fs.writeFile(path.join(dir, "sample", "layouts", "split", "sample-bleed.html"), bleedOnSplit);
    const own = (...p) => fs.readFile(path.join(dir, "sample", ...p), "utf8");
    await withProject(null, async (cwd) => {
      const r = await add({ piece: "sample", layout: "split", variant: "sample-bleed", cwd, componentsDir: dir });
      assert.equal(r.markup, bleedOnSplit.trim());
      assert.ok(r.recordBreak.startsWith("lazuli record-break --rule UC1 "), r.recordBreak);
      const css = await fs.readFile(path.join(cwd, "lazuli", "sample.css"), "utf8");
      assert.equal(headerOf(css).first, `/* Lazuli sample layout split variant sample-bleed ${pkg.version} sha256-${headerOf(css).hash} */`);
      const parts = [await own("sample.css"), await own("layouts", "split.css"), await own("variants", "sample-bleed.css")];
      assert.equal(css.slice(css.indexOf("\n") + 1), `${parts.map((p) => p.trimEnd()).join("\n\n")}\n`);
      // On the default layout the variant keeps its own markup, variants/sample-bleed.html.
      const d = await add({ piece: "sample", variant: "sample-bleed", cwd, componentsDir: dir });
      assert.equal(d.markup, (await own("variants", "sample-bleed.html")).trim());
    });
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("lazuli add cta --layout poster exits 2 naming the layouts of cta", async () => {
  await withProject(null, async (cwd) => {
    const out = spawnSync(process.execPath, [bin, "add", "cta", "--layout", "poster"], { encoding: "utf8", cwd });
    assert.equal(out.status, 2, out.stderr);
    assert.equal(out.stderr.trim(), 'Section cta has no layout "poster". Layouts: default, split-image, card, inline-email, sticky-bar, closing-statement.');
    await assert.rejects(fs.access(path.join(cwd, "lazuli")));
  });
});

test("an element variant appends its CSS and prints its record-break command", async () => {
  await withProject(null, async (cwd) => {
    const r = await add({ piece: "sample", variant: "sample-standoff", cwd, componentsDir: elementsDir });
    const css = await fs.readFile(path.join(cwd, "lazuli", "sample.css"), "utf8");
    assert.equal(headerOf(css).first, `/* Lazuli sample variant sample-standoff ${pkg.version} sha256-${headerOf(css).hash} */`);
    assert.ok(css.trimEnd().endsWith("margin-inline-start: calc(var(--lz-space) * 8);\n}"), css);
    assert.ok(r.recordBreak.startsWith("lazuli record-break --rule UR3 "), r.recordBreak);
    assert.equal(r.effectLine, "The effect is the break_effect of rule UR3.");
  });
});

test("an edited tokens.css is still refused when an element is added", async () => {
  await withProject(null, async (cwd) => {
    await add({ piece: "sample", cwd, componentsDir: elementsDir });
    const tokensFile = path.join(cwd, "lazuli", "tokens.css");
    await fs.appendFile(tokensFile, ":root { --mine: 1; }\n");
    await rejects(add({ piece: "sample", cwd, componentsDir: elementsDir }), [EDITED(path.join("lazuli", "tokens.css"))]);
    assert.ok((await fs.readFile(tokensFile, "utf8")).includes("--mine"));
  });
});

test("--look Studio writes - preset: Studio under ## Look and leaves the rest of LAZULI.md byte for byte", async () => {
  await withProject(null, async (cwd) => {
    const file = path.join(cwd, "LAZULI.md");
    const before = await fs.readFile(file, "utf8");
    const r = await add({ piece: "sample", look: "Studio", cwd, componentsDir });
    const after = await fs.readFile(file, "utf8");
    assert.equal(withoutLook(after), withoutLook(before));
    assert.ok(after.includes("## Look\n\n- preset: Studio\n\n## Goals"), after);
    assert.deepEqual(r.look, { axes: kitLook().presets.Studio, source: "flag" });
    assert.deepEqual(parseLazuliMd(after).look, { axes: kitLook().presets.Studio, preset: "Studio", history: "on" });
    const tokens = await fs.readFile(path.join(cwd, "lazuli", "tokens.css"), "utf8");
    assert.ok(tokens.includes(`  --lz-radius-s: ${kitLook().axes.shape.pill["--lz-radius-s"]};\n`), tokens);
    // The next run reads it from LAZULI.md and writes nothing there.
    const again = await add({ piece: "sample", cwd, componentsDir });
    assert.equal(again.look.source, "LAZULI.md");
    assert.equal(await fs.readFile(file, "utf8"), after);
  });
});

test("--look shape=pill,ground=dark writes the two axis lines after the preset, which they change", async () => {
  await withProject(null, async (cwd) => {
    const file = path.join(cwd, "LAZULI.md");
    const before = await fs.readFile(file, "utf8");
    const r = await add({ piece: "sample", look: "shape=pill,ground=dark", cwd, componentsDir });
    const after = await fs.readFile(file, "utf8");
    assert.equal(withoutLook(after), withoutLook(before));
    assert.ok(after.includes("## Look\n\n- preset: Classic\n- shape: pill\n- ground: dark\n\n## Goals"), after);
    assert.deepEqual(r.look, { axes: { ...kitLook().presets.Classic, shape: "pill", ground: "dark" }, source: "flag" });
    assert.ok(r.notes.includes('The piece opens dark; <html data-theme="light"> pins it to light.'), r.notes.join("\n"));
    // Changing one axis again changes its line where it is and keeps the other.
    const again = await add({ piece: "sample", look: "shape=soft", cwd, componentsDir });
    assert.ok((await fs.readFile(file, "utf8")).includes("## Look\n\n- preset: Classic\n- shape: soft\n- ground: dark\n\n## Goals"));
    assert.ok(again.notes.includes("--look changed ## Look in LAZULI.md: shape pill to soft."), again.notes.join("\n"));
  });
});

test("--look names an unknown preset, axis or value with the allowed ones and writes nothing", async () => {
  await withProject(null, async (cwd) => {
    const presets = Object.keys(kitLook().presets).join(", ");
    await rejects(add({ piece: "sample", look: "Velvet", cwd, componentsDir }), [`--look names the preset "Velvet", which is not a preset. Presets: ${presets}.`]);
    await rejects(add({ piece: "sample", look: "colour=red", cwd, componentsDir }), ['--look names the axis "colour", which is not an axis. Axes: shape, depth, type, density, motion, texture, ground.']);
    await rejects(add({ piece: "sample", look: "shape=blob", cwd, componentsDir }), ["--look shape=blob: the shape values are straight, crisp, soft, round, pill, squircle, cut."]);
    await assert.rejects(fs.access(path.join(cwd, "lazuli")));
  });
});

test("a 1.1 project with no ## Look gets Classic with the exact note, and an edited 1.1 file is still refused", async () => {
  await withNoLook({}, async (cwd, file) => {
    // The goal's Target page holds the 1.1 call to action.
    await fs.writeFile(path.join(cwd, "index.html"), '<!doctype html><main><section data-piece="cta" class="cta"></section></main>\n');
    const before = await fs.readFile(file, "utf8");
    const r = await add({ piece: "cta", cwd });
    assert.ok(r.notes.includes("No ## Look in LAZULI.md and this project holds Lazuli 1.1 pieces, so the Classic look was written; lazuli suggest-look offers new looks."), r.notes.join("\n"));
    assert.deepEqual(r.look, { axes: kitLook().presets.Classic, source: "classic" });
    const after = await fs.readFile(file, "utf8");
    assert.equal(after, before.replace("- Font: Inter (text)\n", "- Font: Inter (text)\n\n## Look\n\n- preset: Classic\n"));
    const tokens = await fs.readFile(path.join(cwd, "lazuli", "tokens.css"), "utf8");
    assert.ok(tokens.includes(classicLines().join("\n")), tokens);
    const cta = path.join(cwd, "lazuli", "cta.css");
    await fs.appendFile(cta, ".mine { gap: 1rem; }\n");
    await rejects(add({ piece: "cta", cwd }), [EDITED(path.join("lazuli", "cta.css"))]);
  });
});

test("a project whose lazuli/ folder holds a 1.1 section file gets Classic too", async () => {
  await withNoLook({}, async (cwd, file) => {
    await add({ piece: "cta", cwd, look: "Classic" });
    await fs.writeFile(file, (await fs.readFile(file, "utf8")).replace("\n## Look\n\n- preset: Classic\n", ""));
    const r = await add({ piece: "sample", cwd, componentsDir });
    assert.equal(r.look.source, "classic");
  });
});

test("a 1.1 section in an HTML page of the project folder or of the --into folder, named by no goal, gets Classic too", async () => {
  await withNoLook({}, async (cwd, file) => {
    const text = await fs.readFile(file, "utf8");
    const page = '<!doctype html><main><section data-piece="hero" class="hero"></section></main>\n';
    // A page further down is not read: only the two folders add writes for.
    await fs.mkdir(path.join(cwd, "old", "pages"), { recursive: true });
    await fs.writeFile(path.join(cwd, "old", "pages", "about.html"), page);
    assert.equal((await add({ piece: "sample", cwd, componentsDir, inline: true })).look.source, "chosen");
    await fs.writeFile(path.join(cwd, "about.html"), page);
    assert.equal((await add({ piece: "sample", cwd, componentsDir, inline: true })).look.source, "classic");
    await fs.rm(path.join(cwd, "about.html"));
    await fs.mkdir(path.join(cwd, "site"));
    await fs.writeFile(path.join(cwd, "site", "about.html"), page);
    assert.equal((await add({ piece: "sample", cwd, componentsDir, into: "site" })).look.source, "classic");
    assert.equal(await fs.readFile(file, "utf8"), text.replace("- Font: Inter (text)\n", "- Font: Inter (text)\n\n## Look\n\n- preset: Classic\n"));
  });
});

test("delegate mode with no ## Look writes the chosen look with the exact note", async () => {
  await withNoLook({}, async (cwd, file) => {
    const before = await fs.readFile(file, "utf8");
    const r = await add({ piece: "sample", cwd, componentsDir });
    const md = parseLazuliMd(before);
    const chosen = chooseLook({ history: [], seed: seedOf(path.resolve(cwd)), brand: md.brand, hasDark: true });
    assert.ok(r.notes.includes(`No ## Look in LAZULI.md, so the look ${chosen.preset} was chosen and written: ${axisValues(chosen.axes)}. It is the first of the three looks lazuli suggest-look --seed ${seedOf(path.resolve(cwd))} gives.`), r.notes.join("\n"));
    assert.ok(/^shape \w+, depth \w+, type \w+, density \w+, motion \w+, texture \w+, ground \w+$/.test(axisValues(chosen.axes)));
    assert.deepEqual(r.look, { axes: chosen.axes, source: "chosen" });
    assert.equal(await fs.readFile(file, "utf8"), before.replace("- Font: Inter (text)\n", `- Font: Inter (text)\n\n## Look\n\n- preset: ${chosen.preset}\n`));
  });
});

test("the proposals leave out Classic, a dark ground with no dark Brand lines, and a type the Brand fonts cannot carry", () => {
  const brand = brandOf(LIGHT);
  const presets = kitLook().presets;
  for (let seed = 0; seed < 12; seed++) {
    const looks = proposeLooks({ history: [], seed, brand, hasDark: false });
    assert.equal(new Set(looks.map((l) => l.preset)).size, 3);
    for (const l of looks) {
      assert.notEqual(l.preset, "Classic");
      assert.notEqual(l.axes.ground, "dark");
      assert.ok(!["serif", "mono", "condensed"].includes(l.axes.type), l.preset);
      assert.deepEqual(l.axes, presets[l.preset]);
    }
    assert.deepEqual(proposeLooks({ history: [], seed, brand, hasDark: false }), looks);
    assert.deepEqual(chooseLook({ history: [], seed, brand, hasDark: false }), looks[0]);
  }
});

test("director mode with no ## Look exits 2 with three proposals and writes nothing", async () => {
  await withNoLook({ mode: "director" }, async (cwd, file) => {
    const before = await fs.readFile(file, "utf8");
    const r = await add({ piece: "sample", cwd, componentsDir });
    assert.equal(r.exit, 2);
    assert.deepEqual(r.written, []);
    const looks = proposeLooks({ history: [], seed: seedOf(path.resolve(cwd)), brand: parseLazuliMd(before).brand, hasDark: true });
    assert.deepEqual(r.notes, [
      `No ## Look in LAZULI.md and the mode is director, so nothing was written. Three looks for this project (lazuli suggest-look --seed ${seedOf(path.resolve(cwd))} gives the same three):`,
      ...looks.map((l) => `--look ${l.preset}: ${axisValues(l.axes)}`),
      "Run add again with the look the person chooses, or with --look axis=value,... for a look of their own.",
    ]);
    const out = cli(["add", "sample"], cwd);
    assert.equal(out.status, 2);
    assert.equal(out.stdout, "");
    assert.equal(out.stderr.replace(/\r\n/g, "\n"), `${r.notes.join("\n")}\n`);
    assert.equal(await fs.readFile(file, "utf8"), before);
    await assert.rejects(fs.access(path.join(cwd, "lazuli")));
    // The person's choice goes through --look.
    const chosen = await add({ piece: "sample", cwd, componentsDir, look: looks[1].preset });
    assert.equal(chosen.exit, 0);
    assert.ok((await fs.readFile(file, "utf8")).includes(`## Look\n\n- preset: ${looks[1].preset}\n`));
  });
});

test("--look ground=tinted that drops a text pair under RV2 prints the RV2 line and still writes the tokens", async () => {
  const grey = ["- Color: ink #666666", "- Color: paper #ffffff", "- Color: action #23399a", "- Font: Inter"];
  await withProject(grey, async (cwd) => {
    const tinted = await add({ piece: "sample", cwd, componentsDir, look: "ground=tinted" });
    assert.equal(tinted.written.length, 2);
    assert.ok(tinted.notes.some((n) => /^Text contrast of ink on surface-3 is [\d.]+:1 under ground tinted, under 4\.5 \(RV2\); check-design will fail it\.$/.test(n)), tinted.notes.join("\n"));
  });
});

test("writeLook keeps every other line, the CRLF endings and the comment of an empty ## Look", () => {
  const crlf = "# P\r\n\r\n## Brand\r\n\r\n- Color: ink #111111\r\n\r\n## Look\r\n\r\n<!-- one line per axis -->\r\n\r\n## Mode\r\n\r\ndelegate\r\n";
  assert.equal(writeLook(crlf, { preset: "Swiss", axes: {} }), crlf.replace("<!-- one line per axis -->\r\n\r\n", "<!-- one line per axis -->\r\n\r\n- preset: Swiss\r\n\r\n"));
  const kept = "## Look\n\n- history: off\n- shape: soft\n";
  assert.equal(writeLook(kept, { preset: "Brut", axes: {} }), "## Look\n\n- history: off\n- preset: Brut\n");
  assert.equal(writeLook("# P\n", { preset: "Swiss", axes: {} }), "# P\n\n## Look\n\n- preset: Swiss\n");
  assert.throws(() => writeLook("## Look\n\n- shape: soft <!-- mine -->\n", { axes: { shape: "pill" } }), { code: "LOG_INPUT" });
});

// The sample element using a second element, note, that moves and has a script of its own.
async function usesKit() {
  const dir = path.join(scratch, "uses");
  await fs.rm(dir, { recursive: true, force: true });
  await fs.cp(path.join(good, "elements"), path.join(dir, "elements"), { recursive: true });
  const el = path.join(dir, "elements");
  await fs.mkdir(path.join(el, "note"));
  const manifest = (await fs.readFile(path.join(el, "sample", "element.yaml"), "utf8")).replace("id: sample", "id: note").replace("name: Sample", "name: Note").replace(/\nvariants:[\s\S]*$/, "\n");
  await fs.writeFile(path.join(el, "note", "element.yaml"), manifest);
  await fs.writeFile(path.join(el, "note", "note.html"), '<p data-element="note" data-form="solid" data-size="m">{{label}}</p>\n');
  await fs.writeFile(path.join(el, "note", "note.css"), (await fs.readFile(path.join(el, "sample", "sample.css"), "utf8")).replaceAll('"sample"', '"note"'));
  await fs.writeFile(path.join(el, "note", "note.js"), "// note script\n");
  await fs.appendFile(path.join(el, "sample", "element.yaml"), "uses: [note]\n");
  return dir;
}

test("an element that uses another writes the used element's CSS and script before its own", async () => {
  const kit = await usesKit();
  await withProject(null, async (cwd) => {
    const r = await add({ piece: "sample", cwd, componentsDir: kit });
    const dir = path.join(cwd, "lazuli");
    assert.deepEqual(r.written, ["tokens.css", "note.css", "sample.css", "lazuli-motion.js", "note.js", "sample.js"].map((f) => path.join(dir, f)));
    const css = await fs.readFile(path.join(dir, "note.css"), "utf8");
    assert.equal(headerOf(css).first, `/* Lazuli note ${pkg.version} sha256-${headerOf(css).hash} */`);
    assert.ok(css.includes('[data-element="note"]'));
    assert.ok(formatAdd(r).includes("\nLink the stylesheets in this order: lazuli/tokens.css, lazuli/note.css, lazuli/sample.css\n"), formatAdd(r));
    assert.ok(formatAdd(r).includes('src="lazuli/lazuli-motion.js"></script> <script type="module" src="lazuli/note.js"></script> <script type="module" src="lazuli/sample.js">'), formatAdd(r));
    const inline = await add({ piece: "sample", cwd, componentsDir: kit, inline: true });
    const at = (t) => inline.markup.indexOf(t);
    assert.ok(at('[data-element="note"] {') > 0 && at('[data-element="note"] {') < at('[data-element="sample"] {\n  display'), "the used CSS comes first");
    assert.ok(at("// note script") > at("window.lazuliMotion = Object.freeze") && at("// note script") < at("window.lazuliMotion.prefersStill()"), "the used script comes after the runtime, before the element's");
  });
});

test("--inline for an element holds the tokens, the element, the classic runtime and its script, with no import", async () => {
  await withProject(null, async (cwd) => {
    const r = await add({ piece: "sample", cwd, componentsDir: elementsDir, inline: true });
    assert.deepEqual(r.written, []);
    await assert.rejects(fs.access(path.join(cwd, "lazuli")));
    const runtime = await fs.readFile(new URL("../components/runtime/lazuli-motion.classic.js", import.meta.url), "utf8");
    assert.ok(r.markup.startsWith('<style>\n[data-element="sample"] {\n  --lz-ink: #1a1a1a;'), r.markup);
    assert.ok(r.markup.includes('\n<button type="button" class="sample" data-element="sample" data-form="solid" data-size="m">{{label}}</button>\n<script>\n'), r.markup);
    assert.ok(r.markup.includes(runtime.trimEnd()), "the classic runtime");
    assert.ok(r.markup.endsWith("el.dataset.still = String(window.lazuliMotion.prefersStill());\n}\n</script>"), r.markup.slice(-200));
    assert.ok(!/\bimport\b/.test(r.markup), "no import");
  });
});

test("an element added with --inline works from file://, and with JavaScript off nothing stays hidden", { skip: noBrowser }, async () => {
  await withProject(null, async (cwd) => {
    const r = await add({ piece: "sample", cwd, componentsDir: elementsDir, inline: true });
    const page = path.join(cwd, "page.html");
    await fs.writeFile(page, `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Sample</title></head><body><main>${r.markup.replace("{{label}}", "Book a repair")}</main></body></html>\n`);
    for (const javaScriptEnabled of [true, false]) {
      const context = await (await sharedBrowser()).newContext({ viewport: { width: 1280, height: 800 }, javaScriptEnabled });
      try {
        const tab = await context.newPage();
        const errors = [];
        tab.on("pageerror", (e) => errors.push(e.message));
        tab.on("console", (m) => m.type() === "error" && errors.push(m.text()));
        await tab.goto(pathToFileURL(page).href, { waitUntil: "load" });
        const state = await tab.evaluate(() => {
          const el = document.querySelector('[data-element="sample"]');
          const s = getComputedStyle(el);
          return { runtime: typeof window.lazuliMotion, still: el.dataset.still ?? null, visible: s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0 && el.getBoundingClientRect().height > 0 };
        });
        assert.deepEqual(errors, []);
        assert.equal(state.visible, true);
        if (javaScriptEnabled) assert.deepEqual([state.runtime, state.still], ["object", "false"]);
        else assert.deepEqual([state.runtime, state.still], ["undefined", null]);
      } finally {
        await context.close();
      }
    }
  });
});

test("no name in the kit is both an element and a section, so add always knows which to place", async () => {
  const kit = JSON.parse(await listPieces({ json: true }));
  const elementIds = new Set(kit.filter((e) => e.kind === "element").map((e) => e.id));
  assert.deepEqual(kit.filter((e) => e.kind === "section" && elementIds.has(e.id)).map((e) => e.id), []);
});

// --- Mode wording, inline notes, 1.1 detection, form and variant markup, module files over http -----------

test("with no ## Mode, or a Mode that is neither word, add asks as in director mode and says why", async () => {
  for (const mode of ["", "sometimes"]) {
    await withNoLook({ mode }, async (cwd, file) => {
      if (mode === "") await fs.writeFile(file, (await fs.readFile(file, "utf8")).replace("## Mode\n\n\n", ""));
      const r = await add({ piece: "sample", cwd, componentsDir });
      assert.equal(r.exit, 2);
      assert.equal(r.notes[0], `No ## Look in LAZULI.md and ## Mode does not say director or delegate, so add asks as in director mode and nothing was written. Three looks for this project (lazuli suggest-look --seed ${seedOf(path.resolve(cwd))} gives the same three):`);
      await assert.rejects(fs.access(path.join(cwd, "lazuli")));
    });
  }
});

test("--inline with no ## Look says the look was used and LAZULI.md is unchanged", async () => {
  await withNoLook({}, async (cwd, file) => {
    const before = await fs.readFile(file, "utf8");
    const r = await add({ piece: "sample", cwd, componentsDir, inline: true });
    const chosen = chooseLook({ history: [], seed: seedOf(path.resolve(cwd)), brand: parseLazuliMd(before).brand, hasDark: true });
    assert.ok(
      r.notes.includes(`No ## Look in LAZULI.md, so the look ${chosen.preset} was chosen and used: ${axisValues(chosen.axes)}. It is the first of the three looks lazuli suggest-look --seed ${seedOf(path.resolve(cwd))} gives. --inline writes no file, so LAZULI.md is unchanged.`),
      r.notes.join("\n"),
    );
    assert.equal(await fs.readFile(file, "utf8"), before);
  });
});

test("an empty lazuli/ folder, or one holding only element files, is not a 1.1 project", async () => {
  await withNoLook({}, async (cwd, file) => {
    const text = await fs.readFile(file, "utf8");
    await fs.mkdir(path.join(cwd, "lazuli"));
    assert.equal((await add({ piece: "sample", cwd, componentsDir, inline: true })).look.source, "chosen");
    await add({ piece: "sample", cwd, componentsDir: elementsDir });
    await fs.writeFile(file, text);
    assert.deepEqual((await fs.readdir(path.join(cwd, "lazuli"))).sort(), ["lazuli-motion.js", "sample.css", "sample.js", "tokens.css"]);
    assert.equal((await add({ piece: "sample", cwd, componentsDir: elementsDir, inline: true })).look.source, "chosen");
  });
});

test("an element variant with its own markup and a form with its own markup together exit 2 naming both", async () => {
  const kit = path.join(scratch, "form-and-variant");
  await fs.cp(elementsDir, kit, { recursive: true });
  const el = path.join(kit, "elements", "sample");
  await fs.mkdir(path.join(el, "forms"), { recursive: true });
  await fs.writeFile(path.join(el, "forms", "quiet.html"), '<button type="button" class="sample sample--quiet" data-element="sample" data-form="quiet">{{label}}</button>\n');
  await fs.writeFile(path.join(el, "variants", "sample-standoff.html"), '<button type="button" class="sample sample--standoff" data-element="sample">{{label}}</button>\n');
  await withProject(null, async (cwd) => {
    await rejects(add({ piece: "sample", form: "quiet", variant: "sample-standoff", cwd, componentsDir: kit }), [
      "Element sample: variant sample-standoff has its own markup and form quiet has its own markup (forms/quiet.html), so add cannot use both. Add the variant with another form, or the form without the variant.",
    ]);
    const solid = await add({ piece: "sample", variant: "sample-standoff", cwd, componentsDir: kit });
    assert.equal(solid.markup, '<button type="button" class="sample sample--standoff" data-element="sample" data-form="solid">{{label}}</button>');
    const quiet = await add({ piece: "sample", form: "quiet", cwd, componentsDir: kit });
    assert.ok(quiet.markup.startsWith('<button type="button" class="sample sample--quiet"'), quiet.markup);
  });
});

test("the files add writes for an element work as modules on a page served over http", { skip: noBrowser }, async () => {
  await withProject(null, async (cwd) => {
    const r = await add({ piece: "sample", cwd, componentsDir: elementsDir });
    const scripts = formatAdd(r).split("\n").at(-1).replace("Load the scripts in this order: ", "");
    assert.equal(scripts, '<script type="module" src="lazuli/lazuli-motion.js"></script> <script type="module" src="lazuli/sample.js"></script>');
    await fs.writeFile(
      path.join(cwd, "page.html"),
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Sample</title><link rel="icon" href="data:,"><link rel="stylesheet" href="lazuli/tokens.css"><link rel="stylesheet" href="lazuli/sample.css"></head><body><main>${r.markup.replace("{{label}}", "Book a repair")}</main>${scripts}</body></html>\n`,
    );
    const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript" };
    const server = createServer(async (req, res) => {
      try {
        const file = path.join(cwd, decodeURIComponent(new URL(req.url, "http://x").pathname));
        if (!file.startsWith(cwd)) throw new Error("outside");
        const body = await fs.readFile(file);
        res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" });
        res.end(body);
      } catch {
        res.writeHead(404);
        res.end();
      }
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const context = await (await sharedBrowser()).newContext({ viewport: { width: 1280, height: 800 } });
    try {
      const tab = await context.newPage();
      const errors = [];
      tab.on("pageerror", (e) => errors.push(e.message));
      tab.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      await tab.goto(`http://127.0.0.1:${server.address().port}/page.html`, { waitUntil: "load" });
      await tab.waitForFunction(() => document.querySelector('[data-element="sample"]').dataset.still !== undefined);
      const state = await tab.evaluate(() => ({
        runtime: Object.keys(window.lazuliMotion ?? {}).sort(),
        still: document.querySelector('[data-element="sample"]').dataset.still,
        tokens: getComputedStyle(document.querySelector('[data-element="sample"]')).getPropertyValue("--lz-control-h").trim() !== "",
      }));
      assert.deepEqual(errors, []);
      assert.deepEqual(state, { runtime: ["flip", "marquee", "pointer", "prefersStill", "reveal", "spring", "stagger", "ticker"], still: "false", tokens: true });
    } finally {
      await context.close();
      await new Promise((resolve) => server.close(resolve));
    }
  });
});

test("a (code) Font feeds --lz-font-code, with ui-monospace and monospace after a bare name; with no code Font the token is ui-monospace, then monospace", async () => {
  const code = resolveTokens(brandOf([...LIGHT, "- Font: JetBrains Mono (code)"]));
  assert.equal(code["--lz-font-code"], '"JetBrains Mono", ui-monospace, monospace');
  assert.equal(code["--lz-font-display"], '"Satoshi", sans-serif');
  assert.equal(code["--lz-font-text"], '"Inter", sans-serif');
  assert.equal(resolveTokens(brandOf([...LIGHT, "- Font: Berkeley Mono, ui-monospace, monospace (code)"]))["--lz-font-code"], "Berkeley Mono, ui-monospace, monospace");
  assert.equal(resolveTokens(brandOf(LIGHT))["--lz-font-code"], "ui-monospace, monospace");
  await withProject([...LIGHT, "- Font: JetBrains Mono (code)"], async (cwd) => {
    await add({ piece: "sample", cwd, componentsDir });
    const tokens = await fs.readFile(path.join(cwd, "lazuli", "tokens.css"), "utf8");
    assert.ok(tokens.includes('  --lz-font-code: "JetBrains Mono", ui-monospace, monospace;\n'), tokens);
  });
});

// The fixture LAZULI.md with its ## Look lines replaced by these.
async function withHandLook(lookLines, fn) {
  await withProject(null, async (cwd) => {
    const file = path.join(cwd, "LAZULI.md");
    await fs.writeFile(file, (await fs.readFile(file, "utf8")).replace("## Look\n\n- preset: Classic\n", `## Look\n\n${lookLines.join("\n")}\n`));
    await fn(cwd, file);
  });
}
const P = kitLook().presets;

test("--look that repeats ## Look writes nothing there, and the axis lines written by hand after the preset stay", async () => {
  await withHandLook(["- preset: Brut", "- density: airy", "- ground: light"], async (cwd, file) => {
    const before = await fs.readFile(file, "utf8");
    for (const look of ["Brut", "density=airy", "shape=straight", "Brut,ground=light"]) {
      const r = await add({ piece: "sample", look, cwd, componentsDir });
      assert.equal(await fs.readFile(file, "utf8"), before, look);
      assert.deepEqual(r.look, { axes: { ...P.Brut, density: "airy", ground: "light" }, source: "flag" }, look);
      assert.ok(!r.notes.some((n) => n.includes("## Look")), r.notes.join("\n"));
    }
  });
});

test("--look with another preset changes the preset line in place, keeps the axis lines written by hand and says so", async () => {
  await withHandLook(["- preset: Brut", "- density: airy", "- ground: light"], async (cwd, file) => {
    const before = await fs.readFile(file, "utf8");
    const r = await add({ piece: "sample", look: "Swiss", cwd, componentsDir });
    const after = await fs.readFile(file, "utf8");
    assert.equal(after, before.replace("- preset: Brut\n", "- preset: Swiss\n"));
    const axes = { ...P.Swiss, density: "airy", ground: "light" };
    assert.deepEqual(r.look, { axes, source: "flag" });
    assert.deepEqual(parseLazuliMd(after).look.axes, axes);
    assert.ok(
      r.notes.includes(`--look changed ## Look in LAZULI.md: preset Brut to Swiss. These lines written after the preset still apply: - density: airy, - ground: light. The look is now ${axisValues(axes)}.`),
      r.notes.join("\n"),
    );
  });
});

test("--look with an axis changes that axis line in place, adds a line for an axis not written, and says what changed", async () => {
  await withHandLook(["- preset: Brut", "- density: airy", "- ground: light"], async (cwd, file) => {
    const before = await fs.readFile(file, "utf8");
    const r = await add({ piece: "sample", look: "density=compact,texture=grain", cwd, componentsDir });
    assert.equal(await fs.readFile(file, "utf8"), before.replace("- density: airy\n- ground: light\n", "- density: compact\n- ground: light\n- texture: grain\n"));
    assert.deepEqual(r.look, { axes: { ...P.Brut, density: "compact", ground: "light", texture: "grain" }, source: "flag" });
    assert.ok(r.notes.includes("--look changed ## Look in LAZULI.md: density airy to compact, texture plain to grain."), r.notes.join("\n"));
  });
});

test("--look with a preset over axis lines with no preset puts the preset first, so the lines written by hand still change it", async () => {
  await withHandLook(["- shape: soft", "- ground: dark"], async (cwd, file) => {
    const before = await fs.readFile(file, "utf8");
    const r = await add({ piece: "sample", look: "Studio", cwd, componentsDir });
    assert.equal(await fs.readFile(file, "utf8"), before.replace("- shape: soft\n", "- preset: Studio\n- shape: soft\n"));
    assert.deepEqual(r.look, { axes: { ...P.Studio, shape: "soft", ground: "dark" }, source: "flag" });
  });
});

test("--look with an axis whose only line sits above the preset adds the line after the preset, keeps the hand line and says what changes", async () => {
  await withHandLook(["- shape: soft", "- preset: Brut"], async (cwd, file) => {
    const before = await fs.readFile(file, "utf8");
    const r = await add({ piece: "sample", look: "shape=round", cwd, componentsDir });
    const after = await fs.readFile(file, "utf8");
    assert.equal(after, before.replace("- shape: soft\n- preset: Brut\n", "- shape: soft\n- preset: Brut\n- shape: round\n"));
    const axes = { ...P.Brut, shape: "round" };
    assert.deepEqual(parseLazuliMd(after).look.axes, axes);
    assert.deepEqual(r.look, { axes, source: "flag" });
    assert.ok(r.notes.includes("--look changed ## Look in LAZULI.md: shape straight to round."), r.notes.join("\n"));
    assert.ok(!r.notes.some((n) => n.includes(": .")), r.notes.join("\n"));
  });
});

test("--look with another preset says which hand lines still apply after it and which it overrides", async () => {
  await withHandLook(["- density: airy", "- preset: Brut", "- ground: light"], async (cwd, file) => {
    const before = await fs.readFile(file, "utf8");
    const r = await add({ piece: "sample", look: "Swiss,shape=soft", cwd, componentsDir });
    const after = await fs.readFile(file, "utf8");
    assert.equal(after, before.replace("- density: airy\n- preset: Brut\n- ground: light\n", "- density: airy\n- preset: Swiss\n- ground: light\n- shape: soft\n"));
    const axes = { ...P.Swiss, shape: "soft", ground: "light" };
    assert.deepEqual(parseLazuliMd(after).look.axes, axes);
    assert.ok(
      r.notes.includes(`--look changed ## Look in LAZULI.md: preset Brut to Swiss, shape straight to soft. These lines written after the preset still apply: - ground: light. These lines written before the preset are overridden by it: - density: airy. The look is now ${axisValues(axes)}.`),
      r.notes.join("\n"),
    );
  });
});

test("--look with --inline uses the changed look and leaves LAZULI.md as it was, and says so", async () => {
  await withHandLook(["- preset: Brut", "- density: airy"], async (cwd, file) => {
    const before = await fs.readFile(file, "utf8");
    const r = await add({ piece: "sample", look: "density=compact", inline: true, cwd, componentsDir });
    assert.equal(await fs.readFile(file, "utf8"), before);
    assert.deepEqual(r.look, { axes: { ...P.Brut, density: "compact" }, source: "flag" });
    assert.ok(r.notes.includes("--look changes ## Look: density airy to compact. --inline writes no file, so LAZULI.md is unchanged."), r.notes.join("\n"));
  });
});

test("--look with an empty ## Look writes it and says so", async () => {
  await withNoLook({}, async (cwd, file) => {
    const r = await add({ piece: "sample", look: "Swiss,shape=soft", cwd, componentsDir });
    assert.ok((await fs.readFile(file, "utf8")).includes("## Look\n\n- preset: Swiss\n- shape: soft\n"));
    assert.ok(r.notes.includes(`No ## Look in LAZULI.md, so the look given with --look was written: ${axisValues({ ...P.Swiss, shape: "soft" })}.`), r.notes.join("\n"));
  });
});

test("the version on the first line of every file add writes is package.json's, and add.mjs holds no version of its own", async () => {
  const source = await fs.readFile(new URL("../src/commands/add.mjs", import.meta.url), "utf8");
  assert.equal(/\b\d+\.\d+\.\d+\b/.test(source.replace(/\/\/.*$/gm, "")), false);
  await withProject(null, async (cwd) => {
    await add({ piece: "sample", cwd, componentsDir });
    assert.equal((await fs.readFile(path.join(cwd, "lazuli", "tokens.css"), "utf8")).split("\n")[0].split(" ")[3], pkg.version);
  });
});

// --- A piece on its own ground ---------------------------------------------------------------------------------

// A copy of the section whose bleed variant names a ground in its piece.yaml.
async function groundKit(ground) {
  const dir = await fs.mkdtemp(path.join(scratch, "ground "));
  await fs.cp(path.join(componentsDir, "sample"), path.join(dir, "sample"), { recursive: true });
  const file = path.join(dir, "sample", "piece.yaml");
  const text = await fs.readFile(file, "utf8");
  await fs.writeFile(file, text.replace("  - id: sample-bleed\n", `  - id: sample-bleed\n    ground: ${ground}\n`));
  return dir;
}
// The grounds tokens.css holds, read from the block each one opens with (its mode blocks follow it).
const groundsIn = (tokens) => [...tokens.matchAll(/^\[data-lz-ground="([a-z]+)"\] \{$/gm)].map((m) => m[1]);
const openTag = (markup) => markup.split("\n")[0];
const DARK_PAIR = "  --lz-ink: #ecebe6;\n  --lz-paper: #111318;\n  --lz-action: #8fa3f0;\n  --lz-action-ink: #111318;\n";

test("--ground dark on a light project marks the outer element and writes one scoped block with the dark pair, the surfaces and the tokens mixed from them", async () => {
  await withProject(null, async (cwd) => {
    const r = await add({ piece: "sample", ground: "dark", cwd, componentsDir });
    assert.ok(r.markup.startsWith('<section data-piece="sample" class="sample" data-lz-ground="dark">'), r.markup);
    const tokens = await fs.readFile(path.join(cwd, "lazuli", "tokens.css"), "utf8");
    assert.deepEqual(groundsIn(tokens), ["dark"], tokens);
    // The page's dark mode changes nothing on a piece that keeps the dark pair, so no mode block follows.
    assert.equal(tokens.match(/data-lz-ground/g).length, 1, tokens);
    const scoped = tokens.slice(tokens.indexOf('[data-lz-ground="dark"] {'));
    assert.ok(scoped.startsWith(`[data-lz-ground="dark"] {\n${DARK_PAIR}  --lz-surface-1: color-mix(in oklab, var(--lz-paper) 96%, var(--lz-ink));\n`), scoped);
    assert.ok(scoped.includes("\n  --lz-line: color-mix(in oklab, var(--lz-ink) "), scoped);
    assert.ok(!scoped.includes("--lz-font-text"), scoped);
    assert.ok(r.notes.includes('The piece sits on ground dark: data-lz-ground="dark" marks its outer element, the token CSS holds the ground under [data-lz-ground="dark"], and it keeps the dark colors in every mode.'), r.notes.join("\n"));
  });
});

test("the RV2 lines read the text pairs on the piece's own ground", async () => {
  const brand = [...LIGHT, "- Color: ink dark #777777", "- Color: paper dark #222222", "- Color: action dark #8fa3f0"];
  await withProject(brand, async (cwd) => {
    const page = await add({ piece: "sample", cwd, componentsDir });
    assert.ok(page.notes.some((n) => /^Text contrast of ink on paper is [\d.]+:1 under ground light in dark, under 4\.5 \(RV2\)/.test(n)), page.notes.join("\n"));
    const r = await add({ piece: "sample", ground: "dark", cwd, componentsDir });
    const text = r.notes.filter((n) => n.startsWith("Text contrast of"));
    assert.ok(text.length > 0 && text.every((n) => /^Text contrast of ink on [a-z0-9-]+ is [\d.]+:1 under ground dark, under 4\.5 \(RV2\); check-design will fail it\.$/.test(n)), text.join("\n"));
    assert.ok(text.some((n) => n.startsWith("Text contrast of ink on paper ")), text.join("\n"));
  });
});

test("a later piece with no ground keeps the grounds tokens.css already holds", async () => {
  await withProject(null, async (cwd) => {
    await add({ piece: "sample", ground: "dark", cwd, componentsDir });
    const r = await add({ piece: "sample", cwd, componentsDir });
    assert.ok(r.markup.startsWith('<section data-piece="sample" class="sample">'), r.markup);
    const tokens = await fs.readFile(path.join(cwd, "lazuli", "tokens.css"), "utf8");
    assert.deepEqual(groundsIn(tokens), ["dark"], tokens);
    await add({ piece: "sample", ground: "contrast", cwd, componentsDir });
    assert.deepEqual(groundsIn(await fs.readFile(path.join(cwd, "lazuli", "tokens.css"), "utf8")), ["dark", "contrast"]);
  });
});

test("a variant that names ground tinted is applied, follows the page's mode, and --ground wins over it", async () => {
  const dir = await groundKit("tinted");
  await withProject(null, async (cwd) => {
    const r = await add({ piece: "sample", variant: "sample-bleed", cwd, componentsDir: dir });
    assert.ok(openTag(r.markup).endsWith(' data-lz-ground="tinted">'), r.markup);
    const tokens = await fs.readFile(path.join(cwd, "lazuli", "tokens.css"), "utf8");
    assert.ok(tokens.includes('[data-lz-ground="tinted"] {\n  --lz-ink: #1a1a1a;\n  --lz-paper: color-mix(in oklab, #faf7f0 92%, #23399a);\n'), tokens);
    assert.ok(tokens.includes('@media (prefers-color-scheme: dark) {\n  :root:not([data-theme="light"]) [data-lz-ground="tinted"] {\n    --lz-ink: #ecebe6;\n    --lz-paper: color-mix(in oklab, #111318 92%, #8fa3f0);\n'), tokens);
    assert.ok(tokens.includes(':root[data-theme="dark"] [data-lz-ground="tinted"] {\n  --lz-ink: #ecebe6;\n  --lz-paper: color-mix(in oklab, #111318 92%, #8fa3f0);\n'), tokens);
    assert.ok(r.notes.includes('Variant sample-bleed sits on ground tinted: data-lz-ground="tinted" marks its outer element, the token CSS holds the ground under [data-lz-ground="tinted"], and it follows the page\'s light or dark mode.'), r.notes.join("\n"));
    const own = await add({ piece: "sample", variant: "sample-bleed", ground: "light", cwd, componentsDir: dir });
    assert.ok(openTag(own.markup).endsWith(' data-lz-ground="light">'), own.markup);
  });
});

test("an unknown ground is refused, from --ground or from a variant, and nothing is written", async () => {
  await withProject(null, async (cwd) => {
    await rejects(add({ piece: "sample", ground: "blue", cwd, componentsDir }), ["--ground blue: the ground values are light, dark, tinted, contrast."]);
    await rejects(add({ piece: "sample", cwd, componentsDir: await groundKit("blue") }), ["sample: variant sample-bleed names ground blue; the ground values are light, dark, tinted, contrast"]);
    await assert.rejects(fs.access(path.join(cwd, "lazuli")));
  });
});

test("ground dark for a piece on a Brand with no dark lines stops add naming the lines, and writes nothing", async () => {
  const lines = '"- Color: ink dark #ECEBE6", "- Color: paper dark #111318" and "- Color: action dark #8FA3F0"';
  await withProject(LIGHT, async (cwd) => {
    await rejects(add({ piece: "sample", ground: "dark", cwd, componentsDir }), [`--ground dark puts the piece on the dark pair, but ## Brand has no dark colors. Add the lines ${lines}.`]);
    await rejects(add({ piece: "sample", variant: "sample-bleed", cwd, componentsDir: await groundKit("dark") }), [
      `Variant sample-bleed puts the piece on the dark pair (ground: dark), but ## Brand has no dark colors. Add the lines ${lines}.`,
    ]);
    await assert.rejects(fs.access(path.join(cwd, "lazuli")));
  });
});

test("--ground with --inline marks the section and scopes the ground to it in every mode the page has", async () => {
  await withProject(null, async (cwd) => {
    const r = await add({ piece: "sample", ground: "dark", inline: true, cwd, componentsDir });
    const on = 'section[data-piece="sample"][data-lz-ground="dark"]';
    assert.ok(r.markup.startsWith('<section data-piece="sample" class="sample" data-lz-ground="dark">\n<style>\n'), r.markup);
    assert.ok(r.markup.includes(`\n${on} {\n${DARK_PAIR}`), r.markup);
    assert.ok(r.markup.includes(`  :root:not([data-theme="light"]) ${on} {\n${DARK_PAIR.replace(/^/gm, "  ")}`), r.markup);
    assert.ok(r.markup.includes(`:root[data-theme="dark"] ${on} {\n${DARK_PAIR}`), r.markup);
  });
});

test("the CLI takes --ground and names the grounds when the value is missing", async () => {
  await withProject(null, async (cwd) => {
    const r = cli(["add", "sample", "--ground", "dark"], cwd);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(r.stdout.startsWith('<section data-piece="sample" class="sample" data-lz-ground="dark">'), r.stdout);
    const none = cli(["add", "sample", "--ground"], cwd);
    assert.equal(none.status, 2);
    assert.ok(none.stderr.startsWith("--ground needs a ground: light, dark, tinted or contrast.\n"), none.stderr);
  });
});

test("a section on ground dark renders on the dark pair in a light page, under data-theme light too, and the surfaces mix on it", { skip: noBrowser }, async () => {
  await withProject(null, async (cwd) => {
    const r = await add({ piece: "sample", ground: "dark", cwd, componentsDir });
    const section = r.markup.replace("</section>", '<div class="probe" style="background: var(--lz-surface-1); border-top: 1px solid var(--lz-line)">x</div></section>');
    for (const theme of ["", ' data-theme="light"']) {
      await fs.writeFile(
        path.join(cwd, "page.html"),
        `<!doctype html><html lang="en"${theme}><head><meta charset="utf-8"><title>Ground</title><link rel="stylesheet" href="lazuli/tokens.css"><link rel="stylesheet" href="lazuli/sample.css"></head><body><div class="probe" style="background: var(--lz-surface-1); border-top: 1px solid var(--lz-line)">x</div>${section}</body></html>\n`,
      );
      const context = await (await sharedBrowser()).newContext({ viewport: { width: 1280, height: 800 } });
      try {
        const tab = await context.newPage();
        await tab.goto(pathToFileURL(path.join(cwd, "page.html")).href, { waitUntil: "load" });
        const read = await tab.evaluate(() => {
          // A lightness from 0 to 255: rgb() as the browser gives a plain color, oklab() as it gives a mix.
          const lum = (c) => {
            const n = c.match(/[\d.]+/g).map(Number);
            return c.startsWith("oklab") ? n[0] * 255 : (n[0] + n[1] + n[2]) / 3;
          };
          const [outside, inside] = [...document.querySelectorAll(".probe")].map((p) => getComputedStyle(p));
          const sec = getComputedStyle(document.querySelector("section"));
          return { page: lum(outside.backgroundColor), section: lum(sec.backgroundColor), surface: lum(inside.backgroundColor), lineOut: outside.borderTopColor, lineIn: inside.borderTopColor };
        });
        assert.ok(read.section < read.page / 2 && read.surface < read.page / 2, JSON.stringify(read));
        assert.notEqual(read.lineIn, read.lineOut, JSON.stringify(read));
      } finally {
        await context.close();
      }
    }
  });
});

test("an element takes the ground of what it sits in: --ground and an element variant's ground: are refused, and nothing is written", async () => {
  await withProject(null, async (cwd) => {
    await rejects(add({ piece: "sample", ground: "dark", cwd, componentsDir: elementsDir }), ["--ground puts a section on its own ground; an element takes the ground of what it sits in."]);
    const dir = await fs.mkdtemp(path.join(scratch, "element ground "));
    await fs.cp(elementsDir, dir, { recursive: true });
    const file = path.join(dir, "elements", "sample", "element.yaml");
    await fs.writeFile(file, (await fs.readFile(file, "utf8")).replace("  - id: sample-standoff\n", "  - id: sample-standoff\n    ground: dark\n"));
    await rejects(add({ piece: "sample", cwd, componentsDir: dir }), ["sample: variant sample-standoff names a ground; ground: is for section variants, and an element takes the ground of what it sits in"]);
    await assert.rejects(fs.access(path.join(cwd, "lazuli")));
  });
});

test("a piece on ground light or dark reads the action pair of that ground alone", async () => {
  const brand = ["- Color: ink #1a1a1a", "- Color: paper #faf7f0", "- Color: action #777777", "- Color: ink dark #ecebe6", "- Color: paper dark #111318", "- Color: action dark #8fa3f0", "- Font: Inter"];
  await withProject(brand, async (cwd) => {
    const page = await add({ piece: "sample", cwd, componentsDir });
    assert.ok(page.notes.some((n) => n.startsWith("Action text contrast is ") && n.includes(" on #777777, ")), page.notes.join("\n"));
    const dark = await add({ piece: "sample", ground: "dark", cwd, componentsDir });
    assert.ok(!dark.notes.some((n) => n.startsWith("Action text contrast is ")), dark.notes.join("\n"));
    assert.equal(dark.contrast.passes, true);
    assert.equal(dark.contrast.dark, undefined);
    const light = await add({ piece: "sample", ground: "light", cwd, componentsDir });
    assert.ok(light.notes.some((n) => n.startsWith("Action text contrast is ") && n.includes(" on #777777, ")), light.notes.join("\n"));
    assert.equal(light.contrast.dark, undefined);
  });
});

test("with --inline the ground note says the ground is scoped to the piece", async () => {
  await withProject(null, async (cwd) => {
    const r = await add({ piece: "sample", ground: "dark", inline: true, cwd, componentsDir });
    assert.ok(r.notes.includes('The piece sits on ground dark: data-lz-ground="dark" marks its outer element, its style holds the ground scoped to the piece, and it keeps the dark colors in every mode.'), r.notes.join("\n"));
  });
});
