import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import sharp from "sharp";
import { makeIcons, png, variants } from "./icons.mjs";
import { pose } from "./options.mjs";
import { openRenderer, versions, withChromium } from "./render.mjs";
import { compareLayers, heroPreview, sheets } from "./review.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const assetsDir = resolve(root, "scripts/brand/perla-iris");
const evidenceDir = resolve(
  root,
  ".ai/operations/2026-12-01-agentic-design-v2/orb",
);
const expressionSize = 512;
const edition = "perla-iris-2";
const sha256 = (data) => createHash("sha256").update(data).digest("hex");
const webp = (input, quality = 86) =>
  sharp(input).webp({ quality, alphaQuality: 100, effort: 6 }).toBuffer();

const states = [
  { name: "open", label: "Abierto", blink: 0 },
  { name: "half", label: "Medio", blink: 0.5 },
  { name: "closed", label: "Cerrado", blink: 1 },
  { name: "gaze", label: "Mirada", blink: 0, gaze: [0.82, -0.62] },
];
const pass = (layer) => ({ name: layer, layer });
const full = [pass("full")];

async function sourceHash() {
  const files = [
    "generate.mjs",
    "icons.mjs",
    "options.mjs",
    "render.mjs",
    "review.mjs",
    "scene.html",
    "scene.mjs",
    ...variants.map((file) => `svg/${file}`),
  ].sort();
  const source = await Promise.all(
    files.map(async (file) => {
      const contents = await readFile(new URL(file, import.meta.url), "utf8");
      return [file, sha256(contents.replace(/\r\n/g, "\n"))];
    }),
  );
  return sha256(JSON.stringify(source));
}

async function emit(file, data, check = false) {
  if (check) {
    const current = await readFile(file);
    if (!current.equals(data)) {
      throw new Error(
        `Diferencia en ${file}: ${sha256(current)} → ${sha256(data)}.`,
      );
    }
    return;
  }
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, data);
}

async function expressionAssets(render) {
  const raw = await render(pose({ size: String(expressionSize) }), [
    pass("body"),
    ...states.flatMap((state) => [
      { ...state, name: `eyes-${state.name}`, layer: "eyes" },
      { ...state, name: `frame-${state.name}`, layer: "full" },
    ]),
  ]);
  const encode = async (name, quality) => webp(raw[name], quality);
  const layerNames = ["body", ...states.map(({ name }) => `eyes-${name}`)];
  const layers = Object.fromEntries(
    await Promise.all(
      layerNames.map(async (name) => [name, await encode(name, 94)]),
    ),
  );
  const metrics = {};
  let comparison;
  for (const { name } of states) {
    const result = await compareLayers(
      raw[`frame-${name}`],
      [layers.body, layers[`eyes-${name}`]],
      expressionSize,
    );
    metrics[name] = result.metrics;
    if (name === "open")
      comparison = {
        "Render completo": raw["frame-open"],
        "Capas WebP": result.composite,
      };
  }
  const layersBytes = Object.values(layers).reduce(
    (total, data) => total + data.length,
    0,
  );
  const passes = Object.values(metrics).every((state) =>
    Object.values(state).every(
      ({ meanMaxChannelError, visiblePixelsAbove16Percent }) =>
        meanMaxChannelError <= 6 && visiblePixelsAbove16Percent <= 6,
    ),
  );
  const frames = Object.fromEntries(
    await Promise.all(
      states.map(async ({ name }) => [
        `frame-${name}`,
        await encode(`frame-${name}`, 79),
      ]),
    ),
  );
  const framesBytes = Object.values(frames).reduce(
    (total, data) => total + data.length,
    0,
  );
  const useLayers = passes;
  const selected = useLayers ? layers : frames;
  if (
    Object.values(selected).reduce((total, data) => total + data.length, 0) >
    90_000
  ) {
    throw new Error(
      `Expresiones exceden el presupuesto: ${layersBytes} B por capas, ${framesBytes} B por fotogramas.`,
    );
  }
  const previews = Object.fromEntries(
    states.map(({ label, name }) => [label, raw[`frame-${name}`]]),
  );
  return {
    selected,
    previews,
    comparison,
    assessment: {
      format: useLayers ? "layers" : "frames",
      layersBytes,
      framesBytes,
      metrics,
      compared: "WebP layers vs full PNG",
    },
  };
}

