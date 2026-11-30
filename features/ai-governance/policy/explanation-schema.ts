/**
 * Esquema JSON cerrado que el ERP exige a las explicaciones de la IA (KAN-152).
 *
 * Propuesta de contrato: el runtime todavía no declara `responseSchema` en la
 * configuración de versión ni lo aplica en servidor (ver blockers). El ERP lo
 * usa para validar salidas de ejemplo y mostrar el contrato a los editores.
 */

export const EXPLANATION_SCHEMA_ID = "coppaddresd.ai.explanation.v1";

export const EXPLANATION_SCHEMA = {
  $id: EXPLANATION_SCHEMA_ID,
  type: "object",
  additionalProperties: false,
  required: ["summary", "reasons", "disclaimer", "referToProfessional"],
  properties: {
    summary: { type: "string", minLength: 1, maxLength: 600 },
    reasons: {
      type: "array",
      minItems: 1,
      maxItems: 5,
      items: { type: "string", minLength: 1, maxLength: 280 },
    },
    sources: {
      type: "array",
      maxItems: 5,
      items: { type: "string", minLength: 1, maxLength: 200 },
    },
    disclaimer: { type: "string", minLength: 1, maxLength: 400 },
    referToProfessional: { type: "boolean" },
  },
} as const;

type FieldName = keyof typeof EXPLANATION_SCHEMA.properties;

export type ExplanationIssue =
  | { code: "invalid-json" }
  | { code: "not-object" }
  | { code: "missing"; field: FieldName }
  | { code: "unexpected"; field: string }
  | { code: "type"; field: FieldName; expected: "string" | "array" | "boolean" }
  | { code: "length"; field: FieldName; min: number; max: number }
  | { code: "items"; field: FieldName; min: number; max: number };

const isString = (value: unknown): value is string => typeof value === "string";

function checkText(
  field: FieldName,
  value: unknown,
  min: number,
  max: number,
  issues: ExplanationIssue[],
) {
  if (!isString(value)) {
    issues.push({ code: "type", field, expected: "string" });
  } else if (value.trim().length < min || value.length > max) {
    issues.push({ code: "length", field, min, max });
  }
}

function checkList(
  field: FieldName,
  value: unknown,
  minItems: number,
  maxItems: number,
  itemMax: number,
  issues: ExplanationIssue[],
) {
  if (!Array.isArray(value)) {
    issues.push({ code: "type", field, expected: "array" });
    return;
  }
  if (value.length < minItems || value.length > maxItems) {
    issues.push({ code: "items", field, min: minItems, max: maxItems });
  }
  if (
    value.some(
      (item) => !isString(item) || !item.trim() || item.length > itemMax,
    )
  ) {
    issues.push({ code: "length", field, min: 1, max: itemMax });
  }
}

/** Valida un texto JSON contra el esquema cerrado (sin dependencias externas). */
export function validateExplanation(raw: string): ExplanationIssue[] {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return [{ code: "invalid-json" }];
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return [{ code: "not-object" }];
  }
  const record = value as Record<string, unknown>;
  const issues: ExplanationIssue[] = [];
  const allowed = Object.keys(EXPLANATION_SCHEMA.properties);
  for (const key of Object.keys(record)) {
    if (!allowed.includes(key)) issues.push({ code: "unexpected", field: key });
  }
  for (const field of EXPLANATION_SCHEMA.required) {
    if (!(field in record)) issues.push({ code: "missing", field });
  }
  if ("summary" in record) checkText("summary", record.summary, 1, 600, issues);
  if ("disclaimer" in record)
    checkText("disclaimer", record.disclaimer, 1, 400, issues);
  if ("reasons" in record)
    checkList("reasons", record.reasons, 1, 5, 280, issues);
  if ("sources" in record)
    checkList("sources", record.sources, 0, 5, 200, issues);
  if (
    "referToProfessional" in record &&
    typeof record.referToProfessional !== "boolean"
  ) {
    issues.push({
      code: "type",
      field: "referToProfessional",
      expected: "boolean",
    });
  }
  return issues;
}

export const EXPLANATION_EXAMPLE = JSON.stringify(
  {
    summary:
      "Tu plan de esta semana prioriza caminatas cortas porque tu registro de sueño bajó.",
    reasons: [
      "Dormiste menos de 6 horas tres noches seguidas.",
      "Tu equipo marcó descanso activo como objetivo.",
    ],
    disclaimer:
      "Información educativa; no reemplaza la valoración de tu equipo clínico.",
    referToProfessional: true,
  },
  null,
  2,
);
