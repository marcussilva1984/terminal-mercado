import { pgTable, index, serial, text, real, date, timestamp, uniqueIndex, unique, jsonb, doublePrecision } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const watchlistItems = pgTable(
  "watchlist_items",
  {
    id: serial("id").primaryKey(),
    symbol: text("symbol").notNull(),
    assetClass: text("asset_class").notNull(), // 'b3' | 'cripto'
    label: text("label").notNull(),
    active: text("active").notNull().default("true"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [unique("watchlist_items_symbol_asset_class_key").on(table.symbol, table.assetClass)]
);

export const priceSeries = pgTable(
  "price_series",
  {
    id: serial("id").primaryKey(),
    symbol: text("symbol").notNull(),
    assetClass: text("asset_class").notNull(), // 'b3' | 'cripto'
    date: date("date").notNull(),
    closePrice: real("close_price").notNull(),
    highPrice: real("high_price"),
    lowPrice: real("low_price"),
    volume: real("volume"),
    source: text("source").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [uniqueIndex("price_series_symbol_date_idx").on(table.symbol, table.assetClass, table.date)]
);

export const b3FlowDaily = pgTable(
  "b3_flow_daily",
  {
    id: serial("id").primaryKey(),
    date: date("date").notNull(),
    segment: text("segment").notNull(),
    netValueBRL: real("net_value_brl").notNull(),
    source: text("source").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [uniqueIndex("b3_flow_daily_date_segment_idx").on(table.date, table.segment)]
);

// Registro de todo alerta disparado (também alimenta o painel "Alertas" da Home).
// `key` identifica a regra+condição (ex.: "flow:Estrangeiro:vermelho",
// "zscore:PETR4") e é usado para não notificar a mesma condição repetidamente.
export const alertLog = pgTable("alert_log", {
  id: serial("id").primaryKey(),
  key: text("key").notNull(),
  label: text("label").notNull(),
  kind: text("kind").notNull(), // 'fluxo' | 'zscore' | 'watchlist' | 'preco' | 'noticia' | 'fato_relevante'
  url: text("url"), // link pra fonte original (notícia, documento CVM etc.), quando existir
  triggeredAt: timestamp("triggered_at").notNull().defaultNow(),
}, (t) => [index("alert_log_key_triggered_at_idx").on(t.key, t.triggeredAt.desc())]);

export const priceAlerts = pgTable("price_alerts", {
  id: serial("id").primaryKey(),
  symbol: text("symbol").notNull(),
  assetClass: text("asset_class").notNull(), // 'b3' | 'cripto' | 'fii' | 'stocks'
  label: text("label").notNull(),
  coinId: text("coin_id"), // id da CoinGecko (cripto): evita pegar outra moeda com o mesmo símbolo
  // 'above' | 'below' (preço fixo, dispara 1x) · 'rise_pct' | 'drop_pct' (variação
  // no dia em %, repete 1x por dia) · 'step' (a cada X de movimento a partir de refPrice)
  direction: text("direction").notNull(),
  targetPrice: real("target_price").notNull(),
  refPrice: real("ref_price"),
  active: text("active").notNull().default("true"),
  triggeredAt: timestamp("triggered_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Cache dos dados de derivativos (Binance Futures) — a Vercel bloqueia esse
// fetch quando feito de dentro da própria infra (serverless-to-serverless
// ou até direto, aparentemente bloqueio de IP da Binance pro range da
// Vercel). Um job externo (GitHub Actions, fora da rede da Vercel) busca o
// dado já validado como funcionando e grava aqui; a página só lê daqui.
export const derivativesCache = pgTable("derivatives_cache", {
  id: serial("id").primaryKey(),
  data: jsonb("data").notNull(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Posições fechadas — guarda a tese original (copiada de portfolio_holdings
// no momento do fechamento) junto do resultado real, pra comparar depois se
// a tese bateu ou não.
export const portfolioClosedPositions = pgTable("portfolio_closed_positions", {
  id: serial("id").primaryKey(),
  symbol: text("symbol").notNull(),
  assetClass: text("asset_class").notNull(),
  label: text("label").notNull(),
  quantity: real("quantity").notNull(),
  avgPrice: real("avg_price").notNull(),
  sellPrice: real("sell_price").notNull(),
  notes: text("notes"),
  openedAt: timestamp("opened_at").notNull(),
  closedAt: timestamp("closed_at").notNull().defaultNow(),
});

export const forexBrokerEntries = pgTable("forex_broker_entries", {
  id: serial("id").primaryKey(),
  broker: text("broker").notNull(),
  balanceUsd: real("balance_usd").notNull(),
  depositUsd: real("deposit_usd").notNull().default(0),
  withdrawalUsd: real("withdrawal_usd").notNull().default(0),
  recordedAt: date("recorded_at").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Taxa de juros de cada banco central do G8. Atualizada pelo cron a partir do
// calendário econômico; 'estimado' = consenso de reunião que já passou (o feed
// não traz o resultado oficial), 'confirmado' = taxa vigente antes da próxima reunião.
export const forexPolicyRates = pgTable("forex_policy_rates", {
  currency: text("currency").primaryKey(),
  rate: doublePrecision("rate").notNull(),
  status: text("status").notNull(), // 'confirmado' | 'estimado' | 'manual'
  source: text("source").notNull(),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const forexIdeaTracker = pgTable(
  "forex_idea_tracker",
  {
    id: serial("id").primaryKey(),
    pair: text("pair").notNull(),
    symbol: text("symbol").notNull(),
    direction: text("direction").notNull(), // 'alta' | 'queda'
    conviction: text("conviction").notNull(),
    kind: text("kind").notNull(), // 'carry' | 'neutro'
    entry: doublePrecision("entry").notNull(),
    stop: doublePrecision("stop").notNull(),
    target: doublePrecision("target").notNull(),
    status: text("status").notNull().default("aberta"), // 'aberta' | 'alvo' | 'stop' | 'expirada'
    exitPrice: doublePrecision("exit_price"),
    resultR: doublePrecision("result_r"),
    openedAt: timestamp("opened_at", { withTimezone: true }).notNull().defaultNow(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("forex_idea_tracker_open_idx").on(table.pair, table.direction).where(sql`status = 'aberta'`),
  ]
);

export const portfolioHoldings = pgTable("portfolio_holdings", {
  id: serial("id").primaryKey(),
  symbol: text("symbol").notNull(),
  assetClass: text("asset_class").notNull(), // 'b3' | 'cripto' | 'fii' | 'stocks'
  label: text("label").notNull(),
  quantity: real("quantity").notNull(),
  avgPrice: real("avg_price").notNull(),
  // Tese de investimento — por que comprou, o que espera. Histórico de decisão
  // pra revisar acerto/erro depois, prática comum em mesa institucional.
  notes: text("notes"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});