async function generate(browser, args) {
  const renderer = await openRenderer(browser);
  try {
    if (args.output) {
      const { full: data } = await renderer.render(pose(args), full);
      const output = resolve(args.output);
      await emit(output, await sharp(data).png(png).toBuffer());
      console.log(`${output} · sha256 ${sha256(await readFile(output))}`);
      return;
    }

    const { full: hero1400 } = await renderer.render(
      pose({ size: "1400" }),
      full,
    );
    const { full: hero800 } = await renderer.render(
      pose({ size: "800" }),
      full,
    );
    const assets = await makeIcons(hero1400);
    for (const size of [800, 1400]) {
      const data = await sharp(size === 800 ? hero800 : hero1400)
        .png(png)
        .toBuffer();
      assets.set(`hero-${size}.png`, { data, sizes: [size] });
      assets.set(`hero-${size}.webp`, {
        data: await webp(data, size === 800 ? 82 : 86),
        sizes: [size],
      });
    }
    const expressions = await expressionAssets(renderer.render);
    for (const [name, data] of Object.entries(expressions.selected)) {
      assets.set(`expressions/${name}.webp`, { data, sizes: [expressionSize] });
    }
    const { evidence, stripPreview } = await sheets(
      browser,
      assets,
      expressions.previews,
      expressions.comparison,
    );
    if (args["review-dir"]) {
      for (const width of [390, 1440]) {
        await emit(
          join(resolve(args["review-dir"]), `strip-${width}.png`),
          await stripPreview(width),
        );
        for (const theme of ["Claro", "Oscuro"]) {
          const hero = assets.get(
            `hero-${width === 390 ? 800 : 1400}.webp`,
          ).data;
          await emit(
            join(
              resolve(args["review-dir"]),
              `hero-${width}-${theme.toLowerCase()}.png`,
            ),
            await heroPreview(browser, hero, width, theme),
          );
        }
      }
    }

    const manifest = {
      version: edition,
      sourceSha256: await sourceHash(),
      toolchain: { ...versions, libvips: sharp.versions.vips },
      expressions: expressions.assessment,
      assets: {},
      evidence: {},
    };
    for (const name of [...assets.keys()].sort()) {
      const { data, sizes } = assets.get(name);
      manifest.assets[name] = {
        sha256: sha256(data),
        bytes: data.length,
        dimensions: sizes.map((size) => [size, size]),
      };
    }
    for (const [name, data] of Object.entries(evidence)) {
      const { width, height } = await sharp(data).metadata();
      manifest.evidence[name] = {
        sha256: sha256(data),
        bytes: data.length,
        dimensions: [[width, height]],
      };
    }

    for (const [name, { data }] of assets)
      await emit(join(assetsDir, name), data, args.check);
    for (const [name, data] of Object.entries(evidence))
      await emit(join(evidenceDir, name), data, args.check);
    const manifestData = Buffer.from(JSON.stringify(manifest, null, 2) + "\n");
    await emit(join(assetsDir, "brand-assets.json"), manifestData, args.check);
    console.log(
      `${edition} · ${assets.size} assets · SHA-256 del manifiesto ${sha256(manifestData)}`,
    );
    console.log(JSON.stringify(expressions.assessment));
  } finally {
    await renderer.close();
  }
}

const keys = ["concept", "size", "yaw", "pitch", "gaze", "blink", "breath"];
const { values: args } = parseArgs({
  options: {
    ...Object.fromEntries(keys.map((name) => [name, { type: "string" }])),
    output: { type: "string" },
    "review-dir": { type: "string" },
    check: { type: "boolean" },
    help: { type: "boolean" },
  },
});
if (args.help) {
  console.log(`node scripts/brand/generate.mjs [--check] [--review-dir <carpeta>]
node scripts/brand/generate.mjs --output <archivo.png> [--concept perla|vidrio|ceramica]
  [--size 16..2048] [--yaw rad] [--pitch rad] [--gaze=x,y] [--blink 0..1] [--breath -1..1]`);
} else {
  if (
    args.output !== undefined &&
    (!/\.png$/i.test(args.output) || args.check || args["review-dir"])
  ) {
    throw new Error(
      "--output requiere una ruta .png y se ejecuta de forma independiente.",
    );
  }
  if (!args.output && keys.some((name) => args[name] !== undefined)) {
    throw new Error("Los parámetros de pose requieren --output <archivo.png>.");
  }
  if (args.output) pose(args);
  if (sharp.versions.sharp !== versions.sharp)
    throw new Error(`Se requiere sharp ${versions.sharp}.`);
  await withChromium((browser) => generate(browser, args));
}
