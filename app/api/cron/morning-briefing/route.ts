import { NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/cronAuth";
import { hasDatabase } from "@/lib/db/client";
import { hasRecentAlert, logAlert } from "@/lib/db/alertRepo";
import { getDayBriefing } from "@/lib/dayBriefing";
import { buildBriefingMessage } from "@/lib/briefingTelegram";
import { getPanorama } from "@/lib/panorama";
import { hasTelegramConfig, sendTelegramMessage } from "@/lib/sources/telegram";
import { isTradingDay } from "@/lib/tradingDays";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Briefing antes da abertura (8h30 de Brasília, seg a sex, via pg_cron).
// ?preview=1 devolve o texto sem enviar.
export async function GET(request: Request) {
  if (!(await isCronAuthorized(request))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!hasDatabase()) return NextResponse.json({ sent: false, reason: "sem banco" });

  const [briefing, panorama] = await Promise.all([getDayBriefing(), getPanorama().catch(() => [])]);
  const text = buildBriefingMessage(briefing, panorama);
  if (new URL(request.url).searchParams.has("preview")) return NextResponse.json({ text, falhas: briefing.falhas });

  if (!isTradingDay(briefing.today, "b3") && !isTradingDay(briefing.today, "us")) {
    return NextResponse.json({ sent: false, reason: "sem pregão hoje" });
  }
  const key = `morning-briefing:${briefing.today}`;
  if (await hasRecentAlert(key, 20)) return NextResponse.json({ sent: false, reason: "já enviado hoje" });
  if (!text) return NextResponse.json({ sent: false, reason: "nada a avisar" });
  if (!hasTelegramConfig()) return NextResponse.json({ sent: false, reason: "sem Telegram" });
  await sendTelegramMessage(text);
  await logAlert(key, "Briefing da manhã enviado", "noticia");
  return NextResponse.json({ sent: true });
}
