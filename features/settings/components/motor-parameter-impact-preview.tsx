"use client";

import { useEffect, useId, useRef, useState } from "react";
import { AlertTriangle, ChevronDown, Gauge, Search, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api/http";
import { cn } from "@/lib/utils";
import { useAuth } from "@/providers/auth-provider";
import { useI18n } from "@/providers/i18n-provider";
import {
  dayChanges, impactFreshness, impactMetrics, type ImpactChange, type ImpactDay, type ImpactFreshness, type ImpactMetric,
  type ParameterImpact,
} from "../lib/motor-parameter-impact";
import { readParameterImpact, searchImpactPatients, type ImpactPatientOption } from "../services/motor-parameter-impact-service";
import type { MotorDraft } from "../services/motor-content-review-service";

const minSearchLength = 2;

const metricLabels: Record<ImpactMetric, string> = {
  kcal: "Calorías", proteinG: "Proteína", carbsG: "Carbohidratos", fatG: "Grasas", fiberG: "Fibra", waterMl: "Agua",
  exerciseMinutes: "Ejercicio", scheduledBreak: "Descanso programado", deload: "Descarga",
};
const metricUnits: Partial<Record<ImpactMetric, string>> = {
  kcal: "kcal", proteinG: "g", carbsG: "g", fatG: "g", fiberG: "g", waterMl: "ml", exerciseMinutes: "min",
};

type Failure = "forbidden" | "unavailable" | "stale" | "invalid" | "error";
type ImpactResult = { key: string } & ({ state: "loading" } | { state: "done"; impact: ParameterImpact } | { state: Failure });
type SearchResult = { term: string; rows: ImpactPatientOption[] } | { term: string; error: true };

const failureCopy: Record<Failure, string> = {
  forbidden: "No tienes acceso al plan de esta persona.",
  unavailable: "Esta persona no tiene un plan activo o la estimación no está disponible.",
  stale: "El borrador o la versión vigente cambiaron. Vuelve a cargar la bandeja antes de estimar.",
  invalid: "La estimación recibida no corresponde a este borrador y se descartó.",
  error: "No se pudo calcular la estimación.",
};
const freshnessCopy: Record<Exclude<ImpactFreshness, "current">, string> = {
  closed: "El borrador ya no está pendiente ni aprobado; esta estimación no es vigente.",
  "version-moved": "Se publicó otra versión después de crear este borrador; la estimación puede no coincidir con lo que se publicaría.",
  "not-applied": "El borrador no se pudo aplicar a este plan; los valores no reflejan el cambio propuesto.",
};

function failureOf(error: unknown): Failure {
  if (error instanceof ApiError) {
    if (error.status === 401 || error.status === 403) return "forbidden";
    if (error.status === 404 || error.status === 422) return "unavailable";
    if (error.status === 409 || error.status === 412) return "stale";
  }
  if (error instanceof Error && error.message === "invalid_parameter_impact") return "invalid";
  return "error";
}

const fullName = (patient: ImpactPatientOption) => `${patient.firstName ?? ""} ${patient.lastName ?? ""}`.trim() || "—";

/**
 * Estimación previa a publicar: compara el plan de UNA persona elegida (hoy y los 7 días siguientes)
 * con y sin el borrador. Solo lectura y bajo demanda; no publica, no guarda y no condiciona la publicación.
 */
export function MotorParameterImpactPreview({ draft }: { draft: MotorDraft }) {
  const { hasPermission } = useAuth();
  const { t } = useI18n();
  const heading = useId();
  const help = useId();
  const mayView = hasPermission("Program.Profile360View");
  return <section aria-labelledby={heading} aria-describedby={help} className="min-w-0 rounded-xl border">
    <header className="px-3 pt-3 pb-2">
      <h4 id={heading} className="flex items-center gap-2 font-heading text-sm font-semibold">
        <Gauge aria-hidden className="size-4 text-muted-foreground" /> {t("Impacto estimado antes de publicar")}
      </h4>
      <p id={help} className="mt-1 max-w-prose text-xs leading-relaxed text-muted-foreground">
        {t("Compara el plan de una sola persona seleccionada, no el de todas. Es una estimación de solo lectura: no publica el borrador ni cambia ningún plan.")}
      </p>
      <p className="mt-1 max-w-prose text-xs leading-relaxed text-muted-foreground">
        {t("Compara los objetivos del motor antes de los ajustes personalizados por IA de esa persona.")}
      </p>
    </header>
    {mayView ? <ImpactWorkbench draft={draft} />
      : <p className="border-t px-3 py-3 text-sm text-muted-foreground">
        {t("Necesitas acceso a Perfil 360 para estimar el impacto en el plan de una persona.")}
      </p>}
  </section>;
}

function ImpactWorkbench({ draft }: { draft: MotorDraft }) {
  const { t } = useI18n();
  const searchId = useId();
  const searchHelp = useId();
  const [term, setTerm] = useState("");
  const [found, setFound] = useState<SearchResult>();
  const [patient, setPatient] = useState<ImpactPatientOption>();
  const [result, setResult] = useState<ImpactResult>();
  const request = useRef<AbortController>(null);
  const trimmed = term.trim();
  const searching = !patient && trimmed.length >= minSearchLength;

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (!searching) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void searchImpactPatients(trimmed, controller.signal).then(
        rows => { if (!controller.signal.aborted) setFound({ term: trimmed, rows }); },
        () => { if (!controller.signal.aborted) setFound({ term: trimmed, error: true }); },
      );
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [searching, trimmed]);

  // La estimación solo se muestra para el borrador exacto (id + huella) y la persona aún seleccionada.
  const key = patient ? `${draft.id}|${draft.hash}|${patient.id}` : undefined;
  const shown = result && result.key === key ? result : undefined;

  function choose(next: ImpactPatientOption | undefined) {
    request.current?.abort();
    request.current = null;
    setResult(undefined);
    setPatient(next);
  }

  async function estimate() {
    if (!patient || !key) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setResult({ key, state: "loading" });
    try {
      const impact = await readParameterImpact(patient.id, draft, controller.signal);
      if (!controller.signal.aborted) setResult({ key, state: "done", impact });
    } catch (error) {
      if (!controller.signal.aborted) setResult({ key, state: failureOf(error) });
    } finally {
      if (request.current === controller) request.current = null;
    }
  }

  const matches = found && found.term === trimmed ? found : undefined;
  return <div className="min-w-0 space-y-3 border-t p-3">
    {patient ? <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg bg-muted/40 px-3 py-2">
      <UserRound aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <p className="min-w-0 flex-1 text-sm">
        <span className="block text-xs text-muted-foreground">{t("Persona seleccionada")}</span>
        <span className="block font-medium wrap-anywhere">{fullName(patient)}</span>
      </p>
      <Button type="button" variant="ghost" size="sm" className="min-h-11" onClick={() => choose(undefined)}>{t("Cambiar persona")}</Button>
      <Button type="button" size="sm" className="min-h-11" disabled={shown?.state === "loading"} onClick={() => void estimate()}>
        {shown && shown.state !== "loading" ? t("Volver a estimar") : t("Estimar impacto")}
      </Button>
    </div> : <div className="grid min-w-0 gap-2">
      <label htmlFor={searchId} className="text-sm font-medium">{t("Buscar persona con plan activo")}</label>
      <div className="relative max-w-md">
        <Search aria-hidden className="pointer-events-none absolute top-3 left-2.5 size-4 text-muted-foreground" />
        <Input id={searchId} type="search" autoComplete="off" value={term} aria-describedby={searchHelp} className="min-h-11 pl-8"
          onChange={event => setTerm(event.target.value)} />
      </div>
      <div id={searchHelp} aria-live="polite" className="text-xs text-muted-foreground">
        {!searching ? t("Escribe al menos 2 letras del nombre.")
          : !matches ? <span role="status">{t("Buscando personas")}</span>
          : "error" in matches ? <span className="text-destructive">{t("No se pudo buscar personas.")}</span>
          : matches.rows.length === 0 ? t("No se encontraron personas.") : null}
      </div>
      {matches && "rows" in matches && matches.rows.length > 0 && <ul aria-label={t("Coincidencias")} className="max-w-md divide-y overflow-hidden rounded-lg border">
        {matches.rows.map(row => <li key={row.id}>
          <button type="button" onClick={() => choose(row)}
            className="flex min-h-11 w-full min-w-0 items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
            <span className="min-w-0 flex-1 truncate font-medium">{fullName(row)}</span>
            {row.medicalRecordNumber && <span className="shrink-0 text-xs text-muted-foreground">{row.medicalRecordNumber}</span>}
          </button>
        </li>)}
      </ul>}
    </div>}

    <div aria-live="polite" className="min-w-0">
      {shown?.state === "loading" ? <div role="status" aria-label={t("Calculando estimación")} className="grid gap-2">
        <Skeleton className="h-5 w-48" /><Skeleton className="h-24 rounded-lg" />
      </div>
        : shown?.state === "done" ? <ImpactSummary impact={shown.impact} draft={draft} />
        : shown ? <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed px-3 py-2.5">
          <p role="alert" className={cn("text-sm", shown.state === "error" || shown.state === "invalid" ? "text-destructive" : "text-muted-foreground")}>
            {t(failureCopy[shown.state])}
          </p>
          {(shown.state === "error" || shown.state === "invalid") &&
            <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={() => void estimate()}>{t("Reintentar")}</Button>}
        </div> : null}
    </div>
  </div>;
}

