"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Ban,
  FileCheck2,
  FlaskConical,
  Info,
  MessageSquareText,
  ScrollText,
  ShieldCheck,
} from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { AgentType } from "@/features/agents/types";
import { cn } from "@/lib/utils";
import { useAppContext } from "@/providers/context-provider";
import { useT } from "@/providers/i18n-provider";
import { useAsyncResource } from "../hooks/use-async-resource";
import { PROHIBITED_TOPICS } from "../policy/prohibited-topics";
import {
  fetchAllAgents,
  loadLegalValidity,
  loadPublishedPrompts,
} from "../services/governance-service";
import { AUDIT_PERMISSION } from "../services/execution-audit-service";
import { AuditTab } from "./audit-tab";
import { ExecutionDetailSheet } from "./execution-detail-sheet";
import { LegalTab } from "./legal-tab";
import { PromptsTab } from "./prompts-tab";
import { SafetyTestsTab } from "./safety-tests-tab";
import { TopicsTab } from "./topics-tab";

const TABS = ["prompts", "topics", "audit", "tests", "legal"] as const;
type TabId = (typeof TABS)[number];

function isTab(value: string | null): value is TabId {
  return TABS.includes(value as TabId);
}

type StatTone = "success" | "warning" | "danger" | "neutral";

export function AiGovernancePage() {
  const t = useT();
  const { can } = useAppContext();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const canLegal = can("LegalDocuments.View");
  const canAudit = can(AUDIT_PERMISSION);
  const requested = searchParams.get("tab");
  // Un enlace directo a una pestaña sin permiso cae en la primera permitida.
  const tab: TabId =
    isTab(requested) && (requested !== "legal" || canLegal)
      ? requested
      : "prompts";
  const [executionId, setExecutionId] = useState<string | null>(null);
  const tabStrip = useRef<HTMLDivElement>(null);

  // En móvil la barra de pestañas se desplaza: mantener visible la pestaña activa.
  useEffect(() => {
    tabStrip.current
      ?.querySelector<HTMLElement>("[role=tab][aria-selected=true]")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [tab]);

  const prompts = useAsyncResource(loadPublishedPrompts, "prompts");
  const agents = useAsyncResource(fetchAllAgents, "agents");
  const legal = useAsyncResource(
    () => (canLegal ? loadLegalValidity() : Promise.resolve([])),
    `legal:${canLegal}`,
  );

  const changeTab = useCallback(
    (value: unknown) => {
      const next = isTab(String(value)) ? String(value) : "prompts";
      const params = new URLSearchParams(searchParams.toString());
      params.set("tab", next);
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const agentList: AgentType[] = useMemo(
    () => agents.data ?? [],
    [agents.data],
  );
  const agentName = useCallback(
    (agentTypeId: string | null) =>
      agentTypeId === "base"
        ? t("Agente base")
        : (agentList.find((agent) => agent.id === agentTypeId)?.name ?? t("Agente sin nombre")),
    [agentList, t],
  );
  const publishedAgents = useMemo(
    () =>
      (prompts.data?.prompts ?? [])
        .filter((item) => !item.failed)
        .map((item) => item.agent),
    [prompts.data],
  );

  const items = prompts.data?.prompts ?? [];
  const blocked = items.filter(
    (item) => item.lint?.status === "blocked",
  ).length;
  const review = items.filter((item) => item.lint?.status === "review").length;
  const unread = prompts.data?.unreadCount ?? 0;
  const publishedCount = prompts.data?.publishedCount ?? 0;
  const vigentes = legal.data?.filter((item) => item.current).length ?? 0;

  /**
   * Nunca se muestra "0 con éxito" si faltan datos: sin catálogo es "no disponible"
   * y con versiones sin leer es "cobertura parcial".
   */
  function promptStat(
    count: number,
    foundTone: StatTone,
  ): { value: string; tone: StatTone; note: string } {
    if (prompts.loading) return { value: "…", tone: "neutral", note: "" };
    if (prompts.error || !prompts.data)
      return { value: "—", tone: "warning", note: t("No disponible") };
    if (unread > 0) {
      return {
        value: String(count),
        tone: count > 0 ? foundTone : "warning",
        note: t("Cobertura parcial: {read} de {total} revisados", {
          read: String(publishedCount - unread),
          total: String(publishedCount),
        }),
      };
    }
    return {
      value: String(count),
      tone: count > 0 ? foundTone : "success",
      note: t("Revisión heurística"),
    };
  }

  const blockedStat = promptStat(blocked, "danger");
  const reviewStat = promptStat(review, "warning");

  const tabs: {
    id: TabId;
    label: string;
    icon: typeof Ban;
    hidden?: boolean;
    badge?: string;
  }[] = [
    {
      id: "prompts",
      label: t("Prompts"),
      icon: MessageSquareText,
      badge:
        prompts.loading || prompts.error
          ? undefined
          : String(blocked + review + unread),
    },
    { id: "topics", label: t("Temas prohibidos"), icon: Ban },
    { id: "audit", label: t("Auditoría"), icon: ScrollText },
    { id: "tests", label: t("Pruebas de respuestas"), icon: FlaskConical },
    {
      id: "legal",
      label: t("Avisos legales"),
      icon: FileCheck2,
      hidden: !canLegal,
    },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-5 p-4 sm:p-6">
      <PageHeader
        title={t("IA segura y avisos legales")}
        description={t(
          "Revisa prompts publicados, temas prohibidos, consultas de IA y avisos legales vigentes.",
        )}
        icon={ShieldCheck}
      />

      <Alert>
        <Info />
        <AlertTitle>
          {t("Alcance actual: revisión y pruebas manuales")}
        </AlertTitle>
        <AlertDescription>
          {t(
            "La revisión de prompts y las pruebas son heurísticas de apoyo: todavía no impiden activar un prompt ni bloquean respuestas en ejecución. La auditoría sí llega redactada desde el servidor.",
          )}
        </AlertDescription>
      </Alert>

      <ul
        aria-label={t("Estado de la política")}
        className="grid grid-cols-2 gap-3 lg:grid-cols-4"
      >
        <PolicyStat
          label={t("Prompts que conceden temas prohibidos")}
          {...blockedStat}
        />
        <PolicyStat label={t("Prompts por revisar")} {...reviewStat} />
        <PolicyStat
          label={t("Temas prohibidos")}
          value={String(PROHIBITED_TOPICS.length)}
          tone="neutral"
        />
        <PolicyStat
          label={t("Avisos legales vigentes")}
          value={
            !canLegal
              ? "—"
              : legal.loading
                ? "…"
                : legal.error
                  ? "—"
                  : String(vigentes)
          }
          tone={
            canLegal && !legal.loading && (legal.error || vigentes === 0)
              ? "warning"
              : "neutral"
          }
          note={
            !canLegal ? t("Sin permiso") : legal.error ? t("No disponible") : ""
          }
        />
      </ul>

      <Tabs
        value={tab}
        onValueChange={changeTab}
        className="flex min-w-0 flex-col gap-5"
      >
        <div ref={tabStrip} className="-mx-1 snap-x overflow-x-auto px-1 pb-1">
          <TabsList
            aria-label={t("Secciones de IA segura")}
            className="max-w-none justify-start"
          >
            {tabs
              .filter((item) => !item.hidden)
              .map(({ id, label, icon: Icon, badge }) => (
                <TabsTrigger key={id} value={id}>
                  <Icon data-icon="inline-start" aria-hidden="true" />
                  {label}
                  {badge !== undefined && badge !== "0" && (
                    <span className="ml-1 rounded-full bg-warning-soft px-1.5 text-[11px] font-semibold text-warning-soft-foreground tabular-nums">
                      <span className="sr-only">
                        {t("requieren atención:")}{" "}
                      </span>
                      {badge}
                    </span>
                  )}
                </TabsTrigger>
              ))}
          </TabsList>
        </div>
        <TabsContent value="prompts">
          <PromptsTab resource={prompts} />
        </TabsContent>
        <TabsContent value="topics">
          <TopicsTab />
        </TabsContent>
        <TabsContent value="audit">
          <AuditTab
            canAudit={canAudit}
            agents={agentList}
            agentName={agentName}
            onOpenExecution={setExecutionId}
          />
        </TabsContent>
        <TabsContent value="tests">
          <SafetyTestsTab
            agents={publishedAgents}
            canAudit={canAudit}
            onOpenExecution={setExecutionId}
          />
        </TabsContent>
        {canLegal && (
          <TabsContent value="legal">
            <LegalTab resource={legal} />
          </TabsContent>
        )}
      </Tabs>

      <ExecutionDetailSheet
        executionId={executionId}
        agentName={agentName}
        onClose={() => setExecutionId(null)}
      />
    </div>
  );
}

const statTone: Record<StatTone, string> = {
  success: "border-success/30",
  warning: "border-warning/40",
  danger: "border-destructive/40",
  neutral: "border-border",
};

const statDot: Record<StatTone, string> = {
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-destructive",
  neutral: "bg-muted-foreground/40",
};

function PolicyStat({
  label,
  value,
  tone,
  note,
}: {
  label: string;
  value: string;
  tone: StatTone;
  note?: string;
}) {
  return (
    <li
      className={cn(
        "flex min-w-0 flex-col gap-1 rounded-2xl border bg-card p-3 sm:p-4",
        statTone[tone],
      )}
    >
      <span className="flex items-center gap-2 text-xs leading-snug text-muted-foreground">
        <span
          aria-hidden="true"
          className={cn("size-2 shrink-0 rounded-full", statDot[tone])}
        />
        {label}
      </span>
      <span className="font-heading text-xl font-bold tabular-nums sm:text-2xl">
        {value}
      </span>
      {note && <span className="text-xs text-muted-foreground">{note}</span>}
    </li>
  );
}
