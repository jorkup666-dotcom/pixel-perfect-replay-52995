import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import { useServerFn } from "@tanstack/react-start";
import { Sparkles } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { reviewTrade } from "@/lib/trade-review.functions";
import type { Trade } from "@/lib/trades";

const ERR: Record<string, string> = { credits: "AI-tegoed is op.", rate: "Te veel verzoeken, probeer het zo opnieuw.", notfound: "Trade niet gevonden.", empty: "Geen analyse ontvangen.", failed: "Analyse mislukt, probeer opnieuw." };

export function TradeReviewDialog({ trade, onOpenChange }: { trade: Trade | null; onOpenChange: (o: boolean) => void }) {
  const run = useServerFn(reviewTrade);
  const [text, setText] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const go = async (id: string) => {
    setBusy(true); setErr(""); setText("");
    try { const r = await run({ data: { tradeId: id } }); if (r.ok) setText(r.text); else setErr(ERR[r.error] ?? ERR["failed"]!); }
    catch { setErr(ERR["failed"]!); } finally { setBusy(false); }
  };
  useEffect(() => { if (trade) go(trade.id); }, [trade?.id]);
  return (
    <Dialog open={!!trade} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Sparkles className="size-5 text-cyan" /> AI-tradeanalyse</DialogTitle>
          <DialogDescription>{trade ? `${trade.instrument} · ${trade.direction} · ${trade.setup_type} · ${trade.trade_date}` : ""}</DialogDescription>
        </DialogHeader>
        {busy && <p className="animate-pulse text-sm text-muted-foreground">Trade en ICT-concept worden geanalyseerd…</p>}
        {err && <div className="space-y-2"><p className="text-sm text-loss">{err}</p>{trade && <Button size="sm" variant="outline" onClick={() => go(trade.id)}>Opnieuw</Button>}</div>}
        {text && <div className="prose prose-sm prose-invert max-w-none text-sm [&_h2]:mt-4 [&_h2]:text-base [&_h2]:font-semibold [&_li]:ml-4 [&_ul]:list-disc"><ReactMarkdown>{text}</ReactMarkdown></div>}
      </DialogContent>
    </Dialog>
  );
}
