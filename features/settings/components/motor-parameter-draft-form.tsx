"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/lib/api/http";
import { useI18n } from "@/providers/i18n-provider";
import { goalLabel, parameterLabel } from "./motor-parameter-labels";
import { stageParameterDraft, type MotorDraft } from "../services/motor-content-review-service";
import { readLatestStoredParameters, type MotorParameterVersion } from "../services/motor-parameter-history-service";
import { bandFields, buildParameterPatch, editableFields, type FieldProblem, type ParameterField } from "../lib/motor-parameter-draft";

type BaseState = MotorParameterVersion | "forbidden" | "unavailable" | "disabled" | "error";
type SaveError = "stale" | "invalid" | "forbidden" | "unavailable" | "disabled" | "error" | "unchanged" | "fields" | "reason";

const groupTitles: Record<string, string> = {
  pct: "Porcentaje objetivo", pro: "Proteína por kilogramo", fat: "Grasa", breakEvery: "Intervalo entre descargas",
};

function without<T>(record: Record<string, T>, key: string) {
  const copy = { ...record };
  delete copy[key];
  return copy;
}

function loadFailure(error: unknown): BaseState {
  if (!(error instanceof ApiError)) return "error";
  if ([401, 403].includes(error.status)) return "forbidden";
  if (error.status === 503) return "unavailable";
  if (error.status === 404) return "disabled";
  return "error";
}

function saveFailure(error: unknown): SaveError {
  if (!(error instanceof ApiError)) return "error";
  if (error.status === 409) return "stale";
  if (error.status === 422 || error.status === 400) return "invalid";
  if ([401, 403].includes(error.status)) return "forbidden";
  if (error.status === 503) return "unavailable";
  if (error.status === 404) return "disabled";
  return "error";
}

/**
 * Formulario del editor autorizado para registrar un borrador de parámetros (AWA-141). Solo crea el
 * borrador: la aprobación profesional y la publicación siguen siendo pasos separados del panel.
 */
export function MotorParameterDraftForm({ stamp, onCreated }: { stamp: number; onCreated: (draft: MotorDraft) => void }) {
  const { t } = useI18n();
  const heading = useId();
  const [base, setBase] = useState<BaseState>();
  const [attempt, setAttempt] = useState(0);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void readLatestStoredParameters(controller.signal).then(
      value => { if (!controller.signal.aborted) setBase(value); },
      (error: unknown) => { if (!controller.signal.aborted) setBase(loadFailure(error)); },
    );
    return () => controller.abort();
  }, [attempt]);

  function reload() {
    setBase(undefined);
    setAttempt(value => value + 1);
  }

  return <section aria-labelledby={heading} className="min-w-0 rounded-2xl border bg-card p-4 shadow-xs sm:p-5">
    <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h3 id={heading} className="flex items-center gap-2 font-heading text-sm font-semibold">
          <SlidersHorizontal aria-hidden className="size-4 text-muted-foreground" /> {t("Crear borrador de parámetros")}
        </h3>
        <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-muted-foreground">
          {t("Guardar crea un borrador pendiente. Un profesional debe aprobarlo y luego se publica por separado; los planes no cambian hasta publicar.")}
        </p>
      </div>
      {base && typeof base === "object" && <span className="rounded-full border px-2.5 py-0.5 text-xs font-medium tabular-nums">
        {t("Versión base {version}", { version: String(base.revision.version) })}
      </span>}
    </header>
    {saved && <p role="status" className="mb-3 rounded-lg bg-emerald-100 px-3 py-2 text-sm text-emerald-950 dark:bg-emerald-950 dark:text-emerald-200">
      {t("Borrador guardado. Queda pendiente de aprobación profesional antes de publicarse.")}
    </p>}
    {base === undefined ? <Skeleton role="status" aria-label={t("Cargando parámetros vigentes")} className="h-40 rounded-xl" />
      : typeof base === "string" ? <BaseFailure state={base} onRetry={reload} />
        : <ParameterFields key={`${base.revision.version}:${attempt}`} base={base} stamp={stamp} onReload={reload}
          onCreated={draft => { setSaved(true); onCreated(draft); reload(); }} onEdit={() => setSaved(false)} />}
  </section>;
}

function BaseFailure({ state, onRetry }: { state: Exclude<BaseState, MotorParameterVersion>; onRetry: () => void }) {
  const { t } = useI18n();
  const messages = {
    forbidden: "No tienes permiso para crear borradores de parámetros.",
    unavailable: "El motor no está disponible. No se pueden crear borradores hasta que se restablezca.",
    disabled: "La creación de borradores de parámetros no está habilitada.",
    error: "No se pudo cargar la última versión publicada de los parámetros.",
  } as const;
  return <div className="space-y-3">
    <p role="alert" className="text-sm">{t(messages[state])}</p>
    {state !== "forbidden" && state !== "disabled" && <Button type="button" variant="outline" onClick={onRetry}>{t("Reintentar")}</Button>}
  </div>;
}

