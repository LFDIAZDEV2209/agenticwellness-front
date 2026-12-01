#!/usr/bin/env node
/**
 * Genera los iconos rasterizados de Agentic Wellness a partir del símbolo
 * canónico `public/brand/agentic-wellness-symbol.svg` (copia exacta de
 * `agenticwellness-web/public/logo-symbol.svg`).
 *
 * Salidas versionadas (deterministas para la misma versión de sharp):
 * - `app/favicon.ico`: contenedor ICO real con imágenes PNG de 16, 32 y 48 px.
 * - `app/apple-icon.png`: 180×180, símbolo sobre índigo noche (iOS no admite
 *   transparencia en el icono de inicio).
 * - `public/brand/icon-192.png`, `icon-512.png`: símbolo transparente (manifest, `any`).
 * - `public/brand/maskable-512.png`: símbolo dentro de la zona segura (80 %) sobre
 *   índigo noche (manifest, `maskable`).
 *
 * Uso: `node scripts/generate-brand-icons.mjs`. `sharp` llega como dependencia de
 * Next.js; el script solo se ejecuta en desarrollo cuando cambia el símbolo.
 */
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const symbolPath = path.join(root, "public/brand/agentic-wellness-symbol.svg");

/** Fondo de los iconos opacos: inicio del degradado `--aw-night`. */
const NIGHT = "#1e1b4b";

/**
 * Rasteriza el símbolo a `size` px, centrado en un lienzo cuadrado y escalado a
 * `scale` del lado (margen de seguridad), con fondo opcional.
 */
async function renderSymbol(svg, size, { scale = 1, background } = {}) {
  const inner = Math.round(size * scale);
  // Densidad alta para que el SVG se rasterice nítido antes de reducir.
  const symbol = await sharp(svg, { density: 72 * Math.ceil((inner / 64) * 4) })
    .resize(inner, inner, {
      fit: "contain",
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png()
    .toBuffer();
  const offset = Math.round((size - inner) / 2);
  return sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: background ?? { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([{ input: symbol, left: offset, top: offset }])
    .png({ compressionLevel: 9 })
    .toBuffer();
}

/**
 * Empaqueta PNGs en un contenedor ICO (ICONDIR + ICONDIRENTRY por imagen).
 * Los navegadores actuales y Windows Vista+ aceptan entradas PNG dentro del ICO.
 */
function encodeIco(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reservado
  header.writeUInt16LE(1, 2); // tipo 1 = icono
  header.writeUInt16LE(images.length, 4);

  const entries = [];
  let offset = 6 + 16 * images.length;
  for (const { size, data } of images) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0); // ancho
    entry.writeUInt8(size >= 256 ? 0 : size, 1); // alto
    entry.writeUInt8(0, 2); // sin paleta
    entry.writeUInt8(0, 3); // reservado
    entry.writeUInt16LE(1, 4); // planos de color
    entry.writeUInt16LE(32, 6); // bits por píxel
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    offset += data.length;
  }
  return Buffer.concat([header, ...entries, ...images.map((i) => i.data)]);
}

async function main() {
  const svg = await readFile(symbolPath);

  const icoSizes = [16, 32, 48];
  const icoImages = await Promise.all(
    icoSizes.map(async (size) => ({
      size,
      data: await renderSymbol(svg, size),
    })),
  );

  const outputs = [
    ["app/favicon.ico", encodeIco(icoImages)],
    [
      "app/apple-icon.png",
      await renderSymbol(svg, 180, { scale: 0.78, background: NIGHT }),
    ],
    ["public/brand/icon-192.png", await renderSymbol(svg, 192)],
    ["public/brand/icon-512.png", await renderSymbol(svg, 512)],
    [
      "public/brand/maskable-512.png",
      await renderSymbol(svg, 512, { scale: 0.7, background: NIGHT }),
    ],
  ];

  for (const [relative, data] of outputs) {
    await writeFile(path.join(root, relative), data);
    console.log(`${relative} (${data.length} bytes)`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
