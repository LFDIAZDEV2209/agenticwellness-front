"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Dumbbell, History } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/lib/api/http";
import { useI18n, useT } from "@/providers/i18n-provider";
import {
  readExerciseSessionDay, readExerciseSessions, saveExerciseSession, sessionSymptoms,
  type ExerciseSession, type ExerciseSessionDay,
} from "../services/motor-timeline-service";

// KAN-151 · Sesión de ejercicio registrada por el equipo. No escribe el cierre diario de la app ni el motor.
export const exerciseSessionsAnchor = "motor-exercise-sessions";
const denied = (error: unknown) => error instanceof ApiError && [401, 403, 404].includes(error.status);
const conflictCodes = ["session_already_recorded", "session_revision_changed", "session_day_changed", "session_unavailable"] as const;
type SaveError = (typeof conflictCodes)[number] | "conflict" | "invalid" | "denied" | "retry";
const selectClass = "min-h-11 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60";
const checkRow = "flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60 hover:bg-muted/60";

type Labels = ReturnType<typeof useLabels>;
function useLabels() {
  const t = useT();
  const { lang } = useI18n();
  const symptoms: Record<string, string> = { mareo: t("Mareo"), hambre: t("Hambre"), fatiga: t("Fatiga"), insomnio: t("Insomnio"), nauseas: t("Náuseas") };
  const localDate = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeZone: "UTC" });
  const utc = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
  return {
    lang,
    symptoms: (codes: string[] | null) => codes === null ? t("Sin dato")
      : codes.length ? codes.map(code => symptoms[code] ?? code).join(", ") : t("Sin síntomas"),
    symptom: (code: string) => symptoms[code] ?? code,
    // `localDate` es la fecha del día del plan en la zona horaria de la persona; se formatea sin convertir.
    local: (value: string) => localDate.format(new Date(`${value}T00:00:00Z`)),
    utc: (value: string) => `${utc.format(new Date(value))} UTC`,
  };
}

