"use client";

import { useState, type FormEvent } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  RefreshCw,
  ScrollText,
  ShieldX,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { AgentType } from "@/features/agents/types";
import { useI18n, useT } from "@/providers/i18n-provider";
import { useAsyncResource } from "../hooks/use-async-resource";
import {
  fetchExecutionAudits,
  shortPseudonym,
  type ExecutionAuditFilters,
  type ExecutionAuditPage,
} from "../services/execution-audit-service";
import { ExecutionStatusBadge, formatDateTime } from "./execution-format";
import { EmptyState, ErrorState, LoadingRows } from "./governance-states";

const PAGE_SIZE = 20;

interface AuditFilters {
  agentTypeId: string;
  status: string;
  from: string;
  to: string;
}

const EMPTY_FILTERS: AuditFilters = {
  agentTypeId: "",
  status: "",
  from: "",
  to: "",
};

/** Estado accesible cuando falta `Agents.Audit`: no se llega a pedir el endpoint. */
export function AuditAccessDenied() {
  const t = useT();
  return (
    <Alert variant="destructive" role="alert">
      <ShieldX />
      <AlertTitle>{t("Acceso restringido")}</AlertTitle>
      <AlertDescription>
        {t(
          "Necesitas el permiso de auditoría de agentes (Agents.Audit) para consultar esta sección.",
        )}
      </AlertDescription>
    </Alert>
  );
}

export function AuditTab({
  canAudit,
  agents,
  agentName,
  onOpenExecution,
}: {
  canAudit: boolean;
  agents: AgentType[];
  agentName: (agentTypeId: string | null) => string;
  onOpenExecution: (executionId: string) => void;
}) {
  const t = useT();
  return (
    <section aria-labelledby="audit-heading" className="flex flex-col gap-4">
      <div className="flex max-w-2xl flex-col gap-1">
        <h2 id="audit-heading" className="font-heading text-lg font-semibold">
          {t("Auditoría de consultas")}
        </h2>
        <p className="text-sm text-muted-foreground">
          {t(
            "Metadatos de cada consulta a la IA, redactados en el servidor: sin identificador de la persona ni contenido. Cada sujeto aparece con un seudónimo que permite relacionar sus consultas.",
          )}
        </p>
      </div>
      {canAudit ? (
        <AuditLog
          agents={agents}
          agentName={agentName}
          onOpenExecution={onOpenExecution}
        />
      ) : (
        <AuditAccessDenied />
      )}
    </section>
  );
}

