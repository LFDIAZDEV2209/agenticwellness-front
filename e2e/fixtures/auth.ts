import { expect, type Page } from "@playwright/test";
import { loadFixtures } from "./e2e-data";

/** Envía el formulario visible y espera la redirección del login. */
export async function confirmLogin(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Comencemos", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

/** Login por UI con las credenciales indicadas. */
export async function login(
  page: Page,
  email: string,
  password: string,
): Promise<void> {
  await page.goto("/login");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(password);
  await confirmLogin(page);
}

/** Login con el profesional sembrado por `seed-e2e.py` (dueño de las citas). */
export async function loginAsProfessional(page: Page): Promise<void> {
  const { professional } = loadFixtures();
  await login(page, professional.email, professional.password);
}

/**
 * Login con el admin del Auth seeder (permisos globales). Los journeys de
 * sala/detalle lo usan para no depender del scope de clínica en el header
 * `X-Clinic-Id` (ver e2e/README.md, limitaciones).
 */
export async function loginAsAdmin(page: Page): Promise<void> {
  await login(
    page,
    process.env.E2E_ADMIN_EMAIL ?? "admin@coppaddresd.com",
    process.env.E2E_ADMIN_PASSWORD ?? "Test@1234",
  );
}
