import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";

/**
 * KAN-189 · Vista ERP de suscripciones (solo lectura).
 * Transporte HTTP sintético: verifica la UI real sin consultar ni escribir datos compartidos.
 * Las formas siguen el contrato de Auth #76 (PaidSubscriptionTraceController/Service):
 * `paymentId` es GUID, el modo emitido hoy es siempre `simulated` y los eventos usan
 * los `kind` exactos del servicio. `live` solo se usa para verificar que la UI
 * distingue un modo real si algún día existe.
 * El detalle muestra `supportReference` (`AW-…`) y nunca el GUID, que solo enruta.
 * El reenvío sigue el borrador `POST …/{paymentId}/resend-email` de Auth:
 * 202 `{status:"queued"}`, 409 no elegible, 503 correo no disponible, 404 inexistente.
 * La eliminación de simuladas sigue `DELETE …/{paymentId}`: 204 eliminada (borrado lógico),
 * 404 inexistente o ya eliminada, 409 `subscription_delete_not_eligible` (vinculada o canjeada).
 * El detalle expone `canDelete`; sin el campo (Auth anterior) la acción nunca aparece.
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
  supportReference: string | null;
  memberName: string | null;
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
  supportReference: "AW-7K2M-9Q4P",
  memberName: "Persona Sintética",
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
  // Auth antiguo o fila sin referencia: la vista no recurre al GUID.
  supportReference: null,
  memberName: null,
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
  supportReference: "AW-C4NC-3L4D",
};
// Pago activo cuyo enlace venció sin canjearse: único caso elegible para reenviar.
const expiredLink: Sub = {
  ...simulated,
  paymentId: "b9aec7f9-eb0b-4b5a-a587-d145762fd24c",
  email: "enlace.vencido@example.invalid",
  plan: "annual",
  amountCents: 11976,
  confirmedAt: "2026-11-20T17:02:00Z",
  expiresAt: "2027-11-20T17:02:00Z",
  supportReference: "AW-R3NV-1A0X",
  memberName: null,
};
const expiredLinkEvents = [
  { kind: "payment_confirmed", occurredAt: "2026-11-20T17:02:00Z", amountCents: 11976 },
  { kind: "email_requested", occurredAt: "2026-11-20T17:02:00Z", amountCents: null },
  { kind: "smtp_accepted", occurredAt: "2026-11-20T17:02:04Z", amountCents: null },
];
// Checkout de prueba sin cuenta ni enlace canjeado: único caso que Auth marca `canDelete`.
const deletable: Sub = {
  ...simulated,
  paymentId: "d7e1c2b3-4a5f-4e6d-8c7b-9a0f1e2d3c47",
  email: "bloqueado.checkout@example.invalid",
  confirmedAt: "2026-12-01T15:00:00Z",
  expiresAt: "2027-01-01T15:00:00Z",
  supportReference: "AW-D3L7-5IMU",
  memberName: null,
};
const deletableDetail = {
  subscription: deletable,
  accountLinked: false,
  redeemedAt: null,
  canDelete: true,
  email: { status: "accepted", lastRequestedAt: "2026-12-01T15:00:00Z", lastAttemptAt: "2026-12-01T15:00:03Z", attemptCount: 1, nextAttemptAt: null },
  events: [
    { kind: "payment_confirmed", occurredAt: "2026-12-01T15:00:00Z", amountCents: 1996 },
    { kind: "email_requested", occurredAt: "2026-12-01T15:00:00Z", amountCents: null },
    { kind: "smtp_accepted", occurredAt: "2026-12-01T15:00:03Z", amountCents: null },
  ],
};
// Respuesta incoherente (canDelete con enlace canjeado): la UI se cierra por defecto.
const redeemedButFlagged: Sub = {
  ...deletable,
  paymentId: "e8f2d3c4-5b6a-4f7e-9d8c-0b1a2f3e4d58",
  supportReference: "AW-R3DM-FLAG",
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
    /** Respuesta sintética del reenvío; por defecto 202 en cola. */
    resendStatus?: 202 | 404 | 409 | 429 | 503;
    resendDelay?: number;
    /** Respuesta sintética de la eliminación; por defecto 204. `abort` simula un fallo de red. */
    deleteStatus?: 204 | 403 | 404 | 409 | 500 | "abort";
    deleteDelay?: number;
  } = {},
) {
  const listRequests: URL[] = [];
  const detailRequests: URL[] = [];
  const resendRequests: { url: URL; body: string | null; authorization: string | undefined }[] = [];
  const deleteRequests: { url: URL; authorization: string | undefined }[] = [];
  // Tras un 202 Auth deja el correo pendiente con un intento inmediato.
  let resendQueued = false;
  // Tras un 204 la suscripción desaparece de la lista y su detalle responde 404.
  let deleted = false;
  // Tras un 409 Auth informa que otra pestaña vinculó la cuenta.
  let linkedMeanwhile = false;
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
      const firstPage = deleted ? [simulated, live] : [simulated, live, deletable];
      return reply({ items: pageNumber === 1 ? firstPage : [canceled], total: deleted ? 25 : 26, page: pageNumber, pageSize });
    }
    if (url.pathname.startsWith("/api/auth/erp/subscriptions/") && url.pathname.endsWith("/resend-email")) {
      const request = route.request();
      if (request.method() !== "POST") return reply({ detail: "method" }, 405);
      resendRequests.push({ url, body: request.postData(), authorization: await request.headerValue("authorization") ?? undefined });
      if (options.resendDelay) await new Promise((resolve) => setTimeout(resolve, options.resendDelay));
      const status = options.resendStatus ?? 202;
      if (status === 202) {
        resendQueued = true;
        return reply({ status: "queued" }, 202);
      }
      if (status === 409) return reply({ code: "welcome_resend_not_eligible" }, 409);
      if (status === 503) return reply({ code: "welcome_email_unavailable" }, 503);
      if (status === 429) return reply({ detail: "Too many requests" }, 429);
      return route.fulfill({ status: 404, body: "" });
    }
    if (url.pathname.startsWith("/api/auth/erp/subscriptions/") && route.request().method() === "DELETE") {
      deleteRequests.push({ url, authorization: await route.request().headerValue("authorization") ?? undefined });
      if (options.deleteDelay) await new Promise((resolve) => setTimeout(resolve, options.deleteDelay));
      const status = options.deleteStatus ?? 204;
      if (status === "abort") return route.abort("failed");
      if (status === 204) {
        deleted = true;
        return route.fulfill({ status: 204, body: "" });
      }
      if (status === 409) {
        linkedMeanwhile = true;
        return reply({ code: "subscription_delete_not_eligible" }, 409);
      }
      if (status === 404) {
        deleted = true;
        return reply({ detail: "not found" }, 404);
      }
      return reply({ detail: status === 403 ? "forbidden" : "Fallo sintético" }, status);
    }
    if (url.pathname.startsWith("/api/auth/erp/subscriptions/")) {
      detailRequests.push(url);
      if (options.delay) await new Promise((resolve) => setTimeout(resolve, options.delay));
      if (unavailable) return reply({ detail: "Indisponibilidad sintética" }, 503);
      const id = decodeURIComponent(url.pathname.split("/").pop() ?? "");
      if (id === simulated.paymentId) return reply(detail);
      if (id === deletable.paymentId) {
        if (deleted) return reply({ detail: "not found" }, 404);
        return reply(
          linkedMeanwhile
            ? { ...deletableDetail, accountLinked: true, canDelete: false }
            : deletableDetail,
        );
      }
      if (id === redeemedButFlagged.paymentId)
        return reply({
          ...deletableDetail,
          subscription: redeemedButFlagged,
          redeemedAt: "2026-12-01T16:00:00Z",
          canDelete: true,
        });
      if (id === live.paymentId)
        return reply({
          subscription: live,
          accountLinked: false,
          redeemedAt: null,
          // Aunque Auth lo marcara, un registro real nunca ofrece eliminar.
          canDelete: true,
          email: { status: "unknown", lastRequestedAt: null, lastAttemptAt: null, attemptCount: 0, nextAttemptAt: null },
          events: [
            { kind: "trial_started", occurredAt: "2025-11-10T10:00:00Z", amountCents: null },
            { kind: "activate", occurredAt: "2025-11-17T10:00:00Z", amountCents: 11976 },
            { kind: "expire", occurredAt: "2026-11-17T10:00:00Z", amountCents: null },
          ],
        });
      if (id === expiredLink.paymentId) {
        if (options.resendStatus === 404 && resendRequests.length > 0) return reply({ detail: "not found" }, 404);
        return reply(
          resendQueued
            ? {
                subscription: { ...expiredLink, emailStatus: "pending" },
                accountLinked: false,
                redeemedAt: null,
                email: { status: "pending", lastRequestedAt: "2026-12-02T17:10:00Z", lastAttemptAt: null, attemptCount: 0, nextAttemptAt: "2026-12-02T17:10:00Z" },
                events: [...expiredLinkEvents, { kind: "email_requested", occurredAt: "2026-12-02T17:10:00Z", amountCents: null }],
              }
            : {
                subscription: expiredLink,
                accountLinked: false,
                redeemedAt: null,
                email: { status: "accepted", lastRequestedAt: "2026-11-20T17:02:00Z", lastAttemptAt: "2026-11-20T17:02:04Z", attemptCount: 1, nextAttemptAt: null },
                events: expiredLinkEvents,
              },
        );
      }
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
  return { listRequests, detailRequests, resendRequests, deleteRequests, recover: () => { unavailable = false; } };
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
  const simRow = table.getByRole("row").filter({ hasText: simulated.supportReference! });
  await expect(simRow).toBeVisible();
  await expect(simRow.getByTestId("subscription-mode-simulated")).toHaveText("Simulada");
  await expect(simRow).toContainText(simulated.email);
  await expect(simRow).toContainText("Mensual");
  await expect(simRow).toContainText("Activa");
  await expect(simRow).toContainText("Aceptado por el servidor SMTP");
  // Las fechas se muestran explícitamente en UTC (23:30Z sigue siendo 17 nov).
  await expect(simRow).toContainText("17 nov 2026");
  await expect(simRow).toContainText("UTC");
  const liveRow = table.getByRole("row").filter({ hasText: live.email });
  await expect(liveRow.getByTestId("subscription-mode-live")).toHaveText("Real");
  await expect(liveRow).toContainText("Entrega no registrada");
  await expect(liveRow.getByRole("link")).toHaveText("Sin referencia de soporte registrada");
  await expect(table).not.toContainText(simulated.paymentId);
  await expect(table).not.toContainText(live.paymentId);
  await expect(page.getByText(/entregad[oa]/i)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /cancelar suscripci|renovar|reembols/i })).toHaveCount(0);
  await capture(page, "list-desktop");

  expect(Object.fromEntries(api.listRequests.at(-1)!.searchParams)).toEqual({ page: "1", pageSize: "25" });
  await expect(page.getByText("Página 1 de 2")).toBeVisible();
  await page.getByRole("button", { name: "Siguiente", exact: true }).click();
  const canceledRow = table.getByRole("row").filter({ hasText: canceled.supportReference! });
  await expect(canceledRow).toContainText("Cancelada");
  await expect(canceledRow).toContainText("No solicitado");
  expect(api.listRequests.at(-1)!.searchParams.get("page")).toBe("2");
  await expect(page.getByRole("button", { name: "Siguiente", exact: true })).toBeDisabled();

  await page.getByLabel("Referencia de soporte o correo", { exact: true }).fill("  5F0C9A2E  ");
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
  await page.getByLabel("Referencia de soporte o correo", { exact: true }).fill("nadie");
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
  await page.getByRole("link", { name: simulated.supportReference!, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/subscriptions/${simulated.paymentId}$`));
  // El GUID enruta y consulta, pero lo visible es la referencia de soporte.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(simulated.supportReference!);
  expect(api.detailRequests.at(-1)!.pathname).toBe(`/api/auth/erp/subscriptions/${simulated.paymentId}`);
  await expect(page.getByRole("main")).not.toContainText(simulated.paymentId);

  const summary = page.getByRole("region", { name: "Resumen de la suscripción" });
  await expect(summary).toContainText(`Referencia de soporte${simulated.supportReference}`);
  await expect(summary).toContainText("MiembroPersona Sintética");
  await expect(summary.getByText("Referencia de pago", { exact: true })).toHaveCount(0);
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
  // Ninguna acción sobre la membresía; el reenvío existe pero la cuenta ya está vinculada.
  await expect(page.getByRole("main").getByRole("button", { name: /cancelar|renovar|reembols|activar/i })).toHaveCount(0);
  const resend = email.getByRole("button", { name: "Reenviar correo de bienvenida", exact: true });
  await expect(resend).toBeDisabled();
  await expect(resend).toHaveAccessibleDescription(/La cuenta ya está vinculada/);
  await expect(email).toContainText(`Destinatario guardado${simulated.email}`);
  await capture(page, "detail-desktop");

  await page.getByRole("link", { name: "Volver a suscripciones" }).click();
  await expect(page).toHaveURL(/\/subscriptions$/);
});

test("suscripciones: detalle sin entrega registrada, vencimiento, cancelación y no encontrado", async ({ page }) => {
  const api = await mockSubscriptions(page);
  await page.goto(`/subscriptions/${live.paymentId}`);
  const email = page.getByRole("region", { name: "Correo de acceso" });
  await expect(email).toContainText("Entrega no registrada");
  // Sin referencia de soporte: título genérico y aviso, nunca el GUID.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Detalle de suscripción");
  const summary = page.getByRole("region", { name: "Resumen de la suscripción" });
  await expect(summary).toContainText("Referencia de soporteSin referencia de soporte registrada");
  await expect(page.getByRole("main")).not.toContainText(live.paymentId);
  await expect(email.getByRole("button", { name: "Reenviar correo de bienvenida" })).toHaveAccessibleDescription(
    "Solo una membresía activa puede recibir un enlace de acceso nuevo.",
  );
  await expect(email.getByRole("button", { name: "Reenviar correo de bienvenida" })).toBeDisabled();
  await expect(summary.getByTestId("subscription-mode-live")).toHaveText("Real");
  await expect(summary).toContainText("Cuenta vinculadaNo");
  await expect(summary).toContainText("Sin canjear");
  await expect(page.getByRole("list", { name: "Línea de tiempo" }).getByRole("listitem")).toHaveText([
    /Prueba iniciada/,
    /Suscripción activada/,
    /Suscripción vencida/,
  ]);

  await page.goto(`/subscriptions/${canceled.paymentId}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(canceled.supportReference!);
  await expect(page.getByRole("region", { name: "Correo de acceso" })).toContainText("No solicitado");
  await expect(email.getByRole("button", { name: "Reenviar correo de bienvenida" })).toHaveAccessibleDescription(
    "Sin pago confirmado no se solicita el correo de acceso.",
  );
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
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Detalle de suscripción");
  await capture(page, "detail-not-found");
  // Una referencia que no es GUID nunca existe en Auth: no se consulta.
  const before = api.detailRequests.length;
  await page.goto("/subscriptions/no_existe");
  await expect(page.getByRole("main").getByText("No encontramos esta suscripción.")).toBeVisible();
  expect(api.detailRequests.length).toBe(before);
});

