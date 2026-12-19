import { Suspense } from "react";
import { Panel } from "@/components/Panel";
import { DayBriefing } from "@/components/DayBriefing";
import { StatCard } from "@/components/StatCard";
import { FlowSemaphore } from "@/components/FlowSemaphore";
import { ZScoreHighlightList } from "@/components/ZScoreHighlightList";
import { EconomicCalendar } from "@/components/EconomicCalendar";
import { CopyResumoButton } from "@/components/CopyResumoButton";
import { Headline } from "@/components/Headline";
import { unstable_cache } from "next/cache";
import { getAllNewsWithCategory } from "@/lib/sources/rss";
import { pickHeadline } from "@/lib/sentiment";
import { getFlowHistory } from "@/lib/sources/b3Flow";
import { buildFlowSegments } from "@/lib/semaphore";
import { getZScoreHighlights } from "@/lib/zscoreService";
import { getRealHighlightCards } from "@/lib/tickerService";
import { getWeeklyCalendar, filterHighSignal, filterUpcoming } from "@/lib/sources/economicCalendar";

export const dynamic = "force-dynamic";

const getCachedHomeNews = unstable_cache(
  async () => (await getAllNewsWithCategory(500)).filter((n) => n.category !== "geral" && n.source !== "Seeking Alpha"),
  ["home-news-v3"],
  { revalidate: 5 * 60 }
);
const getCachedFlow = unstable_cache(() => getFlowHistory(), ["home-b3flow"], { revalidate: 10 * 60 });
const getCachedCalendar = unstable_cache(() => getWeeklyCalendar(), ["home-calendar"], { revalidate: 60 * 60 });

export default async function HomePage() {
  const [news, flowResult, zScoreHighlights, highlightCards, calendarResult] = await Promise.all([
    getCachedHomeNews(),
    getCachedFlow().catch(() => null),
    getZScoreHighlights().catch(() => null),
    getRealHighlightCards().catch(() => []),
    getCachedCalendar().catch(() => null),
  ]);

  const radarEvents = calendarResult ? filterUpcoming(filterHighSignal(calendarResult)).slice(0, 20) : null;
  const now = new Date().toISOString();
  const headline = pickHeadline(news);


  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-text">Resumo do Dia</h1>
          <p className="mt-1 text-sm text-text-muted">
            Fluxo B3, z-score e demais painéis usam dado real das fontes públicas — sem opinião ou
            recomendação embutida.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <CopyResumoButton />
          <a
            href="/relatorio"
            className="rounded border border-gold/40 bg-panel-alt px-3 py-1.5 text-sm text-gold-bright hover:bg-panel"
          >
            Relatório PDF
          </a>
        </div>
      </div>

      {headline && <Headline item={headline} />}

      {/* Ideia 4: 6 blocos de topo com número grande e cor por magnitude */}
      {highlightCards.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-6">
          {highlightCards.map((card) => (
            <StatCard key={card.label} label={card.label} value={card.value} changePct={card.changePct} />
          ))}
        </div>
      )}

      <Suspense fallback={<Panel title="Fique atento hoje"><p className="text-sm text-text-muted">Montando o briefing do dia...</p></Panel>}>
        <DayBriefing />
      </Suspense>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel title="Fluxo B3" updatedAt={now} accent="cyan">
          {flowResult ? (
            <FlowSemaphore segments={buildFlowSegments(flowResult)} compact />
          ) : (
            <p className="text-sm text-down">Fonte indisponível no momento.</p>
          )}
        </Panel>

        <Panel title="Mapa de Z-Score / Variações" updatedAt={now} accent="purple">
          {zScoreHighlights ? (
            <ZScoreHighlightList items={zScoreHighlights} />
          ) : (
            <p className="text-sm text-text-muted">
              Configure <code>DATABASE_URL</code> e rode o backfill para habilitar o z-score.
            </p>
          )}
        </Panel>
      </div>

      <Panel title="Radar da Semana — fique de olho" updatedAt={now} accent="amber">
        {radarEvents ? (
          <EconomicCalendar events={radarEvents} />
        ) : (
          <p className="text-sm text-down">Fonte indisponível no momento.</p>
        )}
        <p className="mt-3 text-xs text-text-muted">
          Eventos de alto/médio impacto (juros, inflação, emprego) que costumam mexer com ações,
          forex e cripto ao mesmo tempo — só o que ainda vai acontecer (já passou, some da lista).
          Detalhe completo na aba Forex.
        </p>
      </Panel>
    </div>
  );
}
