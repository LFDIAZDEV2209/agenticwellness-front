import { apiFetch } from "@/lib/api/http";
import { env } from "@/lib/config/env";

/**
 * Auditoría de ejecuciones de agentes (KAN-152, backend `c054b2b8`/`1a000f99`).
 *
 * Proyección cerrada y redactada en origen: el backend excluye el identificador
 * del usuario y del hilo, el modelo, los errores y el contenido de entrada y
 * salida. El sujeto llega como `subjectPseudonym` (HMAC-SHA-256 en servidor,
 * formato `v1_<64 hex>`). Requiere el permiso `Agents.Audit`.
 * Contrato: coppAddresdBack/docs/modules/agents/execution-audit.md
 */

export type ExecutionAuditStatus =
  "completado" | "error" | "ejecutando" | "desconocido";

export interface ExecutionAudit {
  id: string;
  /** UUID del tipo de agente, `base` o null. */
  agentTypeId: string | null;
  versionId: string | null;
  subjectPseudonym: string | null;
  status: ExecutionAuditStatus;
  latencyMs: number | null;
  tokensIn: number | null;
  tokensOut: number | null;
  createdAt: string;
  endedAt: string | null;
  feedbackRating: number | null;
  bestEvaluation: number | null;
}

export interface ExecutionAuditPage {
  total: number;
  limit: number;
  offset: number;
  items: ExecutionAudit[];
}

export interface ExecutionAuditFilters {
  agentTypeId?: string;
  status?: Exclude<ExecutionAuditStatus, "desconocido">;
  fromDate?: string;
  toDate?: string;
  /** Entre 1 y 100 (20 por omisión en el backend). */
  limit?: number;
  offset?: number;
}

export const AUDIT_PERMISSION = "Agents.Audit";

const PATH = `${env.apiUrl}/api/v1/agents/executions/audit`;

export function fetchExecutionAudits(
  filters: ExecutionAuditFilters = {},
): Promise<ExecutionAuditPage> {
  const params = new URLSearchParams();
  if (filters.agentTypeId) params.set("agentTypeId", filters.agentTypeId);
  if (filters.status) params.set("status", filters.status);
  if (filters.fromDate) params.set("fromDate", filters.fromDate);
  if (filters.toDate) params.set("toDate", filters.toDate);
  if (filters.limit) params.set("limit", String(filters.limit));
  if (filters.offset) params.set("offset", String(filters.offset));
  const query = params.toString();
  return apiFetch<ExecutionAuditPage>(query ? `${PATH}?${query}` : PATH);
}

export function fetchExecutionAudit(
  executionId: string,
): Promise<ExecutionAudit> {
  return apiFetch<ExecutionAudit>(`${PATH}/${encodeURIComponent(executionId)}`);
}

/** Versión corta del seudónimo para tablas; el valor completo se muestra en el detalle. */
export function shortPseudonym(value: string | null): string | null {
  if (!value) return null;
  const [prefix, hash] = value.includes("_")
    ? value.split("_", 2)
    : ["", value];
  return `${prefix ? `${prefix}_` : ""}${hash.slice(0, 10)}…`;
}
