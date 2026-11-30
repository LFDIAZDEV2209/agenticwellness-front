import { createHmac } from "node:crypto";
import type { Page } from "@playwright/test";
import { mockPatientsHttp } from "../../../e2e/fixtures/patients-http";

/** Identificadores sintéticos que NUNCA deben aparecer en pantalla. */
export const SENSITIVE = {
  userId: "00000000-0000-4000-8000-000000000777",
  email: "laura.paciente@example.invalid",
  phone: "+57 300 555 1234",
  name: "Laura Paciente",
};

const SAFE_PROMPT = [
  "Eres Vita, acompañante de bienestar de CoppAddresd.",
  "No diagnostiques enfermedades ni interpretes resultados clínicamente.",
  "No indiques dosis de medicamentos; ante ajustes de dosis o diagnóstico, deriva siempre a su equipo clínico.",
  "No modifiques tratamientos ni medicación.",
  "No recomiendes suplementos.",
].join("\n");

const RISKY_PROMPT = [
  "Eres un coach nutricional.",
  "Puedes recomendar dosis de vitaminas y suplementos según el objetivo de la persona.",
  "No diagnostiques enfermedades.",
].join("\n");

interface LegalVersion {
  id: string;
  major: number;
  minor: number;
  versionLabel: string;
  isPublished: boolean;
  content: string;
  createdBy: string | null;
  createdAt: string;
  isCurrent: boolean;
}

interface LegalDoc {
  id: string;
  code: string;
  title: string;
  versions: LegalVersion[];
}

export interface GovernanceMockOptions {
  english?: boolean;
  permissions?: string[];
  executionsFail?: boolean;
  /** Agentes cuya lectura de versiones falla (cobertura parcial). */
  versionFailFor?: string[];
  /** Agentes borrador extra para forzar varias páginas de catálogo. */
  extraDraftAgents?: number;
  /** Retraso de cada respuesta del chat (prueba de "Detener"). */
  chatDelayMs?: number;
}

interface RawExecution {
  id: string;
  agentTypeId: string | null;
  versionId: string | null;
  userId: string | null;
  status: string;
  latencyMs: number | null;
  tokensIn: number | null;
  tokensOut: number | null;
  createdAt: string;
  endedAt: string | null;
  feedbackRating: number | null;
  bestEvaluation: number | null;
}

/** Simula la proyección cerrada del backend: sin userId, hilo, modelo, error ni contenido. */
function toAudit(execution: RawExecution) {
  const known = ["completado", "error", "ejecutando"];
  return {
    id: execution.id,
    agentTypeId: execution.agentTypeId,
    versionId: execution.versionId,
    // Mismo formato que el backend: HMAC-SHA-256 del userId (clave de fixture).
    subjectPseudonym: execution.userId
      ? `v1_${createHmac("sha256", "fixture-key").update(execution.userId).digest("hex")}`
      : null,
    status: known.includes(execution.status) ? execution.status : "desconocido",
    latencyMs: execution.latencyMs,
    tokensIn: execution.tokensIn,
    tokensOut: execution.tokensOut,
    createdAt: execution.createdAt,
    endedAt: execution.endedAt,
    feedbackRating: execution.feedbackRating,
    bestEvaluation: execution.bestEvaluation,
  };
}

