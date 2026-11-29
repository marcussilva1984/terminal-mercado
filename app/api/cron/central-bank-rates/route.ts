import { NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/cronAuth";
import { hasDatabase } from "@/lib/db/client";
import { getAllPolicyRates, upsertPolicyRate } from "@/lib/db/policyRatesRepo";
import { fetchFedRate, fetchECBRate, fetchBOERate, fetchBCBRate } from "@/lib/sources/centralBankRates";
import { sendTelegramMessage, hasTelegramConfig } from "@/lib/sources/telegram";

export const maxDuration = 60;

// Detecta mudança de viés baseada na variação da taxa:
// > +0.05 pp → subida; < -0.05 pp → corte; caso contrário → neutro
function detectBias(prev: number, current: number): string {
  const diff = current - prev;
  if (diff > 0.05) return "Alta ↑";
  if (diff < -0.05) return "Corte ↓";
  return "Neutro →";
}

const STATIC_RATES: { currency: string; rate: number; source: string }[] = [
  { currency: "AUD", rate: 4.35, source: "RBA" },
  { currency: "JPY", rate: 0.50, source: "BOJ" },
  { currency: "CHF", rate: 0.50, source: "SNB" },
  { currency: "NZD", rate: 4.25, source: "RBNZ" },
];

export async function GET(request: Request) {
  if (!(await isCronAuthorized(request))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!hasDatabase()) {
    return NextResponse.json({ skipped: true, reason: "DATABASE_URL não configurada" });
  }

  const existing = await getAllPolicyRates();

  // Seed taxas estáticas se ainda não existirem
  const existingCurrencies = new Set(existing.map((r) => r.currency));
  for (const s of STATIC_RATES) {
    if (!existingCurrencies.has(s.currency)) {
      await upsertPolicyRate(s.currency, s.rate, "manual", s.source);
    }
  }
  const prevMap = Object.fromEntries(existing.map((r) => [r.currency, r.rate]));

  const [fed, ecb, boe, bcb] = await Promise.allSettled([
    fetchFedRate(),
    fetchECBRate(),
    fetchBOERate(),
    fetchBCBRate(),
  ]);

  const updates: { currency: string; rate: number; prev: number | undefined; bias: string }[] = [];

  for (const result of [fed, ecb, boe, bcb]) {
    if (result.status !== "fulfilled" || result.value.rate == null) continue;
    const { currency, rate, bank } = result.value;
    const prev = prevMap[currency];
    const bias = prev != null ? detectBias(prev, rate) : "Neutro →";
    await upsertPolicyRate(currency, rate, "confirmado", bank);
    updates.push({ currency, rate, prev, bias });
  }

  // Alerta Telegram se algum viés mudou de neutro para alta/corte
  if (hasTelegramConfig()) {
    const changed = updates.filter(
      (u) => u.prev != null && u.bias !== "Neutro →"
    );
    if (changed.length > 0) {
      const lines = changed.map(
        (u) => `• ${u.currency}: ${u.prev?.toFixed(2)}% → ${u.rate.toFixed(2)}% <b>${u.bias}</b>`
      );
      await sendTelegramMessage(
        `🏦 <b>Taxas de Bancos Centrais — Mudança detectada</b>\n${lines.join("\n")}`
      ).catch(() => {});
    }
  }

  return NextResponse.json({ updated: updates.length, details: updates });
}
