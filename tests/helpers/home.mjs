// Imported once by a test file: LAZULI_HOME points at a scratch folder for the whole process, so check-design,
// add and suggest-look never read or write the real home folder. The folder is removed when the process ends.
import { after } from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const home = await mkdtemp(join(tmpdir(), "lazuli-home-"));
process.env.LAZULI_HOME = home;
after(() => rm(home, { recursive: true, force: true }));
