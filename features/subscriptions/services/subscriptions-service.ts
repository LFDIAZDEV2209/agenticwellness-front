import { apiFetch } from "@/lib/api/http";
import { env } from "@/lib/config/env";
import type {
  SubscriptionDetail,
  SubscriptionFilters,
  SubscriptionPage,
  SubscriptionResendResponse,
} from "../types";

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

/**
 * Reencola el correo de bienvenida al destinatario guardado en el recibo.
 * No envía cuerpo: el operador no puede elegir otro correo. `202` = en cola.
 */
export function resendWelcomeEmail(paymentId: string): Promise<SubscriptionResendResponse> {
  return apiFetch<SubscriptionResendResponse>(`${base()}/${encodeURIComponent(paymentId)}/resend-email`, {
    method: "POST",
  });
}

/**
 * Elimina (borrado lógico en Auth) una suscripción simulada elegible. `204` = eliminada;
 * `404` = inexistente o ya eliminada; `409` = vinculada o canjeada. No toca cuentas de usuario.
 */
export function deleteSubscription(paymentId: string): Promise<void> {
  return apiFetch<void>(`${base()}/${encodeURIComponent(paymentId)}`, { method: "DELETE" });
}

/** Auth enruta el detalle con `{paymentId:guid}`: otra forma nunca existe. */
export function isPaymentReference(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
