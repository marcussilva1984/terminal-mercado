import { NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/cronAuth";
import { hasDatabase } from "@/lib/db/client";
import { checkPriceAlerts } from "@/lib/alerts/checkPriceAlerts";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Roda a cada 5 min, 24h (via pg_cron) — só confere os alertas de preço ativos.
export async function GET(request: Request) {
  if (!(await isCronAuthorized(request))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!hasDatabase()) {
    return NextResponse.json({ checked: false, reason: "DATABASE_URL não configurada" });
  }
  try {
    const sent = await checkPriceAlerts();
    return NextResponse.json({ checked: true, alertsSent: sent.length, sent });
  } catch (e) {
    console.error("price-alerts:", e);
    return NextResponse.json({ checked: false, error: "falha ao checar" }, { status: 500 });
  }
}