export function MotorExerciseSessions({ patientId, range, mayWrite }: {
  patientId: string; range: { from: string; to: string }; mayWrite: boolean;
}) {
  const t = useT();
  const labels = useLabels();
  const [query, setQuery] = useState({ page: 1 });
  const [result, setResult] = useState<{
    query: typeof query; data?: Awaited<ReturnType<typeof readExerciseSessions>>; denied?: boolean;
  }>();
  const [target, setTarget] = useState<{ day?: number; fromCard: boolean; trigger: HTMLButtonElement }>();
  const [announcement, setAnnouncement] = useState("");
  const focusId = useRef<string | null>(null);
  const current = result?.query === query ? result : undefined;
  const data = current?.data;

  useEffect(() => {
    const request = new AbortController();
    readExerciseSessions(patientId, range, query.page, request.signal).then(
      data => { if (!request.signal.aborted) setResult({ query, data }); },
      error => { if (!request.signal.aborted) setResult({ query, denied: denied(error) }); },
    );
    return () => request.abort();
  }, [patientId, range, query]);

  useEffect(() => {
    if (!data || !focusId.current) return;
    document.getElementById(`exercise-session-${focusId.current}`)?.focus();
    focusId.current = null;
  }, [data]);

  if (current?.denied) return null;
  return <section id={exerciseSessionsAnchor} aria-labelledby="motor-exercise-sessions-title" className="grid min-w-0 scroll-mt-4 gap-4 rounded-xl border bg-card p-4 sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="grid min-w-0 flex-1 basis-64 gap-1">
        <h2 id="motor-exercise-sessions-title" className="flex items-center gap-2 font-medium">
          <Dumbbell className="size-4" aria-hidden="true" />{t("Sesiones de ejercicio del equipo")}
        </h2>
        <p className="text-sm text-muted-foreground">
          {t("Registro del equipo por día del plan (zona horaria de la persona). No modifica el cierre diario de la app ni el motor, y no se incluye en el CSV.")}
        </p>
        <p className="text-xs text-muted-foreground">{t("Las fechas de registro están en UTC. Los filtros Desde y Hasta (UTC) también se aplican aquí.")}</p>
      </div>
      {mayWrite && <Button variant="outline" className="min-h-11" onClick={event => setTarget({ fromCard: false, trigger: event.currentTarget })}>{t("Registrar sesión")}</Button>}
    </div>
    <p role="status" className="sr-only">{announcement}</p>
    {!current ? <div role="status"><span className="sr-only">{t("Cargando sesiones")}</span><Skeleton className="h-20" /></div>
      : !data ? <div role="alert" className="grid justify-items-start gap-2">
        <p>{t("No se pudieron cargar las sesiones.")}</p>
        <Button variant="outline" className="min-h-11" onClick={() => setQuery({ ...query })}>{t("Reintentar")}</Button>
      </div> : <>
        {data.items.length === 0 ? <p className="text-sm text-muted-foreground">{t("No hay sesiones registradas por el equipo.")}</p>
          : <ol aria-label={t("Sesiones registradas")} className="divide-y border-t">{data.items.map(item => <li key={item.id} className="grid min-w-0 gap-1 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 id={`exercise-session-${item.id}`} tabIndex={-1} className="font-sans text-sm font-medium outline-none focus-visible:outline-2 focus-visible:outline-ring">
                {t("Día {day} · {date}", { day: String(item.day), date: labels.local(item.localDate) })}
              </h3>
              <Badge variant="secondary">{t("Equipo")}</Badge>
            </div>
            <p className="break-words text-sm">
              {t("{minutes} min · Ejercicios: {count} · Síntomas: {symptoms}", {
                minutes: String(item.durationMinutes), count: String(item.exerciseIds.length), symptoms: labels.symptoms(item.symptoms),
              })}
            </p>
            <p className="text-xs text-muted-foreground">
              {item.revision > 1 ? t("Corregida · revisión {revision} · {date}", { revision: String(item.revision), date: labels.utc(item.createdAt) })
                : t("Registrada · {date}", { date: labels.utc(item.createdAt) })}
            </p>
            {item.reason && <p className="break-words text-xs text-muted-foreground">{t("Motivo: {reason}", { reason: item.reason })}</p>}
            <Button variant="ghost" className="min-h-11 justify-self-start px-2" onClick={event => setTarget({ day: item.day, fromCard: true, trigger: event.currentTarget })}>
              {mayWrite ? t("Ver o corregir") : t("Ver")}
              <span className="sr-only"> · {t("Día {day}", { day: String(item.day) })}</span>
            </Button>
          </li>)}</ol>}
        {(data.page > 1 || data.hasNext) && <nav aria-label={t("Paginación de sesiones")} className="flex flex-wrap gap-2">
          <Button variant="outline" className="min-h-11" disabled={data.page <= 1} onClick={() => setQuery({ page: data.page - 1 })}>{t("Página anterior")}</Button>
          <Button variant="outline" className="min-h-11" disabled={!data.hasNext} onClick={() => setQuery({ page: data.page + 1 })}>{t("Página siguiente")}</Button>
        </nav>}
      </>}
    {target && <SessionDialog patientId={patientId} initialDay={target.day} fromCard={target.fromCard} mayWrite={mayWrite} labels={labels}
      onClose={() => {
        setTarget(undefined);
        requestAnimationFrame(() => target.trigger.focus());
      }}
      onSaved={(session, corrected) => {
        setTarget(undefined);
        focusId.current = session.id;
        setAnnouncement(corrected ? t("Sesión corregida") : t("Sesión registrada"));
        setQuery({ page: 1 });
      }} />}
  </section>;
}

type Draft = { exerciseIds: string[]; duration: string; symptoms: string[]; noSymptoms: boolean; reason: string };
const emptyDraft: Draft = { exerciseIds: [], duration: "", symptoms: [], noSymptoms: false, reason: "" };
type DiscardAction = { kind: "close" } | { kind: "day"; next: number };

