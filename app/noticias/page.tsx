import Link from "next/link";
import { unstable_cache } from "next/cache";
import { Panel } from "@/components/Panel";
import { NewsBoard } from "@/components/NewsBoard";
import { getAllNewsWithCategory } from "@/lib/sources/rss";
import { getWatchlist } from "@/lib/db/watchlistRepo";
import { hasDatabase } from "@/lib/db/client";
import { AssetPerformanceBoard } from "@/components/AssetPerformanceBoard";
import { getMultiPeriodRanking } from "@/lib/multiPeriodRanking";

export const dynamic = "force-dynamic";

const getCachedNews = unstable_cache(
  () => getAllNewsWithCategory(80),
  ["noticias-all-news"],
  { revalidate: 5 * 60 }
);

export default async function NoticiasPage() {
  const now = new Date().toISOString();
  const [items, watchlist, b3, fii, stocks, cripto] = await Promise.all([
    getCachedNews().catch(() => []),
    hasDatabase() ? getWatchlist().catch(() => []) : Promise.resolve([]),
    getMultiPeriodRanking("b3").catch(() => []),
    getMultiPeriodRanking("fii").catch(() => []),
    getMultiPeriodRanking("stocks").catch(() => []),
    getMultiPeriodRanking("cripto").catch(() => []),
  ]);
  const watchlistSymbols = watchlist.map((w) => w.symbol);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-text">Oportunidades</h1>
          <p className="mt-1 text-sm text-text-muted">
            Como cada ativo da sua watchlist está em 1 dia, 1 semana e 1 mês, e as notícias de
            todas as fontes logo abaixo.
          </p>
        </div>
        <Link
          href="/alertas"
          className="shrink-0 rounded border border-gold/40 bg-panel-alt px-3 py-1.5 text-sm text-gold-bright hover:bg-panel"
        >
          Ver Alertas →
        </Link>
      </div>

      <Panel title="Desempenho dos Ativos" updatedAt={now}>
        <AssetPerformanceBoard data={{ b3, fii, stocks, cripto }} />
        <p className="mt-3 text-xs text-text-muted">
          Calculado com o fechamento diário salvo às 18h (Brasília). Não inclui o movimento de hoje
          durante o pregão.
        </p>
      </Panel>

      <Panel title="Notícias — Todas as Fontes" updatedAt={now}>
        <NewsBoard items={items} now={now} watchlistSymbols={watchlistSymbols} />
        <p className="mt-3 text-xs text-text-muted">
          Onde aparece "· Esquerda/Centro/Direita" ao lado da fonte, é a classificação de viés
          editorial do veículo segundo o AllSides Media Bias Chart (allsides.com) — referência
          pública de terceiro, não é análise nossa. Só rotulamos veículo com classificação estável
          e bem documentada; sem o rótulo não significa "neutro", só que não avaliamos. Cobre
          majoritariamente as categorias Geral/Internacional — imprensa financeira (Valor,
          InfoMoney etc.) não tem esse tipo de classificação política.
        </p>
      </Panel>
    </div>
  );
}
