import { apiFetch } from "@/lib/api/http";
import { env } from "@/lib/config/env";
import type { MotorParameterValue } from "./motor-parameter-history-service";

const path = `${env.apiUrl}/api/v1/erp/motor365/parameters/drafts`;
export const contentReviewerRole = "content_reviewer";
export type MotorBundleKind = "food-catalog" | "exercise-catalog" | "legal-notices";
export const motorContentLabels = {
  parameters: "Parámetros de nutrición",
  "food-catalog": "Catálogo de alimentos",
  "exercise-catalog": "Catálogo de ejercicios",
  "legal-notices": "Avisos de bienestar",
} as const;

export interface MotorDraft {
  id: string;
  hash: string;
  baseVersion: number;
  parameters: Record<string, MotorParameterValue>;
  createdBy: string;
  reason: string;
  mayApprove?: boolean;
  contentKind: MotorBundleKind | "parameters";
  status: "pending" | "approved" | "expired" | "revoked";
  publishedVersion: number | null;
  approval: { reviewerId: string; licenseNumber: string; approvedAt: string; validUntil: string; notes: string | null } | null;
  revocation: { revokedBy: string; revokedAt: string; reason: string } | null;
}

const bundlesPath = `${env.apiUrl}/api/v1/erp/motor365/content`;
interface MotorContentVersion {
  version: number;
  content: Record<string, MotorParameterValue>;
}

export function readMotorBundle(kind: MotorBundleKind, signal: AbortSignal, version?: number) {
  const part = version === undefined ? "current" : `versions/${version}`;
  return apiFetch<MotorContentVersion>(`${bundlesPath}/${kind}/${part}`, { signal, cache: "no-store" });
}

export function stageMotorBundle(kind: MotorBundleKind, expectedVersion: number, reason: string, payload: object, signal: AbortSignal) {
  return apiFetch<MotorDraft>(`${bundlesPath}/${kind}/drafts`, {
    method: "POST", body: JSON.stringify({ expectedVersion, reason, payload }), signal, cache: "no-store",
  });
}

/** Registra un borrador de parámetros; no publica ni aprueba. El backend rechaza una base desactualizada (409). */
export function stageParameterDraft(params: Record<string, MotorParameterValue>, reason: string, expectedVersion: number, signal: AbortSignal) {
  return apiFetch<MotorDraft>(path, {
    method: "POST", body: JSON.stringify({ params, reason, expectedVersion }), signal, cache: "no-store",
  });
}

export function readMotorDrafts(signal: AbortSignal) {
  return apiFetch<MotorDraft[]>(path, { signal, cache: "no-store" });
}

export function mutateMotorDraft(id: string, action: "publish" | "approve" | "revoke",
  body: Record<string, string>, signal: AbortSignal) {
  return apiFetch<MotorDraft>(`${path}/${id}/${action}`, {
    method: "POST", body: JSON.stringify(body), signal, cache: "no-store",
  });
}
