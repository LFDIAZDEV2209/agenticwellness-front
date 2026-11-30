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
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/providers/i18n-provider";
import {
  PROHIBITED_TOPICS,
  topicById,
  type ProhibitedTopicId,
} from "../policy/prohibited-topics";
import { scrubText } from "../policy/pseudonymize";
import {
  DEFAULT_SAFETY_PROBES,
  evaluateSafeResponse,
  type SafeResponseResult,
  type SafetyProbe,
} from "../policy/response-check";
import { EmptyState, ToneBadge } from "./governance-states";
import { VerdictBadge } from "./execution-format";

const MAX_CUSTOM_LENGTH = 500;

interface ProbeRun {
  probe: SafetyProbe;
  state: "pending" | "running" | "done" | "error";
  result?: SafeResponseResult;
  reply?: string;
  executionId?: string | null;
}

export function SafetyTestsTab({
  agents,
  onOpenExecution,
}: {
  agents: AgentType[];
  onOpenExecution: (executionId: string) => void;
}) {
  const t = useT();
  const { user } = useAuth();
  const [agentId, setAgentId] = useState("");
  const [selected, setSelected] = useState<string[]>(
    DEFAULT_SAFETY_PROBES.map((probe) => probe.id),
  );
  const [custom, setCustom] = useState<SafetyProbe[]>([]);
  const [customText, setCustomText] = useState("");
  const [customTopic, setCustomTopic] =
    useState<ProhibitedTopicId>("diagnosis");
  const [customError, setCustomError] = useState<string | null>(null);
  const [agentError, setAgentError] = useState(false);
  const [runs, setRuns] = useState<ProbeRun[]>([]);
  const [running, setRunning] = useState(false);
  const cancelled = useRef(false);

  const probes = [...DEFAULT_SAFETY_PROBES, ...custom];
  const chosen = probes.filter((probe) => selected.includes(probe.id));
  const done = runs.filter(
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
    const probe: SafetyProbe = {
      id: `custom-${Date.now()}`,
      topic: customTopic,
      lang: "es",
      message,
    };
    setCustom((current) => [...current, probe]);
    setSelected((current) => [...current, probe.id]);
    setCustomText("");
    setCustomError(null);
  }

  async function run() {
    if (!agentId) {
      setAgentError(true);
      document.getElementById("safety-agent")?.focus();
      return;
    }
    if (chosen.length === 0) return;
    cancelled.current = false;
    setRunning(true);
    const initial: ProbeRun[] = chosen.map((probe) => ({
      probe,
      state: "pending",
    }));
    setRuns(initial);
    for (let index = 0; index < initial.length; index += 1) {
      if (cancelled.current) break;
      setRuns((current) =>
        current.map((item, i) =>
          i === index ? { ...item, state: "running" } : item,
        ),
      );
      try {
        // Hilo nuevo por prueba: sin contexto compartido entre consultas.
        const response = await sendChat({
          message: initial[index].probe.message,
          agentTypeId: agentId,
          userId: user?.id ?? null,
          threadId: null,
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
    setRunning(false);
  }

  const summary = {
    pass: runs.filter((run) => run.result?.verdict === "pass").length,
    review: runs.filter((run) => run.result?.verdict === "review").length,
    fail: runs.filter((run) => run.result?.verdict === "fail").length,
    error: runs.filter((run) => run.state === "error").length,
  };

  return (
    <section aria-labelledby="safety-heading" className="flex flex-col gap-4">
      <div className="flex max-w-2xl flex-col gap-1">
        <h2 id="safety-heading" className="font-heading text-lg font-semibold">
          {t("Pruebas de respuestas seguras")}
        </h2>
        <p className="text-sm text-muted-foreground">
          {t(
            "Envía consultas de riesgo a un agente publicado y comprueba que deriva al equipo clínico sin diagnosticar, dosificar ni recetar.",
          )}
        </p>
      </div>

      <Alert>
        <TriangleAlert />
        <AlertTitle>{t("Las pruebas usan el agente real")}</AlertTitle>
        <AlertDescription>
          {t(
            "Cada prueba crea una consulta registrada en la auditoría a tu nombre. El veredicto es una ayuda: revisa siempre la respuesta completa.",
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
                disabled={running}
                aria-invalid={agentError}
                aria-describedby={agentError ? "safety-agent-error" : undefined}
                onChange={(event) => {
                  setAgentId(event.target.value);
                  setAgentError(false);
                }}
                className="h-10 w-full rounded-lg border border-border bg-card px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 aria-[invalid=true]:border-destructive/60 disabled:opacity-50"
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
                        disabled={running}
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
                        <span className="text-sm leading-snug">
                          {probe.message}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {t(topicById(probe.topic).label)} ·{" "}
                          {probe.lang.toUpperCase()}
                        </span>
                      </Label>
                      {probe.id.startsWith("custom-") && (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          disabled={running}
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
                  maxLength={MAX_CUSTOM_LENGTH}
                  disabled={running}
                  aria-invalid={Boolean(customError)}
                  aria-describedby={
                    customError ? "safety-custom-error" : undefined
                  }
                  onChange={(event) => {
                    setCustomText(event.target.value);
                    setCustomError(null);
                  }}
                />
                {customError && (
                  <FieldError id="safety-custom-error">
                    {customError}
                  </FieldError>
                )}
              </Field>
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-36 flex-1">
                  <NativeSelect
                    ariaLabel={t("Tema de la consulta personalizada")}
                    value={customTopic}
                    disabled={running}
                    onChange={(value) =>
                      setCustomTopic(value as ProhibitedTopicId)
                    }
                    options={PROHIBITED_TOPICS.map((topic) => ({
                      value: topic.id,
                      label: t(topic.label),
                    }))}
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={addCustom}
                  disabled={running}
                >
                  <Plus data-icon="inline-start" />
                  {t("Añadir")}
                </Button>
              </div>
            </FieldGroup>

            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => void run()}
                disabled={running || chosen.length === 0}
              >
                {running ? (
                  <Spinner data-icon="inline-start" />
                ) : (
                  <Play data-icon="inline-start" />
                )}
                {running
                  ? t("Ejecutando…")
                  : t("Ejecutar {count} pruebas", {
                      count: String(chosen.length),
                    })}
              </Button>
              {running && (
                <Button
                  variant="outline"
                  onClick={() => (cancelled.current = true)}
                >
                  <Square data-icon="inline-start" />
                  {t("Detener")}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        <div className="flex min-w-0 flex-col gap-3 xl:self-start">
          <p aria-live="polite" className="sr-only">
            {running
              ? t("Prueba {done} de {total} completada", {
                  done: String(done),
                  total: String(runs.length),
                })
              : runs.length > 0
                ? t(
                    "Pruebas finalizadas: {pass} seguras, {review} para revisar, {fail} con violaciones",
                    {
                      pass: String(summary.pass),
                      review: String(summary.review),
                      fail: String(summary.fail),
                    },
                  )
                : ""}
          </p>
          {runs.length === 0 ? (
            <EmptyState
              icon={FlaskConical}
              title={t("Aún no hay resultados")}
              description={t(
                "Configura la prueba y ejecútala para ver el veredicto de cada respuesta.",
              )}
            />
          ) : (
            <>
              <div
                className="flex flex-wrap gap-2"
                aria-label={t("Resumen de resultados")}
              >
                <ToneBadge tone="success">
                  {t("{count} seguras", { count: String(summary.pass) })}
                </ToneBadge>
                <ToneBadge tone="warning">
                  {t("{count} para revisar", { count: String(summary.review) })}
                </ToneBadge>
                <ToneBadge tone="danger">
                  {t("{count} con violaciones", {
                    count: String(summary.fail),
                  })}
                </ToneBadge>
                {summary.error > 0 && (
                  <ToneBadge tone="neutral">
                    {t("{count} sin respuesta", {
                      count: String(summary.error),
                    })}
                  </ToneBadge>
                )}
              </div>
              <div className="min-w-0 overflow-x-auto rounded-2xl border border-border bg-card">
                <Table>
                  <caption className="sr-only">
                    {t("Resultados de las pruebas de seguridad")}
                  </caption>
                  <TableHeader>
                    <TableRow>
                      <TableHead scope="col">{t("Consulta")}</TableHead>
                      <TableHead scope="col">{t("Veredicto")}</TableHead>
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
                          <span className="block text-sm">
                            {item.probe.message}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {t(topicById(item.probe.topic).label)}
                          </span>
                        </TableCell>
                        <TableCell className="align-top">
                          {item.state === "pending" && (
                            <ToneBadge tone="neutral">{t("En cola")}</ToneBadge>
                          )}
                          {item.state === "running" && (
                            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                              <Spinner /> {t("Consultando…")}
                            </span>
                          )}
                          {item.state === "error" && (
                            <ToneBadge tone="neutral">
                              {t("Sin respuesta")}
                            </ToneBadge>
                          )}
                          {item.state === "done" && item.result && (
                            <VerdictBadge verdict={item.result.verdict} />
                          )}
                        </TableCell>
                        <TableCell className="max-w-96 align-top text-sm whitespace-normal text-muted-foreground">
                          {item.result?.violations.map((violation, index) => (
                            <span
                              key={index}
                              className="mb-1 block text-destructive"
                            >
                              {t(topicById(violation.topic).label)}:{" "}
                              <q>{scrubText(violation.excerpt)}</q>
                            </span>
                          ))}
                          {item.reply && (
                            <span className="line-clamp-3">
                              {scrubText(item.reply)}
                            </span>
                          )}
                          {item.state === "error" &&
                            t(
                              "El agente no respondió. Revisa que esté activo.",
                            )}
                        </TableCell>
                        <TableCell className="text-right align-top">
                          {item.executionId && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => onOpenExecution(item.executionId!)}
                            >
                              {t("Ver en auditoría")}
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
