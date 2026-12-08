import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { toUrl, openBrowser, openTarget, offTop } from "../src/browser.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

test("toUrl keeps urls", () => {
  for (const u of ["http://a.com/x", "https://a.com/x", "file:///C:/a.html"]) {
    assert.equal(toUrl(u), u);
  }
});

test("toUrl converts windows path with spaces", () => {
  const url = toUrl(String.raw`C:\My Site\a.html`);
  assert.ok(url.startsWith("file:///C:/My%20Site/"), url);
});

test("toUrl turns a bare domain into https and localhost into http", () => {
  assert.ok(toUrl("example.com").startsWith("https://example.com"), toUrl("example.com"));
  assert.ok(toUrl("example.com/pricing").startsWith("https://example.com/pricing"));
  assert.ok(toUrl("localhost:3000").startsWith("http://localhost:3000"), toUrl("localhost:3000"));
  assert.ok(toUrl("127.0.0.1:8080/a").startsWith("http://127.0.0.1:8080/a"));
});

test("a bare image file name is a file, never a host; a domain path to an image stays https", async () => {
  const { mkdtemp, rm } = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const { resolveTarget } = await import("../src/browser.mjs");
  const dir = await mkdtemp(path.join(os.tmpdir(), "lazuli-url-"));
  try {
    for (const name of ["logo.png", "favicon.ico", "og.jpg", "og.jpeg", "x.webp", "y.gif"]) {
      assert.ok(toUrl(name, dir).startsWith("file:"), toUrl(name, dir));
      assert.throws(() => resolveTarget(name, dir), (err) => err.code === "FILE_NOT_FOUND" && err.message.includes(name));
    }
    assert.ok(toUrl("example.com/logo.png", dir).startsWith("https://example.com/logo.png"));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("toUrl resolves relative to a given folder", async () => {
  const { mkdtemp, writeFile, rm } = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const { pathToFileURL } = await import("node:url");
  const dir = await mkdtemp(path.join(os.tmpdir(), "lazuli-url-"));
  try {
    await writeFile(path.join(dir, "page.html"), "x");
    const expected = pathToFileURL(path.join(dir, "page.html")).href;
    assert.equal(toUrl("page.html", dir), expected);
    assert.equal(toUrl("./page.html", dir), expected);
    assert.ok(toUrl("example.com", dir).startsWith("https://example.com"));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("toUrl keeps file-like names as paths", () => {
  for (const t of ["index.html", "pages/a.html", "./site.com", "no-such-folder/page"]) {
    assert.ok(toUrl(t).startsWith("file:"), `${t} -> ${toUrl(t)}`);
  }
});

test("a strict CSP page is still measured for color and weight", { skip: noBrowser }, async () => {
  const browser = await sharedBrowser();
  const { measureColor } = await import("../src/measure/color.mjs");
  const { measureWeight } = await import("../src/measure/weight.mjs");
  const fixture = fileURLToPath(new URL("./fixtures/pages/strict-csp.html", import.meta.url));
  const page = await openTarget(browser, fixture, 800);
  try {
    const color = await measureColor(page);
    assert.ok(color.area.length > 0);
    assert.ok(color.contrast.some((c) => c.text.startsWith("Locked down")));
    const weight = await measureWeight(page);
    assert.ok(weight.order.length > 0);
  } finally {
    await page.context().close();
  }
});

test("openTarget opens fixture in folder with space", { skip: noBrowser }, async () => {
  const browser = await sharedBrowser();
  const fixture = fileURLToPath(
    new URL("./fixtures/pages/dir with space/plain.html", import.meta.url),
  );
  const page = await openTarget(browser, fixture, 800);
  try {
    assert.equal(await page.title(), "Lazuli Plain Fixture");
    assert.equal(page.viewportSize().width, 800);
    assert.equal(page.viewportSize().height, 900);
  } finally {
    await page.context().close();
  }
});

test("openTarget still option reduces motion", { skip: noBrowser }, async () => {
  const browser = await sharedBrowser();
  const fixture = fileURLToPath(new URL("./fixtures/pages/plain.html", import.meta.url));
  const page = await openTarget(browser, fixture, 400, { still: true });
  try {
    assert.equal(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches), true);
  } finally {
    await page.context().close();
  }
});

test("openBrowser launches every channel with software raster", async () => {
  const calls = [];
  await assert.rejects(
    openBrowser({
      launch: async (channel, args) => {
        calls.push([channel, args]);
        throw new Error("nope");
      },
    }),
    (err) => err.code === "BROWSER_NOT_FOUND",
  );
  assert.deepEqual(calls, [
    ["chrome", ["--disable-gpu"]],
    ["msedge", ["--disable-gpu"]],
  ]);
});

test("the shared browser runs without the GPU: started with the switch, rasterizing and compositing in software", { skip: noBrowser }, async () => {
  const session = await (await sharedBrowser()).newBrowserCDPSession();
  try {
    const { commandLine, gpu } = await session.send("SystemInfo.getInfo");
    assert.ok(commandLine.split(/\s+/).includes("--disable-gpu"), commandLine);
    // Chrome's feature status: "enabled..." when the GPU does the work, "disabled_..." or "unavailable_..." otherwise.
    const status = { rasterization: gpu.featureStatus.rasterization, gpu_compositing: gpu.featureStatus.gpu_compositing };
    assert.ok(!/^enabled/.test(status.rasterization) && !/^enabled/.test(status.gpu_compositing), JSON.stringify(status));
  } finally {
    await session.detach();
  }
});

test("openBrowser error is typed", async () => {
  await assert.rejects(
    openBrowser({ launch: async () => { throw new Error("nope"); } }),
    (err) => {
      assert.equal(err.code, "BROWSER_NOT_FOUND");
      assert.equal(err.name, "BrowserNotFoundError");
      assert.equal(err.message, "Lazuli needs Google Chrome or Microsoft Edge installed.");
      return true;
    },
  );
});

test("the pointer is left off the page after the reveal pass, so the top-left element is not in :hover", { skip: noBrowser }, async () => {
  const file = fileURLToPath(new URL("./fixtures/pages/hover-corner.html", import.meta.url));
  const page = await openTarget(await sharedBrowser(), file, 800);
  try {
    assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById("corner")).backgroundColor), "rgb(0, 0, 255)");
  } finally {
    await page.context().close();
  }
});

// A page that still moves after the reveal pass's last wheel (a smooth scroller here; on macOS the elastic bounce
// at the end of a page) must not carry the measured page off the top.
test("openTarget leaves a page that still moves after the wheel at rest at the top", { skip: noBrowser }, async () => {
  const file = fileURLToPath(new URL("./fixtures/pages/smooth-wheel.html", import.meta.url));
  const page = await openTarget(await sharedBrowser(), file, 800);
  try {
    assert.equal(await page.evaluate(() => scrollY), 0);
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => scrollY), 0);
    assert.equal(offTop(page), false);
  } finally {
    await page.context().close();
  }
});

