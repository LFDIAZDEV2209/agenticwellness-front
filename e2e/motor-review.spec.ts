import { expect, test, type Page } from "@playwright/test";
import type { MotorDraft } from "../features/settings/services/motor-content-review-service";

const actor = "qa-reviewer";
const motorPath = "/api/v1/erp/motor365";
const draftPath = motorPath + "/parameters/drafts";

async function mockReview(page: Page, approval?: Partial<Record<MotorDraft["contentKind"], boolean>>,
  initialize?: (rows: MotorDraft[]) => void) {
  const rows: MotorDraft[] = ([
    ["parameters", "Referencia nutricional de prueba", { floorF: 1400, step: 100 }],
    ["food-catalog", "Alimentos de prueba", { foods: { oats: { es: "Avena integral", en: "Whole oats", kcal: 389, protein: 17, carbs: 66, fat: 7 } }, alternatives: {} }],
    ["exercise-catalog", "Ejercicios de prueba", { exercises: { balance: { guide: {
      es: { n: "Equilibrio con apoyo", s: ["Usa una silla firme."], b: "Respira con calma." },
      en: { n: "Supported balance", s: ["Use a sturdy chair."] },
    } } } }],
    ["legal-notices", "Avisos de prueba", { notices: { diet: { es: "Aviso nutricional de prueba.", en: "Test nutrition notice." } } }],
  ] as const).map(([contentKind, reason, parameters], index) => ({
    id: "draft-" + index, contentKind, reason,
    parameters: parameters as unknown as MotorDraft["parameters"],
    hash: String(index + 1).repeat(64), baseVersion: 1, createdBy: "qa-publisher",
    mayApprove: approval ? approval[contentKind] : true,
    status: "pending", publishedVersion: null, approval: null, revocation: null,
  }));
  initialize?.(rows);
  const writes: { path: string; body: unknown }[] = [];
  await page.route("**/api/**", async route => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const reply = (json: unknown, status = 200) => route.fulfill({ json, status });
    if (path === "/api/auth/refresh") return reply({ accessToken: "synthetic-review-test", expiresIn: 3600 });
    if (path === "/api/auth/me") return reply({
      id: actor, email: "qa@example.invalid", firstName: "Andrea", lastName: "Morales", roles: ["content_reviewer"], permissions: ["Wellness.Content.Approve"],
    });
    if (path === "/api/v1/me/context") return reply({ userId: actor, clinics: [], onboardingCompleted: true, employeeStatus: "Active" });
    if (path === draftPath) return reply(rows);
    if (path === motorPath + "/parameters/versions/1") return reply({ parameters: rows[0].parameters });
    const bundle = rows.find(row => path === motorPath + "/content/" + row.contentKind + "/versions/1");
    if (bundle) return reply({ content: bundle.parameters });
    if (path === draftPath + "/draft-0/approve") {
      const body = req.postDataJSON();
      writes.push({ path, body });
      const row = rows[0];
      row.status = "approved";
      row.approval = {
        reviewerId: actor, licenseNumber: "TEST-149", approvedAt: "2026-11-30T16:00:00.000Z",
        validUntil: body.validUntil, notes: body.notes,
      };
      return reply(row);
    }
    return reply({});
  });
  return writes;
}

