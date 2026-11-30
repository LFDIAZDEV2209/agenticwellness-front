"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/providers/i18n-provider";
import { ApiError } from "@/lib/api/http";
import { motorContentLabels, readMotorBundle, readMotorDrafts, mutateMotorDraft, type MotorDraft } from "../services/motor-content-review-service";
import { parameterDiff, readParameterVersion, type MotorParameterDifference } from "../services/motor-parameter-history-service";
import { MotorContentDraftForm } from "./motor-content-draft-form";

const states = { pending: "Pendiente", approved: "Aprobado", expired: "Vencido", revoked: "Revocado" } as const;

export function MotorContentReviewPanel({ publish, sign, userId, onChange, renderDiff }: {
  publish: boolean;
  sign: boolean;
  userId?: string;
  onChange: () => void;
  renderDiff: (diff: MotorParameterDifference[], version: number) => React.ReactNode;
}) {
  const heading = useId();
  const { t } = useI18n();
  const [drafts, setDrafts] = useState<MotorDraft[] | "disabled" | "error">();
  const [activeId, setActiveId] = useState<string>();
  const [attempt, setAttempt] = useState(0);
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
  if (drafts === "disabled" || drafts === undefined) return null;
  const active = Array.isArray(drafts) ? drafts.find(row => row.id === activeId) : undefined;
  return <section aria-labelledby={heading}>
    <Card>
      <CardHeader><h2 id={heading} className="text-base font-semibold">{t("Revisión profesional de parámetros")}</h2></CardHeader>
      <CardContent className="space-y-4">
        {publish && Array.isArray(drafts) && <MotorContentDraftForm onCreated={draft => {
          setDrafts(rows => Array.isArray(rows) ? [draft, ...rows] : rows);
          setActiveId(draft.id);
        }} />}
        {drafts === "error" ? <div>
          <p role="alert">{t("No se pudieron consultar las revisiones profesionales.")}</p>
          <Button type="button" variant="outline" onClick={() => setAttempt(value => value + 1)}>{t("Reintentar")}</Button>
        </div> : drafts.length === 0 ? <p className="text-muted-foreground">{t("No hay borradores para revisar.")}</p> :
          <ul className="divide-y">{drafts.map(draft => <li key={draft.id}>
            <button type="button" aria-expanded={active?.id === draft.id}
              onClick={() => setActiveId(id => id === draft.id ? undefined : draft.id)}
              className="flex min-h-11 w-full flex-wrap items-center gap-2 rounded-md px-2 py-2 text-left focus-visible:outline-2 focus-visible:outline-ring">
              <span className="wrap-anywhere font-medium">{draft.reason}</span><Badge variant="outline">{t(states[draft.status])}</Badge>
              <span className="text-muted-foreground">{t(motorContentLabels[draft.contentKind ?? "parameters"])}</span>
              {draft.publishedVersion !== null && <span className="text-muted-foreground">{t("Versión {version}", { version: String(draft.publishedVersion) })}</span>}
            </button>
            {active?.id === draft.id && <DraftDetails key={draft.id} draft={draft} publish={publish} sign={sign} userId={userId}
              renderDiff={renderDiff} onUpdated={updated => {
                setDrafts(rows => Array.isArray(rows) ? rows.map(row => row.id === updated.id ? updated : row) : rows);
                onChange();
              }} />}
          </li>)}</ul>}
      </CardContent>
    </Card>
  </section>;
}

