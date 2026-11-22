import { describe, expect, it } from "vitest";
import { STRATEGIES, checklistSnapshot, parseChecklistState, stateFromSnapshot } from "./strategies";
import { getConcept } from "../data/ictConcepts";

describe("strategy checklist rules", () => {
  it("offers all eight requested strategies", () => {
    expect(STRATEGIES.map((s) => s.id)).toEqual(["silver-bullet", "fvg-entry", "order-block-entry", "sweep-mss", "breaker-block", "ote", "judas-swing", "power-of-3"]);
  });
  it("requires all seven Silver Bullet confirmations", () => {
    const steps = { window: true, bias: true, sweep: true, mss: true, gap: true, entry: true };
    expect(checklistSnapshot("silver-bullet", { "silver-bullet": steps })).toMatchObject({ confirmed: 6, total: 7, complete: false });
    expect(checklistSnapshot("silver-bullet", { "silver-bullet": { ...steps, target: true } })).toMatchObject({ confirmed: 7, total: 7, complete: true });
  });
  it("stores an independent snapshot with the selected strategy and exact checks", () => {
    const checked = { "silver-bullet": { window: true } };
    const snapshot = checklistSnapshot("silver-bullet", checked);
    checked["silver-bullet"].window = false;
    expect(snapshot?.steps["window"]).toBe(true);
    expect(stateFromSnapshot(snapshot)?.strategyId).toBe("silver-bullet");
    expect(stateFromSnapshot(snapshot)?.checked["silver-bullet"]?.["window"]).toBe(true);
  });
  it("restores chosen strategy and checks without counting obsolete steps", () => {
    const state = parseChecklistState({ strategyId: "ote", checked: { ote: { bias: true, obsolete: true } } });
    expect(state.strategyId).toBe("ote");
    expect(checklistSnapshot(state.strategyId, state.checked)?.confirmed).toBe(1);
    expect(state.checked["ote"]?.["obsolete"]).toBeUndefined();
  });
  it("only links concepts that exist in the glossary", () => {
    for (const strategy of STRATEGIES) {
      for (const step of strategy.steps) {
        for (const id of step.concepts) expect(getConcept(id)?.id).toBe(id);
      }
    }
  });
});