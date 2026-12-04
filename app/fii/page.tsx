import { unstable_cache } from "next/cache";
import { Panel } from "@/components/Panel";
import { StatCard } from "@/components/StatCard";
import { NewsFeed } from "@/components/NewsFeed";
import { getYahooQuote } from "@/lib/sources/yahoo";
import { getFiiSectorPerformance } from "@/lib/sources/brapi";
import { getFiiDividendYieldRanking } from "@/lib/sources/investidor10";
import { getNews } from "@/lib/sources/rss";
import { formatNumber } from "@/lib/format";
import { classifyIndicator, TONE_CLASS } from "@/lib/indicatorColor";
import { hasDatabase } from "@/lib/db/client";
import { getWatchlist } from "@/lib/db/watchlistRepo";
import { getBaseUrl } from "@/lib/baseUrl";
import { FII_WATCHLIST } from "@/lib/watchlist";
import { getFiiMoneyFlowIdeas } from "@/lib/moneyFlowIdeas";
import { MoneyFlowIdeasList } from "@/components/MoneyFlowIdeasList";
import { InsightsList } from "@/components/InsightsList";
import { AnalystRadar } from "@/components/AnalystRadar";
import type { AnalystTarget } from "@/lib/sources/yahooAnalyst";

export const dynamic = "force-dynamic";

const getCachedIfix = unstable_cache(() => getYahooQuote("IFIX.SA"), ["fii-ifix"], { revalidate: 5 * 60 });
const getCachedDY = unstable_cache(() => getFiiDividendYieldRanking(20), ["fii-dy-ranking"], { revalidate: 60 * 60 });
const getCachedSector = unstable_cache(() => getFiiSectorPerformance(), ["fii-sector"], { revalidate: 60 * 60 });
const getCachedFiiNews = unstable_cache(() => getNews("fii", 10), ["fii-news"], { revalidate: 5 * 60 });

async function getFiiAnalystTargets(): Promise<AnalystTarget[]> {
  try {
    const watchlist = FII_WATCHLIST;
    const symbols = watchlist.map((w) => `${w.symbol}.SA`).join(",");
    const res = await fetch(`${getBaseUrl()}/api/analyst-targets?symbols=${encodeURIComponent(symbols)}`, {
      next: { revalidate: 60 * 60 },
    });
    const json = await res.json();
    if (!json.available) return [];
    return json.data as AnalystTarget[];
  } catch {
    return [];
  }
}

interface UpcomingDividend {
  symbol: string;
  label: string;
  exDividendDate: string;
}

async function getUpcomingDividends(): Promise<UpcomingDividend[]> {
  const watchlist = hasDatabase() ? await getWatchlist("fii") : FII_WATCHLIST.map((w, i) => ({ ...w, id: i }));
  const results = await Promise.all(
    watchlist.map(async (w) => {
      try {
        const res = await fetch(`${getBaseUrl()}/api/ticker-detail?symbol=${encodeURIComponent(`${w.symbol}.SA`)}`, {
          next: { revalidate: 120 },
        });
        const json = await res.json();
        if (json.available && json.data.exDividendDate) {
          return { symbol: w.symbol, label: w.label, exDividendDate: json.data.exDividendDate as string };
        }
      } catch {
        // fonte indisponível para este fundo — segue pros demais
      }
      return null;
    })
  );
  const today = new Date().toISOString().slice(0, 10);
  return results
    .filter((r): r is UpcomingDividend => r !== null && r.exDividendDate >= today)
    .sort((a, b) => a.exDividendDate.localeCompare(b.exDividendDate));
}

