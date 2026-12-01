import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";

/**
 * KAN-189 · Vista ERP de suscripciones (solo lectura).
 * Transporte HTTP sintético: verifica la UI real sin consultar ni escribir datos compartidos.
 * Las formas siguen el contrato de Auth #76 (PaidSubscriptionTraceController/Service):
 * `paymentId` es GUID, el modo emitido hoy es siempre `simulated` y los eventos usan
 * los `kind` exactos del servicio. `live` solo se usa para verificar que la UI
 * distingue un modo real si algún día existe.
 */
type Sub = {
  paymentId: string;
  email: string;
  plan: "monthly" | "annual";
  amountCents: number;
  currency: "USD";
  mode: "simulated" | "live";
  status: "trial" | "active" | "expired" | "canceled";
  confirmedAt: string;
  expiresAt: string;
  emailStatus: "not_requested" | "pending" | "accepted" | "retrying" | "failed" | "skipped" | "unknown";
};

const simulated: Sub = {
  paymentId: "5f0c9a2e-1b7d-4c3a-9e21-0a6b7c8d9e01",
  email: "persona.sintetica@example.invalid",
  plan: "monthly",
  amountCents: 1996,
  currency: "USD",
  mode: "simulated",
  status: "active",
  confirmedAt: "2026-11-17T23:30:00Z",
  expiresAt: "2026-12-17T23:30:00Z",
  emailStatus: "accepted",
};
const live: Sub = {
  ...simulated,
  paymentId: "9d3e4f50-2a6b-4c7d-8e9f-1a2b3c4d5e02",
  email: "real.sintetica@example.invalid",
  plan: "annual",
  amountCents: 11976,
  mode: "live",
  status: "expired",
  emailStatus: "unknown",
};
// Prueba cancelada antes de pagar: el correo nunca se solicitó.
const canceled: Sub = {
  ...simulated,
  paymentId: "c1a2b3c4-d5e6-4f70-8a9b-0c1d2e3f4a26",
  email: "cancelada.sintetica@example.invalid",
  status: "canceled",
  // Prueba sin pago: `confirmedAt` es el inicio del checkout y cancelar fija `expiresAt` al instante.
  confirmedAt: "2026-11-01T09:00:00Z",
  expiresAt: "2026-11-03T09:00:00Z",
  emailStatus: "not_requested",
};
const missingId = "00000000-0000-4000-8000-000000000404";

const detail = {
  subscription: simulated,
  accountLinked: true,
  redeemedAt: "2026-11-18T01:00:00Z",
  email: {
    status: "accepted",
    lastRequestedAt: "2026-11-17T23:31:00Z",
    lastAttemptAt: "2026-11-17T23:31:05Z",
    attemptCount: 2,
    nextAttemptAt: null,
  },
  // Pago directo del checkout (sin `activate`), un reintento SMTP y una renovación.
  // Desordenados a propósito: la UI debe ordenarlos cronológicamente.
  events: [
    { kind: "smtp_accepted", occurredAt: "2026-11-17T23:31:05Z", amountCents: null },
    { kind: "payment_confirmed", occurredAt: "2026-11-17T23:30:00Z", amountCents: 1996 },
    { kind: "renew", occurredAt: "2026-11-30T12:00:00Z", amountCents: 1996 },
    { kind: "email_retrying", occurredAt: "2026-11-17T23:30:30Z", amountCents: null },
    { kind: "email_requested", occurredAt: "2026-11-17T23:30:00Z", amountCents: null },
    { kind: "link_redeemed", occurredAt: "2026-11-18T01:00:00Z", amountCents: null },
  ],
};