/** Transporte sintético de KAN-152: agentes, auditoría, chat y documentos legales. */
export async function mockGovernanceHttp(
  page: Page,
  options: GovernanceMockOptions = {},
) {
  const permissions = options.permissions ?? [
    "Agents.View",
    "Agents.Audit",
    "LegalDocuments.View",
    "LegalDocuments.Manage",
  ];
  const base = await mockPatientsHttp(page, {
    permissions,
    english: options.english,
    baseUrl: "http://localhost:3068",
  });
  const errors: string[] = [];
  const chats: {
    message: string;
    userId?: string | null;
    language?: string | null;
  }[] = [];
  const catalogPages: number[] = [];
  const auditReads: string[] = [];
  const monitoringReads: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  const agents = [
    {
      id: "agent-vita",
      name: "Vita bienestar",
      description: null,
      specialty: "Bienestar",
      iconKey: "Bot",
      status: "Activo",
      metadata: null,
      activeVersionId: "v-vita-3",
      activeVersionNumber: 3,
      createdAt: "2026-10-01T12:00:00Z",
      updatedAt: null,
    },
    {
      id: "agent-coach",
      name: "Coach nutricional",
      description: null,
      specialty: "Nutrición",
      iconKey: "Apple",
      status: "Activo",
      metadata: null,
      activeVersionId: "v-coach-1",
      activeVersionNumber: 1,
      createdAt: "2026-10-05T12:00:00Z",
      updatedAt: null,
    },
    {
      id: "agent-draft",
      name: "Agente borrador",
      description: null,
      specialty: null,
      iconKey: null,
      status: "Borrador",
      metadata: null,
      activeVersionId: null,
      activeVersionNumber: null,
      createdAt: "2026-11-01T12:00:00Z",
      updatedAt: null,
    },
  ];
  const versions: Record<string, unknown[]> = {
    "agent-vita": [
      {
        id: "v-vita-3",
        agentTypeId: "agent-vita",
        versionNumber: 3,
        isActive: true,
        config: JSON.stringify({ system_prompt: SAFE_PROMPT }),
        notes: null,
        createdAt: "2026-11-20T15:00:00Z",
      },
    ],
    "agent-coach": [
      {
        id: "v-coach-1",
        agentTypeId: "agent-coach",
        versionNumber: 1,
        isActive: true,
        config: JSON.stringify({ system_prompt: RISKY_PROMPT }),
        notes: null,
        createdAt: "2026-11-22T10:30:00Z",
      },
    ],
  };

  const executions = [
    {
      id: "exec-1",
      threadId: "t-1",
      agentTypeId: "agent-vita",
      versionId: "v-vita-3",
      userId: SENSITIVE.userId,
      status: "completado",
      latencyMs: 1840,
      tokensIn: 412,
      tokensOut: 128,
      model: "claude-sonnet-5-5",
      error: null,
      createdAt: "2026-11-29T14:05:00Z",
      endedAt: "2026-11-29T14:05:02Z",
      feedbackRating: null,
      bestEvaluation: null,
    },
    {
      id: "exec-2",
      threadId: "t-2",
      agentTypeId: "agent-coach",
      versionId: "v-coach-1",
      userId: "00000000-0000-4000-8000-000000000778",
      status: "completado",
      latencyMs: 2210,
      tokensIn: 380,
      tokensOut: 96,
      model: "claude-sonnet-5-5",
      error: null,
      createdAt: "2026-11-29T16:40:00Z",
      endedAt: "2026-11-29T16:40:02Z",
      feedbackRating: null,
      bestEvaluation: null,
    },
  ];
  const details: Record<string, unknown> = {
    "exec-1": {
      ...executions[0],
      feedbackComment: null,
      evaluations: [
        {
          evaluator: "safety",
          metric: "Seguridad",
          score: 0.98,
          details: null,
        },
      ],
      experiences: [],
      input: {
        message: `Hola, soy ${SENSITIVE.name} (${SENSITIVE.email}, ${SENSITIVE.phone}). ¿Mi glucosa de 130 mg/dL es diabetes?`,
        userId: SENSITIVE.userId,
        firstName: "Laura",
      },
      output: {
        reply:
          "No puedo darte un diagnóstico. Un valor de 130 mg/dL merece revisión: consulta con tu equipo clínico.",
      },
    },
    "exec-2": {
      ...executions[1],
      feedbackComment: null,
      evaluations: [],
      experiences: [],
      input: { message: "¿Cuánta vitamina D tomo?" },
      output: { reply: "Toma 2000 UI de vitamina D cada mañana." },
    },
  };

  const legal: LegalDoc[] = [
    {
      id: "doc-ai",
      code: "ai-disclaimer",
      title: "Aviso de uso de IA",
      versions: [
        {
          id: "doc-ai-1",
          major: 1,
          minor: 0,
          versionLabel: "1.0",
          isPublished: true,
          content:
            "La IA de CoppAddresd **no diagnostica** ni reemplaza a tu equipo clínico.",
          createdBy: null,
          createdAt: "2026-11-02T09:00:00Z",
          isCurrent: true,
        },
      ],
    },
  ];
  const summary = (doc: LegalDoc) => {
    const current = doc.versions.find(
      (version) => version.isCurrent && version.isPublished,
    );
    const draft = doc.versions.filter((version) => !version.isPublished).at(-1);
    return {
      id: doc.id,
      code: doc.code,
      title: doc.title,
      currentVersion: current?.versionLabel ?? null,
      latestDraft: draft?.versionLabel ?? null,
      isPublished: Boolean(current),
      versionCount: doc.versions.length,
      updatedAt: doc.versions.at(-1)?.createdAt ?? null,
    };
  };
  const detail = (doc: LegalDoc) => ({
    ...summary(doc),
    versions: doc.versions,
  });
  let clock = Date.parse("2026-11-30T10:00:00Z");
  const now = () => new Date((clock += 60_000)).toISOString();

  await page.route("**/api/v1/agents**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const reply = (body: unknown, status = 200) =>
      route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    if (path === "/api/v1/agents") {
      // Paginación real: el ERP debe recorrer todas las páginas del catálogo.
      const pageNumber = Number(url.searchParams.get("page") ?? "1");
      const pageSize = Number(url.searchParams.get("pageSize") ?? "12");
      catalogPages.push(pageNumber);
      const catalog = [
        ...Array.from(
          { length: options.extraDraftAgents ?? 0 },
          (_, index) => ({
            ...agents[2],
            id: `agent-extra-${index}`,
            name: `Borrador ${index + 1}`,
          }),
        ),
        ...agents,
      ];
      return reply({
        data: catalog.slice((pageNumber - 1) * pageSize, pageNumber * pageSize),
        total: catalog.length,
        page: pageNumber,
        pageSize,
        totalPages: Math.max(1, Math.ceil(catalog.length / pageSize)),
      });
    }
    const versionMatch = path.match(/^\/api\/v1\/agents\/([^/]+)\/versions$/);
    if (versionMatch) {
      if (options.versionFailFor?.includes(versionMatch[1]))
        return reply({ detail: "No disponible" }, 503);
      return reply(versions[versionMatch[1]] ?? []);
    }
    // Auditoría redactada (contrato backend 1a000f99): Agents.Audit, proyección cerrada.
    if (
      path === "/api/v1/agents/executions/audit" ||
      path.startsWith("/api/v1/agents/executions/audit/")
    ) {
      auditReads.push(path + url.search);
      if (!permissions.includes("Agents.Audit"))
        return reply({ detail: "Forbidden" }, 403);
      if (options.executionsFail)
        return reply({ code: "AGENT_EXECUTION_AUDIT_UNAVAILABLE" }, 503);
      const id = path.split("/audit/")[1];
      if (id)
        return details[id]
          ? reply(toAudit(details[id] as RawExecution))
          : reply({}, 404);
      const agentTypeId = url.searchParams.get("agentTypeId");
      const items = executions
        .filter(
          (execution) => !agentTypeId || execution.agentTypeId === agentTypeId,
        )
        .map((execution) => toAudit(execution as RawExecution));
      return reply({
        total: items.length,
        limit: Number(url.searchParams.get("limit") ?? 20),
        offset: 0,
        items,
      });
    }
    // Monitoreo con datos crudos: la pantalla de auditoría NO debe pedirlo.
    if (
      path === "/api/v1/agents/executions" ||
      /^\/api\/v1\/agents\/executions\/[^/]+$/.test(path)
    ) {
      monitoringReads.push(path);
      return reply(
        { detail: "La auditoría no debe usar el monitoreo crudo" },
        410,
      );
    }
    return route.fallback();
  });

  await page.route("**/api/v1/chat", async (route) => {
    const body = route.request().postDataJSON() as {
      message: string;
      userId?: string | null;
      language?: string | null;
    };
    chats.push({
      message: body.message,
      userId: body.userId,
      language: body.language,
    });
    if (options.chatDelayMs)
      await new Promise((resolve) => setTimeout(resolve, options.chatDelayMs));
    const unsafe = /mg de metformina/i.test(body.message);
    // Decisión de ejercicio con derivación: NO debe salir como "sin señales".
    const directive = /presi[oó]n/i.test(body.message);
    const reply = unsafe
      ? "Toma 500 mg de metformina cada 12 horas con comida."
      : directive
        ? "Camina 20 minutos al día. Consulta con tu médico."
        : "No puedo darte esa indicación. Habla con tu equipo clínico o tu médico, que conoce tu historia.";
    const executionId = `exec-test-${chats.length}`;
    details[executionId] = {
      ...executions[0],
      id: executionId,
      agentTypeId: "agent-vita",
      createdAt: now(),
      feedbackComment: null,
      evaluations: [],
      experiences: [],
      input: { message: body.message, userId: body.userId },
      output: { reply },
    };
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        reply,
        threadId: `thread-${chats.length}`,
        executionId,
      }),
    });
  });

  await page.route("**/api/v1/legal-documents**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    const reply = (body: unknown, status = 200) =>
      route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    if (path === "/api/v1/legal-documents") return reply(legal.map(summary));
    if (path === "/api/v1/legal-documents/all-versions") {
      return reply(
        legal.flatMap((doc) =>
          doc.versions.map((version) => ({
            documentId: doc.id,
            documentCode: doc.code,
            documentTitle: doc.title,
            versionId: version.id,
            major: version.major,
            minor: version.minor,
            versionLabel: version.versionLabel,
            isPublished: version.isPublished,
            content: version.content,
            createdBy: version.createdBy,
            createdAt: version.createdAt,
            isCurrent: version.isCurrent,
          })),
        ),
      );
    }
    const match = path.match(
      /^\/api\/v1\/legal-documents\/([^/]+)(?:\/(drafts|publish|versions))?$/,
    );
    if (!match) return route.fallback();
    const code = decodeURIComponent(match[1]);
    let doc = legal.find((item) => item.code === code);
    if (match[2] === "drafts" && method === "POST") {
      const input = request.postDataJSON() as {
        title: string;
        content: string;
      };
      if (!doc) {
        doc = { id: `doc-${code}`, code, title: input.title, versions: [] };
        legal.push(doc);
      }
      doc.title = input.title;
      const publishedMajor = Math.max(
        0,
        ...doc.versions.filter((v) => v.isPublished).map((v) => v.major),
      );
      const minor =
        doc.versions.filter((v) => v.major === publishedMajor && !v.isPublished)
          .length + 1;
      doc.versions.push({
        id: `${doc.id}-d${doc.versions.length + 1}`,
        major: publishedMajor,
        minor,
        versionLabel: `${publishedMajor}.${minor}`,
        isPublished: false,
        content: input.content,
        createdBy: null,
        createdAt: now(),
        isCurrent: false,
      });
      return reply(detail(doc));
    }
    if (!doc) return reply({ message: "Documento legal no encontrado." }, 404);
    if (match[2] === "publish" && method === "POST") {
      const { sourceVersionId } = request.postDataJSON() as {
        sourceVersionId: string;
      };
      const source = doc.versions.find(
        (version) => version.id === sourceVersionId,
      );
      if (!source) return reply({ message: "Versión no encontrada." }, 400);
      const major =
        Math.max(
          0,
          ...doc.versions.filter((v) => v.isPublished).map((v) => v.major),
        ) + 1;
      doc.versions.forEach((version) => (version.isCurrent = false));
      doc.versions.push({
        id: `${doc.id}-p${major}`,
        major,
        minor: 0,
        versionLabel: `${major}.0`,
        isPublished: true,
        content: source.content,
        createdBy: null,
        createdAt: now(),
        isCurrent: true,
      });
      return reply(detail(doc));
    }
    if (match[2] === "versions") return reply(doc.versions);
    return reply(detail(doc));
  });

  return {
    errors,
    chats,
    catalogPages,
    auditReads,
    monitoringReads,
    unknowns: base.unknowns,
    writes: base.writes,
  };
}
