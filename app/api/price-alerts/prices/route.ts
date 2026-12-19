import { NextResponse } from "next/server";
import { getActivePriceAlerts } from "@/lib/db/portfolioRepo";
import { getCurrentPrice } from "@/lib/priceLookup";
import { hasDatabase } from "@/lib/db/client";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!hasDatabase()) return NextResponse.json([]);
  const alerts = await getActivePriceAlerts().catch(() => []);
  if (alerts.length === 0) return NextResponse.json([]);

  const results = await Promise.all(
    alerts.map(async (a) => {
      const p = await getCurrentPrice(a.symbol, a.assetClass, a.coinId).catch(() => null);
      return { id: a.id, price: p?.price ?? null, changePct: p?.changePct ?? null, currency: p?.currency ?? null };
    })
  );
  return NextResponse.json(results);
}
