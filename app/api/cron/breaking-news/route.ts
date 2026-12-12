import { NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/cronAuth";
import { hasDatabase } from "@/lib/db/client";
import { getLastBreakingNewsCheck, markBreakingNewsChecked, logAlert, getRecentAlertKeys } from "@/lib/db/alertRepo";
import { getAllNewsWithCategory } from "@/lib/sources/rss";
import { getNewsPriority } from "@/lib/sentiment";

// Varre todos os feeds RSS configurados — com cache frio isso passa fácil de
// 10s (timeout padrão da Vercel), derrubando o GitHub Actions que chama esse
// endpoint a cada 10min.
export const maxDuration = 60;

const PRIORITY_EMOJI: Record<"alta" | "media", string> = { alta: "🔴", media: "🟡" };
import { sendTelegramMessage, hasTelegramConfig, escapeHtml } from "@/lib/sources/telegram";

const CATEGORY_LABEL: Record<string, string> = {
  b3: "B3 / Brasil",
  cripto: "Cripto",
  internacional: "Internacional (mercado)",
  forex: "Forex",
  fii: "FII",
  geral: "Geral",
};

// Roda a cada ~10min (mais frequente que o digest completo de 30min) e só
// dispara pra manchetes de alto impacto (crash, recorde histórico, etc.) —
// não espera o ciclo do digest normal pra essas.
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

  const lastCheck = await getLastBreakingNewsCheck();
  const cutoff = lastCheck ?? new Date(Date.now() - 15 * 60 * 1000);

  const allNews = await getAllNewsWithCategory(200);
  const breaking = allNews
    .filter((item) => new Date(item.publishedAt).getTime() > cutoff.getTime())
    .map((item) => ({ item, priority: getNewsPriority(item.title) }))
    .filter((x): x is { item: (typeof allNews)[number]; priority: "alta" | "media" } => x.priority !== "baixa");

  const seen = await getRecentAlertKeys(breaking.map(({ item }) => `noticia:${item.url}`), 24);
  for (const { item, priority } of breaking) {
    const key = `noticia:${item.url}`;
    // Dedup por URL com cooldown de 24h — evita reenvio se o RSS atualizar o
    // timestamp do mesmo artigo ou se o digest normal já tiver mandado antes.
    if (seen.has(key)) continue;
    seen.add(key);
    const label = CATEGORY_LABEL[item.category] ?? item.category;
    const priorityLabel = priority === "alta" ? "Alta Prioridade" : "Média Prioridade";
    const text =
      `${PRIORITY_EMOJI[priority]} <b>${escapeHtml(priorityLabel)} — ${escapeHtml(label)}</b>\n<a href="${escapeHtml(item.url)}">${escapeHtml(item.title)}</a>\n<i>${escapeHtml(item.source)}</i>`;
    await sendTelegramMessage(text).catch((e) => console.error("Falha ao enviar breaking news pro Telegram:", e, item.url));
    await logAlert(key, item.title, "noticia", item.url);
  }

  await markBreakingNewsChecked();
  return NextResponse.json({ sent: true, count: breaking.length });
}
