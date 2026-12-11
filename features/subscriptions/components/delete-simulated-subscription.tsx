"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, Info, Trash2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useT } from "@/providers/i18n-provider";
import { cn } from "@/lib/utils";
import { useDeleteSubscription, type DeleteSubscriptionOutcome } from "../hooks/use-subscriptions";
import {
  canDeleteSubscription,
  deleteBlocker,
  rememberDeletedSubscription,
  type DeleteBlocker,
} from "../lib/delete-eligibility";
import { supportReferenceOf } from "../lib/format";
import type { SubscriptionDetail } from "../types";

type Translate = ReturnType<typeof useT>;

function blockerText(blocker: DeleteBlocker, t: Translate) {
  switch (blocker) {
    case "account-linked":
      return t("No se puede eliminar: el pagador ya vinculó una cuenta con esta suscripción.");
    case "link-redeemed":
      return t("No se puede eliminar: el enlace de acceso ya se canjeó.");
    case "not-eligible":
      return t("Auth no permite eliminar esta suscripción simulada.");
  }
}

function outcomeText(kind: Exclude<DeleteSubscriptionOutcome["kind"], "deleted">, t: Translate) {
  switch (kind) {
    case "not-eligible":
      return t("No se eliminó: la suscripción ya tiene una cuenta vinculada o su enlace se canjeó. El detalle se actualizó.");
    case "not-found":
      return t("Esta suscripción ya no existe o ya se eliminó.");
    case "forbidden":
      return t("No tienes permiso para eliminar suscripciones.");
    case "failed":
      return t("No se pudo confirmar la eliminación. Revisa el detalle actualizado e intenta de nuevo.");
  }
}

/**
 * Acción destructiva para registros del checkout de prueba: Auth oculta la suscripción,
 * invalida sus enlaces y la conserva internamente. Nunca toca cuentas de usuario.
 * Solo se ofrece a registros simulados que Auth marca como eliminables (cierre por defecto).
 */
export function DeleteSimulatedSubscription({
  detail,
  onSettled,
}: {
  detail: SubscriptionDetail;
  onSettled: () => void;
}) {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const resultRef = useRef<HTMLDivElement>(null);
  const mounted = useRef(true);
  const titleId = useId();
  const { subscription } = detail;
  const { pending, outcome, remove } = useDeleteSubscription(subscription.paymentId, onSettled);
  const eligible = canDeleteSubscription(detail);
  const blocker = deleteBlocker(detail);
  const reference = supportReferenceOf(subscription);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Sin acción para registros reales, vinculados, canjeados o de un Auth sin `canDelete`;
  // un resultado previo (p. ej. 409 tras revalidar) se sigue mostrando.
  if (!eligible && !blocker && !outcome) return null;

  const confirm = async () => {
    const result = await remove();
    if (!result) return;
    if (result.kind === "deleted") {
      // Si el operador ya salió del detalle no se le arrastra de vuelta a la lista.
      if (!mounted.current) return;
      rememberDeletedSubscription(reference);
      // `replace`: Atrás no regresa al detalle de un registro eliminado.
      router.replace("/subscriptions");
      return;
    }
    setOpen(false);
  };

  const failure = outcome && outcome.kind !== "deleted" ? outcome.kind : null;

  return (
    <section
      aria-labelledby={titleId}
      className="min-w-0 overflow-hidden rounded-2xl border border-destructive/25 bg-card"
    >
      <div className="flex items-start gap-3 px-5 py-4">
        <span
          aria-hidden="true"
          className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-destructive-soft text-destructive"
        >
          <Trash2 className="size-4" />
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id={titleId} className="text-[15px] font-semibold">
            {t("Eliminar suscripción simulada")}
          </h2>
          <p className="text-xs text-muted-foreground">
            {t("Libera el correo de un checkout de prueba que bloquea un nuevo registro.")}
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-3 px-5 pb-5">
        {eligible ? (
          <>
            <ul className="flex flex-col gap-1.5 text-[13px] leading-5 text-muted-foreground">
              <li className="flex gap-2">
                <span aria-hidden="true" className="mt-2 size-1 shrink-0 rounded-full bg-muted-foreground" />
                {t("Se quita de Suscripciones y sus enlaces de acceso dejan de funcionar.")}
              </li>
              <li className="flex gap-2">
                <span aria-hidden="true" className="mt-2 size-1 shrink-0 rounded-full bg-muted-foreground" />
                {t("No elimina ninguna cuenta de usuario.")}
              </li>
              <li className="flex gap-2">
                <span aria-hidden="true" className="mt-2 size-1 shrink-0 rounded-full bg-muted-foreground" />
                {t("Si otro registro usa el mismo correo, puede seguir sin estar disponible.")}
              </li>
            </ul>
            <div>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={pending}
                onClick={() => setOpen(true)}
              >
                {pending ? <Spinner data-icon="inline-start" /> : <Trash2 data-icon="inline-start" aria-hidden="true" />}
                {pending ? t("Eliminando…") : t("Eliminar suscripción simulada")}
              </Button>
            </div>
          </>
        ) : (
          blocker && (
            <p className="flex items-start gap-2 text-[13px] text-muted-foreground">
              <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <span>{blockerText(blocker, t)}</span>
            </p>
          )
        )}

        {/* Región viva siempre presente: el resultado se anuncia aunque el diálogo ya se cerró. */}
        <div ref={resultRef} tabIndex={-1} role="alert" className="flex flex-col outline-none">
          {failure && (
            <p
              className={cn(
                "flex items-start gap-2 rounded-xl p-3 text-[13px]",
                failure === "not-eligible"
                  ? "bg-warning-soft text-warning-soft-foreground"
                  : "bg-destructive-soft text-destructive",
              )}
            >
              <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <span>{outcomeText(failure, t)}</span>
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
        <AlertDialogContent finalFocus={failure ? resultRef : true}>
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-destructive-soft text-destructive">
              <Trash2 />
            </AlertDialogMedia>
            <AlertDialogTitle className="text-balance [overflow-wrap:break-word]">
              {reference
                ? t("¿Eliminar la suscripción simulada {reference}?", { reference })
                : t("¿Eliminar esta suscripción simulada?")}
            </AlertDialogTitle>
            <AlertDialogDescription className="[overflow-wrap:break-word]">
              {t("Se quitará de Suscripciones el registro de prueba de {email}. No hubo cobro: es un pago simulado.", {
                email: subscription.email,
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <ul className="flex flex-col gap-2 rounded-xl border border-border bg-muted/40 p-4 text-[13px] leading-5">
            <li>{t("Sus enlaces de acceso dejarán de funcionar.")}</li>
            <li>{t("No se elimina ninguna cuenta de usuario.")}</li>
            <li>
              {t("No garantiza que {email} quede disponible: si otro registro usa este correo, el checkout puede seguir bloqueándolo.", {
                email: subscription.email,
              })}
            </li>
            <li className="text-muted-foreground">
              {t("Auth conserva el registro internamente para trazabilidad.")}
            </li>
          </ul>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>{t("Cancelar")}</AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              onClick={confirm}
              disabled={pending}
              aria-busy={pending || undefined}
            >
              {pending ? <Spinner data-icon="inline-start" /> : <Trash2 data-icon="inline-start" aria-hidden="true" />}
              {pending ? t("Eliminando…") : t("Eliminar suscripción")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
