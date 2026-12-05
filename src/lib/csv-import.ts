export type Field =
  | "symbol"
  | "side"
  | "entry"
  | "exit"
  | "qty"
  | "time"
  | "closeTime"
  | "pnl"
  | "tradeNo"
  | "status";
export const FIELDS: { key: Field; label: string; required?: boolean }[] = [
  { key: "symbol", label: "Symbol", required: true },
  { key: "side", label: "Direction / Side", required: true },
  { key: "entry", label: "Entry price", required: true },
  { key: "exit", label: "Exit price" },
  { key: "qty", label: "Size / Qty" },
  { key: "time", label: "Time (open)", required: true },
  { key: "closeTime", label: "Close time" },
  { key: "pnl", label: "Profit / Loss" },
  { key: "tradeNo", label: "Trade #" },
  { key: "status", label: "Status" },
];

const SYNONYMS: Record<Field, RegExp> = {
  symbol: /^(symbol|ticker|instrument|market)$/i,
  side: /^(side|type|direction|action)$/i,
  entry:
    /^(entry( price)?|avg\.? (fill|entry|open) price|fill price|open price|price( usd| usdt)?|price|avg price)$/i,
  exit: /^(exit( price)?|close price|avg exit price)$/i,
  qty: /^(qty|quantity|size|contracts|amount)$/i,
  time: /^(date\/time|date and time|time|date|placing time|open time|entry time|fill time|opened|created)$/i,
  closeTime: /^(closing time|close time|exit time)$/i,
  pnl: /^(profit( usd| usdt)?|p&l|pnl|realized p&l|realised p&l|net p&l|net profit|profit\/loss|realized pnl|net p&l usd)$/i,
  tradeNo: /^(trade #|trade|trade no|trade number)$/i,
  status: /^(status|order status)$/i,
};

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (q) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === "," || ch === ";" || ch === "\t") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim())) rows.push(row);
  return rows;
}

export function detectMapping(headers: string[]): {
  mapping: Partial<Record<Field, number | undefined>>;
  confident: boolean;
} {
  const mapping: Partial<Record<Field, number | undefined>> = {};
  headers.forEach((h, i) => {
    const t = h.trim();
    const clean = t.replace(/\s*\(.*\)$/, "").replace(/\s+/g, " ");
    for (const f of Object.keys(SYNONYMS) as Field[])
      if (mapping[f] == null && SYNONYMS[f].test(clean)) {
        mapping[f] = i;
        break;
      }
  });
  const confident = FIELDS.filter((f) => f.required).every((f) => mapping[f.key] != null);
  return { mapping, confident };
}

export interface ImportedTrade {
  instrument: string;
  direction: "long" | "short";
  entry: number;
  exit_price: number | null;
  quantity: number | null;
  trade_date: string;
  closed_at: string | null;
  pnl: number | null;
  external_id: string;
}

const num = (s: string | undefined) => {
  if (s == null) return null;
  const n = Number(s.replace(/[^0-9.-]/g, ""));
  return s.trim() && Number.isFinite(n) ? n : null;
};
const sideOf = (s: string) => (/short|sell/i.test(s) ? "short" : "long") as "long" | "short";
const isExit = (s: string) => /exit|close/i.test(s);
const dateOf = (s: string) => {
  const d = new Date(s.replace(" ", "T"));
  return isNaN(+d) ? null : d;
};

export function toTrades(
  rows: string[][],
  m: Partial<Record<Field, number | undefined>>,
): ImportedTrade[] {
  const g = (r: string[], f: Field) => (m[f] == null ? undefined : r[m[f]!]?.trim());
  let pairs: { open: string[]; close?: string[] }[];
  if (m.tradeNo != null) {
    // Strategy tester format: entry and exit on separate rows sharing a trade number.
    const byNo = new Map<string, { open?: string[]; close?: string[] }>();
    for (const r of rows) {
      const k = g(r, "tradeNo") ?? "";
      const e = byNo.get(k) ?? {};
      if (isExit(g(r, "side") ?? "")) e.close = r;
      else e.open = r;
      byNo.set(k, e);
    }
    pairs = [...byNo.values()]
      .filter((p) => p.open)
      .map((p) => ({ open: p.open!, ...(p.close ? { close: p.close } : {}) }));
  } else
    pairs = rows
      .filter((r) => !/cancel|reject|working|pending/i.test(g(r, "status") ?? ""))
      .map((r) => ({ open: r }));
  const out: ImportedTrade[] = [];
  for (const { open, close } of pairs) {
    const symbol = g(open, "symbol") ?? (m.symbol == null ? "UNKNOWN" : undefined);
    const entry = num(g(open, "entry"));
    const t = dateOf(g(open, "time") ?? "");
    if (!symbol || entry == null || !t) continue;
    const exit = close ? (num(g(close, "entry")) ?? num(g(close, "exit"))) : num(g(open, "exit"));
    const ct = close ? dateOf(g(close, "time") ?? "") : dateOf(g(open, "closeTime") ?? "");
    const pnl = num(g(close ?? open, "pnl"));
    const trade: ImportedTrade = {
      instrument: symbol.split(":").pop()!.toUpperCase(),
      direction: sideOf(g(open, "side") ?? ""),
      entry,
      exit_price: exit,
      quantity: num(g(open, "qty")),
      trade_date: t.toISOString().slice(0, 10),
      closed_at: ct ? ct.toISOString() : null,
      pnl,
      external_id: "",
    };
    trade.external_id = [
      "tv",
      trade.instrument,
      t.toISOString(),
      entry,
      exit ?? "",
      trade.direction,
    ].join("|");
    out.push(trade);
  }
  return out;
}

