"use client";

import type { ReactNode } from "react";
import { ShieldAlert } from "lucide-react";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/providers/i18n-provider";
import { SubscriptionsSkeleton } from "./subscriptions-list";

export const SUBSCRIPTIONS_PERMISSION = "System.AdminSettings";

/**
 * Auth exige System.AdminSettings en el token (no por clínica): sin él no se
 * consulta. La autorización real la aplica Auth; esto evita llamadas inútiles.
 */
export function SubscriptionsAccess({ children }: { children: ReactNode }) {
  const t = useT();
  const { loading, hasPermission, user } = useAuth();
  if (loading) return <SubscriptionsSkeleton label={t("Cargando suscripciones")} />;
  if (!hasPermission(SUBSCRIPTIONS_PERMISSION))
    return (
      <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border py-16 text-center">
        <div className="flex size-12 items-center justify-center rounded-xl bg-muted">
          <ShieldAlert aria-hidden="true" className="size-6 text-muted-foreground" />
        </div>
        <p className="text-sm font-medium text-foreground">{t("Acceso denegado")}</p>
        <p className="max-w-sm text-[12.5px] text-muted-foreground">
          {t("Consultar suscripciones requiere el permiso System.AdminSettings.")}
        </p>
      </div>
    );
  return <div key={user?.id} className="contents">{children}</div>;
}
