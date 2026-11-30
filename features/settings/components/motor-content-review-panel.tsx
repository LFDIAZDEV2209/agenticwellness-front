"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ArrowLeft, ArrowRight, ChevronDown, ClipboardCheck, ClipboardList, Dumbbell, FileText, Leaf, PenLine, SlidersHorizontal } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/providers/i18n-provider";
import { ApiError } from "@/lib/api/http";
import { motorContentLabels, readMotorBundle, readMotorDrafts, mutateMotorDraft, type MotorDraft } from "../services/motor-content-review-service";
import { parameterDiff, readParameterVersion, type MotorParameterDifference } from "../services/motor-parameter-history-service";
import { MotorContentPreview } from "./motor-content-preview";
import { MotorContentDraftForm } from "./motor-content-draft-form";

const states = { pending: "Pendiente", approved: "Aprobado", expired: "Vencido", revoked: "Revocado" } as const;

const contentIcons = {
  parameters: SlidersHorizontal, "food-catalog": Leaf, "exercise-catalog": Dumbbell, "legal-notices": FileText,
};
const statusTone = {
  pending: "bg-amber-100 text-amber-950 dark:bg-amber-950 dark:text-amber-200",
  approved: "bg-emerald-100 text-emerald-950 dark:bg-emerald-950 dark:text-emerald-200",
  expired: "bg-muted text-muted-foreground",
  revoked: "bg-destructive/10 text-destructive",
};

function DraftStatus({ draft }: { draft: MotorDraft }) {
  const { t } = useI18n();
  return <span className={cn("inline-flex w-fit items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium", statusTone[draft.status])}>
    <span aria-hidden className="size-1.5 rounded-full bg-current opacity-70" />
    {t(states[draft.status])}
  </span>;
}

