import { expect, test, type Page } from "@playwright/test";

/**
 * Identidad Agentic Wellness del login (openspec agentic-erp-login-brand).
 * Autocontenido: la red de autenticación se simula con `page.route`, así que
 * no requiere el stack local; valida marca, metadata, iconos, motion, i18n,
 * responsive, teclado y estados del formulario sin credenciales reales.
 */

const LEGACY_ASSET = /LogoIndividual|LogoConLetras|unsplash/i;

async function mockAuth(page: Page, { loginDelayMs = 0 } = {}) {
  await page.route("**/api/auth/refresh", (route) =>
    route.fulfill({ status: 401, contentType: "application/json", body: "{}" }),
  );
  await page.route("**/api/auth/login", async (route) => {
    if (loginDelayMs)
      await new Promise((resolve) => setTimeout(resolve, loginDelayMs));
    await route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ message: "Credenciales inválidas" }),
    });
  });
}

test.describe("login: identidad Agentic Wellness", () => {
  test.beforeEach(async ({ page, context }) => {
    await context.clearCookies();
    await mockAuth(page);
  });

  test("no carga activos heredados ni imágenes externas", async ({ page }) => {
    const requested: string[] = [];
    page.on("request", (request) => requested.push(request.url()));
    await page.goto("/login");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.waitForLoadState("networkidle");

    expect(requested.filter((url) => LEGACY_ASSET.test(url))).toEqual([]);
    const origin = new URL(page.url()).origin;
    const externalImages = requested.filter(
      (url) =>
        /\.(png|jpe?g|webp|avif|svg)(\?|$)/i.test(url) &&
        !url.startsWith(origin),
    );
    expect(externalImages).toEqual([]);
    await expect(
      page.locator('img[src*="/brand/agentic-wellness-symbol.svg"]'),
    ).toHaveCount(1);
  });

  test("el head declara iconos, manifest, theme-color y noindex", async ({
    page,
  }) => {
    await page.goto("/login");
    await expect(
      page.locator('link[rel="icon"][href*="favicon.ico"]'),
    ).toHaveCount(1);
    await expect(
      page.locator('link[rel="icon"][type="image/svg+xml"]'),
    ).toHaveCount(1);
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
    await expect(page.locator('link[rel="manifest"]')).toHaveCount(1);
    await expect(page.locator('meta[name="theme-color"]')).toHaveCount(2);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      /noindex/,
    );
    await expect(page).toHaveTitle("Agentic Wellness IA · ERP");
  });

  test("favicon, manifest y robots responden con contenido válido", async ({
    request,
  }) => {
    const ico = await request.get("/favicon.ico");
    expect(ico.status()).toBe(200);
    const bytes = await ico.body();
    expect([...bytes.subarray(0, 4)]).toEqual([0, 0, 1, 0]);
    expect(bytes.readUInt16LE(4)).toBe(3);

    const manifest = await request.get("/manifest.webmanifest");
    expect(manifest.status()).toBe(200);
    const json = await manifest.json();
    expect(json.name).toBe("Agentic Wellness · ERP");
    expect(json.icons.map((icon: { sizes: string }) => icon.sizes)).toEqual(
      expect.arrayContaining(["192x192", "512x512"]),
    );

    const robots = await request.get("/robots.txt");
    expect(await robots.text()).toMatch(/Disallow: \/\s*$/m);

    for (const path of [
      "/icon.svg",
      "/apple-icon.png",
      "/brand/icon-192.png",
    ]) {
      expect((await request.get(path)).status(), path).toBe(200);
    }
  });

  test("sin claims inventados ni animación SMIL", async ({ page }) => {
    await page.goto("/login");
    const text = await page.locator("body").innerText();
    expect(text).not.toMatch(
      /extremo a extremo|end-to-end|12\.8K|99\.8%|Agentes IA activos/i,
    );
    await expect(page.getByText("Conexión cifrada (TLS)")).toBeVisible();
    await expect(page.locator("animate, animateTransform")).toHaveCount(0);
  });

  test("con movimiento reducido no hay animaciones y todo es visible", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/login");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const state = await page.evaluate(() => ({
      running: document.getAnimations().filter((a) => a.playState === "running")
        .length,
      hidden: [...document.querySelectorAll(".aw-rise")].filter(
        (el) => getComputedStyle(el).opacity !== "1",
      ).length,
    }));
    expect(state).toEqual({ running: 0, hidden: 0 });
  });

  test("la entrada animada es finita (sin bucles)", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/login");
    const timings = await page.evaluate(() =>
      document.getAnimations().map((a) => a.effect?.getTiming().iterations),
    );
    expect(timings.every((iterations) => iterations === 1)).toBe(true);
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            document.getAnimations().filter((a) => a.playState === "running")
              .length,
        ),
      )
      .toBe(0);
  });

  test("cambiar a inglés traduce el login y la marca", async ({ page }) => {
    await page.goto("/login");
    await page
      .getByRole("button", { name: "Cambiar idioma a English" })
      .click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      /Sign in\s*to your clinical console/,
    );
    await expect(page.locator("#email")).toHaveAttribute(
      "placeholder",
      "name@clinic.com",
    );
    await expect(page.getByText("Remember me", { exact: true })).toBeVisible();
    await expect(page.getByText("Encrypted connection (TLS)")).toBeVisible();
    await expect(
      page.getByText("Agentic Wellness AI", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("slider", { name: "Get started" }),
    ).toBeVisible();
  });

  for (const width of [320, 390, 768, 1440]) {
    test(`sin desborde horizontal y controles ≥ 44 px a ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/login");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const layout = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        email: document.querySelector("#email")!.getBoundingClientRect().height,
        password: document.querySelector("#password")!.getBoundingClientRect()
          .height,
        cta: document
          .querySelector('[role="presentation"]')!
          .getBoundingClientRect().height,
      }));
      expect(layout.overflow).toBe(0);
      expect(layout.email).toBeGreaterThanOrEqual(44);
      expect(layout.password).toBeGreaterThanOrEqual(44);
      expect(layout.cta).toBeGreaterThanOrEqual(44);
      // El panel de marca solo existe visualmente desde lg (1024 px).
      await expect(page.locator("#login-brand-statement")).toBeVisible({
        visible: width >= 1024,
      });
    });
  }

  test("orden de tabulación y foco visible en el CTA completo", async ({
    page,
  }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.locator("body").click({ position: { x: 2, y: 2 } });
    const order: string[] = [];
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press("Tab");
      order.push(
        await page.evaluate(() => {
          const el = document.activeElement as HTMLElement;
          return (
            el.getAttribute("role") ||
            el.id ||
            el.getAttribute("aria-label") ||
            el.tagName
          );
        }),
      );
    }
    expect(order).toEqual([
      "Cambiar idioma a English",
      "email",
      "password",
      "Mostrar contraseña",
      "checkbox",
      "slider",
    ]);
    const outline = await page
      .locator('[role="presentation"]')
      .evaluate((el) => getComputedStyle(el).outlineStyle);
    expect(outline).toBe("solid");
  });

  test("Enter desde un campo envía, muestra busy y luego el error", async ({
    page,
  }) => {
    await page.unroute("**/api/auth/login");
    await mockAuth(page, { loginDelayMs: 1500 });
    await page.goto("/login");
    await page.locator("#email").fill("nadie@example.com");
    await page.locator("#password").fill("ClaveIncorrecta123!");
    await page.locator("#password").press("Enter");
    await expect(page.locator("#email")).toBeDisabled();
    await expect(page.getByText("Verificando credenciales...")).toBeVisible();
    await expect(page.locator("form [role=alert]")).toContainText(
      "Credenciales inválidas",
    );
    await expect(page).toHaveURL(/\/login/);
    await expect(page.locator("#email")).toBeEnabled();
  });

  test("sesión expirada muestra el aviso con contraste legible", async ({
    page,
  }) => {
    await page.goto("/login?expired=1");
    const alert = page
      .getByRole("alert")
      .filter({ hasText: "Tu sesión expiró" });
    await expect(alert).toBeVisible();
    const colors = await alert.evaluate((el) => {
      const s = getComputedStyle(el);
      return { color: s.color, background: s.backgroundColor };
    });
    expect(colors.color).not.toBe(colors.background);
    expect(colors.color).not.toBe("rgb(255, 255, 255)");
  });
});