/** TradingView Balance History has one realized result per closed position. */
export function toBalanceTrades(rows: string[][]): ImportedTrade[] {
  const headers = (rows[0] ?? []).map((header) => header.trim().toLowerCase());
  const find = (pattern: RegExp) => headers.findIndex((header) => pattern.test(header));
  const timeIndex = find(/^time$/);
  const pnlIndex = find(/^realized (?:pnl|p&l)(?: \(value\))?$/);
  const beforeIndex = find(/^balance before$/);
  const afterIndex = find(/^balance after$/);
  const actionIndex = find(/^action$/);
  if (timeIndex < 0 || pnlIndex < 0) return [];

  return rows.slice(1).flatMap((row) => {
    const time = dateOf(row[timeIndex] ?? "");
    const pnl = num(row[pnlIndex]);
    if (!time || pnl == null) return [];
    const action = actionIndex >= 0 ? (row[actionIndex]?.trim() ?? "") : "";
    const symbol = action.match(/\b([A-Z][A-Z0-9._-]{1,19}(?:-PERP)?)\b/)?.[1] ?? "TradingView";
    return [
      {
        instrument: symbol.toUpperCase(),
        direction: /sell|short/i.test(action) ? ("short" as const) : ("long" as const),
        entry: 0,
        exit_price: null,
        quantity: null,
        trade_date: time.toISOString().slice(0, 10),
        closed_at: time.toISOString(),
        pnl,
        external_id: [
          "tv-balance",
          time.toISOString(),
          pnl,
          beforeIndex >= 0 ? (row[beforeIndex] ?? "") : "",
          afterIndex >= 0 ? (row[afterIndex] ?? "") : "",
          action,
        ].join("|"),
      },
    ];
  });
}

/**
 * Vest exports individual opening and closing fills. Rebuild each position and
 * subtract every fill's fee because realized_pnl is gross trading P&L.
 */
export function toVestTrades(rows: string[][]): ImportedTrade[] {
  const headers = rows[0] ?? [];
  const column = (name: string) =>
    headers.findIndex((header) => header.trim().toLowerCase() === name);
  const indexes = {
    position: column("position_id"),
    symbol: column("symbol"),
    side: column("side"),
    kind: column("position_order_type"),
    quantity: column("executed_quantity"),
    price: column("execution_price"),
    time: column("executed_at"),
    fee: column("fee"),
    pnl: column("realized_pnl"),
    status: column("status"),
  };
  if (Object.values(indexes).some((index) => index < 0)) return [];

  const positions = new Map<string, string[][]>();
  for (const row of rows.slice(1)) {
    if (row[indexes.status]?.trim().toLowerCase() !== "filled") continue;
    const position = row[indexes.position]?.trim();
    if (!position) continue;
    positions.set(position, [...(positions.get(position) ?? []), row]);
  }

  const out: ImportedTrade[] = [];
  for (const [position, fills] of positions) {
    const opens = fills.filter((row) => row[indexes.kind]?.trim().toLowerCase() === "open");
    const closes = fills.filter((row) => row[indexes.kind]?.trim().toLowerCase() === "close");
    if (!opens.length || !closes.length) continue;

    const weightedPrice = (group: string[][]) => {
      const quantity = group.reduce((sum, row) => sum + (num(row[indexes.quantity]) ?? 0), 0);
      if (!(quantity > 0)) return null;
      return (
        group.reduce(
          (sum, row) => sum + (num(row[indexes.price]) ?? 0) * (num(row[indexes.quantity]) ?? 0),
          0,
        ) / quantity
      );
    };
    const entry = weightedPrice(opens);
    const exit = weightedPrice(closes);
    const closeDates = closes
      .map((row) => dateOf(row[indexes.time] ?? ""))
      .filter((date): date is Date => date != null);
    const firstOpen = opens[0];
    if (entry == null || exit == null || !closeDates.length || !firstOpen) continue;

    const closedAt = new Date(Math.max(...closeDates.map(Number)));
    const grossPnl = fills.reduce((sum, row) => sum + (num(row[indexes.pnl]) ?? 0), 0);
    const fees = fills.reduce((sum, row) => sum + (num(row[indexes.fee]) ?? 0), 0);
    const symbol = firstOpen[indexes.symbol]?.trim().toUpperCase();
    if (!symbol) continue;

    out.push({
      instrument: symbol,
      direction: sideOf(firstOpen[indexes.side] ?? ""),
      entry,
      exit_price: exit,
      quantity: opens.reduce((sum, row) => sum + (num(row[indexes.quantity]) ?? 0), 0),
      trade_date: closedAt.toISOString().slice(0, 10),
      closed_at: closedAt.toISOString(),
      pnl: Number((grossPnl - fees).toFixed(6)),
      external_id: `vest|${position}`,
    });
  }
  return out.sort((a, b) => (b.closed_at ?? "").localeCompare(a.closed_at ?? ""));
}

