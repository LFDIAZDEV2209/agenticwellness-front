import { expect, test, type Page } from "@playwright/test";
import { expectPaintedFace, heroCanvas, heroPearl, readFrame } from "./fixtures/vita-pearl";

const base = "/brand/perla-iris";
const submit = (page: Page) => page.getByRole("button", { name: "Comencemos" });
const loginRoute = "**/api/auth/login";

async function fillLogin(page: Page) {
  await page.locator("#email").fill("nadie@example.com");
  await page.locator("#password").fill("prueba-qa");
}

test.beforeEach(async ({ page }) => {
  await page.route("**/api/auth/refresh", (route) => route.fulfill({ status: 401, json: {} }));
});

test("publica la Burbuja viva, favicon, apple icon, manifest y noindex", async ({ page, request }) => {
  const problems: string[] = [];
  const images: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && !/401/.test(message.text())) problems.push(message.text());
  });
  page.on("request", (request) => {
    if (request.resourceType() === "image") images.push(request.url());
  });
  page.on("requestfailed", (request) => problems.push(request.url()));
  page.on("response", (response) => {
    if (response.status() >= 400 && !(response.status() === 401 && response.url().endsWith("/api/auth/refresh"))) {
      problems.push(`${response.status()} ${response.url()}`);
    }
  });
  await page.goto("/login");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Inicia sesión");
  await expect(heroPearl(page)).toHaveAttribute("aria-hidden", "true");
  await expectPaintedFace(page);
  expect(images.filter((url) => /perla-iris\/(hero-|expressions\/)/.test(url))).toEqual([]);
  await expect(page.locator("canvas")).toHaveCount(1);
  await expect(page.locator("animate, [role=slider]")).toHaveCount(0);
  expect(images.filter((url) => !url.startsWith(new URL(page.url()).origin) || /LogoIndividual|LogoConLetras|unsplash/i.test(url))).toEqual([]);
  expect(problems).toEqual([]);

  await expect(page).toHaveTitle("Vita by Antares | Agentic Wellness IA");
  for (const selector of ['link[rel=icon][href*="favicon.ico"]', 'link[rel=icon][type="image/png"]',
    'link[rel=apple-touch-icon]', 'link[rel=manifest]']) await expect(page.locator(selector)).toHaveCount(1);
  await expect(page.locator('meta[name=robots]')).toHaveAttribute("content", /noindex/);
  await expect(page.locator('meta[name="theme-color"]')).toHaveCount(2);
  const manifest = await request.get("/manifest.webmanifest");
  expect(manifest.ok()).toBeTruthy();
  expect((await manifest.json()).icons).toMatchObject([
    { src: `${base}/icon-192.png`, sizes: "192x192", purpose: "any" },
    { src: `${base}/icon-512.png`, sizes: "512x512", purpose: "any" },
    { src: `${base}/maskable-512.png`, sizes: "512x512", purpose: "maskable" },
  ]);
  const ico = await (await request.get("/favicon.ico")).body();
  expect([...ico.subarray(0, 6)]).toEqual([0, 0, 1, 0, 3, 0]);
  for (const url of ["/icon.png", "/apple-icon.png", `${base}/maskable-512.png`]) {
    expect((await request.get(url)).ok(), url).toBeTruthy();
  }
  expect(await (await request.get("/robots.txt")).text()).toMatch(/Disallow: \/\s*$/m);
});

for (const trigger of ["click", "Enter"] as const) {
  test(`${trigger} envía una sola solicitud, presenta busy y recupera un error`, async ({ page }) => {
    let requests = 0;
    let payload: unknown;
    let release = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route(loginRoute, async (route) => {
      requests++;
      payload = route.request().postDataJSON();
      await held;
      await route.fulfill({ status: 401, json: { message: "Credenciales inválidas" } });
    });
    try {
      await page.goto("/login");
      await expectPaintedFace(page);
      await page.locator("#email").focus();
      await expect(heroCanvas(page)).toHaveAttribute("data-pose", "listening");
      const attentive = await readFrame(page);
      await fillLogin(page);
      const button = submit(page);
      await expect(page.locator('form button[type="submit"]')).toHaveCount(1);
      await expect(page.locator("form")).toHaveAttribute("method", "post");
      if (trigger === "click") await button.click();
      else await page.locator("#password").press("Enter");
      await expect(page.getByRole("button", { name: "Verificando credenciales..." })).toBeDisabled();
      await expect(page.locator("form")).toHaveAttribute("aria-busy", "true");
      await expect(page.locator(".presence-login")).toHaveAttribute("data-state", "busy");
      await expect(heroCanvas(page)).toHaveAttribute("data-pose", "thinking");
      await expect.poll(() => readFrame(page)).not.toBe(attentive);
      await page.locator("form").evaluate((form: HTMLFormElement) => form.requestSubmit());
      await page.keyboard.press("Enter");
      await expect.poll(() => requests).toBe(1);
      expect(payload).toMatchObject({ email: "nadie@example.com", password: "prueba-qa", rememberMe: true });
      release();
      await expect(page.getByRole("main").getByRole("alert")).toHaveText("Credenciales inválidas");
      await expect(page.locator(".presence-login")).toHaveAttribute("data-state", "error");
      await expect(heroCanvas(page)).toHaveAttribute("data-pose", "caring");
      await expect(submit(page)).toBeEnabled();
      await expect(page).toHaveURL(/\/login$/);
      expect(requests).toBe(1);
    } finally {
      release();
    }
  });
}

