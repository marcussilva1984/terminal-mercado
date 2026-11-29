import { Panel } from "@/components/Panel";
import { fetchFedRate, fetchECBRate, fetchBOERate, fetchBCBRate } from "@/lib/sources/centralBankRates";
import { getAllPolicyRates } from "@/lib/db/policyRatesRepo";
import { hasDatabase } from "@/lib/db/client";

const CURRENCY_META: Record<string, { name: string; flag: string; bank: string; liveSource: boolean }> = {
  BRL: { name: "Real",    flag: "🇧🇷", bank: "BCB",  liveSource: true },
  AUD: { name: "Dólar AU", flag: "🇦🇺", bank: "RBA",  liveSource: false },
  NZD: { name: "Dólar NZ", flag: "🇳🇿", bank: "RBNZ", liveSource: false },
  USD: { name: "Dólar",   flag: "🇺🇸", bank: "Fed",  liveSource: true },
  GBP: { name: "Libra",   flag: "🇬🇧", bank: "BOE",  liveSource: true },
  CHF: { name: "Franco",  flag: "🇨🇭", bank: "SNB",  liveSource: false },
  EUR: { name: "Euro",    flag: "🇪🇺", bank: "ECB",  liveSource: true },
  JPY: { name: "Iene",    flag: "🇯🇵", bank: "BOJ",  liveSource: false },
};

function biasColor(bias: string): string {
  if (bias.includes("Alta")) return "text-up";
  if (bias.includes("Corte")) return "text-down";
  return "text-text-muted";
}

function rateBar(rate: number, max: number): string {
  const pct = Math.min(100, (rate / max) * 100);
  return `${pct.toFixed(0)}%`;
}

export async function CentralBankRatesPanel({ now }: { now: string }) {
  // Fetch live rates in parallel
  const [fed, ecb, boe, bcb] = await Promise.allSettled([
    fetchFedRate(),
    fetchECBRate(),
    fetchBOERate(),
    fetchBCBRate(),
  ]);

  const liveMap: Record<string, number | null> = {};
  for (const r of [fed, ecb, boe, bcb]) {
    if (r.status === "fulfilled" && r.value.rate != null) {
      liveMap[r.value.currency] = r.value.rate;
    }
  }

  // Fetch DB rates (manual / previous live snapshots)
  let dbMap: Record<string, number> = {};
  if (hasDatabase()) {
    try {
      const rows = await getAllPolicyRates();
      dbMap = Object.fromEntries(rows.map((r) => [r.currency, r.rate]));
    } catch {
      // sem banco
    }
  }

  // Merge: live takes priority, DB as fallback
  const rows = Object.entries(CURRENCY_META).map(([currency, meta]) => {
    const liveRate = liveMap[currency] ?? null;
    const dbRate = dbMap[currency] ?? null;
    const rate = liveRate ?? dbRate;
    const isLive = liveRate != null;
    return { currency, ...meta, rate, isLive };
  });

  // Sort by rate descending (carry trade: highest rate first)
  rows.sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1));

  const maxRate = rows[0]?.rate ?? 1;

  // Identify best carry pairs (long highest, short lowest)
  const withRate = rows.filter((r) => r.rate != null);
  const topLong = withRate[0];
  const topShort = withRate[withRate.length - 1];

  return (
    <Panel title="Taxas dos Bancos Centrais (G8)" updatedAt={now}>
      <div className="flex flex-col gap-1">
        {rows.map((row) => (
          <div key={row.currency} className="flex items-center gap-3 py-1.5">
            {/* Flag + moeda */}
            <div className="w-28 shrink-0 flex items-center gap-1.5">
              <span className="text-base">{row.flag}</span>
              <div>
                <div className="text-xs font-medium text-text">{row.currency}</div>
                <div className="text-[10px] text-text-muted">{row.bank}</div>
              </div>
            </div>

            {/* Barra de proporção */}
            <div className="flex-1 bg-border rounded-full h-1.5 overflow-hidden">
              {row.rate != null && (
                <div
                  className="h-full rounded-full bg-gold"
                  style={{ width: rateBar(row.rate, maxRate) }}
                />
              )}
            </div>

            {/* Taxa */}
            <div className="w-14 text-right">
              {row.rate != null ? (
                <span className="text-sm font-mono font-semibold text-text">
                  {row.rate.toFixed(2)}%
                </span>
              ) : (
                <span className="text-xs text-text-muted">N/A</span>
              )}
            </div>

            {/* Fonte */}
            <div className="w-16 text-right">
              <span className={`text-[10px] ${row.isLive ? "text-up" : "text-text-muted"}`}>
                {row.isLive ? "● ao vivo" : "● manual"}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Carry trade highlight */}
      {topLong && topShort && topLong.currency !== topShort.currency && (
        <div className="mt-3 rounded-md border border-border bg-bg px-3 py-2">
          <p className="text-xs text-text-muted">
            <span className="font-semibold text-gold-bright">Carry positivo:</span>{" "}
            comprar <span className="font-medium text-text">{topLong.currency}</span> ({topLong.rate?.toFixed(2)}%) &nbsp;×&nbsp; vender{" "}
            <span className="font-medium text-text">{topShort.currency}</span> ({topShort.rate?.toFixed(2)}%)
            &nbsp;→ diferencial de{" "}
            <span className="font-semibold text-up">
              {((topLong.rate ?? 0) - (topShort.rate ?? 0)).toFixed(2)} pp
            </span>
          </p>
        </div>
      )}

      <p className="mt-2 text-[10px] text-text-muted leading-relaxed">
        Fed: taxa implícita via ZQ=F (futuro de Fed Funds). ECB: taxa de depósito (BCE Data Portal). BOE: Bank Rate (CSV oficial). BCB: SELIC via SGS série 432.
        RBA/BOJ/SNB/RBNZ: valores manuais — atualize pelo cron ao vivo quando disponível.
      </p>
    </Panel>
  );
}