function SessionDialog({ patientId, initialDay, fromCard, mayWrite, labels, onClose, onSaved }: {
  patientId: string; initialDay?: number; fromCard: boolean; mayWrite: boolean; labels: Labels;
  onClose: () => void; onSaved: (session: ExerciseSession, corrected: boolean) => void;
}) {
  const t = useT();
  const [requested, setRequested] = useState({ day: initialDay, attempt: 0 });
  const [loaded, setLoaded] = useState<{ requested: typeof requested; data?: ExerciseSessionDay; failed?: boolean }>();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [dirty, setDirty] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<SaveError>();
  const [discard, setDiscard] = useState<DiscardAction>();
  const key = useRef(crypto.randomUUID());
  const saveRequest = useRef<AbortController | null>(null);
  const summary = useRef<HTMLDivElement>(null);
  const errorBox = useRef<HTMLDivElement>(null);
  const keepEditing = useRef<HTMLButtonElement>(null);
  const beforeDiscard = useRef<HTMLElement | null>(null);
  // Tras un conflicto se conserva la vista anterior mientras se recarga, para no ocultar el borrador.
  const data = loaded?.data;
  const fresh = loaded?.requested === requested;
  const day = requested.day ?? data?.day;
  const correction = Boolean(data?.session);
  const items = data?.exercise?.items ?? [];

  useEffect(() => {
    const request = new AbortController();
    readExerciseSessionDay(patientId, requested.day, request.signal).then(
      value => {
        if (request.signal.aborted) return;
        setLoaded({ requested, data: value });
        // Un cambio de prescripción no conserva ejercicios que ya no existen ese día.
        const ids = new Set(value.exercise?.items.map(item => item.id));
        setDraft(previous => ({ ...previous, exerciseIds: previous.exerciseIds.filter(id => ids.has(id)) }));
        if (!value.session && value.exercise && mayWrite) setEditing(true);
        if (!value.exercise) setEditing(false);
      },
      () => { if (!request.signal.aborted) setLoaded(previous => ({ requested, data: previous?.data, failed: true })); },
    );
    return () => request.abort();
  }, [patientId, requested, mayWrite]);

  useEffect(() => () => saveRequest.current?.abort(), []);
  useEffect(() => {
    if (discard) keepEditing.current?.focus();
    else if (beforeDiscard.current) {
      beforeDiscard.current.focus();
      beforeDiscard.current = null;
    }
  }, [discard]);
  // El pie de acciones es fijo: el aviso de error se desplaza a la vista para no quedar oculto tras él.
  useEffect(() => { if (saveError) errorBox.current?.scrollIntoView({ block: "nearest" }); }, [saveError]);

  const problems = {
    exercises: draft.exerciseIds.length === 0 ? t("Marca al menos un ejercicio realizado.") : "",
    duration: !/^\d+$/.test(draft.duration.trim()) || Number(draft.duration) < 1 || Number(draft.duration) > 1440
      ? t("Indica la duración real en minutos enteros (1 a 1440).") : "",
    symptoms: !draft.noSymptoms && draft.symptoms.length === 0 ? t("Marca los síntomas o «Sin síntomas».") : "",
    reason: correction && !draft.reason.trim() ? t("Indica el motivo de la corrección.") : "",
  };
  const shownProblems = attempted ? Object.entries(problems).filter(([, message]) => message) : [];

  function update(change: Partial<Draft>) {
    setDraft(previous => ({ ...previous, ...change }));
    setDirty(true);
  }

  function changeDay(next: number) {
    setDraft(emptyDraft);
    setDirty(false);
    key.current = crypto.randomUUID();
    setSaveError(undefined);
    setAttempted(false);
    setEditing(false);
    setRequested({ day: next, attempt: 0 });
  }

  function promptDiscard(action: DiscardAction) {
    beforeDiscard.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setDiscard(action);
  }

  function startCorrection(session: ExerciseSession) {
    key.current = crypto.randomUUID();
    setDraft({ exerciseIds: session.exerciseIds, duration: String(session.durationMinutes), symptoms: session.symptoms,
      noSymptoms: session.symptoms.length === 0, reason: "" });
    setDirty(false);
    setAttempted(false);
    setSaveError(undefined);
    setEditing(true);
  }

  function requestClose(open: boolean) {
    if (open || saving) return;
    if (discard) setDiscard(undefined);
    else if (editing && dirty) promptDiscard({ kind: "close" });
    else onClose();
  }

  async function save(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (!data || day === undefined || saveRequest.current) return;
    setAttempted(true);
    if (Object.values(problems).some(Boolean)) {
      setSaveError(undefined);
      requestAnimationFrame(() => summary.current?.focus());
      return;
    }
    const abort = new AbortController();
    saveRequest.current = abort;
    setSaving(true);
    setSaveError(undefined);
    try {
      const saved = await saveExerciseSession(patientId, day, {
        exerciseIds: draft.exerciseIds,
        durationMinutes: Number(draft.duration),
        symptoms: draft.noSymptoms ? [] : draft.symptoms,
        planVersion: data.planVersion,
        expectedRevision: data.session?.revision ?? 0,
        ...(correction && { reason: draft.reason.trim() }),
      }, key.current, abort.signal);
      if (!abort.signal.aborted) onSaved(saved, correction);
    } catch (cause) {
      if (abort.signal.aborted) return;
      const code = cause instanceof ApiError ? cause.extensions?.code : undefined;
      const kind: SaveError = denied(cause) ? "denied"
        : cause instanceof ApiError && cause.status === 409
          ? conflictCodes.find(known => known === code) ?? "conflict"
          : cause instanceof ApiError && [400, 422].includes(cause.status) ? "invalid" : "retry";
      // Solo un fallo de red o del servidor reutiliza la clave; una respuesta definitiva exige un envío nuevo.
      if (kind !== "retry") key.current = crypto.randomUUID();
      if (kind !== "retry" && kind !== "denied" && kind !== "invalid") setRequested(previous => ({ ...previous, attempt: previous.attempt + 1 }));
      setSaveError(kind);
    } finally {
      saveRequest.current = null;
      if (!abort.signal.aborted) setSaving(false);
    }
  }

  const errorMessages: Record<SaveError, string> = {
    session_already_recorded: t("Otra persona del equipo ya registró esta sesión. Revisa su registro: tus datos siguen aquí y puedes guardarlos como corrección con un motivo."),
    session_revision_changed: t("Otra persona del equipo corrigió esta sesión mientras editabas. Revisa la versión actual antes de guardar."),
    session_day_changed: t("El plan de este día cambió mientras editabas. Revisa los ejercicios antes de guardar."),
    session_unavailable: t("Este día ya no admite registrar una sesión: no tiene ejercicio prescrito o está fuera del plan."),
    conflict: t("La sesión cambió mientras editabas. Revisa la versión actual antes de guardar."),
    invalid: t("No se aceptaron los datos de la sesión. Revisa el formulario."),
    denied: t("Ya no tienes acceso para registrar sesiones de esta persona."),
    retry: t("No se pudo guardar la sesión. Tus datos siguen en el formulario."),
  };
  const title = fromCard && day !== undefined ? t("Sesión del día {day}", { day: String(day) }) : t("Registrar sesión");
  const blocked = saveError === "denied" || saveError === "session_unavailable";

  return <Dialog open onOpenChange={requestClose}>
    <DialogContent showCloseButton={!saving}>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{t("Registro del equipo. No cambia el cierre diario que la persona hace en la app ni el cálculo del motor.")}</DialogDescription>
      </DialogHeader>
      {discard && <div className="grid gap-3">
        <p role="alert">{t("¿Descartar el registro?")}</p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button ref={keepEditing} variant="outline" className="min-h-11" onClick={() => setDiscard(undefined)}>{t("Seguir editando")}</Button>
          <Button variant="destructive" className="min-h-11" onClick={() => {
            if (discard.kind === "close") onClose();
            else {
              changeDay(discard.next);
              setDiscard(undefined);
            }
          }}>{t("Descartar")}</Button>
        </div>
      </div>}
      {!data ? (loaded?.failed ? <div role="alert" className="grid justify-items-start gap-2">
        <p>{t("No se pudo cargar el día del plan.")}</p>
        <Button variant="outline" className="min-h-11" onClick={() => setRequested(previous => ({ ...previous, attempt: previous.attempt + 1 }))}>{t("Reintentar")}</Button>
      </div> : <div role="status" className="grid gap-3"><span className="sr-only">{t("Cargando día del plan")}</span><Skeleton className="h-11" /><Skeleton className="h-24" /></div>)
        : <form onSubmit={save} noValidate aria-busy={saving || !fresh} hidden={Boolean(discard)} className={discard ? "hidden" : "grid min-w-0 gap-5"}>
          <div className="grid gap-1">
            <label className="grid gap-1 font-medium">{t("Día del plan (zona horaria de la persona)")}
              <select className={selectClass} value={day} disabled={saving || (editing && correction)}
                onChange={event => {
                  const next = Number(event.target.value);
                  if (editing && dirty) promptDiscard({ kind: "day", next });
                  else changeDay(next);
                }}>
                {Array.from({ length: Math.max(data.today, 0) }, (_, index) => index + 1).map(option =>
                  <option key={option} value={option}>{t("Día {day}", { day: String(option) })}</option>)}
              </select>
            </label>
            <p className="text-xs text-muted-foreground">
              {t("Fecha local de la persona: {date} · Hoy es el día {today} del plan.", { date: labels.local(data.localDate), today: String(data.today) })}
            </p>
          </div>
          {!fresh && !loaded?.failed && <p role="status" className="text-xs text-muted-foreground">{t("Cargando día del plan")}</p>}
          {loaded?.failed && <div className="flex flex-wrap items-center gap-2 text-sm">
            <span>{t("No se pudo cargar el día del plan.")}</span>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => setRequested(previous => ({ ...previous, attempt: previous.attempt + 1 }))}>{t("Reintentar")}</Button>
          </div>}

          <AppRecord day={data} labels={labels} />
          {data.session && <TeamRecord session={data.session} history={data.history} day={data} labels={labels} />}
          {!data.exercise && <p className="rounded-lg border border-dashed p-3 text-sm">{t("No había sesión de ejercicio prescrita para este día.")}</p>}

          {editing && data.exercise && <>
            {shownProblems.length > 0 && <div ref={summary} tabIndex={-1} role="alert" className="grid gap-1 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm outline-none">
              <p className="font-medium">{t("Revisa estos campos:")}</p>
              <ul className="list-disc pl-5">{shownProblems.map(([field, message]) => <li key={field}><a className="inline-block min-h-6 content-center underline" href={`#session-${field}`}>{message}</a></li>)}</ul>
            </div>}
            <fieldset id="session-exercises" tabIndex={-1} className="grid min-w-0 gap-1" aria-invalid={Boolean(attempted && problems.exercises)}
              aria-describedby={attempted && problems.exercises ? "session-exercises-error" : undefined}>
              <legend className="mb-1 font-medium">{t("Ejercicios realizados")}</legend>
              {items.map(item => <label key={item.id} className={checkRow}>
                <input type="checkbox" className="size-4 shrink-0 accent-primary" disabled={saving} checked={draft.exerciseIds.includes(item.id)}
                  onChange={event => update({ exerciseIds: event.target.checked ? [...draft.exerciseIds, item.id] : draft.exerciseIds.filter(id => id !== item.id) })} />
                <span className="grid min-w-0">
                  <span className="break-words">{labels.lang === "en" ? item.description.en : item.description.es}</span>
                  <span className="text-xs text-muted-foreground">{t("Prescrito: {minutes} min", { minutes: String(item.minutes) })}</span>
                </span>
              </label>)}
              {attempted && problems.exercises && <p id="session-exercises-error" className="text-xs text-destructive">{problems.exercises}</p>}
            </fieldset>
            <div className="grid gap-1">
              <label htmlFor="session-duration" className="font-medium">{t("Duración real (min)")}</label>
              <Input id="session-duration" type="number" inputMode="numeric" min={1} max={1440} step={1} className="min-h-11 sm:max-w-40"
                disabled={saving} value={draft.duration} onChange={event => update({ duration: event.target.value })}
                aria-invalid={Boolean(attempted && problems.duration)}
                aria-describedby={`session-duration-hint${attempted && problems.duration ? " session-duration-error" : ""}`} />
              <p id="session-duration-hint" className="text-xs text-muted-foreground">
                {t("Prescrito: {minutes} min", { minutes: String(data.exercise.minutes) })} · {t("Escribe la duración real; no se completa sola.")}
              </p>
              {attempted && problems.duration && <p id="session-duration-error" className="text-xs text-destructive">{problems.duration}</p>}
            </div>
            <fieldset id="session-symptoms" tabIndex={-1} className="grid min-w-0 gap-1" aria-invalid={Boolean(attempted && problems.symptoms)}
              aria-describedby={attempted && problems.symptoms ? "session-symptoms-error" : undefined}>
              <legend className="mb-1 font-medium">{t("Síntomas durante la sesión")}</legend>
              <div className="grid gap-x-3 sm:grid-cols-2">
                {sessionSymptoms.map(code => <label key={code} className={checkRow}>
                  <input type="checkbox" className="size-4 shrink-0 accent-primary" disabled={saving || draft.noSymptoms}
                    checked={!draft.noSymptoms && draft.symptoms.includes(code)}
                    onChange={event => update({ symptoms: event.target.checked ? [...draft.symptoms, code] : draft.symptoms.filter(value => value !== code) })} />
                  {labels.symptom(code)}
                </label>)}
              </div>
              <div className="border-t pt-1">
                <label className={checkRow}>
                  <input type="checkbox" className="size-4 shrink-0 accent-primary" disabled={saving} checked={draft.noSymptoms}
                    onChange={event => update({ noSymptoms: event.target.checked, symptoms: event.target.checked ? [] : draft.symptoms })} />
                  <span>{t("Sin síntomas")} <span className="text-xs text-muted-foreground">{t("(desmarca los demás)")}</span></span>
                </label>
              </div>
              {attempted && problems.symptoms && <p id="session-symptoms-error" className="text-xs text-destructive">{problems.symptoms}</p>}
            </fieldset>
            {correction && <div className="grid gap-1">
              <label htmlFor="session-reason" className="font-medium">{t("Motivo de la corrección")}</label>
              <Textarea id="session-reason" rows={3} maxLength={500} disabled={saving} value={draft.reason} onChange={event => update({ reason: event.target.value })}
                aria-invalid={Boolean(attempted && problems.reason)} aria-describedby={attempted && problems.reason ? "session-reason-error" : undefined} />
              {attempted && problems.reason && <p id="session-reason-error" className="text-xs text-destructive">{problems.reason}</p>}
            </div>}
            {saveError && shownProblems.length === 0 && <div ref={errorBox} role="alert" className="scroll-mb-36 grid justify-items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
              <p>{errorMessages[saveError]}</p>
              {saveError === "retry" && <Button type="button" variant="outline" className="min-h-11" disabled={saving} onClick={() => void save()}>{t("Reintentar")}</Button>}
            </div>}
          </>}

          <DialogFooter className="sticky -bottom-6 z-10">
            {editing && data.exercise ? <>
              <Button type="button" variant="outline" disabled={saving} onClick={() => requestClose(false)}>{t("Cancelar")}</Button>
              <Button type="submit" disabled={saving || blocked || !fresh}>
                {saving ? t("Guardando…") : correction ? t("Guardar corrección") : t("Guardar sesión")}
              </Button>
            </> : <>
              <Button type="button" variant="outline" onClick={onClose}>{t("Cerrar")}</Button>
              {mayWrite && data.session && data.exercise && <Button type="button" onClick={() => startCorrection(data.session!)}>{t("Corregir sesión")}</Button>}
            </>}
          </DialogFooter>
        </form>}
    </DialogContent>
  </Dialog>;
}

