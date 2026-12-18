import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url));
const canonical = JSON.parse(read("public/brand/perla-iris/brand-assets.json"));
const rasterNames = ["icon-192.png", "icon-512.png", "maskable-512.png"];

test("la identidad publicada coincide con el manifiesto Perla Iris", () => {
  for (const [path, source] of [
    ["public/brand/agentic-wellness-symbol.svg", "perla-iris.svg"],
    ...rasterNames.map((name) => [`public/brand/${name}`, name]),
  ]) {
    const file = read(path);
    const bytes = path.endsWith(".svg") ? Buffer.from(file.toString().replace(/\r\n/g, "\n")) : file;
    assert.equal(bytes.length, canonical.assets[source].bytes, path);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), canonical.assets[source].sha256, path);
  }
});

// Favicon del ERP: Bubble Buddy (2026-12-18). Es independiente de la Perla Iris
// (hero, expresiones, PWA y Android siguen saliendo de brand-assets.json).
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
  for (const name of rasterNames) assert.ok(manifest.includes(`"/brand/perla-iris/${name}"`), name);
  assert.match(manifest, /maskable-512\.png"[\s\S]+?purpose: "maskable"/);
});

test("login, barra lateral y push no referencian activos heredados", () => {
  for (const path of [
    "app/login/page.tsx",
    "features/auth-common/components/login/brand-orb.tsx",
    "components/layout/sidebar.tsx",
    "app/firebase-messaging-sw.js/route.ts",
  ]) assert.doesNotMatch(read(path).toString(), /LogoIndividual|LogoConLetras|unsplash/i, path);
});