function ParameterFields({ base, stamp, onReload, onCreated, onEdit }: {
  base: MotorParameterVersion;
  stamp: number;
  onReload: () => void;
  onCreated: (draft: MotorDraft) => void;
  onEdit: () => void;
}) {
  const { lang, t } = useI18n();
  const reasonId = useId();
  const bandHint = useId();
  const [fields] = useState(() => editableFields(base.parameters));
  const [bands] = useState(() => bandFields(base.parameters));
  const [values, setValues] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const [problems, setProblems] = useState<Record<string, FieldProblem>>({});
  const [error, setError] = useState<SaveError>();
  const [busy, setBusy] = useState(false);
  const [seenStamp, setSeenStamp] = useState(stamp);
  const [maybeStale, setMaybeStale] = useState(false);
  const request = useRef<AbortController>(null);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => () => request.current?.abort(), []);

  // Otro borrador cambió de estado en el panel: se avisa sin descartar ni rebasar los valores escritos.
  if (stamp !== seenStamp) {
    setSeenStamp(stamp);
    setMaybeStale(true);
  }

  const format = new Intl.NumberFormat(lang, { useGrouping: false, maximumSignificantDigits: 21 });
  // Los parámetros sueltos van primero; luego cada grupo anidado (proteína, grasa, porcentajes…).
  const groups = [...fields.reduce((acc, field) => {
    const group = field.path.includes(".") ? field.path.split(".")[0] : "";
    acc.set(group, [...acc.get(group) ?? [], field]);
    return acc;
  }, new Map<string, ParameterField[]>([["", []]]))].filter(([, rows]) => rows.length > 0);
  const rangeText = (field: ParameterField) => field.min === undefined && field.max === undefined ? undefined
    : field.max === undefined ? `≥ ${format.format(field.min!)}` : field.min === undefined ? `≤ ${format.format(field.max)}`
      : `${format.format(field.min)} – ${format.format(field.max)}`;

  function edit(path: string, raw: string, original: number) {
    onEdit();
    setError(undefined);
    setProblems(previous => without(previous, path));
    setValues(previous => raw === String(original) ? without(previous, path) : { ...previous, [path]: raw });
  }

  function focusFirstProblem() {
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
  }

  async function save() {
    if (request.current) return;
    const { patch, changed, problems: found } = buildParameterPatch(fields, values, bands);
    setProblems(found);
    if (Object.keys(found).length > 0) { setError("fields"); focusFirstProblem(); return; }
    if (changed.length === 0) { setError("unchanged"); return; }
    if (!reason.trim()) { setError("reason"); requestAnimationFrame(() => document.getElementById(reasonId)?.focus()); return; }
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError(undefined);
    try {
      const draft = await stageParameterDraft(patch, reason.trim(), base.revision.version, controller.signal);
      if (!controller.signal.aborted) onCreated(draft);
    } catch (failure) {
      if (!controller.signal.aborted) setError(saveFailure(failure));
    } finally {
      if (!controller.signal.aborted) setBusy(false);
      request.current = null;
    }
  }

  const problemText: Record<FieldProblem, (field: ParameterField) => string> = {
    required: () => t("Ingresa un valor."),
    number: () => t("Ingresa un número válido."),
    integer: () => t("Ingresa un número entero."),
    min: field => t("El mínimo es {value}.", { value: format.format(field.min ?? 0) }),
    max: field => t("El máximo es {value}.", { value: format.format(field.max ?? 0) }),
    order: () => t("Debe ser mayor que el límite inferior."),
  };
  const renderField = (field: ParameterField, label: ReactNode, describedBy?: string) => <NumberField key={field.path}
    field={field} label={label} describedBy={describedBy}
    value={values[field.path] ?? String(field.value)} changed={field.path in values}
    current={format.format(field.value)} problem={problems[field.path] && problemText[problems[field.path]](field)}
    range={rangeText(field)}
    onChange={raw => edit(field.path, raw, field.value)} />;
  const errorText: Record<Exclude<SaveError, "stale">, string> = {
    invalid: "El motor rechazó los valores. Revisa los rangos y la relación entre campos, como semanas en definición menor que su intervalo de descarga.",
    forbidden: "No tienes permiso para crear borradores de parámetros.",
    unavailable: "El motor no está disponible. Tus cambios siguen en el formulario; intenta de nuevo más tarde.",
    disabled: "La creación de borradores de parámetros no está habilitada.",
    error: "No se pudo guardar el borrador. Tus cambios siguen en el formulario; intenta de nuevo.",
    unchanged: "Cambia al menos un valor antes de guardar.",
    fields: "Corrige los campos marcados.",
    reason: "Describe el motivo del cambio.",
  };

  return <form ref={formRef} noValidate aria-busy={busy} className="space-y-4 text-sm"
    onSubmit={event => { event.preventDefault(); void save(); }}>
    {maybeStale && <div role="status" className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
      <p>{t("Cambió el estado de un borrador. Puede existir una versión publicada más reciente que la versión base {version}.", { version: String(base.revision.version) })}</p>
      <Button type="button" variant="outline" size="sm" onClick={onReload}>{t("Cargar la versión más reciente (descarta tus cambios)")}</Button>
    </div>}
    {groups.map(([group, rows]) => <fieldset key={group || "general"} className="min-w-0 rounded-xl border p-3 sm:p-4">
      <legend className="px-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {group ? t(groupTitles[group] ?? group) : t("Generales")}
      </legend>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map(field => renderField(field, parameterLabel(field.path, t)))}
      </div>
    </fieldset>)}
    {bands.length > 0 && <fieldset className="min-w-0 rounded-xl border p-3 sm:p-4">
      <legend className="px-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("Banda de ajuste")}</legend>
      <p id={bandHint} className="mb-3 text-xs leading-relaxed text-muted-foreground">
        {t("El límite inferior debe ser menor que el superior. Pérdida de peso y definición usan valores entre -2 y 0; ganancia muscular, entre 0 y 2. Si cambias un límite se guarda la banda completa de ese objetivo.")}
      </p>
      <div className="grid gap-3 lg:grid-cols-3">
        {bands.map(band => {
          const goal = goalLabel(band.goal, t);
          return <fieldset key={band.path} className="grid min-w-0 gap-3 rounded-lg border p-3">
            <legend className="px-1 text-sm font-medium">{goal}</legend>
            {renderField(band.lo, <><span className="sr-only">{goal} · </span>{t("Límite inferior")}</>, bandHint)}
            {renderField(band.hi, <><span className="sr-only">{goal} · </span>{t("Límite superior")}</>, bandHint)}
          </fieldset>;
        })}
      </div>
    </fieldset>}
    <label htmlFor={reasonId} className="grid gap-1 font-medium">{t("Motivo del cambio")}
      <Textarea id={reasonId} value={reason} maxLength={500} required rows={3}
        aria-invalid={error === "reason" || undefined}
        onChange={event => { onEdit(); setError(undefined); setReason(event.target.value); }} />
      <span className="text-xs font-normal text-muted-foreground">{t("Queda registrado en la auditoría del borrador.")}</span>
    </label>
    {error === "stale" ? <div role="alert" className="space-y-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3">
      <p>{t("La versión base {version} ya no es la última publicada. No se guardó el borrador y tus cambios siguen en el formulario.", { version: String(base.revision.version) })}</p>
      <Button type="button" variant="outline" size="sm" onClick={onReload}>{t("Cargar la versión más reciente (descarta tus cambios)")}</Button>
    </div> : error && <p role="alert" className="text-destructive">{t(errorText[error])}</p>}
    <div className="flex flex-wrap items-center gap-3">
      <Button type="submit" className="min-h-11" disabled={busy}>{busy ? t("Guardando borrador…") : t("Guardar borrador")}</Button>
      <span aria-live="polite" className="text-xs text-muted-foreground">
        {Object.keys(values).length === 1 ? t("1 valor modificado") : t("{count} valores modificados", { count: String(Object.keys(values).length) })}
      </span>
    </div>
  </form>;
}

