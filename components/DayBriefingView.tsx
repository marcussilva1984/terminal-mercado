"use client";

import { useEffect, useState } from "react";
import { Panel } from "@/components/Panel";
import type { BriefGroup, BriefItem, DayBriefing } from "@/lib/dayBriefing";

const GROUPS: { id: BriefGroup; label: string }[] = [
  { id: "acoes", label: "Ações B3" },
  { id: "fii", label: "FIIs" },
  { id: "stocks", label: "Stocks EUA" },
  { id: "cripto", label: "Cripto" },
  { id: "macro", label: "Macro" },
];
const VISIBLE = 7;
const STORAGE_KEY = "briefing-so-minha-lista";
const TONE = { up: "border-up/40 text-up", down: "border-down/40 text-down", neutral: "border-border text-text-muted" };

function linkProps(href?: string) {
  return href?.startsWith("http") ? { href, target: "_blank", rel: "noreferrer" } : { href };
}

function Row({ item }: { item: BriefItem }) {
  return (
    <li className="flex items-start gap-2 py-1 text-sm">
      <span className={`mt-0.5 shrink-0 rounded border px-1.5 text-[11px] leading-4 ${TONE[item.tone]}`}>{item.tag}</span>
      <span className="min-w-0 break-words text-text-muted">
        {item.symbol && (
          <>
            {item.mine && item.group !== "macro" && <span className="text-gold-bright" title="Na sua watchlist">★ </span>}
            <a {...linkProps(item.href)} className="font-semibold text-text hover:text-gold-bright hover:underline">
              {item.symbol}
            </a>{" "}
          </>
        )}
        {item.text}
        {item.reason && (
          <a {...linkProps(item.reason.href)} className="block text-xs hover:text-gold-bright hover:underline">
            ↳ possível motivo: {item.reason.text}
          </a>
        )}
      </span>
    </li>
  );
}

function Groups({ items, onlyMine, empty }: { items: BriefItem[]; onlyMine: boolean; empty: string }) {
  // Macro vale pra todo mundo: o filtro só esconde ativos.
  const shown = onlyMine ? items.filter((i) => i.mine || i.group === "macro") : items;
  const filled = GROUPS.map((g) => ({ ...g, rows: shown.filter((i) => i.group === g.id) })).filter((g) => g.rows.length > 0);
  if (filled.length === 0) return <p className="text-sm text-text-muted">{onlyMine ? "Nada da sua lista aqui." : empty}</p>;
  return (
    <div className="grid grid-cols-1 gap-x-6 gap-y-4 md:grid-cols-2 xl:grid-cols-3">
      {filled.map((g) => (
        <div key={g.id} className="min-w-0">
          <h3 className="mb-1 border-b border-border pb-1 text-xs font-semibold uppercase tracking-wide text-gold-bright">
            {g.label} <span className="text-text-muted">({g.rows.length})</span>
          </h3>
          <ul>
            {g.rows.slice(0, VISIBLE).map((item, i) => (
              <Row key={i} item={item} />
            ))}
          </ul>
          {g.rows.length > VISIBLE && (
            <details>
              <summary className="cursor-pointer py-1 text-xs text-gold-bright">ver mais {g.rows.length - VISIBLE}</summary>
              <ul>
                {g.rows.slice(VISIBLE).map((item, i) => (
                  <Row key={i} item={item} />
                ))}
              </ul>
            </details>
          )}
        </div>
      ))}
    </div>
  );
}

function dayLabel(iso: string): string {
  return new Date(iso + "T12:00:00Z").toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit", timeZone: "UTC" });
}

export function DayBriefingView({ b, now }: { b: DayBriefing; now: string }) {
  const [onlyMine, setOnlyMine] = useState(false);
  useEffect(() => {
    try {
      // Só dá pra ler a escolha salva depois que a página chega ao navegador.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setOnlyMine(localStorage.getItem(STORAGE_KEY) === "1");
    } catch {}
  }, []);
  const toggle = () => {
    const next = !onlyMine;
    setOnlyMine(next);
    try {
      localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
    } catch {}
  };

  return (
    <>
      <div>
        <button
          onClick={toggle}
          aria-pressed={onlyMine}
          className={`rounded border px-3 py-1.5 text-sm ${
            onlyMine ? "border-gold bg-gold/20 text-gold-bright" : "border-gold/40 bg-panel-alt text-gold-bright hover:bg-panel"
          }`}
        >
          {onlyMine ? "★ Só minha lista — mostrar tudo" : "★ Ver só minha lista"}
        </button>
      </div>
      <Panel title={`Fique atento hoje — ${dayLabel(b.today)}`} updatedAt={now} accent="amber">
        {!b.marketOpenToday && (
          <p className="mb-3 text-sm text-text-muted">B3 sem pregão hoje. Cripto segue negociando 24h.</p>
        )}
        <Groups items={b.hoje} onlyMine={onlyMine} empty="Nada relevante encontrado para hoje." />
      </Panel>
      <Panel title={`Último pregão — ${dayLabel(b.lastSession)}`} updatedAt={now} accent="purple">
        <Groups items={b.ultimo} onlyMine={onlyMine} empty="Nenhum movimento forte no último pregão." />
      </Panel>
      <Panel title={`De olho no próximo pregão — ${dayLabel(b.nextSession)}`} updatedAt={now} accent="cyan">
        <Groups items={b.proximo} onlyMine={onlyMine} empty="Nada marcado até o próximo pregão." />
      </Panel>
      <Panel title="Depois disso — próximos 8 dias" updatedAt={now}>
        <Groups items={b.semana} onlyMine={onlyMine} empty="Nada marcado para os dias seguintes." />
        <p className="mt-3 text-xs text-text-muted">
          ★ = está na sua watchlist (com prioridade e piso de variação menor). Quedas e altas fortes olham o mercado:
          B3 a partir de 5%, FII 2%, EUA 7%, cripto 10% em 24h. &quot;Possível motivo&quot; é a manchete ou o fato
          relevante do período que cita o ativo: é uma pista, não prova de causa. Proventos: Investidor10. Unlocks:
          DefiLlama, cerca de 60 das 250 maiores moedas, só liberações de uma vez, a partir de US$ 1 mi. Balanços:
          Yahoo, para a sua lista e grandes empresas; as datas futuras são previstas e várias empresas da B3 não têm
          data lá. O calendário econômico cobre só a semana corrente. Antes da abertura e em dias sem pregão, as
          variações da bolsa são do último pregão.
        </p>
        {b.falhas.length > 0 && <p className="mt-2 text-xs text-down">Sem resposta agora: {b.falhas.join(", ")}.</p>}
      </Panel>
    </>
  );
}