test("suscripciones: reenvío del correo de bienvenida con confirmación, un solo envío y traza actualizada", async ({ page }) => {
  const api = await mockSubscriptions(page, { resendDelay: 400 });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`/subscriptions/${expiredLink.paymentId}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(expiredLink.supportReference!);
  const email = page.getByRole("region", { name: "Correo de acceso" });
  await expect(email).toContainText(`Destinatario guardado${expiredLink.email}`);
  const resend = email.getByRole("button", { name: "Reenviar correo de bienvenida", exact: true });
  await expect(resend).toBeEnabled();
  await expect(resend).toHaveAccessibleDescription(/El destinatario no se puede cambiar/);

  // Cancelar no envía nada.
  await resend.click();
  const dialog = page.getByRole("alertdialog", { name: "¿Reenviar el correo de bienvenida?" });
  await expect(dialog).toContainText(expiredLink.email);
  await dialog.getByRole("button", { name: "Cancelar", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(api.resendRequests).toHaveLength(0);

  await resend.click();
  await capture(page, "resend-confirm");
  const detailsBefore = api.detailRequests.length;
  const confirm = dialog.getByRole("button", { name: "Reenviar correo", exact: true });
  await confirm.click();
  // Mientras Auth responde: progreso visible, botones bloqueados y sin segundo envío.
  const busy = dialog.getByRole("button", { name: "Reenviando…", exact: true });
  await expect(busy).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "Cancelar", exact: true })).toBeDisabled();
  await busy.dispatchEvent("click");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await capture(page, "resend-pending");

  await expect(dialog).toHaveCount(0);
  const status = email.getByRole("status");
  await expect(status).toContainText(`Correo de bienvenida en cola para ${expiredLink.email}`);
  await expect(status).toContainText("En cola no significa entregado");
  await expect(page.getByText(/(?<!no significa )entregad[oa]/i)).toHaveCount(0);
  expect(api.resendRequests).toHaveLength(1);
  const [request] = api.resendRequests;
  expect(request.url.pathname).toBe(`/api/auth/erp/subscriptions/${expiredLink.paymentId}/resend-email`);
  // Sin destinatario en el cuerpo: Auth usa el correo guardado.
  expect(request.body ?? "").toBe("");
  expect(request.authorization).toBe("Bearer synthetic-subscriptions-token");

  // La traza se revalida sin volver al skeleton: ahora hay un envío en cola.
  await expect.poll(() => api.detailRequests.length).toBeGreaterThan(detailsBefore);
  await expect(email).toContainText("Envío pendiente");
  await expect(resend).toBeDisabled();
  await expect(resend).toHaveAccessibleDescription(/Hay un envío en cola/);
  await expect(page.getByRole("list", { name: "Línea de tiempo" }).getByRole("listitem")).toHaveCount(4);
  await expect(page.getByRole("main")).not.toContainText(expiredLink.paymentId);
  await capture(page, "resend-queued");
  expect(errors).toEqual([]);
});

for (const scenario of [
  {
    status: 409 as const,
    message: "No se puede reenviar ahora: hay un envío pendiente, una activación en curso o la membresía ya no es elegible.",
    refreshes: true,
  },
  {
    status: 503 as const,
    message: "El servicio de correo no está disponible en este momento. No se puso nada en cola; intenta más tarde.",
    refreshes: false,
  },
  {
    status: 429 as const,
    message: "Demasiados intentos seguidos. Espera un momento antes de volver a intentarlo.",
    refreshes: false,
  },
]) {
  test(`suscripciones: reenvío rechazado (${scenario.status}) se explica sin afirmar envío`, async ({ page }) => {
    const api = await mockSubscriptions(page, { resendStatus: scenario.status });
    await page.goto(`/subscriptions/${expiredLink.paymentId}`);
    const email = page.getByRole("region", { name: "Correo de acceso" });
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(expiredLink.supportReference!);
    const detailsBefore = api.detailRequests.length;
    await email.getByRole("button", { name: "Reenviar correo de bienvenida", exact: true }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Reenviar correo", exact: true }).click();
    await expect(email.getByRole("alert")).toContainText(scenario.message);
    await expect(email.getByText(/en cola para/)).toHaveCount(0);
    expect(api.resendRequests).toHaveLength(1);
    if (scenario.refreshes) await expect.poll(() => api.detailRequests.length).toBeGreaterThan(detailsBefore);
    else expect(api.detailRequests.length).toBe(detailsBefore);
    // El detalle sigue visible: un rechazo no reemplaza la traza.
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(expiredLink.supportReference!);
    await capture(page, `resend-${scenario.status}`);
  });
}

test("suscripciones: reenvío sobre una suscripción que ya no existe (404) muestra no encontrado", async ({ page }) => {
  const api = await mockSubscriptions(page, { resendStatus: 404 });
  await page.goto(`/subscriptions/${expiredLink.paymentId}`);
  await page.getByRole("region", { name: "Correo de acceso" })
    .getByRole("button", { name: "Reenviar correo de bienvenida", exact: true })
    .click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Reenviar correo", exact: true }).click();
  await expect(page.getByRole("main").getByText("No encontramos esta suscripción.")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Detalle de suscripción");
  expect(api.resendRequests).toHaveLength(1);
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
  await page.goto(`/subscriptions/${expiredLink.paymentId}`);
  await expect(page.getByRole("list", { name: "Timeline" })).toBeVisible();
  await expect(page.getByText("Payment confirmed")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(expiredLink.supportReference!);
  await expect(page.getByRole("button", { name: "Resend welcome email", exact: true })).toBeEnabled();
  await capture(page, "detail-mobile-en");
  expect(await noHorizontalOverflow(page)).toBe(true);
});

test("suscripciones: eliminar una simulada elegible confirma, bloquea durante el envío y vuelve a la lista actualizada", async ({ page }) => {
  const api = await mockSubscriptions(page, { deleteDelay: 1500 });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/subscriptions");
  const table = page.getByRole("table", { name: "Suscripciones registradas" });
  await expect(table.getByRole("row").filter({ hasText: deletable.supportReference! })).toBeVisible();
  await table.getByRole("link", { name: deletable.supportReference!, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(deletable.supportReference!);

  const section = page.getByRole("region", { name: "Eliminar suscripción simulada" });
  await expect(section).toContainText("No elimina ninguna cuenta de usuario.");
  await expect(section).toContainText("Si otro registro usa el mismo correo, puede seguir sin estar disponible.");
  const action = section.getByRole("button", { name: "Eliminar suscripción simulada", exact: true });
  // El reenvío convive con la eliminación y sigue disponible.
  await expect(page.getByRole("region", { name: "Correo de acceso" }).getByRole("button", { name: "Reenviar correo de bienvenida", exact: true })).toBeEnabled();

  // Cancelar no elimina nada.
  await action.click();
  const dialog = page.getByRole("alertdialog", { name: `¿Eliminar la suscripción simulada ${deletable.supportReference}?` });
  await expect(dialog).toContainText(deletable.email);
  await expect(dialog).toContainText("es un pago simulado");
  await expect(dialog).toContainText("Sus enlaces de acceso dejarán de funcionar.");
  await expect(dialog).toContainText("No se elimina ninguna cuenta de usuario.");
  await expect(dialog).toContainText(`No garantiza que ${deletable.email} quede disponible`);
  await expect(dialog).toContainText("Auth conserva el registro internamente para trazabilidad.");
  await expect(dialog).not.toContainText(deletable.paymentId);
  await capture(page, "delete-confirm");
  await dialog.getByRole("button", { name: "Cancelar", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(api.deleteRequests).toHaveLength(0);

  await action.click();
  await dialog.getByRole("button", { name: "Eliminar suscripción", exact: true }).click();
  // Mientras Auth responde: progreso visible, sin cierre ni segundo envío, y sin borrado optimista.
  const busy = dialog.getByRole("button", { name: "Eliminando…", exact: true });
  await expect(busy).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "Cancelar", exact: true })).toBeDisabled();
  await busy.dispatchEvent("click");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  // Sin borrado optimista: hasta la respuesta de Auth se sigue en el detalle (el modal oculta el fondo).
  expect(new URL(page.url()).pathname).toBe(`/subscriptions/${deletable.paymentId}`);
  await capture(page, "delete-pending");

  const listBefore = api.listRequests.length;
  await expect(page).toHaveURL(/\/subscriptions$/);
  expect(api.deleteRequests).toHaveLength(1);
  expect(api.deleteRequests[0].url.pathname).toBe(`/api/auth/erp/subscriptions/${deletable.paymentId}`);
  expect(api.deleteRequests[0].authorization).toBe("Bearer synthetic-subscriptions-token");

  // Aviso accesible con la referencia y foco en él; la lista se vuelve a consultar sin la fila.
  const notice = page.getByRole("status").filter({ hasText: "Se eliminó la suscripción simulada" });
  await expect(notice).toContainText(`Se eliminó la suscripción simulada ${deletable.supportReference}.`);
  await expect(notice).toContainText("Ninguna cuenta de usuario se modificó.");
  await expect(notice).toBeFocused();
  await expect.poll(() => api.listRequests.length).toBeGreaterThan(listBefore);
  await expect(table.getByRole("row").filter({ hasText: simulated.supportReference! })).toBeVisible();
  await expect(table).not.toContainText(deletable.supportReference!);
  await expect(table).not.toContainText(deletable.email);
  await capture(page, "delete-success-list");

  // El aviso se puede cerrar y es de un solo uso: no reaparece al recargar ni con un enlace fabricado.
  await notice.getByRole("button", { name: "Cerrar aviso", exact: true }).click();
  await expect(page.getByText("Se eliminó la suscripción simulada")).toHaveCount(0);
  // Atrás no regresa al detalle eliminado: la navegación reemplazó esa entrada del historial.
  await page.goBack();
  await expect(page).toHaveURL(/\/subscriptions$/);
  await page.goto("/subscriptions?eliminada=1");
  await expect(table.getByRole("row").filter({ hasText: simulated.supportReference! })).toBeVisible();
  await expect(page.getByText("Se eliminó la suscripción simulada")).toHaveCount(0);
  expect(errors).toEqual([]);
});

for (const scenario of [
  {
    status: 409 as const,
    message: "No se eliminó: la suscripción ya tiene una cuenta vinculada o su enlace se canjeó. El detalle se actualizó.",
    refreshes: true,
  },
  { status: 403 as const, message: "No tienes permiso para eliminar suscripciones.", refreshes: false },
  {
    status: 500 as const,
    message: "No se pudo confirmar la eliminación. Revisa el detalle actualizado e intenta de nuevo.",
    refreshes: true,
  },
  {
    status: "abort" as const,
    message: "No se pudo confirmar la eliminación. Revisa el detalle actualizado e intenta de nuevo.",
    refreshes: true,
  },
]) {
  test(`suscripciones: eliminación rechazada (${scenario.status}) se explica y no navega`, async ({ page }) => {
    const api = await mockSubscriptions(page, { deleteStatus: scenario.status });
    await page.goto(`/subscriptions/${deletable.paymentId}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(deletable.supportReference!);
    const section = page.getByRole("region", { name: "Eliminar suscripción simulada" });
    const detailsBefore = api.detailRequests.length;
    await section.getByRole("button", { name: "Eliminar suscripción simulada", exact: true }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Eliminar suscripción", exact: true }).click();
    await expect(section.getByRole("alert")).toContainText(scenario.message);
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(section.getByRole("alert")).toBeFocused();
    expect(api.deleteRequests).toHaveLength(1);
    await expect(page).toHaveURL(new RegExp(`/subscriptions/${deletable.paymentId}$`));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(deletable.supportReference!);
    if (scenario.refreshes) await expect.poll(() => api.detailRequests.length).toBeGreaterThan(detailsBefore);
    else expect(api.detailRequests.length).toBe(detailsBefore);
    if (scenario.status === 409) {
      // Tras revalidar, Auth ya no la marca eliminable: la acción desaparece y se explica.
      await expect(section.getByRole("button", { name: "Eliminar suscripción simulada" })).toHaveCount(0);
      await expect(section).toContainText("No se puede eliminar: el pagador ya vinculó una cuenta con esta suscripción.");
      await expect(page.getByRole("region", { name: "Resumen de la suscripción" })).toContainText("Cuenta vinculadaSí");
    } else {
      await expect(section.getByRole("button", { name: "Eliminar suscripción simulada", exact: true })).toBeEnabled();
    }
    await capture(page, `delete-${scenario.status}`);
  });
}

