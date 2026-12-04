import { useEffect, useState } from "react";
import { Bot, History, Plus, X } from "lucide-react";
import { chatStore, useThreads } from "@/lib/chat-store";
import { cn } from "@/lib/utils";
import { CoachChat } from "./CoachChat";

/** Floating support bot: opens the AI coach from the bottom-right corner. */
export function SupportBot() {
  const [open, setOpen] = useState(false);
  const [showThreads, setShowThreads] = useState(false);
  const [threadId, setThreadId] = useState<string | null>(null);
  const threads = useThreads();
  const active = threads.some((t) => t.id === threadId);

  // Always have a live conversation while the panel is open.
  useEffect(() => {
    if (open && !active) setThreadId(chatStore.create());
  }, [open, active]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const newThread = () => {
    setThreadId(chatStore.create());
    setShowThreads(false);
  };

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col items-end gap-3 md:bottom-6 md:right-6">
      {open && (
        <div
          role="dialog"
          aria-label="AI Coach"
          className="surface flex h-[min(70vh,540px)] w-[min(92vw,380px)] flex-col overflow-hidden"
        >
          <div className="flex items-center gap-2 border-b px-3 py-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/15 text-cyan">
              <Bot className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold leading-tight">AI Coach</p>
              <p className="truncate text-[11px] text-muted-foreground">
                Kent je journal en ICT-concepten
              </p>
            </div>
            <button
              aria-label="Gesprekken"
              aria-expanded={showThreads}
              onClick={() => setShowThreads((v) => !v)}
              className={cn(
                "rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground",
                showThreads && "bg-muted text-foreground",
              )}
            >
              <History className="size-4" />
            </button>
            <button
              aria-label="Nieuw gesprek"
              onClick={newThread}
              className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Plus className="size-4" />
            </button>
            <button
              aria-label="Sluit AI Coach"
              onClick={() => setOpen(false)}
              className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          </div>

          {showThreads && (
            <div className="max-h-40 overflow-y-auto border-b p-2">
              {threads.length === 0 && (
                <p className="p-2 text-xs text-muted-foreground">Nog geen gesprekken</p>
              )}
              {threads.map((t) => (
                <div
                  key={t.id}
                  className={cn(
                    "group flex items-center rounded-md",
                    t.id === threadId ? "bg-muted" : "hover:bg-muted/50",
                  )}
                >
                  <button
                    onClick={() => {
                      setThreadId(t.id);
                      setShowThreads(false);
                    }}
                    className="flex-1 truncate px-2 py-1.5 text-left text-xs"
                  >
                    {t.title}
                  </button>
                  <button
                    aria-label="Verwijder gesprek"
                    onClick={() => chatStore.remove(t.id)}
                    className="p-1.5 text-muted-foreground opacity-60 hover:text-loss group-hover:opacity-100"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {threadId && (
            <CoachChat threadId={threadId} className="min-h-0 flex-1" onNewThread={newThread} />
          )}
        </div>
      )}

      <button
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? "Sluit AI Coach" : "Open AI Coach"}
        aria-expanded={open}
        className="grid size-14 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/25 transition-transform hover:scale-105 active:scale-95"
      >
        {open ? <X className="size-6" /> : <Bot className="size-6" />}
      </button>
    </div>
  );
}