// A page that moves once more 900 ms after the last wheel (later than the rest window), while the open waits for
// an animation the page started: the open checks the top again at its end, so the page is at 0 or marked.
test("openTarget checks the top again after the wait for animations", { skip: noBrowser }, async () => {
  const file = fileURLToPath(new URL("./fixtures/pages/late-wheel-animated.html", import.meta.url));
  const page = await openTarget(await sharedBrowser(), file, 800);
  try {
    assert.deepEqual({ y: await page.evaluate(() => scrollY), offTop: offTop(page) }, { y: 0, offTop: false });
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => scrollY), 0);
  } finally {
    await page.context().close();
  }
});

// A page that moves once more 375 ms after the last wheel, after it looked at rest at the top (seen on macOS: a
// chart page opened at the top read 12 px down before the measure began). The open must not return before it.
test("openTarget does not return before a late move after the last wheel", { skip: noBrowser }, async () => {
  const file = fileURLToPath(new URL("./fixtures/pages/late-wheel.html", import.meta.url));
  const page = await openTarget(await sharedBrowser(), file, 800);
  try {
    assert.equal(await page.evaluate(() => scrollY), 0);
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => scrollY), 0);
    assert.equal(offTop(page), false);
  } finally {
    await page.context().close();
  }
});

test("openTarget marks a page it could not bring back to the top, so the reading says so", { skip: noBrowser }, async () => {
  const file = fileURLToPath(new URL("./fixtures/pages/pinned-down.html", import.meta.url));
  const page = await openTarget(await sharedBrowser(), file, 800);
  try {
    assert.equal(await page.evaluate(() => scrollY), 100);
    assert.equal(offTop(page), true);
  } finally {
    await page.context().close();
  }
});

