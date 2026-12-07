// Preloaded with node --import so the CLI under test sees a style measurer that throws.
import { MEASURERS } from "../../src/measure/registry.mjs";

MEASURERS.find((m) => m.name === "style").run = async () => {
  throw new Error("boom");
};
