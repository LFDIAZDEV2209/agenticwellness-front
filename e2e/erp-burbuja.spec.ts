import { expect, test, type Page } from "@playwright/test";
import { join } from "node:path";
import { mockPatientsHttp, patientWorkspacePermissions } from "./fixtures/patients-http";
import { expectPaintedFace, heroCanvas, heroPearl, readFrame } from "./fixtures/vita-pearl";

const screenshots = process.env.E2E_BURBUJA_SCREENSHOTS;
const activity = [3, 5, 0, 7, 9, 4, 0, 12, 6, 3, 4, 1, 8, 7, 3];

async function expectNoHorizontalOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
}

async function capture(page: Page, filename: string) {
  if (!screenshots) return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(screenshots, filename), animations: "disabled" });
}

async function expectTokenContrast(page: Page) {
  const failures = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d")!;
    const probe = document.body.appendChild(document.createElement("span"));
    probe.hidden = true;
    const luminance = (token: string) => {
      probe.style.color = `var(${token})`;
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = getComputedStyle(probe).color;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b] = Array.from(context.getImageData(0, 0, 1, 1).data)
        .slice(0, 3)
        .map((value) => value / 255)
        .map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
      return r * 0.2126 + g * 0.7152 + b * 0.0722;
    };
    const textPairs = [
      ["--foreground", "--background"],
      ["--muted-foreground", "--card"],
      ["--muted-foreground", "--accent"],
      ["--primary", "--card"],
      ["--primary-foreground", "--primary"],
      ["--primary-foreground", "--primary-strong"],
      ["--accent-foreground", "--accent"],
      ["--aw-on-action", "--aw-action"],
      ["--aw-on-action", "--aw-iris-violet"],
      ["--sidebar-foreground", "--sidebar"],
      ["--sidebar-muted-foreground", "--sidebar"],
      ["--sidebar-active-text", "--sidebar-active-bg"],
      ...["destructive", "success", "warning", "info"].flatMap((tone) => [
        [`--${tone}-foreground`, `--${tone}`],
        [`--${tone}-soft-foreground`, `--${tone}-soft`],
      ]),
    ];
    const controlPairs = [
      ["--input", "--card"],
      ["--ring", "--card"],
      ["--ring", "--accent"],
      ["--sidebar-ring", "--sidebar-active-bg"],
      ...[1, 2, 3, 4, 5].map((index) => [`--chart-${index}`, "--card"]),
    ];
    const results = [...textPairs.map((pair) => ({ pair, minimum: 4.5 })),
      ...controlPairs.map((pair) => ({ pair, minimum: 3 }))].flatMap(({ pair, minimum }) => {
      const [a, b] = pair.map(luminance);
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      return ratio < minimum ? [`${pair.join(" / ")}: ${ratio.toFixed(2)} < ${minimum}`] : [];
    });
    probe.remove();
    return results;
  });
  expect(failures).toEqual([]);
}

