import { describe, expect, it } from "vitest";
import {
  analyzeCsvFiles,
  readCsvFiles,
  detectMapping,
  parseCsv,
  rFromPnl,
  toBalanceTrades,
  toTrades,
  toVestTrades,
} from "./csv-import";

describe("csv import", () => {
  it("detects a simple trade export and builds trades", () => {
    const rows = parseCsv(
      "Symbol,Side,Qty,Fill Price,Exit Price,Time,Profit\nCME_MINI:NQ1!,Buy,1,18000,18050,2026-03-02 10:05,1000\n",
    );
    const { mapping, confident } = detectMapping(rows[0]!);
    expect(confident).toBe(true);
    const t = toTrades(rows.slice(1), mapping);
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({
      instrument: "NQ1!",
      direction: "long",
      entry: 18000,
      exit_price: 18050,
      pnl: 1000,
      trade_date: "2026-03-02",
    });
  });
  it("pairs strategy-tester entry/exit rows by trade number", () => {
    const rows = parseCsv(
      "Trade #,Type,Signal,Date/Time,Price USD,Contracts,Profit USD\n1,Exit short,x,2026-03-02 11:00,4990,1,500\n1,Entry short,x,2026-03-02 10:00,5000,1,500\n",
    );
    const { mapping } = detectMapping(rows[0]!);
    const t = toTrades(rows.slice(1), (({ symbol: _s, ...rest }) => rest)(mapping));
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ direction: "short", entry: 5000, exit_price: 4990, pnl: 500 });
  });
  it("same row twice gives the same id so duplicates are skipped", () => {
    const rows = parseCsv(
      "Symbol,Side,Fill Price,Time\nES,Sell,5000,2026-01-01 09:00\nES,Sell,5000,2026-01-01 09:00",
    );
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
    const rows = parseCsv(
      "Symbol,Side,Type,Qty,Fill Price,Status,Placing Time,Profit (USD)\nFX:EURUSD,Sell,Market,1000,1.0850,Filled,2026-04-01 08:00:00,12.5\nFX:EURUSD,Buy,Limit,1000,,Cancelled,2026-04-01 09:00:00,\n",
    );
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
    const results = analyzeCsvFiles(
      await readCsvFiles([
        file("one.csv", header + "ES,Buy,5000,2026-01-01 09:00"),
        file("two.csv", header + "NQ,Sell,18000,2026-01-02 09:00"),
        file("three.csv", header + "EURUSD,Buy,1.08,2026-01-03 09:00"),
      ]),
      [],
    );
    expect(results.map((r) => r.fresh.length)).toEqual([1, 1, 1]);
    expect(results.flatMap((r) => r.fresh).map((t) => t.instrument)).toEqual([
      "ES",
      "NQ",
      "EURUSD",
    ]);
  });
  it("deduplicates between files as well as within files", async () => {
    const trade = "ES,Buy,5000,2026-01-01 09:00";
    const results = analyzeCsvFiles(
      await readCsvFiles([
        file("one.csv", header + trade + "\n" + trade),
        file("two.csv", header + trade + "\nNQ,Sell,18000,2026-01-02 09:00"),
      ]),
      [],
    );
    expect(results.map((r) => r.recognized)).toEqual([2, 2]);
    expect(results.map((r) => r.fresh.length)).toEqual([1, 1]);
    expect(results.map((r) => r.duplicates)).toEqual([1, 1]);
  });
  it("does not let a broken file block the others", async () => {
    const results = analyzeCsvFiles(
      await readCsvFiles([
        file("one.csv", header + "ES,Buy,5000,2026-01-01 09:00"),
        file("broken.csv", header + '"ES,Buy,5000,2026-01-01 09:00'),
        file("two.csv", header + "NQ,Sell,18000,2026-01-02 09:00"),
      ]),
      [],
    );
    expect(results[1]?.error).toContain("Kapot CSV-bestand");
    expect(results.map((r) => r.fresh.length)).toEqual([1, 0, 1]);
  });
  it("isolates an unreadable file", async () => {
    const results = analyzeCsvFiles(
      await readCsvFiles([
        {
          name: "unreadable.csv",
          text: async () => {
            throw new Error("Leesfout");
          },
        },
        file("good.csv", header + "ES,Buy,5000,2026-01-01 09:00"),
      ]),
      [],
    );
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

describe("Vest Markets CSV import", () => {
  const csv = `id,row_type,account_id,position_id,symbol,side,position_order_type,order_type,time_in_force,reduce_only,quantity,executed_quantity,price,trigger_price,size_mode,execution_price,executed_value,executed_at,fee,realized_pnl,leverage,status,error_code,cancel_reason,close_reason,created_at,updated_at
9b84e88f-dc2d-4730-8181-6ca7390ff796,order,41edc9e6-1f1a-584a-9915-5c6c74d5a3b6,20febb28-4c92-4e1c-9e80-9cb4f44131c5,BTC-PERP,buy,close,market,ioc,true,0.0841,0.0841,,,,44429.8,3736.54618,2026-12-05T09:35:03.719Z,0.373655,1.63995,24.990273,filled,,,user_requested,2026-12-05T09:35:03.682Z,2026-12-05T09:35:03.719Z
5c80c5e3-e592-4886-9ce3-a2d6e5eceef4,order,41edc9e6-1f1a-584a-9915-5c6c74d5a3b6,20febb28-4c92-4e1c-9e80-9cb4f44131c5,BTC-PERP,sell,open,market,ioc,false,0.0841,0.0841,,,,44449.3,3738.18613,2026-12-05T09:32:21.934Z,0.373819,0,25,filled,,,,2026-12-05T09:32:21.899Z,2026-12-05T09:32:21.934Z
ddca3b60-d90c-404a-93dd-bc258a5b3bcc,order,41edc9e6-1f1a-584a-9915-5c6c74d5a3b6,ffb99f87-8f9a-4691-abff-419ff3423595,BTC-PERP,buy,close,take_profit_market,ioc,true,0.1105,0.1105,,44960.7,,44967.7,4968.93085,2026-12-05T09:15:46.917Z,0.496894,3.8454,24.999055,filled,,,take_profit,2026-12-05T09:15:46.848Z,2026-12-05T09:15:46.917Z
2da3074e-b418-4fad-b1de-3a93aeb689ec,order,41edc9e6-1f1a-584a-9915-5c6c74d5a3b6,ffb99f87-8f9a-4691-abff-419ff3423595,BTC-PERP,sell,open,market,ioc,false,0.1105,0.1105,,,,45002.5,4972.77625,2026-12-05T09:15:30.896Z,0.497278,0,25,filled,,,,2026-12-05T09:15:30.855Z,2026-12-05T09:15:30.896Z
7122985b-3004-4b02-a367-838201db76cd,order,41edc9e6-1f1a-584a-9915-5c6c74d5a3b6,7542c592-a34e-403e-8c97-1d06eb7c27bb,CL-PERP,sell,close,market,ioc,true,10.9488,10.9488,,,,83.120000000,910.0642560000000,2026-12-04T19:58:32.962Z,0.022752,-1.09488,10.001096,filled,,,user_requested,2026-12-04T19:58:32.921Z,2026-12-04T19:58:32.962Z
fd42efce-2e43-4518-ae02-00627c446db5,order,41edc9e6-1f1a-584a-9915-5c6c74d5a3b6,7542c592-a34e-403e-8c97-1d06eb7c27bb,CL-PERP,buy,open,market,ioc,false,10.9488,10.9488,,,,83.220000000,911.1591360000000,2026-12-04T19:51:19.415Z,0.022779,0,10,filled,,,,2026-12-04T19:51:19.369Z,2026-12-04T19:51:19.415Z`;

  it("rebuilds all three supplied positions and subtracts opening and closing fees", async () => {
    const files = await readCsvFiles([{ name: "vest-trade-history.csv", text: async () => csv }]);
    expect(files[0]?.format).toBe("vest");
    expect(files[0]?.needsMap).toBe(false);
    const result = analyzeCsvFiles(files, [])[0];
    expect(result?.recognized).toBe(3);
    expect(result?.fresh.map((trade) => trade.pnl)).toEqual([0.892476, 2.851228, -1.140411]);
    expect(result?.fresh[0]).toMatchObject({
      instrument: "BTC-PERP",
      direction: "short",
      entry: 44449.3,
      exit_price: 44429.8,
      trade_date: "2026-12-05",
    });
    expect(result?.fresh[2]).toMatchObject({
      instrument: "CL-PERP",
      direction: "long",
      trade_date: "2026-12-04",
    });
  });

  it("uses stable position ids so a repeated Vest file contains only duplicates", async () => {
    const files = await readCsvFiles([{ name: "vest.csv", text: async () => csv }]);
    const ids = analyzeCsvFiles(files, []).flatMap((result) =>
      result.fresh.map((trade) => trade.external_id),
    );
    expect(analyzeCsvFiles(files, ids)[0]?.duplicates).toBe(3);
    expect(analyzeCsvFiles(files, ids)[0]?.fresh).toHaveLength(0);
  });
});

describe("TradingView Balance History import", () => {
  it("imports realized money results for the money-only calendar", () => {
    const rows = parseCsv(
      "Time,Balance before,Balance after,Realized PnL (value),Realized PnL (currency),Action\n2026-12-05 09:35:03,1000,1012.5,12.5,USD,Closed BTC-PERP short\n",
    );
    expect(toBalanceTrades(rows)).toEqual([
      expect.objectContaining({ pnl: 12.5, trade_date: "2026-12-05", direction: "short" }),
    ]);
  });
});
