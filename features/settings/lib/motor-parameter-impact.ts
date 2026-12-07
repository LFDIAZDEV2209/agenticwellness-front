/**
 * Lógica pura de la estimación de impacto previa a publicar un borrador de parámetros (AWA-141).
 * Valida la respuesta de `GET /api/v1/people/{personId}/plan/parameter-impact/{draftId}` y calcula
 * qué cambia por día. Sin React ni red para poder probarla con `node --test`.
 */

export const impactNutritionKeys = ["kcal", "proteinG", "carbsG", "fatG", "fiberG", "waterMl"] as const;
export type ImpactNutritionKey = (typeof impactNutritionKeys)[number];
export type ImpactNutrition = Record<ImpactNutritionKey, number | null>;

export interface ImpactPlanState {
  nutrition: ImpactNutrition | null;
  scheduledBreak: boolean;
  /** `null` cuando el catálogo de ejercicios no tiene una versión aprobada válida: no disponible, no "sin descarga". */
  deload: boolean | null;
  /** `null` cuando el catálogo de ejercicios no tiene una versión aprobada válida: no disponible, no cero. */
  exerciseMinutes: number | null;
}

export interface ImpactDay {
  day: number;
  before: ImpactPlanState;
  after: ImpactPlanState;
}

export interface ParameterImpact {
  draftId: string;
  draftHash: string;
  draftStatus: string;
  baseVersion: number;
  currentVersion: number;
  prospectiveVersion: number | null;
  appliesDraft: boolean;
  days: ImpactDay[];
}

export type ImpactMetric = ImpactNutritionKey | "exerciseMinutes" | "scheduledBreak" | "deload";
export const impactMetrics: readonly ImpactMetric[] = [...impactNutritionKeys, "exerciseMinutes", "scheduledBreak", "deload"];

export interface ImpactChange {
  metric: ImpactMetric;
  before: number | boolean | null;
  after: number | boolean | null;
}

/** Hoy más los 7 días siguientes, como máximo. Cerca del fin del plan pueden ser menos. */
export const maxImpactDays = 8;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isMeasure = (value: unknown): value is number | null =>
  value === null || (typeof value === "number" && Number.isFinite(value) && value >= 0);
const isVersion = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0;

function parseState(value: unknown): ImpactPlanState | null {
  if (!isRecord(value) || typeof value.scheduledBreak !== "boolean" ||
    !(value.deload === null || typeof value.deload === "boolean") ||
    !isMeasure(value.exerciseMinutes)) return null;
  let nutrition: ImpactNutrition | null = null;
  if (value.nutrition !== null) {
    if (!isRecord(value.nutrition)) return null;
    const source = value.nutrition;
    if (impactNutritionKeys.some(key => !isMeasure(source[key]))) return null;
    nutrition = Object.fromEntries(impactNutritionKeys.map(key => [key, source[key]])) as ImpactNutrition;
  }
  return { nutrition, scheduledBreak: value.scheduledBreak, deload: value.deload as boolean | null, exerciseMinutes: value.exerciseMinutes };
}

/**
 * Devuelve la estimación solo si es estructuralmente válida y corresponde exactamente al borrador
 * pedido (id y huella). Cualquier otra respuesta se descarta: nunca se muestra contra otro borrador.
 */
export function parseParameterImpact(value: unknown, expected: { draftId: string; draftHash: string }): ParameterImpact | null {
  if (!isRecord(value) || value.draftId !== expected.draftId || value.draftHash !== expected.draftHash ||
    typeof value.draftStatus !== "string" || !isVersion(value.baseVersion) || !isVersion(value.currentVersion) ||
    !(value.prospectiveVersion === null || isVersion(value.prospectiveVersion)) || typeof value.appliesDraft !== "boolean" ||
    !Array.isArray(value.days) || value.days.length > maxImpactDays) return null;
  const days: ImpactDay[] = [];
  for (const row of value.days) {
    if (!isRecord(row) || !Number.isInteger(row.day) || (row.day as number) < 1 || (row.day as number) > 365) return null;
    const day = row.day as number;
    if (days.length > 0 && day <= days[days.length - 1].day) return null;
    const before = parseState(row.before);
    const after = parseState(row.after);
    if (!before || !after) return null;
    days.push({ day, before, after });
  }
  return {
    draftId: value.draftId, draftHash: value.draftHash, draftStatus: value.draftStatus,
    baseVersion: value.baseVersion as number, currentVersion: value.currentVersion as number,
    prospectiveVersion: value.prospectiveVersion as number | null, appliesDraft: value.appliesDraft, days,
  };
}

function metricValue(state: ImpactPlanState, metric: ImpactMetric) {
  if (metric === "exerciseMinutes" || metric === "scheduledBreak" || metric === "deload") return state[metric];
  return state.nutrition?.[metric] ?? null;
}

/** Métricas que difieren entre el plan vigente y el plan con el borrador para un día. */
export function dayChanges(day: ImpactDay): ImpactChange[] {
  return impactMetrics.flatMap(metric => {
    const before = metricValue(day.before, metric);
    const after = metricValue(day.after, metric);
    const same = typeof before === "number" && typeof after === "number" ? Math.abs(before - after) < 1e-9 : before === after;
    return same ? [] : [{ metric, before, after }];
  });
}

export type ImpactFreshness = "current" | "closed" | "version-moved" | "not-applied";

/**
 * Indica si la estimación sigue siendo representativa del borrador mostrado. El servidor sigue siendo
 * la autoridad para publicar; esto solo evita presentar una estimación desactualizada como vigente.
 */
export function impactFreshness(impact: ParameterImpact, draft: { status: string; baseVersion: number }): ImpactFreshness {
  if (impact.draftStatus !== "pending" && impact.draftStatus !== "approved") return "closed";
  if (impact.baseVersion !== draft.baseVersion || impact.currentVersion !== draft.baseVersion) return "version-moved";
  if (!impact.appliesDraft) return "not-applied";
  return "current";
}
