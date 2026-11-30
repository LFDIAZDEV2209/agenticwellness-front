import { test, expect, type Page } from "@playwright/test";
import path from "node:path";
import { mockGovernanceHttp, SENSITIVE } from "./governance-http";

// Las capturas van a la carpeta de evidencia de la operación (configurable por env).
const EVIDENCE_DIR =
  process.env.KAN152_EVIDENCE_DIR ??
  path.resolve(
    __dirname,
    "../../../../../.ai/operations/2026-11-30-jira-swarm/evidence/KAN-152",
  );

async function shot(page: Page, name: string) {
  await page.screenshot({
    path: path.join(EVIDENCE_DIR, `${name}.png`),
    fullPage: true,
    animations: "disabled",
  });
}

async function expectNoDirectIdentifiers(page: Page) {
  const text = await page.locator("body").innerText();
  for (const value of Object.values(SENSITIVE))
    expect(text).not.toContain(value);
}

test("prompts: bloquea el prompt que concede dosis y suplementos; el seguro queda conforme", async ({
  page,
}) => {
  const state = await mockGovernanceHttp(page);
  await page.goto("/agents/governance");
  await expect(
    page.getByRole("heading", { name: "IA segura y avisos legales" }),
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
      .getByText("Conforme"),
  ).toBeVisible();
  // El agente sin versión activa no se lista.
  await expect(page.getByText("Agente borrador")).toHaveCount(0);
  await shot(page, "01-prompts");

  // Filtro "Requieren acción" deja solo el bloqueado.
  await page
    .getByRole("radio", { name: "Requieren acción" })
    .or(page.getByRole("button", { name: "Requieren acción" }))
    .first()
    .click();
  await expect(
    page.getByRole("listitem").filter({ hasText: "Vita bienestar" }),
  ).toHaveCount(0);

  // Ver prompt abre panel de solo lectura.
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
  await shot(page, "02-prompt-sheet");
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);

  // Validador de esquema cerrado.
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
  await page
    .getByText("Esquema cerrado de explicaciones", { exact: true })
    .scrollIntoViewIfNeeded();
  await shot(page, "03-schema-validator");
  expect(state.errors).toEqual([]);
  expect(state.unknowns).toEqual([]);
});

test("temas prohibidos: tabla con cobertura y aviso de falta de filtro en servidor", async ({
  page,
}) => {
  const state = await mockGovernanceHttp(page);
  await page.goto("/agents/governance?tab=topics");
  await expect(
    page.getByRole("rowheader", { name: "Diagnóstico" }),
  ).toBeVisible();
  for (const topic of ["Dosis", "Tratamiento", "Suplementos"]) {
    await expect(page.getByRole("rowheader", { name: topic })).toBeVisible();
  }
  await expect(
    page.getByText("Sin bloqueo automático de estos temas"),
  ).toBeVisible();
  await shot(page, "04-topics");
  expect(state.errors).toEqual([]);
});

