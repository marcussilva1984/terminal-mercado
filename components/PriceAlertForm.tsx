"use client";

import { useState, useEffect, useCallback } from "react";

interface PriceAlert {
  id: number;
  symbol: string;
  assetClass: string;
  label: string;
  direction: Direction;
  targetPrice: number;
  refPrice?: number | null;
  createdAt: string;
}

interface LivePrice {
  id: number;
  price: number | null;
  changePct: number | null;
  currency: string | null;
}

type Direction = "above" | "below" | "rise_pct" | "drop_pct" | "step";

const CONDITIONS: { value: Direction; label: string; field: string; placeholder: string; tag: string }[] = [
  { value: "above", label: "Preço acima de", field: "Preço-alvo", placeholder: "50000", tag: "▲ acima de" },
  { value: "below", label: "Preço abaixo de", field: "Preço-alvo", placeholder: "50000", tag: "▼ abaixo de" },
  { value: "drop_pct", label: "Cair X% no dia", field: "Queda em %", placeholder: "5", tag: "▼ cair" },
  { value: "rise_pct", label: "Subir X% no dia", field: "Alta em %", placeholder: "5", tag: "▲ subir" },
  { value: "step", label: "A cada X de movimento", field: "De quanto em quanto", placeholder: "1000", tag: "↕ a cada" },
];

const ASSET_CLASSES = [
  { value: "cripto", label: "Cripto" },
  { value: "b3", label: "B3 / Brasil" },
  { value: "stocks", label: "Stocks (EUA)" },
  { value: "fii", label: "FII" },
  { value: "forex", label: "Forex" },
];

