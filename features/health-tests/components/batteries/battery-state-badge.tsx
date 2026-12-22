"use client";

import { StatusBadge } from "@/components/feedback/status-badge";
import type { RainbowTone } from "@/lib/ui/rainbow";
import { useT } from "@/providers/i18n-provider";
import type { Battery } from "../../types";

const STATE_STYLE: Record<
  Battery["state"],
  {
    tone: RainbowTone;
    color: { bg: string; text: string; dot: string };
  }
> = {
  activa: {
    tone: "green",
    color: {
      bg: "var(--success-soft)",
      text: "var(--success-soft-foreground)",
      dot: "var(--success)",
    },
  },
  inactiva: {
    tone: "slate",
    color: {
      bg: "var(--muted)",
      text: "var(--muted-foreground)",
      dot: "var(--muted-foreground)",
    },
  },
  borrador: {
    tone: "amber",
    color: {
      bg: "var(--warning-soft)",
      text: "var(--warning-soft-foreground)",
      dot: "var(--warning)",
    },
  },
};

/** Estado de una batería con el mismo badge que usa el resto del módulo. */
export function BatteryStateBadge({ state }: { state: Battery["state"] }) {
  const t = useT();
  const label =
    state === "activa"
      ? t("Activa")
      : state === "inactiva"
        ? t("Inactiva")
        : t("Borrador");
  const { tone, color } = STATE_STYLE[state];
  return <StatusBadge status={label} color={color} tone={tone} />;
}
