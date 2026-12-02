"use client";

import { useId, useRef, useState } from "react";
import { CircleAlert, MailCheck, Send } from "lucide-react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useT } from "@/providers/i18n-provider";
import { cn } from "@/lib/utils";
import { useResendWelcomeEmail, type ResendWelcomeOutcome } from "../hooks/use-subscriptions";
import { resendBlocker, type ResendBlocker } from "../lib/resend-eligibility";
import type { SubscriptionDetail } from "../types";

type Translate = ReturnType<typeof useT>;

function blockerText(blocker: ResendBlocker, t: Translate) {
  switch (blocker) {
    case "not-paid":
      return t("Sin pago confirmado no se solicita el correo de acceso.");
    case "not-active":
      return t("Solo una membresía activa puede recibir un enlace de acceso nuevo.");
    case "account-linked":
      return t("La cuenta ya está vinculada: el miembro entra con su contraseña o puede restablecerla.");
    case "send-in-progress":
      return t("Hay un envío en cola o un reintento programado. Espera su resultado antes de reenviar.");
  }
}

function outcomeText(outcome: Exclude<ResendWelcomeOutcome, { kind: "queued" }>, t: Translate) {
  switch (outcome.kind) {
    case "not-eligible":
      return t("No se puede reenviar ahora: hay un envío pendiente, una activación en curso o la membresía ya no es elegible.");
    case "unavailable":
      return t("El servicio de correo no está disponible en este momento. No se puso nada en cola; intenta más tarde.");
    case "not-found":
      return t("Esta suscripción ya no existe.");
    case "forbidden":
      return t("No tienes permiso para reenviar el correo de bienvenida.");
    case "rate-limited":
      return t("Demasiados intentos seguidos. Espera un momento antes de volver a intentarlo.");
    case "failed":
      return t("No se pudo reenviar el correo. Intenta de nuevo.");
  }
}

/**
 * Acción de recuperación: reencola el correo de bienvenida al destinatario guardado
 * para que el miembro reciba un enlace de acceso nuevo. Confirmación explícita,
 * un solo envío a la vez y resultado anunciado sin afirmar entrega.
 */
export function ResendWelcomeEmail({
  detail,
  paymentId,
  onSettled,
}: {
  detail: SubscriptionDetail;
  /** GUID interno: solo para la ruta de Auth, nunca se muestra. */
  paymentId: string;
  onSettled: () => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const resultRef = useRef<HTMLDivElement>(null);
  const hintId = useId();
  const { pending, outcome, resend } = useResendWelcomeEmail(paymentId, onSettled);
  const recipient = detail.subscription.email;
  const blocker = resendBlocker(detail);

  const confirm = async () => {
    const result = await resend(recipient);
    if (!result) return;
    setOpen(false);
  };

  return (
    <div className="flex flex-col gap-3 border-t border-border px-5 py-4">
      <dl className="flex min-w-0 flex-col gap-1">
        <dt className="text-[10.5px] font-semibold tracking-wide text-muted-foreground uppercase">
          {t("Destinatario guardado")}
        </dt>
        <dd className="min-w-0 text-[13px] font-medium [overflow-wrap:anywhere]">{recipient}</dd>
      </dl>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={blocker !== null || pending}
          aria-describedby={hintId}
          onClick={() => setOpen(true)}
        >
          {pending ? <Spinner data-icon="inline-start" /> : <Send data-icon="inline-start" aria-hidden="true" />}
          {pending ? t("Reenviando…") : t("Reenviar correo de bienvenida")}
        </Button>
      </div>
      <p id={hintId} className="text-[13px] text-muted-foreground">
        {blocker
          ? blockerText(blocker, t)
          : t("Envía un enlace de acceso nuevo al correo guardado en el pago. El destinatario no se puede cambiar.")}
      </p>

      {/* Regiones vivas siempre presentes en el árbol de accesibilidad (sin display:none) para que
          el resultado se anuncie aunque el diálogo ya se haya cerrado. Vacías no ocupan espacio. */}
      <div ref={resultRef} tabIndex={-1} className="-mt-3 flex flex-col outline-none has-[p]:mt-0">
        <div role="status">
          {outcome?.kind === "queued" && (
            <p className="flex items-start gap-2 rounded-xl bg-success-soft p-3 text-[13px] text-success-soft-foreground">
              <MailCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <span>
                {t("Correo de bienvenida en cola para {email}. En cola no significa entregado: revisa el estado SMTP en esta traza.", {
                  email: outcome.recipient,
                })}
              </span>
            </p>
          )}
        </div>
        <div role="alert">
          {outcome && outcome.kind !== "queued" && (
            <p
              className={cn(
                "flex items-start gap-2 rounded-xl p-3 text-[13px]",
                outcome.kind === "not-eligible" || outcome.kind === "rate-limited"
                  ? "bg-warning-soft text-warning-soft-foreground"
                  : "bg-destructive-soft text-destructive",
              )}
            >
              <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <span>{outcomeText(outcome, t)}</span>
            </p>
          )}
        </div>
      </div>

      <AlertDialog
        open={open}
        onOpenChange={(next) => {
          // Mientras Auth responde el diálogo no se cierra: el operador ve el progreso.
          if (!pending) setOpen(next);
        }}
      >
        <AlertDialogContent finalFocus={outcome ? resultRef : true}>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("¿Reenviar el correo de bienvenida?")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("Se pondrá en cola un correo con un enlace de acceso nuevo para {email}. El destinatario es el guardado en el pago y no se puede cambiar.", {
                email: recipient,
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>{t("Cancelar")}</AlertDialogCancel>
            <Button type="button" onClick={confirm} disabled={pending} aria-busy={pending || undefined}>
              {pending ? <Spinner data-icon="inline-start" /> : <Send data-icon="inline-start" aria-hidden="true" />}
              {pending ? t("Reenviando…") : t("Reenviar correo")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
