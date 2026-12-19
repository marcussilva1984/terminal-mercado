import { NextResponse } from "next/server";
import { addPriceAlert, getActivePriceAlerts, removePriceAlert } from "@/lib/db/portfolioRepo";
import { hasDatabase } from "@/lib/db/client";
import { getCurrentPrice } from "@/lib/priceLookup";
import type { PriceAlertDirection } from "@/lib/db/portfolioRepo";

const DIRECTIONS: PriceAlertDirection[] = ["above", "below", "rise_pct", "drop_pct", "step"];

export const dynamic = "force-dynamic";

export async function GET() {
  if (!hasDatabase()) return NextResponse.json([]);
  const alerts = await getActivePriceAlerts().catch(() => []);
  return NextResponse.json(alerts);
}

export async function POST(req: Request) {
  if (!hasDatabase()) return NextResponse.json({ error: "no db" }, { status: 503 });
  const body = await req.json();
  const { symbol, assetClass, label, direction, targetPrice } = body;
  if (!symbol || !assetClass || !direction || !targetPrice) {
    return NextResponse.json({ error: "campos obrigatórios faltando" }, { status: 400 });
  }
  const dir: PriceAlertDirection = DIRECTIONS.includes(direction) ? direction : "below";
  const sym = String(symbol).toUpperCase().trim();
  const target = Number(targetPrice);
  if (!(target > 0)) return NextResponse.json({ error: "valor inválido" }, { status: 400 });
  // "A cada X": precisa do preço de partida, senão não sabe de onde contar.
  let refPrice: number | null = null;
  const needsPrice = dir === "step" || assetClass === "cripto";
  const p = needsPrice ? await getCurrentPrice(sym, String(assetClass)).catch(() => null) : null;
  if (dir === "step") {
    if (!p) return NextResponse.json({ error: "não achei o preço atual desse ativo" }, { status: 400 });
    refPrice = p.price;
  }
  await addPriceAlert({
    symbol: sym,
    assetClass: String(assetClass),
    label: String(label || symbol).trim(),
    direction: dir,
    targetPrice: target,
    refPrice,
    coinId: p?.coinId ?? null,
  });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  if (!hasDatabase()) return NextResponse.json({ error: "no db" }, { status: 503 });
  const { id } = await req.json();
  if (!id) return NextResponse.json({ error: "id obrigatório" }, { status: 400 });
  await removePriceAlert(Number(id));
  return NextResponse.json({ ok: true });
}
