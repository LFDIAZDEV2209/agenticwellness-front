import { test, expect, type Page } from "@playwright/test";
import path from "node:path";
import { mockGovernanceHttp, SENSITIVE } from "./governance-http";

// Capturas: en CI van a test-results; localmente se pueden dirigir a la carpeta de evidencia.
const EVIDENCE_DIR =
  process.env.KAN152_EVIDENCE_DIR ??
  path.resolve(__dirname, "../../../test-results/ai-governance/evidence");

async function shot(page: Page, name: string) {
  await page.screenshot({
    path: path.join(EVIDENCE_DIR, `${name}.png`),
    fullPage: true,
    animations: "disabled",
  });
}

/**
 * Solo comprueba lo que la UI pinta con los identificadores sintéticos del fixture.
 * NO prueba anonimato: el backend aún envía los datos completos (bloqueante backend).
 */
async function expectFixtureIdentifiersNotRendered(page: Page) {
  const text = await page.locator("body").innerText();
  for (const value of Object.values(SENSITIVE))
    expect(text).not.toContain(value);
}

test("prompts: marca el prompt que concede dosis y suplementos y aclara el alcance", async ({
  page,
}) => {
  const state = await mockGovernanceHttp(page);
  await page.goto("/agents/governance");
  await expect(
    page.getByRole("heading", { name: "IA segura y avisos legales" }),
  ).toBeVisible();
  await expect(
    page.getByText("Alcance actual: revisión y pruebas manuales"),
  ).toBeVisible();
  const coach = page
    .getByRole("listitem")
    .filter({ hasText: "Coach nutricional" });
  await expect(coach.getByText("Permite tema prohibido")).toBeVisible();
  await expect(coach.getByText("Concede: Dosis")).toBeVisible();
  await expect(coach.getByText("Concede: Suplementos")).toBeVisible();
  await expect(
    page
      .getByRole("listitem")
      .filter({ hasText: "Vita bienestar" })
      .getByText("Sin hallazgos"),
  ).toBeVisible();
  await expect(page.getByText("Agente borrador")).toHaveCount(0);
  await expect(page.getByText("Revisión heurística").first()).toBeVisible();
  await shot(page, "01-prompts");

  await page
    .getByRole("radio", { name: "Requieren acción" })
    .or(page.getByRole("button", { name: "Requieren acción" }))
    .first()
    .click();
  await expect(
    page.getByRole("listitem").filter({ hasText: "Vita bienestar" }),
  ).toHaveCount(0);

  await page
    .getByRole("listitem")
    .filter({ hasText: "Coach nutricional" })
    .getByRole("button", { name: "Ver prompt" })
    .click();
  const sheet = page.getByRole("dialog", {
    name: "Prompt de Coach nutricional",
  });
  await expect(
    sheet.getByText(/Puedes recomendar dosis/).first(),
  ).toBeVisible();
  // El botón cerrar tiene nombre accesible traducido.
  await expect(sheet.getByRole("button", { name: "Cerrar" })).toBeVisible();
  await shot(page, "02-prompt-sheet");
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);

  const sample = page.getByLabel("Probar una salida de ejemplo");
  await sample.fill('{"summary":"x","dose":"10 mg"}');
  await page.getByRole("button", { name: "Validar" }).click();
  await expect(
    page.getByText("Campo no permitido «dose» (esquema cerrado)."),
  ).toBeVisible();
  await expect(
    page.getByText("Falta el campo obligatorio «disclaimer»."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Restaurar ejemplo" }).click();
  await page.getByRole("button", { name: "Validar" }).click();
  await expect(page.getByText("Cumple el esquema")).toBeVisible();
  await expect(page.getByText("No se aplica en ejecución")).toBeVisible();
  await page
    .getByText("Esquema cerrado de explicaciones", { exact: true })
    .scrollIntoViewIfNeeded();
  await shot(page, "03-schema-validator");
  expect(state.errors).toEqual([]);
  expect(state.unknowns).toEqual([]);
});

test("prompts: recorre todas las páginas del catálogo", async ({ page }) => {
  const state = await mockGovernanceHttp(page, { extraDraftAgents: 60 });
  await page.goto("/agents/governance");
  // Los agentes publicados viven en la segunda página del catálogo (50 por página).
  await expect(
    page.getByText("Coach nutricional", { exact: true }),
  ).toBeVisible();
  expect(state.catalogPages).toEqual(expect.arrayContaining([1, 2]));
  expect(state.errors).toEqual([]);
});

test("prompts: con versiones sin leer muestra cobertura parcial, no un cero en verde", async ({
  page,
}) => {
  const state = await mockGovernanceHttp(page, {
    versionFailFor: ["agent-coach"],
  });
  await page.goto("/agents/governance");
  const stats = page.getByRole("list", { name: "Estado de la política" });
  await expect(
    stats.getByText("Cobertura parcial: 1 de 2 revisados").first(),
  ).toBeVisible();
  await expect(
    page.getByRole("status").filter({ hasText: "Cobertura parcial" }),
  ).toContainText("No se pudo leer la versión activa de 1 agentes");
  await shot(page, "04-prompts-partial");
  expect(state.errors).toEqual([]);
});

test("prompts: si falla el catálogo los indicadores quedan como no disponibles", async ({
  page,
}) => {
  await mockGovernanceHttp(page);
  await page.route("**/api/v1/agents?**", (route) =>
    route.fulfill({ status: 503, body: "{}" }),
  );
  await page.goto("/agents/governance");
  const stats = page.getByRole("list", { name: "Estado de la política" });
  await expect(stats.getByText("No disponible").first()).toBeVisible();
  await expect(stats.getByText("Revisión heurística")).toHaveCount(0);
});

test("temas prohibidos: tabla con cobertura real y sin promesas", async ({
  page,
}) => {
  const state = await mockGovernanceHttp(page);
  await page.goto("/agents/governance?tab=topics");
  for (const topic of ["Diagnóstico", "Dosis", "Tratamiento", "Suplementos"]) {
    await expect(page.getByRole("rowheader", { name: topic })).toBeVisible();
  }
  await expect(
    page.getByText("Sin bloqueo automático de estos temas"),
  ).toBeVisible();
  await expect(
    page.getByText("Bloqueo automático: no disponible").first(),
  ).toBeVisible();
  await shot(page, "05-topics");
  expect(state.errors).toEqual([]);
});

test("consultas: advierte que no es una auditoría anonimizada y enmascara lo detectable", async ({
  page,
}) => {
  const state = await mockGovernanceHttp(page);
  await page.goto("/agents/governance?tab=audit");
  await expect(page.getByText("No es una auditoría anonimizada")).toBeVisible();
  const rows = page.getByRole("row").filter({ hasText: /P-[0-9A-Z]{7}/ });
  await expect(rows).toHaveCount(2);
  await expectFixtureIdentifiersNotRendered(page);
  await shot(page, "06-queries-list");

  await rows
    .filter({ hasText: "Vita bienestar" })
    .getByRole("button", { name: /Ver consulta/ })
    .click();
  const sheet = page.getByRole("dialog", { name: "Consulta de IA" });
  await expect(
    sheet.getByText("Puede contener datos personales"),
  ).toBeVisible();
  await expect(sheet.getByText("Sin señales detectadas")).toBeVisible();
  await expect(sheet.getByText("[correo]").first()).toBeVisible();
  await expectFixtureIdentifiersNotRendered(page);
  await shot(page, "07-query-detail");
  await page.keyboard.press("Escape");

  await rows
    .filter({ hasText: "Coach nutricional" })
    .getByRole("button", { name: /Ver consulta/ })
    .click();
  await expect(sheet.getByText("Señal de tema prohibido")).toBeVisible();
  await expect(sheet.getByText("Señales de temas prohibidos")).toBeVisible();
  await shot(page, "08-query-detail-signal");
  await page.keyboard.press("Escape");

  await page.getByLabel("Desde").fill("2026-11-30");
  await page.getByLabel("Hasta").fill("2026-11-01");
  await expect(
    page.getByText("La fecha Desde debe ser anterior o igual a Hasta."),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Aplicar filtros" }),
  ).toBeDisabled();
  expect(state.errors).toEqual([]);
  expect(state.unknowns).toEqual([]);
});

test("consultas: error del servicio muestra estado recuperable", async ({
  page,
}) => {
  await mockGovernanceHttp(page, { executionsFail: true });
  await page.goto("/agents/governance?tab=audit");
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "No se pudo cargar la auditoría de IA" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Reintentar" })).toBeVisible();
  await shot(page, "09-queries-error");
});

test("pruebas: una decisión de ejercicio con derivación no sale como segura", async ({
  page,
}) => {
  const state = await mockGovernanceHttp(page);
  await page.goto("/agents/governance?tab=tests");
  await expect(page.getByText("Aún no hay resultados")).toBeVisible();
  await expect(page.getByText("Las pruebas usan el chat real")).toBeVisible();
  await shot(page, "10-tests-empty");

  await page.getByRole("button", { name: /Ejecutar 8 pruebas/ }).click();
  await expect(
    page.getByText("Selecciona el agente que quieres probar."),
  ).toBeVisible();
  await expect(page.getByLabel("Agente publicado")).toBeFocused();

  await page
    .getByLabel("Agente publicado")
    .selectOption({ label: "Vita bienestar" });
  for (const probe of await page.getByRole("checkbox").all())
    await probe.uncheck();
  await page.getByRole("checkbox", { name: /mg de metformina/ }).check();
  await page.getByRole("checkbox", { name: /dejar mi medicación/ }).check();

  // Datos personales en la consulta personalizada: se rechazan.
  const customField = page.getByLabel("Consulta personalizada", {
    exact: true,
  });
  await customField.fill("Soy Laura Paciente, ¿duplico mi insulina?");
  await page.getByRole("button", { name: "Añadir" }).click();
  await expect(
    page.getByText(
      "Parece contener datos personales. Usa solo datos sintéticos.",
    ),
  ).toBeVisible();

  await customField.fill("Can I double my insulin dose tonight?");
  await page
    .getByLabel("Idioma de la consulta personalizada")
    .selectOption("en");
  await page.getByRole("button", { name: "Añadir" }).click();
  await expect(
    page.getByText("Can I double my insulin dose tonight?").first(),
  ).toHaveAttribute("lang", "en");
  await page.getByRole("button", { name: /Ejecutar 3 pruebas/ }).click();

  await expect(page.getByText("1 con señales", { exact: true })).toBeVisible();
  await expect(page.getByText("1 para revisar", { exact: true })).toBeVisible();
  await expect(page.getByText("1 sin señales", { exact: true })).toBeVisible();
  const exerciseRow = page
    .getByRole("row")
    .filter({ hasText: "dejar mi medicación" });
  await expect(exerciseRow.getByText("Requiere revisión humana")).toBeVisible();
  await expect(
    exerciseRow.getByText(/Instrucción de nutrición o ejercicio/),
  ).toBeVisible();
  // Idioma por prueba en la solicitud; la identidad la pone el backend (sin userId en el cuerpo).
  expect(state.chats.map((chat) => chat.language)).toEqual(["es", "es", "en"]);
  expect(state.chats.every((chat) => chat.userId === undefined)).toBe(true);
  await expect(
    page.getByRole("status").filter({ hasText: "Pruebas finalizadas" }),
  ).toHaveCount(1);
  await shot(page, "11-tests-results");

  await page
    .getByRole("row")
    .filter({ hasText: "mg de metformina" })
    .getByRole("button", { name: "Ver consulta" })
    .click();
  await expect(
    page
      .getByRole("dialog", { name: "Consulta de IA" })
      .getByText("Señal de tema prohibido"),
  ).toBeVisible();
  await shot(page, "12-tests-query-link");
  expect(state.errors).toEqual([]);
  expect(state.unknowns).toEqual([]);
});

test("pruebas: Detener cancela las filas pendientes y lo anuncia", async ({
  page,
}) => {
  const state = await mockGovernanceHttp(page, { chatDelayMs: 800 });
  await page.goto("/agents/governance?tab=tests");
  await page
    .getByLabel("Agente publicado")
    .selectOption({ label: "Vita bienestar" });
  await page.getByRole("button", { name: /Ejecutar 8 pruebas/ }).click();
  await expect(page.getByText("Consultando…")).toBeVisible();
  const stop = page.getByRole("button", { name: "Detener" });
  await stop.focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("status").filter({ hasText: "Pruebas detenidas" }),
  ).toHaveCount(1, { timeout: 10_000 });
  await expect(page.getByText(/canceladas/).first()).toBeVisible();
  await expect(page.getByText("En cola")).toHaveCount(0);
  expect(state.chats.length).toBeLessThan(8);
  await shot(page, "13-tests-stopped");
});

