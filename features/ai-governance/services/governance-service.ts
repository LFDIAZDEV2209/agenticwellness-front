import {
  fetchAgentTypes,
  fetchVersions,
} from "@/features/agents/services/agents-service";
import { parseRuntimeConfig } from "@/features/agents/services/version-config-utils";
import type { AgentType, AgentTypeVersion } from "@/features/agents/types";
import {
  listAllLegalDocumentVersions,
  listLegalDocuments,
} from "@/features/settings/services/legal-documents-service";
import type {
  DocumentVersionListItem,
  LegalDocumentSummary,
} from "@/features/settings/types/legal-documents";
import { lintPrompt, type PromptLintResult } from "../policy/prompt-lint";

export interface PublishedPrompt {
  agent: AgentType;
  version: AgentTypeVersion | null;
  /** Prompt efectivo publicado: sistema + instrucciones extra. */
  prompt: string;
  lint: PromptLintResult | null;
  /** La versión activa no se pudo leer. */
  failed: boolean;
}

const MAX_AGENTS = 100;

/** Lee las versiones activas de todos los agentes y revisa sus prompts. */
export async function loadPublishedPrompts(): Promise<PublishedPrompt[]> {
  const page = await fetchAgentTypes(1, MAX_AGENTS);
  const published = page.data.filter((agent) => agent.activeVersionId);
  const results = await Promise.allSettled(
    published.map((agent) => fetchVersions(agent.id)),
  );
  return published.map((agent, index) => {
    const result = results[index];
    if (result.status === "rejected") {
      return { agent, version: null, prompt: "", lint: null, failed: true };
    }
    const version =
      result.value.find((item) => item.id === agent.activeVersionId) ?? null;
    if (!version)
      return { agent, version: null, prompt: "", lint: null, failed: true };
    const config = parseRuntimeConfig(version.config);
    const prompt = [config.systemPrompt, config.extraPrompt]
      .filter(Boolean)
      .join("\n\n");
    return { agent, version, prompt, lint: lintPrompt(prompt), failed: false };
  });
}

export interface LegalValidity {
  document: LegalDocumentSummary;
  /** Versión publicada vigente, si existe. */
  current: DocumentVersionListItem | null;
  /** Borradores posteriores a la versión vigente. */
  pendingDrafts: number;
}

/** Combina documentos y versiones para mostrar la vigencia de cada aviso. */
export async function loadLegalValidity(): Promise<LegalValidity[]> {
  const [documents, versions] = await Promise.all([
    listLegalDocuments(),
    listAllLegalDocumentVersions(),
  ]);
  return documents.map((document) => {
    const own = versions.filter(
      (version) => version.documentId === document.id,
    );
    const current =
      own.find((version) => version.isCurrent && version.isPublished) ?? null;
    const pendingDrafts = own.filter(
      (version) =>
        !version.isPublished &&
        (!current || version.createdAt > current.createdAt),
    ).length;
    return { document, current, pendingDrafts };
  });
}