function NumberField({ field, label, describedBy, value, changed, current, range, problem, onChange }: {
  field: ParameterField;
  label: ReactNode;
  describedBy?: string;
  value: string;
  changed: boolean;
  current: string;
  range?: string;
  problem?: string;
  onChange: (raw: string) => void;
}) {
  const { t } = useI18n();
  const id = useId();
  return <div className="grid min-w-0 content-start gap-1">
    <label htmlFor={id} className="font-medium">{label}</label>
    {/* Los teclados numéricos móviles no siempre ofrecen el signo menos: los rangos negativos usan texto. */}
    <Input id={id} inputMode={field.min !== undefined && field.min < 0 ? "text" : field.integer ? "numeric" : "decimal"}
      autoComplete="off" value={value}
      className="tabular-nums data-[changed=true]:border-primary" data-changed={changed}
      aria-invalid={problem ? true : undefined} aria-describedby={[`${id}-hint`, problem && `${id}-error`, describedBy].filter(Boolean).join(" ")}
      onChange={event => onChange(event.target.value)} />
    <span id={`${id}-hint`} className="text-xs text-muted-foreground">
      {t("Publicado: {value}", { value: current })}{range ? ` · ${t("Rango {range}", { range })}` : ""}
      {changed ? ` · ${t("Modificado")}` : ""}
    </span>
    {problem && <span id={`${id}-error`} className="text-xs text-destructive">{problem}</span>}
  </div>;
}
