import type { FedSpeakerEvent, FedStance } from "@/lib/sources/fedCalendar";

const STANCE_STYLE: Record<FedStance, string> = {
  hawkish: "border-red-500/50 text-red-400",
  dovish: "border-emerald-500/50 text-emerald-400",
  neutro: "border-border text-text-muted",
  "sem classificação": "border-border text-text-muted",
};

const STANCE_LABEL: Record<FedStance, string> = {
  hawkish: "Hawkish (juros altos)",
  dovish: "Dovish (cortar juros)",
  neutro: "Neutro",
  "sem classificação": "",
};

export function FedAgenda({ events }: { events: FedSpeakerEvent[] | null }) {
  if (events === null) return <p className="text-sm text-text-muted">Agenda do Fed indisponível agora.</p>;
  if (events.length === 0) return <p className="text-sm text-text-muted">Nenhuma fala do Fed marcada nos próximos 14 dias.</p>;
  const fmt = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  return (
    <div className="flex flex-col gap-2">
      {events.map((e, i) => (
        <div key={i} className="flex flex-wrap items-start justify-between gap-2 border-b border-border/50 pb-2 last:border-0">
          <div className="min-w-0">
            <div className="text-sm text-text">
              <span className="text-gold-bright">{fmt.format(new Date(e.whenISO))}</span> · {e.kind}
              {e.speaker !== "FOMC" && (
                <>
                  {" "}— <b>{e.speaker}</b> <span className="text-xs text-text-muted">({e.role})</span>
                </>
              )}
            </div>
            {(e.topic || e.location) && (
              <div className="text-xs text-text-muted">{[e.topic, e.location].filter(Boolean).join(" · ")}</div>
            )}
          </div>
          {STANCE_LABEL[e.stance] && (
            <span className={`shrink-0 rounded border px-2 py-0.5 text-xs ${STANCE_STYLE[e.stance]}`}>
              {STANCE_LABEL[e.stance]}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