test("openTarget without bare is unchanged", { skip: noBrowser }, async () => {
  const file = fileURLToPath(new URL("./fixtures/motion/scroll-count.html", import.meta.url));
  const page = await openTarget(await sharedBrowser(), file, 800);
  try {
    // The reveal pass ran (the page was wheeled through and brought back to the top).
    assert.ok((await page.evaluate(() => window.scrolls)) > 0);
    assert.equal(await page.evaluate(() => scrollY), 0);
    // No probe: only a bare open's prepare installs one.
    assert.equal(await page.evaluate(() => window.sawProbe), false);
  } finally {
    await page.context().close();
  }
});

test("cdpSession gives a DevTools session for a page", { skip: noBrowser }, async () => {
  const { cdpSession } = await import("../src/browser.mjs");
  const file = fileURLToPath(new URL("./fixtures/pages/plain.html", import.meta.url));
  const page = await openTarget(await sharedBrowser(), file, 800);
  try {
    const client = await cdpSession(page);
    const { result } = await client.send("Runtime.evaluate", { expression: "1 + 1", returnByValue: true });
    assert.equal(result.value, 2);
  } finally {
    await page.context().close();
  }
});

test("openTarget without noScript is unchanged", { skip: noBrowser }, async () => {
  const target = fileURLToPath(new URL("./fixtures/extreme/script-rendered.html", import.meta.url));
  const page = await openTarget(await sharedBrowser(), target, 800, { bare: true });
  try {
    assert.equal(await page.evaluate(() => window.ran), true);
    assert.equal(await page.textContent("#title"), "Orders this week");
  } finally {
    await page.context().close();
  }
});

test("noScript disables page scripts", { skip: noBrowser }, async () => {
  const target = fileURLToPath(new URL("./fixtures/extreme/script-rendered.html", import.meta.url));
  const page = await openTarget(await sharedBrowser(), target, 800, { bare: true, noScript: true });
  try {
    assert.equal(await page.evaluate(() => typeof window.ran), "undefined");
    assert.equal(await page.textContent("#title"), "Loading");
    assert.equal(await page.evaluate(() => document.querySelectorAll("#list li").length), 0);
  } finally {
    await page.context().close();
  }
});

// Pictures marked loading="lazy" far below the first view (further than the scroll pass reaches) and off to the side
// in a horizontal scroller (which the scroll pass never moves), and a lazy frame at the end: the open loads them all,
// so full-page shots and pixel readings see the pictures, not their empty boxes.
test("openTarget loads every lazy picture and frame, far down the page and inside a horizontal scroller", { skip: noBrowser, timeout: 120000 }, async () => {
  const file = fileURLToPath(new URL("./fixtures/pages/lazy-far.html", import.meta.url));
  const page = await openTarget(await sharedBrowser(), file, 1024);
  try {
    const pictures = await page.evaluate(() => [...document.images].map((img) => ({
      src: img.getAttribute("src"),
      loaded: img.complete && img.naturalWidth > 0,
    })));
    assert.deepEqual(pictures.filter((p) => !p.loaded).map((p) => p.src), []);
    assert.equal(pictures.length, 9);
    assert.ok(page.frames().some((f) => f.url().endsWith("/lazy/frame.html")), page.frames().map((f) => f.url()).join(", "));
    // The far picture is drawn in a full-page shot: its corner has the picture's ground, not the page's white.
    const box = await page.evaluate(() => {
      const r = document.getElementById("far").getBoundingClientRect();
      return { x: r.left + scrollX, y: r.top + scrollY };
    });
    const shot = await page.screenshot({ fullPage: true, clip: { x: box.x, y: box.y, width: 20, height: 20 } });
    const pixel = await page.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0);
      return [...ctx.getImageData(10, 10, 1, 1).data.slice(0, 3)];
    }, `data:image/png;base64,${shot.toString("base64")}`);
    assert.deepEqual(pixel, [31, 107, 58]);
  } finally {
    await page.context().close();
  }
});
