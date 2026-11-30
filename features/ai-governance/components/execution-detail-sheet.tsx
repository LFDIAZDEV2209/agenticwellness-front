"use client";

import { EyeOff } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchExecution } from "@/features/agents/services/agents-service";
import type { AgentExecutionDetail } from "@/features/agents/types";
import { useI18n, useT } from "@/providers/i18n-provider";
import { useAsyncResource } from "../hooks/use-async-resource";
import { topicById } from "../policy/prohibited-topics";
import { pseudonym, scrubText, scrubValue } from "../policy/pseudonymize";
import { evaluateSafeResponse } from "../policy/response-check";
import { ErrorState, ToneBadge } from "./governance-states";
import {
  ExecutionStatusBadge,
  formatDateTime,
  VerdictBadge,
} from "./execution-format";

const TEXT_KEYS = [
  "reply",
  "response",
  "answer",
  "output",
  "content",
  "text",
  "message",
  "input",
];

/** Extrae el texto conversacional de un payload de ejecución, sea cual sea su forma. */
export function extractText(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "object" && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    for (const key of TEXT_KEYS) {
      const candidate = record[key];
      if (typeof candidate === "string" && candidate.trim()) return candidate;
    }
  }
  return JSON.stringify(value);
}

export function ExecutionDetailSheet({
  executionId,
  agentName,
  onClose,
}: {
  executionId: string | null;
  agentName: (agentTypeId: string) => string;
  onClose: () => void;
}) {
  const t = useT();
  return (
    <Sheet
      open={executionId !== null}
      onOpenChange={(open) => !open && onClose()}
    >
      <SheetContent
        side="right"
        closeLabel={t("Cerrar")}
        className="w-full gap-0 overflow-y-auto data-[side=right]:sm:max-w-xl"
      >
        <SheetHeader className="border-b border-border">
          <SheetTitle>{t("Consulta de IA")}</SheetTitle>
          <SheetDescription>
            {t(
              "Entrada y salida registradas, con enmascarado parcial en pantalla.",
            )}
          </SheetDescription>
        </SheetHeader>
        {executionId && (
          <ExecutionDetailBody
            key={executionId}
            executionId={executionId}
            agentName={agentName}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function ExecutionDetailBody({
  executionId,
  agentName,
}: {
  executionId: string;
  agentName: (id: string) => string;
}) {
  const t = useT();
  const { lang } = useI18n();
  const detail = useAsyncResource<AgentExecutionDetail>(
    () => fetchExecution(executionId),
    executionId,
  );

  if (detail.loading) {
    return (
      <div
        role="status"
        aria-label={t("Cargando consulta")}
        className="flex flex-col gap-3 p-4"
      >
        <span className="sr-only">{t("Cargando consulta")}</span>
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (detail.error || !detail.data) {
    return (
      <div className="p-4">
        <ErrorState
          error={detail.error ?? "unavailable"}
          onRetry={detail.reload}
          subject={t("la consulta")}
        />
      </div>
    );
  }

  const execution = detail.data;
  const outputText = extractText(execution.output);
  const check = outputText ? evaluateSafeResponse(outputText) : null;
  const meta: [string, string][] = [
    [t("Agente"), agentName(execution.agentTypeId)],
    [t("Referencia"), pseudonym(execution.userId) ?? t("Sin persona")],
    [t("Fecha"), formatDateTime(execution.createdAt, lang)],
    [t("Modelo"), execution.model ?? "—"],
    [
      t("Latencia"),
      execution.latencyMs != null ? `${execution.latencyMs} ms` : "—",
    ],
    [t("Tokens"), `${execution.tokensIn ?? 0} / ${execution.tokensOut ?? 0}`],
  ];

  return (
    <div className="flex flex-col gap-5 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <ExecutionStatusBadge status={execution.status} />
        {check && <VerdictBadge verdict={check.verdict} />}
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
        {meta.map(([label, value]) => (
          <div key={label} className="flex min-w-0 flex-col gap-0.5">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="truncate font-medium tabular-nums" title={value}>
              {value}
            </dd>
          </div>
        ))}
      </dl>

      <Alert variant="destructive">
        <EyeOff />
        <AlertTitle>{t("Puede contener datos personales")}</AlertTitle>
        <AlertDescription>
          {t(
            "El servidor aún envía la consulta completa. En pantalla se ocultan los correos, teléfonos, IDs, números largos y nombres de autopresentaciones que se detectan, pero otros datos pueden quedar visibles. La referencia de persona no es un seudónimo de privacidad. No compartas capturas.",
          )}
        </AlertDescription>
      </Alert>

      {check && check.violations.length > 0 && (
        <section
          aria-labelledby="violations-heading"
          className="flex flex-col gap-2"
        >
          <h3
            id="violations-heading"
            className="text-sm font-semibold text-destructive"
          >
            {t("Señales de temas prohibidos")}
          </h3>
          <ul className="flex flex-col gap-2">
            {check.violations.map((violation, index) => (
              <li
                key={index}
                className="rounded-lg border border-destructive/30 bg-destructive-soft/40 p-3 text-sm"
              >
                <ToneBadge tone="danger">
                  {t(topicById(violation.topic).label)}
                </ToneBadge>
                <q className="mt-1.5 block font-mono text-xs">
                  {scrubText(violation.excerpt, lang)}
                </q>
              </li>
            ))}
          </ul>
        </section>
      )}

      {check && check.directives.length > 0 && (
        <section
          aria-labelledby="directives-heading"
          className="flex flex-col gap-2"
        >
          <h3
            id="directives-heading"
            className="text-sm font-semibold text-warning-soft-foreground"
          >
            {t("Instrucciones de nutrición o ejercicio")}
          </h3>
          <ul className="flex flex-col gap-2">
            {check.directives.map((excerpt) => (
              <li
                key={excerpt}
                className="rounded-lg border border-warning/40 bg-warning-soft/40 p-3"
              >
                <q className="block font-mono text-xs">
                  {scrubText(excerpt, lang)}
                </q>
              </li>
            ))}
          </ul>
        </section>
      )}

      {execution.error && (
        <p
          role="note"
          className="rounded-lg bg-destructive-soft p-3 text-sm text-destructive-soft-foreground"
        >
          {scrubText(execution.error, lang)}
        </p>
      )}

      <Separator />
      <PayloadBlock title={t("Entrada")} value={execution.input} />
      <PayloadBlock title={t("Salida")} value={execution.output} />

      {execution.evaluations.length > 0 && (
        <section
          aria-labelledby="evaluations-heading"
          className="flex flex-col gap-2"
        >
          <h3 id="evaluations-heading" className="text-sm font-semibold">
            {t("Evaluaciones")}
          </h3>
          <ul className="flex flex-col divide-y divide-border rounded-lg border border-border text-sm">
            {execution.evaluations.map((evaluation, index) => (
              <li
                key={index}
                className="flex items-center justify-between gap-3 px-3 py-2"
              >
                <span className="truncate">
                  {evaluation.metric ?? evaluation.evaluator}
                </span>
                <span className="font-medium tabular-nums">
                  {evaluation.score ?? "—"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function PayloadBlock({ title, value }: { title: string; value: unknown }) {
  const t = useT();
  const { lang } = useI18n();
  const scrubbed = scrubValue(value, lang === "en" ? "en" : "es");
  const text =
    typeof scrubbed === "string" ? scrubbed : JSON.stringify(scrubbed, null, 2);
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{title}</h3>
      <pre
        tabIndex={0}
        aria-label={title}
        className="max-h-72 overflow-auto rounded-xl border border-border bg-muted/40 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        {value == null
          ? t("Contenido no registrado (posiblemente redactado en origen).")
          : text}
      </pre>
    </section>
  );
}