test("login exitoso sigue redirigiendo al dashboard", async ({ page }) => {
  const session = { accessToken: "token-qa", tokenType: "Bearer", expiresIn: 3600 };
  let signedIn = false;
  await page.route("**/api/auth/refresh", (route) => signedIn
    ? route.fulfill({ json: session })
    : route.fallback());
  await page.route("**/api/v1/**", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/auth/me/preferences", (route) => route.fulfill({ json: { lang: "es", accentColor: null } }));
  await page.route(loginRoute, (route) => {
    signedIn = true;
    return route.fulfill({ json: session });
  });
  await page.route("**/api/auth/me", (route) => route.fulfill({
    json: { id: "qa", email: "nadie@example.com", firstName: "QA", lastName: "Local", roles: ["Admin"], permissions: [] },
  }));
  await page.goto("/login");
  // Captura el estado incluso si el dashboard está precargado y reemplaza la pantalla enseguida.
  const observed = page.evaluate(() => new Promise<boolean>((resolve) => {
    const pearl = document.querySelector("[data-slot='vita-pearl']")!;
    const observer = new MutationObserver(() => {
      if (pearl.getAttribute("data-expression") === "delight") {
        observer.disconnect();
        resolve(true);
      }
    });
    observer.observe(pearl, { attributes: true, attributeFilter: ["data-expression"] });
    setTimeout(() => { observer.disconnect(); resolve(false); }, 5000);
  }));
  await fillLogin(page);
  await submit(page).click();
  await expect(page).toHaveURL(/\/dashboard/);
  expect(await observed).toBe(true);
});

test("muestra el aviso de expiración y lo localiza, sin recuperación ficticia", async ({ page }) => {
  await page.goto("/login?expired=1");
  const alert = page.getByRole("main").getByRole("alert");
  await expect(alert).toContainText("Tu sesión expiró");
  await page.getByRole("button", { name: "Cambiar idioma a English" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sign in");
  await expect(alert).toContainText("Your session");
  await expect(page.getByText("Vita by Antares", { exact: true })).toBeVisible();
  await expect(page.getByText("Agentic Wellness AI", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Get started" })).toBeVisible();
  await expect(page.locator(".presence-welcome")).toContainText("Welcome back.");
  await expect(page.getByRole("link", { name: /olvidaste|forgot/i })).toHaveCount(0);
});

test("demo rellena los campos solo en desarrollo", async ({ page }) => {
  await page.goto("/login");
  const demo = page.locator(".presence-demo");
  if (process.env.E2E_LOGIN_PRODUCTION === "1") {
    await expect(demo).toHaveCount(0);
    return;
  }
  await expect(demo).toContainText("Credenciales de demostración");
  await demo.getByRole("button").first().click();
  await expect(page.locator("#email")).not.toHaveValue("");
  await expect(page.locator("#password")).not.toHaveValue("");
});

test("la Burbuja queda visible y estática con movimiento reducido", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  const pearl = heroPearl(page);
  const face = pearl.locator('[data-slot="vita-pearl-face"]');
  await expect(face).toBeVisible();
  await expect(pearl.locator("canvas")).toHaveCount(0);
  expect(await pearl.evaluate((element) => element.getAnimations({ subtree: true }).length)).toBe(0);
  await page.locator("#email").focus();
  await expect(face.locator("path")).toHaveAttribute("d", "M46.5 53 Q50 55 53.5 53");
  await page.getByRole("button", { name: "Vita", exact: true }).press("Enter");
  await expect(face).toBeVisible();
  await expect(pearl.locator("[data-pose]")).toHaveAttribute("data-pose", "greet");
  await expect(pearl.locator("canvas")).toHaveCount(0);

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expectPaintedFace(page);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(pearl.locator("canvas")).toHaveCount(0);
  await expect(face).toBeVisible();
  expect(await pearl.evaluate((element) => element.getAnimations({ subtree: true }).length)).toBe(0);
  await expect(submit(page)).toBeEnabled();
});

test("si Canvas 2D no está disponible se conserva el rostro estático", async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto("/login");
  await expect(heroPearl(page).locator("canvas")).toHaveCount(1);
  await expect(heroCanvas(page)).toHaveCount(0);
  await expect(heroPearl(page).locator('[data-slot="vita-pearl-face"]')).toBeVisible();
});

for (const width of [320, 390, 768, 1280, 1440, 1920]) {
  test(`composición y campos de 48 px a ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/login");
    const measured = await page.evaluate(() => {
      const bounds = (selector: string) => document.querySelector(selector)!.getBoundingClientRect().toJSON();
      return {
        orb: bounds(".presence-burbuja"), card: bounds(".presence-card-shell"),
        email: bounds("#email"), password: bounds("#password"), button: bounds("button[type=submit]"),
        overflow: document.documentElement.scrollWidth - innerWidth,
      };
    });
    expect(measured.overflow).toBe(0);
    expect(measured.email.height).toBe(48);
    expect(measured.password.height).toBe(48);
    expect(measured.button.height).toBeGreaterThanOrEqual(48);
    if (width >= 1024) expect(measured.orb.right).toBeLessThan(measured.card.left);
    else expect(measured.orb.top).toBeLessThan(measured.card.top);
    if (width === 390) expect(measured.button.bottom).toBeLessThanOrEqual(844);
  });
}

test("foco y orden de teclado", async ({ page }) => {
  await page.goto("/login");
  for (const target of [
    page.getByRole("button", { name: "Cambiar idioma a English" }),
    page.getByRole("button", { name: "Vita", exact: true }),
    page.locator("#email"), page.locator("#password"),
    page.getByRole("button", { name: "Mostrar contraseña" }),
    page.getByRole("checkbox", { name: "Recordar sesión" }), submit(page),
  ]) {
    await page.keyboard.press("Tab");
    await expect(target).toBeFocused();
    await expect(target).toHaveCSS("outline-style", "solid");
  }
});
