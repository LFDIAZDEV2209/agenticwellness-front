import { chromium } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const versions = {
  three: "0.185.0",
  playwright: "1.62.1",
  chromium: "151.0.7922.34",
  chromiumRevision: "1234",
  sharp: "0.35.3",
  svgo: "4.1.0",
};
export { versions };

const threeModule = new URL(import.meta.resolve("three"));
const content = new Map([
  ["/", [new URL("./scene.html", import.meta.url), "text/html; charset=utf-8"]],
  ["/scene.mjs", [new URL("./scene.mjs", import.meta.url), "text/javascript"]],
  ["/three.module.js", [threeModule, "text/javascript"]],
  [
    "/three.core.js",
    [new URL("./three.core.js", threeModule), "text/javascript"],
  ],
]);

export async function withChromium(run) {
  const playwright = require("@playwright/test/package.json").version;
  if (playwright !== versions.playwright)
    throw new Error(`Se requiere Playwright ${versions.playwright}.`);
  const browser = await chromium.launch({
    headless: true,
    args: [
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
      "--ignore-gpu-blocklist",
    ],
  });
  try {
    if (browser.version() !== versions.chromium) {
      throw new Error(
        `Se requiere Chromium ${versions.chromium}, recibido ${browser.version()}.`,
      );
    }
    return await run(browser);
  } finally {
    await browser.close();
  }
}

export async function openRenderer(browser) {
  const page = await browser.newPage({
    deviceScaleFactor: 1,
    serviceWorkers: "block",
  });
  const origin = "http://orb.invalid";
  const files = new Map(
    await Promise.all(
      [...content].map(async ([path, [file, type]]) => [
        path,
        { body: await readFile(file), contentType: type },
      ]),
    ),
  );
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    const file = files.get(url.pathname);
    if (url.origin !== origin || !file) return route.abort();
    return route.fulfill(file);
  });
  try {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    await page.goto(origin, { waitUntil: "load", timeout: 30_000 });
    if (errors.length) throw new Error(errors.join("\n"));
    const info = await page.evaluate(() => window.orbRenderer);
    if (info?.mode !== "aurora" || info?.renderer !== "canvas2d") {
      throw new Error(`Entorno de render inesperado: ${JSON.stringify(info)}.`);
    }
    return {
      async render(params, passes) {
        const images = await page.evaluate(
          ({ params, passes }) => window.renderOrb(params, passes),
          { params, passes },
        );
        if (errors.length) throw new Error(errors.join("\n"));
        return Object.fromEntries(
          Object.entries(images).map(([key, value]) => [
            key,
            Buffer.from(value, "base64"),
          ]),
        );
      },
      close: () => page.close(),
    };
  } catch (error) {
    await page.close();
    throw error;
  }
}
