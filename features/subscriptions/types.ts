/**
 * Espejo de los DTOs de Auth (#76, KAN-189):
 * `PaidSubscriptionTraceController` / `PaidSubscriptionTraceService`.
 * Lectura pura: no incluye datos de tarjeta, claves ni enlaces de activación.
 */
export type SubscriptionStatus = "trial" | "active" | "expired" | "canceled";
export const SUBSCRIPTION_STATUSES: readonly SubscriptionStatus[] = ["trial", "active", "expired", "canceled"];

/** Auth #76 solo emite `simulated`; `live` queda previsto para el proveedor real. */
export type SubscriptionMode = "simulated" | "live" | (string & {});

/** Resultado del último intento SMTP de la revisión vigente. `accepted` ≠ entregado. */
export type SubscriptionEmailStatus =
  | "not_requested"
  | "pending"
  | "accepted"
  | "retrying"
  | "failed"
  | "skipped"
  | "unknown";

export type SubscriptionEventKind =
  | "trial_started"
  | "payment_confirmed"
  | "activate"
  | "renew"
  | "expire"
  | "cancel"
  | "email_requested"
  | "smtp_accepted"
  | "email_retrying"
  | "email_failed"
  | "email_skipped"
  | "link_redeemed";

export interface SubscriptionItem {
  /** GUID de la referencia de pago. */
  paymentId: string;
  email: string;
  plan: "monthly" | "annual" | (string & {});
  amountCents: number;
  currency: string;
  mode: SubscriptionMode;
  status: SubscriptionStatus;
  /** Fechas UTC ISO-8601. */
  confirmedAt: string;
  expiresAt: string;
  emailStatus: SubscriptionEmailStatus | (string & {});
  /**
   * Referencia legible para soporte (`AW-…`). Es la única referencia visible;
   * `paymentId` queda solo para rutas y llamadas a Auth.
   */
  supportReference?: string | null;
  /** Nombre guardado en el checkout o, si falta, el de la cuenta vinculada. */
  memberName?: string | null;
}

export interface SubscriptionPage {
  items: SubscriptionItem[];
  total: number;
  page: number;
  pageSize: number;
}

export interface SubscriptionEmailTrace {
  status: SubscriptionEmailStatus | (string & {});
  lastRequestedAt: string | null;
  lastAttemptAt: string | null;
  attemptCount: number;
  nextAttemptAt: string | null;
}

export interface SubscriptionEvent {
  kind: SubscriptionEventKind | (string & {});
  occurredAt: string;
  amountCents?: number | null;
}

export interface SubscriptionDetail {
  subscription: SubscriptionItem;
  accountLinked: boolean;
  redeemedAt: string | null;
  email: SubscriptionEmailTrace;
  events: SubscriptionEvent[];
  /**
   * Auth indica si el registro simulado se puede eliminar (sin cuenta vinculada ni enlace canjeado).
   * Opcional: un Auth anterior no lo envía y la UI lo trata como `false`.
   */
  canDelete?: boolean;
}

/** `POST …/{paymentId}/resend-email`: 202 significa en cola, nunca entregado. */
export interface SubscriptionResendResponse {
  status: "queued";
}

/** Filtros del contrato: `from`/`to` son días UTC inclusivos `YYYY-MM-DD`. */
export interface SubscriptionFilters {
  q?: string;
  status?: SubscriptionStatus;
  from?: string;
  to?: string;
}