export default async function FiiPage() {
  const now = new Date().toISOString();

  const [ifixResult, dyResult, sectorResult, news, upcomingDividends, moneyFlowIdeas, analystTargets] = await Promise.all([
    getCachedIfix().catch(() => null),
    getCachedDY().catch(() => null),
    getCachedSector().catch(() => null),
    getCachedFiiNews(),
    getUpcomingDividends().catch(() => null),
    getFiiMoneyFlowIdeas().catch(() => null),
    getFiiAnalystTargets().catch(() => [] as AnalystTarget[]),
  ]);

  const insights: string[] = [];

  const plausibleDYs = dyResult?.filter((f) => f.dividendYieldPct > 0 && f.dividendYieldPct <= 25).slice(0, 3) ?? [];
  plausibleDYs.forEach((f, i) => {
    insights.push(
      i === 0
        ? `${f.symbol} lidera dividend yield 12m entre os fundos líquidos (${formatNumber(f.dividendYieldPct)}%).`
        : `${f.symbol} também entre os maiores DY 12m (${formatNumber(f.dividendYieldPct)}%).`
    );
  });

  if (sectorResult && sectorResult.length > 0) {
    const bestSectors = sectorResult.slice(0, 3).filter((s) => s.avgChangePct > 0);
    const worstSectors = sectorResult.slice(-2).filter((s) => s.avgChangePct < 0);
    bestSectors.forEach((s, i) => {
      insights.push(
        i === 0
          ? `Segmento ${s.subsector} lidera o dia (${formatNumber(s.avgChangePct)}%), entre ${s.count} fundos líquidos.`
          : `Segmento ${s.subsector} também em alta (${formatNumber(s.avgChangePct)}%).`
      );
    });
    worstSectors.forEach((s) => {
      insights.push(`Segmento ${s.subsector} é dos piores do dia (${formatNumber(s.avgChangePct)}%).`);
    });
  }

  if (ifixResult) {
    insights.push(
      `IFIX ${ifixResult.changePct >= 0 ? "sobe" : "cai"} ${formatNumber(Math.abs(ifixResult.changePct))}% hoje — leitura geral do humor do mercado de FIIs.`
    );
  }

  insights.push("Para próxima data de dividendo (ex-dividendo) de um fundo específico, consulte a aba Fundamentalista.");

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold text-text">FII</h1>
        <p className="mt-1 text-sm text-text-muted">
          IFIX e rankings via Yahoo Finance / brapi.dev; dividend yield via investidor10.com.br.
        </p>
      </div>

      {ifixResult && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatCard label="IFIX" value={formatNumber(ifixResult.price)} changePct={ifixResult.changePct} />
        </div>
      )}

      {insights.length > 0 && (
        <Panel title="Insights do Dia" updatedAt={now}>
          <InsightsList items={insights} defaultCount={12} />
        </Panel>
      )}

      <Panel title="Onde o Dinheiro Está Indo" updatedAt={now}>
        {moneyFlowIdeas ? (
          <MoneyFlowIdeasList items={moneyFlowIdeas} />
        ) : (
          <p className="text-sm text-down">Fonte indisponível no momento.</p>
        )}
      </Panel>


      <Panel title="Radar de Analistas — Watchlist FII" updatedAt={now}>
        <AnalystRadar targets={analystTargets} />
      </Panel>

      <Panel title="Maiores Dividend Yields (12 meses)" updatedAt={now}>
        {dyResult ? (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-text-muted">
                <th className="pb-2 font-medium">Fundo</th>
                <th className="pb-2 font-medium text-right">DY 12m</th>
              </tr>
            </thead>
            <tbody>
              {dyResult.map((f) => (
                <tr key={f.symbol} className="border-b border-border/50 last:border-0">
                  <td className="py-2">
                    <div className="font-medium text-text">{f.symbol}</div>
                    <div className="text-xs text-text-muted">{f.name}</div>
                  </td>
                  <td className={`py-2 text-right ${TONE_CLASS[classifyIndicator("Div. Yield", `${f.dividendYieldPct}`)]}`}>
                    {formatNumber(f.dividendYieldPct)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-down">Fonte indisponível no momento.</p>
        )}
      </Panel>

      <Panel title="Próximos Dividendos (Watchlist)" updatedAt={now}>
        {upcomingDividends && upcomingDividends.length > 0 ? (
          <ul className="flex flex-col divide-y divide-border/50">
            {upcomingDividends.map((d) => (
              <li key={d.symbol} className="flex items-center justify-between py-2 first:pt-0 last:pb-0 text-sm">
                <span className="text-text">
                  {d.symbol} <span className="text-text-muted">— {d.label}</span>
                </span>
                <span className="text-gold-bright">{new Date(d.exDividendDate).toLocaleDateString("pt-BR")}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-text-muted">Nenhuma data de ex-dividendo futura disponível pra watchlist agora.</p>
        )}
        <p className="mt-3 text-xs text-text-muted">
          Data de ex-dividendo (não é a data de pagamento) via Yahoo Finance, pros fundos da sua{" "}
          <a href="/watchlist" className="text-gold-bright hover:underline">
            Watchlist
          </a>
          .
        </p>
      </Panel>

      <Panel title="Desempenho por Segmento" updatedAt={now}>
        {sectorResult && sectorResult.length > 0 ? (
          <ul className="flex flex-col divide-y divide-border/50">
            {sectorResult.map((s) => (
              <li key={s.subsector} className="flex items-center justify-between py-1.5 text-sm">
                <span className="text-text">
                  {s.subsector} <span className="text-text-muted">({s.count} fundos)</span>
                </span>
                <span className={s.avgChangePct >= 0 ? "text-up" : "text-down"}>
                  {s.avgChangePct >= 0 ? "+" : ""}
                  {s.avgChangePct.toFixed(2)}%
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-down">Fonte indisponível no momento.</p>
        )}
        <p className="mt-3 text-xs text-text-muted">
          Variação média das cotas por segmento (mínimo de 3 fundos líquidos por segmento).
        </p>
      </Panel>

      <p className="text-xs text-text-muted">
        Não existe fluxo público por tipo de investidor por fundo — &ldquo;mais vendidos&rdquo; aqui é
        só a maior queda de cota do dia, um proxy, não um dado oficial de fluxo.
      </p>

      <Panel title="Notícias FII" updatedAt={now}>
        <NewsFeed items={news} now={now} />
      </Panel>
    </div>
  );
}
