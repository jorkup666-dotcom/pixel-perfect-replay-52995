export interface CalendarTrade {
  trade_date: string;
  result_r: number;
  pnl: number | null;
  created_at?: string;
}

export interface DailyPnl {
  date: string;
  trades: number;
  totalR: number;
  pnl: number | null;
  missingPnl: number;
}

const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function summarizeDay(date: string, trades: CalendarTrade[]): DailyPnl {
  const dayTrades = trades.filter((trade) => trade.trade_date === date);
  const knownPnl = dayTrades.filter(
    (trade) => trade.pnl != null && Number.isFinite(Number(trade.pnl)),
  );

  return {
    date,
    trades: dayTrades.length,
    totalR: round(dayTrades.reduce((sum, trade) => sum + Number(trade.result_r), 0)),
    pnl: knownPnl.length
      ? round(knownPnl.reduce((sum, trade) => sum + Number(trade.pnl), 0))
      : null,
    missingPnl: dayTrades.length - knownPnl.length,
  };
}

export function dailyPnlByDate(trades: CalendarTrade[]): Map<string, DailyPnl> {
  const dates = [...new Set(trades.map((trade) => trade.trade_date))];
  return new Map(dates.map((date) => [date, summarizeDay(date, trades)]));
}

export function monthPart(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function shiftMonth(month: string, amount: number): string {
  const [year, monthNumber] = month.split("-").map(Number);
  return monthPart(
    new Date(
      (year ?? 1970) + Math.floor(((monthNumber ?? 1) - 1 + amount) / 12),
      ((monthNumber ?? 1) - 1 + amount + 1200) % 12,
      1,
    ),
  );
}

export function calendarDates(month: string): (string | null)[] {
  const [year, monthNumber] = month.split("-").map(Number);
  const first = new Date(Date.UTC(year ?? 1970, (monthNumber ?? 1) - 1, 1));
  const mondayOffset = (first.getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year ?? 1970, monthNumber ?? 1, 0)).getUTCDate();

  const cellCount = Math.ceil((mondayOffset + daysInMonth) / 7) * 7;

  return Array.from({ length: cellCount }, (_, index) => {
    const day = index - mondayOffset + 1;
    return day > 0 && day <= daysInMonth ? `${month}-${String(day).padStart(2, "0")}` : null;
  });
}
