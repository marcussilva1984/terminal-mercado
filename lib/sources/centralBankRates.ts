import { fetchWithTimeout } from "@/lib/fetchWithTimeout";
export interface CentralBankRate {
  currency: string;
  name: string;
  bank: string;
  rate: number | null;
  source: "live" | "manual";
  error?: string;
}

// Fed Funds implied rate via 30-day Fed Funds futures (ZQ=F on Yahoo Finance)
// implied = 100 - futures price
// Teto da meta dos Fed Funds, publicado pelo NY Fed junto com a EFFR
export async function fetchFedRate(): Promise<CentralBankRate> {
  const base = { currency: "USD", name: "Dólar", bank: "Fed", source: "live" as const };
  try {
    const res = await fetchWithTimeout("https://markets.newyorkfed.org/api/rates/unsecured/effr/last/1.json", {
      next: { revalidate: 3600 },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rate: unknown = (await res.json())?.refRates?.[0]?.targetRateTo;
    if (typeof rate !== "number") throw new Error("Sem meta no response");
    return { ...base, rate };
  } catch (e) {
    return { ...base, rate: null, error: String(e) };
  }
}

// ECB deposit facility rate via ECB Data Portal (SDMX REST)
export async function fetchECBRate(): Promise<CentralBankRate> {
  try {
    const url =
      "https://data-api.ecb.europa.eu/service/data/FM/B.U2.EUR.4F.KR.DFR.LEV?format=jsondata&lastNObservations=1";
    const res = await fetchWithTimeout(url, { next: { revalidate: 3600 } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const obs = json?.dataSets?.[0]?.series?.["0:0:0:0:0:0:0"]?.observations;
    if (!obs) throw new Error("Sem observations no response");
    const values = Object.values(obs) as [number][];
    const rate = values[values.length - 1]?.[0];
    if (rate == null) throw new Error("Sem valor");
    return { currency: "EUR", name: "Euro", bank: "ECB", rate, source: "live" };
  } catch (e) {
    return { currency: "EUR", name: "Euro", bank: "ECB", rate: null, source: "live", error: String(e) };
  }
}

// Bank Rate via BOE IADB CSV endpoint
export async function fetchBOERate(): Promise<CentralBankRate> {
  try {
    const to = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }).replace(/ /g, "/");
    const url = `https://www.bankofengland.co.uk/boeapps/database/_iadb-FromShowColumns.asp?csv.x=yes&Datefrom=01/Jan/2024&Dateto=${to}&SeriesCodes=IUDBEDR&CSVF=TN&UsingCodes=Y`;
    const res = await fetchWithTimeout(url, {
      headers: { "User-Agent": "Mozilla/5.0" },
      next: { revalidate: 3600 },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    const lines = text.trim().split("\n").filter((l) => l.trim());
    const data = lines.slice(1); // skip header
    if (data.length === 0) throw new Error("Sem dados");
    const last = data[data.length - 1].split(",");
    const rate = parseFloat(last[1]);
    if (isNaN(rate)) throw new Error("Valor inválido");
    return { currency: "GBP", name: "Libra", bank: "BOE", rate, source: "live" };
  } catch (e) {
    return { currency: "GBP", name: "Libra", bank: "BOE", rate: null, source: "live", error: String(e) };
  }
}

// SELIC via BCB SGS série 432
export async function fetchBCBRate(): Promise<CentralBankRate> {
  try {
    const url =
      "https://api.bcb.gov.br/dados/serie/bcdata.sgs.432/dados/ultimos/1?formato=json";
    const res = await fetchWithTimeout(url, { next: { revalidate: 3600 } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const rate = parseFloat(json?.[0]?.valor?.replace(",", "."));
    if (isNaN(rate)) throw new Error("Valor inválido");
    return { currency: "BRL", name: "Real", bank: "BCB", rate, source: "live" };
  } catch (e) {
    return { currency: "BRL", name: "Real", bank: "BCB", rate: null, source: "live", error: String(e) };
  }
}
