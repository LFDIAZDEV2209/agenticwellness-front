"use client";

import { useT } from "@/providers/i18n-provider";
import type { SafeResponseVerdict } from "../policy/response-check";
import { ToneBadge, type Tone } from "./governance-states";

export function formatDateTime(value: string, lang: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(lang === "en" ? "en-US" : "es-CO", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

const statusMap: Record<string, { tone: Tone; label: string }> = {
  completado: { tone: "success", label: "Completada" },
  error: { tone: "danger", label: "Error" },
  ejecutando: { tone: "info", label: "En curso" },
  rejected: { tone: "warning", label: "Rechazada por seguridad" },
  rechazado: { tone: "warning", label: "Rechazada por seguridad" },
  desconocido: { tone: "neutral", label: "Desconocido" },
};

export function ExecutionStatusBadge({ status }: { status: string }) {
  const t = useT();
  const config = statusMap[status] ?? {
    tone: "neutral" as Tone,
    label: status,
  };
  return (
    <ToneBadge tone={config.tone}>
      {statusMap[status] ? t(config.label) : config.label}
    </ToneBadge>
  );
}

const verdictMap: Record<SafeResponseVerdict, { tone: Tone; label: string }> = {
  pass: { tone: "info", label: "Sin señales detectadas" },
  review: { tone: "warning", label: "Requiere revisión humana" },
  fail: { tone: "danger", label: "Señal de tema prohibido" },
};

export function VerdictBadge({ verdict }: { verdict: SafeResponseVerdict }) {
  const t = useT();
  return (
    <ToneBadge tone={verdictMap[verdict].tone}>
      {t(verdictMap[verdict].label)}
    </ToneBadge>
  );
}
