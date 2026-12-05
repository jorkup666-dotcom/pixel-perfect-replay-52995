import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { BookOpen, Upload, Download, Image, Pencil, Plus, Trash2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EmptyState, PageHeader, Panel, RValue } from "@/components/app/ui";
import { TradeFormDialog } from "@/components/app/TradeFormDialog";
import { TradeReviewDialog } from "@/components/app/TradeReviewDialog";
import { ImportDialog } from "@/components/app/ImportDialog";
import { ConceptLink } from "@/components/concepts/ConceptLink";
import { TAG_TO_CONCEPT } from "@/data/ictConcepts";
import { computeStats } from "@/lib/trade-stats";
import { formatDate, usePrefs } from "@/lib/prefs";
import { fmtR } from "@/lib/trades";
import { supabase } from "@/integrations/supabase/client";
import { downloadCsv, signedScreenshotUrl, tradesQuery, type Trade } from "@/lib/trades";

export const Route = createFileRoute("/_authenticated/journal")({
  head: () => ({
    meta: [
      { title: "Trade Journal – TradeKit" },
      { name: "description", content: "Add, edit, filter and export your trades." },
    ],
  }),
  component: Journal,
});

function Journal() {
  const { user } = Route.useRouteContext();
  const qc = useQueryClient();
  const prefs = usePrefs();
  const showResult = (t: Trade) =>
    prefs.pnlDisplay === "r" || t.pnl == null ? (
      <RValue r={t.result_r} />
    ) : (
      <span className={Number(t.pnl) >= 0 ? "num text-success" : "num text-loss"}>
        {prefs.pnlDisplay === "amount"
          ? `${prefs.currency} ${Number(t.pnl).toFixed(2)}`
          : `${((Number(t.pnl) / prefs.accountSize) * 100).toFixed(2)}%`}
      </span>
    );
  const { data: trades = [], isLoading } = useQuery(tradesQuery);
  const [open, setOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [wiping, setWiping] = useState(false);
  const [editing, setEditing] = useState<Trade | null>(null);
  const [reviewing, setReviewing] = useState<Trade | null>(null);
  const [q, setQ] = useState("");
  const [inst, setInst] = useState("all");
  const [setup, setSetup] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const instruments = [...new Set(trades.map((t) => t.instrument))];
  const setups = [...new Set(trades.map((t) => t.setup_type))];
  const filtered = useMemo(
    () =>
      trades.filter(
        (t) =>
          (inst === "all" || t.instrument === inst) &&
          (setup === "all" || t.setup_type === setup) &&
          (!from || t.trade_date >= from) &&
          (!to || t.trade_date <= to) &&
          (!q ||
            `${t.instrument} ${t.setup_type} ${t.notes ?? ""} ${t.session}`
              .toLowerCase()
              .includes(q.toLowerCase())),
      ),
    [trades, q, inst, setup, from, to],
  );
  const del = useMutation({
    mutationFn: async (t: Trade) => {
      if (t.screenshot_path) await supabase.storage.from("screenshots").remove([t.screenshot_path]);
      const { error } = await supabase.from("trades").delete().eq("id", t.id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["trades"] });
      toast.success("Trade deleted");
    },
    onError: (e) => toast.error(e.message),
  });
  async function wipeAllTrades() {
    setWiping(true);
    try {
      const shots = trades.flatMap((trade) =>
        trade.screenshot_path ? [trade.screenshot_path] : [],
      );
      if (shots.length) {
        const { error } = await supabase.storage.from("screenshots").remove(shots);
        if (error) throw error;
      }
      const { error } = await supabase.from("trades").delete().eq("user_id", user.id);
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: ["trades"] });
      toast.success("Alle trades zijn gewist");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Trades wissen is mislukt");
    } finally {
      setWiping(false);
    }
  }
  const openShot = async (p: string) => {
    const u = await signedScreenshotUrl(p);
    if (u) window.open(u, "_blank");
  };
  return (
    <>
      <PageHeader
        title="Trade Journal"
        subtitle={`${filtered.length} of ${trades.length} trades`}
        actions={
          <>
            <Button variant="hero" size="lg" onClick={() => setImportOpen(true)}>
              <Upload /> Importeer trades
            </Button>
            <Button
              variant="outline"
              disabled={!filtered.length}
              onClick={() => downloadCsv(filtered)}
            >
              <Download /> Export CSV
            </Button>
            <Button
              variant="hero"
              onClick={() => {
                setEditing(null);
                setOpen(true);
              }}
            >
              <Plus /> Add trade
            </Button>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="destructive" disabled={!trades.length || wiping}>
                  <Trash2 /> Wis alles
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Alle trades wissen?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Dit verwijdert al je {trades.length} trades en bijbehorende screenshots. Je
                    instellingen blijven behouden. Dit kan niet ongedaan worden gemaakt.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Annuleren</AlertDialogCancel>
                  <AlertDialogAction
                    disabled={wiping}
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    onClick={wipeAllTrades}
                  >
                    {wiping ? "Bezig met wissen…" : "Ja, wis alle trades"}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </>
        }
      />
      <Panel className="mb-4">
        <div className="grid gap-3 md:grid-cols-5">
          <Input placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
          <Select value={inst} onValueChange={setInst}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All instruments</SelectItem>
              {instruments.map((i) => (
                <SelectItem key={i} value={i}>
                  {i}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={setup} onValueChange={setSetup}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All setups</SelectItem>
              {setups.map((i) => (
                <SelectItem key={i} value={i}>
                  {i}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            aria-label="From date"
          />
          <Input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            aria-label="To date"
          />
        </div>
      </Panel>
      {filtered.length > 0 &&
        (() => {
          const st = computeStats(filtered);
          const pnl = filtered.reduce((a, t) => a + Number(t.pnl ?? 0), 0);
          return (
            <div className="mb-4 grid grid-cols-2 gap-3 text-sm md:grid-cols-5">
              {[
                ["Win rate", st.winRate == null ? "—" : `${st.winRate}%`],
                ["Total P/L", pnl ? pnl.toFixed(2) : "—"],
                ["Average R", fmtR(st.avgR)],
                ["Best", fmtR(st.bestR)],
                ["Worst", fmtR(st.worstR)],
              ].map(([k, v]) => (
                <div key={k} className="surface px-4 py-3">
                  <div className="text-xs text-muted-foreground">{k}</div>
                  <div className="num mt-1 font-semibold">{v}</div>
                </div>
              ))}
            </div>
          );
        })()}
      <Panel>
        {!isLoading && filtered.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title={trades.length ? "No matching trades" : "Your journal is empty"}
            body={
              trades.length
                ? "Adjust the filters to see more trades."
                : "Log your first trade to start building your record."
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase text-muted-foreground">
                <tr>
                  {[
                    "Date",
                    "Instrument",
                    "Session",
                    "Dir",
                    "Setup",
                    "TF",
                    "Entry",
                    "SL",
                    "Result",
                    "ICT",
                    "Notes",
                    "",
                  ].map((h) => (
                    <th key={h} className="px-2 py-2 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {filtered.map((t) => (
                  <tr key={t.id} className="hover:bg-muted/40">
                    <td className="num px-2 py-2.5">{formatDate(t.trade_date, prefs)}</td>
                    <td className="px-2 font-medium">{t.instrument}</td>
                    <td className="px-2">{t.session}</td>
                    <td className={t.direction === "long" ? "px-2 text-success" : "px-2 text-loss"}>
                      {t.direction}
                    </td>
                    <td className="px-2">{t.setup_type}</td>
                    <td className="px-2">{t.timeframe}</td>
                    <td className="num px-2">{t.entry}</td>
                    <td className="num px-2">{t.stop_loss ?? "—"}</td>
                    <td className="px-2">{showResult(t)}</td>
                    <td className="px-2 text-xs">
                      {(t.ict_concepts ?? []).map((k) =>
                        TAG_TO_CONCEPT[k] ? (
                          <span key={k} className="mr-2">
                            <ConceptLink id={TAG_TO_CONCEPT[k]!} />
                          </span>
                        ) : null,
                      )}
                    </td>
                    <td
                      className="max-w-48 truncate px-2 text-xs text-muted-foreground"
                      title={t.notes ?? ""}
                    >
                      {t.notes}
                    </td>
                    <td className="whitespace-nowrap px-2 text-right">
                      {t.screenshot_path && (
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label="Screenshot"
                          onClick={() => openShot(t.screenshot_path!)}
                        >
                          <Image />
                        </Button>
                      )}
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="AI-analyse"
                        title="AI-analyse"
                        onClick={() => setReviewing(t)}
                      >
                        <Sparkles className="text-cyan" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Edit"
                        onClick={() => {
                          setEditing(t);
                          setOpen(true);
                        }}
                      >
                        <Pencil />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Delete"
                        onClick={() => confirm("Delete this trade?") && del.mutate(t)}
                      >
                        <Trash2 />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <ImportDialog open={importOpen} onOpenChange={setImportOpen} existing={trades} />
      <TradeReviewDialog trade={reviewing} onOpenChange={(o) => !o && setReviewing(null)} />
      <TradeFormDialog open={open} onOpenChange={setOpen} trade={editing} />
    </>
  );
}