async function mockSubscriptions(
  page: Page,
  options: {
    permission?: boolean;
    unavailable?: boolean;
    backendForbidden?: boolean;
    english?: boolean;
    delay?: number;
  } = {},
) {
  const listRequests: URL[] = [];
  const detailRequests: URL[] = [];
  let unavailable = options.unavailable ?? false;
  const baseUrl = process.env.E2E_BASE_URL ?? "http://localhost:3062";
  if (options.english) await page.context().addCookies([{ name: "copp_lang", value: "en", url: baseUrl }]);
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    const reply = (body: unknown, status = 200) =>
      route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (url.pathname === "/api/auth/refresh") return reply({ accessToken: "synthetic-subscriptions-token", expiresIn: 3600 });
    if (url.pathname === "/api/auth/me")
      return reply({
        id: "subs-qa",
        email: "admin@example.invalid",
        firstName: "Ana",
        lastName: "Admin",
        roles: ["Admin"],
        permissions: options.permission === false ? ["Audit.View"] : ["System.AdminSettings"],
      });
    if (url.pathname === "/api/auth/me/preferences") return reply({ lang: options.english ? "en" : "es", accentColor: null });
    if (url.pathname === "/api/v1/me/context")
      return reply({ userId: "subs-qa", employeeId: null, professionalId: null, organization: null, isProfessional: false, onboardingCompleted: true, clinics: [], activeClinicId: null });
    if (url.pathname === "/api/auth/erp/subscriptions") {
      listRequests.push(url);
      if (options.delay) await new Promise((resolve) => setTimeout(resolve, options.delay));
      if (options.backendForbidden) return reply({ detail: "forbidden" }, 403);
      if (unavailable) return reply({ detail: "Indisponibilidad sintética" }, 503);
      const pageNumber = Number(url.searchParams.get("page") ?? 1);
      const pageSize = Number(url.searchParams.get("pageSize") ?? 25);
      if (url.searchParams.get("q") === "nadie") return reply({ items: [], total: 0, page: 1, pageSize });
      return reply({ items: pageNumber === 1 ? [simulated, live] : [canceled], total: 26, page: pageNumber, pageSize });
    }
    if (url.pathname.startsWith("/api/auth/erp/subscriptions/")) {
      detailRequests.push(url);
      if (options.delay) await new Promise((resolve) => setTimeout(resolve, options.delay));
      if (unavailable) return reply({ detail: "Indisponibilidad sintética" }, 503);
      const id = decodeURIComponent(url.pathname.split("/").pop() ?? "");
      if (id === simulated.paymentId) return reply(detail);
      if (id === live.paymentId)
        return reply({
          subscription: live,
          accountLinked: false,
          redeemedAt: null,
          email: { status: "unknown", lastRequestedAt: null, lastAttemptAt: null, attemptCount: 0, nextAttemptAt: null },
          events: [
            { kind: "trial_started", occurredAt: "2025-11-10T10:00:00Z", amountCents: null },
            { kind: "activate", occurredAt: "2025-11-17T10:00:00Z", amountCents: 11976 },
            { kind: "expire", occurredAt: "2026-11-17T10:00:00Z", amountCents: null },
          ],
        });
      if (id === canceled.paymentId)
        return reply({
          subscription: canceled,
          accountLinked: false,
          redeemedAt: null,
          email: { status: "not_requested", lastRequestedAt: null, lastAttemptAt: null, attemptCount: 0, nextAttemptAt: null },
          events: [
            { kind: "trial_started", occurredAt: "2026-11-01T09:00:00Z", amountCents: null },
            { kind: "cancel", occurredAt: "2026-11-03T09:00:00Z", amountCents: null },
          ],
        });
      return reply({ detail: "not found" }, 404);
    }
    return reply([]);
  });
  return { listRequests, detailRequests, recover: () => { unavailable = false; } };
}

