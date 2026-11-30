import type { Ref } from "react";
import { CircleAlert, ClipboardCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/providers/i18n-provider";
import type { MotorDraft } from "../services/motor-content-review-service";

type Approval = NonNullable<MotorDraft["approval"]>;

export function MotorApprovalReceipt({ draft, approval, headingId, receiptRef }: {
  draft: MotorDraft;
  approval: Approval;
  headingId: string;
  receiptRef: Ref<HTMLElement>;
}) {
  const { lang, t } = useI18n();
  const date = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" });
  const formatTime = (value: string) => date.format(new Date(value));
  const isCurrent = draft.status === "approved";
  const awaitingPublication = isCurrent && draft.publishedVersion === null;
  const status = draft.status === "revoked" ? t("Aprobación revocada")
    : !isCurrent ? t("Aprobación no vigente")
    : awaitingPublication ? t("Pendiente de publicación") : t("Publicación registrada");
  const publication = draft.publishedVersion === null ? null
    : t("Versión publicada {version}", { version: String(draft.publishedVersion) });
  const Icon = isCurrent ? ClipboardCheck : CircleAlert;

  return <section ref={receiptRef} tabIndex={-1} aria-labelledby={headingId}
    className="scroll-mt-4 overflow-hidden rounded-xl border bg-card focus-visible:outline-2 focus-visible:outline-ring">
    <div className={cn("flex items-start gap-3 border-b p-4 sm:p-5",
      isCurrent ? "bg-emerald-50/80 dark:bg-emerald-950/55" : "bg-muted/65")}>
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg",
        isCurrent ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-900 dark:text-emerald-100" : "bg-card text-foreground")}>
        <Icon aria-hidden className="size-5" />
      </span>
      <div className="min-w-0">
        <h4 id={headingId} className="font-heading text-base font-semibold tracking-tight">{t("Aprobación registrada")}</h4>
        <p role="status" className="mt-1 text-sm font-semibold">{status}</p>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          {awaitingPublication
            ? t("Un administrador autorizado debe publicar esta revisión antes de que el contenido cambie en Antares.")
            : isCurrent ? t("Este comprobante registra la publicación y no indica qué versión está mostrando Antares ahora.")
              : t("Esta aprobación ya no autoriza la publicación de este borrador.")}
        </p>
        {publication && <p className="mt-2 text-xs font-medium text-muted-foreground">{publication}</p>}
      </div>
    </div>
    <dl className="grid grid-cols-2 gap-x-3 gap-y-4 p-4 text-sm sm:p-5">
      <div><dt className="text-xs text-muted-foreground">{t("Fecha de aprobación")}</dt>
        <dd><time dateTime={approval.approvedAt}>{formatTime(approval.approvedAt)}</time></dd></div>
      <div><dt className="text-xs text-muted-foreground">{t("Válido hasta")}</dt>
        <dd><time dateTime={approval.validUntil}>{formatTime(approval.validUntil)}</time></dd></div>
      <div><dt className="text-xs text-muted-foreground">{t("Número de licencia")}</dt>
        <dd className="wrap-anywhere">{approval.licenseNumber}</dd></div>
      <div><dt className="text-xs text-muted-foreground">{t("Revisor (ID)")}</dt>
        <dd className="wrap-anywhere">{approval.reviewerId}</dd></div>
      <div className="col-span-2"><dt className="text-xs text-muted-foreground">{t("ID del borrador")}</dt>
        <dd><code className="text-xs wrap-anywhere">{draft.id}</code></dd></div>
      {approval.notes && <div className="col-span-2">
        <dt className="text-xs text-muted-foreground">{t("Notas de revisión")}</dt>
        <dd className="whitespace-pre-wrap wrap-anywhere">{approval.notes}</dd>
      </div>}
      {draft.revocation && <div className="col-span-2 border-t pt-3">
        <dt className="text-xs text-muted-foreground">{t("Motivo de revocación")}</dt>
        <dd className="whitespace-pre-wrap wrap-anywhere">{draft.revocation.reason}</dd>
        <dd className="mt-1 text-xs text-muted-foreground wrap-anywhere">
          <time dateTime={draft.revocation.revokedAt}>{formatTime(draft.revocation.revokedAt)}</time> · {draft.revocation.revokedBy}
        </dd>
      </div>}
    </dl>
  </section>;
}
