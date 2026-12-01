import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

/**
 * Comprueba los activos de marca de Agentic Wellness (agentic-erp-login-brand):
 * símbolo canónico intacto, ICO real y PNG con las dimensiones declaradas.
 */
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url));

/** sha256 de `agenticwellness-web/public/logo-symbol.svg` en `a4ad1b1`. */
const CANONICAL_SYMBOL_SHA256 =
  "bac77a17ae566bbfd99f87fd3910c90d337d5b83c2496bdcb27d22728c6104a7";

function pngSize(buffer) {
  assert.deepEqual(
    [...buffer.subarray(0, 8)],
    [137, 80, 78, 71, 13, 10, 26, 10],
    "firma PNG",
  );
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

test("el símbolo publicado es la copia exacta del canónico de la web", () => {
  for (const path of [
    "public/brand/agentic-wellness-symbol.svg",
    "app/icon.svg",
  ]) {
    // Compara el contenido lógico del SVG: Git puede materializar CRLF en Windows.
    const hash = createHash("sha256")
      .update(read(path).toString("utf8").replace(/\r\n/g, "\n"))
      .digest("hex");
    assert.equal(hash, CANONICAL_SYMBOL_SHA256, path);
  }
});

test("favicon.ico es un contenedor ICO real con 16, 32 y 48 px", () => {
  const ico = read("app/favicon.ico");
  assert.deepEqual([...ico.subarray(0, 4)], [0, 0, 1, 0], "cabecera ICONDIR");
  const count = ico.readUInt16LE(4);
  assert.equal(count, 3);
  const sizes = [];
  for (let i = 0; i < count; i++) {
    const entry = 6 + i * 16;
    const declared = ico.readUInt8(entry) || 256;
    const length = ico.readUInt32LE(entry + 8);
    const offset = ico.readUInt32LE(entry + 12);
    const { width, height } = pngSize(ico.subarray(offset, offset + length));
    assert.equal(width, declared);
    assert.equal(height, declared);
    sizes.push(declared);
  }
  assert.deepEqual(sizes, [16, 32, 48]);
});

test("los PNG de marca tienen las dimensiones que declaran", () => {
  const expected = {
    "app/apple-icon.png": 180,
    "public/brand/icon-192.png": 192,
    "public/brand/icon-512.png": 512,
    "public/brand/maskable-512.png": 512,
  };
  for (const [path, size] of Object.entries(expected)) {
    assert.deepEqual(pngSize(read(path)), { width: size, height: size }, path);
  }
});

test("login, barra lateral y push no referencian activos heredados", () => {
  for (const path of [
    "app/login/page.tsx",
    "components/layout/sidebar.tsx",
    "app/firebase-messaging-sw.js/route.ts",
  ]) {
    const source = read(path).toString("utf8");
    assert.doesNotMatch(source, /LogoIndividual|LogoConLetras|unsplash/i, path);
  }
});