async function capture(page: Page, name: string) {
  const directory = process.env.SUBSCRIPTIONS_CAPTURE_DIR;
  if (!directory) return;
  await mkdir(directory, { recursive: true });
  await page.screenshot({ path: `${directory}/${name}.png`, fullPage: true, animations: "disabled" });
  // El contenido desplaza dentro de <main>: se captura también el final del área de trabajo.
  const main = page.locator("main#workspace-content");
  if (await main.evaluate((element) => element.scrollHeight > element.clientHeight + 8)) {
    await main.evaluate((element) => element.scrollTo(0, element.scrollHeight));
    await page.screenshot({ path: `${directory}/${name}-end.png`, animations: "disabled" });
    await main.evaluate((element) => element.scrollTo(0, 0));
  }
}

const noHorizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test("suscripciones: descubrible en Gestión, lista con etiqueta simulada, filtros UTC y paginación", async ({ page }) => {
  const api = await mockSubscriptions(page);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // Se parte de Configuración: el dashboard consulta endpoints que este transporte sintético no modela.
  await page.goto("/settings");
  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await nav.getByRole("button", { name: "Gestión" }).click();
  await nav.getByRole("link", { name: "Suscripciones", exact: true }).click();
  await expect(page).toHaveURL(/\/subscriptions$/);
  await expect(page.getByRole("heading", { name: "Suscripciones", exact: true })).toBeVisible();

  const table = page.getByRole("table", { name: "Suscripciones registradas" });
  const simRow = table.getByRole("row").filter({ hasText: simulated.paymentId });
  await expect(simRow).toBeVisible();
  await expect(simRow.getByTestId("subscription-mode-simulated")).toHaveText("Simulada");
  await expect(simRow).toContainText(simulated.email);
  await expect(simRow).toContainText("Mensual");
  await expect(simRow).toContainText("Activa");
  await expect(simRow).toContainText("Aceptado por el servidor SMTP");
  // Las fechas se muestran explícitamente en UTC (23:30Z sigue siendo 17 nov).
  await expect(simRow).toContainText("17 nov 2026");
  await expect(simRow).toContainText("UTC");
  const liveRow = table.getByRole("row").filter({ hasText: live.paymentId });
  await expect(liveRow.getByTestId("subscription-mode-live")).toHaveText("Real");
  await expect(liveRow).toContainText("Entrega no registrada");
  await expect(page.getByText(/entregad[oa]/i)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /cancelar suscripci|renovar|reembols/i })).toHaveCount(0);
  await capture(page, "list-desktop");

  expect(Object.fromEntries(api.listRequests.at(-1)!.searchParams)).toEqual({ page: "1", pageSize: "25" });
  await expect(page.getByText("Página 1 de 2")).toBeVisible();
  await page.getByRole("button", { name: "Siguiente", exact: true }).click();
  const canceledRow = table.getByRole("row").filter({ hasText: canceled.paymentId });
  await expect(canceledRow).toContainText("Cancelada");
  await expect(canceledRow).toContainText("No solicitado");
  expect(api.listRequests.at(-1)!.searchParams.get("page")).toBe("2");
  await expect(page.getByRole("button", { name: "Siguiente", exact: true })).toBeDisabled();

  await page.getByLabel("Referencia de pago o correo", { exact: true }).fill("  5F0C9A2E  ");
  await page.getByRole("combobox", { name: "Estado", exact: true }).selectOption("trial");
  await page.getByLabel("Desde (UTC)", { exact: true }).fill("2026-11-01");
  await page.getByLabel("Hasta (UTC)", { exact: true }).fill("2026-11-17");
  await page.getByRole("button", { name: "Aplicar filtros", exact: true }).click();
  await expect.poll(() => api.listRequests.at(-1)?.searchParams.get("q")).toBe("5F0C9A2E");
  expect(Object.fromEntries(api.listRequests.at(-1)!.searchParams)).toEqual({
    page: "1",
    pageSize: "25",
    q: "5F0C9A2E",
    status: "trial",
    from: "2026-11-01",
    to: "2026-11-17",
  });

  // Rango inválido: no consulta y explica el error.
  const before = api.listRequests.length;
  await page.getByLabel("Desde (UTC)", { exact: true }).fill("2026-11-20");
  await expect(page.getByText("La fecha Desde debe ser anterior o igual a Hasta.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Aplicar filtros", exact: true })).toBeDisabled();
  expect(api.listRequests.length).toBe(before);

  await page.getByLabel("Desde (UTC)", { exact: true }).fill("");
  await page.getByLabel("Referencia de pago o correo", { exact: true }).fill("nadie");
  await page.getByRole("button", { name: "Aplicar filtros", exact: true }).click();
  await expect(page.getByText("No hay suscripciones para estos filtros.")).toBeVisible();
  await capture(page, "list-empty");

  await page.getByRole("button", { name: "Limpiar filtros", exact: true }).click();
  await expect(simRow).toBeVisible();
  expect(Object.fromEntries(api.listRequests.at(-1)!.searchParams)).toEqual({ page: "1", pageSize: "25" });
  expect(errors).toEqual([]);
});

