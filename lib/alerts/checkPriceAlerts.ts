import { logAlert } from "@/lib/db/alertRepo";
import { getActivePriceAlerts, markPriceAlertTriggered, setPriceAlertRef } from "@/lib/db/portfolioRepo";
import { getCurrentPrice } from "@/lib/priceLookup";
import { formatPrice } from "@/lib/format";
import { notify } from "@/lib/telegramNotify";
import { sendTelegramMessage, hasTelegramConfig, escapeHtml } from "@/lib/sources/telegram";

// Alertas de preço. Usado pelo cron frequente (/api/cron/price-alerts, a cada
// 5 min) e pelo check-alerts diário como rede de segurança.
//  - above/below: preço fixo, dispara 1x e desativa.
//  - rise_pct/drop_pct: variação do dia (cripto: 24h) >= X%, avisa no máx. 1x por dia, segue ativo.
//  - step: a cada X de movimento (pra cima ou pra baixo) desde o último aviso, segue ativo.
export async function checkPriceAlerts(): Promise<string[]> {
  const sent: string[] = [];
  const priceAlerts = await getActivePriceAlerts();
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

  for (const alert of priceAlerts) {
    const current = await getCurrentPrice(alert.symbol, alert.assetClass, alert.coinId).catch(() => null);
    if (!current) continue;
    const price = formatPrice(current.price, current.currency);
    const name = `${alert.label} (${alert.symbol})`;

    if (alert.direction === "rise_pct" || alert.direction === "drop_pct") {
      const up = alert.direction === "rise_pct";
      const hit = up ? current.changePct >= alert.targetPrice : current.changePct <= -alert.targetPrice;
      if (!hit) continue;
      const window = alert.assetClass === "cripto" ? "em 24h" : "no dia";
      const label = `Alerta de variação: ${name} ${up ? "subiu" : "caiu"} ${Math.abs(current.changePct).toFixed(2)}% ${window} (seu gatilho: ${alert.targetPrice}%) — agora em ${price}.`;
      if (await notify(`price-pct:${alert.id}:${today}`, label, "preco", 24)) sent.push(label);
      continue;
    }

    if (alert.direction === "step") {
      const ref = alert.refPrice;
      if (ref == null) {
        await setPriceAlertRef(alert.id, current.price);
        continue;
      }
      const steps = Math.trunc((current.price - ref) / alert.targetPrice);
      if (steps === 0) continue;
      const newRef = ref + steps * alert.targetPrice;
      const label = `Alerta a cada ${formatPrice(alert.targetPrice, current.currency)}: ${name} ${steps > 0 ? "subiu" : "caiu"} de ${formatPrice(ref, current.currency)} para ${price}.`;
      // Só anda a referência se o aviso saiu; se o Telegram falhar, tenta de novo na próxima rodada.
      if (await notify(`price-step:${alert.id}:${newRef}`, label, "preco", 1)) {
        sent.push(label);
        await setPriceAlertRef(alert.id, newRef);
      }
      continue;
    }

    const crossed =
      alert.direction === "above" ? current.price >= alert.targetPrice : current.price <= alert.targetPrice;
    if (!crossed) continue;

    const verb = alert.direction === "above" ? "atingiu ou passou de" : "caiu para ou abaixo de";
    const label = `Alerta de preço: ${name} ${verb} ${formatPrice(alert.targetPrice, current.currency)} — agora em ${price}.`;
    await markPriceAlertTriggered(alert.id);
    await logAlert(`price:${alert.id}`, label, "preco");
    if (hasTelegramConfig()) {
      await sendTelegramMessage(`📡 <b>Terminal de Mercado</b>\n${escapeHtml(label)}`).catch((e) =>
        console.error("Falha ao enviar alerta de preço pro Telegram:", e, label)
      );
    }
    sent.push(label);
  }
  return sent;
}
