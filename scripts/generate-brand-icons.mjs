#!/usr/bin/env node
import { copyFile } from "node:fs/promises";

// app/favicon.ico, app/icon.png y app/apple-icon.png son el Bubble Buddy y ya no se copian de perla-iris.
const root = new URL("../", import.meta.url);
const canonical = new URL("public/brand/perla-iris/", root);

for (const [destination, source] of [
  ["public/brand/agentic-wellness-symbol.svg", "perla-iris.svg"],
  ...["icon-192.png", "icon-512.png", "maskable-512.png"].map((name) => [`public/brand/${name}`, name]),
]) {
  await copyFile(new URL(source, canonical), new URL(destination, root));
}
