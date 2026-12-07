import { apiFetch } from "@/lib/api/http";
import { env } from "@/lib/config/env";
import { latestStoredVersion } from "../lib/motor-parameter-draft";

const versionPath = `${env.apiUrl}/api/v1/erp/motor365/parameters/versions`;

export interface MotorParameterRevision {
  version: number;
  engineVersion: string;
  changedBy: string | null;
  reason: string | null;
  publishedAt: string | null;
  defaults: boolean;
}

export type MotorParameterValue = number | string | boolean | null | MotorParameterValue[] |
  { [property: string]: MotorParameterValue };

export interface MotorParameterHistory {
  versions: MotorParameterRevision[];
  nextBefore: number | null;
  currentVersion?: number | null;
}

export interface MotorParameterVersion {
  revision: MotorParameterRevision;
  parameters: Record<string, MotorParameterValue>;
}

export function readParameterVersion(version: number, signal: AbortSignal) {
  return apiFetch<MotorParameterVersion>(`${versionPath}/${version}`, { signal, cache: "no-store" });
}

export function readParameterHistory(signal: AbortSignal, before?: number) {
  const query = before === undefined ? "" : `?before=${before}`;
  return apiFetch<MotorParameterHistory>(versionPath + query, { signal, cache: "no-store" });
}

/**
 * Revisión base para un borrador: la fila almacenada más reciente del historial inmutable y su detalle
 * exacto. No usa `currentVersion`, que tras una reversión puede apuntar a una versión anterior.
 */
export async function readLatestStoredParameters(signal: AbortSignal): Promise<MotorParameterVersion> {
  const history = await readParameterHistory(signal);
  const version = latestStoredVersion(history.versions);
  if (version === undefined) throw new Error("motor365_parameter_history_empty");
  const detail = await readParameterVersion(version, signal);
  if (detail.revision.version !== version) throw new Error("motor365_parameter_version_mismatch");
  return detail;
}

export async function compareMotorParameters(previous: number, current: number, signal: AbortSignal) {
  const load = (version: number) => readParameterVersion(version, signal);
  const [before, after] = await Promise.all([load(previous), load(current)]);
  return parameterDiff(before.parameters, after.parameters);
}

export interface MotorParameterDifference {
  path: string;
  before?: MotorParameterValue;
  after?: MotorParameterValue;
}

function isParameterObject(value: MotorParameterValue | undefined): value is Record<string, MotorParameterValue> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function parameterDiff(before: Record<string, MotorParameterValue>, after: Record<string, MotorParameterValue>, prefix = ""): MotorParameterDifference[] {
  const paths = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
  return paths.flatMap(key => {
    const path = prefix ? `${prefix}.${key}` : key;
    const older = before[key];
    const newer = after[key];
    if (isParameterObject(older) && isParameterObject(newer)) return parameterDiff(older, newer, path);
    return JSON.stringify(older) === JSON.stringify(newer) ? [] : [{ path, before: older, after: newer }];
  });
}
