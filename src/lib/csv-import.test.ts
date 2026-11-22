import { describe, expect, it } from "vitest";
import { analyzeCsvFiles, readCsvFiles, detectMapping, parseCsv, rFromPnl, toTrades } from "./csv-import";

describe("csv import", () => {
  it("detects a simple trade export and builds trades", () => {
    const rows = parseCsv("Symbol,Side,Qty,Fill Price,Exit Price,Time,Profit\nCME_MINI:NQ1!,Buy,1,18000,18050,2026-03-02 10:05,1000\n");
    const { mapping, confident } = detectMapping(rows[0]!);
    expect(confident).toBe(true);
    const t = toTrades(rows.slice(1), mapping);
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ instrument: "NQ1!", direction: "long", entry: 18000, exit_price: 18050, pnl: 1000, trade_date: "2026-03-02" });
  });
  it("pairs strategy-tester entry/exit rows by trade number", () => {
    const rows = parseCsv("Trade #,Type,Signal,Date/Time,Price USD,Contracts,Profit USD\n1,Exit short,x,2026-03-02 11:00,4990,1,500\n1,Entry short,x,2026-03-02 10:00,5000,1,500\n");
    const { mapping } = detectMapping(rows[0]!);
    const t = toTrades(rows.slice(1), (({ symbol: _s, ...rest }) => rest)(mapping));
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ direction: "short", entry: 5000, exit_price: 4990, pnl: 500 });
  });
  it("same row twice gives the same id so duplicates are skipped", () => {
    const rows = parseCsv("Symbol,Side,Fill Price,Time\nES,Sell,5000,2026-01-01 09:00\nES,Sell,5000,2026-01-01 09:00");
    const t = toTrades(rows.slice(1), detectMapping(rows[0]!).mapping);
    expect(t[0]!.external_id).toBe(t[1]!.external_id);
  });
  it("converts P/L to R with the given risk", () => {
    expect(rFromPnl(300, 100)).toBe(3);
    expect(rFromPnl(-100, 100)).toBe(-1);
  });
});

describe("csv import – TradingView paper trading", () => {
  it("skips cancelled orders and reads headers with units", () => {
    const rows = parseCsv("Symbol,Side,Type,Qty,Fill Price,Status,Placing Time,Profit (USD)\nFX:EURUSD,Sell,Market,1000,1.0850,Filled,2026-04-01 08:00:00,12.5\nFX:EURUSD,Buy,Limit,1000,,Cancelled,2026-04-01 09:00:00,\n");
    const { mapping, confident } = detectMapping(rows[0]!);
    expect(confident).toBe(true);
    const t = toTrades(rows.slice(1), mapping);
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ instrument: "EURUSD", direction: "short", pnl: 12.5 });
  });
});

describe("multi-file CSV import", () => {
  const header = "Symbol,Side,Fill Price,Time\n";
  const file = (name: string, content: string) => ({ name, text: async () => content });
  it("checks and processes every selected file", async () => {
    const results = analyzeCsvFiles(await readCsvFiles([
      file("one.csv", header + "ES,Buy,5000,2026-01-01 09:00"),
      file("two.csv", header + "NQ,Sell,18000,2026-01-02 09:00"),
      file("three.csv", header + "EURUSD,Buy,1.08,2026-01-03 09:00"),
    ]), []);
    expect(results.map((r) => r.fresh.length)).toEqual([1, 1, 1]);
    expect(results.flatMap((r) => r.fresh).map((t) => t.instrument)).toEqual(["ES", "NQ", "EURUSD"]);
  });
  it("deduplicates between files as well as within files", async () => {
    const trade = "ES,Buy,5000,2026-01-01 09:00";
    const results = analyzeCsvFiles(await readCsvFiles([
      file("one.csv", header + trade + "\n" + trade),
      file("two.csv", header + trade + "\nNQ,Sell,18000,2026-01-02 09:00"),
    ]), []);
    expect(results.map((r) => r.recognized)).toEqual([2, 2]);
    expect(results.map((r) => r.fresh.length)).toEqual([1, 1]);
    expect(results.map((r) => r.duplicates)).toEqual([1, 1]);
  });
  it("does not let a broken file block the others", async () => {
    const results = analyzeCsvFiles(await readCsvFiles([
      file("one.csv", header + "ES,Buy,5000,2026-01-01 09:00"),
      file("broken.csv", header + '"ES,Buy,5000,2026-01-01 09:00'),
      file("two.csv", header + "NQ,Sell,18000,2026-01-02 09:00"),
    ]), []);
    expect(results[1]?.error).toContain("Kapot CSV-bestand");
    expect(results.map((r) => r.fresh.length)).toEqual([1, 0, 1]);
  });
  it("isolates an unreadable file", async () => {
    const results = analyzeCsvFiles(await readCsvFiles([
      { name: "unreadable.csv", text: async () => { throw new Error("Leesfout"); } },
      file("good.csv", header + "ES,Buy,5000,2026-01-01 09:00"),
    ]), []);
    expect(results[0]?.error).toBe("Leesfout");
    expect(results[1]?.fresh).toHaveLength(1);
  });
  it("skips trades already saved before this batch", async () => {
    const files = await readCsvFiles([file("one.csv", header + "ES,Buy,5000,2026-01-01 09:00")]);
    const id = analyzeCsvFiles(files, [])[0]?.fresh[0]?.external_id;
    expect(id).toBeDefined();
    if (!id) throw new Error("Expected a trade id");
    expect(analyzeCsvFiles(files, [id])[0]?.duplicates).toBe(1);
    expect(analyzeCsvFiles(files, [id])[0]?.fresh).toHaveLength(0);
  });
});
