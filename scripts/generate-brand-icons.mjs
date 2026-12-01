#!/usr/bin/env node
import { copyFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const canonical = new URL("public/brand/perla-iris/", root);

for (const [destination, source] of [
  ["app/icon.svg", "perla-iris.svg"],
  ["public/brand/agentic-wellness-symbol.svg", "perla-iris.svg"],
  ["app/favicon.ico", "favicon.ico"],
  ["app/apple-icon.png", "apple-icon.png"],
  ...["icon-192.png", "icon-512.png", "maskable-512.png"].map((name) => [`public/brand/${name}`, name]),
]) {
  await copyFile(new URL(source, canonical), new URL(destination, root));
}
