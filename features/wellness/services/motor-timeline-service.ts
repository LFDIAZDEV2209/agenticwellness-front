import { apiFetch } from "@/lib/api/http";
import { env } from "@/lib/config/env";

export type MotorEventKind = "ajuste" | "sin" | "meta" | "modo" | "pausa_ej" | "reanudar_ej";
export type MotorEventFilter = { from: string; to: string; kind: string };

export interface MotorTimelineEvent {
  id: string;
  day: number;
  kind: MotorEventKind;
  occurredAt: string;
  planVersion: number;
  parametersVersion: number;
  engineVersion: string;
  calorieDelta: number | null;
  ratePercent: number | null;
  messageEs: string;
  messageEn: string;
}

interface TimelinePage {
  events: MotorTimelineEvent[];
  page: number;
  hasNext: boolean;
}

const endpoint = (id: string) => `${env.apiUrl}/api/v1/program/erp/patients/${encodeURIComponent(id)}/motor-timeline`;

export type FollowUpKind = "note" | "contact" | "adherence" | "progress";
export type FollowUpInput = { kind: FollowUpKind; text: string; channel?: string; outcome?: string };
type FollowUp = FollowUpInput & { id: string; createdAt: string };
type FollowUpPage = { items: FollowUp[]; page: number; hasNext: boolean };

export const readMotorFollowUps = (id: string, page: number, signal: AbortSignal) =>
  apiFetch<FollowUpPage>(`${endpoint(id)}/follow-ups?page=${page}`, { cache: "no-store", signal });

export const createMotorFollowUp = (id: string, input: FollowUpInput, key: string, signal: AbortSignal) =>
  apiFetch<FollowUp>(`${endpoint(id)}/follow-ups`, {
    method: "POST", cache: "no-store", signal, headers: { "Idempotency-Key": key },
    body: JSON.stringify(input),
  });

function queryFor(filters: MotorEventFilter) {
  return new URLSearchParams(Object.entries(filters).filter(([, value]) => Boolean(value)));
}

export const readMotorTimeline = (id: string, filters: MotorEventFilter, page: number, signal: AbortSignal) => {
  const query = queryFor(filters);
  query.set("page", String(page));
  return apiFetch<TimelinePage>(`${endpoint(id)}?${query}`, { cache: "no-store", signal });
};

export const exportMotorTimeline = (id: string, filters: MotorEventFilter, lang: "es" | "en", signal: AbortSignal) => {
  const query = queryFor(filters);
  query.set("lang", lang);
  return apiFetch<Blob>(`${endpoint(id)}/export?${query}`, { method: "POST", responseType: "blob", cache: "no-store", signal });
};

// KAN-151 · sesiones de ejercicio registradas por el equipo (una por persona y día canónico del Motor 365).
export const sessionSymptoms = ["mareo", "hambre", "fatiga", "insomnio", "nauseas"] as const;
export type SessionSymptom = (typeof sessionSymptoms)[number];

export interface ExerciseSession {
  id: string;
  day: number;
  localDate: string;
  revision: number;
  exerciseIds: string[];
  durationMinutes: number;
  symptoms: string[];
  reason: string | null;
  createdAt: string;
}

export interface ExerciseSessionDay {
  day: number;
  today: number;
  localDate: string;
  planVersion: number;
  exercise: { minutes: number; items: { id: string; minutes: number; description: { es: string; en: string } }[] } | null;
  appLog: { completedExercise: boolean; adherence: number | null; symptoms: string[] | null } | null;
  session: ExerciseSession | null;
  history: ExerciseSession[];
}

export type ExerciseSessionInput = {
  exerciseIds: string[];
  durationMinutes: number;
  symptoms: string[];
  planVersion: number;
  expectedRevision: number;
  reason?: string;
};

type SessionPage = { items: ExerciseSession[]; page: number; hasNext: boolean };

export const readExerciseSessions = (id: string, range: { from: string; to: string }, page: number, signal: AbortSignal) => {
  const query = queryFor({ ...range, kind: "" });
  query.set("page", String(page));
  return apiFetch<SessionPage>(`${endpoint(id)}/sessions?${query}`, { cache: "no-store", signal });
};

export const readExerciseSessionDay = (id: string, day: number | undefined, signal: AbortSignal) =>
  apiFetch<ExerciseSessionDay>(`${endpoint(id)}/sessions/day${day ? `?day=${day}` : ""}`, { cache: "no-store", signal });

export const saveExerciseSession = (id: string, day: number, input: ExerciseSessionInput, key: string, signal: AbortSignal) =>
  apiFetch<ExerciseSession>(`${endpoint(id)}/sessions/${day}`, {
    method: "POST", cache: "no-store", signal, headers: { "Idempotency-Key": key },
    body: JSON.stringify(input),
  });
