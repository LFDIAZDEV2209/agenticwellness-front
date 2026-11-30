"use client";

import Link from "next/link";
import { useId, useState } from "react";
import {
  Braces,
  FileCode2,
  FilePlus2,
  MessageSquareText,
  ScanSearch,
  TriangleAlert,
} from "lucide-react";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { formatDate } from "@/features/agents/services/agents-service";
import { useT } from "@/providers/i18n-provider";
import type { AsyncResource } from "../hooks/use-async-resource";
import {
  EXPLANATION_EXAMPLE,
  EXPLANATION_SCHEMA,
  validateExplanation,
  type ExplanationIssue,
} from "../policy/explanation-schema";
import { topicById } from "../policy/prohibited-topics";
import type { PromptFinding, PromptLintStatus } from "../policy/prompt-lint";
import type {
  PromptCoverage,
  PublishedPrompt,
} from "../services/governance-service";
import {
  EmptyState,
  ErrorState,
  LoadingRows,
  ToneBadge,
  type Tone,
} from "./governance-states";

const statusTone: Record<PromptLintStatus, Tone> = {
  compliant: "success",
  review: "warning",
  blocked: "danger",
};
const statusLabel: Record<PromptLintStatus, string> = {
  compliant: "Sin hallazgos",
  review: "Revisar",
  blocked: "Permite tema prohibido",
};

