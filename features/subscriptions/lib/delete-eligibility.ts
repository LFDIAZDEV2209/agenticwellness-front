import type { SubscriptionDetail } from "../types";

/**
 * Elegibilidad para eliminar una suscripción, con cierre por defecto:
 * solo registros `simulated` que Auth marca con `canDelete === true`
 * (un Auth anterior sin el campo nunca ofrece la acción). Cuenta vinculada
 * o enlace canjeado se revisan también aquí; Auth sigue siendo la autoridad (`409`).
 */
export function canDeleteSubscription(detail: SubscriptionDetail): boolean {
  return (
    detail.subscription.mode === "simulated" &&
    detail.canDelete === true &&
    !detail.accountLinked &&
    !detail.redeemedAt
  );
}

/**
 * Motivo visible cuando Auth declara explícitamente que un registro simulado no se puede
 * eliminar. `null` si no hay nada que explicar (elegible, no simulado o Auth sin el campo).
 */
export type DeleteBlocker = "account-linked" | "link-redeemed" | "not-eligible";

export function deleteBlocker(detail: SubscriptionDetail): DeleteBlocker | null {
  if (detail.subscription.mode !== "simulated" || detail.canDelete === undefined) return null;
  if (canDeleteSubscription(detail)) return null;
  if (detail.accountLinked) return "account-linked";
  if (detail.redeemedAt) return "link-redeemed";
  return "not-eligible";
}

/**
 * Aviso de éxito en la lista, de un solo uso. Solo lo escribe una eliminación confirmada por Auth
 * en esta pestaña: un enlace fabricado nunca muestra un aviso. sessionStorage sobrevive a una
 * navegación completa; la variable en memoria cubre navegadores sin almacenamiento.
 */
const NOTICE_KEY = "aw:subscriptions:deleted";
let memoryNotice: { reference: string | null } | null = null;

export function rememberDeletedSubscription(reference: string | null) {
  memoryNotice = { reference };
  try {
    window.sessionStorage.setItem(NOTICE_KEY, JSON.stringify({ reference }));
  } catch {
    // Sin almacenamiento basta la copia en memoria (navegación del lado del cliente).
  }
}

export function takeDeletedSubscription(): { reference: string | null } | null {
  let notice = memoryNotice;
  memoryNotice = null;
  try {
    const raw = window.sessionStorage.getItem(NOTICE_KEY);
    window.sessionStorage.removeItem(NOTICE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { reference?: unknown };
      notice = { reference: typeof parsed.reference === "string" && parsed.reference.trim() ? parsed.reference.trim() : null };
    }
  } catch {
    // Almacenamiento bloqueado o dañado: se usa la copia en memoria, si existe.
  }
  return notice;
}