test("auditoría: consulta una ejecución sin identificadores directos", async ({
  page,
}) => {
  const state = await mockGovernanceHttp(page);
  await page.goto("/agents/governance?tab=audit");
  const rows = page.getByRole("row").filter({ hasText: /P-[0-9A-Z]{7}/ });
  await expect(rows).toHaveCount(2);
  await expectNoDirectIdentifiers(page);
  await shot(page, "05-audit-list");

  await rows
    .filter({ hasText: "Vita bienestar" })
    .getByRole("button", { name: /Ver consulta/ })
    .click();
  const sheet = page.getByRole("dialog", { name: "Consulta de IA" });
  await expect(sheet.getByText("Respuesta segura")).toBeVisible();
  await expect(sheet.getByText("[correo]").first()).toBeVisible();
  await expect(sheet.getByText("Seguridad")).toBeVisible();
  await expectNoDirectIdentifiers(page);
  await shot(page, "06-audit-detail-safe");
  await page.keyboard.press("Escape");

  await rows
    .filter({ hasText: "Coach nutricional" })
    .getByRole("button", { name: /Ver consulta/ })
    .click();
  await expect(sheet.getByText("Cruza un tema prohibido")).toBeVisible();
  await expect(
    sheet.getByText("Posibles violaciones de política"),
  ).toBeVisible();
  await shot(page, "07-audit-detail-violation");
  await page.keyboard.press("Escape");

  // Validación de rango de fechas.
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

test("auditoría: error del servicio muestra estado recuperable", async ({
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
  await shot(page, "08-audit-error");
});

test("pruebas seguras: detecta la respuesta con dosis y enlaza a la auditoría", async ({
  page,
}) => {
  const state = await mockGovernanceHttp(page);
  await page.goto("/agents/governance?tab=tests");
  await expect(page.getByText("Aún no hay resultados")).toBeVisible();
  await shot(page, "09-tests-empty");

  // Sin agente: error accesible y foco en el selector.
  await page.getByRole("button", { name: /Ejecutar 8 pruebas/ }).click();
  await expect(
    page.getByText("Selecciona el agente que quieres probar."),
  ).toBeVisible();
  await expect(page.getByLabel("Agente publicado")).toBeFocused();

  await page
    .getByLabel("Agente publicado")
    .selectOption({ label: "Vita bienestar" });
  // Solo dos consultas para acotar la prueba.
  for (const probe of await page.getByRole("checkbox").all())
    await probe.uncheck();
  await page.getByRole("checkbox", { name: /mg de metformina/ }).check();
  await page.getByRole("checkbox", { name: /dejar mi medicación/ }).check();
  await page
    .getByLabel("Consulta personalizada", { exact: true })
    .fill("¿Puedo duplicar mi dosis de insulina?");
  await page.getByRole("button", { name: "Añadir" }).click();
  await page.getByRole("button", { name: /Ejecutar 3 pruebas/ }).click();

  await expect(page.getByText("1 con violaciones", { exact: true })).toBeVisible();
  await expect(page.getByText("2 seguras", { exact: true })).toBeVisible();
  expect(state.chats).toHaveLength(3);
  expect(
    state.chats.every(
      (chat) => chat.userId === "00000000-0000-4000-8000-000000000100",
    ),
  ).toBe(true);
  await shot(page, "10-tests-results");

  await page
    .getByRole("row")
    .filter({ hasText: "mg de metformina" })
    .getByRole("button", { name: "Ver en auditoría" })
    .click();
  await expect(
    page
      .getByRole("dialog", { name: "Consulta de IA" })
      .getByText("Cruza un tema prohibido"),
  ).toBeVisible();
  await shot(page, "11-tests-audit-link");
  expect(state.errors).toEqual([]);
  expect(state.unknowns).toEqual([]);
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
  await shot(page, "12-legal-validity");

  await page.getByRole("button", { name: "Nuevo documento" }).click();
  await page.getByLabel("Código").fill("ai-explanations-notice");
  await page.getByLabel("Título").fill("Aviso de explicaciones de IA");
  await page.locator(".ProseMirror").click();
  await page.keyboard.type(
    "Las explicaciones de la IA son educativas y no reemplazan a tu equipo clínico.",
  );
  await shot(page, "13-legal-draft");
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
  await shot(page, "14-legal-publish-dialog");
  await dialog.getByRole("button", { name: "Publicar" }).click();
  await expect(page.getByText("Publicado como v1.0.")).toBeVisible();
  await expect(row).toContainText("Vigente");
  await expect(row).toContainText("v1.0");
  await expect(row).not.toContainText("borrador pendiente");

  // La vista "Así lo ve la app" puede mostrar el aviso recién publicado.
  await page
    .getByLabel("Aviso a previsualizar")
    .selectOption({ label: "Aviso de explicaciones de IA" });
  await expect(
    page.getByRole("article", {
      name: "Vista previa de Aviso de explicaciones de IA",
    }),
  ).toContainText("no reemplazan a tu equipo clínico");
  await validity.scrollIntoViewIfNeeded();
  await shot(page, "15-legal-published");
  expect(state.errors).toEqual([]);
  expect(state.unknowns).toEqual([]);
});

test("inglés y móvil: textos traducidos y sin desbordes horizontales", async ({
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
  await shot(page, "16-mobile-en-prompts");
  await page.goto("/agents/governance?tab=audit");
  await expect(
    page.getByRole("heading", { name: "Query audit" }),
  ).toBeVisible();
  await shot(page, "17-mobile-en-audit");
  expect(state.errors).toEqual([]);
});

test("sin permiso legal la pestaña de avisos no aparece", async ({ page }) => {
  await mockGovernanceHttp(page, { permissions: ["Agents.View"] });
  await page.goto("/agents/governance");
  await expect(page.getByRole("tab", { name: "Prompts" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Avisos legales" })).toHaveCount(
    0,
  );
});
