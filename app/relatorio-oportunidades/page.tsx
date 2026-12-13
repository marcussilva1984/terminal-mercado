import { redirect } from "next/navigation";

// Juntado ao Relatório Diário (/relatorio) — mantém o link antigo funcionando.
export default function RelatorioOportunidadesPage() {
  redirect("/relatorio");
}
