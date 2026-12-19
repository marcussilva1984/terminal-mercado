import { unstable_cache } from "next/cache";
import { hasDatabase } from "@/lib/db/client";
import { getWatchlist } from "@/lib/db/watchlistRepo";
import { getClosesForClass } from "@/lib/db/priceSeriesRepo";
import { getBrapiRanking, type BrapiListItem } from "@/lib/sources/brapi";
import { getYahooQuotes, getYahooScreener, type YahooScreenerItem } from "@/lib/sources/yahoo";
import { getTopCoinMarkets } from "@/lib/sources/coingecko";
import { getB3FatosRelevantes } from "@/lib/sources/b3Plantao";
import { getProventosAgenda, type Provento } from "@/lib/sources/proventosAgenda";
import { getTokenUnlocks } from "@/lib/sources/unlocks";
import { getWeeklyCalendar } from "@/lib/sources/economicCalendar";
import { getFedSpeakerAgendaFull } from "@/lib/sources/fedCalendar";
import { getTickerNews, pickReason } from "@/lib/sources/tickerNews";
import { NEXT_MEETINGS } from "@/lib/sources/centralBankMeetings";
import type { CalendarDates } from "@/lib/sources/yahooTickerDetail";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";
import { getBaseUrl } from "@/lib/baseUrl";
import { formatCompact, formatNumber, formatPct, formatTime, formatUSDCompact } from "@/lib/format";
import { addDays, dayIn, isTradingDay, nextTradingDay, prevTradingDay, sessionStarted } from "@/lib/tradingDays";

export type BriefGroup = "acoes" | "fii" | "stocks" | "cripto" | "macro";

export interface BriefItem {
  group: BriefGroup;
  tag: string; // Queda forte, Data com, Unlock...
  symbol?: string;
  text: string;
  tone: "up" | "down" | "neutral";
  mine: boolean; // está na watchlist
  href?: string;
  name?: string;
  hour?: string; // HH:mm do fato relevante
  changePct?: number; // só em altas e quedas
  reason?: { text: string; href: string };
}

export interface DayBriefing {
  today: string;
  lastSession: string;
  nextSession: string;
  marketOpenToday: boolean;
  hoje: BriefItem[];
  ultimo: BriefItem[];
  proximo: BriefItem[];
  semana: BriefItem[];
  falhas: string[]; // fontes que não responderam
}

const TZ = "America/Sao_Paulo";
const CLASS: Record<Exclude<BriefGroup, "macro">, string> = { acoes: "b3", fii: "fii", stocks: "stocks", cripto: "cripto" };

// Empresas que mexem com o índice mesmo fora da watchlist.
const BIG_US = ["AAPL", "MSFT", "NVDA", "GOOGL", "AMZN", "META", "TSLA", "AVGO", "JPM", "BAC", "GS", "V", "WMT", "COST", "NKE", "FDX", "MU", "ADBE", "CRM", "ORCL", "NFLX", "DIS", "XOM", "UNH", "LLY", "TSM", "ASML", "INTC", "AMD", "MSTR", "COIN"];
const BIG_B3 = ["PETR4", "VALE3", "ITUB4", "BBDC4", "BBAS3", "SANB11", "ABEV3", "WEGE3", "B3SA3", "SUZB3", "GGBR4", "MGLU3", "LREN3", "RENT3", "RADL3", "PRIO3", "EMBJ3", "AXIA3", "EQTL3", "BPAC11"];

// Pisos de variação pra virar aviso.
const MOVE = { acoes: 5, fii: 2, stocks: 7, cripto: 10 } as const; // mercado inteiro
const MY_MOVE = { acoes: 3, fii: 1.5, stocks: 4, cripto: 5 } as const; // watchlist
const MIN_UNLOCK_USD = 1_000_000;

function link(group: BriefGroup, symbol: string): string | undefined {
  return group === "macro" ? undefined : `/ticker/${encodeURIComponent(symbol)}?class=${CLASS[group]}`;
}