test("suscripciones: eliminar una suscripción que ya no existe (404) muestra no encontrado", async ({ page }) => {
  const api = await mockSubscriptions(page, { deleteStatus: 404 });
  await page.goto(`/subscriptions/${deletable.paymentId}`);
  await page.getByRole("region", { name: "Eliminar suscripción simulada" })
    .getByRole("button", { name: "Eliminar suscripción simulada", exact: true })
    .click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Eliminar suscripción", exact: true }).click();
  await expect(page.getByRole("main").getByText("No encontramos esta suscripción.")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Detalle de suscripción");
  expect(api.deleteRequests).toHaveLength(1);
});

test("suscripciones: sin acción de eliminar para vinculadas, canjeadas, reales o Auth sin canDelete", async ({ page }) => {
  const api = await mockSubscriptions(page);
  const deleteButton = () => page.getByRole("button", { name: /eliminar/i });
  // Vinculada y canjeada, sin `canDelete` (Auth anterior).
  await page.goto(`/subscriptions/${simulated.paymentId}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(simulated.supportReference!);
  await expect(deleteButton()).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Eliminar suscripción simulada" })).toHaveCount(0);
  // Real, aunque Auth enviara `canDelete: true`.
  await page.goto(`/subscriptions/${live.paymentId}`);
  await expect(page.getByRole("region", { name: "Resumen de la suscripción" })).toBeVisible();
  await expect(deleteButton()).toHaveCount(0);
  // Simulada sin vínculo pero sin `canDelete`: cierre por defecto.
  await page.goto(`/subscriptions/${expiredLink.paymentId}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(expiredLink.supportReference!);
  await expect(deleteButton()).toHaveCount(0);
  // `canDelete: true` incoherente con un enlace canjeado: se explica, no se ofrece.
  await page.goto(`/subscriptions/${redeemedButFlagged.paymentId}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(redeemedButFlagged.supportReference!);
  await expect(deleteButton()).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Eliminar suscripción simulada" })).toContainText(
    "No se puede eliminar: el enlace de acceso ya se canjeó.",
  );
  expect(api.deleteRequests).toHaveLength(0);
});

test("suscripciones: eliminar en móvil e inglés sin desbordamiento", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const api = await mockSubscriptions(page, { english: true });
  await page.goto(`/subscriptions/${deletable.paymentId}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(deletable.supportReference!);
  const section = page.getByRole("region", { name: "Delete simulated subscription" });
  await expect(section).toContainText("It doesn't delete any user account.");
  await section.getByRole("button", { name: "Delete simulated subscription", exact: true }).click();
  const dialog = page.getByRole("alertdialog", { name: `Delete simulated subscription ${deletable.supportReference}?` });
  await expect(dialog).toContainText(`It doesn't guarantee ${deletable.email} becomes available`);
  const box = await dialog.boundingBox();
  expect(box && box.x >= 0 && box.x + box.width <= 390).toBe(true);
  expect(await noHorizontalOverflow(page)).toBe(true);
  await capture(page, "delete-confirm-mobile-en");
  await dialog.getByRole("button", { name: "Delete subscription", exact: true }).click();
  await expect(page).toHaveURL(/\/subscriptions$/);
  await expect(page.getByRole("status").filter({ hasText: "was deleted" })).toContainText(
    `Simulated subscription ${deletable.supportReference} was deleted.`,
  );
  expect(api.deleteRequests).toHaveLength(1);
  expect(await noHorizontalOverflow(page)).toBe(true);
});
