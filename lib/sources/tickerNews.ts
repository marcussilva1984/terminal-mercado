import { unstable_cache } from "next/cache";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";

// Manchetes recentes de um ativo (RSS público do Google Notícias).
export interface TickerHeadline {
  title: string;
  source: string;
  url: string;
  publishedAt: string; // ISO
}

function decode(s: string): string {
  return s
    .replace(/<!\[CDATA\[|\]\]>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .trim();
}

async function load(query: string, lang: "pt" | "en"): Promise<TickerHeadline[]> {
  const locale = lang === "pt" ? "hl=pt-BR&gl=BR&ceid=BR:pt-419" : "hl=en-US&gl=US&ceid=US:en";
  const res = await fetchWithTimeout(
    `https://news.google.com/rss/search?q=${encodeURIComponent(`${query} when:4d`)}&${locale}`,
    { cache: "no-store" },
    6000
  );
  if (!res.ok) throw new Error(`Google Notícias respondeu ${res.status}`);
  const pick = (block: string, tag: string) => decode(block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`))?.[1] ?? "");
  return (await res.text())
    .split("<item>")
    .slice(1, 31)
    .map((block) => {
      const source = pick(block, "source");
      const title = pick(block, "title");
      const date = new Date(pick(block, "pubDate"));
      return {
        title: source && title.endsWith(` - ${source}`) ? title.slice(0, -source.length - 3) : title,
        source,
        url: pick(block, "link"),
        publishedAt: isNaN(date.getTime()) ? "" : date.toISOString(),
      };
    })
    .filter((h) => h.title && h.url && h.publishedAt);
}

export const getTickerNews = unstable_cache(load, ["ticker-news"], { revalidate: 60 * 60 });

const DOWN = /\b(cai|caem|caiu|queda|recua|recuam|despenca|desaba|tomba|derrete|afunda|perde|baixa|falls?|fell|drops?|dropp(ed|ing)|slides?|slumps?|sinks?|plunges?|plummets?|tumbles?|down|lower|worst|red|selloff|sell-off)\b/i;
const UP = /\b(sobe|sobem|subiu|alta|avança|avançam|dispara|disparam|salta|saltam|ganha|rali|rises?|rose|jumps?|soars?|surges?|gains?|rall(y|ies)|climbs?|up|higher|pops?|skyrockets?)\b/i;
const LISTING = /maiores (altas|quedas|baixas)|mais negociad|ranking|carteira recomendada|price today|live price|chart|o que é|vale a pena|como investir|price prediction|previsão de preço|stocks? to (buy|watch)|should you buy|insider sold|^(will|can|could|is)\b/i;

// Escolhe a manchete que mais parece explicar o movimento. Exige que o título
// cite o ativo; é pista, não prova de causa.
export function pickReason(
  news: TickerHeadline[],
  opts: { symbol: string; name: string | null; changePct: number; sinceISO: string; sessionISO: string }
): { headline: TickerHeadline; strong: boolean } | null {
  const token = (opts.name ?? "").split(/[\s,.]+/)[0] ?? "";
  const names = [opts.symbol, ...(token.length >= 4 ? [token] : [])].map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const cites = new RegExp(`(^|[^A-Za-z0-9])(${names.join("|")})($|[^A-Za-z0-9])`, "i");
  let best: { headline: TickerHeadline; score: number; strong: boolean } | null = null;
  for (const h of news) {
    if (h.publishedAt < opts.sinceISO || !cites.test(h.title) || LISTING.test(h.title)) continue;
    const down = DOWN.test(h.title);
    const up = UP.test(h.title);
    const same = opts.changePct < 0 ? down : up;
    const opposite = opts.changePct < 0 ? up && !down : down && !up;
    if (opposite) continue; // fala de outro dia
    const score = (same ? 3 : 0) + (h.publishedAt >= opts.sessionISO ? 1 : 0);
    if (!best || score > best.score) best = { headline: h, score, strong: same };
  }
  return best && { headline: best.headline, strong: best.strong };
}
