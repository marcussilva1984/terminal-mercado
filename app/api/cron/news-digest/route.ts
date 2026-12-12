import { NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/cronAuth";
import { hasDatabase } from "@/lib/db/client";
import { getLastDigestTime, markDigestSent, getRecentAlertKeys, logAlert } from "@/lib/db/alertRepo";
import { getAllNewsWithCategory } from "@/lib/sources/rss";
import { sendTelegramMessage, hasTelegramConfig, escapeHtml } from "@/lib/sources/telegram";

// Mesmo motivo do breaking-news/fatos-relevantes: varredura de feeds RSS
// pode passar do timeout padrão da Vercel (10s) com cache frio.
export const maxDuration = 60;
import { getNewsPriority } from "@/lib/sentiment";

// Telegram não suporta cor de texto (só HTML básico: negrito, itálico, link) —
// usa emoji como substituto visual de prioridade nas mensagens.
const PRIORITY_EMOJI: Record<"alta" | "media" | "baixa", string> = { alta: "🔴", media: "🟡", baixa: "⚪" };

const CATEGORY_LABEL: Record<string, string> = {
  b3: "B3 / Brasil",
  cripto: "Cripto",
  internacional: "Internacional (mercado)",
  forex: "Forex",
  fii: "FII",
  geral: "Geral",
};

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

  const lastRun = await getLastDigestTime();
  const cutoff = lastRun ?? new Date(Date.now() - 35 * 60 * 1000); // primeira vez: últimos 35 min

  const allNews = await getAllNewsWithCategory(200);
  const fresh = allNews
    .filter((item) => new Date(item.publishedAt).getTime() > cutoff.getTime())
    .sort((a, b) => new Date(a.publishedAt).getTime() - new Date(b.publishedAt).getTime());

  if (fresh.length === 0) {
    await markDigestSent();
    return NextResponse.json({ sent: true, count: 0 });
  }

  // Uma mensagem por notícia (em vez de um bloco com várias) — assim o
  // Telegram consegue montar o preview grande (imagem + descrição) de cada
  // link individualmente, em vez de só previsualizar o primeiro link de uma
  // mensagem com vários.
  const seen = await getRecentAlertKeys(fresh.map((item) => `noticia:${item.url}`), 24);
  for (const item of fresh) {
    const key = `noticia:${item.url}`;
    // Dedup por URL com cooldown de 24h — evita reenvio se o RSS republicar
    // o artigo com timestamp atualizado, ou se o breaking-news já tiver mandado.
    if (seen.has(key)) continue;
    seen.add(key);
    const label = CATEGORY_LABEL[item.category] ?? item.category;
    const priority = getNewsPriority(item.title);
    const text = `${PRIORITY_EMOJI[priority]} <b>${escapeHtml(label)}</b>\n<a href="${escapeHtml(item.url)}">${escapeHtml(item.title)}</a>\n<i>${escapeHtml(item.source)}</i>`;
    await sendTelegramMessage(text).catch((e) => console.error("Falha ao enviar notícia pro Telegram:", e, item.url));
    await logAlert(key, item.title, "noticia", item.url);
  }

  await markDigestSent();
  return NextResponse.json({ sent: true, count: fresh.length });
}
