import { getDayBriefing } from "@/lib/dayBriefing";
import { DayBriefingView } from "@/components/DayBriefingView";

export async function DayBriefing() {
  const briefing = await getDayBriefing().catch((e) => {
    console.error("briefing:", e);
    return null;
  });
  if (!briefing) return <p className="text-sm text-down">Não consegui montar o briefing agora.</p>;
  return <DayBriefingView b={briefing} now={new Date().toISOString()} />;
}
