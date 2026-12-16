import { unstable_cache } from "next/cache";
import { Panel } from "@/components/Panel";
import { NewsFeed } from "@/components/NewsFeed";
import { StatCard } from "@/components/StatCard";
import { EconomicCalendar } from "@/components/EconomicCalendar";
import { getNews } from "@/lib/sources/rss";
import { getUSYieldCurve } from "@/lib/forexService";
import { formatNumber } from "@/lib/format";
import { getPolicyRates } from "@/lib/forexRates";
import { ForexRatesTable } from "@/components/ForexRatesTable";
import { FedAgenda } from "@/components/FedAgenda";
import { getFedSpeakerAgendaFull } from "@/lib/sources/fedCalendar";
import { getFedSpeechTones } from "@/lib/sources/fedSpeechTone";
import {
  getWeeklyCalendar,
  filterHighSignal,
  filterRateDecisions,
  filterUpcoming,
} from "@/lib/sources/economicCalendar";

export const dynamic = "force-dynamic";

const getCachedYields = unstable_cache(() => getUSYieldCurve(), ["macro-yields"], { revalidate: 5 * 60 });
const getCachedCalendar = unstable_cache(() => getWeeklyCalendar(), ["macro-calendar"], { revalidate: 60 * 60 });
const getCachedMacroNews = unstable_cache(() => getNews("macro", 40), ["macro-news"], { revalidate: 5 * 60 });
const getCachedFed = unstable_cache(() => getFedSpeakerAgendaFull(14), ["macro-fed-agenda"], { revalidate: 60 * 60 });
const getCachedFedTones = unstable_cache(() => getFedSpeechTones(2), ["macro-fed-tones"], { revalidate: 6 * 60 * 60 });
const getCachedPolicyRates = unstable_cache(() => getPolicyRates(), ["macro-policy-rates"], { revalidate: 60 * 60 });

export default async function MacroPage() {
  const now = new Date().toISOString();

  const [yieldsResult, calendarResult, macroNews, policyRates, fedAgenda, fedTones] = await Promise.all([
    getCachedYields().catch(() => null),
    getCachedCalendar().catch(() => null),
    getCachedMacroNews(),
    getCachedPolicyRates().catch(() => []),
    getCachedFed().catch(() => null),
    getCachedFedTones().catch(() => null),
  ]);

  const rateDecisions = calendarResult
    ? filterUpcoming(filterRateDecisions(calendarResult))
    : null;

  const highSignal = calendarResult
    ? filterUpcoming(filterHighSignal(calendarResult))
    : null;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold text-text">Macro</h1>
        <p className="mt-1 text-sm text-text-muted">
          Comunicados de bancos centrais, calendário econômico de alto impacto e curva de juros — tudo que move mercados globais.
        </p>
      </div>

      {/* Curva de juros EUA */}
      {yieldsResult && (
        <Panel title="Curva de juros — EUA" updatedAt={now}>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {yieldsResult.map((y) => (
              <StatCard
                key={y.label}
                label={y.label}
                value={`${formatNumber(y.yieldPct)}%`}
                changePct={y.changePct}
              />
            ))}
          </div>
          <p className="mt-3 text-xs text-text-muted">
            Spread 10y–2y positivo = curva normal. Invertida (spread negativo) = sinal histórico de recessão em 6–18 meses.
          </p>
        </Panel>
      )}

      <Panel title="Agenda do Fed — quem fala e a tendência sobre juros" updatedAt={now}>
        <FedAgenda events={fedAgenda?.events ?? null} tones={fedTones} />
        {fedAgenda?.publishedUntil && (
          <p className="mt-2 text-xs text-text-muted">
            Agenda oficial do Fed preenchida até {fedAgenda.publishedUntil.split("-").reverse().join("/")}. Falas depois dessa data ainda não foram marcadas pelo Fed.
          </p>
        )}
        <p className="mt-3 text-xs text-text-muted">
          Fonte: calendário oficial do Federal Reserve, horário de Brasília. Só a diretoria do Fed
          (presidente, vices e governadores); os presidentes dos Feds regionais não estão nessa
          fonte. O tom (hawkish/dovish) vem de uma leitura automática das últimas 2 falas de cada
          um sobre economia: conta expressões típicas de juros altos e de cortes. É só uma pista
          (sem leitura de contexto), então confira no link da fala. Quando não há fala recente
          sobre economia, aparece a reputação histórica, marcada como &quot;histórico&quot;.
        </p>
      </Panel>

      <Panel title="Juros dos bancos centrais (G8)" updatedAt={now}>
        <ForexRatesTable rates={policyRates} hideTitle />
      </Panel>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Decisões de taxa iminentes */}
        <Panel title="Decisões de taxa — esta semana" updatedAt={now}>
          {rateDecisions && rateDecisions.length > 0 ? (
            <EconomicCalendar events={rateDecisions} />
          ) : (
            <p className="text-sm text-text-muted">Nenhuma decisão de taxa esta semana.</p>
          )}
        </Panel>

        {/* Eventos de alto impacto */}
        <Panel title="Calendário — alto impacto (semana)" updatedAt={now}>
          {highSignal && highSignal.length > 0 ? (
            <EconomicCalendar events={highSignal} />
          ) : (
            <p className="text-sm text-text-muted">Nenhum evento de alto impacto esta semana.</p>
          )}
          <p className="mt-3 text-xs text-text-muted">
            Só impacto alto das principais economias (USD, EUR, JPY, GBP, CHF, CAD, AUD, NZD). Eventos passados somem da lista.
          </p>
        </Panel>
      </div>

      {/* Feed de comunicados */}
      <Panel title="Comunicados de bancos centrais &amp; análise macro" updatedAt={now}>
        <NewsFeed items={macroNews} now={now} />
        <p className="mt-3 text-xs text-text-muted">
          Fed, ECB, BoE, BoJ, BIS e FMI — comunicados oficiais + análise macro do ING Think.
        </p>
      </Panel>
    </div>
  );
}
