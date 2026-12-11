"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import {
  ArrowLeft,
  BadgeCheck,
  CalendarClock,
  CircleSlash,
  FlaskConical,
  KeyRound,
  Mail,
  MailCheck,
  MailWarning,
  ReceiptText,
  RefreshCcw,
  Send,
  Timer,
  type LucideIcon,
} from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { SectionHeader } from "@/components/layout/section-header";
import { Button } from "@/components/ui/button";
import { useI18n, useT } from "@/providers/i18n-provider";
import { cn } from "@/lib/utils";
import { useSubscriptionDetail } from "../hooks/use-subscriptions";
import {
  emailStatusExplanation,
  eventLabel,
  formatAmount,
  formatUtcDateTime,
  parseUtc,
  planLabel,
  supportReferenceOf,
} from "../lib/format";
import type { SubscriptionDetail as Detail, SubscriptionEvent } from "../types";
import { EmailStatusText, ModeBadge, StatusBadge } from "./subscription-badges";
import { DeleteSimulatedSubscription } from "./delete-simulated-subscription";
import { ResendWelcomeEmail } from "./resend-welcome-email";
import { SubscriptionsSkeleton } from "./subscriptions-list";

function BackLink() {
  const t = useT();
  return (
    <Link
      href="/subscriptions"
      className="inline-flex w-fit items-center gap-1.5 rounded-md text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
    >
      <ArrowLeft aria-hidden="true" className="size-4" />
      {t("Volver a suscripciones")}
    </Link>
  );
}

/** Par etiqueta/valor; dt y dd adyacentes para lectores de pantalla. */
function Field({ label, children, mono, wide }: { label: string; children: ReactNode; mono?: boolean; wide?: boolean }) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", wide && "sm:col-span-2")}>
      <dt className="text-[10.5px] font-semibold tracking-wide text-muted-foreground uppercase">{label}</dt>
      <dd className={cn("min-w-0 text-[13px] font-medium [overflow-wrap:anywhere]", mono && "font-mono text-[12px]")}>
        {children}
      </dd>
    </div>
  );
}

/** Aviso visible del modo: lo simulado nunca puede leerse como cobro. */
function ModeNotice({ mode }: { mode: string }) {
  const t = useT();
  if (mode === "simulated")
    return (
      <div
        role="note"
        className="flex items-start gap-3 rounded-2xl border border-dashed border-warning bg-warning-soft p-4 text-warning-soft-foreground"
      >
        <FlaskConical aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
        <div className="flex flex-col gap-0.5 text-sm">
          <p className="font-semibold">{t("Pago simulado")}</p>
          <p>{t("Esta suscripción proviene del checkout de prueba. No se realizó ningún cobro ni intervino un proveedor de pago.")}</p>
        </div>
      </div>
    );
  if (mode === "live")
    return (
      <div role="note" className="flex items-start gap-3 rounded-2xl border border-primary/30 bg-primary-soft p-4">
        <BadgeCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
        <div className="flex flex-col gap-0.5 text-sm">
          <p className="font-semibold">{t("Proveedor de pago real")}</p>
          <p className="text-muted-foreground">{t("Consulta el historial para ver si hubo un cobro.")}</p>
        </div>
      </div>
    );
  return null;
}

const eventIcon: Record<string, LucideIcon> = {
  trial_started: Timer,
  payment_confirmed: ReceiptText,
  activate: BadgeCheck,
  renew: RefreshCcw,
  expire: CalendarClock,
  cancel: CircleSlash,
  email_requested: Send,
  smtp_accepted: MailCheck,
  email_retrying: MailWarning,
  email_failed: MailWarning,
  email_skipped: Mail,
  link_redeemed: KeyRound,
};
const eventTone: Record<string, string> = {
  payment_confirmed: "bg-success-soft text-success-soft-foreground",
  activate: "bg-success-soft text-success-soft-foreground",
  renew: "bg-success-soft text-success-soft-foreground",
  expire: "bg-warning-soft text-warning-soft-foreground",
  cancel: "bg-destructive-soft text-destructive",
  email_retrying: "bg-warning-soft text-warning-soft-foreground",
  email_failed: "bg-destructive-soft text-destructive",
  smtp_accepted: "bg-info-soft text-info-soft-foreground",
  link_redeemed: "bg-primary-soft text-primary",
};

