import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import sharp from "sharp";
import { densities, night } from "./icons.mjs";
import { pose } from "./options.mjs";

const assets = fileURLToPath(
  new URL("../../public/brand/perla-iris/", import.meta.url),
);
const evidence = fileURLToPath(
  new URL(
    "../../.ai/operations/2026-12-01-agentic-design-v2/orb/",
    import.meta.url,
  ),
);
const manifest = JSON.parse(
  await readFile(join(assets, "brand-assets.json"), "utf8"),
);
const digest = (data) => createHash("sha256").update(data).digest("hex");
const asset = (name) => join(assets, name);
const legacyHashes = new Set([
  // PNG heredado de la app y símbolo SVG anterior del ERP.
  "306ed8e80e31eaf6c7df13a3cb9749d121c4c5be90f258aed66b6bc6a6b98fcb",
  "bac77a17ae566bbfd99f87fd3910c90d337d5b83c2496bdcb27d22728c6104a7",
  "c514c676c692064c4d47d65f8662dfddfcd34b88995f7acdd1ddcd73e2766b21",
]);

test("manifiesto completo, hashes, bytes y dimensiones de los ficheros", async () => {
  const actual = (
    await readdir(assets, { recursive: true, withFileTypes: true })
  )
    .filter((entry) => entry.isFile())
    .map((entry) =>
      join(entry.parentPath, entry.name)
        .slice(assets.length)
        .replaceAll("\\", "/"),
    )
    .filter((name) => name !== "brand-assets.json")
    .sort();
  assert.deepEqual(actual, Object.keys(manifest.assets).sort());
  assert.match(manifest.sourceSha256, /^[0-9a-f]{64}$/);
  for (const [folder, entries] of [
    [assets, manifest.assets],
    [evidence, manifest.evidence],
  ]) {
    for (const [name, { sha256, bytes, dimensions }] of Object.entries(
      entries,
    )) {
      const data = await readFile(join(folder, name));
      assert.equal(data.length, bytes, name);
      assert.equal(digest(data), sha256, name);
      assert.ok(!legacyHashes.has(sha256), name);
      assert.doesNotMatch(name, /logoindividual|coppaddr/i);
      if (name.endsWith(".ico")) continue;
      const { width, height } = await sharp(data).metadata();
      assert.deepEqual([[width, height]], dimensions, name);
      if (name.endsWith(".svg")) {
        const svg = data.toString("utf8");
        assert.match(svg, /<radialGradient/);
        assert.doesNotMatch(svg, /coppaddr|<image|<script|<foreignObject/i);
      }
    }
  }
});

test("ICO contiene exactamente los PNG ópticos de 16, 32 y 48 px", async () => {
  const ico = await readFile(asset("favicon.ico"));
  assert.deepEqual(
    [ico.readUInt16LE(0), ico.readUInt16LE(2), ico.readUInt16LE(4)],
    [0, 1, 3],
  );
  let offset = 54;
  for (const [index, size] of [16, 32, 48].entries()) {
    const entry = 6 + 16 * index;
    const length = ico.readUInt32LE(entry + 8);
    assert.deepEqual([ico[entry], ico[entry + 1]], [size, size]);
    assert.equal(ico.readUInt32LE(entry + 12), offset);
    const png = await readFile(asset(`favicon-${size}.png`));
    assert.deepEqual(ico.subarray(offset, offset + length), png);
    const { width, height } = await sharp(png).metadata();
    assert.deepEqual([width, height], [size, size]);
    offset += length;
  }
  assert.equal(ico.length, offset);
  assert.deepEqual(manifest.assets["favicon.ico"].dimensions, [
    [16, 16],
    [32, 32],
    [48, 48],
  ]);
});

function luminance(rgb) {
  const weights = [0.2126, 0.7152, 0.0722];
  return rgb.reduce((sum, value, channel) => {
    const srgb = value / 255;
    const linear =
      srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
    return sum + weights[channel] * linear;
  }, 0);
}

