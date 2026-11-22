import { CheckCircle2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { ConceptLink } from "@/components/concepts/ConceptLink";
import { checklistSnapshot, type Strategy } from "@/lib/strategies";

export function StrategyChecklist({ strategy, checked, onChange }: {
  strategy: Strategy;
  checked: Record<string, boolean>;
  onChange: (next: Record<string, boolean>) => void;
}) {
  const snapshot = checklistSnapshot(strategy.id, { [strategy.id]: checked });
  if (!snapshot) return null;
  return <section className="space-y-5" aria-label={`${strategy.name} checklist`}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3" aria-live="polite">
        <span className="num text-sm">{snapshot.confirmed}/{snapshot.total}</span>
        {snapshot.complete && <span className="flex items-center gap-2 text-sm font-medium text-success"><CheckCircle2 className="size-4" />Setup compleet</span>}
      </div>
      <Button type="button" variant="outline" size="sm" onClick={() => onChange({})}><RotateCcw className="size-4" />Reset</Button>
    </div>
    <Progress value={snapshot.confirmed / snapshot.total * 100} aria-label="Checklistvoortgang" />
    <ol className="divide-y border-y">
      {strategy.steps.map((s, index) => <li key={s.id} className="flex gap-3 py-4">
        <Checkbox id={`${strategy.id}-${s.id}`} checked={checked[s.id] === true} onCheckedChange={(value) => onChange({ ...checked, [s.id]: value === true })} className="mt-0.5 shrink-0" />
        <div className="min-w-0 space-y-1.5">
          <label htmlFor={`${strategy.id}-${s.id}`} className="cursor-pointer text-sm leading-relaxed">{index + 1}. {s.label}</label>
          {s.concepts.length > 0 && <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">{s.concepts.map((id) => <ConceptLink key={id} id={id} />)}</div>}
        </div>
      </li>)}
    </ol>
  </section>;
}