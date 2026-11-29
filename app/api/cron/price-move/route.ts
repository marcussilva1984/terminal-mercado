import { NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/cronAuth";
import { hasDatabase } from "@/lib/db/client";
import { getYahooQuotes } from "@/lib/sources/yahoo";
import { getTopCoinMarkets } from "@/lib/sources/coingecko";
import { notify } from "@/lib/telegramNotify";
import { B3_WATCHLIST, CRIPTO_WATCHLIST, STOCKS_WATCHLIST, FII_WATCHLIST } from "@/lib/watchlist";
import { getWatchlist } from "@/lib/db/watchlistRepo";

export const maxDuration = 60;

// Alertas intra-dia de movimento forte (≥2%) na watchlist — roda a cada
// 10 min no pregão B3 (via pg_cron). Cooldown de 4h por símbolo pra não
// repetir o aviso na mesma sessão. Separado do check-alerts (que roda
// após o fechamento e checa z-score, fluxo, Graham, etc.) pra ser leve
// e não desperdiçar cota de API durante o pregão.
const THRESHOLD = 2; // %
const COOLDOWN_H = 4;

export async function GET(request: Request) {
  if (!(await isCronAuthorized(request))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!hasDatabase()) {
    return NextResponse.json({ checked: false, reason: "DATABASE_URL não configurada" });
  }

  const sent: string[] = [];

  try {
    // Merge watchlist estática + dinâmica do banco
    const [dbB3, dbFii, dbStocks, dbCripto] = await Promise.all([
      getWatchlist("b3").catch(() => []),
      getWatchlist("fii").catch(() => []),
      getWatchlist("stocks").catch(() => []),
      getWatchlist("cripto").catch(() => []),
    ]);

    const b3All = [...B3_WATCHLIST, ...dbB3.filter((w) => !B3_WATCHLIST.some((s) => s.symbol === w.symbol))];
    const fiiAll = [...FII_WATCHLIST, ...dbFii.filter((w) => !FII_WATCHLIST.some((s) => s.symbol === w.symbol))];
    const stocksAll = [...STOCKS_WATCHLIST, ...dbStocks.filter((w) => !STOCKS_WATCHLIST.some((s) => s.symbol === w.symbol))];
    const criptoAll = [...CRIPTO_WATCHLIST, ...dbCripto.filter((w) => !CRIPTO_WATCHLIST.some((s) => s.symbol === w.symbol))];

    const b3Symbols = [...b3All, ...fiiAll].map((w) => `${w.symbol}.SA`);
    const stockSymbols = stocksAll.map((w) => w.symbol);

    const [b3Quotes, stockQuotes, coinMarkets] = await Promise.all([
      getYahooQuotes(b3Symbols),
      getYahooQuotes(stockSymbols),
      getTopCoinMarkets(250).catch(() => []),
    ]);

    // B3 + FII
    for (const w of [...b3All, ...fiiAll]) {
      const q = b3Quotes[`${w.symbol}.SA`];
      if (!q || Math.abs(q.changePct) < THRESHOLD) continue;
      const dir = q.changePct > 0 ? "subiu" : "caiu";
      const emoji = q.changePct > 0 ? "📈" : "📉";
      const label = `${emoji} ${w.symbol} ${dir} ${Math.abs(q.changePct).toFixed(2)}% no dia (agora: R$ ${q.price.toFixed(2)}).`;
      const ok = await notify(`pricemove:${w.symbol}`, label, "watchlist", COOLDOWN_H);
      if (ok) sent.push(w.symbol);
    }

    // Stocks EUA
    for (const w of stocksAll) {
      const q = stockQuotes[w.symbol];
      if (!q || Math.abs(q.changePct) < THRESHOLD) continue;
      const dir = q.changePct > 0 ? "subiu" : "caiu";
      const emoji = q.changePct > 0 ? "📈" : "📉";
      const label = `${emoji} ${w.symbol} ${dir} ${Math.abs(q.changePct).toFixed(2)}% no dia (agora: US$ ${q.price.toFixed(2)}).`;
      const ok = await notify(`pricemove:${w.symbol}`, label, "watchlist", COOLDOWN_H);
      if (ok) sent.push(w.symbol);
    }

    // Cripto
    for (const w of criptoAll) {
      const coin = coinMarkets.find((c) => c.symbol.toLowerCase() === w.symbol.toLowerCase());
      const change = coin?.price_change_percentage_24h;
      if (typeof change !== "number" || Math.abs(change) < THRESHOLD) continue;
      const dir = change > 0 ? "subiu" : "caiu";
      const emoji = change > 0 ? "📈" : "📉";
      const price = coin?.current_price;
      const priceStr = price != null ? ` (agora: US$ ${price.toLocaleString("en-US", { maximumFractionDigits: 4 })})` : "";
      const label = `${emoji} ${w.symbol} ${dir} ${Math.abs(change).toFixed(2)}% em 24h${priceStr}.`;
      const ok = await notify(`pricemove:${w.symbol}`, label, "watchlist", COOLDOWN_H);
      if (ok) sent.push(w.symbol);
    }
  } catch (e) {
    console.error("price-move: erro ao checar movimentos:", e);
    return NextResponse.json({ checked: false, error: String(e) }, { status: 502 });
  }

  return NextResponse.json({ checked: true, alerted: sent });
}