export function MotorContentReviewPanel({ publish, sign, userId, onChange, renderDiff }: {
  publish: boolean;
  sign: boolean;
  userId?: string;
  onChange: () => void;
  renderDiff: (diff: MotorParameterDifference[], version: number) => React.ReactNode;
}) {
  const heading = useId();
  const inboxTitle = useId();
  const detailId = useId();
  const detailRef = useRef<HTMLElement>(null);
  const selectedButton = useRef<HTMLButtonElement>(null);
  const { t } = useI18n();
  const [drafts, setDrafts] = useState<MotorDraft[] | "disabled" | "error">();
  const [activeId, setActiveId] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const [mutating, setMutating] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void readMotorDrafts(controller.signal).then(
      rows => { if (!controller.signal.aborted) setDrafts(rows); },
      (error: unknown) => {
        if (!controller.signal.aborted) setDrafts(error instanceof ApiError && error.status === 404 ? "disabled" : "error");
      },
    );
    return () => controller.abort();
  }, [attempt]);
  if (drafts === "disabled") return null;
  const rows = Array.isArray(drafts) ? drafts : [];
  const active = rows.find(row => row.id === activeId);
  const ordered = [...rows].sort((a, b) => Number(b.status === "pending") - Number(a.status === "pending"));
  const pending = rows.filter(row => row.status === "pending").length;

  function selectDraft(id: string) {
    setActiveId(id);
    requestAnimationFrame(() => {
      const detail = detailRef.current;
      if (!detail) return;
      const isInView = detail.getBoundingClientRect().top < window.innerHeight - 100;
      detail.focus({ preventScroll: isInView });
    });
  }

  return <section aria-labelledby={heading} className="min-w-0">
    <h2 id={heading} className="sr-only">{t("Revisión profesional de parámetros")}</h2>
    {drafts === undefined ? <Skeleton role="status" aria-label={t("Cargando revisiones de parámetros")} className="h-52 rounded-2xl" />
      : drafts === "error" ? <div className="space-y-3 rounded-2xl border bg-card p-5">
        <p role="alert">{t("No se pudieron consultar las revisiones profesionales.")}</p>
        <Button type="button" variant="outline" onClick={() => { setDrafts(undefined); setAttempt(value => value + 1); }}>{t("Reintentar")}</Button>
      </div> : <div className="grid min-w-0 gap-4 @container/review">
        {publish && <MotorContentDraftForm onCreated={draft => {
          setDrafts(rows => Array.isArray(rows) ? [draft, ...rows] : rows);
          selectDraft(draft.id);
        }} />}
        <div className="grid min-w-0 items-start gap-4 @[700px]/review:grid-cols-[minmax(14rem,0.34fr)_minmax(0,1fr)] @[940px]/review:gap-6">
          <div role="group" aria-labelledby={inboxTitle} className="min-w-0 overflow-hidden rounded-2xl border bg-card shadow-xs">
            <header className="border-b px-4 py-4 sm:px-5">
              <h3 id={inboxTitle} className="flex items-center gap-2 font-heading text-sm font-semibold">
                <ClipboardList aria-hidden className="size-4 text-muted-foreground" /> {t("Bandeja de revisión")}
              </h3>
              <p className="mt-1.5 text-xs text-muted-foreground">
                {pending === 1 ? t("1 borrador pendiente") : t("{count} borradores pendientes", { count: String(pending) })}
              </p>
            </header>
            {ordered.length === 0 ? <p className="p-5 text-sm text-muted-foreground">{t("No hay borradores para revisar.")}</p>
              : <ul className="max-h-110 space-y-1 overflow-auto p-2">
                {ordered.map(draft => {
                  const selected = active?.id === draft.id;
                  const kind = draft.contentKind ?? "parameters";
                  const Icon = contentIcons[kind];
                  return <li key={draft.id}>
                    <button ref={selected ? selectedButton : undefined} type="button" aria-pressed={selected} aria-controls={detailId} disabled={mutating}
                      onClick={() => selectDraft(draft.id)}
                      className={cn("flex min-h-18 w-full min-w-0 items-start gap-2.5 rounded-xl border border-transparent px-2.5 py-2.5 text-left hover:bg-muted/70 focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-70",
                        selected && "border-primary/30 bg-primary/8 hover:bg-primary/10")}>
                      <span className={cn("mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground", selected && "bg-primary/12 text-foreground")}>
                        <Icon aria-hidden className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold leading-tight wrap-anywhere">{t(motorContentLabels[kind])}</span>
                        <span className="mt-1 block line-clamp-2 text-xs leading-snug text-muted-foreground wrap-anywhere">{draft.reason}</span>
                        <span className="mt-2 flex flex-wrap items-center gap-1.5"><DraftStatus draft={draft} />
                          {draft.publishedVersion !== null && <span className="text-xs text-muted-foreground">{t("Versión {version}", { version: String(draft.publishedVersion) })}</span>}
                        </span>
                      </span>
                    </button>
                  </li>;
                })}
              </ul>}
          </div>
          <article id={detailId} ref={detailRef} tabIndex={-1} className="min-w-0 scroll-mt-4 rounded-2xl border bg-card shadow-xs focus-visible:outline-2 focus-visible:outline-ring">
            {active ? <>
              <div className="border-b px-4 py-1 @[700px]/review:hidden">
                <Button type="button" variant="ghost" disabled={mutating} onClick={() => selectedButton.current?.focus()} className="min-h-11 px-0 text-muted-foreground">
                  <ArrowLeft aria-hidden /> {t("Volver a la bandeja")}
                </Button>
              </div>
              <DraftDetails key={active.id} draft={active} publish={publish} sign={sign} userId={userId}
              renderDiff={renderDiff} onBusy={setMutating} onUpdated={updated => {
                setDrafts(rows => Array.isArray(rows) ? rows.map(row => row.id === updated.id ? updated : row) : rows);
                onChange();
              }} /></> : <div className="grid min-h-62 place-content-center justify-items-start px-6 py-8 sm:px-10">
                <span className="mb-4 grid size-11 place-items-center rounded-xl bg-primary/8 text-foreground">
                  <ClipboardCheck aria-hidden className="size-5" />
                </span>
                <h3 className="font-heading text-lg font-semibold">{t("Selecciona un borrador")}</h3>
                <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">{t("Abre un borrador de la bandeja para ver su contenido, sus cambios y el estado de la revisión.")}</p>
              </div>}
          </article>
        </div>
      </div>}
  </section>;
}

