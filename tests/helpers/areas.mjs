import { KIT_RULES_DIR, loadKit } from "../../src/rules/load.mjs";

// Every kit area but motion and content. Tests whose subject is
// neither pass it as `areas` (or as `--area` joined with commas), so they do not record motion (about 13 to
// 42 s a page) or run the extreme content cases (a source open and six case pages per width).
export const QUICK_AREAS = (await loadKit({ dirs: [KIT_RULES_DIR] })).areas.map((a) => a.area).filter((a) => a !== "motion" && a !== "content");

// The older name, kept as an alias of QUICK_AREAS so tests that import it leave content out too.
export const NOT_MOTION = QUICK_AREAS;