export function PriceAlertForm() {
  const [alerts, setAlerts] = useState<PriceAlert[]>([]);
  const [livePrices, setLivePrices] = useState<LivePrice[]>([]);
  const [symbol, setSymbol] = useState("");
  const [assetClass, setAssetClass] = useState("cripto");
  const [direction, setDirection] = useState<Direction>("above");
  const [targetPrice, setTargetPrice] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/price-alerts").catch(() => null);
    if (res?.ok) {
      const data: PriceAlert[] = await res.json();
      setAlerts(data);
      if (data.length > 0) {
        const pricesRes = await fetch("/api/price-alerts/prices").catch(() => null);
        if (pricesRes?.ok) setLivePrices(await pricesRes.json());
      }
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!symbol.trim() || !targetPrice) return;
    setSaving(true);
    setError("");
    const res = await fetch("/api/price-alerts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ symbol, assetClass, direction, targetPrice: parseFloat(targetPrice) }),
    });
    if (res.ok) {
      setSymbol("");
      setTargetPrice("");
      await load();
    } else {
      const j = await res.json().catch(() => null);
      setError(j?.error ? `Erro: ${j.error}` : "Erro ao salvar alerta.");
    }
    setSaving(false);
  }

  async function handleDelete(id: number) {
    await fetch("/api/price-alerts", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    setAlerts((prev) => prev.filter((a) => a.id !== id));
  }

  const cond = CONDITIONS.find((c) => c.value === direction)!;

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={handleAdd} className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label className="text-xs text-text-muted">Ticker</label>
          <input
            value={symbol}
            onChange={(e) => setSymbol(e.target.value.toUpperCase())}
            placeholder="BTC, PETR4, AAPL…"
            required
            className="rounded border border-border bg-panel px-3 py-1.5 text-sm text-text placeholder:text-text-muted focus:border-gold focus:outline-none w-36"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-xs text-text-muted">Tipo</label>
          <select
            value={assetClass}
            onChange={(e) => setAssetClass(e.target.value)}
            className="rounded border border-border bg-panel px-3 py-1.5 text-sm text-text focus:border-gold focus:outline-none"
          >
            {ASSET_CLASSES.map((a) => (
              <option key={a.value} value={a.value}>{a.label}</option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-xs text-text-muted">Condição</label>
          <select
            value={direction}
            onChange={(e) => setDirection(e.target.value as Direction)}
            className="rounded border border-border bg-panel px-3 py-1.5 text-sm text-text focus:border-gold focus:outline-none"
          >
            {CONDITIONS.map((c) => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-xs text-text-muted">{cond.field}</label>
          <input
            type="number"
            value={targetPrice}
            onChange={(e) => setTargetPrice(e.target.value)}
            placeholder={cond.placeholder}
            step="any"
            required
            className="rounded border border-border bg-panel px-3 py-1.5 text-sm text-text placeholder:text-text-muted focus:border-gold focus:outline-none w-32"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="rounded border border-gold/40 bg-gold/10 px-4 py-1.5 text-sm font-medium text-gold-bright hover:bg-gold/20 disabled:opacity-50"
        >
          {saving ? "Salvando…" : "Adicionar"}
        </button>
      </form>

      {error && <p className="text-xs text-red-400">{error}</p>}

      <p className="text-xs text-text-muted">
        Confere a cada 5 minutos. <b>Preço acima/abaixo</b>: uma mensagem só e o alerta se desliga.{" "}
        <b>Cair/subir X%</b>: no máximo um aviso por dia (cripto conta as últimas 24h) e continua ligado.{" "}
        <b>A cada X</b>: avisa toda vez que o preço andar X (pra cima ou pra baixo) desde o último aviso.
      </p>

      {alerts.length > 0 && (
        <div className="flex flex-col divide-y divide-border/50">
          {alerts.map((alert) => {
            const live = livePrices.find((p) => p.id === alert.id);
            const currency = live?.currency ?? "";
            const fmtOpts: Intl.NumberFormatOptions =
              currency === "BRL"
                ? { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 2 }
                : { minimumFractionDigits: 2, maximumFractionDigits: 2 };
            const fmtPrice = (v: number) =>
              currency === "BRL"
                ? v.toLocaleString("pt-BR", fmtOpts)
                : `$${v.toLocaleString("en-US", fmtOpts)}`;
            const changePct = live?.changePct;
            const changeColor = changePct == null ? "" : changePct >= 0 ? "text-green-400" : "text-red-400";

            return (
              <div key={alert.id} className="flex items-center justify-between py-2 gap-2 flex-wrap">
                <div className="flex items-center gap-3 flex-wrap">
                  <span className="font-medium text-sm text-text">{alert.symbol}</span>
                  <span className="text-xs text-text-muted">{ASSET_CLASSES.find((a) => a.value === alert.assetClass)?.label ?? alert.assetClass}</span>
                  <span className={`text-xs font-medium ${alert.direction === "above" || alert.direction === "rise_pct" ? "text-green-400" : alert.direction === "step" ? "text-gold-bright" : "text-red-400"}`}>
                    {CONDITIONS.find((c) => c.value === alert.direction)?.tag ?? alert.direction}
                  </span>
                  <span className="text-sm text-text">
                    {alert.direction === "rise_pct" || alert.direction === "drop_pct"
                      ? `${alert.targetPrice}% no dia`
                      : fmtPrice(alert.targetPrice)}
                  </span>
                  {live?.price != null ? (
                    <span className="text-xs text-text-muted">
                      atual: <span className="text-text font-medium">{fmtPrice(live.price)}</span>
                      {changePct != null && (
                        <span className={`ml-1 ${changeColor}`}>
                          ({changePct >= 0 ? "+" : ""}{changePct.toFixed(2)}%)
                        </span>
                      )}
                    </span>
                  ) : live !== undefined ? (
                    <span className="text-xs text-text-muted">preço indisponível</span>
                  ) : (
                    <span className="text-xs text-text-muted animate-pulse">carregando…</span>
                  )}
                </div>
                <button
                  onClick={() => handleDelete(alert.id)}
                  className="text-xs text-text-muted hover:text-red-400 transition-colors"
                  title="Remover alerta"
                >
                  ✕
                </button>
              </div>
            );
          })}
        </div>
      )}

      {alerts.length === 0 && (
        <p className="text-sm text-text-muted">Nenhum alerta ativo no momento.</p>
      )}
    </div>
  );
}
