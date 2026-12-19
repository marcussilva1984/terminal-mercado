import { unstable_cache } from "next/cache";
import * as cheerio from "cheerio";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";
import { BROWSER_USER_AGENT } from "@/lib/sources/httpHeaders";

// Agenda de proventos do mercado inteiro (Investidor10, uma página por mês).
export interface Provento {
  symbol: string;
  value: number; // R$ por ação/cota
  type: string; // Dividendos | JSCP | ...
  dateCom: string | null; // ISO
  payDate: string | null; // ISO
}

export interface ProventosAgenda {
  dataCom: Provento[];
  pagamento: Provento[];
}

const MONTHS = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

function iso(text: string): string | null {
  const m = text.match(/(\d{2})\/(\d{2})\/(\d{2})\b/);
  return m ? `20${m[3]}-${m[2]}-${m[1]}` : null;
}

async function loadPage(kind: "acoes" | "fiis", month: string, byPayment: boolean): Promise<Provento[]> {
  const [y, m] = month.split("-");
  const url = `https://investidor10.com.br/${kind}/dividendos/${y}/${MONTHS[Number(m) - 1]}/${byPayment ? "data-de-pagamento/" : ""}`;
  const res = await fetchWithTimeout(url, { headers: { "user-agent": BROWSER_USER_AGENT }, cache: "no-store" }, 15000);
  if (!res.ok) throw new Error(`Investidor10 proventos respondeu ${res.status}`);
  const $ = cheerio.load(await res.text());
  const table = $("table").first(); // a segunda tabela repete tudo pro celular
  if (table.length === 0) throw new Error("Investidor10 proventos mudou de formato");

  const out: Provento[] = [];
  table.find("tr").each((_, tr) => {
    const cells = $(tr).find("td").map((_, c) => $(c).text().replace(/\s+/g, " ").trim()).get();
    if (cells.length < 5) return;
    const symbol = cells[0].match(/^[A-Z0-9]{4}\d{1,2}B?/)?.[0];
    const value = parseFloat((cells[4].match(/R\$\s*([\d.,]+)/)?.[1] ?? "").replace(/\./g, "").replace(",", "."));
    if (!symbol || !value) return;
    out.push({ symbol, value, type: cells[3], dateCom: iso(cells[1]), payDate: iso(cells[2]) });
  });
  return out;
}

async function load(kind: "acoes" | "fiis", start: string, end: string): Promise<ProventosAgenda> {
  const months = [...new Set([start.slice(0, 7), end.slice(0, 7)])];
  const [com, pag] = await Promise.all(
    [false, true].map(async (byPayment) => (await Promise.all(months.map((m) => loadPage(kind, m, byPayment)))).flat())
  );
  const inRange = (d: string | null) => d !== null && d >= start && d <= end;
  return { dataCom: com.filter((p) => inRange(p.dateCom)), pagamento: pag.filter((p) => inRange(p.payDate)) };
}

export const getProventosAgenda = unstable_cache(load, ["proventos-agenda"], { revalidate: 6 * 60 * 60 });
