import { apiFetch } from "@/lib/api/http";
import { env } from "@/lib/config/env";
import type {
  IssueStatus,
  VoiceCall,
  VoiceCallSummary,
  VoiceEvaluation,
  VoiceHealth,
  VoiceIssue,
  VoicePage,
  VoicePeriod,
  VoiceRelease,
} from "./types";

const PATH = `${env.apiUrl}/api/v1/agents/voice-monitoring`;

function query(period: VoicePeriod, extra: Record<string, string | number | boolean | undefined> = {}) {
  const params = new URLSearchParams({ from: period.from, to: period.to, usage: period.usage });
  for (const [key, value] of Object.entries(extra)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  return params.toString();
}

export function fetchVoiceHealth(period: VoicePeriod): Promise<VoiceHealth> {
  return apiFetch<VoiceHealth>(`${PATH}/health?${query(period)}`);
}

export interface IssueFilters {
  stage?: string;
  screen?: string;
  release?: string;
  status?: IssueStatus;
  page?: number;
}

export function fetchVoiceIssues(period: VoicePeriod, filters: IssueFilters = {}): Promise<VoicePage<VoiceIssue>> {
  return apiFetch<VoicePage<VoiceIssue>>(`${PATH}/issues?${query(period, { ...filters })}`);
}

export interface CallFilters {
  /** Hora del aviso, en ISO: ordena por cercanía. */
  around?: string;
  failedOnly?: boolean;
  /** Llamadas con alguna orden contestada solo con voz y por revisar. */
  suspiciousOnly?: boolean;
  page?: number;
}

export function fetchVoiceCalls(period: VoicePeriod, filters: CallFilters = {}): Promise<VoicePage<VoiceCallSummary>> {
  return apiFetch<VoicePage<VoiceCallSummary>>(`${PATH}/sessions?${query(period, { ...filters })}`);
}

export function fetchVoiceCall(id: string): Promise<VoiceCall> {
  return apiFetch<VoiceCall>(`${PATH}/sessions/${encodeURIComponent(id)}`);
}

export function fetchVoiceReleases(period: VoicePeriod, page = 1): Promise<VoicePage<VoiceRelease>> {
  return apiFetch<VoicePage<VoiceRelease>>(`${PATH}/releases?${query(period, { page })}`);
}

export function fetchVoiceEvaluations(): Promise<VoiceEvaluation[]> {
  return apiFetch<VoiceEvaluation[]>(`${PATH}/evaluations`);
}

export function updateVoiceIssue(
  issue: Pick<VoiceIssue, "id" | "revision">,
  change: { status?: Exclude<IssueStatus, "regression">; pullRequestUrl?: string | null },
): Promise<VoiceIssue> {
  return apiFetch<VoiceIssue>(`${PATH}/issues/${encodeURIComponent(issue.id)}`, {
    method: "PATCH",
    body: JSON.stringify({ ...change, revision: issue.revision }),
  });
}
