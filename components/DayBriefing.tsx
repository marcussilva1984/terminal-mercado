import { Panel } from "@/components/Panel";
import { getDayBriefing, type BriefGroup, type BriefItem } from "@/lib/dayBriefing";

const GROUPS: { id: BriefGroup; label: string }[] = [
  { id: "acoes", label: "Ações B3" },
  { id: "fii", label: "FIIs" },
  { id: "stocks", label: "Stocks EUA" },
  { id: "cripto", label: "Cripto" },
  { id: "macro", label: "Macro" },
];
const VISIBLE = 7;
const TONE = { up: "border-up/40 text-up", down: "border-down/40 text-down", neutral: "border-border text-text-muted" };

function Row({ item }: { item: BriefItem }) {
  const external = item.href?.startsWith("http");
  return (
    <li className="flex items-start gap-2 py-1 text-sm">
      <span className={`mt-0.5 shrink-0 rounded border px-1.5 text-[11px] leading-4 ${TONE[item.tone]}`}>{item.tag}</span>
      <span className="min-w-0 break-words text-text-muted">
        {item.symbol && (
          <>
            {item.mine && item.group !== "macro" && <span className="text-gold-bright" title="Na sua watchlist">★ </span>}
            <a
              href={item.href}
              {...(external ? { target: "_blank", rel: "noreferrer" } : {})}
              className="font-semibold text-text hover:text-gold-bright hover:underline"
            >
              {item.symbol}
            </a>{" "}
          </>
        )}
        {item.text}
      </span>
    </li>
  );
}

function Groups({ items, empty }: { items: BriefItem[]; empty: string }) {
  const filled = GROUPS.map((g) => ({ ...g, rows: items.filter((i) => i.group === g.id) })).filter((g) => g.rows.length > 0);
  if (filled.length === 0) return <p className="text-sm text-text-muted">{empty}</p>;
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

export async function DayBriefing() {
  const b = await getDayBriefing().catch((e) => {
    console.error("briefing:", e);
    return null;
  });
  if (!b) return <p className="text-sm text-down">Não consegui montar o briefing agora.</p>;
  const now = new Date().toISOString();

  return (
    <>
      <Panel title={`Fique atento hoje — ${dayLabel(b.today)}`} updatedAt={now} accent="amber">
        {!b.marketOpenToday && (
          <p className="mb-3 text-sm text-text-muted">B3 sem pregão hoje. Cripto segue negociando 24h.</p>
        )}
        <Groups items={b.hoje} empty="Nada relevante encontrado para hoje." />
      </Panel>
      <Panel title={`Último pregão — ${dayLabel(b.lastSession)}`} updatedAt={now} accent="purple">
        <Groups items={b.ultimo} empty="Nenhum movimento forte no último pregão." />
      </Panel>
      <Panel title={`De olho no próximo pregão — ${dayLabel(b.nextSession)}`} updatedAt={now} accent="cyan">
        <Groups items={b.proximo} empty="Nada marcado até o próximo pregão." />
      </Panel>
      <Panel title="Depois disso — próximos 8 dias" updatedAt={now}>
        <Groups items={b.semana} empty="Nada marcado para os dias seguintes." />
        <p className="mt-3 text-xs text-text-muted">
          ★ = está na sua watchlist (com prioridade e piso de variação menor). Quedas e altas fortes olham o
          mercado: B3 a partir de 5%, FII 2%, EUA 7%, cripto 10% em 24h. Proventos: Investidor10. Unlocks: DefiLlama,
          cerca de 60 das 250 maiores moedas, só liberações de uma vez, a partir de US$ 1 mi. Resultados: datas previstas do Yahoo para a sua lista e
          grandes empresas; podem mudar, e várias empresas da B3 não têm data lá. O calendário econômico cobre só a
          semana corrente. Antes da abertura e em dias sem pregão, as variações da bolsa são do último pregão.
        </p>
        {b.falhas.length > 0 && <p className="mt-2 text-xs text-down">Sem resposta agora: {b.falhas.join(", ")}.</p>}
      </Panel>
    </>
  );
}
