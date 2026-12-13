import { NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/cronAuth";
import { getBaseUrl } from "@/lib/baseUrl";
import { notify } from "@/lib/telegramNotify";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Abre as abas principais a cada 30 min (via pg_cron). Se alguma der erro ou
// demorar mais de 20s, avisa no Telegram (no máx. 1 aviso por aba a cada 3h).
const PAGES: [string, string][] = [
  ["/", "Resumo do Dia"],
  ["/noticias", "Oportunidades"],
  ["/acoes", "Ações"],
  ["/cripto", "Cripto"],
  ["/stocks", "Stocks"],
  ["/macro", "Macro"],
  ["/forex", "Forex"],
  ["/forex/ideias", "Ideias Forex"],
  ["/fii", "FII"],
  ["/alertas", "Alertas"],
  ["/watchlist", "Watchlist"],
];
const LIMIT_MS = 20_000;

export async function GET(request: Request) {
  if (!(await isCronAuthorized(request))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const base = getBaseUrl();
  const results = await Promise.all(
    PAGES.map(async ([path, name]) => {
      const t0 = Date.now();
      try {
        const res = await fetch(base + path, { cache: "no-store", signal: AbortSignal.timeout(LIMIT_MS) });
        await res.arrayBuffer();
        return { path, name, ok: res.ok, status: res.status, ms: Date.now() - t0 };
      } catch {
        return { path, name, ok: false, status: 0, ms: Date.now() - t0 };
      }
    })
  );

  const failed = results.filter((r) => !r.ok);
  for (const f of failed) {
    const why = f.status === 0 ? `não respondeu em ${LIMIT_MS / 1000}s` : `deu erro ${f.status}`;
    await notify(`health:${f.path}`, `⚠️ Site com problema: a aba ${f.name} ${why}.`, "noticia", 3).catch(() => false);
  }
  return NextResponse.json({ ok: failed.length === 0, results });
}