test("suscripciones: detalle con ciclo de vida cronológico y estado de correo honesto", async ({ page }) => {
  const api = await mockSubscriptions(page);
  await page.goto("/subscriptions");
  await page.getByRole("link", { name: simulated.paymentId, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/subscriptions/${simulated.paymentId}$`));
  await expect(page.getByRole("heading", { name: simulated.paymentId, exact: true })).toBeVisible();
  expect(api.detailRequests.at(-1)!.pathname).toBe(`/api/auth/erp/subscriptions/${simulated.paymentId}`);

  const summary = page.getByRole("region", { name: "Resumen de la suscripción" });
  await expect(summary.getByTestId("subscription-mode-simulated")).toHaveText("Simulada");
  await expect(summary).toContainText(simulated.email);
  await expect(summary).toContainText("Cuenta vinculadaSí");
  await expect(summary).toContainText("US$");

  const email = page.getByRole("region", { name: "Correo de acceso" });
  await expect(email).toContainText("Aceptado por el servidor SMTP");
  await expect(email).toContainText("La entrega en la bandeja del destinatario no se registra.");
  await expect(email).toContainText("Intentos2");

  const timeline = page.getByRole("list", { name: "Línea de tiempo" });
  await expect(timeline.getByRole("listitem")).toHaveText([
    /Pago confirmado.*US\$/,
    /Envío de correo solicitado/,
    /Reintento de envío programado/,
    /Aceptado por el servidor SMTP/,
    /Enlace de acceso canjeado/,
    /Suscripción renovada.*US\$/,
  ]);
  await expect(page.getByText(/entregad[oa]/i)).toHaveCount(0);
  // Solo lectura: ninguna acción que cambie la suscripción.
  await expect(page.getByRole("main").getByRole("button", { name: /cancelar|renovar|reembols|reenviar|activar/i })).toHaveCount(0);
  await capture(page, "detail-desktop");

  await page.getByRole("link", { name: "Volver a suscripciones" }).click();
  await expect(page).toHaveURL(/\/subscriptions$/);
});

test("suscripciones: detalle sin entrega registrada, vencimiento, cancelación y no encontrado", async ({ page }) => {
  const api = await mockSubscriptions(page);
  await page.goto(`/subscriptions/${live.paymentId}`);
  const email = page.getByRole("region", { name: "Correo de acceso" });
  await expect(email).toContainText("Entrega no registrada");
  const summary = page.getByRole("region", { name: "Resumen de la suscripción" });
  await expect(summary.getByTestId("subscription-mode-live")).toHaveText("Real");
  await expect(summary).toContainText("Cuenta vinculadaNo");
  await expect(summary).toContainText("Sin canjear");
  await expect(page.getByRole("list", { name: "Línea de tiempo" }).getByRole("listitem")).toHaveText([
    /Prueba iniciada/,
    /Suscripción activada/,
    /Suscripción vencida/,
  ]);

  await page.goto(`/subscriptions/${canceled.paymentId}`);
  await expect(page.getByRole("region", { name: "Correo de acceso" })).toContainText("No solicitado");
  await expect(summary).toContainText("Sin cobro registrado");
  await expect(summary).toContainText("Precio del plan");
  await expect(summary.getByText("Confirmado", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("list", { name: "Línea de tiempo" }).getByRole("listitem")).toHaveText([
    /Prueba iniciada/,
    /Suscripción cancelada/,
  ]);

  await capture(page, "detail-canceled");
  await page.goto(`/subscriptions/${missingId}`);
  await expect(page.getByRole("main").getByText("No encontramos esta suscripción.")).toBeVisible();
  await capture(page, "detail-not-found");
  // Una referencia que no es GUID nunca existe en Auth: no se consulta.
  const before = api.detailRequests.length;
  await page.goto("/subscriptions/no_existe");
  await expect(page.getByRole("main").getByText("No encontramos esta suscripción.")).toBeVisible();
  expect(api.detailRequests.length).toBe(before);
});

test("suscripciones: sin System.AdminSettings no aparece ni consulta", async ({ page }) => {
  const api = await mockSubscriptions(page, { permission: false });
  await page.goto("/subscriptions");
  await expect(page.getByRole("main").getByText("Acceso denegado", { exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Navegación principal" }).getByRole("link", { name: "Suscripciones" })).toHaveCount(0);
  await page.goto(`/subscriptions/${simulated.paymentId}`);
  await expect(page.getByRole("main").getByText("Acceso denegado", { exact: true })).toBeVisible();
  await capture(page, "access-denied");
  expect(api.listRequests).toHaveLength(0);
  expect(api.detailRequests).toHaveLength(0);
});

test("suscripciones: el backend niega (403) y se muestra prohibido sin reintento", async ({ page }) => {
  await mockSubscriptions(page, { backendForbidden: true });
  await page.goto("/subscriptions");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("No tienes permiso para consultar las suscripciones.");
  await capture(page, "list-forbidden");
  await expect(page.getByRole("button", { name: "Reintentar", exact: true })).toHaveCount(0);
});

test("suscripciones: skeleton, error y reintento en lista y detalle", async ({ page }) => {
  const api = await mockSubscriptions(page, { unavailable: true, delay: 350 });
  await page.goto("/subscriptions");
  await expect(page.getByRole("status", { name: "Cargando suscripciones" })).toBeVisible();
  await capture(page, "list-loading");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("No se pudieron cargar las suscripciones.");
  await capture(page, "list-error");
  api.recover();
  await page.getByRole("button", { name: "Reintentar", exact: true }).click();
  await expect(page.getByRole("table", { name: "Suscripciones registradas" })).toBeVisible();

  const api2 = await mockSubscriptions(page, { unavailable: true, delay: 350 });
  await page.goto(`/subscriptions/${simulated.paymentId}`);
  await expect(page.getByRole("status", { name: "Cargando suscripción" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("No se pudo cargar la suscripción.");
  api2.recover();
  await page.getByRole("button", { name: "Reintentar", exact: true }).click();
  await expect(page.getByRole("list", { name: "Línea de tiempo" })).toBeVisible();
});

test("suscripciones: móvil e inglés sin desbordamiento", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockSubscriptions(page, { english: true });
  await page.goto("/subscriptions");
  await expect(page.getByRole("heading", { name: "Subscriptions", exact: true })).toBeVisible();
  await expect(page.getByTestId("subscription-mode-simulated").first()).toHaveText("Simulated");
  await expect(page.getByText("Accepted by the SMTP server").first()).toBeVisible();
  await capture(page, "list-mobile-en");
  expect(await noHorizontalOverflow(page)).toBe(true);
  await page.goto(`/subscriptions/${simulated.paymentId}`);
  await expect(page.getByRole("list", { name: "Timeline" })).toBeVisible();
  await expect(page.getByText("Payment confirmed")).toBeVisible();
  await capture(page, "detail-mobile-en");
  expect(await noHorizontalOverflow(page)).toBe(true);
});
