"use client";

import { Burbuja } from "@/components/brand/burbuja";
import { useT } from "@/providers/i18n-provider";
import { cn } from "@/lib/utils";

/**
 * Marca de acceso: Burbuja estática, nombre «Vita by Antares» (sin traducir) y
 * descriptor localizado («Agentic Wellness IA» / «Agentic Wellness AI»).
 */
export function BrandLockup({ className }: { className?: string }) {
  const t = useT();
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <Burbuja className="[--burbuja-size:2.25rem]" />
      <span className="flex flex-col leading-tight">
        <span className="font-heading text-[15px] font-bold tracking-tight text-aw-ink">
          {t("Vita by Antares")}
        </span>
        <span className="text-[11px] font-medium text-aw-muted">
          {t("Agentic Wellness IA")}
        </span>
      </span>
    </div>
  );
}
