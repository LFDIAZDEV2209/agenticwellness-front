import type { SubscriptionDetail } from "../types";

/**
 * Motivo visible por el que no se ofrece el reenvío del correo de bienvenida.
 * Espejo de los predicados de Auth (`PaidActivationService.ResendFromErpAsync` →
 * `QueueResendAsync(requireIdle: true)`) que se pueden leer en la traza:
 * - `MembershipPaid` → el correo de acceso se solicitó alguna vez (`not_requested` = sin pago).
 * - `MembershipState == "active"` y no vencida → `status === "active"`.
 * - `LinkedUserId == null` → `accountLinked === false`.
 * - `NextEmailAttemptAt == null` → no hay envío en cola ni reintento programado.
 * Auth sigue siendo la autoridad: la ventana de 5 s, el lease del worker, la sesión
 * de configuración vigente y la lista de destinatarios permitidos solo se conocen
 * allí y se informan como `409`.
 */
export type ResendBlocker = "not-paid" | "not-active" | "account-linked" | "send-in-progress";

export function resendBlocker(detail: SubscriptionDetail): ResendBlocker | null {
  if (detail.email.status === "not_requested") return "not-paid";
  if (detail.subscription.status !== "active") return "not-active";
  if (detail.accountLinked) return "account-linked";
  if (detail.email.nextAttemptAt) return "send-in-progress";
  return null;
}
