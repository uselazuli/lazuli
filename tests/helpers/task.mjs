import fs from "node:fs/promises";
import path from "node:path";
import { targetKey } from "../../src/project/match.mjs";

// One action of a step map as map-page writes it, with what the walk may do with it.
export function action(id, { kind = "link", name = id, href = null, firstView = true, act = "follow", reason = null } = {}) {
  return { id, kind, name, selector: `#${id}`, box: { x: 0, y: 0, w: 10, h: 10 }, firstView, href, form: null, submits: false, formAction: null, act, reason };
}

// A step map as map-page writes it. offered is counted from the actions.
export function stepMap(n, { url = "https://shop.example/", local = false, stopPage = false, actions = [], notes = [], target } = {}) {
  return { step: n, target: target ?? url, url, title: "Stub", local, width: 390, stopPage, actions, offered: { firstView: actions.filter((a) => a.firstView).length, total: actions.length }, notes };
}

// A task folder as map-page leaves it, written directly (no browser): task.json and one step-<n>.json
// per map. The folder key is targetKey(target), as map-page names it.
export async function fakeTask(cwd, { taskId = "20261126T100000000Z", target = "./index.html", piece = "Home", task = "send a message", audience = "Adults on a phone.", maps, answers = [], closed = null } = {}) {
  const key = targetKey(target, cwd);
  const dir = path.join(cwd, ".lazuli", "tasks", key, taskId);
  await fs.mkdir(dir, { recursive: true });
  const steps = [];
  for (const [i, map] of maps.entries()) {
    const n = i + 1;
    await fs.writeFile(path.join(dir, `step-${n}.json`), JSON.stringify(map, null, 2));
    steps.push({ n, target: i === 0 ? target : map.target, url: map.url, local: map.local, map: `step-${n}.json`, first: `step-${n}.png`, marked: `step-${n}-marked.png` });
  }
  const file = path.join(dir, "task.json");
  await fs.writeFile(file, JSON.stringify({ taskId, key, piece, task, audience, width: 390, steps, answers, closed, dir: path.relative(cwd, dir) }, null, 2));
  return { dir, file, taskId, key };
}

// A tester's answer for a step; over replaces any field.
export const answer = (taskId, step, over = {}) => ({ taskId, step, tester: "fresh agent", chose: "e1", considered: [], hesitated: false, hesitation: "", why: "it looked like the way", outcome: "continue", remembered: "", ...over });
