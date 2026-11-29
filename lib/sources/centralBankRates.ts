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
// Retorna { impliedRate, futuresPrice } do contrato ZQ=F (front-month)
// impliedRate = 100 - futuresPrice (taxa média implícita do mês de entrega)
export async function fetchFedFutures(): Promise<{ futuresPrice: number; impliedRate: number } | null> {
  try {
    const url = "https://query1.finance.yahoo.com/v8/finance/chart/ZQ%3DF?interval=1d&range=1d";
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0" },
      next: { revalidate: 3600 },
    });
    if (!res.ok) return null;
    const json = await res.json();
    const price: number = json?.chart?.result?.[0]?.meta?.regularMarketPrice;
    if (!price) return null;
    return { futuresPrice: price, impliedRate: parseFloat((100 - price).toFixed(4)) };
  } catch {
    return null;
  }
}

// EFFR (Effective Federal Funds Rate) via NY Fed — taxa vigente real, não implícita
export async function fetchEFFR(): Promise<number | null> {
  try {
    const url = "https://markets.newyorkfed.org/api/rates/effr/last/1.json";
    const res = await fetch(url, { next: { revalidate: 3600 } });
    if (!res.ok) return null;
    const json = await res.json();
    const rate = json?.refRates?.[0]?.rate;
    return rate != null ? parseFloat(rate) : null;
  } catch {
    return null;
  }
}

// Fórmula padrão FedWatch: dados o preço do futuro, a taxa atual e a data da reunião,
// calcula a probabilidade de Alta/Neutro/Corte de 25bp para aquela reunião.
export function calcFedMeetingProb(
  futuresPrice: number,
  currentRate: number, // taxa atual (ex: 3.875 para alvo 375-400bps)
  meetingDay: number,  // dia do mês da reunião (ex: 9 para 9 dez)
  daysInMonth: number  // total de dias no mês de entrega (ex: 31 para dezembro)
): { ease: number; hold: number; hike: number; impliedAvg: number; impliedPostMeeting: number } {
  const impliedAvg = 100 - futuresPrice;
  const daysAfter = daysInMonth - meetingDay;
  if (daysAfter <= 0) return { ease: 0, hold: 100, hike: 0, impliedAvg, impliedPostMeeting: currentRate };
  const impliedPostMeeting = (impliedAvg * daysInMonth - currentRate * meetingDay) / daysAfter;
  const diff = impliedPostMeeting - currentRate;
  const hike = Math.round(Math.max(0, Math.min(100, (diff / 0.25) * 100)));
  const ease = Math.round(Math.max(0, Math.min(100, (-diff / 0.25) * 100)));
  const hold = Math.max(0, 100 - hike - ease);
  return { ease, hold, hike, impliedAvg: parseFloat(impliedAvg.toFixed(3)), impliedPostMeeting: parseFloat(impliedPostMeeting.toFixed(3)) };
}

export async function fetchFedRate(): Promise<CentralBankRate> {
  try {
    const effr = await fetchEFFR();
    if (effr == null) throw new Error("EFFR indisponível");
    return { currency: "USD", name: "Dólar", bank: "Fed", rate: effr, source: "live" };
  } catch (e) {
    // fallback: usa taxa implícita do futuro
    const fut = await fetchFedFutures();
    if (fut) return { currency: "USD", name: "Dólar", bank: "Fed", rate: fut.impliedRate, source: "live" };
    return { currency: "USD", name: "Dólar", bank: "Fed", rate: null, source: "live", error: String(e) };
  }
}

// ECB deposit facility rate via ECB Data Portal (SDMX REST)
export async function fetchECBRate(): Promise<CentralBankRate> {
  try {
    const url =
      "https://data-api.ecb.europa.eu/service/data/FM/B.U2.EUR.4F.KR.DFR.LEV?format=jsondata&lastNObservations=1";
    const res = await fetch(url, { next: { revalidate: 3600 } });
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
    const url = `https://www.bankofengland.co.uk/boeapps/database/_iadb-FromShowColumns.asp?csv.x=yes&Datefrom=01/Jan/2024&Dateto=${to}&SeriesCodes=IUMABEDR&CSVF=TN&UsingCodes=Y`;
    const res = await fetch(url, {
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
    const res = await fetch(url, { next: { revalidate: 3600 } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const rate = parseFloat(json?.[0]?.valor?.replace(",", "."));
    if (isNaN(rate)) throw new Error("Valor inválido");
    return { currency: "BRL", name: "Real", bank: "BCB", rate, source: "live" };
  } catch (e) {
    return { currency: "BRL", name: "Real", bank: "BCB", rate: null, source: "live", error: String(e) };
  }
}

export async function fetchAllLiveRates(): Promise<CentralBankRate[]> {
  const [fed, ecb, boe, bcb] = await Promise.allSettled([
    fetchFedRate(),
    fetchECBRate(),
    fetchBOERate(),
    fetchBCBRate(),
  ]);
  return [fed, ecb, boe, bcb].map((r) =>
    r.status === "fulfilled" ? r.value : ({ currency: "?", name: "?", bank: "?", rate: null, source: "live", error: "rejected" } as CentralBankRate)
  );
}
