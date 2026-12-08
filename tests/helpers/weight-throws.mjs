// Preloaded with node --import so the CLI under test sees a weight measurer that throws.
import { MEASURERS } from "../../src/measure/registry.mjs";

MEASURERS.find((m) => m.name === "weight").run = async () => {
  throw new Error("boom");
};