function contrast(a, b) {
  const [first, second] = [luminance(a), luminance(b)];
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

test("glifos a tamaño nativo: la orbe se lee sobre fondo claro y oscuro", async () => {
  for (const [r, g, b] of [
    [239, 240, 245],
    [20, 22, 52],
  ]) {
    for (const size of [16, 32]) {
      const bytes = await sharp(asset(`favicon-${size}.png`))
        .flatten({ background: { r, g, b } })
        .raw()
        .toBuffer();
      let visible = 0;
      let max = 0;
      const total = size * size;
      for (let i = 0; i < bytes.length; i += 3) {
        const value = contrast(
          [bytes[i], bytes[i + 1], bytes[i + 2]],
          [r, g, b],
        );
        if (value >= 1.5) visible++;
        if (value > max) max = value;
      }
      // La esfera clara se funde con el fondo a propósito: basta con que la
      // banda, los ojos y el borde ocupen una porción legible del glifo.
      assert.ok(max >= 3, `favicon-${size} sobre ${r},${g},${b}`);
      assert.ok(
        visible / total >= 0.12,
        `favicon-${size} visible: ${visible}/${total}`,
      );
    }
  }
});

test("presupuestos y distribución de expresiones", () => {
  const bytes = (name) => manifest.assets[name].bytes;
  for (const [name, budget] of Object.entries({
    "perla-iris.svg": 4000,
    "perla-iris-16.svg": 1500,
    "perla-iris-32.svg": 2500,
    "favicon.ico": 15000,
    "hero-800.webp": 30000,
    "hero-1400.webp": 60000,
  }))
    assert.ok(bytes(name) <= budget, name);
  assert.ok(
    [16, 32, 48].reduce((sum, n) => sum + bytes(`favicon-${n}.png`), 0) <= 8000,
  );
  const { format, layersBytes, framesBytes, metrics } = manifest.expressions;
  const names = Object.keys(manifest.assets).filter((name) =>
    name.startsWith("expressions/"),
  );
  const expected =
    format === "layers"
      ? ["body", "eyes-closed", "eyes-gaze", "eyes-half", "eyes-open"]
      : ["frame-closed", "frame-gaze", "frame-half", "frame-open"];
  assert.deepEqual(
    names,
    expected.map((name) => `expressions/${name}.webp`),
  );
  const total = names.reduce((sum, name) => sum + bytes(name), 0);
  assert.equal(total, format === "layers" ? layersBytes : framesBytes);
  assert.ok(total <= 90000);
  if (format === "layers") {
    for (const state of Object.values(metrics)) {
      for (const result of Object.values(state)) {
        assert.ok(result.meanMaxChannelError <= 6);
        assert.ok(result.visiblePixelsAbove16Percent <= 6);
      }
    }
  }
});

async function checkSafeZone(name, diameter, opaque) {
  const { data, info } = await sharp(asset(name))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const bg = Buffer.from(night.slice(1), "hex");
  let occupied = 0,
    left = width,
    right = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const pixel = (y * width + x) * 4;
      if (opaque) assert.equal(data[pixel + 3], 255, name);
      const visible = opaque
        ? bg.some(
            (value, channel) => Math.abs(data[pixel + channel] - value) > 2,
          )
        : data[pixel + 3] > 2;
      if (!visible) continue;
      const radius = Math.hypot(x + 0.5 - width / 2, y + 0.5 - height / 2);
      assert.ok(radius <= (width * diameter) / 2, `${name} (${x}, ${y})`);
      occupied++;
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
  }
  assert.ok(occupied > width * height * 0.05, name);
  return (right - left + 1) / width;
}

test("maskable al 72 % dentro de la zona circular y foreground Android dentro de 66 dp", async () => {
  const width = await checkSafeZone("maskable-512.png", 0.8, true);
  assert.ok(Math.abs(width - 0.72) < 0.02, width);
  for (const [density, [classic, adaptive]] of Object.entries(densities)) {
    const name = `android/mipmap-${density}/ic_launcher`;
    assert.deepEqual(manifest.assets[`${name}.png`].dimensions, [
      [classic, classic],
    ]);
    assert.deepEqual(manifest.assets[`${name}_round.png`].dimensions, [
      [classic, classic],
    ]);
    assert.deepEqual(manifest.assets[`${name}_foreground.png`].dimensions, [
      [adaptive, adaptive],
    ]);
    await checkSafeZone(`${name}_foreground.png`, 66 / 108, false);
  }
  for (const name of [
    "apple-icon.png",
    "ios/AppIcon-1024.png",
    "android/adaptive-background.png",
  ]) {
    assert.equal((await sharp(asset(name)).metadata()).hasAlpha, false, name);
  }
});

test("pose valida nombres, rangos y valores finitos", () => {
  assert.deepEqual(
    pose({
      concept: "perla",
      size: "16",
      yaw: "-0.2",
      pitch: "0.1",
      gaze: "0.2,-1",
      blink: "0.5",
      breath: "1",
    }),
    {
      concept: "perla",
      size: 16,
      yaw: -0.2,
      pitch: 0.1,
      gaze: [0.2, -1],
      blink: 0.5,
      breath: 1,
    },
  );
  for (const input of [
    { size: "0" },
    { size: "32.1" },
    { size: "2049" },
    { gaze: "0," },
    { gaze: "0,0,0" },
    { yaw: "Infinity" },
    { pitch: "NaN" },
    { blink: "-1" },
    { breath: " " },
    { concept: "otro" },
  ]) {
    assert.throws(() => pose(input));
  }
});

test(
  "el generador reproduce cada asset y la evidencia byte a byte",
  { timeout: 240_000 },
  () => {
    const result = spawnSync(
      process.execPath,
      [fileURLToPath(new URL("./generate.mjs", import.meta.url)), "--check"],
      {
        encoding: "utf8",
        timeout: 230_000,
      },
    );
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stdout + result.stderr);
  },
);
