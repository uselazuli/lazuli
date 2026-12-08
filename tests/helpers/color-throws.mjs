// Preloaded with node --import so the CLI under test sees a color measurer that throws.
import { MEASURERS } from "../../src/measure/registry.mjs";

MEASURERS.find((m) => m.name === "color").run = async () => {
  throw new Error("boom");
};