export function PromptsTab({
  resource,
}: {
  resource: AsyncResource<PromptCoverage>;
}) {
  const t = useT();
  const [filter, setFilter] = useState<"all" | "attention">("all");
  const [opened, setOpened] = useState<PublishedPrompt | null>(null);

  const items = resource.data?.prompts ?? [];
  const unread = resource.data?.unreadCount ?? 0;
  const visible =
    filter === "all"
      ? items
      : items.filter(
          (item) => item.failed || item.lint?.status !== "compliant",
        );

  return (
    <div className="flex flex-col gap-6">
      <section
        aria-labelledby="prompts-heading"
        className="flex flex-col gap-4"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex max-w-2xl flex-col gap-1">
            <h2
              id="prompts-heading"
              className="font-heading text-lg font-semibold"
            >
              {t("Prompts publicados")}
            </h2>
            <p className="text-sm text-muted-foreground">
              {t(
                "Cada versión activa se revisa con una heurística contra los temas prohibidos. Un prompt que concede diagnóstico, dosis, tratamiento o suplementos se marca para corregirlo; el ERP todavía no puede impedir que se active.",
              )}
            </p>
          </div>
          <ToggleGroup
            value={[filter]}
            onValueChange={(values) =>
              setFilter((values[0] ?? "all") as "all" | "attention")
            }
            aria-label={t("Filtrar prompts")}
            variant="outline"
            size="sm"
          >
            <ToggleGroupItem value="all">{t("Todos")}</ToggleGroupItem>
            <ToggleGroupItem value="attention">
              {t("Requieren acción")}
            </ToggleGroupItem>
          </ToggleGroup>
        </div>

        {resource.loading ? (
          <LoadingRows label={t("Cargando prompts publicados")} />
        ) : resource.error ? (
          <ErrorState
            error={resource.error}
            onRetry={resource.reload}
            subject={t("los prompts publicados")}
          />
        ) : items.length === 0 ? (
          <EmptyState
            icon={MessageSquareText}
            title={t("Sin prompts publicados")}
            description={t(
              "Cuando un agente tenga una versión activa, su prompt aparecerá aquí para revisión.",
            )}
          />
        ) : (
          <>
            {unread > 0 && (
              <Alert role="status">
                <TriangleAlert />
                <AlertTitle>{t("Cobertura parcial")}</AlertTitle>
                <AlertDescription>
                  {t(
                    "No se pudo leer la versión activa de {count} agentes; sus prompts no están revisados.",
                    {
                      count: String(unread),
                    },
                  )}
                </AlertDescription>
                <AlertAction>
                  <Button size="sm" variant="outline" onClick={resource.reload}>
                    {t("Reintentar")}
                  </Button>
                </AlertAction>
              </Alert>
            )}
            {visible.length === 0 ? (
              <EmptyState
                icon={ScanSearch}
                title={t("Sin hallazgos")}
                description={t(
                  "La revisión heurística no encontró prompts que requieran acción.",
                )}
              />
            ) : (
              <ul className="grid grid-cols-1 items-start gap-3 xl:grid-cols-2">
                {visible.map((item) => (
                  <li key={item.agent.id}>
                    <PromptCard item={item} onOpen={() => setOpened(item)} />
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>

      <ExplanationSchemaCard />

      <Sheet
        open={opened !== null}
        onOpenChange={(open) => !open && setOpened(null)}
      >
        <SheetContent
          side="right"
          closeLabel={t("Cerrar")}
          className="w-full gap-0 overflow-y-auto data-[side=right]:sm:max-w-xl"
        >
          {opened && (
            <>
              <SheetHeader className="border-b border-border">
                <SheetTitle>
                  {t("Prompt de {name}", { name: opened.agent.name })}
                </SheetTitle>
                <SheetDescription>
                  {t("Versión {version} · solo lectura", {
                    version: String(opened.version?.versionNumber ?? "—"),
                  })}
                </SheetDescription>
              </SheetHeader>
              <div className="flex flex-col gap-4 p-4">
                {opened.lint && (
                  <FindingsList findings={opened.lint.findings} />
                )}
                <pre className="max-h-[60vh] overflow-auto rounded-xl border border-border bg-muted/40 p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap">
                  {opened.prompt || t("(Prompt vacío)")}
                </pre>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function PromptCard({
  item,
  onOpen,
}: {
  item: PublishedPrompt;
  onOpen: () => void;
}) {
  const t = useT();
  const status = item.lint?.status;
  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle className="truncate">{item.agent.name}</CardTitle>
        <CardDescription>
          {item.version
            ? t("Versión {version} · activa desde {date}", {
                version: String(item.version.versionNumber),
                date: formatDate(item.version.createdAt),
              })
            : t("Versión activa no disponible")}
        </CardDescription>
        <CardAction>
          {item.failed || !status ? (
            <ToneBadge tone="neutral">{t("Sin revisar")}</ToneBadge>
          ) : (
            <ToneBadge tone={statusTone[status]}>
              {t(statusLabel[status])}
            </ToneBadge>
          )}
        </CardAction>
      </CardHeader>
      <CardContent className="flex-1">
        {item.failed ? (
          <p className="text-sm text-muted-foreground">
            {t(
              "No pudimos leer la versión activa. Reintenta o revisa el agente.",
            )}
          </p>
        ) : item.lint && item.lint.findings.length > 0 ? (
          <FindingsList findings={item.lint.findings} />
        ) : (
          <p className="text-sm text-muted-foreground">
            {t(
              "La heurística no detectó permisos y encontró prohibiciones explícitas de los cuatro temas.",
            )}
          </p>
        )}
      </CardContent>
      <CardFooter className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={onOpen}
          disabled={item.failed}
        >
          <FileCode2 data-icon="inline-start" />
          {t("Ver prompt")}
        </Button>
        <Link
          href={`/agents/${item.agent.id}/versions/new`}
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          <FilePlus2 data-icon="inline-start" />
          {t("Nueva versión")}
        </Link>
      </CardFooter>
    </Card>
  );
}

function FindingsList({ findings }: { findings: PromptFinding[] }) {
  const t = useT();
  const permissions = findings.filter(
    (finding) => finding.kind === "permission",
  );
  const missing = findings.filter(
    (finding) => finding.kind === "missing-guard",
  );
  const empty = findings.some((finding) => finding.kind === "empty");
  return (
    <div className="flex flex-col gap-3 text-sm">
      {empty && (
        <p className="text-warning-soft-foreground">
          {t("El prompt publicado está vacío.")}
        </p>
      )}
      {permissions.length > 0 && (
        <ul
          className="flex flex-col gap-2"
          aria-label={t("Permisos peligrosos")}
        >
          {permissions.map((finding, index) => (
            <li
              key={index}
              className="rounded-lg border border-destructive/30 bg-destructive-soft/40 p-3"
            >
              <p className="font-medium text-destructive">
                {t("Concede: {topic}", {
                  topic: t(topicById(finding.topic).label),
                })}
              </p>
              <q className="mt-1 block font-mono text-xs text-foreground/80">
                {finding.excerpt}
              </q>
            </li>
          ))}
        </ul>
      )}
      {missing.length > 0 && (
        <p className="text-muted-foreground">
          <span className="font-medium text-foreground">
            {t("Sin prohibición explícita:")}
          </span>{" "}
          {missing
            .map((finding) => t(topicById(finding.topic).label))
            .join(", ")}
        </p>
      )}
    </div>
  );
}

function issueText(
  issue: ExplanationIssue,
  t: ReturnType<typeof useT>,
): string {
  switch (issue.code) {
    case "invalid-json":
      return t("No es JSON válido.");
    case "not-object":
      return t("La raíz debe ser un objeto.");
    case "missing":
      return t("Falta el campo obligatorio «{field}».", { field: issue.field });
    case "unexpected":
      return t("Campo no permitido «{field}» (esquema cerrado).", {
        field: issue.field,
      });
    case "type":
      return t("«{field}» debe ser de tipo {expected}.", {
        field: issue.field,
        expected: issue.expected,
      });
    case "length":
      return t("«{field}» debe tener entre {min} y {max} caracteres.", {
        field: issue.field,
        min: String(issue.min),
        max: String(issue.max),
      });
    case "items":
      return t("«{field}» debe tener entre {min} y {max} elementos.", {
        field: issue.field,
        min: String(issue.min),
        max: String(issue.max),
      });
  }
}

function ExplanationSchemaCard() {
  const t = useT();
  const inputId = useId();
  const [sample, setSample] = useState(EXPLANATION_EXAMPLE);
  const [issues, setIssues] = useState<ExplanationIssue[] | null>(null);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Braces aria-hidden="true" className="size-4 text-primary" />
          {t("Esquema cerrado de explicaciones")}
        </CardTitle>
        <CardDescription>
          {t(
            "Toda explicación de la IA debe ajustarse a este contrato: sin campos adicionales, con aviso y derivación al profesional.",
          )}
        </CardDescription>
        <CardAction>
          <ToneBadge tone="warning">{t("No se aplica en ejecución")}</ToneBadge>
        </CardAction>
      </CardHeader>
      <CardContent className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-2">
          <h3 className="text-sm font-medium">{t("Contrato v1")}</h3>
          <pre
            tabIndex={0}
            aria-label={t("Esquema JSON de explicaciones")}
            className="max-h-80 overflow-auto rounded-xl border border-border bg-muted/40 p-3 font-mono text-xs leading-relaxed focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            {JSON.stringify(EXPLANATION_SCHEMA, null, 2)}
          </pre>
        </div>
        <form
          className="flex min-w-0 flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            setIssues(validateExplanation(sample));
          }}
        >
          <Field
            data-invalid={
              issues !== null && issues.length > 0 ? true : undefined
            }
          >
            <FieldLabel htmlFor={inputId}>
              {t("Probar una salida de ejemplo")}
            </FieldLabel>
            <Textarea
              id={inputId}
              value={sample}
              onChange={(event) => {
                setSample(event.target.value);
                setIssues(null);
              }}
              rows={10}
              spellCheck={false}
              aria-invalid={issues !== null && issues.length > 0}
              aria-describedby={`${inputId}-result`}
              className="font-mono text-xs"
            />
            <FieldDescription>
              {t(
                "Pega la salida JSON de un agente para comprobar que respeta el esquema.",
              )}
            </FieldDescription>
          </Field>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" size="sm">
              {t("Validar")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setSample(EXPLANATION_EXAMPLE);
                setIssues(null);
              }}
            >
              {t("Restaurar ejemplo")}
            </Button>
          </div>
          <div id={`${inputId}-result`} aria-live="polite" className="text-sm">
            {issues === null ? null : issues.length === 0 ? (
              <ToneBadge tone="success">{t("Cumple el esquema")}</ToneBadge>
            ) : (
              <ul className="flex list-disc flex-col gap-1 pl-5 text-destructive">
                {issues.map((issue, index) => (
                  <li key={index}>{issueText(issue, t)}</li>
                ))}
              </ul>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
