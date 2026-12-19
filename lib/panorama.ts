import { hasDatabase } from "@/lib/db/client";
import { getActivePriceAlerts } from "@/lib/db/portfolioRepo";
import { getCurrentPrice } from "@/lib/priceLookup";
import { getFearGreedIndex } from "@/lib/sources/onchain";
import { getYahooQuotes } from "@/lib/sources/yahoo";
import { formatNumber, formatPct, formatPrice } from "@/lib/format";

const NEAR_PCT = 5;
const FEAR_LABEL: Record<string, string> = {
  "Extreme Fear": "medo extremo",
  Fear: "medo",
  Neutral: "neutro",
  Greed: "ganância",
  "Extreme Greed": "ganância extrema",
};

async function nearAlerts(): Promise<string[]> {
  if (!hasDatabase()) return [];
  const alerts = (await getActivePriceAlerts()).filter((a) => a.direction === "above" || a.direction === "below");
  const rows = await Promise.all(
    alerts.map(async (a) => {
      const now = await getCurrentPrice(a.symbol, a.assetClass, a.coinId).catch(() => null);
      if (!now?.price) return null;
      const gap = ((a.direction === "above" ? a.targetPrice - now.price : now.price - a.targetPrice) / now.price) * 100;
      const text = `${a.symbol} falta ${formatNumber(Math.max(0, gap), 1)}% (${formatPrice(now.price, now.currency)} → ${formatPrice(a.targetPrice, now.currency)})`;
      return gap <= NEAR_PCT ? { gap, text } : null;
    })
  );
  return rows
    .filter((r) => r !== null)
    .sort((a, b) => a.gap - b.gap)
    .slice(0, 5)
    .map((r) => r.text);
}

// Abertura do briefing da manhã, em texto puro. Fonte que falhar só fica de fora.
export async function getPanorama(): Promise<string[]> {
  const [btc, quotes, fear, near] = await Promise.all([
    getCurrentPrice("BTC", "cripto", "bitcoin").catch(() => null),
    getYahooQuotes(["DX-Y.NYB", "BRL=X"]).catch(() => ({}) as Awaited<ReturnType<typeof getYahooQuotes>>),
    getFearGreedIndex(),
    nearAlerts().catch(() => []),
  ]);
  const lines: string[] = [];
  if (btc) lines.push(`₿ Bitcoin: ${formatPrice(btc.price, "USD")} (${formatPct(btc.changePct)} em 24h)`);
  const brl = quotes["BRL=X"];
  const dxy = quotes["DX-Y.NYB"];
  const dollar = [
    brl && `R$ ${formatNumber(brl.price, 3)} (${formatPct(brl.changePct)})`,
    dxy && `DXY ${formatNumber(dxy.price)} (${formatPct(dxy.changePct)})`,
  ].filter(Boolean);
  if (dollar.length) lines.push(`💵 Dólar: ${dollar.join(" · ")}`);
  if (fear) lines.push(`😨 Medo e ganância (cripto): ${fear.value}/100, ${FEAR_LABEL[fear.classification] ?? fear.classification}`);
  if (near.length) lines.push("🔔 Alertas perto do alvo:", ...near.map((t) => `   • ${t}`));
  return lines;
}
