import { expect, test, type Page } from "@playwright/test";

// Estimación previa a publicar (AWA-141) con API simulada: ninguna petición sale a servicios reales.
const draftPath = "/api/v1/erp/motor365/parameters/drafts";
const hash = "a".repeat(64);
const draft = {
  id: "draft-impact", contentKind: "parameters", reason: "Ajuste de piso energético", parameters: { floorF: 1300, step: 100 },
  hash, baseVersion: 4, createdBy: "qa-publisher", mayApprove: true, status: "pending", publishedVersion: null, approval: null, revocation: null,
};
const patients = [
  { id: "person-a", firstName: "Lucía", lastName: "Prueba", email: "a@example.invalid", medicalRecordNumber: "MRN-A" },
  { id: "person-b", firstName: "Luis", lastName: "Ensayo", email: "b@example.invalid", medicalRecordNumber: null },
];
const nutrition = (kcal: number) => ({ kcal, proteinG: 110, carbsG: 180, fatG: 55, fiberG: 28, waterMl: 2400 });
const state = (kcal: number, deload = false) => ({ nutrition: nutrition(kcal), scheduledBreak: false, deload, exerciseMinutes: 40 });
const impact = (overrides: Record<string, unknown> = {}) => ({
  draftId: draft.id, draftHash: hash, draftStatus: "pending", baseVersion: 4, currentVersion: 4, prospectiveVersion: 5, appliesDraft: true,
  days: [
    { day: 21, before: state(1400), after: state(1300) },
    { day: 22, before: state(1500), after: state(1500) },
    { day: 23, before: state(1400), after: state(1400, true) },
  ],
  ...overrides,
});

type ImpactReply = { status?: number; json: unknown; wait?: Promise<void> };

async function mockApi(page: Page, permissions: string[], impacts: Record<string, () => ImpactReply>) {
  const calls: { method: string; path: string; search: string }[] = [];
  await page.route("**/api/**", async route => {
    const req = route.request();
    const url = new URL(req.url());
    calls.push({ method: req.method(), path: url.pathname, search: url.search });
    const reply = (json: unknown, status = 200) => route.fulfill({ json, status });
    if (url.pathname === "/api/auth/refresh") return reply({ accessToken: "synthetic-impact-test", expiresIn: 3600 });
    if (url.pathname === "/api/auth/me") return reply({
      id: "qa-reviewer", email: "qa@example.invalid", firstName: "Andrea", lastName: "Morales", roles: ["content_reviewer"], permissions,
    });
    if (url.pathname === "/api/v1/me/context") return reply({ userId: "qa-reviewer", clinics: [], onboardingCompleted: true, employeeStatus: "Active" });
    if (url.pathname === draftPath) return reply([draft]);
    if (url.pathname === "/api/v1/erp/motor365/parameters/versions/4") return reply({ parameters: { floorF: 1400, step: 100 } });
    if (url.pathname === "/api/v1/patients") {
      const term = url.searchParams.get("search") ?? "";
      const data = patients.filter(row => `${row.firstName} ${row.lastName}`.toLowerCase().includes(term.toLowerCase()));
      return reply({ data, total: data.length, page: 1, pageSize: 5, totalPages: 1 });
    }
    const match = url.pathname.match(/^\/api\/v1\/people\/([^/]+)\/plan\/parameter-impact\/([^/]+)$/);
    if (match) {
      const next = impacts[match[1]]?.();
      if (!next) return reply({ title: "not found" }, 404);
      await next.wait;
      return reply(next.json, next.status ?? 200).catch(() => undefined);
    }
    return reply({});
  });
  return calls;
}

async function openDraft(page: Page) {
  await page.goto("/settings/motor365-parameters");
  const queue = page.getByRole("region", { name: "Revisión profesional de parámetros" });
  await queue.getByRole("button", { name: /Ajuste de piso energético/ }).click();
  return queue.getByRole("region", { name: "Impacto estimado antes de publicar" });
}

async function pick(section: ReturnType<Page["getByRole"]>, term: string, name: RegExp) {
  await section.getByLabel("Buscar persona con plan activo").fill(term);
  await section.getByRole("button", { name }).click();
}

