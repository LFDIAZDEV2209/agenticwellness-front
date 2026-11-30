"use client";

import { ShieldCheck } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n, useT } from "@/providers/i18n-provider";
import { useAsyncResource } from "../hooks/use-async-resource";
import {
  fetchExecutionAudit,
  type ExecutionAudit,
} from "../services/execution-audit-service";
import { ExecutionStatusBadge, formatDateTime } from "./execution-format";
import { ErrorState } from "./governance-states";

export function ExecutionDetailSheet({
  executionId,
  agentName,
  onClose,
}: {
  executionId: string | null;
  agentName: (agentTypeId: string | null) => string;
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
            {t("Metadatos de auditoría redactados en el servidor.")}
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
  agentName: (id: string | null) => string;
}) {
  const t = useT();
  const { lang } = useI18n();
  const detail = useAsyncResource<ExecutionAudit>(
    () => fetchExecutionAudit(executionId),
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
  const meta: [string, string][] = [
    [t("Agente"), agentName(execution.agentTypeId)],
    [t("Fecha"), formatDateTime(execution.createdAt, lang)],
    [
      t("Finalizó"),
      execution.endedAt ? formatDateTime(execution.endedAt, lang) : "—",
    ],
    [
      t("Latencia"),
      execution.latencyMs != null ? `${execution.latencyMs} ms` : "—",
    ],
    [t("Tokens"), `${execution.tokensIn ?? 0} / ${execution.tokensOut ?? 0}`],
    [
      t("Valoración"),
      execution.feedbackRating != null ? String(execution.feedbackRating) : "—",
    ],
    [
      t("Mejor evaluación"),
      execution.bestEvaluation != null ? String(execution.bestEvaluation) : "—",
    ],
  ];

  return (
    <div className="flex flex-col gap-5 p-4">
      <ExecutionStatusBadge status={execution.status} />

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
        {meta.map(([label, value]) => (
          <div key={label} className="flex min-w-0 flex-col gap-0.5">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="truncate font-medium tabular-nums" title={value}>
              {value}
            </dd>
          </div>
        ))}
        <div className="col-span-2 flex min-w-0 flex-col gap-0.5">
          <dt className="text-xs text-muted-foreground">
            {t("Seudónimo del sujeto")}
          </dt>
          <dd className="font-mono text-xs break-all">
            {execution.subjectPseudonym ?? t("Sin sujeto")}
          </dd>
        </div>
      </dl>

      <Alert>
        <ShieldCheck />
        <AlertDescription>
          {t(
            "El servidor excluye el identificador de la persona y del hilo, el modelo, los errores y el contenido de la consulta. El seudónimo se calcula en el servidor y solo sirve para relacionar consultas de un mismo sujeto.",
          )}
        </AlertDescription>
      </Alert>
    </div>
  );
}
