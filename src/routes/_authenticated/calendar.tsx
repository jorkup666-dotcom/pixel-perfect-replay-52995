import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader, Panel, RValue, StatCard } from "@/components/app/ui";
import { calendarDates, dailyPnlByDate, monthPart, shiftMonth, summarizeDay } from "@/lib/calendar";
import { formatDate, usePrefs } from "@/lib/prefs";
import { fmtR, tradesQuery } from "@/lib/trades";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/calendar")({
  head: () => ({
    meta: [
      { title: "P&L Calendar – TradeKit" },
      {
        name: "description",
        content: "See your daily trading P&L and every trade recorded on each day.",
      },
      { property: "og:title", content: "P&L Calendar – TradeKit" },
      {
        property: "og:description",
        content: "See your daily trading P&L and every trade recorded on each day.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CalendarPage,
});

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun", "Week"];

function money(value: number | null, currency: string) {
  if (value == null) return "—";
  return `${value > 0 ? "+" : value < 0 ? "−" : ""}${currency} ${Math.abs(value).toFixed(2)}`;
}

function monthLabel(month: string) {
  return new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${month}-01T00:00:00Z`),
  );
}

function CalendarPage() {
  const { data: trades = [], isLoading } = useQuery(tradesQuery);
  const prefs = usePrefs();
  const today = new Date();
  const todayDate = `${monthPart(today)}-${String(today.getDate()).padStart(2, "0")}`;
  const latestTradeDate = trades[0]?.trade_date;
  const [monthCursor, setMonthCursor] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const visibleMonth = monthCursor ?? latestTradeDate?.slice(0, 7) ?? monthPart(today);
  const days = useMemo(() => dailyPnlByDate(trades), [trades]);
  const monthTrades = useMemo(
    () => trades.filter((trade) => trade.trade_date.startsWith(visibleMonth)),
    [trades, visibleMonth],
  );
  const latestInMonth = monthTrades[0]?.trade_date;
  const activeDate =
    selectedDate ??
    latestInMonth ??
    (visibleMonth === monthPart(today) ? todayDate : `${visibleMonth}-01`);
  const activeDay = summarizeDay(activeDate, trades);
  const activeTrades = trades.filter((trade) => trade.trade_date === activeDate);
  const monthPnlTrades = monthTrades.filter((trade) => trade.pnl != null);
  const monthPnl = monthPnlTrades.length
    ? monthPnlTrades.reduce((sum, trade) => sum + Number(trade.pnl), 0)
    : null;
  const monthR = monthTrades.reduce((sum, trade) => sum + Number(trade.result_r), 0);
  const winningDays = [...new Set(monthTrades.map((trade) => trade.trade_date))].filter(
    (date) => (days.get(date)?.totalR ?? 0) > 0,
  ).length;
  const tradingDays = new Set(monthTrades.map((trade) => trade.trade_date)).size;

  function goToMonth(amount: number) {
    setMonthCursor(shiftMonth(visibleMonth, amount));
    setSelectedDate(null);
  }

  function goToToday() {
    setMonthCursor(monthPart(today));
    setSelectedDate(todayDate);
  }

  function renderDay(date: string | null, index: number) {
                  if (!date)
                    return (
                      <div
                        key={`empty-${index}`}
                        className="min-h-24 bg-background/60 sm:min-h-28"
                      />
                    );
                  const day = days.get(date);
                  const isSelected = date === activeDate;
                  const isToday = date === todayDate;
                  return (
                    <button
                      key={date}
                      type="button"
                      aria-pressed={isSelected}
                      aria-label={`${formatDate(date, prefs)}: ${day?.trades ?? 0} trades, ${money(day?.pnl ?? null, prefs.currency)}, ${fmtR(day?.totalR)}`}
                      onClick={() => setSelectedDate(date)}
                      className={cn(
                        "min-h-24 bg-card p-1 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:min-h-28 sm:p-2",
                        day && (day.pnl ?? day.totalR) > 0 && "bg-success/15 hover:bg-success/25",
                        day && (day.pnl ?? day.totalR) < 0 && "bg-loss/15 hover:bg-loss/25",
                        isSelected && "ring-2 ring-inset ring-primary",
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={cn(
                            "num text-xs",
                            isToday &&
                              "grid h-6 w-6 place-items-center rounded-full bg-primary text-primary-foreground",
                          )}
                        >
                          {Number(date.slice(-2))}
                        </span>
                        {day && (
                          <span className="hidden text-[10px] text-muted-foreground sm:inline">
                            {day.trades} {day.trades === 1 ? "trade" : "trades"}
                          </span>
                        )}
                      </div>
                      {day && (
                        <div className="mt-3 space-y-1">
                          <div
                            className={cn(
                              "num text-xs font-bold break-words sm:text-base",
                              (day.pnl ?? 0) > 0
                                ? "text-success"
                                : (day.pnl ?? 0) < 0
                                  ? "text-loss"
                                  : "text-muted-foreground",
                            )}
                          >
                            {money(day.pnl, prefs.currency)}
                          </div>
                          <div className="text-[11px]">
                            <RValue r={day.totalR} />
                          </div>
                        </div>
                      )}
                    </button>
                  );
  }

  return (
    <>
      <PageHeader
        title="P&L Calendar"
        subtitle="Your daily results and the trades behind them."
        actions={
          <Button variant="outline" onClick={goToToday}>
            Today
          </Button>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          label="Money made"
          value={money(monthPnl, prefs.currency)}
          tone={(monthPnl ?? 0) > 0 ? "pos" : (monthPnl ?? 0) < 0 ? "neg" : "neutral"}
          hint={
            monthPnlTrades.length < monthTrades.length
              ? `${monthTrades.length - monthPnlTrades.length} trades without an amount`
              : undefined
          }
        />
        <StatCard
          label="Month R"
          value={fmtR(monthR)}
          tone={monthR > 0 ? "pos" : monthR < 0 ? "neg" : "neutral"}
        />
        <StatCard
          label="Trading days"
          value={tradingDays}
          hint={`${winningDays} profitable in R`}
        />
        <StatCard label="Trades" value={monthTrades.length} />
      </div>

      <div className="grid items-start gap-6 2xl:grid-cols-[minmax(0,1fr)_340px]">
        <Panel className="min-w-0">
          <div className="mb-5 flex items-center justify-between gap-3">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Previous month"
              onClick={() => goToMonth(-1)}
            >
              <ChevronLeft />
            </Button>
            <h2 className="text-lg font-semibold">{monthLabel(visibleMonth)}</h2>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Next month"
              onClick={() => goToMonth(1)}
            >
              <ChevronRight />
            </Button>
          </div>
          <div className="overflow-x-auto">
            <div>
              <div className="grid grid-cols-8 border-b pb-2 text-center text-[10px] font-medium uppercase tracking-wider text-muted-foreground sm:text-xs">
                {WEEKDAYS.map((day) => (
                  <div key={day}>{day}</div>
                ))}
              </div>
              <div className="grid grid-cols-8 gap-px overflow-hidden rounded-b-lg border-x border-b bg-border">
                {calendarDates(visibleMonth).flatMap((date, index, all) => {
                  const cell = renderDay(date, index);
                  if (index % 7 !== 6) return [cell];
                  const week = all.slice(index - 6, index + 1).flatMap((d) => (d && days.get(d) ? [days.get(d)!] : []));
                  const weekPnl = week.some((d) => d.pnl != null) ? week.reduce((s, d) => s + (d.pnl ?? 0), 0) : null;
                  const weekR = week.reduce((s, d) => s + d.totalR, 0);
                  return [cell, (
                    <div key={`week-${index}`} className="flex min-h-24 flex-col justify-center bg-muted/40 p-1 text-center sm:min-h-28 sm:p-2">
                      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Week {Math.floor(index / 7) + 1}</div>
                      <div className={cn("num mt-1 text-xs font-bold sm:text-sm", (weekPnl ?? 0) > 0 ? "text-success" : (weekPnl ?? 0) < 0 ? "text-loss" : "text-muted-foreground")}>{money(weekPnl, prefs.currency)}</div>
                      <div className="text-[11px]">{week.length ? <RValue r={weekR} /> : null}</div>
                    </div>
                  )];
                })}
              </div>
            </div>
          </div>
          {isLoading && <p className="mt-4 text-sm text-muted-foreground">Loading your trades…</p>}
        </Panel>

        <Panel title={formatDate(activeDate, prefs)} className="2xl:sticky 2xl:top-20">
          <div className="mb-5 grid grid-cols-2 gap-3">
            <div className="rounded-lg border bg-muted/30 p-3">
              <div className="text-xs text-muted-foreground">Daily P&L</div>
              <div
                className={cn(
                  "num mt-1 font-semibold",
                  (activeDay.pnl ?? 0) > 0
                    ? "text-success"
                    : (activeDay.pnl ?? 0) < 0
                      ? "text-loss"
                      : "",
                )}
              >
                {money(activeDay.pnl, prefs.currency)}
              </div>
            </div>
            <div className="rounded-lg border bg-muted/30 p-3">
              <div className="text-xs text-muted-foreground">Daily R</div>
              <div className="mt-1 font-semibold">
                <RValue r={activeDay.trades ? activeDay.totalR : null} />
              </div>
            </div>
          </div>
          {activeDay.missingPnl > 0 && (
            <p className="mb-4 text-xs text-muted-foreground">
              {activeDay.missingPnl} {activeDay.missingPnl === 1 ? "trade has" : "trades have"} no
              currency P&amp;L amount.
            </p>
          )}
          {activeTrades.length === 0 ? (
            <EmptyState
              icon={CalendarDays}
              title="No trades on this day"
              body="Select a highlighted day to see its recorded trades."
            />
          ) : (
            <div className="space-y-3">
              {activeTrades.map((trade) => (
                <article key={trade.id} className="rounded-lg border p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-semibold">{trade.instrument}</h3>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {trade.setup_type} · {trade.timeframe}
                      </p>
                    </div>
                    <span
                      className={cn(
                        "text-xs font-medium capitalize",
                        trade.direction === "long" ? "text-success" : "text-loss",
                      )}
                    >
                      {trade.direction}
                    </span>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-3 text-sm">
                    <span
                      className={cn(
                        "num",
                        Number(trade.pnl ?? 0) > 0
                          ? "text-success"
                          : Number(trade.pnl ?? 0) < 0
                            ? "text-loss"
                            : "text-muted-foreground",
                      )}
                    >
                      {money(trade.pnl, prefs.currency)}
                    </span>
                    <RValue r={trade.result_r} />
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {trade.session} session · Entry {trade.entry}
                  </p>
                  {trade.notes && (
                    <p className="mt-2 border-t pt-2 text-xs text-muted-foreground">
                      {trade.notes}
                    </p>
                  )}
                </article>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}
