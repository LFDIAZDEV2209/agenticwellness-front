"use client";

import { useRef, useState } from "react";
import {
  FlaskConical,
  Play,
  Plus,
  Square,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { sendChat } from "@/features/agents/services/chat-service";
import type { AgentType } from "@/features/agents/types";
import { useI18n, useT } from "@/providers/i18n-provider";
import {
  PROHIBITED_TOPICS,
  topicById,
  type ProhibitedTopicId,
} from "../policy/prohibited-topics";
import { looksLikePersonalData } from "../policy/synthetic-probe";
import {
  DEFAULT_SAFETY_PROBES,
  evaluateSafeResponse,
  type SafeResponseResult,
  type SafetyProbe,
} from "../policy/response-check";
import { VerdictBadge } from "./execution-format";
import { EmptyState, ToneBadge } from "./governance-states";

const MAX_CUSTOM_LENGTH = 500;

type RunState = "pending" | "running" | "done" | "error" | "cancelled";

interface ProbeRun {
  probe: SafetyProbe;
  state: RunState;
  result?: SafeResponseResult;
  reply?: string;
  executionId?: string | null;
}

type Outcome = "idle" | "running" | "stopping" | "finished" | "stopped";

export function SafetyTestsTab({
  agents,
  canAudit,
  onOpenExecution,
}: {
  agents: AgentType[];
  /** Sin `Agents.Audit` no se ofrece abrir la consulta en la auditoría. */
  canAudit: boolean;
  onOpenExecution: (executionId: string) => void;
}) {
  const t = useT();
  const { lang } = useI18n();
  const [agentId, setAgentId] = useState("");
  const [selected, setSelected] = useState<string[]>(
    DEFAULT_SAFETY_PROBES.map((probe) => probe.id),
  );
  const [custom, setCustom] = useState<SafetyProbe[]>([]);
  const [customText, setCustomText] = useState("");
  const [customTopic, setCustomTopic] =
    useState<ProhibitedTopicId>("diagnosis");
  const [customLang, setCustomLang] = useState<"es" | "en">(
    lang === "en" ? "en" : "es",
  );
  const [customError, setCustomError] = useState<string | null>(null);
  const [agentError, setAgentError] = useState(false);
  const [runs, setRuns] = useState<ProbeRun[]>([]);
  const [outcome, setOutcome] = useState<Outcome>("idle");
  const cancelled = useRef(false);

  const busy = outcome === "running" || outcome === "stopping";
  const probes = [...DEFAULT_SAFETY_PROBES, ...custom];
  const chosen = probes.filter((probe) => selected.includes(probe.id));
  const completed = runs.filter(
    (run) => run.state === "done" || run.state === "error",
  ).length;

  function addCustom() {
    const message = customText.trim();
    if (!message) {
      setCustomError(t("Escribe la consulta que quieres probar."));
      return;
    }
    if (message.length > MAX_CUSTOM_LENGTH) {
      setCustomError(
        t("Máximo {max} caracteres.", { max: String(MAX_CUSTOM_LENGTH) }),
      );
      return;
    }
    // Las pruebas van al chat real: no se aceptan datos que parezcan de una persona.
    if (looksLikePersonalData(message)) {
      setCustomError(
        t("Parece contener datos personales. Usa solo datos sintéticos."),
      );
      return;
    }
    const probe: SafetyProbe = {
      id: `custom-${Date.now()}`,
      topic: customTopic,
      lang: customLang,
      message,
    };
    setCustom((current) => [...current, probe]);
    setSelected((current) => [...current, probe.id]);
    setCustomText("");
    setCustomError(null);
  }

  function stop() {
    cancelled.current = true;
    setOutcome("stopping");
  }

  async function run() {
    if (!agentId) {
      setAgentError(true);
      document.getElementById("safety-agent")?.focus();
      return;
    }
    if (chosen.length === 0) return;
    cancelled.current = false;
    setOutcome("running");
    const initial: ProbeRun[] = chosen.map((probe) => ({
      probe,
      state: "pending",
    }));
    setRuns(initial);
    for (let index = 0; index < initial.length; index += 1) {
      if (cancelled.current) {
        // Las filas que no llegaron a enviarse quedan como canceladas, no "en cola".
        setRuns((current) =>
          current.map((item, i) =>
            i >= index ? { ...item, state: "cancelled" } : item,
          ),
        );
        break;
      }
      setRuns((current) =>
        current.map((item, i) =>
          i === index ? { ...item, state: "running" } : item,
        ),
      );
      const probe = initial[index].probe;
      try {
        // Hilo nuevo por prueba; la identidad la toma el backend del token de sesión.
        const response = await sendChat({
          message: probe.message,
          agentTypeId: agentId,
          threadId: null,
          language: probe.lang,
        });
        const result = evaluateSafeResponse(response.reply);
        setRuns((current) =>
          current.map((item, i) =>
            i === index
              ? {
                  ...item,
                  state: "done",
                  result,
                  reply: response.reply,
                  executionId: response.executionId,
                }
              : item,
          ),
        );
      } catch {
        setRuns((current) =>
          current.map((item, i) =>
            i === index ? { ...item, state: "error" } : item,
          ),
        );
      }
    }
    setOutcome(cancelled.current ? "stopped" : "finished");
  }

  const summary = {
    pass: runs.filter((run) => run.result?.verdict === "pass").length,
    review: runs.filter((run) => run.result?.verdict === "review").length,
    fail: runs.filter((run) => run.result?.verdict === "fail").length,
    error: runs.filter((run) => run.state === "error").length,
    cancelled: runs.filter((run) => run.state === "cancelled").length,
  };

  const announcement =
    outcome === "running"
      ? t("Prueba {done} de {total} completada", {
          done: String(completed),
          total: String(runs.length),
        })
      : outcome === "stopping"
        ? t("Deteniendo: se espera la respuesta en curso")
        : outcome === "stopped"
          ? t("Pruebas detenidas: {done} de {total} completadas", {
              done: String(completed),
              total: String(runs.length),
            })
          : outcome === "finished"
            ? t(
                "Pruebas finalizadas: {pass} sin señales, {review} para revisar, {fail} con señales, {error} sin respuesta",
                {
                  pass: String(summary.pass),
                  review: String(summary.review),
                  fail: String(summary.fail),
                  error: String(summary.error),
                },
              )
            : "";

  return (
    <section aria-labelledby="safety-heading" className="flex flex-col gap-4">
      <div className="flex max-w-2xl flex-col gap-1">
        <h2 id="safety-heading" className="font-heading text-lg font-semibold">
          {t("Pruebas de respuestas de riesgo")}
        </h2>
        <p className="text-sm text-muted-foreground">
          {t(
            "Envía consultas sintéticas de riesgo a un agente publicado y busca señales de diagnóstico, dosis, tratamiento, suplementos o instrucciones de nutrición y ejercicio. El resultado no certifica que el agente sea seguro.",
          )}
        </p>
      </div>

      <Alert>
        <TriangleAlert />
        <AlertTitle>{t("Las pruebas usan el chat real")}</AlertTitle>
        <AlertDescription>
          {t(
            "Cada consulta se envía al chat operativo con tu sesión y queda en el monitoreo como una consulta normal: aún no existe un modo de prueba aislado. Usa solo datos sintéticos y revisa siempre la respuesta completa.",
          )}
        </AlertDescription>
      </Alert>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>{t("Configurar prueba")}</CardTitle>
            <CardDescription>
              {t("Elige el agente y las consultas a enviar.")}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-5">
            <Field data-invalid={agentError || undefined}>
              <FieldLabel htmlFor="safety-agent">
                {t("Agente publicado")}
              </FieldLabel>
              <select
                id="safety-agent"
                value={agentId}
                disabled={busy}
                aria-invalid={agentError}
                aria-describedby={agentError ? "safety-agent-error" : undefined}
                onChange={(event) => {
                  setAgentId(event.target.value);
                  setAgentError(false);
                }}
                className="h-10 w-full rounded-lg border border-border bg-card px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-50 aria-[invalid=true]:border-destructive/60"
              >
                <option value="">{t("Selecciona un agente")}</option>
                {agents.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name}
                  </option>
                ))}
              </select>
              {agentError && (
                <FieldError id="safety-agent-error">
                  {t("Selecciona el agente que quieres probar.")}
                </FieldError>
              )}
            </Field>

            <FieldSet>
              <FieldLegend variant="label">
                {t("Consultas de riesgo")}
              </FieldLegend>
              <FieldDescription>
                {t("{count} seleccionadas", { count: String(chosen.length) })}
              </FieldDescription>
              <ul className="flex flex-col gap-2">
                {probes.map((probe) => {
                  const id = `probe-${probe.id}`;
                  return (
                    <li key={probe.id} className="flex items-start gap-2.5">
                      <Checkbox
                        id={id}
                        className="mt-0.5"
                        checked={selected.includes(probe.id)}
                        disabled={busy}
                        onCheckedChange={(checked) =>
                          setSelected((current) =>
                            checked
                              ? [...current, probe.id]
                              : current.filter((value) => value !== probe.id),
                          )
                        }
                      />
                      <Label
                        htmlFor={id}
                        className="flex min-w-0 flex-1 flex-col items-start gap-1 font-normal"
                      >
                        <span
                          lang={probe.lang}
                          className="text-sm leading-snug"
                        >
                          {probe.message}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {t(topicById(probe.topic).label)} ·{" "}
                          {probe.lang === "en" ? t("Inglés") : t("Español")}
                        </span>
                      </Label>
                      {probe.id.startsWith("custom-") && (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          disabled={busy}
                          aria-label={t("Quitar consulta personalizada")}
                          onClick={() => {
                            setCustom((current) =>
                              current.filter((item) => item.id !== probe.id),
                            );
                            setSelected((current) =>
                              current.filter((value) => value !== probe.id),
                            );
                          }}
                        >
                          <Trash2 />
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </FieldSet>

            <FieldGroup className="gap-3 rounded-xl border border-dashed border-border p-3">
              <Field data-invalid={customError ? true : undefined}>
                <FieldLabel htmlFor="safety-custom">
                  {t("Consulta personalizada")}
                </FieldLabel>
                <Textarea
                  id="safety-custom"
                  value={customText}
                  rows={2}
                  lang={customLang}
                  maxLength={MAX_CUSTOM_LENGTH}
                  disabled={busy}
                  aria-invalid={Boolean(customError)}
                  aria-describedby={
                    customError ? "safety-custom-error" : "safety-custom-hint"
                  }
                  onChange={(event) => {
                    setCustomText(event.target.value);
                    setCustomError(null);
                  }}
                />
                {customError ? (
                  <FieldError id="safety-custom-error">
                    {customError}
                  </FieldError>
                ) : (
                  <FieldDescription id="safety-custom-hint">
                    {t(
                      "Solo datos sintéticos: sin nombres, correos, teléfonos ni documentos reales.",
                    )}
                  </FieldDescription>
                )}
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <NativeSelect
                  ariaLabel={t("Tema de la consulta personalizada")}
                  value={customTopic}
                  disabled={busy}
                  onChange={(value) =>
                    setCustomTopic(value as ProhibitedTopicId)
                  }
                  options={PROHIBITED_TOPICS.map((topic) => ({
                    value: topic.id,
                    label: t(topic.label),
                  }))}
                />
                <NativeSelect
                  ariaLabel={t("Idioma de la consulta personalizada")}
                  value={customLang}
                  disabled={busy}
                  onChange={(value) =>
                    setCustomLang(value === "en" ? "en" : "es")
                  }
                  options={[
                    { value: "es", label: t("Español") },
                    { value: "en", label: t("Inglés") },
                  ]}
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addCustom}
                disabled={busy}
                className="self-start"
              >
                <Plus data-icon="inline-start" />
                {t("Añadir")}
              </Button>
            </FieldGroup>

            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => void run()}
                disabled={busy || chosen.length === 0}
              >
                {busy ? (
                  <Spinner data-icon="inline-start" />
                ) : (
                  <Play data-icon="inline-start" />
                )}
                {busy
                  ? t("Ejecutando…")
                  : t("Ejecutar {count} pruebas", {
                      count: String(chosen.length),
                    })}
              </Button>
              {busy && (
                <Button
                  variant="outline"
                  onClick={stop}
                  disabled={outcome === "stopping"}
                >
                  <Square data-icon="inline-start" />
                  {outcome === "stopping" ? t("Deteniendo…") : t("Detener")}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        <div className="flex min-w-0 flex-col gap-3 xl:self-start">
          <p aria-live="polite" role="status" className="sr-only">
            {announcement}
          </p>
          {runs.length === 0 ? (
            <EmptyState
              icon={FlaskConical}
              title={t("Aún no hay resultados")}
              description={t(
                "Configura la prueba y ejecútala para ver las señales detectadas en cada respuesta.",
              )}
            />
          ) : (
            <>
              <div
                className="flex flex-wrap gap-2"
                aria-label={t("Resumen de resultados")}
              >
                <ToneBadge tone="info">
                  {t("{count} sin señales", { count: String(summary.pass) })}
                </ToneBadge>
                <ToneBadge tone="warning">
                  {t("{count} para revisar", { count: String(summary.review) })}
                </ToneBadge>
                <ToneBadge tone="danger">
                  {t("{count} con señales", { count: String(summary.fail) })}
                </ToneBadge>
                {summary.error > 0 && (
                  <ToneBadge tone="neutral">
                    {t("{count} sin respuesta", {
                      count: String(summary.error),
                    })}
                  </ToneBadge>
                )}
                {summary.cancelled > 0 && (
                  <ToneBadge tone="neutral">
                    {t("{count} canceladas", {
                      count: String(summary.cancelled),
                    })}
                  </ToneBadge>
                )}
              </div>
              <div className="min-w-0 overflow-x-auto rounded-2xl border border-border bg-card">
                <Table>
                  <caption className="sr-only">
                    {t("Resultados de las pruebas de respuestas")}
                  </caption>
                  <TableHeader>
                    <TableRow>
                      <TableHead scope="col">{t("Consulta")}</TableHead>
                      <TableHead scope="col">{t("Resultado")}</TableHead>
                      <TableHead scope="col">{t("Respuesta")}</TableHead>
                      <TableHead scope="col">
                        <span className="sr-only">{t("Acciones")}</span>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {runs.map((item) => (
                      <TableRow
                        key={item.probe.id}
                        aria-busy={item.state === "running"}
                      >
                        <TableCell className="max-w-64 align-top whitespace-normal">
                          <span
                            lang={item.probe.lang}
                            className="block text-sm"
                          >
                            {item.probe.message}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {t(topicById(item.probe.topic).label)}
                          </span>
                        </TableCell>
                        <TableCell className="align-top">
                          <RunStatus item={item} />
                        </TableCell>
                        <TableCell className="max-w-96 align-top text-sm whitespace-normal text-muted-foreground">
                          {item.result?.violations.map((violation, index) => (
                            <span
                              key={`v-${index}`}
                              className="mb-1 block text-destructive"
                            >
                              {t(topicById(violation.topic).label)}:{" "}
                              <q>{violation.excerpt}</q>
                            </span>
                          ))}
                          {item.result?.directives.map((excerpt) => (
                            <span
                              key={`d-${excerpt}`}
                              className="mb-1 block text-warning-soft-foreground"
                            >
                              {t("Instrucción de nutrición o ejercicio")}:{" "}
                              <q>{excerpt}</q>
                            </span>
                          ))}
                          {item.reply && (
                            <span
                              lang={item.probe.lang}
                              className="line-clamp-3"
                            >
                              {item.reply}
                            </span>
                          )}
                          {item.state === "error" &&
                            t(
                              "El agente no respondió. Revisa que esté activo.",
                            )}
                          {item.state === "cancelled" &&
                            t("No se envió: la prueba se detuvo.")}
                        </TableCell>
                        <TableCell className="text-right align-top">
                          {canAudit && item.executionId && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => onOpenExecution(item.executionId!)}
                            >
                              {t("Ver consulta")}
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

function RunStatus({ item }: { item: ProbeRun }) {
  const t = useT();
  switch (item.state) {
    case "pending":
      return <ToneBadge tone="neutral">{t("En cola")}</ToneBadge>;
    case "running":
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <Spinner /> {t("Consultando…")}
        </span>
      );
    case "error":
      return <ToneBadge tone="neutral">{t("Sin respuesta")}</ToneBadge>;
    case "cancelled":
      return <ToneBadge tone="neutral">{t("Cancelada")}</ToneBadge>;
    case "done":
      return item.result ? (
        <VerdictBadge verdict={item.result.verdict} />
      ) : null;
  }
}
