import { NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/cronAuth";
import { hasDatabase } from "@/lib/db/client";
import { getWatchlist } from "@/lib/db/watchlistRepo";
import { getCloses } from "@/lib/db/priceSeriesRepo";
import { getRecentAlerts } from "@/lib/db/alertRepo";
import { getZScoreHighlights } from "@/lib/zscoreService";
import { getWeeklyCalendar, filterHighSignal } from "@/lib/sources/economicCalendar";
import { sendTelegramMessage, hasTelegramConfig, escapeHtml } from "@/lib/sources/telegram";
import { formatPct } from "@/lib/format";
import { B3_WATCHLIST, CRIPTO_WATCHLIST, STOCKS_WATCHLIST, FII_WATCHLIST } from "@/lib/watchlist";
import type { AssetClass } from "@/lib/types";

export const maxDuration = 60;

// Resumo diário do fechamento — dispara às 18h BRT (21h UTC) nos dias úteis.
// Usa dados já coletados no dia (price_series, alertas) e algumas APIs ao
// vivo leves. Não usa CVM nem fontes que podem demorar.
export async function GET(request: Request) {
  if (!(await isCronAuthorized(request))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!hasDatabase()) {
    return NextResponse.json({ sent: false, reason: "DATABASE_URL não configurada" });
  }
  if (!hasTelegramConfig()) {
    return NextResponse.json({ sent: false, reason: "Telegram não configurado" });
  }

  const today = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit" });
  const sections: string[] = [];
  sections.push(`📊 <b>Fechamento de hoje — ${today}</b>`);

  // 1. Maiores movimentos do dia na watchlist (via price_series coletado pelo price-snapshot)
  try {
    const ALL_CLASSES: AssetClass[] = ["b3", "cripto", "fii", "stocks"];
    interface Mover { symbol: string; assetClass: string; changePct: number }
    const movers: Mover[] = [];

    const staticByClass: Partial<Record<AssetClass, { symbol: string }[]>> = {
      b3: B3_WATCHLIST,
      fii: FII_WATCHLIST,
      stocks: STOCKS_WATCHLIST,
      cripto: CRIPTO_WATCHLIST,
    };

    for (const cls of ALL_CLASSES) {
      const dbItems = await getWatchlist(cls).catch(() => []);
      const staticItems = staticByClass[cls] ?? [];
      const all = [...staticItems, ...dbItems.filter((w) => !staticItems.some((s) => s.symbol === w.symbol))];
      for (const item of all) {
        const closes = await getCloses(item.symbol, cls, 2);
        if (closes.length < 2) continue;
        const prev = closes[closes.length - 2].closePrice;
        const last = closes[closes.length - 1].closePrice;
        if (prev === 0) continue;
        movers.push({ symbol: item.symbol, assetClass: cls, changePct: ((last - prev) / prev) * 100 });
      }
    }

    movers.sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct));
    const top = movers.filter((m) => Math.abs(m.changePct) >= 1).slice(0, 8);

    if (top.length > 0) {
      const lines = top
        .map((m) => {
          const emoji = m.changePct > 0 ? "📈" : "📉";
          return `${emoji} ${m.symbol}: ${formatPct(m.changePct)}`;
        })
        .join("\n");
      sections.push(`<b>Maiores movimentos hoje — Watchlist</b>\n${lines}`);
    }
  } catch {
    // sem histórico suficiente ainda
  }

  // 2. Z-score extremo do fechamento (|z| >= 2)
  try {
    const highlights = (await getZScoreHighlights()).filter((z) => Math.abs(z.zScore) >= 2).slice(0, 5);
    if (highlights.length > 0) {
      const lines = highlights
        .map((z) => `• ${z.symbol}: z ${z.zScore >= 0 ? "+" : ""}${z.zScore.toFixed(1)} (${formatPct(z.changePct)} no dia)`)
        .join("\n");
      sections.push(`⚠️ <b>Fora do padrão hoje (z-score)</b>\n${lines}`);
    }
  } catch {
    // z-score indisponível
  }

  // 3. Alertas disparados hoje (breaking-news, fatos relevantes, movimentos)
  try {
    const alerts = await getRecentAlerts(24, 20);
    const relevant = alerts.filter((a) => ["noticia", "fato_relevante", "watchlist"].includes(a.kind)).slice(0, 6);
    if (relevant.length > 0) {
      const lines = relevant
        .map((a) => `• ${a.url ? `<a href="${escapeHtml(a.url)}">${escapeHtml(a.label)}</a>` : escapeHtml(a.label)}`)
        .join("\n");
      sections.push(`🚨 <b>Alertas de hoje</b>\n${lines}`);
    }
  } catch {
    // sem alertas no período
  }

  // 4. Próximos eventos do calendário econômico (amanhã + depois)
  try {
    const calendar = await getWeeklyCalendar();
    const upcoming = filterHighSignal(calendar)
      .filter((e) => {
        const d = new Date(e.date);
        const now = new Date();
        const diff = (d.getTime() - now.getTime()) / (1000 * 3600 * 24);
        return diff >= 0 && diff <= 3;
      })
      .slice(0, 5);
    if (upcoming.length > 0) {
      const lines = upcoming
        .map(
          (e) =>
            `• ${new Date(e.date).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" })} — ${escapeHtml(e.country)}: ${escapeHtml(e.title)}`
        )
        .join("\n");
      sections.push(`🔭 <b>Fique de olho nos próximos dias</b>\n${lines}`);
    }
  } catch {
    // calendário indisponível
  }

  if (sections.length === 1) {
    return NextResponse.json({ sent: false, reason: "Sem dados suficientes pro resumo de hoje" });
  }

  const text = sections.join("\n\n");
  const finalText = text.length > 4000 ? `${text.slice(0, 3950)}\n\n[...veja mais no dashboard]` : text;

  await sendTelegramMessage(finalText).catch((e) => console.error("Falha ao enviar fechamento diário pro Telegram:", e));

  return NextResponse.json({ sent: true, sections: sections.length });
}
