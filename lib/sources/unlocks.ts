import { unstable_cache } from "next/cache";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";
import { getTopCoinMarkets } from "@/lib/sources/coingecko";

// Próximos desbloqueios de token, pelos arquivos públicos de cronograma da
// DefiLlama (a API deles pra isso é paga). Cobre as moedas do top 250 que têm
// cronograma lá (~60); valor = quantidade x preço atual.
export interface TokenUnlock {
  symbol: string;
  name: string;
  whenISO: string;
  valueUsd: number;
  pctOfFloat: number | null;
}

const BASE = "https://defillama-datasets.llama.fi";
const HORIZON_MS = 10 * 86_400_000;

interface RawEvent {
  timestamp: number;
  unlockType?: string;
  noOfTokens?: number[];
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9.]+/g, "-").replace(/^-|-$/g, "");
const day = (ms: number) => new Date(ms).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

async function load(): Promise<TokenUnlock[]> {
  const [listRes, coins] = await Promise.all([fetchWithTimeout(`${BASE}/emissionsProtocolsList`, { cache: "no-store" }), getTopCoinMarkets(250)]);
  if (!listRes.ok) throw new Error(`DefiLlama unlocks respondeu ${listRes.status}`);
  const known = new Set<string>(await listRes.json());
  const queue = coins.flatMap((c) => {
    const s = [c.id, slug(c.name)].find((k) => known.has(k));
    return s && c.current_price ? [{ s, c }] : [];
  });

  const out: TokenUnlock[] = [];
  const now = Date.now();
  let failed = 0;
  const total = queue.length;
  await Promise.all(
    Array.from({ length: 10 }, async () => {
      for (let job = queue.shift(); job; job = queue.shift()) {
        const { s, c } = job;
        try {
          const res = await fetchWithTimeout(`${BASE}/emissions/${s}`, { cache: "no-store" });
          if (!res.ok) throw new Error(String(res.status));
          const json: { gecko_id?: string; metadata?: { events?: RawEvent[] } } = await res.json();
          if (json.gecko_id && json.gecko_id.toLowerCase() !== c.id) continue; // outra moeda com nome igual
          // Só "cliff" (tudo de uma vez), somando as parcelas do mesmo dia.
          const byDay = new Map<string, { ts: number; tokens: number }>();
          for (const e of json.metadata?.events ?? []) {
            const ts = e.timestamp * 1000;
            if (e.unlockType !== "cliff" || ts < now || ts > now + HORIZON_MS) continue;
            const k = day(ts);
            const prev = byDay.get(k);
            byDay.set(k, { ts: Math.min(prev?.ts ?? ts, ts), tokens: (prev?.tokens ?? 0) + (e.noOfTokens?.[0] ?? 0) });
          }
          const circulating = c.market_cap / c.current_price;
          for (const { ts, tokens } of byDay.values()) {
            if (tokens <= 0) continue;
            out.push({
              symbol: c.symbol.toUpperCase(),
              name: c.name,
              whenISO: new Date(ts).toISOString(),
              valueUsd: tokens * c.current_price,
              pctOfFloat: circulating > 0 ? (tokens / circulating) * 100 : null,
            });
          }
        } catch {
          failed++;
        }
      }
    })
  );
  // Não guarda em cache um resultado furado.
  if (total === 0 || failed > total / 4) throw new Error(`DefiLlama unlocks: ${failed} de ${total} falharam`);
  return out.sort((a, b) => a.whenISO.localeCompare(b.whenISO));
}

export const getTokenUnlocks = unstable_cache(load, ["token-unlocks"], { revalidate: 12 * 60 * 60 });
