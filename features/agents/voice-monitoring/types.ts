// Lectura de Vita por voz. Espejo del contrato propuesto en docs/ux/vita-voz-monitoreo.md §7;
// la API aún no lo expone. Sin paciente, usuario, hilo ni contenido.

export type VoiceUsage = "real" | "qa" | "all";
export type VoiceSource = "ai" | "api" | "app";
export type VoiceLanguage = "es" | "en";
export type TurnResult = "complete" | "failed" | "interrupted" | "superseded" | "open";
export type IssueStatus = "open" | "verifying" | "resolved" | "regression";

export interface VoicePeriod {
  from: string;
  to: string;
  usage: VoiceUsage;
}

/** `total` permite mostrar el conteo y no juzgar con pocos casos. */
export interface VoiceRatio {
  count: number;
  total: number;
}

export interface VoiceLatency {
  p50Ms: number | null;
  p95Ms: number | null;
  samples: number;
}

/** Los objetivos llegan de la configuración del servidor, nunca del ERP. */
export interface VoiceTargets {
  actionRate: number;
  firstResponseMs: number;
  firstResponseLimitMs: number;
  uncutRate: number;
  minSamples: number;
}

/** Motivo de la ruta: códigos de la etapa `route` del catálogo. */
export type RouteReason =
  | "general"
  | "capability"
  | "service_fast_path"
  | "catalog_rule"
  | "continuity"
  | "structured_classifier"
  | "clarification"
  | "explicit"
  | "other";

/** Turnos contestados sin enviar ningún paso al teléfono, sobre todos los turnos. */
export interface VoiceOnlyTurns extends VoiceRatio {
  byReason: { reason: RouteReason; count: number }[];
  /** Ruta general, consulta de conocimiento y piloto activo: por revisar, no son fallos. */
  suspicious: number;
}

export interface VoiceMetrics {
  actions: VoiceRatio;
  voiceOnly: VoiceOnlyTurns;
  uncutCalls: VoiceRatio;
  firstResponse: VoiceLatency;
  turns: Record<TurnResult, number>;
}

export type JourneyStep = "received" | "admitted" | "answered" | "moved" | "confirmed";

export interface VoiceHealth {
  enabled: boolean;
  targets: VoiceTargets;
  current: VoiceMetrics;
  previous: VoiceMetrics | null;
  /** `expected` cuenta las órdenes que debían llegar a ese tramo: no todas mueven la pantalla. */
  journey: { step: JourneyStep; reached: number; expected: number }[];
  daily: { date: string; metrics: VoiceMetrics }[];
  topIssues: VoiceIssue[];
  lostEvents: number;
}

export interface VoiceRelease {
  source: VoiceSource;
  /** Nulo si el despliegue no fijó su versión. */
  release: string | null;
  firstSeenAt: string;
  metrics: VoiceMetrics;
  previous: VoiceMetrics | null;
  newIssues: VoiceIssue[];
  regressions: number;
  crossedCalls: number;
}

export interface VoiceIssue {
  id: string;
  /** Cambia con cada edición: el PATCH la devuelve para detectar cambios ajenos (409). */
  revision: number;
  stage: string;
  code: string;
  reason: string | null;
  screen: string | null;
  tool: string | null;
  language: VoiceLanguage | null;
  status: IssueStatus;
  occurrences: number;
  calls: number;
  firstSeenAt: string;
  lastSeenAt: string;
  daily: { date: string; count: number }[];
  /** Versión con la que apareció por primera vez, si se puede ligar a un despliegue. */
  introducedBy: { source: VoiceSource; release: string } | null;
  crossedRelease: boolean;
  verifyingUntil: string | null;
  pullRequestUrl: string | null;
  recentCalls: VoiceCallSummary[];
}

export interface VoiceCallSummary {
  id: string;
  startedAt: string;
  durationMs: number | null;
  turns: number;
  failedTurns: number;
  language: VoiceLanguage | null;
  qa: boolean;
  closeCode: string | null;
}

export interface VoiceStage {
  source: VoiceSource;
  stage: string;
  code: string;
  reason: string | null;
  failed: boolean;
  recordedAt: string;
  elapsedMs: number | null;
  screen: string | null;
  tool: string | null;
  release: string | null;
  /** El turno se dedujo: la API y la app solo conocen la llamada. */
  assigned: boolean;
}

export interface VoiceTurn {
  ordinal: number | null;
  result: TurnResult;
  route: RouteReason | null;
  suspicious: boolean;
  startedAt: string;
  stages: VoiceStage[];
}

export interface VoiceCall extends VoiceCallSummary {
  /** Primer fallo de la llamada. Nulo si no hubo. */
  conclusion: { ordinal: number | null; stage: string; code: string; reason: string | null } | null;
  turnsDetail: VoiceTurn[];
  callStages: VoiceStage[];
  releaseChanges: { source: VoiceSource; release: string; at: string }[];
}

export interface VoiceEvaluation {
  id: string;
  release: string;
  ranAt: string;
  groups: { name: string; passed: number; total: number; previousPassed: number | null }[];
  failures: { id: string; group: string; phrase: string; expected: string; actual: string }[];
}

export interface VoicePage<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
