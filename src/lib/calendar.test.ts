import { describe, expect, it } from "vitest";
import { calendarDates, dailyPnlByDate, shiftMonth, summarizeDay } from "./calendar";

const trades = [
  { trade_date: "2026-12-01", result_r: 2, pnl: 200, created_at: "2026-12-01T10:00:00Z" },
  { trade_date: "2026-12-01", result_r: -1, pnl: -100, created_at: "2026-12-01T11:00:00Z" },
  { trade_date: "2026-12-02", result_r: 1.5, pnl: null, created_at: "2026-12-02T10:00:00Z" },
];

describe("trading calendar", () => {
  it("adds every entered trade to its daily currency and R totals", () => {
    expect(summarizeDay("2026-12-01", trades)).toEqual({
      date: "2026-12-01",
      trades: 2,
      totalR: 1,
      pnl: 100,
      missingPnl: 0,
    });
  });

  it("keeps days separate and flags trades without a currency P&L", () => {
    const days = dailyPnlByDate(trades);
    expect(days.get("2026-12-02")).toMatchObject({
      trades: 1,
      totalR: 1.5,
      pnl: null,
      missingPnl: 1,
    });
    expect(days.get("2026-12-01")?.totalR).toBe(1);
  });

  it("builds Monday-first month grids and navigates across year boundaries", () => {
    expect(calendarDates("2026-12").filter(Boolean)).toHaveLength(31);
    expect(calendarDates("2026-12")).toHaveLength(35);
    expect(calendarDates("2026-12")[0]).toBeNull();
    expect(calendarDates("2026-12")[1]).toBe("2026-12-01");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
  });
});
