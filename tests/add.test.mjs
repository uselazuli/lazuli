import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { add, formatAdd, listPieces, resolveTokens } from "../src/commands/add.mjs";
import { recordBreak } from "../src/commands/record-log.mjs";
import { parseLazuliMd } from "../src/project/lazuli-md.mjs";

const bin = fileURLToPath(new URL("../bin/lazuli.mjs", import.meta.url));
const componentsDir = fileURLToPath(new URL("./fixtures/components-loader/good", import.meta.url));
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
    await rejects(add({ piece: "nope", cwd, componentsDir }), ['Unknown piece "nope". Pieces: sample.']);
    await rejects(add({ piece: "sample", variant: "nope", cwd, componentsDir }), ['Piece sample has no variant "nope". Variants: sample-standoff, sample-bleed.']);
    const r = cli(["add", "nope"], cwd);
    assert.equal(r.status, 2);
    assert.ok(r.stderr.startsWith('Unknown piece "nope". Pieces: '), r.stderr);
  });
});

test("--list and --list --json print each piece with its effect, rules and variants", async () => {
  assert.equal(
    await listPieces({ componentsDir }),
    ["sample  One line leads the view.", "  rules: UR1, UR3, RV2", "  variants: sample-standoff (breaks UR3), sample-bleed (breaks UC1)"].join("\n"),
  );
  assert.deepEqual(JSON.parse(await listPieces({ componentsDir, json: true })), [
    {
      id: "sample",
      name: "Sample",
      effect: "One line leads the view.",
      hypothesis: "CH1",
      rules: ["UR1", "UR3", "RV2"],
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
