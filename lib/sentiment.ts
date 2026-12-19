// Classificação por palavras-chave (heurística simples, não é IA/NLP) pra
// priorizar manchetes em 3 níveis — alta (crise/choque real), média (movimento
// forte mas rotineiro) e baixa (o resto). Cobre termos em PT e EN já que os
// feeds misturam os dois.
const HIGH_PATTERN =
  /crash|collapse|colaps[ao]|quebr[ao]u?|calote|default|falência|bankrupt|fraude|fraud|\bhack(s|ed|er|ers|eado|eada)?\b|invasão|invaded|breach|guerra|\bwars?\b|\bataque|attack|sanç(ão|ões)|sanction|rebaixamento|downgrade|recessão|recession|crise|crisis|pânico|panic|desaba|despenca|desabou|despencou|tomba|afunda|plunge|plummet|\btank(s|ed)?\b|bear market|liquidação forçada|liquidated|bank run|corrida bancária|insolvência|insolvent/i;

const MEDIUM_PATTERN =
  /recorde histórico|all-time high|\bath\b|maior alta|maior queda|dispara|disparou|surge[ds]?|soar(s|ed)?|skyrocket|rali histórico|bull run|lucro recorde|salto histórico|recuperação recorde/i;

export type NewsPriority = "alta" | "media" | "baixa";

export function getNewsPriority(title: string): NewsPriority {
  if (HIGH_PATTERN.test(title)) return "alta";
  if (MEDIUM_PATTERN.test(title)) return "media";
  return "baixa";
}

// Manchete do topo: só serve se falar de algo que mexe com preço.
const MARKET_PATTERN =
  /\b(bolsas?|ibovespa|b3|mercados?|juros|selic|copom|infla[cç][aã]o|d[oó]lar|petr[oó]leo|ouro|a[cç][oõ]es|bitcoin|btc|ether(eum)?|cripto\w*|crypto\w*|stablecoins?|fed|fomc|bce|ecb|boj|banco central|central banks?|stocks?|shares|equit(y|ies)|markets?|wall street|s&p|nasdaq|dow|futures|oil|crude|gold|inflation|rates?|yields?|bonds?|treasur(y|ies)|tariffs?|tarifas?|bank(s|ing)?|bancos?|etfs?|yen|euro|currency|earnings|nvidia|opec|opep)\b/i;

export function pickHeadline<T extends { title: string; publishedAt: string }>(news: T[], now = Date.now(), maxHours = 12): T | null {
  const recent = news.filter((n) => {
    const age = now - Date.parse(n.publishedAt);
    return age >= -600_000 && age <= maxHours * 3_600_000 && MARKET_PATTERN.test(n.title);
  });
  return recent.find((n) => getNewsPriority(n.title) === "alta") ?? recent.find((n) => getNewsPriority(n.title) === "media") ?? null;
}
