"use client";

import { useState, useEffect, useCallback } from "react";

interface PriceAlert {
  id: number;
  symbol: string;
  assetClass: string;
  label: string;
  direction: "above" | "below";
  targetPrice: number;
  createdAt: string;
}

interface LivePrice {
  id: number;
  price: number | null;
  changePct: number | null;
  currency: string | null;
}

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
  const [direction, setDirection] = useState<"above" | "below">("above");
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
      setError("Erro ao salvar alerta.");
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
            onChange={(e) => setDirection(e.target.value as "above" | "below")}
            className="rounded border border-border bg-panel px-3 py-1.5 text-sm text-text focus:border-gold focus:outline-none"
          >
            <option value="above">Acima de</option>
            <option value="below">Abaixo de</option>
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-xs text-text-muted">Preço-alvo</label>
          <input
            type="number"
            value={targetPrice}
            onChange={(e) => setTargetPrice(e.target.value)}
            placeholder="50000"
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
        Quando o preço atingir o valor, você recebe <strong>uma</strong> mensagem no Telegram e o alerta se desativa automaticamente.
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
                  <span className={`text-xs font-medium ${alert.direction === "above" ? "text-green-400" : "text-red-400"}`}>
                    {alert.direction === "above" ? "▲ acima de" : "▼ abaixo de"}
                  </span>
                  <span className="text-sm text-text">
                    {fmtPrice(alert.targetPrice)}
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
