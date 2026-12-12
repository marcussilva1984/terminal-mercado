import { fetchWithTimeout } from "@/lib/fetchWithTimeout";
import { BROWSER_USER_AGENT } from "@/lib/sources/httpHeaders";
import { unzipSync, strFromU8 } from "fflate";
import { unstable_cache } from "next/cache";

// Fatos Relevantes via dados abertos oficiais da CVM (gratuito, sem chave) —
// CSV anual com todos os documentos "IPE" (Informações Periódicas e
// Eventuais) publicados pelas companhias abertas, filtrado pra categoria
// "Fato Relevante".
const BASE_URL = "https://dados.cvm.gov.br/dados/CIA_ABERTA/DOC/IPE/DADOS";

export interface FatoRelevante {
  companyName: string;
  date: string; // ISO
  subject: string;
  documentUrl: string;
}

function parseBRDate(raw: string): string {
  // CSV já vem em yyyy-mm-dd
  return raw.trim();
}

async function fetchYearCsv(year: number): Promise<string> {
  // no-store: o zip (~3MB) estoura o limite de 2MB do cache de fetch. Quem é
  // cacheado é o resultado já filtrado (getYearItems).
  const res = await fetchWithTimeout(`${BASE_URL}/ipe_cia_aberta_${year}.zip`, {
    headers: { "user-agent": BROWSER_USER_AGENT },
    cache: "no-store",
  }, 20000);
  if (!res.ok) throw new Error(`CVM respondeu ${res.status} para o ano ${year}`);

  const buffer = new Uint8Array(await res.arrayBuffer());
  const files = unzipSync(buffer);
  const filename = Object.keys(files).find((f) => f.endsWith(".csv"));
  if (!filename) throw new Error(`Zip da CVM de ${year} sem CSV`);

  // O CSV vem em ISO-8859-1 (acentos quebram se decodificar como UTF-8) —
  // fflate's strFromU8 com latin1=true decodifica corretamente.
  return strFromU8(files[filename], true);
}

function parseCsvItems(csv: string): FatoRelevante[] {
  const lines = csv.split("\n").filter((l) => l.trim().length > 0);
  const rows = lines.slice(1).map((l) => l.split(";"));

  return rows
    .filter((r) => r[4]?.trim() === "Fato Relevante")
    .map((r) => ({
      companyName: r[1]?.trim() ?? "",
      date: parseBRDate(r[3] ?? ""),
      subject: r[7]?.trim() || "Fato Relevante",
      documentUrl: r[12]?.trim() ?? "",
    }))
    .filter((item) => item.companyName && item.date);
}

// Descompactar e ler ~20MB de CSV por ano gasta muita CPU na Vercel: guarda por
// 6h só as linhas de Fato Relevante (<1MB por ano, um cache por ano pra caber
// no limite de 2MB). Erro não é cacheado, porque a função lança exceção.
const getYearItems = unstable_cache(
  async (year: number) => parseCsvItems(await fetchYearCsv(year)),
  ["cvm-fatos-relevantes"],
  { revalidate: 6 * 60 * 60 },
);

export async function getFatosRelevantes(limit = 30): Promise<FatoRelevante[]> {
  const now = new Date();
  const currentYear = now.getUTCFullYear();
  const todayISO = now.toISOString().slice(0, 10);

  // A CVM às vezes ainda não republicou o zip do ano corrente (ex.: gap real
  // observado em produção — arquivo de 2026 retornando 404 mesmo em agosto)
  // — busca o ano atual E o anterior sempre, não só como fallback condicional,
  // pra essa lacuna nunca deixar o painel inteiro vazio.
  const results = await Promise.all(
    [currentYear, currentYear - 1].map((year) =>
      getYearItems(year).catch((e) => {
        console.error("Fatos relevantes CVM:", e);
        return null;
      }),
    ),
  );

  if (results.every((r) => r === null)) {
    throw new Error("CSV de fatos relevantes indisponível na CVM");
  }

  return (
    results
      .flatMap((r) => r ?? [])
      // A própria CVM já teve erro de digitação de ano no CSV (ex.: "3026" em
      // vez de "2026") — descarta datas futuras implausíveis pra não deixar
      // isso subir ao topo da lista por ordenação.
      .filter((item) => item.date <= todayISO)
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, limit)
  );
}
