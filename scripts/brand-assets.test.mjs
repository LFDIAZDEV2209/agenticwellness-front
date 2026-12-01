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
    ["app/icon.svg", "perla-iris.svg"],
    ["app/favicon.ico", "favicon.ico"],
    ["app/apple-icon.png", "apple-icon.png"],
    ...rasterNames.map((name) => [`public/brand/${name}`, name]),
  ]) {
    const file = read(path);
    const bytes = path.endsWith(".svg") ? Buffer.from(file.toString().replace(/\r\n/g, "\n")) : file;
    assert.equal(bytes.length, canonical.assets[source].bytes, path);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), canonical.assets[source].sha256, path);
  }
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
