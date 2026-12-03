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

const ASSET_CLASSES = [
  { value: "cripto", label: "Cripto" },
  { value: "b3", label: "B3 / Brasil" },
  { value: "stocks", label: "Stocks (EUA)" },
  { value: "fii", label: "FII" },
  { value: "forex", label: "Forex" },
];

export function PriceAlertForm() {
  const [alerts, setAlerts] = useState<PriceAlert[]>([]);
  const [symbol, setSymbol] = useState("");
  const [assetClass, setAssetClass] = useState("cripto");
  const [direction, setDirection] = useState<"above" | "below">("above");
  const [targetPrice, setTargetPrice] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/price-alerts").catch(() => null);
    if (res?.ok) setAlerts(await res.json());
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
          {alerts.map((alert) => (
            <div key={alert.id} className="flex items-center justify-between py-2">
              <div className="flex items-center gap-3">
                <span className="font-medium text-sm text-text">{alert.symbol}</span>
                <span className="text-xs text-text-muted">{ASSET_CLASSES.find((a) => a.value === alert.assetClass)?.label ?? alert.assetClass}</span>
                <span className={`text-xs font-medium ${alert.direction === "above" ? "text-green-400" : "text-red-400"}`}>
                  {alert.direction === "above" ? "▲ acima de" : "▼ abaixo de"}
                </span>
                <span className="text-sm text-text">
                  {alert.targetPrice.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                </span>
              </div>
              <button
                onClick={() => handleDelete(alert.id)}
                className="text-xs text-text-muted hover:text-red-400 transition-colors"
                title="Remover alerta"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}

      {alerts.length === 0 && (
        <p className="text-sm text-text-muted">Nenhum alerta ativo no momento.</p>
      )}
    </div>
  );
}
