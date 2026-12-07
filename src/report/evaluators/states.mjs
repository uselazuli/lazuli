import { makeFinding } from "../finding.mjs";
import { listed } from "../evidence.mjs";

const plural = (n, one, many) => (n === 1 ? one : many);
const PARTS = "on the element, its ::before, ::after or its children.";

// Only what was checked is claimed: a hover made by a script or styled on a parent is not seen.
const forcedState = (key, under) => (rule, m) => {
  const r = m.states?.[key];
  if (!r || !(r.checked > 0)) return null;
  const n = r.unchanged.length;
  if (n > 0) {
    return makeFinding(rule, m.width, "hint", `${n} of ${r.checked} control looks show no change ${under} ${PARTS}`, listed(r.unchanged));
  }
  return makeFinding(rule, m.width, "pass", `All ${r.checked} control looks change ${under}.`);
};

const alikeState = (key, what, peer) => (rule, m) => {
  const r = m.states?.[key];
  if (!r || !(r.checked > 0)) return null;
  const n = r.alike.length;
  if (n > 0) {
    return makeFinding(
      rule,
      m.width,
      "hint",
      `${n} ${plural(n, `${what.one} looks`, `${what.many} look`)} exactly like ${peer}.`,
      listed(r.alike.map((a) => `${a.control} looks like ${a.like}`)),
    );
  }
  return makeFinding(rule, m.width, "pass", `${r.checked} ${plural(r.checked, what.one, what.many)} checked; none looks exactly like ${peer}.`);
};

export const statesEvaluators = {
  "states.hover": forcedState("hover", "under :hover"),
  "states.active": forcedState("active", "when pressed (:active)"),
  "states.disabled": alikeState("disabled", { one: "disabled control", many: "disabled controls" }, "an enabled one"),
  "states.invalid": alikeState("invalid", { one: "field marked aria-invalid", many: "fields marked aria-invalid" }, "a valid one"),
};