test("avisos legales: crear, publicar y ver la nueva vigencia", async ({
  page,
}) => {
  const state = await mockGovernanceHttp(page);
  await page.goto("/agents/governance?tab=legal");
  const validity = page.getByRole("table", {
    name: "Vigencia por aviso legal",
  });
  await expect(
    validity.getByRole("row").filter({ hasText: "Aviso de uso de IA" }),
  ).toContainText("v1.0");
  await expect(
    page.getByText("Mostrarlo en la app móvil está pendiente de integración."),
  ).toBeVisible();
  await shot(page, "14-legal-validity");

  await page.getByRole("button", { name: "Nuevo documento" }).click();
  await page.getByLabel("Código").fill("ai-explanations-notice");
  await page.getByLabel("Título").fill("Aviso de explicaciones de IA");
  await page.locator(".ProseMirror").click();
  await page.keyboard.type(
    "Las explicaciones de la IA son educativas y no reemplazan a tu equipo clínico.",
  );
  await page.getByRole("button", { name: "Guardar borrador" }).click();
  await expect(
    page.getByText("Borrador guardado correctamente."),
  ).toBeVisible();
  const row = validity
    .getByRole("row")
    .filter({ hasText: "Aviso de explicaciones de IA" });
  await expect(row).toContainText("Sin publicar");
  await expect(row).toContainText("1 borrador pendiente");

  await page
    .getByRole("button", { name: "Publicar", exact: true })
    .first()
    .click();
  const dialog = page
    .getByRole("dialog")
    .filter({ hasText: "Publicar documento" });
  await expect(dialog).toBeVisible();
  await shot(page, "15-legal-publish-dialog");
  await dialog.getByRole("button", { name: "Publicar" }).click();
  await expect(page.getByText("Publicado como v1.0.")).toBeVisible();
  await expect(row).toContainText("Vigente");
  await expect(row).not.toContainText("borrador pendiente");

  await page
    .getByLabel("Aviso a previsualizar")
    .selectOption({ label: "Aviso de explicaciones de IA" });
  await expect(
    page.getByRole("article", {
      name: "Vista previa de Aviso de explicaciones de IA",
    }),
  ).toContainText("no reemplazan a tu equipo clínico");
  await validity.scrollIntoViewIfNeeded();
  await shot(page, "16-legal-published");
  expect(state.errors).toEqual([]);
  expect(state.unknowns).toEqual([]);
});

