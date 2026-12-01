"use client";

import Image from "next/image";
import { useT } from "@/providers/i18n-provider";
import { cn } from "@/lib/utils";

/**
 * Lockup de Agentic Wellness: símbolo canónico + nombre localizado
 * («Agentic Wellness IA» / «Agentic Wellness AI», decisión D3). El símbolo es
 * decorativo (`alt=""`) porque el nombre visible ya lo identifica.
 */
export function BrandLockup({ className }: { className?: string }) {
  const t = useT();
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <Image
        src="/brand/agentic-wellness-symbol.svg"
        alt=""
        width={36}
        height={36}
        priority
        unoptimized
        className="size-9 shrink-0"
      />
      <span className="font-heading text-[15px] font-bold tracking-tight text-aw-ink">
        {t("Agentic Wellness IA")}
      </span>
    </div>
  );
}