test("estima bajo demanda el plan de una persona y muestra solo los cambios", async ({ page }) => {
  const calls = await mockApi(page, ["Wellness.Content.Approve", "Program.Profile360View"], { "person-a": () => ({ json: impact() }) });
  const section = await openDraft(page);
  await expect(section.getByText("Compara el plan de una sola persona seleccionada, no el de todas.", { exact: false })).toBeVisible();
  await expect(section.getByText("Escribe al menos 2 letras del nombre.")).toBeVisible();
  await expect(section.getByText("Compara los objetivos del motor antes de los ajustes personalizados por IA de esa persona.")).toBeVisible();
  await pick(section, "luc", /Lucía Prueba/);
  await expect(section.getByText("Persona seleccionada", { exact: true })).toBeVisible();
  expect(calls.some(call => call.path.includes("/parameter-impact/"))).toBe(false);
  await section.getByRole("button", { name: "Estimar impacto" }).click();
  await expect(section.getByText("2 de 3 días cambian")).toBeVisible();
  await expect(section.getByText("Hoy · Día 21")).toBeVisible();
  const list = section.getByRole("list").filter({ hasText: "Hoy · Día 21" });
  await expect(list.getByText("Sin cambios")).toHaveCount(1);
  await expect(section.getByText("Calorías").first()).toBeVisible();
  await expect(section.getByText("1300 kcal").or(section.getByText("1.300 kcal")).first()).toBeVisible();
  await section.locator("summary").filter({ hasText: "Ver valores antes y después" }).click();
  await expect(section.getByRole("region", { name: "Valores antes y después por día" })).toBeVisible();
  if (process.env.MOTOR_REVIEW_CAPTURE)
    await page.screenshot({ path: test.info().outputPath("impact-desktop.png"), fullPage: true, animations: "disabled" });
  const search = calls.find(call => call.path === "/api/v1/patients")!;
  expect(new URLSearchParams(search.search).get("pageSize")).toBe("5");
  expect(calls.filter(call => call.method !== "GET" && call.path !== "/api/auth/refresh")).toEqual([]);
  expect(calls.filter(call => call.path.includes("/parameter-impact/")).map(call => call.path))
    .toEqual(["/api/v1/people/person-a/plan/parameter-impact/draft-impact"]);
});

test("descarta la respuesta de una persona que ya no está seleccionada", async ({ page }) => {
  let release!: () => void;
  const slow = new Promise<void>(resolve => { release = resolve; });
  await mockApi(page, ["Wellness.Content.Approve", "Program.Profile360View"], {
    "person-a": () => ({ json: impact(), wait: slow }),
    "person-b": () => ({ json: impact({ days: [{ day: 21, before: state(1400), after: state(1400) }] }) }),
  });
  const section = await openDraft(page);
  await pick(section, "luc", /Lucía Prueba/);
  await section.getByRole("button", { name: "Estimar impacto" }).click();
  await expect(section.getByRole("status", { name: "Calculando estimación" })).toBeVisible();
  await section.getByRole("button", { name: "Cambiar persona" }).click();
  await pick(section, "luis", /Luis Ensayo/);
  release();
  await expect(section.getByText("2 de 3 días cambian")).toHaveCount(0);
  await section.getByRole("button", { name: "Estimar impacto" }).click();
  await expect(section.getByText("Ningún día cambia en este plan con el borrador.")).toBeVisible();
  await expect(section.getByText("2 de 3 días cambian")).toHaveCount(0);
});

test("presenta respuestas ajenas, desactualizadas, prohibidas o sin plan", async ({ page }) => {
  const queue: ImpactReply[] = [
    { json: impact({ draftHash: "b".repeat(64) }) },
    { json: impact({ currentVersion: 5 }) },
    { status: 403, json: { title: "forbidden" } },
    { status: 404, json: { title: "no active plan" } },
    { status: 409, json: { title: "stale" } },
  ];
  await mockApi(page, ["Wellness.Content.Approve", "Program.Profile360View"], { "person-a": () => queue.shift()! });
  const section = await openDraft(page);
  await pick(section, "luc", /Lucía Prueba/);
  await section.getByRole("button", { name: "Estimar impacto" }).click();
  await expect(section.getByRole("alert")).toHaveText("La estimación recibida no corresponde a este borrador y se descartó.");
  await expect(section.getByText("Hoy · Día 21")).toHaveCount(0);
  await section.getByRole("button", { name: "Reintentar" }).click();
  await expect(section.getByRole("alert")).toContainText("Se publicó otra versión después de crear este borrador");
  await section.getByRole("button", { name: "Volver a estimar" }).click();
  await expect(section.getByRole("alert")).toHaveText("No tienes acceso al plan de esta persona.");
  await section.getByRole("button", { name: "Volver a estimar" }).click();
  await expect(section.getByRole("alert")).toHaveText("Esta persona no tiene un plan activo o la estimación no está disponible.");
  await section.getByRole("button", { name: "Volver a estimar" }).click();
  await expect(section.getByRole("alert")).toHaveText("El borrador o la versión vigente cambiaron. Vuelve a cargar la bandeja antes de estimar.");
});

test("sin Perfil 360 no busca personas y en móvil no desborda", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const calls = await mockApi(page, ["Wellness.Content.Approve"], {});
  const section = await openDraft(page);
  await expect(section.getByText("Necesitas acceso a Perfil 360 para estimar el impacto en el plan de una persona.")).toBeVisible();
  await expect(section.getByLabel("Buscar persona con plan activo")).toHaveCount(0);
  expect(calls.some(call => call.path === "/api/v1/patients")).toBe(false);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("en móvil la estimación no desborda la página", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockApi(page, ["Wellness.Content.Approve", "Program.Profile360View"], { "person-a": () => ({ json: impact() }) });
  const section = await openDraft(page);
  await pick(section, "luc", /Lucía Prueba/);
  await section.getByRole("button", { name: "Estimar impacto" }).click();
  await expect(section.getByText("2 de 3 días cambian")).toBeVisible();
  await section.locator("summary").filter({ hasText: "Ver valores antes y después" }).click();
  if (process.env.MOTOR_REVIEW_CAPTURE)
    await page.screenshot({ path: test.info().outputPath("impact-mobile.png"), fullPage: true, animations: "disabled" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
