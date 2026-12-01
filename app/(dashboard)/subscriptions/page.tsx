"use client";

import { ReceiptText } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { useT } from "@/providers/i18n-provider";
import { SubscriptionsAccess } from "@/features/subscriptions/components/subscriptions-access";
import { SubscriptionsList } from "@/features/subscriptions/components/subscriptions-list";

/** KAN-189 · Suscripciones pagadas (solo lectura, datos de Auth). */
export default function SubscriptionsPage() {
  const t = useT();
  return (
    <div className="flex min-w-0 flex-col gap-5 p-4 sm:p-6">
      <PageHeader
        title={t("Suscripciones")}
        description={t("Consulta de solo lectura de membresías pagadas y su correo de acceso.")}
        icon={ReceiptText}
      />
      <SubscriptionsAccess>
        <SubscriptionsList />
      </SubscriptionsAccess>
    </div>
  );
}
