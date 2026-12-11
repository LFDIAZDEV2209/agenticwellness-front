"use client";

import { Burbuja } from "@/components/brand/burbuja";
import { useT } from "@/providers/i18n-provider";
import { cn } from "@/lib/utils";

/**
 * Marca de acceso: Burbuja estática y nombre localizado.
 */
export function BrandLockup({ className }: { className?: string }) {
  const t = useT();
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <Burbuja className="[--burbuja-size:2.25rem]" />
      <span className="font-heading text-[15px] font-bold tracking-tight text-aw-ink">
        {t("Agentic Wellness IA")}
      </span>
    </div>
  );
}