function moveTag(pct: number, strong: number): string {
  if (pct <= -strong) return "Queda forte";
  if (pct >= strong) return "Alta forte";
  return pct < 0 ? "Queda" : "Alta";
}

async function fetchEarnings(symbols: string[]): Promise<CalendarDates[]> {
  const res = await fetchWithTimeout(
    `${getBaseUrl()}/api/calendar-dates?symbols=${encodeURIComponent(symbols.join(","))}`,
    { cache: "no-store" },
    20000
  );
  const json = await res.json();
  if (!json.available) throw new Error("Datas do Yahoo indisponíveis");
  return json.data;
}
const getEarnings = unstable_cache(fetchEarnings, ["briefing-earnings-v2"], { revalidate: 6 * 60 * 60 });
const getCachedCloses = unstable_cache(
  async (cls: string) => [...(await getClosesForClass(cls, 12))].map(([s, c]) => [s, c.map((p) => [p.date, p.closePrice] as const)] as const),
  ["briefing-closes"],
  { revalidate: 15 * 60 }
);
const getCachedFatos = unstable_cache((days: number) => getB3FatosRelevantes(days), ["briefing-fatos"], { revalidate: 10 * 60 });
const getCachedFed = unstable_cache(() => getFedSpeakerAgendaFull(8), ["briefing-fed"], { revalidate: 60 * 60 });