function AppRecord({ day, labels }: { day: ExerciseSessionDay; labels: Labels }) {
  const t = useT();
  const log = day.appLog;
  return <section aria-labelledby="session-app-record" className="grid gap-1 rounded-lg border bg-muted/40 p-3 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 id="session-app-record" className="font-sans font-medium">{t("Registrado por la persona en la app")}</h3>
      <Badge variant="outline">{t("App · solo lectura")}</Badge>
    </div>
    {log ? <>
      <p>{t("Ejercicio completado: {value}", { value: log.completedExercise ? t("Sí") : t("No") })}</p>
      {log.adherence !== null && <p>{t("Adherencia: {value} %", { value: String(log.adherence) })}</p>}
      <p>{t("Síntomas del día: {value}", { value: labels.symptoms(log.symptoms) })}</p>
    </> : <p className="text-muted-foreground">{t("La persona no registró el cierre de este día en la app.")}</p>}
    <p className="text-xs text-muted-foreground">{t("Registrar la sesión del equipo no cambia este cierre.")}</p>
  </section>;
}

function TeamRecord({ session, history, day, labels }: { session: ExerciseSession; history: ExerciseSession[]; day: ExerciseSessionDay; labels: Labels }) {
  const t = useT();
  const names = new Map(day.exercise?.items.map(item => [item.id, labels.lang === "en" ? item.description.en : item.description.es]));
  const describe = (value: ExerciseSession) => value.exerciseIds.map(id => names.get(id) ?? id).join(", ");
  const previous = history.filter(item => item.revision !== session.revision).sort((a, b) => b.revision - a.revision);
  return <section aria-labelledby="session-team-record" className="grid gap-1 rounded-lg border p-3 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 id="session-team-record" className="font-sans font-medium">{t("Registrado por el equipo")}</h3>
      <Badge variant="secondary">{t("Revisión {revision}", { revision: String(session.revision) })}</Badge>
    </div>
    <p className="break-words">{t("Ejercicios: {names}", { names: describe(session) })}</p>
    <p>{t("Duración real: {minutes} min", { minutes: String(session.durationMinutes) })}</p>
    <p>{t("Síntomas durante la sesión: {value}", { value: labels.symptoms(session.symptoms) })}</p>
    {session.reason && <p className="break-words">{t("Motivo: {reason}", { reason: session.reason })}</p>}
    <p className="text-xs text-muted-foreground">{t("Guardada · {date}", { date: labels.utc(session.createdAt) })}</p>
    {previous.length > 0 && <details className="mt-1">
      <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium">
        <History className="size-4" aria-hidden="true" />{t("Ver versiones anteriores ({count})", { count: String(previous.length) })}
      </summary>
      <ol className="grid gap-2 border-l pl-3">{previous.map(item => <li key={item.id} className="grid text-xs">
        <span className="font-medium">{t("Revisión {revision}", { revision: String(item.revision) })} · {labels.utc(item.createdAt)}</span>
        <span className="break-words">{t("{minutes} min · Ejercicios: {count} · Síntomas: {symptoms}", {
          minutes: String(item.durationMinutes), count: String(item.exerciseIds.length), symptoms: labels.symptoms(item.symptoms),
        })}</span>
        {item.reason && <span className="break-words text-muted-foreground">{t("Motivo: {reason}", { reason: item.reason })}</span>}
      </li>)}</ol>
    </details>}
  </section>;
}
