import type { FedSpeakerEvent, FedStance } from "@/lib/sources/fedCalendar";
import type { SpeakerTone, Tone } from "@/lib/sources/fedSpeechTone";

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

const TONE_STYLE: Record<Tone, string> = {
  hawkish: STANCE_STYLE.hawkish,
  dovish: STANCE_STYLE.dovish,
  neutro: STANCE_STYLE.neutro,
  "sem leitura": STANCE_STYLE.neutro,
};

const TONE_LABEL: Record<Tone, string> = {
  hawkish: "Hawkish",
  dovish: "Dovish",
  neutro: "Neutro",
  "sem leitura": "Sem leitura",
};

function toneFor(speaker: string, tones: SpeakerTone[] | null): SpeakerTone | undefined {
  if (!tones) return undefined;
  return tones.find((t) => t.tone !== "sem leitura" && speaker.includes(t.speaker));
}

export function FedAgenda({ events, tones }: { events: FedSpeakerEvent[] | null; tones: SpeakerTone[] | null }) {
  if (events === null) return <p className="text-sm text-text-muted">Agenda do Fed indisponível agora.</p>;
  const fmt = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const day = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });
  const readTones = (tones ?? []).filter((t) => t.speeches.length > 0);

  return (
    <div className="flex flex-col gap-4">
      {events.length === 0 ? (
        <p className="text-sm text-text-muted">Nenhuma fala do Fed marcada nos próximos 14 dias.</p>
      ) : (
        <div className="flex flex-col gap-2">
          {events.map((e, i) => {
            const read = toneFor(e.speaker, tones);
            return (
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
                {read ? (
                  <span
                    className={`shrink-0 rounded border px-2 py-0.5 text-xs ${TONE_STYLE[read.tone]}`}
                    title={`Leitura das últimas ${read.speeches.length} falas sobre economia`}
                  >
                    Últimas falas: {TONE_LABEL[read.tone]}
                  </span>
                ) : (
                  STANCE_LABEL[e.stance] && (
                    <span className={`shrink-0 rounded border px-2 py-0.5 text-xs ${STANCE_STYLE[e.stance]}`} title="Reputação histórica, sem fala recente lida">
                      {STANCE_LABEL[e.stance]} (histórico)
                    </span>
                  )
                )}
              </div>
            );
          })}
        </div>
      )}

      {readTones.length > 0 && (
        <div>
          <h3 className="mb-2 text-sm font-semibold text-text">Tom das últimas falas (leitura do texto)</h3>
          <div className="flex flex-col gap-3">
            {readTones.map((t) => (
              <div key={t.speaker} className="border-b border-border/50 pb-2 last:border-0">
                <div className="flex items-center justify-between gap-2">
                  <b className="text-sm text-text">{t.speaker}</b>
                  <span className={`rounded border px-2 py-0.5 text-xs ${TONE_STYLE[t.tone]}`}>{TONE_LABEL[t.tone]}</span>
                </div>
                <ul className="mt-1 flex flex-col gap-0.5">
                  {t.speeches.map((s) => (
                    <li key={s.url} className="text-xs text-text-muted">
                      {day.format(new Date(s.dateISO))} ·{" "}
                      <a href={s.url} target="_blank" rel="noreferrer" className="text-gold-bright hover:underline">
                        {s.title}
                      </a>{" "}
                      — {TONE_LABEL[s.tone]} ({s.hawk} sinais de juros altos, {s.dove} de cortes)
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