export async function getDayBriefing(now = new Date()): Promise<DayBriefing> {
  const today = dayIn(TZ, now);
  const lastB3 = prevTradingDay(today, "b3");
  const nextB3 = nextTradingDay(today, "b3");
  const lastUs = prevTradingDay(today, "us");
  const nextUs = nextTradingDay(today, "us");
  const weekEnd = addDays(today, 8);
  const daysToLast = Math.round((Date.parse(today) - Date.parse(lastB3)) / 86_400_000);

  const falhas: string[] = [];
  const safe = <T,>(name: string, p: Promise<T>): Promise<T | null> =>
    p.catch((e) => {
      console.error(`briefing ${name}:`, e);
      if (!falhas.includes(name)) falhas.push(name);
      return null;
    });

  const groups = ["acoes", "fii", "stocks", "cripto"] as const;
  const lists = hasDatabase()
    ? await safe("Sua watchlist", Promise.all(groups.map((g) => getWatchlist(CLASS[g]))))
    : null;
  const mine = Object.fromEntries(groups.map((g, i) => [g, new Set((lists?.[i] ?? []).map((w) => w.symbol.toUpperCase()))])) as Record<
    (typeof groups)[number],
    Set<string>
  >;

  const usSymbols = [...new Set([...mine.stocks, ...BIG_US])].slice(0, 90);
  const b3Symbols = [...new Set([...mine.acoes, ...BIG_B3])].slice(0, 90);

  const [b3Rows, fiiRows, usDown, usUp, coins, fatos, provAcoes, provFii, unlocks, calendar, fed, earnUs, earnB3, closes] =
    await Promise.all([
      // Os 200 mais negociados já cobrem o que importa, numa chamada por classe.
      safe("Cotações B3", getBrapiRanking("volume", "desc", 200)),
      safe("Cotações de FII", getBrapiRanking("volume", "desc", 200, "fund")),
      safe("Cotações EUA", getYahooScreener("day_losers", 25)),
      safe("Cotações EUA", getYahooScreener("day_gainers", 25)),
      safe("Cotações cripto", getTopCoinMarkets(100)),
      safe("Fatos relevantes B3", getCachedFatos(daysToLast)),
      safe("Proventos de ações", getProventosAgenda("acoes", today, weekEnd)),
      safe("Proventos de FII", getProventosAgenda("fiis", today, weekEnd)),
      safe("Unlocks de cripto", getTokenUnlocks()),
      safe("Calendário econômico", getWeeklyCalendar()),
      safe("Agenda do Fed", getCachedFed()),
      safe("Datas de resultados EUA", getEarnings(usSymbols)),
      safe("Datas de resultados B3", getEarnings(b3Symbols.map((s) => `${s}.SA`))),
      hasDatabase() ? safe("Histórico da watchlist", Promise.all(groups.map((g) => getCachedCloses(CLASS[g])))) : null,
    ]);

  // Possível motivo de cada movimento: manchete que cita o ativo, balanço ou
  // fato relevante do período. Só nos primeiros de cada grupo, que é o que aparece.
  const explain = async (items: BriefItem[], past: boolean) => {
    const seen: Record<string, number> = {};
    const targets = items.filter((x) => x.changePct !== undefined && x.symbol && (seen[x.group] = (seen[x.group] ?? 0) + 1) <= 10);
    let failures = 0;
    await Promise.all(
      targets.map(async (x) => {
        const br = x.group === "acoes" || x.group === "fii";
        const session = x.group === "cripto" ? addDays(today, -1) : past ? (x.group === "stocks" ? lastUs : lastB3) : today;
        const before = x.group === "cripto" ? session : prevTradingDay(session, x.group === "stocks" ? "us" : "b3");
        const name = x.name && x.name.toUpperCase() !== x.symbol!.toUpperCase() && x.group !== "fii" ? x.name : null;
        const query = br ? x.symbol! : x.group === "cripto" ? `${name ?? x.symbol} crypto` : `${x.symbol} ${name?.split(/[ ,]/)[0] ?? ""} stock`;
        const news = await getTickerNews(query, br ? "pt" : "en").catch(() => {
          failures++;
          return [];
        });
        // Começa no fim do pregão anterior: notícia de depois do fechamento conta.
        const found = pickReason(news, { symbol: x.symbol!, name, changePct: x.changePct!, sinceISO: `${before}T20:00:00Z`, sessionISO: `${session}T00:00:00Z` });
        const fato = items.find((f) => f.tag === "Fato relevante" && f.symbol?.slice(0, 4) === x.symbol!.slice(0, 4) && f.href && (f.hour ?? "99") < "17:00"); // depois do fechamento não explica o pregão
        const fromNews = found && { text: `${found.headline.title} (${found.headline.source})`, href: found.headline.url };
        if (fromNews && found.strong) x.reason = fromNews;
        else if (br && fato) x.reason = { text: `fato relevante ${fato.text.replace(/^.*publicou /, "")}`, href: fato.href! };
        else if (fromNews && br) x.reason = fromNews;
      })
    );
    if (failures > targets.length / 2 && !falhas.includes("Notícias por ativo")) falhas.push("Notícias por ativo");
  };

  const hoje: BriefItem[] = [];
  const ultimo: BriefItem[] = [];
  const proximo: BriefItem[] = [];
  const semana: BriefItem[] = [];

  // Coloca um evento futuro no painel certo conforme a data.
  const place = (date: string, next: string, item: BriefItem) => {
    if (date === today) hoje.push(item);
    else if (date > today && date <= next) proximo.push(date === next ? item : { ...item, text: `${item.text} (${br(date)})` });
    else if (date > next && date <= weekEnd) semana.push({ ...item, text: `${br(date)} — ${item.text}` });
  };

  // ---- Quedas e altas fortes do mercado inteiro -------------------------
  const b3Live = sessionStarted("b3", now);
  const usLive = sessionStarted("us", now);
  const pushMovers = (
    target: BriefItem[],
    group: "acoes" | "fii" | "stocks" | "cripto",
    rows: { symbol: string; name: string; changePct: number }[],
    suffix = ""
  ) => {
    const seen = new Set<string>();
    for (const r of rows) {
      const isMine = mine[group].has(r.symbol.toUpperCase());
      if (Math.abs(r.changePct) < (isMine ? MY_MOVE : MOVE)[group] || seen.has(r.symbol)) continue;
      seen.add(r.symbol);
      target.push({
        group,
        tag: moveTag(r.changePct, MOVE[group]),
        symbol: r.symbol,
        text: `${formatPct(r.changePct)}${suffix}${shortName(r.name, r.symbol)}`,
        tone: r.changePct < 0 ? "down" : "up",
        mine: isMine,
        href: link(group, r.symbol),
        name: r.name,
        changePct: r.changePct,
      });
    }
  };
  const liquid = (rows: BrapiListItem[] | null, minBRL: number) =>
    (rows ?? [])
      .filter((r) => r.close >= 1 && (r.close * r.volume >= minBRL || mine.acoes.has(r.symbol) || mine.fii.has(r.symbol)))
      .filter((r) => !/[ÍI]NDICE|\bETF\b/i.test(r.name)) // a brapi mistura ETF com FII
      .sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct));
  // Empresa minúscula oscila 10% todo dia: exige US$ 100 mi negociados.
  const usRows = [...(usDown ?? []), ...(usUp ?? [])]
    .filter((r: YahooScreenerItem) => r.price >= 5 && (r.price * r.volume >= 100_000_000 || mine.stocks.has(r.symbol)))
    .sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct));
  pushMovers(b3Live ? hoje : ultimo, "acoes", liquid(b3Rows, 5_000_000));
  pushMovers(b3Live ? hoje : ultimo, "fii", liquid(fiiRows, 500_000));
  pushMovers(usLive ? hoje : ultimo, "stocks", usRows);
  pushMovers(
    hoje,
    "cripto",
    (coins ?? [])
      .filter((c) => c.price_change_percentage_24h !== null)
      .map((c) => ({ symbol: c.symbol.toUpperCase(), name: c.name, changePct: c.price_change_percentage_24h as number })),
    " em 24h"
  );

  // ---- Último pregão da watchlist (fechamentos gravados) -----------------
  groups.forEach((g, i) => {
    const expected = g === "cripto" ? addDays(today, -1) : g === "stocks" ? lastUs : lastB3;
    const done = new Set(ultimo.filter((x) => x.group === g).map((x) => x.symbol));
    const labels = new Map((lists?.[i] ?? []).map((w) => [w.symbol, w.label]));
    const rows: { symbol: string; name: string; changePct: number }[] = [];
    for (const [symbol, all] of closes?.[i] ?? []) {
      const past = all.filter(([d]) => d < today);
      const last = past.at(-1);
      const prev = past.at(-2);
      // Sem o fechamento da data esperada, a variação seria de outro dia.
      if (!last || !prev || last[0] !== expected || !prev[1] || done.has(symbol) || !mine[g].has(symbol.toUpperCase())) continue;
      rows.push({ symbol, name: labels.get(symbol) ?? symbol, changePct: (last[1] / prev[1] - 1) * 100 });
    }
    pushMovers(ultimo, g, rows);
  });

  // ---- Fatos relevantes (B3, com código da empresa no título) ------------
  const rootOf = (g: "acoes" | "fii") => new Map([...mine[g]].map((s) => [s.slice(0, 4), s]));
  const rootAcoes = rootOf("acoes");
  const rootFii = rootOf("fii");
  const bigRoots = new Map(BIG_B3.map((s) => [s.slice(0, 4), s]));
  const seenFato = new Set<string>();
  for (const f of [...(fatos ?? [])].reverse()) {
    const root = f.headline.match(/\(([A-Z0-9]{4})(?:-[A-Z0-9]+)?\)/)?.[1];
    if (!root || /\b(CRI|CRA|FIDC|DEB)\b/.test(f.headline)) continue;
    const isFii = /^(FII|FIAGRO|FI-INFRA)\b/.test(f.headline);
    const own = isFii ? rootFii.get(root) : rootAcoes.get(root) ?? rootFii.get(root);
    if (isFii && !own) continue; // centenas de FIIs publicam por dia
    const group: BriefGroup = own && mine.fii.has(own) ? "fii" : "acoes";
    const date = f.dateTime.slice(0, 10);
    if (date < lastB3) continue;
    const key = `${root}:${date}`;
    if (seenFato.has(key)) continue;
    seenFato.add(key);
    const symbol = own ?? bigRoots.get(root) ?? root;
    (date === today ? hoje : ultimo).push({
      group,
      tag: "Fato relevante",
      symbol,
      text: `${f.company.replace(/\s*\(.*$/, "")} publicou às ${f.dateTime.slice(11, 16)}${date !== today && date !== lastB3 ? ` de ${br(date)}` : ""}`,
      tone: "neutral",
      mine: Boolean(own),
      href: f.url,
      hour: f.dateTime.slice(11, 16),
    });
  }

  // ---- Data com e pagamento ----------------------------------------------
  const price = new Map([...(b3Rows ?? []), ...(fiiRows ?? [])].map((r) => [r.symbol, r.close]));
  const proventos = (group: "acoes" | "fii", rows: Provento[] | undefined, kind: "com" | "pag") => {
    const merged = new Map<string, Provento & { date: string; yieldPct: number }>();
    for (const r of rows ?? []) {
      const date = kind === "com" ? r.dateCom : r.payDate;
      if (!date) continue;
      const key = `${r.symbol}:${date}`;
      const prev = merged.get(key);
      merged.set(key, { ...r, date, yieldPct: 0, value: (prev?.value ?? 0) + r.value, type: prev && prev.type !== r.type ? "proventos" : r.type });
    }
    for (const r of merged.values()) r.yieldPct = price.has(r.symbol) ? (r.value / price.get(r.symbol)!) * 100 : 0;
    for (const r of [...merged.values()].sort((a, b) => b.yieldPct - a.yieldPct)) {
      const isMine = mine[group].has(r.symbol);
      if (!isMine && r.yieldPct < (group === "fii" ? 0.8 : 0.5)) continue;
      const value = `R$ ${formatNumber(r.value, Math.abs(r.value * 100 - Math.round(r.value * 100)) > 0.001 ? 4 : 2)}${r.yieldPct ? ` (${formatNumber(r.yieldPct)}% do preço)` : ""}`;
      place(r.date, nextB3, {
        group,
        tag: kind === "com" ? "Data com" : "Pagamento",
        symbol: r.symbol,
        text: kind === "com" ? `último dia pra ter direito a ${value} em ${/jscp/i.test(r.type) ? "JCP" : r.type.toLowerCase()}` : `paga ${value} em ${/jscp/i.test(r.type) ? "JCP" : r.type.toLowerCase()}`,
        tone: "up",
        mine: isMine,
        href: link(group, r.symbol),
      });
    }
  };
  proventos("acoes", provAcoes?.dataCom, "com");
  proventos("fii", provFii?.dataCom, "com");
  proventos("acoes", provAcoes?.pagamento, "pag");
  proventos("fii", provFii?.pagamento, "pag");

  // ---- Resultados (balanços) ---------------------------------------------
  for (const [group, rows, next] of [
    ["stocks", earnUs, nextUs],
    ["acoes", earnB3, nextB3],
  ] as const) {
    for (const r of rows ?? []) {
      if (!r.nextEarningsDate) continue;
      const symbol = r.symbol.replace(/\.SA$/, "");
      place(r.nextEarningsDate, next, {
        group,
        tag: "Resultado",
        symbol,
        text: "divulga balanço (data prevista)",
        tone: "neutral",
        mine: mine[group].has(symbol),
        href: link(group, symbol),
      });
    }
  }

  // Balanços que já saíram: resultado contra o esperado e reação da ação.
  const reports = ([["stocks", earnUs, "us", usLive], ["acoes", earnB3, "b3", b3Live]] as const).flatMap(([group, rows, market, live]) => {
    const tz = market === "us" ? "America/New_York" : TZ;
    const current = live ? today : prevTradingDay(today, market); // sessão a que a cotação se refere
    const last = prevTradingDay(today, market);
    return (rows ?? []).flatMap((r) => {
      if (!r.lastReport) return [];
      const at = new Date(r.lastReport.reportedAt);
      const reportDay = dayIn(tz, at);
      const hour = Number(at.toLocaleTimeString("en-GB", { timeZone: tz, hour: "2-digit" }).slice(0, 2));
      // Saiu depois do fechamento (ou em dia sem pregão): a reação é no pregão seguinte.
      const reaction = hour >= 16 || !isTradingDay(reportDay, market) ? nextTradingDay(reportDay, market) : reportDay;
      if (reaction < last || at > now) return [];
      return [{ group, report: r.lastReport, yahoo: r.symbol, symbol: r.symbol.replace(/\.SA$/, ""), reportDay, reaction, current }];
    });
  });
  const reportQuotes = reports.length ? await getYahooQuotes(reports.map((r) => r.yahoo)).catch(() => ({}) as Record<string, never>) : {};
  for (const r of reports) {
    const { epsActual: eps, epsEstimate: est, revenue, currency } = r.report;
    const money = currency === "BRL" ? "R$" : currency === "USD" ? "US$" : (currency ?? "");
    const verdict = est === null ? "" : Math.abs(eps - est) <= Math.abs(est) * 0.01 ? "em linha" : eps > est ? "acima do esperado" : "abaixo do esperado";
    const quote = r.reaction === r.current ? (reportQuotes as Record<string, { changePct: number }>)[r.yahoo] : undefined;
    (r.reaction >= today || r.reportDay === today ? hoje : ultimo).push({
      group: r.group,
      tag: "Balanço saiu",
      symbol: r.symbol,
      text: [
        `${br(r.reportDay)}: lucro por ação ${verdict || "divulgado"} (${money} ${formatNumber(eps)}${est === null ? "" : `, esperado ${formatNumber(est)}`})`,
        revenue ? `receita ${formatCompact(revenue, money)}` : "",
        quote ? `ação ${formatPct(quote.changePct)} no pregão` : "",
      ]
        .filter(Boolean)
        .join(" · "),
      tone: !verdict || verdict === "em linha" ? "neutral" : eps > est! ? "up" : "down",
      mine: mine[r.group].has(r.symbol),
      href: link(r.group, r.symbol),
    });
  }

  // ---- Unlocks de cripto --------------------------------------------------
  for (const u of unlocks ?? []) {
    const isMine = mine.cripto.has(u.symbol);
    if (Date.parse(u.whenISO) < now.getTime() || (u.valueUsd < MIN_UNLOCK_USD && !isMine)) continue;
    place(dayIn(TZ, new Date(u.whenISO)), addDays(today, 1), {
      group: "cripto",
      tag: "Unlock",
      symbol: u.symbol,
      text: `libera ${formatUSDCompact(u.valueUsd)} em tokens${u.pctOfFloat ? ` (${formatNumber(u.pctOfFloat, 1)}% do que circula)` : ""} às ${formatTime(u.whenISO)} · ${u.name}`,
      tone: "down",
      mine: isMine,
      href: link("cripto", u.symbol),
    });
  }

  // ---- Macro --------------------------------------------------------------
  for (const e of calendar ?? []) {
    const date = dayIn(TZ, new Date(e.date));
    const base: BriefItem = {
      group: "macro",
      tag: e.impact === "High" ? "Alto impacto" : "Médio impacto",
      text: `${formatTime(e.date)} · ${e.country}: ${e.title}${e.forecast ? ` (previsto ${e.forecast}, anterior ${e.previous || "–"})` : ""}`,
      tone: "neutral",
      mine: e.impact === "High",
    };
    if (e.impact === "Holiday") {
      place(date, nextB3, { ...base, tag: "Feriado", text: `${e.country}: ${e.title}`, mine: false });
    } else if (e.impact === "High" || (e.impact === "Medium" && date >= today && date <= nextB3)) {
      if (date === lastB3) ultimo.push(base);
      else place(date, nextB3, base);
    }
  }
  for (const e of fed?.events ?? []) {
    if (Date.parse(e.whenISO) < now.getTime()) continue;
    place(dayIn(TZ, new Date(e.whenISO)), nextB3, {
      group: "macro",
      tag: "Fed",
      text: `${formatTime(e.whenISO)} · ${e.kind}${e.speaker !== "FOMC" ? ` de ${e.speaker}` : ""}${e.topic ? ` — ${e.topic}` : ""}`,
      tone: "neutral",
      mine: true,
      href: "/macro",
    });
  }
  for (const [currency, dates] of Object.entries(NEXT_MEETINGS)) {
    for (const date of dates) {
      const item: BriefItem = { group: "macro", tag: "Juros", text: `Decisão de juros: ${currency}`, tone: "neutral", mine: true, href: "/macro" };
      if (date === lastB3) ultimo.push(item);
      else place(date, nextB3, item);
    }
  }
  for (const d of Array.from({ length: 9 }, (_, i) => addDays(today, i))) {
    const dow = new Date(d + "T12:00:00Z").getUTCDay();
    if (dow === 0 || dow === 6) continue;
    const closed = [!isTradingDay(d, "b3") && "B3", !isTradingDay(d, "us") && "bolsas dos EUA"].filter(Boolean);
    if (closed.length) place(d, nextB3, { group: "macro", tag: "Sem pregão", text: `${closed.join(" e ")} sem pregão`, tone: "neutral", mine: true });
  }

  // Mistura importância (queda forte, unlock, balanço) com estar na sua lista.
  const weight = (x: BriefItem) => (x.mine ? 0 : 2.5) + (TAG_ORDER[x.tag] ?? 5);
  const dateKey = (x: BriefItem) => x.text.slice(3, 5) + x.text.slice(0, 2);
  for (const l of [hoje, ultimo, proximo]) l.sort((a, b) => weight(a) - weight(b));
  // Na virada do ano "01" vem depois de "12".
  const yearKey = (x: BriefItem) => (today.slice(5, 7) === "12" && dateKey(x).startsWith("01") ? "13" : "") + dateKey(x);
  semana.sort((a, b) => yearKey(a).localeCompare(yearKey(b)) || weight(a) - weight(b));

  await Promise.all([explain(hoje, false), explain(ultimo, true)]);

  return { today, lastSession: lastB3, nextSession: nextB3, marketOpenToday: isTradingDay(today, "b3"), hoje, ultimo, proximo, semana, falhas };
}

const TAG_ORDER: Record<string, number> = {
  "Sem pregão": 0, "Queda forte": 0, Juros: 0, Resultado: 1, "Balanço saiu": 0.5, Unlock: 1, Fed: 1, "Alto impacto": 1, "Data com": 2,
  "Alta forte": 2, "Fato relevante": 3, Queda: 3, Alta: 4, Pagamento: 5, "Médio impacto": 6, Feriado: 7,
};

// Nome legal de fundo é enorme; nesses casos o código basta.
function shortName(name: string, symbol: string): string {
  const clean = name.replace(/\b(S\.?\/?A\.?|Inc\.?|Corp(oration)?\.?|Ltd\.?|Holdings?|PARTICIPA[CÇ][OÕ]ES)(?=\s|$|,)/gi, "").replace(/[\s,.]+$/, "").trim();
  return clean && clean.length <= 32 && clean.toUpperCase() !== symbol.toUpperCase() ? ` · ${clean}` : "";
}

function br(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}
