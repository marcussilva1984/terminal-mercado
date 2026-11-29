import { Panel } from "@/components/Panel";
import { fetchFedRate, fetchECBRate, fetchBOERate, fetchBCBRate } from "@/lib/sources/centralBankRates";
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
  const today = Date.now() - 86400000; // inclui o próprio dia
  return dates
    .filter((d) => new Date(d + "T12:00:00Z").getTime() >= today)
    .slice(0, count);
}

function fmtChipDate(iso: string): string {
  const d = new Date(iso + "T12:00:00Z");
  const day = d.getUTCDate();
  const months = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const month = months[d.getUTCMonth()];
  const year = String(d.getUTCFullYear()).slice(2);
  return `${day} ${month}${year}`;
}

function isNextMeeting(iso: string, all: string[]): boolean {
  const upcoming = all.filter((d) => new Date(d + "T12:00:00Z").getTime() >= Date.now() - 86400000);
  return upcoming[0] === iso;
}

export async function CentralBankRatesPanel({ now }: { now: string }) {
  const [fed, ecb, boe, bcb] = await Promise.allSettled([
    fetchFedRate(),
    fetchECBRate(),
    fetchBOERate(),
    fetchBCBRate(),
  ]);

  const liveMap: Record<string, { rate: number; impliedRate?: number }> = {};
  for (const r of [fed, ecb, boe, bcb]) {
    if (r.status === "fulfilled" && r.value.rate != null) {
      liveMap[r.value.currency] = { rate: r.value.rate };
    }
  }

  let dbMap: Record<string, number> = {};
  if (hasDatabase()) {
    try {
      const rows = await getAllPolicyRates();
      dbMap = Object.fromEntries(rows.map((r) => [r.currency, r.rate]));
    } catch { /* sem banco */ }
  }

  // Para o Fed: taxa implícita ZQ=F vs taxa atual armazenada = viés de mercado
  const fedLive = liveMap["USD"]?.rate ?? null;
  const fedStored = dbMap["USD"] ?? null;
  const fedDiff = fedLive != null && fedStored != null ? fedLive - fedStored : null;
  let fedBias: { label: string; color: string } | null = null;
  if (fedDiff != null) {
    if (fedDiff > 0.12) fedBias = { label: "Alta ↑", color: "text-up" };
    else if (fedDiff < -0.12) fedBias = { label: "Corte ↓", color: "text-down" };
    else fedBias = { label: "Neutro →", color: "text-text-muted" };
  }

  const rows = Object.entries(CURRENCY_META).map(([currency, meta]) => {
    const liveRate = liveMap[currency]?.rate ?? null;
    const dbRate = dbMap[currency] ?? null;
    const rate = liveRate ?? dbRate;
    const isLive = liveRate != null;
    return { currency, ...meta, rate, isLive };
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
              {/* Linha principal: flag + rate + barra */}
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

                  {/* Viés do Fed via ZQ=F */}
                  {row.currency === "USD" && fedBias && (
                    <span className={`text-[10px] font-medium ${fedBias.color} w-16`}>
                      {fedBias.label}
                    </span>
                  )}

                  <span className={`text-[10px] ${row.isLive ? "text-up" : "text-text-muted"} w-14 text-right`}>
                    {row.isLive ? "● ao vivo" : "● manual"}
                  </span>
                </div>
              </div>

              {/* Chips de datas das reuniões */}
              {upcoming.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1 pl-[calc(1.75rem+0.375rem)]">
                  {upcoming.map((iso) => {
                    const isNext = isNextMeeting(iso, NEXT_MEETINGS[row.currency] ?? []);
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
            comprar <span className="font-medium text-text">{topLong.currency}</span>{" "}
            ({topLong.rate?.toFixed(2)}%) × vender{" "}
            <span className="font-medium text-text">{topShort.currency}</span>{" "}
            ({topShort.rate?.toFixed(2)}%) →{" "}
            <span className="font-semibold text-up">
              {((topLong.rate ?? 0) - (topShort.rate ?? 0)).toFixed(2)} pp
            </span>
          </p>
        </div>
      )}

      {fedLive != null && fedStored != null && (
        <p className="mt-2 text-[10px] text-text-muted">
          Fed: ZQ=F implícita {fedLive.toFixed(2)}% vs atual {fedStored.toFixed(2)}% (diff {fedDiff! > 0 ? "+" : ""}{fedDiff!.toFixed(2)} pp).
          CME FedWatch não disponível grátis — viés calculado pelo diferencial. Datas de reuniões: estimativas baseadas no calendário oficial; verifique em federalreserve.gov, ecb.europa.eu, bankofengland.co.uk e bcb.gov.br.
        </p>
      )}
    </Panel>
  );
}
