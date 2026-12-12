import { NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/cronAuth";
import { hasDatabase } from "@/lib/db/client";
import { getRecentAlertKeys, logAlert, hasAnyAlertWithKeyPrefix } from "@/lib/db/alertRepo";
import { getB3FatosRelevantes } from "@/lib/sources/b3Plantao";
import { sendTelegramMessage, hasTelegramConfig, escapeHtml } from "@/lib/sources/telegram";
import { B3_WATCHLIST, FII_WATCHLIST } from "@/lib/watchlist";
import { getWatchlist } from "@/lib/db/watchlistRepo";

export const maxDuration = 60;

const KEY_PREFIX = "fato_relevante:b3:";

// Normaliza nome da empresa para comparação com símbolos da watchlist:
// "PETROBRAS S.A. - Fato Relevante" → "PETR"... não dá pra comparar direto.
// Comparamos por substring do nome: se o ticker aparece no nome da empresa
// (ex.: "VALE" em "VALE S.A.") marcamos como watchlist.
function isInWatchlist(companyName: string, watchlistSymbols: Set<string>): boolean {
  const upper = companyName.toUpperCase();
  for (const sym of watchlistSymbols) {
    // Remove sufixos numéricos (PETR4 → PETR, HGLG11 → HGLG) pra ampliar match
    const base = sym.replace(/\d+$/, "");
    if (upper.includes(base)) return true;
  }
  return false;
}

// Fonte: Plantão de Notícias da B3 (tempo real). Dedup pelo id do comunicado.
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

  let fatos;
  try {
    fatos = await getB3FatosRelevantes();
  } catch (e) {
    console.error("Plantão da B3 indisponível:", e);
    return NextResponse.json({ sent: false, error: String(e) }, { status: 502 });
  }

  // Monta set de símbolos da watchlist para destacar fatos de empresas acompanhadas
  const dbB3 = await getWatchlist("b3").catch(() => []);
  const dbFii = await getWatchlist("fii").catch(() => []);
  const watchlistSymbols = new Set([
    ...B3_WATCHLIST.map((w) => w.symbol),
    ...FII_WATCHLIST.map((w) => w.symbol),
    ...dbB3.map((w) => w.symbol),
    ...dbFii.map((w) => w.symbol),
  ]);

  // Primeira rodada com a fonte nova: marca o que já existe como visto, senão
  // manda dezenas de mensagens de uma vez.
  if (!(await hasAnyAlertWithKeyPrefix(KEY_PREFIX))) {
    for (const f of fatos) await logAlert(`${KEY_PREFIX}${f.id}`, f.headline, "fato_relevante", f.url);
    return NextResponse.json({ sent: true, count: 0, bootstrapped: fatos.length });
  }

  const seen = await getRecentAlertKeys(fatos.map((f) => `${KEY_PREFIX}${f.id}`), 24 * 30);
  let sent = 0;
  for (const f of fatos) {
    const key = `${KEY_PREFIX}${f.id}`;
    if (seen.has(key)) continue;

    const hora = f.dateTime.slice(11, 16);
    const inWatchlist = isInWatchlist(f.company, watchlistSymbols);
    // ⭐ destaca fatos de empresas que você acompanha
    const prefix = inWatchlist ? "⭐ <b>Fato Relevante — Watchlist</b>" : "📢 <b>Fato Relevante — B3</b>";
    const text = `${prefix}\n${escapeHtml(f.company)}\n${hora} · ${escapeHtml(f.url)}`;
    // Só grava o dedup se o envio deu certo, senão o fato se perde.
    try {
      await sendTelegramMessage(text);
      await logAlert(key, f.headline, "fato_relevante", f.url);
      sent++;
    } catch (e) {
      console.error("Falha ao enviar Fato Relevante pro Telegram:", e, f.url);
    }
  }

  return NextResponse.json({ sent: true, count: sent, checked: fatos.length });
}
