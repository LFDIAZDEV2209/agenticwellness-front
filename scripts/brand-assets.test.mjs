import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url));
const rasterNames = ["icon-192.png", "icon-512.png", "maskable-512.png"];

// Vita es el Bubble Buddy. Las imágenes salen de `scripts/brand/build_vita_buddy.py`
// del repositorio de la app del paciente; la Perla Iris anterior ya no se publica.
test("se publican los iconos y las imágenes de Vita, sin la Perla Iris", () => {
  for (const [name, size] of [["icon-192.png", 192], ["icon-512.png", 512], ["maskable-512.png", 512]]) {
    const file = read(`public/brand/vita/${name}`);
    assert.deepEqual([file.readUInt32BE(16), file.readUInt32BE(20)], [size, size], name);
  }
  for (const name of ["vita.webp", "vita-body.webp"]) {
    assert.equal(read(`public/brand/vita/${name}`).toString("latin1", 8, 12), "WEBP", name);
  }
  assert.throws(() => read("public/brand/perla-iris/icon-192.png"));
});

// Favicon del ERP: Bubble Buddy (2026-12-18).
test("el favicon del ERP es el Bubble Buddy: ICO 16/32/48, icon.png y apple-icon opaco", () => {
  const ico = read("app/favicon.ico");
  assert.deepEqual([...ico.subarray(0, 6)], [0, 0, 1, 0, 3, 0]);
  for (const [index, size] of [16, 32, 48].entries()) {
    assert.deepEqual([ico[6 + 16 * index], ico[7 + 16 * index]], [size, size]);
  }
  const dims = (file) => [file.readUInt32BE(16), file.readUInt32BE(20), file[25]];
  assert.deepEqual(dims(read("app/icon.png")), [128, 128, 6]);
  assert.deepEqual(dims(read("app/apple-icon.png")), [180, 180, 2]); // RGB opaco
  assert.throws(() => read("app/icon.svg"), "la Perla ya no es el icono SVG del ERP");
});

test("el webmanifest publica las variantes canónicas con propósito correcto", () => {
  const manifest = read("app/manifest.ts").toString();
  for (const name of rasterNames) assert.ok(manifest.includes(`"/brand/vita/${name}"`), name);
  assert.match(manifest, /maskable-512\.png"[\s\S]+?purpose: "maskable"/);
});

test("login, barra lateral y push no referencian activos heredados", () => {
  for (const path of [
    "app/login/page.tsx",
    "features/auth-common/components/login/brand-lockup.tsx",
    "components/layout/sidebar.tsx",
    "app/firebase-messaging-sw.js/route.ts",
  ]) assert.doesNotMatch(read(path).toString(), /LogoIndividual|LogoConLetras|unsplash/i, path);
});
