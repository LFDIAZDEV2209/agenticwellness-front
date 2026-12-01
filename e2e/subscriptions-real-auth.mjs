/**
 * KAN-189 · Auth, PostgreSQL y SMTP Mailpit desechables, todos en loopback.
 * Preparar Auth/Api schema con el runbook de paid-membership. Arrancar ERP con
 * NEXT_PUBLIC_GATEWAY_URL apuntando a Auth local. Solo las rutas ajenas a Auth
 * se simulan para cargar la interfaz. No se usa un proveedor de pagos.
 *
 * AUTH_FIXTURE_URL, MAILPIT_FIXTURE_URL, E2E_BASE_URL, SUBSCRIPTIONS_QA_EMAIL,
 * SUBSCRIPTIONS_QA_PASSWORD deben corresponder al ensayo local.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium, expect } from "playwright/test";

function loopback(value) {
  const url = new URL(value);
  assert.ok(url.protocol === "http:" && ["127.0.0.1", "localhost"].includes(url.hostname));
  return url.origin;
}

const erp = loopback(process.env.E2E_BASE_URL ?? "http://localhost:3062");
const auth = loopback(process.env.AUTH_FIXTURE_URL);
const inbox = loopback(process.env.MAILPIT_FIXTURE_URL);
const qaEmail = process.env.SUBSCRIPTIONS_QA_EMAIL;
const qaPassword = process.env.SUBSCRIPTIONS_QA_PASSWORD;
assert.ok(qaEmail?.endsWith("@example.test") && qaPassword, "Se requiere un administrador sintético local.");

const paymentId = randomUUID();
const email = "qa-" + paymentId.slice(0, 8) + "@example.test";
const purchase = { paymentId, email, plan: "monthly", language: "es", checkoutKey: randomUUID() };
for (let i = 0; i < 2; i++) {
  const response = await fetch(auth + "/api/auth/paid-activation/demo/confirm", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(purchase),
    redirect: "error",
  });
  assert.equal(response.status, 202, "Confirmación local del checkout simulado");
}

await expect.poll(async () => {
  const response = await fetch(inbox + "/api/v1/messages", { redirect: "error" });
  const { messages } = await response.json();
  return messages.filter(message => message.To?.some(item => item.Address === email)).length;
}, { timeout: 25_000 }).toBe(1);

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: "block" });
  // No descargar recursos externos (incluidos los referenciados por un fixture).
  await context.route("**/*", route => new URL(route.request().url()).origin === erp ? route.continue() : route.abort());
  await context.route("**/api/v1/**", route => {
    if (new URL(route.request().url()).pathname === "/api/v1/me/context") return route.fulfill({ json: {
      userId: "qa", employeeId: null, professionalId: null, organization: null, isProfessional: false,
      onboardingCompleted: true, clinics: [], activeClinicId: null,
    } });
    return route.fulfill({ json: [] });
  });
  const login = await context.request.post(erp + "/api/auth/login", { data: { email: qaEmail, password: qaPassword, application: "erp" } });
  assert.equal(login.status(), 200, "Login ERP real y sintético");
  const page = await context.newPage();
  const verified = [];
  page.on("response", response => {
    if (response.url().includes("/api/auth/erp/subscriptions") && response.status() === 200) verified.push(response.url());
  });
  await page.goto(erp + "/subscriptions");
  const ref = page.getByRole("table", { name: "Suscripciones registradas" }).getByRole("link", { name: paymentId, exact: true });
  await expect(ref).toBeVisible({ timeout: 25_000 });
  await page.getByLabel("Referencia de pago o correo", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Aplicar filtros", exact: true }).click();
  await expect.poll(() => verified.some(url => new URL(url).searchParams.get("q") === email)).toBe(true);
  await expect(ref).toHaveCount(1);
  await ref.click();
  await expect(page).toHaveURL(new RegExp("/subscriptions/" + paymentId + "$"));
  await expect(page.getByRole("region", { name: "Resumen de la suscripción" })).toContainText(email);
  await expect(page.getByRole("list", { name: "Línea de tiempo" })).toContainText("Pago confirmado");
  await expect(page.getByRole("region", { name: "Correo de acceso" })).toContainText("Aceptado por el servidor SMTP");
  assert.ok(verified.some(url => new URL(url).pathname.endsWith(paymentId)), "Detalle servido por Auth, no interceptado");
  console.log("Confirmación repetida → un mensaje Mailpit → login Auth real → ERP por email → detalle, historia y SMTP aceptado.");
} finally {
  await browser.close();
}
