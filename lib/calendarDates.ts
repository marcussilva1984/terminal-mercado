import { getBaseUrl } from "@/lib/baseUrl";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";
import type { CalendarDates } from "@/lib/sources/yahooTickerDetail";

// Lança erro quando indisponível pra que o unstable_cache não guarde o vazio.
export async function fetchB3CalendarDates(tickers: string[]): Promise<Map<string, CalendarDates>> {
  const symbols = tickers.map((t) => `${t}.SA`).join(",");
  const res = await fetchWithTimeout(
    `${getBaseUrl()}/api/calendar-dates?symbols=${encodeURIComponent(symbols)}`,
    { next: { revalidate: 120 } },
    20000
  );
  const json = await res.json();
  if (!json.available) throw new Error("Datas do Yahoo indisponíveis");
  return new Map((json.data as CalendarDates[]).map((d) => [d.symbol.replace(/\.SA$/, ""), d]));
}
