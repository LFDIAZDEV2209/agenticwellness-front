import { expect, type Page } from "@playwright/test";

export const heroPearl = (page: Page) => page.locator(".presence-burbuja [data-slot='vita-pearl']");
export const heroCanvas = (page: Page) => heroPearl(page).locator("canvas[data-live]");

/** Comprueba tinta de los ojos en el centro, lejos del borde y la sombra. */
export async function expectPaintedFace(page: Page) {
  await expect(heroCanvas(page)).toBeVisible();
  await expect.poll(() => heroCanvas(page).evaluate((canvas: HTMLCanvasElement) => {
    const { width, height } = canvas;
    const pixels = canvas.getContext("2d")!.getImageData(
      width * 0.4, height * 0.37, width * 0.2, height * 0.19,
    ).data;
    let ink = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] < 135 && pixels[i + 1] < 110 && pixels[i + 2] < 165 && pixels[i + 3] > 200) ink++;
    }
    return ink;
  })).toBeGreaterThan(16);
}

export const readFrame = (page: Page) =>
  heroCanvas(page).evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
