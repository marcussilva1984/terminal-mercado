import { fetchWithTimeout } from "@/lib/fetchWithTimeout";

// Lê as últimas falas de cada membro do Fed (feed oficial de discursos) e
// classifica o tom por contagem de expressões típicas de hawkish/dovish.
// É uma leitura automática e simples: serve de pista, não substitui ler a fala.
export type Tone = "hawkish" | "dovish" | "neutro" | "sem leitura";

export interface SpeechTone {
  speaker: string;
  title: string;
  url: string;
  dateISO: string;
  tone: Tone;
  hawk: number;
  dove: number;
}

export interface SpeakerTone {
  speaker: string;
  tone: Tone; // veredito das últimas falas que tratam de política monetária
  speeches: SpeechTone[]; // até 2, da mais nova pra mais antiga
}

const HAWK = [
  /inflation (remains|is|has been|continues to be) (elevated|too high|high|stubborn|persistent)/g,
  /upside risks? to inflation/g,
  /above (our|the committee'?s?) 2 percent/g,
  /(persistent|sticky|stubborn|elevated) inflation/g,
  /inflation (pressures|expectations) (remain|are|have)/g,
  /(tight|tighter|tightening|restrictive) (monetary )?policy/g,
  /policy (is|remains) (modestly |somewhat )?restrictive/g,
  /(raise|raising|increase|increasing|hike|hiking) (the )?(policy |interest )?rates?/g,
  /(hold|keep|maintain|leave) (the )?(policy |interest )?rates?( steady| unchanged| where)?/g,
  /(premature|too soon) to (cut|ease|lower|reduce)/g,
  /higher for longer/g,
  /tariffs? (could|may|will|are) (push|lift|raise|add)/g,
  /inflation (remains|is|has been|continues to be) (well|too|notably|stubbornly|above)/g,
  /labor market (has |is |remains |continues to be )?(improved|solid|strong|resilient|robust|tight|healthy|stable)/g,
];

const DOVE = [
  /downside risks? to (employment|the labor market|growth|the economy)/g,
  /labor market (has |is |remains )?(softened|softening|weakened|weakening|cooled|cooling|deteriorat\w+|fragile)/g,
  /(unemployment|jobless) (rate )?(has |is )?(risen|rising|increased|increasing|climbed)/g,
  /(job|employment|payroll) (growth|gains) (has |have )?(slowed|slowing|weakened|weak|moderated)/g,
  /(rate|rates) cuts?/g,
  /(cut|cutting|lower|lowering|reduce|reducing|ease|easing) (the )?(federal funds rate|policy rate|policy|interest rates?|rates)/g,
  /(further|additional|more) (easing|cuts|rate cuts|policy easing)/g,
  /less restrictive/g,
  /(move|moving|toward|closer to) (toward )?(a )?neutral/g,
  /support(ing)? (the )?(labor market|employment|maximum employment)/g,
  /inflation (is|has been|remains) (moderating|easing|cooling|declining|coming down)/g,
  /one-time (price )?(level )?(increase|effect|shift)/g,
];

const MONETARY = /(monetary policy|policy rate|federal funds rate|the committee|fomc)/g;

function count(text: string, patterns: RegExp[]): number {
  let n = 0;
  for (const p of patterns) n += (text.match(p) ?? []).length;
  return n;
}

export function classify(text: string): { tone: Tone; hawk: number; dove: number } {
  const t = text.toLowerCase();
  const monetary = (t.match(MONETARY) ?? []).length;
  const hawk = count(t, HAWK);
  const dove = count(t, DOVE);
  // Fala que não é sobre política monetária (pagamentos, regulação, IA...) não conta.
  if (monetary < 4 || hawk + dove < 3) return { tone: "sem leitura", hawk, dove };
  const score = (dove - hawk) / (dove + hawk);
  const tone: Tone = score > 0.25 ? "dovish" : score < -0.25 ? "hawkish" : "neutro";
  return { tone, hawk, dove };
}

function htmlToText(html: string): string {
  const art = html.match(/<div[^>]*id="article"[^>]*>([\s\S]*?)<div[^>]*id="lastUpdate"/i)?.[1] ?? html;
  return art
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&rsquo;|&#8217;|’/g, "'")
    .replace(/&[a-z#0-9]+;/gi, " ")
    .replace(/\s+/g, " ");
}

function tag(block: string, name: string): string {
  const m = block.match(new RegExp(`<${name}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${name}>`));
  return (m?.[1] ?? "").trim();
}

function decode(s: string) {
  return s.replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
}

async function readSpeech(url: string): Promise<{ tone: Tone; hawk: number; dove: number } | null> {
  try {
    const res = await fetchWithTimeout(url, {
      headers: { "User-Agent": "Mozilla/5.0" },
      next: { revalidate: 24 * 3600 },
    });
    if (!res.ok) return null;
    return classify(htmlToText(await res.text()));
  } catch {
    return null;
  }
}

// Membros da diretoria que aparecem no feed -> até 2 falas mais recentes de cada.
export async function getFedSpeechTones(perSpeaker = 2): Promise<SpeakerTone[]> {
  const res = await fetchWithTimeout("https://www.federalreserve.gov/feeds/speeches.xml", {
    headers: { "User-Agent": "Mozilla/5.0" },
    next: { revalidate: 3 * 3600 },
  });
  if (!res.ok) throw new Error(`fed speeches feed ${res.status}`);
  const xml = (await res.text()).replace(/^﻿/, "");
  const items = xml.split("<item>").slice(1);

  const bySpeaker = new Map<string, { title: string; url: string; dateISO: string }[]>();
  for (const it of items) {
    const rawTitle = decode(tag(it, "title"));
    const comma = rawTitle.indexOf(",");
    if (comma < 0) continue;
    const speaker = rawTitle.slice(0, comma).trim();
    const title = rawTitle.slice(comma + 1).trim();
    const url = tag(it, "link");
    const pub = new Date(tag(it, "pubDate"));
    if (!url || isNaN(pub.getTime())) continue;
    const list = bySpeaker.get(speaker) ?? [];
    if (list.length < 6) list.push({ title, url, dateISO: pub.toISOString() });
    bySpeaker.set(speaker, list);
  }

  const out: SpeakerTone[] = [];
  await Promise.all(
    [...bySpeaker.entries()].map(async ([speaker, list]) => {
      // lê da mais nova pra mais antiga até achar `perSpeaker` falas sobre política monetária
      const speeches: SpeechTone[] = [];
      for (const s of list) {
        if (speeches.length >= perSpeaker) break;
        const r = await readSpeech(s.url);
        if (!r || r.tone === "sem leitura") continue;
        speeches.push({ speaker, ...s, ...r });
      }
      const dove = speeches.reduce((a, s) => a + s.dove, 0);
      const hawk = speeches.reduce((a, s) => a + s.hawk, 0);
      let tone: Tone = "sem leitura";
      if (speeches.length > 0 && dove + hawk > 0) {
        const score = (dove - hawk) / (dove + hawk);
        tone = score > 0.25 ? "dovish" : score < -0.25 ? "hawkish" : "neutro";
      }
      out.push({ speaker, tone, speeches });
    })
  );
  return out.sort((a, b) => a.speaker.localeCompare(b.speaker));
}
