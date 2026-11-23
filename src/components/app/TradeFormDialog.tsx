import * as React from "react";
import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { ICT_CONCEPTS, SESSIONS, SETUP_TYPES, TIMEFRAMES } from "@/lib/ict";
import { tradeFormSchema, uploadScreenshot, type Trade, type TradeFormValues } from "@/lib/trades";
import { cn } from "@/lib/utils";
import { StrategyChecklist } from "./StrategyChecklist";
import { STRATEGIES, EMPTY_CHECKLIST, checklistSnapshot, stateFromSnapshot, type ChecklistState } from "@/lib/strategies";
import { readChecklist } from "@/lib/use-checklist";
import { useServerFn } from "@tanstack/react-start";
import { readTradeScreenshot } from "@/lib/screenshot.functions";
import { Sparkles } from "lucide-react";

const AI_FIELD: Record<string, keyof TradeFormValues> = { date: "trade_date", ict_concept: "ict_concepts" };
const toDataUrl = (f: File) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(f); });

const empty = (): TradeFormValues => ({
  trade_date: new Date().toISOString().slice(0, 10), instrument: "", session: "", direction: "long",
  entry: "", stop_loss: "", take_profit: "", exit_price: "", result_r: "", setup_type: "",
  timeframe: "", notes: "", ict_concepts: [],
});

const fromTrade = (t: Trade): TradeFormValues => ({
  trade_date: t.trade_date, instrument: t.instrument, session: t.session,
  direction: t.direction as "long" | "short", entry: String(t.entry), stop_loss: t.stop_loss == null ? "" : String(t.stop_loss),
  take_profit: t.take_profit == null ? "" : String(t.take_profit),
  exit_price: t.exit_price == null ? "" : String(t.exit_price), result_r: String(t.result_r),
  setup_type: t.setup_type, timeframe: t.timeframe, notes: t.notes ?? "", ict_concepts: t.ict_concepts ?? [],
});

const UncertainCtx = React.createContext<Set<string>>(new Set());

function Field({ id, label, error, children }: { id: string; label: string; error?: string | undefined; children: React.ReactNode }) {
  const unsure = React.useContext(UncertainCtx).has(id);
  return (
    <div className={cn("space-y-1.5", unsure && "rounded-md p-1.5 ring-1 ring-cyan/60")}>
      <Label htmlFor={id} className="text-xs text-muted-foreground">{label}{unsure && <span className="ml-1 text-cyan">· controleer (AI onzeker)</span>}</Label>
      {children}
      {error && <p className="text-xs text-loss">{error}</p>}
    </div>
  );
}

