"use client";

import { BadgeCheck, FlaskConical, HelpCircle } from "lucide-react";
import { useT } from "@/providers/i18n-provider";
import { cn } from "@/lib/utils";
import { emailStatusLabel, statusLabel } from "../lib/format";

const pill =
  "inline-flex h-6 w-fit shrink-0 items-center gap-1 rounded-full px-2.5 text-xs font-semibold whitespace-nowrap";

/**
 * Distinción simulada/real: la simulada usa ámbar con borde punteado y un
 * matraz, nunca el verde de "cobro"; el modo real usa el color primario sólido.
 * Un modo desconocido no se presenta como real.
 */
export function ModeBadge({ mode, className }: { mode: string; className?: string }) {
  const t = useT();
  if (mode === "simulated")
    return (
      <span
        data-testid="subscription-mode-simulated"
        className={cn(pill, "border border-dashed border-warning bg-warning-soft text-warning-soft-foreground", className)}
      >
        <FlaskConical aria-hidden="true" className="size-3.5" />
        {t("Simulada")}
      </span>
    );
  if (mode === "live")
    return (
      <span data-testid="subscription-mode-live" className={cn(pill, "bg-primary text-primary-foreground", className)}>
        <BadgeCheck aria-hidden="true" className="size-3.5" />
        {t("Real")}
      </span>
    );
  return (
    <span data-testid="subscription-mode-unknown" className={cn(pill, "border border-border text-muted-foreground", className)}>
      <HelpCircle aria-hidden="true" className="size-3.5" />
      {t("Modo desconocido")}
    </span>
  );
}

const statusTone: Record<string, string> = {
  active: "bg-success-soft text-success-soft-foreground",
  trial: "bg-info-soft text-info-soft-foreground",
  expired: "bg-warning-soft text-warning-soft-foreground",
  canceled: "bg-destructive-soft text-destructive",
};

export function StatusBadge({ status }: { status: string }) {
  const t = useT();
  return (
    <span className={cn(pill, "font-medium", statusTone[status] ?? "bg-muted text-muted-foreground")}>
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      {statusLabel(status, t)}
    </span>
  );
}

/** "Aceptado" se pinta informativo (azul), no como éxito: no prueba la entrega. */
const emailTone: Record<string, string> = {
  accepted: "bg-info-soft text-info-soft-foreground",
  retrying: "bg-warning-soft text-warning-soft-foreground",
  failed: "bg-destructive-soft text-destructive",
  unknown: "border border-dashed border-border text-muted-foreground",
};

export function EmailStatusText({ status, className }: { status: string; className?: string }) {
  const t = useT();
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center rounded-md px-1.5 py-0.5 text-xs font-medium",
        emailTone[status] ?? "bg-muted text-muted-foreground",
        className,
      )}
    >
      {emailStatusLabel(status, t)}
    </span>
  );
}