function DraftDetails({ draft, publish, sign, userId, onUpdated, onBusy, renderDiff }: {
  draft: MotorDraft;
  publish: boolean;
  sign: boolean;
  userId?: string;
  onUpdated: (row: MotorDraft) => void;
  onBusy: (busy: boolean) => void;
  renderDiff: (diff: MotorParameterDifference[], version: number) => React.ReactNode;
}) {
  const { lang, t } = useI18n();
  const approvalHeading = useId();
  const approvalHelp = useId();
  const receipt = useRef<HTMLElement>(null);
  const [diff, setDiff] = useState<MotorParameterDifference[] | "error">();
  const [until, setUntil] = useState("");
  const [notes, setNotes] = useState("");
  const [revocationReason, setRevocationReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"action" | "approval-authorization">();
  const running = useRef<AbortController>(null);
  useEffect(() => () => running.current?.abort(), []);
  useEffect(() => {
    const controller = new AbortController();
    const kind = draft.contentKind ?? "parameters";
    const base = kind === "parameters" ? readParameterVersion(draft.baseVersion, controller.signal).then(row => row.parameters)
      : readMotorBundle(kind, controller.signal, draft.baseVersion).then(row => row.content);
    void base.then(
      value => { if (!controller.signal.aborted) setDiff(parameterDiff(value, draft.parameters)); },
      () => { if (!controller.signal.aborted) setDiff("error"); },
    );
    return () => controller.abort();
  }, [draft.baseVersion, draft.contentKind, draft.parameters]);
  const action = async (operation: "publish" | "approve" | "revoke", input: Record<string, string> = {}) => {
    if (running.current) return;
    const controller = new AbortController();
    running.current = controller;
    setBusy(true);
    onBusy(true);
    setError(undefined);
    try {
      const updated = await mutateMotorDraft(draft.id, operation, input, controller.signal);
      if (!controller.signal.aborted) {
        onUpdated(updated);
        if (operation === "approve") requestAnimationFrame(() => receipt.current?.focus());
      }
    } catch (failure) {
      if (!controller.signal.aborted)
        setError(operation === "approve" && failure instanceof ApiError && failure.status === 403 ? "approval-authorization" : "action");
    } finally {
      running.current = null;
      if (!controller.signal.aborted) {
        setBusy(false);
        onBusy(false);
      }
    }
  };
  const time = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" });
  const formatTime = (value: string) => time.format(new Date(value));
  const approval = draft.approval;
  const pendingSignature = sign && draft.status === "pending";
  const canSign = pendingSignature && draft.mayApprove === true && draft.createdBy !== userId;
  const canRevoke = approval && !draft.revocation && (publish || approval.reviewerId === userId);
  const kind = draft.contentKind ?? "parameters";
  const Icon = contentIcons[kind];
  return <div aria-busy={busy}>
    <header className="border-b px-4 py-5 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          <Icon aria-hidden className="size-4" /> {t("Expediente de revisión")}
        </span>
        <DraftStatus draft={draft} />
      </div>
      <h3 className="mt-2 font-heading text-xl font-semibold tracking-tight sm:text-2xl">{t(motorContentLabels[kind])}</h3>
      <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground wrap-anywhere">
        {t("Motivo del borrador")} · {draft.reason}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">{t("Versión base {version}", { version: String(draft.baseVersion) })}</p>
    </header>
    <div className="min-w-0 space-y-5 px-4 py-5 sm:px-6">
      <MotorContentPreview draft={draft} />
      <div>
        <h4 className="mb-2 font-heading text-sm font-semibold">{t("Comparación con la versión base")}</h4>
        <div className="min-w-0 rounded-xl border bg-muted/35 p-3 text-sm">
          {diff === undefined ? <p role="status">{t("Cargando revisiones de parámetros")}</p>
            : diff === "error" ? <p role="alert">{t("No se pudieron comparar estas versiones.")}</p>
            : diff.length === 0 && kind !== "parameters" ? <p role="status" className="text-muted-foreground">{t("El contenido no cambió respecto a la versión base.")}</p>
            : renderDiff(diff, draft.baseVersion)}
        </div>
      </div>
      <details className="group rounded-xl border">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring">
          {t("Ver datos de auditoría")} <ChevronDown aria-hidden className="size-4 text-muted-foreground group-open:rotate-180" />
        </summary>
        <div className="space-y-3 border-t p-3 text-xs">
          <div className="space-y-1">
            <p className="font-medium">{t("Huella del contenido")}</p>
            <code className="block text-muted-foreground wrap-anywhere">{draft.hash}</code>
          </div>
          <details className="rounded-lg border bg-background">
            <summary className="min-h-11 cursor-pointer px-3 py-3 font-medium">{t("Ver contenido exacto (JSON)")}</summary>
            <pre tabIndex={0} className="max-h-72 overflow-auto border-t p-3 whitespace-pre-wrap wrap-anywhere">{JSON.stringify(draft.parameters, null, 2)}</pre>
          </details>
        </div>
      </details>
    </div>

    {(pendingSignature || approval || publish || error) && <div className="space-y-4 rounded-b-2xl border-t bg-muted/30 px-4 py-5 sm:px-6">
      {approval && <section ref={receipt} tabIndex={-1} aria-labelledby={approvalHeading} className="scroll-mt-4 rounded-xl border bg-card p-4 focus-visible:outline-2 focus-visible:outline-ring">
        <h4 id={approvalHeading} className="flex items-center gap-2 font-heading text-base font-semibold">
          <ClipboardCheck aria-hidden className="size-4 text-muted-foreground" /> {t("Aprobación registrada")}
        </h4>
        <p role="status" className="mt-1.5 text-sm text-muted-foreground">
          {draft.publishedVersion === null ? t("Esta revisión no se ha publicado.") : t("Publicada como versión {version}", { version: String(draft.publishedVersion) })}
        </p>
        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
          <div><dt className="text-xs text-muted-foreground">{t("Fecha de aprobación")}</dt><dd>{formatTime(approval.approvedAt)}</dd></div>
          <div><dt className="text-xs text-muted-foreground">{t("Válido hasta")}</dt><dd>{formatTime(approval.validUntil)}</dd></div>
          <div><dt className="text-xs text-muted-foreground">{t("Número de licencia")}</dt><dd className="wrap-anywhere">{approval.licenseNumber}</dd></div>
          <div><dt className="text-xs text-muted-foreground">{t("Revisor (ID)")}</dt><dd className="wrap-anywhere">{approval.reviewerId}</dd></div>
          {approval.notes && <div className="sm:col-span-2"><dt className="text-xs text-muted-foreground">{t("Notas de revisión")}</dt><dd className="whitespace-pre-wrap wrap-anywhere">{approval.notes}</dd></div>}
        </dl>
      </section>}
      {draft.revocation && <p className="text-sm wrap-anywhere">{t("Revocado")} · {formatTime(draft.revocation.revokedAt)} · {draft.revocation.revokedBy} · {draft.revocation.reason}</p>}
      {pendingSignature && !canSign && <p className="text-sm text-muted-foreground">
        {draft.createdBy === userId ? t("No puedes firmar un borrador que creaste.") : t("No tienes autorización vigente para firmar este borrador.")}
      </p>}
      {canSign && <form aria-labelledby={approvalHeading} aria-describedby={approvalHelp} className="grid gap-4" onSubmit={event => {
        event.preventDefault();
        if (!until || Number.isNaN(Date.parse(until))) return;
        void action("approve", { hash: draft.hash, validUntil: new Date(until).toISOString(), notes });
      }}>
        <div>
          <h4 id={approvalHeading} className="flex items-center gap-2 font-heading text-base font-semibold">
            <PenLine aria-hidden className="size-4" /> {t("Firma profesional")}
          </h4>
          <p id={approvalHelp} className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
            {t("La aprobación se registra para este borrador exacto. Un administrador autorizado debe publicarlo por separado.")}
          </p>
        </div>
        <div className="grid min-w-0 gap-3 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)]">
          <label className="grid min-w-0 content-start gap-1.5 text-sm font-medium">{t("Válido hasta")}
            <Input type="datetime-local" name="validUntil" required value={until} className="min-h-11 min-w-0 bg-card" onChange={event => setUntil(event.target.value)} />
          </label>
          <label className="grid min-w-0 content-start gap-1.5 text-sm font-medium">{t("Notas de revisión")}
            <Textarea name="notes" rows={2} className="min-h-11" maxLength={1000} value={notes} onChange={event => setNotes(event.target.value)} />
          </label>
        </div>
        <Button type="submit" disabled={busy || !Array.isArray(diff)} className="min-h-11 justify-self-start">
          {t("Aprobar revisión")} <ArrowRight aria-hidden />
        </Button>
      </form>}
      {publish && draft.publishedVersion === null && <Button type="button" className="min-h-11"
        disabled={busy || draft.status !== "approved" || approval?.reviewerId === userId || !Array.isArray(diff)} onClick={() => void action("publish")}>
        {t("Publicar revisión")}
      </Button>}
      {canRevoke && <details className="rounded-xl border bg-card">
        <summary className="min-h-11 cursor-pointer rounded-xl px-3 py-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring">{t("Opciones de revocación")}</summary>
        <form className="grid gap-3 border-t p-3" onSubmit={event => {
          event.preventDefault();
          if (revocationReason.trim()) void action("revoke", { reason: revocationReason });
        }}>
          <label className="grid max-w-md gap-1.5 text-sm font-medium">{t("Motivo de revocación")}
            <Input value={revocationReason} required maxLength={500} onChange={event => setRevocationReason(event.target.value)} />
          </label>
          <Button type="submit" variant="destructive" disabled={busy || !revocationReason.trim()} className="min-h-11 justify-self-start">{t("Revocar aprobación")}</Button>
        </form>
      </details>}
      {error && <p role="alert" className="text-sm text-destructive">
        {error === "approval-authorization" ? t("No se pudo firmar. Verifica tu autorización para el área y la fecha de vencimiento de tu licencia.")
          : t("No se pudo completar la acción de revisión.")}
      </p>}
    </div>}
  </div>;
}