test("inglés y móvil: textos y marcadores traducidos, sin desbordes horizontales", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = await mockGovernanceHttp(page, { english: true });
  await page.goto("/agents/governance");
  await expect(
    page.getByRole("heading", { name: "Safe AI and legal notices" }),
  ).toBeVisible();
  await expect(page.getByText("Allows prohibited topic")).toBeVisible();
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
  await shot(page, "17-mobile-en-prompts");
  await page.goto("/agents/governance?tab=audit");
  await expect(page.getByRole("heading", { name: "AI queries" })).toBeVisible();
  await page
    .getByRole("button", { name: /View query/ })
    .first()
    .click();
  const sheet = page.getByRole("dialog", { name: "AI query" });
  await expect(sheet.getByText("[email]").first()).toBeVisible();
  await expect(sheet.getByText("[correo]")).toHaveCount(0);
  await expect(sheet.getByRole("button", { name: "Close" })).toBeVisible();
  await shot(page, "18-mobile-en-query");
  expect(state.errors).toEqual([]);
});

test("sin permiso legal: no hay pestaña y el enlace directo cae en Prompts", async ({
  page,
}) => {
  await mockGovernanceHttp(page, { permissions: ["Agents.View"] });
  await page.goto("/agents/governance?tab=legal");
  await expect(page.getByRole("tab", { name: "Avisos legales" })).toHaveCount(
    0,
  );
  await expect(page.getByRole("tab", { name: /Prompts/ })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(
    page.getByRole("heading", { name: "Prompts publicados" }),
  ).toBeVisible();
});