function ImpactSummary({ impact, draft }: { impact: ParameterImpact; draft: MotorDraft }) {
  const { t } = useI18n();
  const freshness = impactFreshness(impact, draft);
  const rows = impact.days.map(day => ({ day, changes: dayChanges(day) }));
  const changed = rows.filter(row => row.changes.length > 0).length;
  return <div className="min-w-0 space-y-3">
    {freshness !== "current" && <p role="alert" className="flex items-start gap-2 rounded-lg bg-amber-100 px-3 py-2 text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-200">
      <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" /> {t(freshnessCopy[freshness])}
    </p>}
    {rows.length === 0 ? <p className="text-sm text-muted-foreground">{t("El plan no tiene días por delante para comparar.")}</p> : <>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="text-sm font-semibold">
          {changed === 0 ? t("Ningún día cambia en este plan con el borrador.")
            : t("{changed} de {total} días cambian", { changed: String(changed), total: String(rows.length) })}
        </p>
        <p className="text-xs text-muted-foreground">
          {t("Hoy y los próximos días del plan · versión vigente {version}", { version: String(impact.currentVersion) })}
        </p>
      </div>
      <ol className="divide-y rounded-lg border">
        {rows.map(({ day, changes }, index) => <li key={day.day} className="grid min-w-0 gap-1.5 px-3 py-2 sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:items-baseline">
          <span className="text-sm font-medium">{index === 0 ? t("Hoy · Día {day}", { day: String(day.day) }) : t("Día {day}", { day: String(day.day) })}</span>
          {changes.length === 0 ? <span className="text-xs text-muted-foreground">{t("Sin cambios")}</span>
            : <ul className="flex min-w-0 flex-wrap gap-1.5">
              {changes.map(change => <li key={change.metric}><ChangeChip change={change} /></li>)}
            </ul>}
        </li>)}
      </ol>
      <FullValues days={impact.days} />
    </>}
  </div>;
}

