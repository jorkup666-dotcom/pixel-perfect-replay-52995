export interface StrategyStep {
  id: string;
  label: string;
  concepts: string[];
}

export interface Strategy {
  id: string;
  name: string;
  steps: StrategyStep[];
}

const step = (id: string, label: string, ...concepts: string[]): StrategyStep => ({ id, label, concepts });
const bias = () => step("bias", "Hogere-timeframe bias en draw on liquidity bepaald", "htf-bias", "liquidity");
const target = () => step("target", "Target op de volgende liquiditeit, minimaal 1:2 R", "liquidity");
const size = () => step("risk", "Positiegrootte afgestemd op het vooraf bepaalde risico");

export const STRATEGIES: Strategy[] = [
  { id: "silver-bullet", name: "ICT Silver Bullet", steps: [
    step("window", "Binnen 10:00–11:00, 03:00–04:00 of 14:00–15:00 New York-tijd", "silver-bullet"),
    bias(),
    step("sweep", "Liquidity gepakt: sweep van een duidelijke high of low", "liquidity-sweep"),
    step("mss", "Market Structure Shift met displacement na de sweep", "mss", "displacement"),
    step("gap", "Fair Value Gap aanwezig na de verschuiving", "fvg"),
    step("entry", "Entry op de FVG, stop achter de swing", "fvg"),
    target(),
  ] },
  { id: "fvg-entry", name: "Fair Value Gap entry", steps: [
    bias(),
    step("displacement", "Displacement in de richting van de bias bevestigd", "displacement"),
    step("gap", "Drie-candle FVG gemarkeerd: wicks van candle 1 en 3 overlappen niet", "fvg"),
    step("location", "FVG ligt in discount voor long of premium voor short", "premium-discount"),
    step("retest", "Retracement naar een nog niet volledig gevulde FVG afgewacht", "fvg"),
    step("stop", "Entry en stop achter het invaliderende swingpunt vastgesteld"),
    target(), size(),
  ] },
  { id: "order-block-entry", name: "Order Block entry", steps: [
    bias(),
    step("block", "Laatste tegengestelde candle vóór displacement gemarkeerd", "order-block"),
    step("structure", "Displacement vanuit het block breekt relevante structuur", "bos", "mss", "displacement"),
    step("location", "Block in discount voor long of premium voor short", "premium-discount"),
    step("retest", "Retest van het nog geldige order block afgewacht", "order-block"),
    step("stop", "Entry bepaald en stop voorbij de invaliderende block/swing-extreme", "order-block"),
    target(), size(),
  ] },
  { id: "sweep-mss", name: "Liquidity Sweep + MSS", steps: [
    bias(),
    step("pool", "Duidelijke buy-side of sell-side liquiditeit gemarkeerd", "liquidity"),
    step("sweep", "Sweep en terugkeer binnen het niveau bevestigd", "liquidity-sweep"),
    step("shift", "Close door de tegengestelde kortetermijnswing met displacement", "mss", "displacement"),
    step("entry", "Retracement naar FVG of order block na de shift afgewacht", "fvg", "order-block"),
    step("stop", "Stop voorbij de sweep-extreme geplaatst", "liquidity-sweep"),
    target(), size(),
  ] },
  { id: "breaker-block", name: "Breaker Block", steps: [
    bias(),
    step("sweep", "Liquiditeit gesweept vóór de structuurverschuiving", "liquidity-sweep"),
    step("failed", "Mislukt order block geïdentificeerd en met een close doorbroken", "order-block", "breaker-block"),
    step("shift", "Nieuwe richting bevestigd met MSS en displacement", "mss", "displacement"),
    step("retest", "Retest van het breaker block vanaf de andere kant afgewacht", "breaker-block"),
    step("stop", "Entry bevestigd en stop voorbij de invaliderende swing bepaald"),
    target(), size(),
  ] },
  { id: "ote", name: "Optimal Trade Entry (OTE)", steps: [
    bias(),
    step("leg", "Duidelijke displacement-leg met structuurbreuk geselecteerd", "displacement", "bos"),
    step("fib", "Fibonacci over de volledige leg getekend; 62–79% retracement gemarkeerd", "ote"),
    step("confluence", "FVG of order block binnen de OTE-zone aanwezig", "fvg", "order-block"),
    step("entry", "Retracement naar de OTE-zone in lijn met de bias afgewacht", "ote", "premium-discount"),
    step("stop", "Stop voorbij de oorsprong van de leg / invaliderende swing bepaald"),
    target(), size(),
  ] },
  { id: "judas-swing", name: "Judas Swing", steps: [
    bias(),
    step("session", "Sessie-open en voorafgaande range met highs/lows gemarkeerd", "kill-zones", "dealing-range"),
    step("false", "Initiële beweging tegen de bias neemt duidelijke liquiditeit", "judas-swing", "liquidity-sweep"),
    step("reversal", "Terugkeer in de range en MSS met displacement bevestigd", "mss", "displacement"),
    step("entry", "Retracement naar FVG of order block in de echte richting afgewacht", "fvg", "order-block"),
    step("stop", "Stop voorbij de extreme van de Judas Swing bepaald", "judas-swing"),
    target(), size(),
  ] },
  { id: "power-of-3", name: "Power of 3 (AMD)", steps: [
    bias(),
    step("accumulation", "Accumulation-range en dag- of sessie-open gemarkeerd", "power-of-3", "dealing-range"),
    step("manipulation", "Manipulation tegen de bias sweept een kant van de range", "power-of-3", "liquidity-sweep"),
    step("distribution", "Distribution bevestigd door MSS en displacement terug richting bias", "mss", "displacement"),
    step("entry", "Entry bij retracement naar FVG/order block van de distribution-leg", "fvg", "order-block"),
    step("stop", "Stop voorbij de manipulation-extreme bepaald", "power-of-3"),
    target(), size(),
  ] },
];

export interface ChecklistState {
  strategyId: string | null;
  checked: Record<string, Record<string, boolean>>;
}
export const EMPTY_CHECKLIST: ChecklistState = { strategyId: null, checked: {} };

export function parseChecklistState(value: unknown): ChecklistState {
  if (!value || typeof value !== "object") return EMPTY_CHECKLIST;
  const raw = value as Record<string, unknown>;
  const source = raw["checked"];
  const checked: ChecklistState["checked"] = {};
  for (const strategy of STRATEGIES) {
    const entries = source && typeof source === "object" ? (source as Record<string, unknown>)[strategy.id] : null;
    checked[strategy.id] = Object.fromEntries(strategy.steps.map((s) => [s.id,
      !!entries && typeof entries === "object" && (entries as Record<string, unknown>)[s.id] === true,
    ]));
  }
  return { strategyId: STRATEGIES.some((s) => s.id === raw["strategyId"]) ? String(raw["strategyId"]) : null, checked };
}

export function checklistSnapshot(strategyId: string | null, checked: ChecklistState["checked"]) {
  const strategy = STRATEGIES.find((s) => s.id === strategyId);
  if (!strategy) return null;
  const steps = Object.fromEntries(strategy.steps.map((s) => [s.id, checked[strategy.id]?.[s.id] === true]));
  const confirmed = Object.values(steps).filter(Boolean).length;
  return { strategyId: strategy.id, strategyName: strategy.name, steps, confirmed, total: strategy.steps.length, complete: confirmed === strategy.steps.length };
}

export function stateFromSnapshot(value: unknown): ChecklistState | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const id = raw["strategyId"];
  if (typeof id !== "string" || !STRATEGIES.some((s) => s.id === id)) return null;
  return parseChecklistState({ strategyId: id, checked: { [id]: raw["steps"] } });
}