test("revisa el contenido sin cambios, firma su huella y conserva el comprobante", async ({ page }) => {
  const writes = await mockReview(page);
  await page.goto("/settings");
  await page.getByRole("link", { name: "Revisión de contenido", exact: true }).click();
  await page.waitForURL("**/settings/motor365-parameters");
  const queue = page.getByRole("region", { name: "Revisión profesional de parámetros" });
  const inbox = queue.getByRole("heading", { name: "Bandeja de revisión" });
  await expect(inbox).toBeVisible();
  for (const [reason, content] of [
    ["Alimentos de prueba", "Avena integral"],
    ["Ejercicios de prueba", "Equilibrio con apoyo"],
    ["Avisos de prueba", "Aviso nutricional de prueba."],
    ["Referencia nutricional de prueba", "Piso energético femenino"],
  ]) {
    const pick = queue.getByRole("button", { name: new RegExp(reason) });
    await pick.focus();
    await page.keyboard.press("Enter");
    const preview = queue.getByRole("region", { name: "Contenido del borrador" });
    await expect(preview.getByText(content, { exact: true }).filter({ visible: true })).toBeVisible();
    if (reason === "Alimentos de prueba") {
      const search = preview.getByRole("searchbox");
      await search.fill("unknown food");
      await expect(preview.getByText("No hay resultados.")).toBeVisible();
      await search.fill("whole oats");
      await expect(preview.getByText("Avena integral", { exact: true })).toBeVisible();
    }
    if (reason === "Ejercicios de prueba") {
      await preview.locator("summary").filter({ hasText: content }).click();
      await expect(preview.getByText("Usa una silla firme.")).toBeVisible();
    }
    await expect(pick).toHaveAttribute("aria-pressed", "true");
  }
  const detail = queue.getByRole("article");
  expect((await detail.boundingBox())!.x).toBeGreaterThan((await inbox.boundingBox())!.x + 160);
  await expect(queue.getByText("Estas versiones tienen los mismos parámetros.")).toBeVisible();
  await expect(queue.getByRole("button", { name: "Publicar revisión" })).toHaveCount(0);
  await queue.getByLabel("Válido hasta", { exact: true }).fill("2030-06-01T12:00");
  await queue.getByLabel("Notas de revisión", { exact: true }).fill("Contenido verificado.");
  if (process.env.MOTOR_REVIEW_CAPTURE)
    await page.screenshot({ path: test.info().outputPath("review-desktop.png"), animations: "disabled" });
  await queue.getByRole("button", { name: "Aprobar revisión" }).click();
  await expect(queue.getByRole("heading", { name: "Aprobación registrada" })).toBeVisible();
  const receipt = queue.getByRole("region", { name: "Aprobación registrada" });
  await expect(receipt).toBeFocused();
  await expect(receipt.getByText("Pendiente de publicación", { exact: true })).toBeVisible();
  await expect(receipt.getByText("Un administrador autorizado debe publicar esta revisión antes de que el contenido cambie en Antares.")).toBeVisible();
  await expect(receipt.getByText("draft-0", { exact: true })).toBeVisible();
  const content = queue.getByRole("region", { name: "Contenido del borrador" });
  expect((await receipt.boundingBox())!.y).toBeLessThan((await content.boundingBox())!.y);
  await expect(queue.getByRole("button", { name: "Aprobar revisión" })).toHaveCount(0);
  await expect(queue.getByRole("button", { name: "Publicar revisión" })).toHaveCount(0);
  await expect(queue.getByText("TEST-149", { exact: true })).toBeVisible();
  await expect(queue.getByText("Contenido verificado.", { exact: true })).toBeVisible();
  if (process.env.MOTOR_REVIEW_CAPTURE)
    await page.screenshot({ path: test.info().outputPath("review-receipt.png"), animations: "disabled" });
  await page.reload();
  await queue.getByRole("button", { name: /Referencia nutricional de prueba/ }).click();
  await expect(receipt.getByText("Pendiente de publicación", { exact: true })).toBeVisible();
  expect(writes).toEqual([{ path: draftPath + "/draft-0/approve", body: {
    hash: "1".repeat(64), validUntil: "2030-06-01T17:00:00.000Z", notes: "Contenido verificado.",
  } }]);
});

