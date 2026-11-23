import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { computeStats } from "./trade-stats";

const PROMPT = `Je bent TradeKit Coach, een ervaren ICT-tradingcoach (Inner Circle Trader).
Antwoord in de taal van de gebruiker (standaard Nederlands), beknopt en concreet, met markdown.
Je kent ICT-concepten: liquidity sweeps, FVG, IFVG, BOS, MSS, order blocks, displacement, premium/discount, killzones, HTF bias.
Gebruik de journaldata hieronder om patronen, sterke en zwakke punten te benoemen. Verzin geen trades.
Geef nooit financieel advies of garanties; focus op proces, risicobeheer en discipline.`;

const msg = z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(8000) });

export const sendChat = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ messages: z.array(msg).min(1).max(60) }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: true; text: string } | { ok: false; error: string }> => {
    const { generateResponse, GatewayError } = await import("@lovable.dev/ai-gateway");
    const { data: trades } = await context.supabase
      .from("trades")
      .select("trade_date, instrument, session, direction, setup_type, timeframe, result_r, ict_concepts, notes")
      .order("trade_date", { ascending: false })
      .limit(150);
    const list = trades ?? [];
    const journal = list.length
      ? `Statistieken: ${JSON.stringify(computeStats(list))}\nRecente trades (nieuwste eerst): ${JSON.stringify(list.map((t) => ({ ...t, notes: t.notes?.slice(0, 200) })))}`
      : "De gebruiker heeft nog geen trades gelogd.";
    try {
      const res = await generateResponse({
        model: "openai/gpt-6.1-sol",
        instructions: `${PROMPT}\n\n## Journal\n${journal}`,
        input: data.messages.map((m) => ({ role: m.role, content: m.content })),
      });
      const items = (res.output ?? []) as unknown as { type?: string; content?: { type?: string; text?: string }[] }[];
      const text = items.filter((o) => o.type === "message").flatMap((o) => o.content ?? [])
        .map((c) => (c.type === "output_text" && typeof c.text === "string" ? c.text : "")).join("");
      return text ? { ok: true, text } : { ok: false, error: "empty" };
    } catch (e) {
      console.error("chat failed", e instanceof GatewayError ? { code: e.code, ids: e.ids } : e);
      return { ok: false, error: e instanceof GatewayError && e.code === "payment_required" ? "credits" : e instanceof GatewayError && e.code === "rate_limited" ? "rate" : "failed" };
    }
  });
