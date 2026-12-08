// The shared private-string rule and the smoke log scrubber. Made-up strings only.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { hostVariants, makeScrubber, privateStrings, readDeny, PRIVATE_TOKEN } from "../src/private-strings.mjs";

const URLS = ["https://fakesite.example/", "https://www.otherfake.example/", "https://fakesite.example/secretpath"];
const DENY = ["secretpath", "fx-mascot", "fakebrand"];
const scrubber = () => makeScrubber({ urls: URLS, deny: DENY });
const lower = (t) => t.toLowerCase();
const leaks = (text) => [...hostVariants(URLS), ...DENY].filter((s) => lower(text).includes(s));

test("hostVariants gives each host with and without www.", () => {
  assert.deepEqual(hostVariants(["https://www.a.example/x", "https://b.example/", "not a url"]), ["a.example", "www.a.example", "b.example", "www.b.example"]);
});

test("the scrubber removes a configured origin and keeps the path", () => {
  assert.equal(scrubber()("Screen https://fakesite.example/about could not be opened"), "Screen /about could not be opened");
});

test("the scrubber removes a www. origin reached after a redirect", () => {
  const line = scrubber()("Asset could not be loaded: https://WWW.fakesite.example:443/icon.png: HTTP 404");
  assert.equal(line, "Asset could not be loaded: /icon.png: HTTP 404");
  assert.deepEqual(leaks(line), []);
});

test("the scrubber learns a redirect host that is not configured", () => {
  const scrub = scrubber();
  scrub.addHost("https://www.landed-fake.example/home");
  const line = scrub("og:image https://landed-fake.example/og.png and landed-fake.example again");
  assert.equal(line, `og:image /og.png and ${PRIVATE_TOKEN} again`);
});

test("the scrubber replaces a bare host inside an error", () => {
  const line = scrubber()("the home could not be fetched: getaddrinfo ENOTFOUND www.otherfake.example (also OtherFake.example)");
  assert.equal(line, `the home could not be fetched: getaddrinfo ENOTFOUND ${PRIVATE_TOKEN} (also ${PRIVATE_TOKEN})`);
});

test("the scrubber replaces an asset path that holds the name", () => {
  const line = scrubber()("skipped https://cdn.example.net/uploads/FakeBrand-logo.svg, its type is image/svg+xml");
  assert.equal(line, `skipped https://cdn.example.net/uploads/${PRIVATE_TOKEN}-logo.svg, its type is image/svg+xml`);
  assert.deepEqual(leaks(line), []);
});

test("the scrubber replaces a class name inside JSON", () => {
  const json = JSON.stringify({ id: "a3", selector: "span.fx-mascot", page: "/secretpath" });
  const line = scrubber()(`a form control that is not stop: ${json}`);
  assert.deepEqual(leaks(line), []);
  assert.ok(line.includes(`span.${PRIVATE_TOKEN}`) && line.includes(`/${PRIVATE_TOKEN}`), line);
});

test("an empty scrubber changes nothing", () => {
  assert.equal(makeScrubber()("https://fakesite.example/ stays"), "https://fakesite.example/ stays");
});

test("privateStrings and readDeny read .local/ under a root, [] when it is missing", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-private-"));
  assert.deepEqual(await privateStrings(root), []);
  await fs.mkdir(path.join(root, ".local"));
  await fs.writeFile(path.join(root, ".local", "private.json"), JSON.stringify({ deny: ["FakeBrand", " "] }));
  await fs.writeFile(path.join(root, ".local", "smoke.json"), JSON.stringify({ sites: [{ label: "test site A", url: "https://www.fakesite.example/" }], screens: [], task: {} }));
  assert.deepEqual(await readDeny(root), ["fakebrand"]);
  assert.deepEqual(await privateStrings(root), ["fakesite.example", "www.fakesite.example", "fakebrand"]);
});