function AuditLog({
  agents,
  agentName,
  onOpenExecution,
}: {
  agents: AgentType[];
  agentName: (agentTypeId: string | null) => string;
  onOpenExecution: (executionId: string) => void;
}) {
  const t = useT();
  const { lang } = useI18n();
  const [draft, setDraft] = useState<AuditFilters>(EMPTY_FILTERS);
  const [applied, setApplied] = useState<AuditFilters>(EMPTY_FILTERS);
  const [page, setPage] = useState(0);
  const invalidDates = Boolean(draft.from && draft.to && draft.from > draft.to);

  const resource = useAsyncResource<ExecutionAuditPage>(
    () =>
      fetchExecutionAudits({
        agentTypeId: applied.agentTypeId || undefined,
        status: (applied.status ||
          undefined) as ExecutionAuditFilters["status"],
        // El selector representa días locales completos con límites inclusivos.
        fromDate: applied.from
          ? new Date(`${applied.from}T00:00:00.000`).toISOString()
          : undefined,
        toDate: applied.to
          ? new Date(`${applied.to}T23:59:59.999`).toISOString()
          : undefined,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
      }),
    JSON.stringify({ applied, page }),
  );

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (invalidDates) return;
    setApplied(draft);
    setPage(0);
  }

  function clear() {
    setDraft(EMPTY_FILTERS);
    setApplied(EMPTY_FILTERS);
    setPage(0);
  }

  const total = resource.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const items = resource.data?.items ?? [];
  const noDates = !applied.from && !applied.to;

  return (
    <>
      <form
        onSubmit={apply}
        aria-label={t("Filtros de auditoría de IA")}
        className="rounded-2xl border border-border bg-card p-4"
      >
        <FieldGroup className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Field>
            <FieldLabel>{t("Agente")}</FieldLabel>
            <NativeSelect
              ariaLabel={t("Agente")}
              value={draft.agentTypeId}
              onChange={(value) => setDraft({ ...draft, agentTypeId: value })}
              options={[
                { value: "", label: t("Todos los agentes") },
                ...agents.map((agent) => ({
                  value: agent.id,
                  label: agent.name,
                })),
              ]}
            />
          </Field>
          <Field>
            <FieldLabel>{t("Estado")}</FieldLabel>
            <NativeSelect
              ariaLabel={t("Estado")}
              value={draft.status}
              onChange={(value) => setDraft({ ...draft, status: value })}
              options={[
                { value: "", label: t("Todos los estados") },
                { value: "completado", label: t("Completada") },
                { value: "error", label: t("Error") },
                { value: "ejecutando", label: t("En curso") },
              ]}
            />
          </Field>
          <Field data-invalid={invalidDates || undefined}>
            <FieldLabel htmlFor="audit-from">{t("Desde")}</FieldLabel>
            <Input
              id="audit-from"
              type="date"
              value={draft.from}
              max={draft.to || undefined}
              aria-invalid={invalidDates}
              aria-describedby={invalidDates ? "audit-dates-error" : undefined}
              onChange={(event) =>
                setDraft({ ...draft, from: event.target.value })
              }
            />
          </Field>
          <Field data-invalid={invalidDates || undefined}>
            <FieldLabel htmlFor="audit-to">{t("Hasta")}</FieldLabel>
            <Input
              id="audit-to"
              type="date"
              value={draft.to}
              min={draft.from || undefined}
              aria-invalid={invalidDates}
              aria-describedby={invalidDates ? "audit-dates-error" : undefined}
              onChange={(event) =>
                setDraft({ ...draft, to: event.target.value })
              }
            />
          </Field>
        </FieldGroup>
        {invalidDates && (
          <FieldError id="audit-dates-error" className="mt-3">
            {t("La fecha Desde debe ser anterior o igual a Hasta.")}
          </FieldError>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button type="submit" size="sm" disabled={invalidDates}>
            {t("Aplicar filtros")}
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={clear}>
            {t("Limpiar filtros")}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={resource.reload}
            disabled={resource.loading}
            className="ml-auto"
          >
            <RefreshCw data-icon="inline-start" />
            {t("Actualizar")}
          </Button>
        </div>
        {noDates && (
          <p className="mt-3 text-xs text-muted-foreground">
            {t("Sin fechas, el servidor muestra los últimos 7 días.")}
          </p>
        )}
      </form>

      {resource.loading ? (
        <LoadingRows label={t("Cargando consultas de IA")} rows={6} />
      ) : resource.error ? (
        <ErrorState
          error={resource.error}
          onRetry={resource.reload}
          subject={t("la auditoría de IA")}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={ScrollText}
          title={t("Sin consultas registradas")}
          description={t("No hay consultas de IA para estos filtros.")}
        />
      ) : (
        <div className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card">
          <div className="overflow-x-auto">
            <Table>
              <caption className="sr-only">
                {t("{total} consultas de IA · más recientes primero", {
                  total: String(total),
                })}
              </caption>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">{t("Fecha")}</TableHead>
                  <TableHead scope="col">{t("Agente")}</TableHead>
                  <TableHead scope="col">{t("Seudónimo")}</TableHead>
                  <TableHead scope="col">{t("Estado")}</TableHead>
                  <TableHead scope="col" className="text-right">
                    {t("Latencia")}
                  </TableHead>
                  <TableHead scope="col" className="text-right">
                    {t("Tokens")}
                  </TableHead>
                  <TableHead scope="col">
                    <span className="sr-only">{t("Acciones")}</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((execution) => (
                  <TableRow key={execution.id}>
                    <TableCell className="whitespace-nowrap tabular-nums">
                      {formatDateTime(execution.createdAt, lang)}
                    </TableCell>
                    <TableCell className="max-w-48 truncate">
                      {agentName(execution.agentTypeId)}
                    </TableCell>
                    <TableCell
                      className="font-mono text-xs"
                      title={execution.subjectPseudonym ?? undefined}
                    >
                      {shortPseudonym(execution.subjectPseudonym) ??
                        t("Sin sujeto")}
                    </TableCell>
                    <TableCell>
                      <ExecutionStatusBadge status={execution.status} />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {execution.latencyMs != null
                        ? `${execution.latencyMs} ms`
                        : "—"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {(execution.tokensIn ?? 0) + (execution.tokensOut ?? 0)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => onOpenExecution(execution.id)}
                        aria-label={t("Ver consulta del {date}", {
                          date: formatDateTime(execution.createdAt, lang),
                        })}
                      >
                        <Eye data-icon="inline-start" />
                        {t("Ver")}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <nav
            aria-label={t("Paginación de consultas")}
            className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-xs text-muted-foreground"
          >
            <span aria-live="polite">
              {t("Página {page} de {totalPages} · {total} consultas", {
                page: String(page + 1),
                totalPages: String(totalPages),
                total: String(total),
              })}
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page === 0}
                onClick={() => setPage(page - 1)}
              >
                <ChevronLeft data-icon="inline-start" />
                {t("Anterior")}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page + 1 >= totalPages}
                onClick={() => setPage(page + 1)}
              >
                {t("Siguiente")}
                <ChevronRight data-icon="inline-end" />
              </Button>
            </div>
          </nav>
        </div>
      )}
    </>
  );
}
