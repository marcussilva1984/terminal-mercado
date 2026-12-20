"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const SUB_TABS = [
  { href: "/forex", label: "Análise" },
  { href: "/forex/ideias", label: "Ideias Forex" },
  { href: "/forex/carteira", label: "Carteira Forex" },
];

export function ForexSubNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Seções do Forex" className="flex flex-wrap gap-1">
      {SUB_TABS.map((tab) => {
        const active = pathname === tab.href;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={`rounded border px-3 py-1.5 text-sm transition-colors ${
              active ? "border-gold bg-gold/10 text-gold-bright" : "border-border text-text-muted hover:text-text"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
