import { Panel } from "@/components/Panel";
import {
  fetchFedRate,
  fetchFedFutures,
  fetchEFFR,
  calcFedMeetingProb,
  fetchECBRate,
  fetchBOERate,
  fetchBCBRate,
} from "@/lib/sources/centralBankRates";
import { getAllPolicyRates } from "@/lib/db/policyRatesRepo";
import { hasDatabase } from "@/lib/db/client";
import { NEXT_MEETINGS } from "@/lib/sources/centralBankMeetings";

const CURRENCY_META: Record<string, { name: string; flag: string; bank: string; liveSource: boolean }> = {
  BRL: { name: "Real",     flag: "🇧🇷", bank: "BCB/COPOM", liveSource: true },
  AUD: { name: "Dólar AU", flag: "🇦🇺", bank: "RBA",        liveSource: false },
  NZD: { name: "Dólar NZ", flag: "🇳🇿", bank: "RBNZ",       liveSource: false },
  USD: { name: "Dólar",   flag: "🇺🇸", bank: "Fed/FOMC",   liveSource: true },
  GBP: { name: "Libra",   flag: "🇬🇧", bank: "BOE/MPC",    liveSource: true },
  CHF: { name: "Franco",  flag: "🇨🇭", bank: "SNB",         liveSource: false },
  EUR: { name: "Euro",    flag: "🇪🇺", bank: "ECB/BCE",    liveSource: true },
  JPY: { name: "Iene",    flag: "🇯🇵", bank: "BOJ",         liveSource: false },
};

function getUpcomingDates(currency: string, count = 8): string[] {
  const dates = NEXT_MEETINGS[currency] ?? [];
  const cutoff = Date.now() - 86400000;
  return dates.filter((d) => new Date(d + "T12:00:00Z").getTime() >= cutoff).slice(0, count);
}

function fmtChipDate(iso: string): string {
  const d = new Date(iso + "T12:00:00Z");
  const months = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  return `${d.getUTCDate()} ${months[d.getUTCMonth()]}${String(d.getUTCFullYear()).slice(2)}`;
}

function daysInUTCMonth(iso: string): number {
  const d = new Date(iso + "T12:00:00Z");
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
}

function meetingDayOfMonth(iso: string): number {
  return new Date(iso + "T12:00:00Z").getUTCDate();
}

// Verifica se a data ISO é o mês atual (UTC)
function isSameMonthAsNow(iso: string): boolean {
  const d = new Date(iso + "T12:00:00Z");
  const now = new Date();
  return d.getUTCFullYear() === now.getUTCFullYear() && d.getUTCMonth() === now.getUTCMonth();
}

