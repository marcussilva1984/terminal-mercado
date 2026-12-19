import type { BriefGroup, BriefItem, DayBriefing } from "@/lib/dayBriefing";
import { escapeHtml } from "@/lib/sources/telegram";

const GROUP_LABEL: Record<BriefGroup, string> = { macro: "Macro", acoes: "Ações", fii: "FIIs", stocks: "EUA", cripto: "Cripto" };
const ICON = { up: "🟢", down: "🔴", neutral: "⚪" };
const SEVERE = new Set(["Queda forte", "Unlock"]);
const MAX_CHARS = 3900; // o Telegram corta em 4096
const br = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

function section(title: string, items: BriefItem[], perGroup: number): string[] {
  const lines: string[] = [];
  for (const g of Object.keys(GROUP_LABEL) as BriefGroup[]) {
    const rows = items.filter((i) => i.group === g);
    // Tudo que é da lista dele, mais o que for grave no mercado (poucos).
    const own = rows.filter((i) => i.mine).slice(0, perGroup);
    const severe = rows.filter((i) => !i.mine && SEVERE.has(i.tag)).slice(0, 2);
    for (const i of [...own, ...severe]) {
      const star = i.mine && g !== "macro" ? "★ " : "";
      lines.push(`${ICON[i.tone]} ${star}${i.symbol ? `<b>${escapeHtml(i.symbol)}</b> ` : ""}${escapeHtml(`${i.tag}: ${clip(i.text, 150)}`)}`);
      if (i.reason) lines.push(`   ↳ <i>${escapeHtml(clip(i.reason.text, 140))}</i>`);
    }
  }
  return lines.length ? [`\n<b>${title}</b>`, ...lines] : [];
}

export function buildBriefingMessage(b: DayBriefing, panorama: string[] = []): string | null {
  const body = [
    ...(panorama.length ? ["", ...panorama.map(escapeHtml)] : []),
    ...section("Fique atento hoje", b.hoje, 6),
    ...section(`Último pregão (${br(b.lastSession)})`, b.ultimo, 5),
    ...section(`Próximo pregão (${br(b.nextSession)})`, b.proximo, 4),
  ];
  if (body.length === 0) return null;
  const tail = "\n\nCompleto: https://terminal-mercado.vercel.app";
  let text = `☀️ <b>Briefing da manhã — ${br(b.today)}</b>`;
  // Corta em linha inteira, pra nunca partir uma tag no meio.
  for (const line of body) {
    if (text.length + line.length + tail.length + 1 > MAX_CHARS) break;
    text += `\n${line}`;
  }
  return text + tail;
}