for (const theme of ["light", "dark"] as const) {
  for (const width of [390, 1280]) {
    test(`Burbuja del ERP en ${theme} a ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 800 });
      await page.emulateMedia({ reducedMotion: "reduce", colorScheme: theme });
      await page.addInitScript((mode) => localStorage.setItem("copp-theme", mode), theme);

      await page.route("**/api/auth/refresh", (route) => route.fulfill({ status: 401, json: {} }));
      await page.goto("/login");
      await expect(page.getByRole("heading", { name: "Inicia sesión" })).toBeVisible();
      await expect(page.locator("html")).toHaveCSS("color-scheme", theme);
      await expect(heroPearl(page).locator('[data-slot="vita-pearl-face"]')).toBeVisible();
      await expect(page.locator("canvas")).toHaveCount(0);
      await expectNoHorizontalOverflow(page);
      await expectTokenContrast(page);
      await capture(page, `login-${theme}-${width}.png`);

      await page.unroute("**/api/auth/refresh");
      await mockPatientsHttp(page, { permissions: [...patientWorkspacePermissions, "Agents.View"] });
      await page.route("**/api/v1/dashboard/kpis?**", (route) => route.fulfill({ json: {
        totalPatients: 14, newPatients30d: 5, healthTests30d: 12,
        inventoryEntries30d: 3, inventoryExits30d: 2,
        programTasks30d: activity.reduce((total, value) => total + value, 0),
        activitySeries30d: Array.from({ length: 30 }, (_, index) => ({
          date: `Nov ${index + 1}`, newPatients: 0, tests: 0, entries: 0, exits: 0,
          programTasks: activity[index % activity.length],
        })),
      } }));
      await page.route("**/api/v1/agents?**", (route) =>
        route.fulfill({ json: { data: [], total: 0 } }));
      await page.route("**/api/v1/agents/active", (route) =>
        route.fulfill({ json: [{ id: "vita-qa", name: "Vita" }] }));
      await page.route("**/api/v1/agents/executions**", (route) =>
        route.fulfill({ json: { items: [], total: 12 } }));
      await page.goto("/dashboard");
      await expect(page.getByRole("heading", { name: "Actividad (30 días)" })).toBeVisible();
      await expect(page.getByText("Vita", { exact: true })).toBeVisible();
      await expect(page.getByText("No se pudieron cargar todas las métricas. Intenta de nuevo.")).toHaveCount(0);
      await expect(page.locator("html")).toHaveCSS("color-scheme", theme);
      await expectNoHorizontalOverflow(page);
      await capture(page, `dashboard-${theme}-${width}.png`);

      if (width === 390) {
        await page.getByRole("button", { name: "Abrir menú" }).click();
        await expect(page.getByRole("dialog").locator('[data-slot="burbuja"]')).toBeVisible();
        await expectNoHorizontalOverflow(page);
        await capture(page, `dashboard-menu-${theme}-${width}.png`);
      } else {
        await expect(page.locator('aside [data-slot="burbuja"]:visible')).toBeVisible();
      }

      await page.goto("/agents/playground");
      await expect(page.getByText("Elegí un agente para probar")).toBeVisible();
      await expect(page.locator('main [data-slot="vita-pearl-face"]')).toBeVisible();
      await expectNoHorizontalOverflow(page);
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await expect(page.locator('main [data-slot="vita-pearl"] canvas[data-live]')).toBeVisible();
      await expect(page.locator("canvas")).toHaveCount(1);

      await page.goto("/agents");
      await expect(page.getByText("No hay agentes", { exact: true })).toBeVisible();
      await expect(page.locator('main [data-slot="vita-pearl"] canvas[data-live]')).toBeVisible();
      await expect(page.locator("canvas")).toHaveCount(1);
      await expectNoHorizontalOverflow(page);
    });
  }
}

test("la Perla anima su lienzo y duerme fuera de vista o con la pestaña oculta", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.route("**/api/auth/refresh", (route) => route.fulfill({ status: 200, json: {} }));
  await page.goto("/login");
  await expectPaintedFace(page);

  const first = await readFrame(page);
  await expect.poll(() => readFrame(page)).not.toBe(first);
  await page.getByRole("button", { name: "Vita", exact: true }).click();
  await expect(heroCanvas(page)).toHaveAttribute("data-pose", "greet");
  await expect(heroCanvas(page)).not.toHaveAttribute("data-pose", "greet");

  const expectFrozen = async () => {
    await expect.poll(() => heroCanvas(page).evaluate(async (canvas: HTMLCanvasElement) => {
      const first = canvas.toDataURL();
      await new Promise((resolve) => setTimeout(resolve, 200));
      return canvas.toDataURL() === first;
    })).toBe(true);
  };
  await heroPearl(page).evaluate((pearl) => { pearl.style.transform = "translateX(-200vw)"; });
  await expectFrozen();
  const offscreen = await readFrame(page);
  await heroPearl(page).evaluate((pearl) => { pearl.style.removeProperty("transform"); });
  await expect.poll(() => readFrame(page)).not.toBe(offscreen);

  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expectFrozen();
  const hidden = await readFrame(page);
  await page.evaluate(() => {
    Reflect.deleteProperty(document, "hidden");
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => readFrame(page)).not.toBe(hidden);
});

test("el acento guardado cambia el botón pero no recolorea la Perla", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 4 });
  });
  await page.route("**/api/auth/refresh", (route) => route.fulfill({ status: 401, json: {} }));
  await page.goto("/login");
  await expectPaintedFace(page);
  const cleanFrame = await readFrame(page);
  const submit = page.getByRole("button", { name: "Comencemos" });
  const cleanButton = await submit.evaluate((button) => getComputedStyle(button).backgroundColor);
  const dpr = await heroCanvas(page).evaluate((canvas: HTMLCanvasElement) =>
    canvas.width / Math.round(canvas.getBoundingClientRect().width));
  expect(dpr).toBe(2);

  await page.evaluate(() => localStorage.setItem("copp-accent", "#182D56"));
  await page.reload();
  await expectPaintedFace(page);
  await expect(submit).toHaveCSS("background-color", "rgb(24, 45, 86)");
  expect(cleanButton).not.toBe("rgb(24, 45, 86)");
  expect(await readFrame(page)).toBe(cleanFrame);
  await expectNoHorizontalOverflow(page);
});
