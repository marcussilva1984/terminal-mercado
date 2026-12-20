import type { ReactNode } from "react";
import { ForexSubNav } from "@/components/ForexSubNav";

export default function ForexLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-4">
      <ForexSubNav />
      {children}
    </div>
  );
}