export async function CentralBankRatesPanel({ now }: { now: string }) {
  const [fed, ecb, boe, bcb, fedFutures, effr] = await Promise.allSettled([
    fetchFedRate(),
    fetchECBRate(),
    fetchBOERate(),
    fetchBCBRate(),
    fetchFedFutures(),
    fetchEFFR(),
  ]);

  const liveMap: Record<string, number | null> = {};
  for (const r of [fed, ecb, boe, bcb]) {
    if (r.status === "fulfilled" && r.value.rate != null) {
      liveMap[r.value.currency] = r.value.rate;
    }
  }

  const futuresData = fedFutures.status === "fulfilled" ? fedFutures.value : null;
  const effrRate = effr.status === "fulfilled" ? effr.value : null;

  // Calcula probabilidade Fed para a próxima reunião no mês atual (ZQ=F = contrato do mês corrente)
  let fedProb: { ease: number; hold: number; hike: number } | null = null;
  let fedProbMeetingIso: string | null = null;
  if (futuresData && effrRate != null) {
    const upcoming = getUpcomingDates("USD");
    // A reunião do mês atual (ZQ=F representa o mês de entrega corrente)
    const thisMeeting = upcoming.find((iso) => isSameMonthAsNow(iso)) ?? upcoming[0] ?? null;
    if (thisMeeting) {
      fedProbMeetingIso = thisMeeting;
      fedProb = calcFedMeetingProb(
        futuresData.futuresPrice,
        effrRate,
        meetingDayOfMonth(thisMeeting),
        daysInUTCMonth(thisMeeting)
      );
    }
  }

  let dbMap: Record<string, number> = {};
  if (hasDatabase()) {
    try {
      const rows = await getAllPolicyRates();
      dbMap = Object.fromEntries(rows.map((r) => [r.currency, r.rate]));
    } catch { /* sem banco */ }
  }

  const rows = Object.entries(CURRENCY_META).map(([currency, meta]) => {
    const rate = liveMap[currency] ?? dbMap[currency] ?? null;
    return { currency, ...meta, rate, isLive: liveMap[currency] != null };
  });

  rows.sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1));
  const maxRate = rows.reduce((m, r) => Math.max(m, r.rate ?? 0), 1);
  const withRate = rows.filter((r) => r.rate != null);
  const topLong = withRate[0];
  const topShort = withRate[withRate.length - 1];

  return (
    <Panel title="Taxas dos Bancos Centrais (G8)" updatedAt={now}>
      <div className="flex flex-col divide-y divide-border/40">
        {rows.map((row) => {
          const upcoming = getUpcomingDates(row.currency);
          const pct = row.rate != null ? Math.min(100, (row.rate / maxRate) * 100) : 0;

          return (
            <div key={row.currency} className="py-2.5 first:pt-0 last:pb-0">
              {/* Linha principal */}
              <div className="flex items-center gap-3">
                <div className="w-28 shrink-0 flex items-center gap-1.5">
                  <span className="text-base">{row.flag}</span>
                  <div>
                    <div className="text-xs font-semibold text-text">{row.currency}</div>
                    <div className="text-[10px] text-text-muted leading-none mt-0.5">{row.bank}</div>
                  </div>
                </div>

                <div className="flex-1 bg-border rounded-full h-1.5 overflow-hidden">
                  {row.rate != null && (
                    <div className="h-full rounded-full bg-gold" style={{ width: `${pct.toFixed(0)}%` }} />
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {row.rate != null ? (
                    <span className="text-sm font-mono font-bold text-text w-14 text-right">
                      {row.rate.toFixed(2)}%
                    </span>
                  ) : (
                    <span className="text-xs text-text-muted w-14 text-right">N/A</span>
                  )}
                  <span className={`text-[10px] ${row.isLive ? "text-up" : "text-text-muted"} w-14 text-right`}>
                    {row.isLive ? "● ao vivo" : "● manual"}
                  </span>
                </div>
              </div>

              {/* Chips de datas + probabilidades */}
              {upcoming.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1 pl-[calc(1.75rem+0.375rem)]">
                  {upcoming.map((iso, i) => {
                    const isNext = i === 0;
                    const isFedProbMeeting = row.currency === "USD" && iso === fedProbMeetingIso && fedProb != null;

                    if (isFedProbMeeting && fedProb) {
                      // Chip especial com probabilidades do Fed
                      const dominant = fedProb.hike >= 50 ? { label: "Alta", pct: fedProb.hike, cls: "text-up" }
                        : fedProb.ease >= 50 ? { label: "Corte", pct: fedProb.ease, cls: "text-down" }
                        : { label: "Neutro", pct: fedProb.hold, cls: "text-text-muted" };

                      return (
                        <span
                          key={iso}
                          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium bg-gold/20 text-gold-bright border border-gold/30"
                        >
                          <span>{fmtChipDate(iso)}</span>
                          <span className="text-border">·</span>
                          <span className={dominant.cls}>{dominant.label} {dominant.pct}%</span>
                          {fedProb.hike > 0 && fedProb.hike < 100 && (
                            <span className="text-text-muted">
                              · H {fedProb.hold}% · C {fedProb.ease}%
                            </span>
                          )}
                        </span>
                      );
                    }

                    return (
                      <span
                        key={iso}
                        className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          isNext
                            ? "bg-gold/20 text-gold-bright border border-gold/30"
                            : "bg-border/60 text-text-muted border border-border"
                        }`}
                      >
                        {fmtChipDate(iso)}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Carry trade highlight */}
      {topLong && topShort && topLong.currency !== topShort.currency && (
        <div className="mt-3 rounded-md border border-border bg-bg px-3 py-2">
          <p className="text-xs text-text-muted">
            <span className="font-semibold text-gold-bright">Carry positivo:</span>{" "}
            comprar <span className="font-medium text-text">{topLong.currency}</span> ({topLong.rate?.toFixed(2)}%)
            {" × "}vender <span className="font-medium text-text">{topShort.currency}</span> ({topShort.rate?.toFixed(2)}%)
            {" → "}<span className="font-semibold text-up">{((topLong.rate ?? 0) - (topShort.rate ?? 0)).toFixed(2)} pp</span>
          </p>
        </div>
      )}

      <p className="mt-2 text-[10px] text-text-muted leading-relaxed">
        Fed: EFFR via NY Fed (taxa real) + ZQ=F (futuro front-month) → probabilidade calculada pela fórmula FedWatch padrão.
        ECB: BCE Data Portal. BOE: CSV oficial. BCB: SGS série 432. RBA/BOJ/SNB/RBNZ: manual.
        Datas de reuniões: estimativas baseadas no calendário oficial — verifique em federalreserve.gov.
      </p>
    </Panel>
  );
}
