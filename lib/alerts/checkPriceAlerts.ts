import { logAlert } from "@/lib/db/alertRepo";
import { getActivePriceAlerts, markPriceAlertTriggered } from "@/lib/db/portfolioRepo";
import { getCurrentPrice } from "@/lib/priceLookup";
import { formatPrice } from "@/lib/format";
import { sendTelegramMessage, hasTelegramConfig, escapeHtml } from "@/lib/sources/telegram";

// Alertas de preço da carteira (kill switch: dispara 1x, depois desativa).
// Usado pelo cron frequente (/api/cron/price-alerts, a cada 5 min) e pelo
// check-alerts diário como rede de segurança.
export async function checkPriceAlerts(): Promise<string[]> {
  const sent: string[] = [];
  const priceAlerts = await getActivePriceAlerts();
  for (const alert of priceAlerts) {
    const current = await getCurrentPrice(alert.symbol, alert.assetClass).catch(() => null);
    if (!current) continue;

    const crossed =
      alert.direction === "above" ? current.price >= alert.targetPrice : current.price <= alert.targetPrice;
    if (!crossed) continue;

    const verb = alert.direction === "above" ? "atingiu ou passou de" : "caiu para ou abaixo de";
    const label = `Alerta de preço: ${alert.label} (${alert.symbol}) ${verb} ${formatPrice(alert.targetPrice, current.currency)} — agora em ${formatPrice(current.price, current.currency)}.`;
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
