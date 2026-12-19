// Pregão = dia útil que não é feriado da bolsa. Listas conferidas até dez/2027;
// depois disso precisam de atualização (sem a data aqui, o dia conta como pregão).
const B3_HOLIDAYS = new Set([
  "2026-12-24", "2026-12-25", "2026-12-31", "2027-01-01", "2027-02-08", "2027-02-09", "2027-03-26", "2027-04-21",
  "2027-05-27", "2027-09-07", "2027-10-12", "2027-11-02", "2027-11-15", "2027-12-24", "2027-12-31",
]);
const US_HOLIDAYS = new Set([
  "2026-12-25", "2027-01-01", "2027-01-18", "2027-02-15", "2027-03-26", "2027-05-31", "2027-06-18", "2027-07-05",
  "2027-09-06", "2027-11-25", "2027-12-24",
]);

export type Market = "b3" | "us";

export function addDays(iso: string, n: number): string {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function isTradingDay(iso: string, market: Market): boolean {
  const dow = new Date(iso + "T12:00:00Z").getUTCDay();
  return dow !== 0 && dow !== 6 && !(market === "b3" ? B3_HOLIDAYS : US_HOLIDAYS).has(iso);
}

export function nextTradingDay(iso: string, market: Market): string {
  let d = addDays(iso, 1);
  while (!isTradingDay(d, market)) d = addDays(d, 1);
  return d;
}

export function prevTradingDay(iso: string, market: Market): string {
  let d = addDays(iso, -1);
  while (!isTradingDay(d, market)) d = addDays(d, -1);
  return d;
}

export function dayIn(tz: string, at: Date = new Date()): string {
  return at.toLocaleDateString("en-CA", { timeZone: tz });
}

// A sessão de hoje já abriu? Antes da abertura, a "variação do dia" das fontes
// ainda é a do pregão anterior.
export function sessionStarted(market: Market, at: Date = new Date()): boolean {
  const tz = market === "b3" ? "America/Sao_Paulo" : "America/New_York";
  if (!isTradingDay(dayIn(tz, at), market)) return false;
  const hm = at.toLocaleTimeString("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit" });
  return hm >= (market === "b3" ? "10:15" : "09:35");
}
