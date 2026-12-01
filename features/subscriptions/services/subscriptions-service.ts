import { apiFetch } from "@/lib/api/http";
import { env } from "@/lib/config/env";
import type { SubscriptionDetail, SubscriptionFilters, SubscriptionPage } from "../types";

const base = () => `${env.apiUrl}/api/auth/erp/subscriptions`;

/** Lista paginada de solo lectura (Auth exige audiencia ERP y System.AdminSettings). */
export function fetchSubscriptions(
  page: number,
  pageSize: number,
  filters: SubscriptionFilters,
  signal?: AbortSignal,
): Promise<SubscriptionPage> {
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value);
  }
  return apiFetch<SubscriptionPage>(`${base()}?${params.toString()}`, { signal });
}

export function fetchSubscription(paymentId: string, signal?: AbortSignal): Promise<SubscriptionDetail> {
  return apiFetch<SubscriptionDetail>(`${base()}/${encodeURIComponent(paymentId)}`, { signal });
}

/** Auth enruta el detalle con `{paymentId:guid}`: otra forma nunca existe. */
export function isPaymentReference(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