function useFormat() {
  const { t, lang } = useI18n();
  const number = new Intl.NumberFormat(lang === "en" ? "en-US" : "es-CO", { maximumFractionDigits: 1 });
  return (metric: ImpactMetric, value: number | boolean | null) => {
    if (value === null) return t("No disponible");
    if (typeof value === "boolean") return value ? t("Sí") : t("No");
    const unit = metricUnits[metric];
    return unit ? `${number.format(value)} ${unit}` : number.format(value);
  };
}

function ChangeChip({ change }: { change: ImpactChange }) {
  const { t } = useI18n();
  const format = useFormat();
  return <span className="inline-flex min-w-0 flex-wrap items-baseline gap-1 rounded-md bg-primary/8 px-2 py-1 text-xs">
    <span className="font-medium">{t(metricLabels[change.metric])}</span>
    <span className="text-muted-foreground line-through decoration-muted-foreground/60">{format(change.metric, change.before)}</span>
    <span aria-hidden>→</span>
    <span className="sr-only">{t("con el borrador")}</span>
    <span className="font-semibold tabular-nums">{format(change.metric, change.after)}</span>
  </span>;
}

function FullValues({ days }: { days: ImpactDay[] }) {
  const { t } = useI18n();
  const format = useFormat();
  const value = (state: ImpactDay["before"], metric: ImpactMetric) =>
    metric === "exerciseMinutes" || metric === "scheduledBreak" || metric === "deload" ? state[metric] : state.nutrition?.[metric] ?? null;
  return <details className="group rounded-lg border">
    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-lg px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring">
      {t("Ver valores antes y después")} <ChevronDown aria-hidden className="size-4 text-muted-foreground group-open:rotate-180" />
    </summary>
    <div tabIndex={0} role="region" aria-label={t("Valores antes y después por día")} className="max-w-full overflow-x-auto border-t">
      <table className="w-full min-w-160 text-left text-xs">
        <thead className="bg-muted/40 text-muted-foreground">
          <tr>
            <th scope="col" className="px-2 py-2 font-medium">{t("Día")}</th>
            {impactMetrics.map(metric => <th key={metric} scope="col" className="px-2 py-2 font-medium">{t(metricLabels[metric])}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y">
          {days.map(day => <tr key={day.day}>
            <th scope="row" className="px-2 py-2 font-medium">{day.day}</th>
            {impactMetrics.map(metric => {
              const before = format(metric, value(day.before, metric));
              const after = format(metric, value(day.after, metric));
              return <td key={metric} className={cn("px-2 py-2 tabular-nums", before !== after && "bg-primary/6 font-semibold")}>
                {before === after ? after : <><span className="font-normal text-muted-foreground line-through">{before}</span> <span className="sr-only">{t("con el borrador")}</span>{after}</>}
              </td>;
            })}
          </tr>)}
        </tbody>
      </table>
    </div>
  </details>;
}
