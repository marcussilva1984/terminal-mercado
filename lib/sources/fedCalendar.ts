import { fetchWithTimeout } from "@/lib/fetchWithTimeout";

// Agenda oficial do Federal Reserve (JSON público do próprio site do Fed).
// Cobre só a diretoria (Board: chair, vices, governors) — os presidentes dos
// Feds regionais (NY, Chicago etc.) não aparecem nessa fonte.
export type FedStance = "hawkish" | "dovish" | "neutro" | "sem classificação";

export interface FedSpeakerEvent {
  whenISO: string; // horário em UTC
  speaker: string;
  role: string;
  kind: "Discurso" | "Depoimento" | "Reunião FOMC" | "Coletiva FOMC" | "Ata FOMC";
  topic: string;
  location: string;
  stance: FedStance;
}

// Tendência recente de cada membro sobre juros, pelos votos e discursos
// públicos de 2025–2026. É reputação, não leitura do discurso do dia — pode
// mudar, e conferir na fala real é o que vale.
const STANCE: Record<string, FedStance> = {
  Warsh: "dovish",
  Bowman: "dovish",
  Waller: "dovish",
  Miran: "dovish",
  Barr: "hawkish",
  Cook: "neutro",
  Jefferson: "neutro",
};

function stanceFor(name: string): FedStance {
  const key = Object.keys(STANCE).find((k) => name.includes(k));
  return key ? STANCE[key] : "sem classificação";
}

function decode(s: string) {
  return s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/<[^>]+>/g, "").trim();
}

// "2:15 p.m." no horário de Nova York -> ISO UTC (trata horário de verão).
function toUtcISO(month: string, day: string, time: string): string | null {
  const m = time.match(/(\d{1,2}):(\d{2})\s*([ap])\.?m/i);
  if (!m) return null;
  let h = parseInt(m[1], 10) % 12;
  if (m[3].toLowerCase() === "p") h += 12;
  const [y, mo] = month.split("-").map(Number);
  const guess = Date.UTC(y, mo - 1, parseInt(day, 10), h, parseInt(m[2], 10));
  const nyHour = Number(
    new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(guess)
  );
  const offset = (new Date(guess).getUTCHours() - nyHour + 24) % 24; // 4 ou 5
  return new Date(guess + offset * 3_600_000).toISOString();
}

const KIND: Record<string, FedSpeakerEvent["kind"]> = {
  Speeches: "Discurso",
  Testimony: "Depoimento",
};

export async function getFedSpeakerAgenda(daysAhead = 14): Promise<FedSpeakerEvent[]> {
  return (await getFedSpeakerAgendaFull(daysAhead)).events;
}

export async function getFedSpeakerAgendaFull(daysAhead = 14): Promise<{ events: FedSpeakerEvent[]; publishedUntil: string | null }> {
  const res = await fetchWithTimeout("https://www.federalreserve.gov/json/calendar.json", {
    headers: { "User-Agent": "Mozilla/5.0" },
    next: { revalidate: 3 * 3600 },
  });
  if (!res.ok) throw new Error(`fed calendar ${res.status}`);
  const text = (await res.text()).replace(/^\uFEFF/, "");
  const events = (JSON.parse(text).events ?? []) as Record<string, string>[];

  const now = Date.now();
  const until = now + daysAhead * 86_400_000;
  const out: FedSpeakerEvent[] = [];

  for (const e of events) {
    if (!e.type || !e.month || !e.days) continue;
    let kind: FedSpeakerEvent["kind"] | undefined = KIND[e.type];
    if (e.type === "FOMC") {
      if (/Press Conference/i.test(e.title)) kind = "Coletiva FOMC";
      else if (/Minutes/i.test(e.title)) kind = "Ata FOMC";
      else if (/Meeting/i.test(e.title)) kind = "Reunião FOMC";
    }
    if (!kind) continue;
    const day = e.days.split(/[-,]/).pop()!.trim();
    const iso = toUtcISO(e.month, day, e.time ?? "");
    if (!iso) continue;
    const t = new Date(iso).getTime();
    if (t < now - 3_600_000 || t > until) continue;

    const who = e.title.replace(/^[^-]*-\s*/, "").trim();
    const isPerson = kind === "Discurso" || kind === "Depoimento";
    const roleMatch = who.match(/^(Chairman|Chair|Vice Chair for Supervision|Vice Chair|Governor)\s+(.*)$/);
    out.push({
      whenISO: iso,
      speaker: isPerson ? (roleMatch ? roleMatch[2] : who) : "FOMC",
      role: isPerson ? (roleMatch ? roleMatch[1] : "") : "",
      kind,
      topic: decode(e.description ?? ""),
      location: decode(e.location ?? ""),
      stance: isPerson ? stanceFor(who) : "sem classificação",
    });
  }
  return { events: out.sort((a, b) => a.whenISO.localeCompare(b.whenISO)), publishedUntil: publishedUntil(events) };
}

// Data da última fala publicada no calendário do Fed (qualquer data futura
// conhecida), pra mostrar até quando a agenda oficial está preenchida.
export function publishedUntil(events: Record<string, string>[]): string | null {
  let max = "";
  for (const e of events) {
    if (!e.type || !e.month || !e.days) continue;
    if (e.type !== "Speeches" && e.type !== "Testimony") continue;
    const day = e.days.split(/[-,]/).pop()!.trim().padStart(2, "0");
    const d = `${e.month}-${day}`;
    if (d > max) max = d;
  }
  return max || null;
}
