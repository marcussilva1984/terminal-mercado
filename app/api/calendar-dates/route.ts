import { NextResponse } from "next/server";
import { getCalendarDates } from "@/lib/sources/yahooTickerDetail";

// Edge Runtime: mesmo motivo do /api/ticker-detail — o crumb do Yahoo falha a
// partir da região serverless padrão da Vercel.
export const runtime = "edge";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const symbols = (searchParams.get("symbols") ?? "").split(",").filter(Boolean).slice(0, 100);
  if (symbols.length === 0) {
    return NextResponse.json({ available: false, data: [], error: "parâmetro symbols obrigatório" });
  }
  const data = await getCalendarDates(symbols);
  return NextResponse.json({ available: data.length > 0, data });
}
