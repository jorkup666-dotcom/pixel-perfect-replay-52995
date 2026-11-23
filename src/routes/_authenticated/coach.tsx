import { createFileRoute, Link, Outlet, useNavigate, useParams } from "@tanstack/react-router";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/app/ui";
import { chatStore, useThreads } from "@/lib/chat-store";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/coach")({
  head: () => ({ meta: [{ title: "AI Coach – TradeKit" }, { name: "description", content: "Chat met een AI-coach over je trades en ICT-concepten." }] }),
  component: CoachLayout,
});

function CoachLayout() {
  const threads = useThreads();
  const navigate = useNavigate();
  const params = useParams({ strict: false }) as { threadId?: string };
  const newThread = () => navigate({ to: "/coach/$threadId", params: { threadId: chatStore.create() } });
  return (
    <>
      <PageHeader title="AI Coach" subtitle="Gesprekken worden niet bewaard na verversen" actions={<Button variant="hero" onClick={newThread}><Plus /> Nieuw gesprek</Button>} />
      <div className="grid gap-4 md:grid-cols-[220px_1fr]">
        <nav className="surface flex max-h-[30vh] flex-col gap-1 overflow-y-auto p-2 md:max-h-[70vh]">
          {threads.length === 0 && <p className="p-2 text-xs text-muted-foreground">Nog geen gesprekken</p>}
          {threads.map((t) => (
            <div key={t.id} className={cn("group flex items-center rounded-md", t.id === params.threadId ? "bg-muted" : "hover:bg-muted/50")}>
              <Link to="/coach/$threadId" params={{ threadId: t.id }} className="flex-1 truncate px-2 py-2 text-sm">{t.title}</Link>
              <button aria-label="Verwijder gesprek" className="p-2 text-muted-foreground opacity-60 hover:text-loss group-hover:opacity-100"
                onClick={() => { chatStore.remove(t.id); if (t.id === params.threadId) navigate({ to: "/coach" }); }}><Trash2 className="size-4" /></button>
            </div>
          ))}
        </nav>
        <Outlet />
      </div>
    </>
  );
}
