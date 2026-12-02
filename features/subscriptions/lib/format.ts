/** Idiomas del ERP (`providers/i18n-provider.tsx`). */
type Lang = "es" | "en";

type Translate = (source: string, params?: Record<string, string>) => string;

/** Auth serializa DateTime UTC; si faltara el designador de zona se asume UTC. */
export function parseUtc(value: string): Date {
  return new Date(/[zZ]|[+-]\d{2}:?\d{2}$/.test(value) ? value : `${value}Z`);
}

const locale = (lang: Lang) => (lang === "en" ? "en-US" : "es-CO");

/** Día UTC: "17 nov 2026" (es) / "Nov 17, 2026" (en). Nunca la zona del navegador. */
export function formatUtcDay(value: string, lang: Lang): string {
  const date = parseUtc(value);
  if (Number.isNaN(date.getTime())) return "—";
  const parts = new Intl.DateTimeFormat(locale(lang), {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).formatToParts(date);
  if (lang === "en") return parts.map((part) => part.value).join("");
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value.replace(/\.$/, "") ?? "";
  return `${get("day")} ${get("month")} ${get("year")}`;
}

/** Día y hora UTC con sufijo explícito: "17 nov 2026, 23:30 UTC". */
export function formatUtcDateTime(value: string, lang: Lang): string {
  const date = parseUtc(value);
  if (Number.isNaN(date.getTime())) return "—";
  const time = new Intl.DateTimeFormat(locale(lang), {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "UTC",
  }).format(date);
  return `${formatUtcDay(value, lang)}, ${time} UTC`;
}

/** Importe en la moneda registrada (centavos). En inglés se usa el código ISO para evitar "$" ambiguo. */
export function formatAmount(amountCents: number, currency: string, lang: Lang): string {
  try {
    return new Intl.NumberFormat(locale(lang), {
      style: "currency",
      currency,
      currencyDisplay: lang === "en" ? "code" : "symbol",
    }).format(amountCents / 100);
  } catch {
    return `${(amountCents / 100).toFixed(2)} ${currency}`;
  }
}

export function planLabel(plan: string, t: Translate): string {
  if (plan === "monthly") return t("Mensual");
  if (plan === "annual") return t("Anual");
  return plan;
}

export function statusLabel(status: string, t: Translate): string {
  switch (status) {
    case "trial":
      return t("En prueba");
    case "active":
      return t("Activa");
    case "expired":
      return t("Vencida");
    case "canceled":
      return t("Cancelada");
    default:
      return status;
  }
}

/** Nunca se afirma entrega en bandeja: SMTP solo informa aceptación del relay. */
export function emailStatusLabel(status: string, t: Translate): string {
  switch (status) {
    case "accepted":
      return t("Aceptado por el servidor SMTP");
    case "pending":
      return t("Envío pendiente");
    case "retrying":
      return t("Reintento programado");
    case "failed":
      return t("Envío fallido");
    case "skipped":
      return t("Envío omitido");
    case "not_requested":
      return t("No solicitado");
    default:
      return t("Entrega no registrada");
  }
}

export function emailStatusExplanation(status: string, t: Translate): string {
  switch (status) {
    case "accepted":
      return t("El relay SMTP aceptó el mensaje para su envío.");
    case "pending":
      return t("El envío está en cola y aún no tiene resultado SMTP.");
    case "retrying":
      return t("El relay no aceptó el último intento; hay un reintento programado.");
    case "failed":
      return t("El relay rechazó el envío y no quedan reintentos.");
    case "skipped":
      return t("El envío se omitió sin contactar el relay SMTP.");
    case "not_requested":
      return t("Sin pago confirmado no se solicita el correo de acceso.");
    default:
      return t("El envío se solicitó antes de registrar resultados SMTP.");
  }
}

export function eventLabel(kind: string, t: Translate): string {
  switch (kind) {
    case "trial_started":
      return t("Prueba iniciada");
    case "payment_confirmed":
      return t("Pago confirmado");
    case "activate":
      return t("Suscripción activada");
    case "renew":
      return t("Suscripción renovada");
    case "expire":
      return t("Suscripción vencida");
    case "cancel":
      return t("Suscripción cancelada");
    case "email_requested":
      return t("Envío de correo solicitado");
    case "smtp_accepted":
      return t("Aceptado por el servidor SMTP");
    case "email_retrying":
      return t("Reintento de envío programado");
    case "email_failed":
      return t("Envío de correo fallido");
    case "email_skipped":
      return t("Envío de correo omitido");
    case "link_redeemed":
      return t("Enlace de acceso canjeado");
    default:
      return t("Evento no reconocido · {kind}", { kind });
  }
}

/**
 * Referencia visible para soporte (`AW-…`). El GUID de pago nunca se muestra como
 * sustituto: si Auth no la envía, la vista lo dice en vez de exponer el identificador interno.
 */
export function supportReferenceOf(item: { supportReference?: string | null } | null | undefined): string | null {
  const reference = item?.supportReference?.trim();
  return reference ? reference : null;
}
