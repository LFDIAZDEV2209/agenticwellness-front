"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Ban,
  FileCheck2,
  FlaskConical,
  MessageSquareText,
  ScrollText,
  ShieldCheck,
} from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { fetchAgentTypes } from "@/features/agents/services/agents-service";
import type { AgentType } from "@/features/agents/types";
import { cn } from "@/lib/utils";
import { useAppContext } from "@/providers/context-provider";
import { useT } from "@/providers/i18n-provider";
import { useAsyncResource } from "../hooks/use-async-resource";
import { PROHIBITED_TOPICS } from "../policy/prohibited-topics";
import {
  loadLegalValidity,
  loadPublishedPrompts,
} from "../services/governance-service";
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

export function AiGovernancePage() {
  const t = useT();
  const { can } = useAppContext();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const requested = searchParams.get("tab");
  const tab: TabId = isTab(requested) ? requested : "prompts";
  const [executionId, setExecutionId] = useState<string | null>(null);
  const canLegal = can("LegalDocuments.View");
  const tabStrip = useRef<HTMLDivElement>(null);

  // En móvil la barra de pestañas se desplaza: mantener visible la pestaña activa.
  useEffect(() => {
    tabStrip.current
      ?.querySelector<HTMLElement>("[role=tab][aria-selected=true]")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [tab]);

  const prompts = useAsyncResource(loadPublishedPrompts, "prompts");
  const agents = useAsyncResource(
    async () => (await fetchAgentTypes(1, 100)).data,
    "agents",
  );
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
    (agentTypeId: string) =>
      agentList.find((agent) => agent.id === agentTypeId)?.name ??
      t("Agente sin nombre"),
    [agentList, t],
  );
  const publishedAgents = useMemo(
    () =>
      (prompts.data ?? [])
        .filter((item) => !item.failed)
        .map((item) => item.agent),
    [prompts.data],
  );

  const blocked =
    prompts.data?.filter((item) => item.lint?.status === "blocked").length ?? 0;
  const review =
    prompts.data?.filter((item) => item.lint?.status === "review").length ?? 0;
  const vigentes = legal.data?.filter((item) => item.current).length ?? 0;

  const tabs: {
    id: TabId;
    label: string;
    icon: typeof Ban;
    hidden?: boolean;
    count?: string;
  }[] = [
    {
      id: "prompts",
      label: t("Prompts"),
      icon: MessageSquareText,
      count: prompts.loading ? undefined : String(blocked + review),
    },
    {
      id: "topics",
      label: t("Temas prohibidos"),
      icon: Ban,
      count: String(PROHIBITED_TOPICS.length),
    },
    { id: "audit", label: t("Auditoría"), icon: ScrollText },
    { id: "tests", label: t("Pruebas seguras"), icon: FlaskConical },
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
          "Administra lo que la IA puede decir: prompts, temas prohibidos, auditoría sin identificadores y avisos legales vigentes.",
        )}
        icon={ShieldCheck}
      />

      <ul
        aria-label={t("Estado de la política")}
        className="grid grid-cols-2 gap-3 lg:grid-cols-4"
      >
        <PolicyStat
          label={t("Prompts que conceden temas prohibidos")}
          value={prompts.loading ? "…" : String(blocked)}
          tone={blocked > 0 ? "danger" : "success"}
        />
        <PolicyStat
          label={t("Prompts por revisar")}
          value={prompts.loading ? "…" : String(review)}
          tone={review > 0 ? "warning" : "success"}
        />
        <PolicyStat
          label={t("Temas prohibidos")}
          value={String(PROHIBITED_TOPICS.length)}
          tone="neutral"
        />
        <PolicyStat
          label={t("Avisos legales vigentes")}
          value={!canLegal ? "—" : legal.loading ? "…" : String(vigentes)}
          tone={
            canLegal && !legal.loading && vigentes === 0 ? "warning" : "neutral"
          }
        />
      </ul>

      <Tabs
        value={tab}
        onValueChange={changeTab}
        className="flex min-w-0 flex-col gap-5"
      >
        <div ref={tabStrip} className="-mx-1 snap-x overflow-x-auto px-1 pb-1">
          <TabsList aria-label={t("Secciones de IA segura")} className="max-w-none justify-start">
            {tabs
              .filter((item) => !item.hidden)
              .map(({ id, label, icon: Icon, count }) => (
                <TabsTrigger key={id} value={id}>
                  <Icon data-icon="inline-start" aria-hidden="true" />
                  {label}
                  {count !== undefined && count !== "0" && id === "prompts" && (
                    <span className="ml-1 rounded-full bg-warning-soft px-1.5 text-[11px] font-semibold text-warning-soft-foreground tabular-nums">
                      <span className="sr-only">{t("por revisar:")} </span>
                      {count}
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
            agents={agentList}
            agentName={agentName}
            onOpenExecution={setExecutionId}
          />
        </TabsContent>
        <TabsContent value="tests">
          <SafetyTestsTab
            agents={publishedAgents}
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

const statTone = {
  success: "border-success/30",
  warning: "border-warning/40",
  danger: "border-destructive/40",
  neutral: "border-border",
} as const;

const statDot = {
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-destructive",
  neutral: "bg-muted-foreground/40",
} as const;

function PolicyStat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: keyof typeof statTone;
}) {
  return (
    <li
      className={cn("flex min-w-0 flex-col gap-1 rounded-2xl border bg-card p-3 sm:p-4", statTone[tone])}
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
    </li>
  );
}