export function TradeFormDialog({ open, onOpenChange, trade }: { open: boolean; onOpenChange: (o: boolean) => void; trade?: Trade | null }) {
  const qc = useQueryClient();
  const [v, setV] = useState<TradeFormValues>(empty());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [file, setFile] = useState<File | null>(null);
  const [removeShot, setRemoveShot] = useState(false);
  const [checklist, setChecklist] = useState<ChecklistState>(EMPTY_CHECKLIST);
  const [uncertain, setUncertain] = useState<Set<string>>(new Set());
  const [reading, setReading] = useState(false);
  const readShot = useServerFn(readTradeScreenshot);

  const analyze = async (f: File) => {
    if (!f.type.startsWith("image/")) { toast.error("Kies een afbeelding"); return; }
    if (f.size > 6 * 1024 * 1024) { toast.error("Afbeelding is te groot voor AI-uitlezing (max 6 MB)"); return; }
    setFile(f); setReading(true);
    try {
      const res = await readShot({ data: { image: await toDataUrl(f) } });
      if (!res.ok) {
        toast.error(res.error === "credits" ? "AI-tegoed is op" : res.error === "unreadable" ? "Geen trade herkend in deze screenshot" : "Uitlezen mislukt, probeer opnieuw");
        return;
      }
      const t = res.trade;
      const num = (x: number | null) => (x == null ? undefined : String(x));
      setV((p) => ({
        ...p,
        trade_date: t.date && /^\d{4}-\d{2}-\d{2}$/.test(t.date) ? t.date : p.trade_date,
        instrument: t.instrument?.toUpperCase() ?? p.instrument,
        direction: t.direction ?? p.direction,
        entry: num(t.entry) ?? p.entry, stop_loss: num(t.stop_loss) ?? p.stop_loss,
        take_profit: num(t.take_profit) ?? p.take_profit, exit_price: num(t.exit_price) ?? p.exit_price,
        result_r: num(t.result_r) ?? p.result_r,
        timeframe: t.timeframe && TIMEFRAMES.includes(t.timeframe) ? t.timeframe : p.timeframe,
        ict_concepts: t.ict_concept && ICT_CONCEPTS.some((c) => c.key === t.ict_concept) && !p.ict_concepts.includes(t.ict_concept) ? [...p.ict_concepts, t.ict_concept] : p.ict_concepts,
      }));
      setUncertain(new Set(t.uncertain.map((k) => AI_FIELD[k] ?? k)));
      toast.success(t.uncertain.length ? `Ingevuld — controleer ${t.uncertain.length} gemarkeerde veld(en)` : "Tradegegevens ingevuld");
    } catch { toast.error("Uitlezen mislukt, probeer opnieuw"); }
    finally { setReading(false); }
  };

  useEffect(() => {
    if (open) { setV(trade ? fromTrade(trade) : empty()); setErrors({}); setFile(null); setRemoveShot(false); setUncertain(new Set()); setChecklist(trade ? stateFromSnapshot(trade.checklist) ?? EMPTY_CHECKLIST : readChecklist()); }
  }, [open, trade]);

  const set = <K extends keyof TradeFormValues>(k: K, val: TradeFormValues[K]) => {
    setV((p) => ({ ...p, [k]: val }));
    setUncertain((u) => { if (!u.has(k)) return u; const n = new Set(u); n.delete(k); return n; });
  };

  // Suggest R from entry/stop/exit when the user hasn't typed one.
  const suggestedR = (() => {
    const e = Number(v.entry), s = Number(v.stop_loss), x = Number(v.exit_price);
    if (!v.entry || !v.stop_loss || !v.exit_price || e === s) return null;
    const risk = Math.abs(e - s);
    const r = (v.direction === "long" ? x - e : e - x) / risk;
    return Number.isFinite(r) ? Math.round(r * 100) / 100 : null;
  })();

  const save = useMutation({
    mutationFn: async () => {
      const parsed = tradeFormSchema.safeParse(v);
      if (!parsed.success) {
        const errs: Record<string, string> = {};
        parsed.error.issues.forEach((i) => (errs[String(i.path[0])] = i.message));
        setErrors(errs);
        throw new Error("validation");
      }
      const d = parsed.data;
      if (d.direction === "long" && Number(d.stop_loss) >= Number(d.entry)) {
        setErrors({ stop_loss: "For a long, stop loss must be below entry" }); throw new Error("validation");
      }
      if (d.direction === "short" && Number(d.stop_loss) <= Number(d.entry)) {
        setErrors({ stop_loss: "For a short, stop loss must be above entry" }); throw new Error("validation");
      }
      let screenshot_path = removeShot ? null : trade?.screenshot_path ?? null;
      if (file) {
        if (file.size > 10 * 1024 * 1024) { setErrors({ screenshot: "Max 10 MB" }); throw new Error("validation"); }
        screenshot_path = await uploadScreenshot(file);
      }
      const row = {
        trade_date: d.trade_date, instrument: d.instrument.toUpperCase(), session: d.session, direction: d.direction,
        entry: Number(d.entry), stop_loss: Number(d.stop_loss),
        take_profit: d.take_profit ? Number(d.take_profit) : null, exit_price: d.exit_price ? Number(d.exit_price) : null,
        result_r: Number(d.result_r), setup_type: d.setup_type, timeframe: d.timeframe,
        notes: d.notes?.trim() || null, ict_concepts: d.ict_concepts, screenshot_path,
        checklist: checklistSnapshot(checklist.strategyId, checklist.checked) ?? (trade?.checklist ?? {}),
      };
      const { error } = trade
        ? await supabase.from("trades").update(row).eq("id", trade.id)
        : await supabase.from("trades").insert(row);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["trades"] });
      toast.success(trade ? "Trade updated" : "Trade added");
      onOpenChange(false);
    },
    onError: (e) => { if (e.message !== "validation") toast.error(e.message); },
  });

  const sel = (k: "session" | "setup_type" | "timeframe", opts: string[]) => (
    <Select value={v[k]} onValueChange={(x) => set(k, x)}>
      <SelectTrigger id={k}><SelectValue placeholder="Select" /></SelectTrigger>
      <SelectContent>{opts.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
    </Select>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{trade ? "Edit trade" : "Add trade"}</DialogTitle>
          <DialogDescription>Record what actually happened. Results are entered in R multiples.</DialogDescription>
        </DialogHeader>
        <label
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) analyze(f); }}
          onPaste={(e) => { const f = e.clipboardData.files[0]; if (f) analyze(f); }}
          tabIndex={0}
          className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-cyan/50 bg-cyan/5 p-4 text-sm hover:bg-cyan/10">
          <Sparkles className={cn("size-5 text-cyan", reading && "animate-pulse")} />
          <div className="flex-1">
            <div className="font-medium">{reading ? "Screenshot wordt uitgelezen…" : "Vul in vanuit screenshot"}</div>
            <div className="text-xs text-muted-foreground">Sleep, plak (Ctrl+V) of klik om een chart- of positiescreenshot te kiezen. Onzekere velden worden gemarkeerd.</div>
          </div>
          <input type="file" accept="image/*" className="hidden" disabled={reading} onChange={(e) => { const f = e.target.files?.[0]; if (f) analyze(f); e.target.value = ""; }} />
        </label>
        <UncertainCtx.Provider value={uncertain}>
        <form className="grid grid-cols-2 gap-4 md:grid-cols-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <Field id="trade_date" error={errors["trade_date"]} label="Date"><Input id="trade_date" type="date" value={v.trade_date} onChange={(e) => set("trade_date", e.target.value)} /></Field>
          <Field id="instrument" error={errors["instrument"]} label="Instrument"><Input id="instrument" placeholder="e.g. NQ, EURUSD" value={v.instrument} onChange={(e) => set("instrument", e.target.value)} /></Field>
          <Field id="session" error={errors["session"]} label="Session">{sel("session", SESSIONS)}</Field>
          <Field id="direction" error={errors["direction"]} label="Direction">
            <div className="grid grid-cols-2 gap-1 rounded-md border p-1">
              {(["long", "short"] as const).map((d) => (
                <button type="button" key={d} onClick={() => set("direction", d)}
                  className={cn("rounded px-2 py-1 text-sm capitalize transition-colors",
                    v.direction === d ? (d === "long" ? "bg-success/20 text-success" : "bg-loss/20 text-loss") : "text-muted-foreground hover:bg-muted")}>{d}</button>
              ))}
            </div>
          </Field>
          <Field id="setup_type" error={errors["setup_type"]} label="Setup type">{sel("setup_type", SETUP_TYPES)}</Field>
          <Field id="timeframe" error={errors["timeframe"]} label="Timeframe">{sel("timeframe", TIMEFRAMES)}</Field>
          <Field id="entry" error={errors["entry"]} label="Entry"><Input id="entry" inputMode="decimal" value={v.entry} onChange={(e) => set("entry", e.target.value)} /></Field>
          <Field id="stop_loss" error={errors["stop_loss"]} label="Stop loss"><Input id="stop_loss" inputMode="decimal" value={v.stop_loss} onChange={(e) => set("stop_loss", e.target.value)} /></Field>
          <Field id="take_profit" error={errors["take_profit"]} label="Take profit (optional)"><Input id="take_profit" inputMode="decimal" value={v.take_profit} onChange={(e) => set("take_profit", e.target.value)} /></Field>
          <Field id="exit_price" error={errors["exit_price"]} label="Exit (optional)"><Input id="exit_price" inputMode="decimal" value={v.exit_price} onChange={(e) => set("exit_price", e.target.value)} /></Field>
          <Field id="result_r" error={errors["result_r"]} label="Result (R)">
            <Input id="result_r" inputMode="decimal" placeholder="e.g. 2 or -1" value={v.result_r} onChange={(e) => set("result_r", e.target.value)} />
            {suggestedR != null && String(suggestedR) !== v.result_r && (
              <button type="button" className="text-xs text-cyan hover:underline" onClick={() => set("result_r", String(suggestedR))}>
                Use calculated {suggestedR}R
              </button>
            )}
          </Field>
          <Field id="screenshot" error={errors["screenshot"]} label="Screenshot">
            <Input id="screenshot" type="file" accept="image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            {trade?.screenshot_path && !file && (
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input type="checkbox" checked={removeShot} onChange={(e) => setRemoveShot(e.target.checked)} /> Remove current
              </label>
            )}
          </Field>
          <div className="col-span-full space-y-2">
            <Label className="text-xs text-muted-foreground">ICT concepts present{uncertain.has("ict_concepts") && <span className="ml-1 text-cyan">· controleer (AI onzeker)</span>}</Label>
            <div className="flex flex-wrap gap-2">
              {ICT_CONCEPTS.map((c) => {
                const on = v.ict_concepts.includes(c.key);
                return (
                  <button type="button" key={c.key}
                    onClick={() => set("ict_concepts", on ? v.ict_concepts.filter((x) => x !== c.key) : [...v.ict_concepts, c.key])}
                    className={cn("rounded-full border px-3 py-1 text-xs transition-colors",
                      on ? "border-cyan bg-cyan/15 text-cyan" : "text-muted-foreground hover:border-cyan/50")}>
                    {c.name}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="col-span-full">
            <Field id="notes" error={errors["notes"]} label="Notes"><Textarea id="notes" rows={4} placeholder="Context, execution, emotions, lessons…" value={v.notes} onChange={(e) => set("notes", e.target.value)} /></Field>
          </div>
          <div className="col-span-full space-y-4 border-t pt-4">
            <Label htmlFor="strategy">ICT-strategie</Label>
            <Select value={checklist.strategyId ?? "none"} onValueChange={(id) => {
              setChecklist((p) => ({ ...p, strategyId: id === "none" ? null : id }));
              const strategy = STRATEGIES.find((s) => s.id === id);
              if (strategy) set("setup_type", strategy.name);
            }}>
              <SelectTrigger id="strategy"><SelectValue placeholder="Kies een strategie" /></SelectTrigger>
              <SelectContent><SelectItem value="none">Geen strategie</SelectItem>{STRATEGIES.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
            </Select>
            {STRATEGIES.filter((s) => s.id === checklist.strategyId).map((s) => <StrategyChecklist key={s.id} strategy={s} checked={checklist.checked[s.id] ?? {}} onChange={(next) => setChecklist((p) => ({ ...p, checked: { ...p.checked, [s.id]: next } }))} />)}
          </div>
          <DialogFooter className="col-span-full">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" variant="hero" disabled={save.isPending}>{save.isPending ? "Saving…" : trade ? "Save changes" : "Add trade"}</Button>
          </DialogFooter>
        </form>
        </UncertainCtx.Provider>
      </DialogContent>
    </Dialog>
  );
}