/** R = P/L divided by the risk amount the user enters per trade. */
export const rFromPnl = (pnl: number | null, risk: number) =>
  pnl == null || !(risk > 0) ? 0 : Math.round((pnl / risk) * 100) / 100;

export interface CsvImportFile {
  id: string;
  name: string;
  rows: string[][];
  mapping: Partial<Record<Field, number | undefined>>;
  format: "tradingview" | "tradingview-balance" | "vest";
  needsMap: boolean;
  error: string | null;
}

/** A failed read/parse belongs to its file, not to the entire batch. */
export async function readCsvFiles(
  files: { name: string; text: () => Promise<string> }[],
): Promise<CsvImportFile[]> {
  return Promise.all(
    files.map(async (file, index) => {
      const result: CsvImportFile = {
        id: `${index}:${file.name}`,
        name: file.name,
        rows: [],
        mapping: {},
        format: "tradingview",
        needsMap: false,
        error: null,
      };
      try {
        if (!/\.csv$/i.test(file.name)) throw new Error("Geen CSV-bestand");
        const text = await file.text();
        // Quoted CSV cells must have matching quotes, including escaped pairs.
        if ((text.match(/"/g)?.length ?? 0) % 2 !== 0)
          throw new Error("Kapot CSV-bestand: onafgesloten aanhalingsteken");
        result.rows = parseCsv(text.replace(/^\uFEFF/, ""));
        const headers = result.rows[0];
        if (!headers || result.rows.length < 2) throw new Error("Dit bestand bevat geen trades");
        const normalizedHeaders = headers.map((header) => header.trim().toLowerCase());
        const isVest = [
          "position_id",
          "position_order_type",
          "execution_price",
          "realized_pnl",
        ].every((header) => normalizedHeaders.includes(header));
        const isBalance =
          normalizedHeaders.includes("time") &&
          normalizedHeaders.some((header) =>
            /^realized (?:pnl|p&l)(?: \(value\))?$/.test(header),
          ) &&
          normalizedHeaders.includes("balance before") &&
          normalizedHeaders.includes("balance after");
        if (isVest || isBalance) {
          result.format = isVest ? "vest" : "tradingview-balance";
          return result;
        }
        const detection = detectMapping(headers);
        result.mapping = detection.mapping;
        // Strategy tester exports may not contain a symbol column.
        result.needsMap =
          !detection.confident &&
          !(
            result.mapping.tradeNo != null &&
            result.mapping.side != null &&
            result.mapping.entry != null &&
            result.mapping.time != null
          );
        if (Object.keys(result.mapping).length === 0)
          throw new Error("Geen trade-kolommen herkend");
      } catch (error) {
        result.error = error instanceof Error ? error.message : "Bestand kon niet worden gelezen";
      }
      return result;
    }),
  );
}

export interface CsvImportResult {
  file: CsvImportFile;
  recognized: number;
  fresh: ImportedTrade[];
  duplicates: number;
  error: string | null;
}

/** Stable file order gives duplicate ownership to the first valid file. */
export function analyzeCsvFiles(
  files: CsvImportFile[],
  existingIds: Iterable<string>,
): CsvImportResult[] {
  const known = new Set(existingIds);
  return files.map((file) => {
    const trades =
      file.error || file.needsMap
        ? []
        : file.format === "vest"
          ? toVestTrades(file.rows)
          : file.format === "tradingview-balance"
            ? toBalanceTrades(file.rows)
            : toTrades(file.rows.slice(1), file.mapping);
    const fresh: ImportedTrade[] = [];
    for (const trade of trades) {
      if (!known.has(trade.external_id)) {
        fresh.push(trade);
        known.add(trade.external_id);
      }
    }
    return {
      file,
      recognized: trades.length,
      fresh,
      duplicates: trades.length - fresh.length,
      error:
        file.error ??
        (!file.needsMap && !trades.length
          ? "Geen geldige trades gevonden (controleer prijzen, datums en orderstatus)"
          : null),
    };
  });
}
