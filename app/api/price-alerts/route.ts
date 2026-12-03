import { NextResponse } from "next/server";
import { addPriceAlert, getActivePriceAlerts, removePriceAlert } from "@/lib/db/portfolioRepo";
import { hasDatabase } from "@/lib/db/client";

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
  await addPriceAlert({
    symbol: String(symbol).toUpperCase().trim(),
    assetClass: String(assetClass),
    label: String(label || symbol).trim(),
    direction: direction === "above" ? "above" : "below",
    targetPrice: Number(targetPrice),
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