test("muestra los avisos en ambos idiomas sin desbordar en móvil", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const writes = await mockReview(page);
  await page.goto("/settings/motor365-parameters");
  const queue = page.getByRole("region", { name: "Revisión profesional de parámetros" });
  await queue.getByRole("button", { name: /Avisos de prueba/ }).click();
  await expect(queue.getByText("Aviso nutricional de prueba.", { exact: true })).toBeVisible();
  await expect(queue.getByText("Test nutrition notice.", { exact: true })).toBeVisible();
  if (process.env.MOTOR_REVIEW_CAPTURE)
    await page.screenshot({ path: test.info().outputPath("review-mobile.png"), animations: "disabled" });
  await queue.locator("summary").filter({ hasText: "Ver datos de auditoría" }).click();
  await expect(queue.getByText("4".repeat(64), { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await queue.getByRole("button", { name: "Volver a la bandeja" }).click();
  await expect(queue.getByRole("button", { name: /Avisos de prueba/ })).toBeFocused();
  expect(writes).toEqual([]);
});

test("solo presenta la firma en las áreas autorizadas por el servidor", async ({ page }) => {
  const writes = await mockReview(page, { parameters: true, "food-catalog": true, "legal-notices": false });
  await page.goto("/settings/motor365-parameters");
  const queue = page.getByRole("region", { name: "Revisión profesional de parámetros" });
  await queue.getByRole("button", { name: /Avisos de prueba/ }).click();
  await expect(queue.getByText("Aviso nutricional de prueba.", { exact: true })).toBeVisible();
  await expect(queue.getByText("No tienes autorización vigente para firmar este borrador.")).toBeVisible();
  await expect(queue.getByRole("button", { name: "Aprobar revisión" })).toHaveCount(0);
  await expect(queue.getByRole("button", { name: "Publicar revisión" })).toHaveCount(0);
  await queue.getByRole("button", { name: /Ejercicios de prueba/ }).click();
  await expect(queue.getByRole("button", { name: "Aprobar revisión" })).toHaveCount(0);
  await queue.getByRole("button", { name: /Alimentos de prueba/ }).click();
  await expect(queue.getByRole("button", { name: "Aprobar revisión" })).toBeEnabled();
  expect(writes).toEqual([]);
});

test("distingue publicación histórica, aprobación no vigente y revocación en móvil", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const writes = await mockReview(page, undefined, rows => {
    for (const [index, status] of (["approved", "expired", "revoked"] as const).entries()) {
      const row = rows[index];
      row.status = status;
      row.publishedVersion = 7 + index;
      row.approval = {
        reviewerId: actor, licenseNumber: "TEST-149", approvedAt: "2026-11-30T16:00:00.000Z",
        validUntil: "2030-06-01T17:00:00.000Z", notes: null,
      };
    }
    rows[2].revocation = { revokedBy: "qa-admin", revokedAt: "2026-12-01T15:00:00.000Z", reason: "Motivo de prueba." };
  });
  await page.goto("/settings/motor365-parameters");
  const queue = page.getByRole("region", { name: "Revisión profesional de parámetros" });
  const receipt = queue.getByRole("region", { name: "Aprobación registrada" });

  await queue.getByRole("button", { name: /Referencia nutricional de prueba/ }).click();
  await expect(receipt.getByText("Publicación registrada", { exact: true })).toBeVisible();
  await expect(receipt.getByText("Versión publicada 7", { exact: true })).toBeVisible();

  await queue.getByRole("button", { name: /Alimentos de prueba/ }).click();
  await expect(receipt.getByText("Aprobación no vigente", { exact: true })).toBeVisible();
  await expect(receipt.getByText("Versión publicada 8", { exact: true })).toBeVisible();
  await expect(receipt.getByText("Pendiente de publicación", { exact: true })).toHaveCount(0);

  await queue.getByRole("button", { name: /Ejercicios de prueba/ }).click();
  await expect(receipt.getByText("Aprobación revocada", { exact: true })).toBeVisible();
  await expect(receipt.getByText("Motivo de prueba.", { exact: true })).toBeVisible();
  await expect(queue.getByRole("button", { name: "Publicar revisión" })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(writes).toEqual([]);
});

test("usa la última base almacenada tras una reversión y no la cambia sin confirmación", async ({ page }) => {
  let latest = 3;
  const writes: unknown[] = [];
  const revision = (version: number) => ({
    version, engineVersion: "5.2", changedBy: null, reason: "Referencia de prueba", publishedAt: null,
    defaults: version === 1,
  });
  const parameters = (version: number) => ({ floorF: version === 4 ? 1275 : version === 3 ? 1250 : 1200 });
  await page.route("**/api/**", async route => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const reply = (json: unknown, status = 200) => route.fulfill({ json, status });
    if (path === "/api/auth/refresh") return reply({ accessToken: "synthetic-publisher-test", expiresIn: 3600 });
    if (path === "/api/auth/me") return reply({
      id: "qa-editor", email: "qa@example.invalid", firstName: "Ana", lastName: "QA",
      roles: [], permissions: ["Wellness.Parameters.Publish"],
    });
    if (path === "/api/v1/me/context") return reply({
      userId: "qa-editor", clinics: [], onboardingCompleted: true, employeeStatus: "Active",
    });
    if (path === draftPath && req.method() === "POST") {
      const body = req.postDataJSON();
      writes.push(body);
      if (writes.length === 1) latest = 4;
      if (body.expectedVersion !== latest) return reply({ error: "version_conflict" }, 409);
      return reply({
        id: "draft-editor", contentKind: "parameters", parameters: body.params, reason: body.reason,
        createdBy: "qa-editor", hash: "c".repeat(64), baseVersion: latest, status: "pending",
        publishedVersion: null, approval: null, revocation: null,
      });
    }
    if (path === draftPath) return reply([]);
    if (path === motorPath + "/parameters/versions") {
      return reply({ versions: Array.from({ length: latest }, (_, i) => revision(latest - i)), currentVersion: 2 });
    }
    const match = path.match(/parameters\/versions\/(\d+)$/);
    if (match) {
      const version = Number(match[1]);
      return reply({ revision: revision(version), parameters: parameters(version) });
    }
    return reply({});
  });

  await page.goto("/settings/motor365-parameters");
  const editor = page.getByRole("region", { name: "Crear borrador de parámetros", exact: true });
  const floor = editor.getByLabel("Piso energético femenino", { exact: true });
  const reason = editor.getByLabel("Motivo del cambio");
  const save = editor.getByRole("button", { name: "Guardar borrador", exact: true });
  await expect(editor.getByText("Versión base 3", { exact: true })).toBeVisible();
  await expect(floor).toHaveValue("1250");
  await floor.fill("1300");
  await reason.fill("Ajuste sintético");
  await save.click();
  await expect(editor.getByRole("alert")).toContainText("ya no es la última publicada");
  await expect(floor).toHaveValue("1300");
  await expect(reason).toHaveValue("Ajuste sintético");
  expect(writes).toEqual([{ params: { floorF: 1300 }, reason: "Ajuste sintético", expectedVersion: 3 }]);

  await editor.getByRole("button", { name: "Cargar la versión más reciente (descarta tus cambios)" }).click();
  await expect(editor.getByText("Versión base 4", { exact: true })).toBeVisible();
  await expect(floor).toHaveValue("1275");
  await expect(reason).toHaveValue("");
  await floor.fill("1300");
  await reason.fill("Ajuste revisado");
  await save.click();
  await expect(editor.getByRole("status").filter({ hasText: "Borrador guardado" })).toBeVisible();
  expect(writes).toHaveLength(2);
  expect(writes[1]).toEqual({ params: { floorF: 1300 }, reason: "Ajuste revisado", expectedVersion: 4 });
});

test("edita bandas de ajuste: rechaza límites invertidos sin perder cambios y envía la banda completa", async ({ page }) => {
  const writes: unknown[] = [];
  const revision = { version: 2, engineVersion: "5.2", changedBy: null, reason: "Referencia de prueba", publishedAt: null, defaults: false };
  const parameters = { floorF: 1200, band: { bajar: [-0.75, -0.25], masa: [0.1, 0.35], def: [-0.5, -0.1] } };
  await page.route("**/api/**", async route => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const reply = (json: unknown, status = 200) => route.fulfill({ json, status });
    if (path === "/api/auth/refresh") return reply({ accessToken: "synthetic-publisher-test", expiresIn: 3600 });
    if (path === "/api/auth/me") return reply({
      id: "qa-editor", email: "qa@example.invalid", firstName: "Ana", lastName: "QA",
      roles: [], permissions: ["Wellness.Parameters.Publish"],
    });
    if (path === "/api/v1/me/context") return reply({
      userId: "qa-editor", clinics: [], onboardingCompleted: true, employeeStatus: "Active",
    });
    if (path === draftPath && req.method() === "POST") {
      const body = req.postDataJSON();
      writes.push(body);
      return reply({
        id: "draft-band", contentKind: "parameters", parameters: body.params, reason: body.reason,
        createdBy: "qa-editor", hash: "d".repeat(64), baseVersion: 2, status: "pending",
        publishedVersion: null, approval: null, revocation: null,
      });
    }
    if (path === draftPath) return reply([]);
    if (path === motorPath + "/parameters/versions") return reply({ versions: [revision], currentVersion: 2 });
    if (/parameters\/versions\/2$/.test(path)) return reply({ revision, parameters });
    return reply({});
  });

  await page.goto("/settings/motor365-parameters");
  const editor = page.getByRole("region", { name: "Crear borrador de parámetros", exact: true });
  const bands = editor.getByRole("group", { name: "Banda de ajuste", exact: true });
  await expect(bands).toContainText("entre -2 y 0");
  const masaLo = bands.getByLabel("Ganancia muscular · Límite inferior", { exact: true });
  const masaHi = bands.getByLabel("Ganancia muscular · Límite superior", { exact: true });
  await expect(masaLo).toHaveValue("0.1");
  await expect(masaHi).toHaveValue("0.35");
  await masaLo.fill("0.4");
  await editor.getByLabel("Motivo del cambio").fill("Ajuste de banda");
  const save = editor.getByRole("button", { name: "Guardar borrador", exact: true });
  await save.click();
  await expect(editor.getByText("Debe ser mayor que el límite inferior.", { exact: true })).toBeVisible();
  await expect(masaHi).toHaveAttribute("aria-invalid", "true");
  await expect(masaHi).toBeFocused();
  await expect(masaLo).toHaveValue("0.4");
  expect(writes).toEqual([]);

  await masaHi.fill("0.6");
  await save.click();
  await expect(editor.getByRole("status").filter({ hasText: "Borrador guardado" })).toBeVisible();
  expect(writes).toEqual([{ params: { band: { masa: [0.4, 0.6] } }, reason: "Ajuste de banda", expectedVersion: 2 }]);
});
