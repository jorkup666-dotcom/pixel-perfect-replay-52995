import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowLeft, ArrowRight, ListChecks, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/app/ui";
import { StrategyChecklist } from "@/components/app/StrategyChecklist";
import { TradeFormDialog } from "@/components/app/TradeFormDialog";
import { STRATEGIES } from "@/lib/strategies";
import { useChecklist } from "@/lib/use-checklist";

export const Route = createFileRoute("/_authenticated/checklist")({
  head: () => ({ meta: [{ title: "ICT Checklist – TradeKit" }, { name: "description", content: "Controleer acht ICT-strategieën voor je trade." }, { property: "og:title", content: "ICT Checklist – TradeKit" }, { property: "og:description", content: "Controleer acht ICT-strategieën voor je trade." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: ChecklistPage,
});

function ChecklistPage() {
  const { state, update } = useChecklist();
  const [adding, setAdding] = useState(false);
  const strategy = STRATEGIES.find((s) => s.id === state.strategyId);
  return <>
    {strategy && <Button variant="ghost" className="mb-4" onClick={() => update({ ...state, strategyId: null })}><ArrowLeft className="size-4" />Alle strategieën</Button>}
    <PageHeader title={strategy?.name ?? "ICT Checklist"} actions={strategy ? <Button variant="hero" onClick={() => setAdding(true)}><Plus className="size-4" />Trade toevoegen</Button> : undefined} />
    {strategy ? <StrategyChecklist strategy={strategy} checked={state.checked[strategy.id] ?? {}} onChange={(next) => update({ ...state, checked: { ...state.checked, [strategy.id]: next } })} /> :
      <div className="grid gap-4 md:grid-cols-2">{STRATEGIES.map((s) => {
        const confirmed = s.steps.filter((step) => state.checked[s.id]?.[step.id]).length;
        return <Button key={s.id} variant="outline" className="h-auto min-h-28 justify-start gap-4 whitespace-normal p-5 text-left" onClick={() => update({ ...state, strategyId: s.id })}>
          <ListChecks className="size-6 shrink-0 text-cyan" />
          <span className="min-w-0 flex-1"><span className="block font-semibold">{s.name}</span><span className="mt-2 block text-xs text-muted-foreground">{confirmed}/{s.steps.length}{confirmed === s.steps.length ? " · Setup compleet" : ""}</span></span>
          <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
        </Button>;
      })}</div>}
    <TradeFormDialog open={adding} onOpenChange={setAdding} />
  </>;
}
