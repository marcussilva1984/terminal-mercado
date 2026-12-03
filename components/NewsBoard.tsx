"use client";

import { useState } from "react";
import { NewsFeed } from "@/components/NewsFeed";
import type { NewsItem } from "@/lib/types";

const CATEGORIES: { value: string; label: string }[] = [
  { value: "all", label: "Todas" },
  { value: "b3", label: "B3 / Brasil" },
  { value: "cripto", label: "Cripto" },
  { value: "internacional", label: "Internacional (mercado)" },
  { value: "forex", label: "Forex" },
  { value: "fii", label: "FII" },
  { value: "geral", label: "Geral (mundo)" },
];

const PERIODS: { value: number | null; label: string }[] = [
  { value: 24, label: "1 dia" },
  { value: 24 * 7, label: "1 semana" },
  { value: null, label: "1 mês" },
];

export function NewsBoard({
  items,
  now,
  watchlistSymbols,
}: {
  items: (NewsItem & { category: string })[];
  now: string;
  watchlistSymbols?: string[];
}) {
  const [selected, setSelected] = useState("all");
  const [periodHours, setPeriodHours] = useState<number | null>(24);

  const nowMs = new Date(now).getTime();

  const filtered = items.filter((i) => {
    const categoryOk = selected === "all" || i.category === selected;
    if (!categoryOk) return false;
    if (periodHours === null) return true;
    const diff = nowMs - new Date(i.publishedAt).getTime();
    return diff <= periodHours * 3_600_000;
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((c) => (
            <button
              key={c.value}
              onClick={() => setSelected(c.value)}
              className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                selected === c.value
                  ? "border-gold bg-gold/10 text-gold-bright"
                  : "border-border text-text-muted hover:text-text"
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
        <div className="flex gap-1">
          {PERIODS.map((p) => (
            <button
              key={p.label}
              onClick={() => setPeriodHours(p.value)}
              className={`rounded border px-2.5 py-1 text-xs transition-colors ${
                periodHours === p.value
                  ? "border-gold/60 bg-gold/10 text-gold-bright"
                  : "border-border text-text-muted hover:text-text"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>
      <NewsFeed items={filtered} now={now} watchlistSymbols={watchlistSymbols} />
    </div>
  );
}
