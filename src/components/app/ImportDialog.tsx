import { useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { UploadCloud } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import {
  FIELDS,
  analyzeCsvFiles,
  readCsvFiles,
  rFromPnl,
  type CsvImportFile,
  type CsvImportResult,
} from "@/lib/csv-import";
import { riskAmount, usePrefs } from "@/lib/prefs";
import type { Trade } from "@/lib/trades";
import { cn } from "@/lib/utils";

export function ImportDialog({
  open,
  onOpenChange,
  existing,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  existing: Trade[];
}) {
  const qc = useQueryClient();
  const prefs = usePrefs();
  const [files, setFiles] = useState<CsvImportFile[]>([]);
  const [saved, setSaved] = useState<CsvImportResult[] | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const results = useMemo(
    () =>
      analyzeCsvFiles(
        files,
        existing.flatMap((t) => (t.external_id ? [t.external_id] : [])),
      ),
    [files, existing],
  );
  const display = saved ?? results;
  const risk = riskAmount(prefs);

  async function onFiles(selected: File[]) {
    if (!selected.length || busy) return;
    setBusy(true);
    try {
      setFiles(await readCsvFiles(selected));
      setSaved(null);
      setSummary(null);
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setFiles([]);
    setSaved(null);
    setSummary(null);
    setDrag(false);
  }

  async function save() {
    setBusy(true);
    const outcomes: CsvImportResult[] = [];
    const known = new Set(existing.flatMap((t) => (t.external_id ? [t.external_id] : [])));
    let imported = 0;
    let successfulFiles = 0;
    try {
      for (const file of files) {
        const result = analyzeCsvFiles([file], known)[0];
        if (!result) continue;
        if (result.error || file.needsMap) {
          outcomes.push(result);
          continue;
        }
        try {
          const payload = result.fresh.map((t) => ({
            ...t,
            source: file.format,
            session: "Other",
            setup_type: "Imported",
            timeframe: "—",
            stop_loss: null,
            result_r: rFromPnl(t.pnl, risk),
          }));
          let inserted = 0;
          if (payload.length) {
            const { data, error } = await supabase
              .from("trades")
              .upsert(payload, { onConflict: "user_id,external_id", ignoreDuplicates: true })
              .select("external_id");
            if (error) throw error;
            inserted = data?.length ?? 0;
          }
          result.fresh.forEach((trade) => known.add(trade.external_id));
          imported += inserted;
          successfulFiles++;
          outcomes.push({
            ...result,
            fresh: result.fresh.slice(0, inserted),
            duplicates: result.recognized - inserted,
          });
        } catch (error) {
          outcomes.push({
            ...result,
            error:
              error instanceof Error
                ? error.message
                : error && typeof error === "object" && "message" in error
                  ? String(error.message)
                  : "Import mislukt",
          });
        }
      }
      const message = `${imported} trades geïmporteerd uit ${successfulFiles} bestanden`;
      setSaved(outcomes);
      setSummary(message);
      if (successfulFiles) toast.success(message);
      else toast.error("Geen bestanden geïmporteerd; controleer de fouten per bestand");
      await qc.invalidateQueries({ queryKey: ["trades"] });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Importeer TradingView of Vest Markets</DialogTitle>
          <DialogDescription asChild>
            <div className="space-y-3 text-sm">
              <p>
                <b>Vest Markets:</b> open Portfolio → Order History → Export CSV. Openings- en
                sluitingsorders worden automatisch gekoppeld; fees worden van je winst of verlies
                afgetrokken.
              </p>
              <div>
                <p className="mb-1">
                  <b>TradingView:</b>
                </p>
                <ol className="list-decimal space-y-1 pl-5">
                  <li>
                    Open het <b>Trading Panel</b> onderaan (bijv. Paper Trading).
                  </li>
                  <li>
                    Kies <b>Account History / Balance History</b> voor je geldbedragen, of{" "}
                    <b>History</b> voor orders.
                  </li>
                  <li>
                    Klik op <b>Export data</b> en sleep je CSV-bestanden hieronder.
                  </li>
                </ol>
              </div>
            </div>
          </DialogDescription>
        </DialogHeader>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => input.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            void onFiles(Array.from(e.dataTransfer.files));
          }}
          className={cn(
            "flex h-auto min-h-48 w-full flex-col gap-2 whitespace-normal rounded-lg border-2 border-dashed p-6 text-center",
            drag && "border-primary bg-primary/10",
          )}
        >
          <UploadCloud className="size-10 text-cyan" />
          <span className="font-medium">
            Sleep je TradingView- of Vest Markets-bestanden hierheen
          </span>
          <span className="text-xs text-muted-foreground">
            of klik om meerdere CSV-bestanden te kiezen
          </span>
        </Button>
        <input
          ref={input}
          type="file"
          multiple
          accept=".csv,text/csv"
          aria-label="CSV-bestanden"
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            void onFiles(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
        {display.length > 0 && (
          <ul className="divide-y border-y" aria-label="Resultaten per bestand">
            {display.map((result) => (
              <li key={result.file.id} className="space-y-3 py-4">
                <p className="break-all text-sm font-medium">{result.file.name}</p>
                <p className="text-xs text-muted-foreground">
                  {result.recognized} herkende trades · {result.fresh.length} nieuw ·{" "}
                  {result.duplicates} duplicaten
                </p>
                {result.error && (
                  <p className="text-sm text-loss" role="alert">
                    {result.error}
                  </p>
                )}
                {result.file.needsMap && !result.file.error && (
                  <div className="space-y-2">
                    <p className="text-xs text-muted-foreground">Kies de niet-herkende kolommen:</p>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {FIELDS.filter((f) => f.required).map((field) => (
                        <div key={field.key} className="space-y-1">
                          <Label
                            className="text-xs text-muted-foreground"
                            htmlFor={`${result.file.id}-${field.key}`}
                          >
                            {field.label}
                          </Label>
                          <Select
                            disabled={busy}
                            value={result.file.mapping[field.key]?.toString() ?? "none"}
                            onValueChange={(value) => {
                              setSaved(null);
                              setSummary(null);
                              setFiles((current) =>
                                current.map((file) => {
                                  if (file.id !== result.file.id) return file;
                                  const mapping = { ...file.mapping };
                                  if (value === "none") delete mapping[field.key];
                                  else mapping[field.key] = Number(value);
                                  return {
                                    ...file,
                                    mapping,
                                    needsMap: !FIELDS.filter((f) => f.required).every(
                                      (f) => mapping[f.key] != null,
                                    ),
                                  };
                                }),
                              );
                            }}
                          >
                            <SelectTrigger id={`${result.file.id}-${field.key}`}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="none">— kies —</SelectItem>
                              {(result.file.rows[0] ?? []).map((header, index) => (
                                <SelectItem key={index} value={String(index)}>
                                  {header || `Kolom ${index + 1}`}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {files.length > 0 && (
          <p className="text-xs text-muted-foreground">
            R wordt berekend met je risico per trade uit Settings ({prefs.currency}{" "}
            {risk.toFixed(2)}).
          </p>
        )}
        {summary && (
          <p className="text-sm font-medium text-success" role="status">
            {summary}
          </p>
        )}
        <DialogFooter>
          {summary ? (
            <Button
              variant="outline"
              className="w-full"
              onClick={() => {
                reset();
                onOpenChange(false);
              }}
            >
              Sluiten
            </Button>
          ) : (
            <Button
              variant="hero"
              size="lg"
              className="w-full"
              disabled={!results.some((r) => !r.error && r.recognized > 0) || busy}
              onClick={save}
            >
              {busy ? "Bezig…" : "Importeer"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