/** Orden cronológico estable: los empates conservan el orden recibido de Auth. */
function chronological(events: SubscriptionEvent[]) {
  return events
    .map((event, index) => ({ event, index, time: parseUtc(event.occurredAt).getTime() }))
    .sort((a, b) => a.time - b.time || a.index - b.index)
    .map(({ event }) => event);
}

function Timeline({ detail }: { detail: Detail }) {
  const t = useT();
  const { lang } = useI18n();
  const events = chronological(detail.events);
  return (
    <section aria-label={t("Ciclo de vida")} className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card">
      <SectionHeader
        title={t("Ciclo de vida")}
        description={t("Eventos registrados de membresía y correo, en orden cronológico (UTC).")}
        icon={CalendarClock}
        variant="surface"
      />
      {events.length === 0 ? (
        <p className="px-5 pb-5 text-sm text-muted-foreground">{t("No hay eventos registrados.")}</p>
      ) : (
        <ol aria-label={t("Línea de tiempo")} className="relative flex flex-col px-5 pb-5">
          {events.map((event, index) => {
            const Icon = eventIcon[event.kind] ?? CalendarClock;
            const last = index === events.length - 1;
            return (
              <li key={`${event.kind}-${event.occurredAt}-${index}`} className="relative flex gap-3 pb-4 last:pb-0">
                {!last && <span aria-hidden="true" className="absolute top-8 bottom-0 left-[15px] w-px bg-border" />}
                <span
                  aria-hidden="true"
                  className={cn(
                    "relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full",
                    eventTone[event.kind] ?? "bg-muted text-muted-foreground",
                  )}
                >
                  <Icon className="size-4" />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5 pt-1">
                  <p className="text-sm font-medium">
                    {eventLabel(event.kind, t)}
                    {typeof event.amountCents === "number" && (
                      <span className="ml-2 font-normal text-muted-foreground tabular-nums">
                        · {formatAmount(event.amountCents, detail.subscription.currency, lang)}
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    <time dateTime={event.occurredAt}>{formatUtcDateTime(event.occurredAt, lang)}</time>
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

function DetailBody({ detail, onRefresh }: { detail: Detail; onRefresh: () => void }) {
  const t = useT();
  const { lang } = useI18n();
  const { subscription, email } = detail;
  const events = detail.events ?? [];
  const trialWithoutPayment = (subscription.status === "trial" || events.some(event => event.kind === "trial_started"))
    && !events.some(event => ["payment_confirmed", "activate", "renew"].includes(event.kind));
  const dateOrDash = (value: string | null) => (value ? formatUtcDateTime(value, lang) : "—");
  const supportReference = supportReferenceOf(subscription);
  const memberName = subscription.memberName?.trim();
  return (
    <>
      <ModeNotice mode={subscription.mode} />
      <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <section
            aria-label={t("Resumen de la suscripción")}
            className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card"
          >
            <SectionHeader title={t("Resumen de la suscripción")} icon={ReceiptText} variant="surface" />
            <div className="flex flex-wrap items-center gap-2 px-5">
              <ModeBadge mode={subscription.mode} />
              <StatusBadge status={subscription.status} />
            </div>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-4 p-5 sm:grid-cols-2">
              <Field label={t("Referencia de soporte")} mono={Boolean(supportReference)} wide>
                {supportReference ?? (
                  <span className="font-normal text-muted-foreground">{t("Sin referencia de soporte registrada")}</span>
                )}
              </Field>
              {memberName && <Field label={t("Miembro")} wide>{memberName}</Field>}
              <Field label={t("Correo del pagador")} wide>{subscription.email}</Field>
              <Field label={t("Plan")}>{planLabel(subscription.plan, t)}</Field>
              <Field label={trialWithoutPayment ? t("Precio del plan") : t("Importe")}>
                <span className="tabular-nums">{formatAmount(subscription.amountCents, subscription.currency, lang)}</span>
              </Field>
              <Field label={trialWithoutPayment ? t("Inicio de la prueba") : t("Confirmado")}>
                {formatUtcDateTime(subscription.confirmedAt, lang)}
              </Field>
              {trialWithoutPayment && <Field label={t("Pago")}>{t("Sin cobro registrado")}</Field>}
              <Field label={subscription.status === "trial" || subscription.status === "active" ? t("Vence") : t("Acceso hasta")}>
                {formatUtcDateTime(subscription.expiresAt, lang)}
              </Field>
              <Field label={t("Cuenta vinculada")}>{detail.accountLinked ? t("Sí") : t("No")}</Field>
              <Field label={t("Enlace canjeado")}>
                {detail.redeemedAt ? formatUtcDateTime(detail.redeemedAt, lang) : t("Sin canjear")}
              </Field>
            </dl>
          </section>

          <section aria-label={t("Correo de acceso")} className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card">
            <SectionHeader title={t("Correo de acceso")} icon={Mail} variant="surface" />
            <div className="flex flex-col gap-2 px-5">
              <EmailStatusText status={email.status} className="text-sm" />
              <p className="text-[13px] text-muted-foreground">{emailStatusExplanation(email.status, t)}</p>
              <p className="text-[13px] font-medium">{t("La entrega en la bandeja del destinatario no se registra.")}</p>
            </div>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-4 p-5 sm:grid-cols-2">
              <Field label={t("Última solicitud")}>{dateOrDash(email.lastRequestedAt)}</Field>
              <Field label={t("Último intento SMTP")}>{dateOrDash(email.lastAttemptAt)}</Field>
              <Field label={t("Intentos")}>{String(email.attemptCount)}</Field>
              <Field label={t("Próximo intento")}>{dateOrDash(email.nextAttemptAt)}</Field>
            </dl>
            <ResendWelcomeEmail detail={detail} paymentId={subscription.paymentId} onSettled={onRefresh} />
          </section>
        </div>
        <Timeline detail={detail} />
      </div>
      <DeleteSimulatedSubscription detail={detail} onSettled={onRefresh} />
    </>
  );
}

export function SubscriptionDetail({ paymentId }: { paymentId: string }) {
  const t = useT();
  const { result, error, loading, retry, refresh } = useSubscriptionDetail(paymentId);
  // El GUID solo enruta: el encabezado usa la referencia de soporte o un título genérico.
  const title = supportReferenceOf(result?.subscription) ?? t("Detalle de suscripción");
  return (
    <>
      <BackLink />
      <PageHeader
        title={title}
        description={t("Pago, correo de acceso y ciclo de vida de la membresía.")}
        icon={ReceiptText}
      />
      {loading ? (
        <SubscriptionsSkeleton label={t("Cargando suscripción")} />
      ) : error === "not-found" ? (
        <div role="status" className="rounded-2xl border border-dashed border-border bg-card p-6 text-sm">
          <p className="font-medium">{t("No encontramos esta suscripción.")}</p>
          <p className="mt-1 text-muted-foreground">{t("Verifica la referencia de pago e intenta buscarla en la lista.")}</p>
        </div>
      ) : error ? (
        <div role="alert" className="flex flex-col items-start gap-3 rounded-2xl border border-border bg-card p-5 text-sm">
          <p>
            {error === "forbidden"
              ? t("No tienes permiso para consultar las suscripciones.")
              : t("No se pudo cargar la suscripción.")}
          </p>
          {error !== "forbidden" && (
            <Button variant="outline" size="sm" onClick={retry}>
              {t("Reintentar")}
            </Button>
          )}
        </div>
      ) : (
        result && <DetailBody detail={result} onRefresh={refresh} />
      )}
    </>
  );
}
