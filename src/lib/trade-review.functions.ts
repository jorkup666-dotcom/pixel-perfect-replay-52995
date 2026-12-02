import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { computeStats } from "./trade-stats";

const PROMPT = `Je bent TradeKit Coach, een ervaren ICT-tradingcoach. Analyseer ÉÉN trade van de gebruiker.
Antwoord in het Nederlands, in markdown, met deze kopjes:
## Samenvatting (2-3 zinnen)
## Wat ging goed
## Verbeterpunten (3-5 concrete, persoonlijke punten; verwijs naar entry/SL/TP/exit, R, sessie/killzone, timeframe, checklist en het ICT-concept)
## ICT-concept check (werd het concept correct toegepast? wat ontbrak?)
## Actie voor volgende trade (één heldere regel)
Gebruik de vergelijkbare trades en statistieken voor persoonlijke patronen. Verzin geen gegevens; noem ontbrekende data. Geen financieel advies.`;

export const reviewTrade = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ tradeId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: true; text: string } | { ok: false; error: string }> => {
    const { streamResponse, GatewayError } = await import("@lovable.dev/ai-gateway");
    const { data: trade } = await context.supabase.from("trades")
      .select("trade_date, instrument, session, direction, entry, stop_loss, take_profit, exit_price, result_r, setup_type, timeframe, ict_concepts, notes, checklist")
      .eq("id", data.tradeId).maybeSingle();
    if (!trade) return { ok: false, error: "notfound" };
    const { data: others } = await context.supabase.from("trades")
      .select("trade_date, instrument, session, direction, setup_type, timeframe, result_r, ict_concepts")
      .order("trade_date", { ascending: false }).limit(150);
    const list = others ?? [];
    const similar = list.filter((t) => t.setup_type === trade.setup_type || t.instrument === trade.instrument).slice(0, 30);
    try {
      const stream = await streamResponse({
        model: "openai/gpt-6.1-sol",
        instructions: PROMPT,
        input: [{ role: "user", content: `Trade: ${JSON.stringify(trade)}\n\nAlgemene statistieken: ${JSON.stringify(computeStats(list))}\n\nVergelijkbare trades (zelfde setup of instrument): ${JSON.stringify(similar)}` }],
      });
      let text = "";
      for await (const ev of stream as AsyncIterable<{ type?: string; delta?: string }>) {
        if (ev.type === "response.output_text.delta" && typeof ev.delta === "string") text += ev.delta;
      }
      return text ? { ok: true, text } : { ok: false, error: "empty" };
    } catch (e) {
      console.error("review failed", e instanceof GatewayError ? { code: e.code, ids: e.ids } : e);
      return { ok: false, error: e instanceof GatewayError && e.code === "payment_required" ? "credits" : e instanceof GatewayError && e.code === "rate_limited" ? "rate" : "failed" };
    }
  });
