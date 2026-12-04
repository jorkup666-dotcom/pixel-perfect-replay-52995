import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { Bot, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { chatStore, useThreads } from "@/lib/chat-store";
import { sendChat } from "@/lib/chat.functions";
import { cn } from "@/lib/utils";

const ERR: Record<string, string> = {
  credits: "AI-tegoed is op.",
  rate: "Te veel verzoeken, probeer het zo opnieuw.",
  failed: "Er ging iets mis, probeer opnieuw.",
  empty: "Geen antwoord ontvangen.",
};
const SUGGEST = [
  "Wat is mijn sterkste setup?",
  "Waar verlies ik de meeste R?",
  "Leg een Fair Value Gap uit",
];

/**
 * Shared coach chat window. The caller owns the surrounding box (surface, height)
 * so the same chat works full-page and inside the floating support bot.
 */
export function CoachChat({
  threadId,
  className,
  onNewThread,
}: {
  threadId: string;
  className?: string;
  onNewThread?: () => void;
}) {
  const thread = useThreads().find((t) => t.id === threadId);
  const send = useServerFn(sendChat);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    box.current?.focus();
  }, [busy]);
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth" });
  }, [thread?.messages.length, busy]);

  if (!thread)
    return (
      <div className="p-8 text-center text-sm text-muted-foreground">
        Dit gesprek bestaat niet meer (gesprekken verdwijnen na verversen).{" "}
        {onNewThread ? (
          <button onClick={onNewThread} className="text-cyan hover:underline">
            Start een nieuw gesprek
          </button>
        ) : (
          <Link to="/coach" className="text-cyan hover:underline">
            Start een nieuw gesprek
          </Link>
        )}
      </div>
    );

  const submit = async (text: string) => {
    const content = text.trim();
    if (!content || busy) return;
    setInput("");
    setError(null);
    setBusy(true);
    chatStore.append(threadId, { role: "user", content });
    const history = [...thread.messages, { role: "user" as const, content }];
    try {
      const res = await send({ data: { messages: history } });
      if (res.ok) chatStore.append(threadId, { role: "assistant", content: res.text });
      else setError(ERR[res.error] ?? ERR["failed"]!);
    } catch {
      setError(ERR["failed"]!);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {thread.messages.length === 0 && (
          <div className="flex flex-wrap gap-2">
            {SUGGEST.map((s) => (
              <button
                key={s}
                onClick={() => submit(s)}
                className="rounded-full border px-3 py-1 text-xs text-muted-foreground hover:border-cyan/50 hover:text-foreground"
              >
                {s}
              </button>
            ))}
          </div>
        )}
        {thread.messages.map((m, i) =>
          m.role === "user" ? (
            <div
              key={i}
              className="ml-auto max-w-[80%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-primary px-4 py-2 text-sm text-primary-foreground"
            >
              {m.content}
            </div>
          ) : (
            <div key={i} className="flex gap-3">
              <Bot className="mt-1 size-5 shrink-0 text-cyan" />
              <div className="prose prose-sm prose-invert max-w-none text-sm">
                <ReactMarkdown>{m.content}</ReactMarkdown>
              </div>
            </div>
          ),
        )}
        {busy && (
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <Bot className="size-5 animate-pulse text-cyan" /> Coach denkt na…
          </div>
        )}
        {error && <p className="text-sm text-loss">{error}</p>}
        <div ref={end} />
      </div>
      <form
        className="flex gap-2 border-t p-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit(input);
        }}
      >
        <Textarea
          ref={box}
          rows={2}
          value={input}
          placeholder="Stel een vraag over je trades…"
          className="resize-none"
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit(input);
            }
          }}
        />
        <Button
          type="submit"
          variant="hero"
          size="icon"
          className="self-end"
          disabled={busy || !input.trim()}
          aria-label="Verstuur"
        >
          <Send />
        </Button>
      </form>
    </div>
  );
}
