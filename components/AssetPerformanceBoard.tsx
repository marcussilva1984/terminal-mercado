"use client";

import { useState } from "react";
import type { MultiPeriodChange } from "@/lib/multiPeriodRanking";
import { formatPrice, changeColorClass, formatPct } from "@/lib/format";

type PeriodKey = "changePct1d" | "changePct7d" | "changePct30d";

const CLASSES: { value: string; label: string; currency: string }[] = [
  { value: "b3", label: "Ações B3", currency: "BRL" },
  { value: "fii", label: "FII", currency: "BRL" },
  { value: "stocks", label: "Stocks", currency: "USD" },
  { value: "cripto", label: "Cripto", currency: "USD" },
];

const PERIODS: { value: PeriodKey; label: string }[] = [
  { value: "changePct1d", label: "1 dia" },
  { value: "changePct7d", label: "1 semana" },
  { value: "changePct30d", label: "1 mês" },
];

// Como cada ativo da watchlist está em 1 dia / 1 semana / 1 mês, ordenado do
// que mais subiu pro que mais caiu no período escolhido.
export function AssetPerformanceBoard({ data }: { data: Record<string, MultiPeriodChange[]> }) {
  const [cls, setCls] = useState("b3");
  const [period, setPeriod] = useState<PeriodKey>("changePct1d");
  const currency = CLASSES.find((c) => c.value === cls)!.currency;

  const rows = [...(data[cls] ?? [])]
    .filter((r) => r[period] !== null)
    .sort((a, b) => (b[period] as number) - (a[period] as number));

  const btn = (active: boolean) =>
    `rounded border px-2.5 py-1 text-xs transition-colors ${
      active ? "border-gold/60 bg-gold/10 text-gold-bright" : "border-border text-text-muted hover:text-text"
    }`;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1">
          {CLASSES.map((c) => (
            <button key={c.value} onClick={() => setCls(c.value)} className={btn(cls === c.value)}>
              {c.label}
            </button>
          ))}
        </div>
        <div className="flex gap-1">
          {PERIODS.map((p) => (
            <button key={p.value} onClick={() => setPeriod(p.value)} className={btn(period === p.value)}>
              {p.label}
            </button>
          ))}
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-text-muted">Sem histórico suficiente pra esse período ainda.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-text-muted">
                <th className="py-1.5 pr-3">Ativo</th>
                <th className="py-1.5 pr-3 text-right">Último fechamento</th>
                <th className="py-1.5 text-right">{PERIODS.find((p) => p.value === period)!.label}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.symbol} className="border-b border-border/50 last:border-0">
                  <td className="py-1.5 pr-3 text-text">
                    {r.symbol} <span className="text-xs text-text-muted">— {r.label}</span>
                  </td>
                  <td className="py-1.5 pr-3 text-right text-text">{formatPrice(r.price, currency)}</td>
                  <td className={`py-1.5 text-right ${changeColorClass(r[period] as number)}`}>
                    {formatPct(r[period] as number)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
