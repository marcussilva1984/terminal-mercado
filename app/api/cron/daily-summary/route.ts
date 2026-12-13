import { NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/cronAuth";
import { hasDatabase } from "@/lib/db/client";
import { getMultiPeriodRanking, type MultiPeriodChange } from "@/lib/multiPeriodRanking";
import { getRecentAlerts, hasRecentAlert, logAlert } from "@/lib/db/alertRepo";
import { getFedSpeakerAgenda } from "@/lib/sources/fedCalendar";
import { sendTelegramMessage, hasTelegramConfig, escapeHtml } from "@/lib/sources/telegram";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Resumo do dia numa mensagem só no Telegram (18h45 Brasília, via pg_cron):
// quem mais subiu/caiu na watchlist, quantos avisos saíram hoje e quem do Fed
// fala nas próximas 48h.
const CLASS_LABEL: Record<string, string> = { b3: "B3", fii: "FII", stocks: "EUA", cripto: "Cripto" };
const KIND_LABEL: Record<string, string> = {
  preco: "preço",
  watchlist: "watchlist",
  oportunidade: "oportunidade",
  noticia: "notícia",
  fato_relevante: "fato relevante",
  fluxo: "fluxo B3",
  zscore: "z-score",
};

function fmtPct(v: number) {
  return `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;
}

export async function GET(request: Request) {
  if (!(await isCronAuthorized(request))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!hasDatabase()) return NextResponse.json({ sent: false, reason: "sem banco" });

  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const key = `daily-summary:${today}`;
  if (await hasRecentAlert(key, 20)) return NextResponse.json({ sent: false, reason: "já enviado hoje" });

  const classes = ["b3", "fii", "stocks", "cripto"];
  const [rankings, alerts, fed] = await Promise.all([
    Promise.all(classes.map((c) => getMultiPeriodRanking(c).catch(() => [] as MultiPeriodChange[]))),
    getRecentAlerts(24, 500).catch(() => []),
    getFedSpeakerAgenda(2).catch(() => null),
  ]);

  const all = rankings.flatMap((rows, i) =>
    rows.filter((r) => r.changePct1d !== null).map((r) => ({ ...r, cls: classes[i] }))
  );
  const sorted = [...all].sort((a, b) => (b.changePct1d as number) - (a.changePct1d as number));
  const line = (r: (typeof all)[number]) => `${r.symbol} (${CLASS_LABEL[r.cls]}) ${fmtPct(r.changePct1d as number)}`;

  const parts: string[] = [`🗞 <b>Resumo do dia — ${today.split("-").reverse().join("/")}</b>`];

  if (sorted.length > 0) {
    parts.push(
      `\n<b>Mais subiram (watchlist):</b>\n${sorted.slice(0, 3).map((r) => "▲ " + escapeHtml(line(r))).join("\n")}`,
      `\n<b>Mais caíram:</b>\n${sorted.slice(-3).reverse().map((r) => "▼ " + escapeHtml(line(r))).join("\n")}`
    );
  }

  const counts = new Map<string, number>();
  for (const a of alerts) counts.set(a.kind, (counts.get(a.kind) ?? 0) + 1);
  parts.push(
    counts.size === 0
      ? "\n<b>Avisos hoje:</b> nenhum."
      : `\n<b>Avisos hoje:</b> ${[...counts].map(([k, n]) => `${n} de ${KIND_LABEL[k] ?? k}`).join(", ")}.`
  );

  if (fed && fed.length > 0) {
    const fmt = new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
    const tag: Record<string, string> = { hawkish: " (hawkish)", dovish: " (dovish)", neutro: " (neutro)" };
    parts.push(
      `\n<b>Fed nas próximas 48h:</b>\n${fed
        .map((e) => `• ${fmt.format(new Date(e.whenISO))} — ${e.kind}${e.speaker !== "FOMC" ? ` ${e.speaker}${tag[e.stance] ?? ""}` : ""}`)
        .map(escapeHtml)
        .join("\n")}`
    );
  }

  parts.push(`\nDetalhes: https://terminal-mercado.vercel.app/noticias`);

  if (!hasTelegramConfig()) return NextResponse.json({ sent: false, reason: "sem Telegram" });
  await sendTelegramMessage(parts.join("\n"));
  await logAlert(key, "Resumo diário enviado", "noticia");
  return NextResponse.json({ sent: true });
}
