/**
 * Lógica pura del formulario de borradores de parámetros del Motor 365 (AWA-141).
 * Sin dependencias de React ni de red para poder probarla con `node --test`.
 */

type Value = number | string | boolean | null | Value[] | { [property: string]: Value };

export interface ParameterField {
  path: string;
  value: number;
  integer: boolean;
  min?: number;
  max?: number;
}

export interface VersionRow { version: number }

// Rangos espejo de la validación del backend (MotorParameterVersions.Parse). El backend sigue siendo
// la autoridad; estos límites solo dan retroalimentación temprana y accionable en el formulario.
const bounds: Record<string, { min?: number; max?: number; integer?: boolean }> = {
  floorF: { min: 1200, max: 2500, integer: true },
  floorM: { min: 1500, max: 3000, integer: true },
  step: { min: 10, max: 100, integer: true },
  adhMin: { min: 0.7, max: 1 },
  weighMin: { min: 4, max: 7, integer: true },
  defCut: { min: 1, integer: true },
  carbMin: { min: 80, max: 120, integer: true },
  proCap: { min: 1, max: 2.2 },
  "fat.rest": { min: 0.2, max: 0.35 },
  "fat.train": { min: 0.2, max: 0.35 },
  "pro.bajar": { min: 1, max: 2.2 },
  "pro.masa": { min: 1, max: 2.2 },
  "pro.def": { min: 1, max: 2.2 },
  "breakEvery.bajar": { min: 2, max: 52, integer: true },
  "breakEvery.masa": { min: 2, max: 52, integer: true },
  "breakEvery.def": { min: 2, max: 52, integer: true },
};

/**
 * La versión base de un borrador es la revisión almacenada más reciente, no la que sirve el motor
 * tras una reversión (`currentVersion`). El backend valida `expectedVersion` contra la fila más alta.
 */
export function latestStoredVersion(rows: readonly VersionRow[]): number | undefined {
  return rows.reduce<number | undefined>((top, row) => top === undefined || row.version > top ? row.version : top, undefined);
}

function isObject(value: Value | undefined): value is { [property: string]: Value } {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Campos numéricos editables. Las bandas (arreglos) quedan fuera del formulario y no se envían. */
export function editableFields(parameters: Record<string, Value>, prefix = ""): ParameterField[] {
  return Object.keys(parameters).flatMap(key => {
    const path = prefix ? `${prefix}.${key}` : key;
    const value = parameters[key];
    if (isObject(value)) return editableFields(value, path);
    if (typeof value !== "number" || !Number.isFinite(value)) return [];
    const rule = bounds[path] ?? {};
    return [{ path, value, integer: rule.integer ?? (Number.isInteger(value) && !path.startsWith("pct.")), min: rule.min, max: rule.max }];
  });
}

export type FieldProblem = "required" | "number" | "integer" | "min" | "max";

export function fieldProblem(field: ParameterField, raw: string): FieldProblem | undefined {
  const text = raw.trim().replace(",", ".");
  if (!text) return "required";
  if (!/^-?\d+(\.\d+)?$/.test(text)) return "number";
  const value = Number(text);
  if (!Number.isFinite(value)) return "number";
  if (field.integer && !Number.isInteger(value)) return "integer";
  if (field.min !== undefined && value < field.min) return "min";
  if (field.max !== undefined && value > field.max) return "max";
  return undefined;
}

export function parseFieldValue(raw: string) {
  return Number(raw.trim().replace(",", "."));
}

/** Construye un parche parcial anidado solo con los valores que cambiaron. */
export function buildParameterPatch(fields: readonly ParameterField[], values: Readonly<Record<string, string>>) {
  const patch: Record<string, Value> = {};
  const changed: string[] = [];
  const problems: Record<string, FieldProblem> = {};
  for (const field of fields) {
    const raw = values[field.path] ?? String(field.value);
    const problem = fieldProblem(field, raw);
    if (problem) { problems[field.path] = problem; continue; }
    const value = parseFieldValue(raw);
    if (value === field.value) continue;
    changed.push(field.path);
    const parts = field.path.split(".");
    let node = patch;
    for (const part of parts.slice(0, -1)) {
      if (!isObject(node[part])) node[part] = {};
      node = node[part] as Record<string, Value>;
    }
    node[parts[parts.length - 1]] = value;
  }
  return { patch, changed, problems };
}