function DraftDetails({ draft, publish, sign, userId, onUpdated, renderDiff }: {
  draft: MotorDraft;
  publish: boolean;
  sign: boolean;
  userId?: string;
  onUpdated: (row: MotorDraft) => void;
  renderDiff: (diff: MotorParameterDifference[], version: number) => React.ReactNode;
}) {
  const { lang, t } = useI18n();
  const [diff, setDiff] = useState<MotorParameterDifference[] | "error">();
  const [until, setUntil] = useState("");
  const [notes, setNotes] = useState("");
  const [revocationReason, setRevocationReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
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
    setError(false);
    try {
      const updated = await mutateMotorDraft(draft.id, operation, input, controller.signal);
      if (!controller.signal.aborted) onUpdated(updated);
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      running.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  };
  const time = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" });
  const formatTime = (value: string) => time.format(new Date(value));
  const approval = draft.approval;
  const canSign = sign && draft.status === "pending" && draft.createdBy !== userId;
  const canRevoke = approval && !draft.revocation && (publish || approval.reviewerId === userId);
  return <div className="space-y-3 px-2 pb-4 text-sm" aria-busy={busy}>
    <p>{t(motorContentLabels[draft.contentKind ?? "parameters"])} · {t("Versión {version}", { version: String(draft.baseVersion) })}</p>
    <p className="wrap-anywhere"><span className="font-medium">{t("Huella del contenido")}</span> <code>{draft.hash}</code></p>
    {diff === undefined ? <p role="status">{t("Cargando revisiones de parámetros")}</p>
      : diff === "error" ? <p role="alert">{t("No se pudieron comparar estas versiones.")}</p> : renderDiff(diff, draft.baseVersion)}
    {approval && <dl className="grid gap-x-3 gap-y-1 sm:grid-cols-[max-content_1fr]">
      <dt className="font-medium">{t("Revisor (ID)")}</dt><dd className="wrap-anywhere">{approval.reviewerId}</dd>
      <dt className="font-medium">{t("Número de licencia")}</dt><dd className="wrap-anywhere">{approval.licenseNumber}</dd>
      <dt className="font-medium">{t("Fecha de aprobación")}</dt><dd>{formatTime(approval.approvedAt)}</dd>
      <dt className="font-medium">{t("Válido hasta")}</dt><dd>{formatTime(approval.validUntil)}</dd>
      {approval.notes && <><dt className="font-medium">{t("Notas de revisión")}</dt><dd className="wrap-anywhere">{approval.notes}</dd></>}
    </dl>}
    {draft.revocation && <p className="wrap-anywhere">{t("Revocado")} · {formatTime(draft.revocation.revokedAt)} · {draft.revocation.revokedBy} · {draft.revocation.reason}</p>}
    {canSign && <form className="grid max-w-md gap-2" onSubmit={event => {
      event.preventDefault();
      if (!until || Number.isNaN(Date.parse(until))) return;
      void action("approve", { hash: draft.hash, validUntil: new Date(until).toISOString(), notes });
    }}>
      <label className="grid gap-1">{t("Válido hasta")}<Input type="datetime-local" required value={until}
        onChange={event => setUntil(event.target.value)} /></label>
      <label className="grid gap-1">{t("Notas de revisión")}<Input maxLength={1000} value={notes}
        onChange={event => setNotes(event.target.value)} /></label>
      <Button type="submit" disabled={busy || !Array.isArray(diff)} className="min-h-11 justify-self-start">{t("Aprobar revisión")}</Button>
    </form>}
    {publish && draft.publishedVersion === null && <Button type="button" className="min-h-11"
      disabled={busy || draft.status !== "approved" || approval?.reviewerId === userId || !Array.isArray(diff)} onClick={() => void action("publish")}>
      {t("Publicar revisión")}
    </Button>}
    {canRevoke && <form className="grid max-w-md gap-2" onSubmit={event => {
      event.preventDefault();
      if (revocationReason.trim()) void action("revoke", { reason: revocationReason });
    }}>
      <label className="grid gap-1">{t("Motivo de revocación")}<Input value={revocationReason} required maxLength={500}
        onChange={event => setRevocationReason(event.target.value)} /></label>
      <Button type="submit" variant="outline" disabled={busy || !revocationReason.trim()} className="min-h-11 justify-self-start">{t("Revocar aprobación")}</Button>
    </form>}
    {error && <p role="alert">{t("No se pudo completar la acción de revisión.")}</p>}
  </div>;
}
