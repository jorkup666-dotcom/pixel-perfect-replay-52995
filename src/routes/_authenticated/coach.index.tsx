import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Bot } from "lucide-react";
import { Button } from "@/components/ui/button";
import { chatStore } from "@/lib/chat-store";

export const Route = createFileRoute("/_authenticated/coach/")({ component: CoachHome });

function CoachHome() {
  const navigate = useNavigate();
  return (
    <div className="surface flex min-h-[50vh] flex-col items-center justify-center gap-3 p-8 text-center">
      <Bot className="size-10 text-cyan" />
      <h2 className="text-lg font-semibold">Vraag je coach iets</h2>
      <p className="max-w-sm text-sm text-muted-foreground">De coach kent je journal en ICT-concepten. Vraag bijvoorbeeld welke setup het beste werkt.</p>
      <Button variant="hero" onClick={() => navigate({ to: "/coach/$threadId", params: { threadId: chatStore.create() } })}>Start gesprek</Button>
    </div>
  );
}
