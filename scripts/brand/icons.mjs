import sharp from "sharp";
import { optimize } from "svgo";
import { readFile } from "node:fs/promises";

export const night = "#1e1b4b";
export const transparent = "#0000";
export const png = { compressionLevel: 9, adaptiveFiltering: true };
export const variants = [
  "perla-iris.svg", "perla-iris-16.svg", "perla-iris-32.svg",
];
export const densities = {
  mdpi: [48, 108], hdpi: [72, 162], xhdpi: [96, 216],
  xxhdpi: [144, 324], xxxhdpi: [192, 432],
};

function canvas(size, background = transparent) {
  return sharp({ create: { width: size, height: size, channels: 4, background } });
}

export async function silhouette(input) {
  const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let left = info.width, right = -1, top = info.height, bottom = -1;
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (data[(y * info.width + x) * 4 + 3] === 0) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  if (right === -1) throw new Error("Render sin silueta.");
  return sharp(input).extract({ left, top, width: right - left + 1, height: bottom - top + 1 })
    .png(png).toBuffer();
}

export async function icon(input, size, scale, background = transparent, round = false) {
  const inner = Math.round(size * scale);
  const offset = Math.floor((size - inner) / 2);
  const symbol = await sharp(input)
    .resize(inner, inner, { fit: "contain", background: transparent }).png(png).toBuffer();
  const field = canvas(size, background).composite([{ input: symbol, left: offset, top: offset }]);
  if (round) {
    const mask = Buffer.from(`<svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}"/></svg>`);
    return sharp(await field.png(png).toBuffer()).composite([{ input: mask, blend: "dest-in" }]).png(png).toBuffer();
  }
  if (background !== transparent) field.removeAlpha();
  return field.png(png).toBuffer();
}

function encodeIco(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = 6 + images.length * 16;
  const entries = images.map(({ size, data }) => {
    const entry = Buffer.alloc(16);
    entry[0] = entry[1] = size;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += data.length;
    return entry;
  });
  return Buffer.concat([header, ...entries, ...images.map((image) => image.data)]);
}

export async function makeIcons(input) {
  const outputs = new Map();
  const square = (name, data, size) => outputs.set(name, { data, sizes: [size] });
  for (const [index, name] of variants.entries()) {
    const source = await readFile(new URL(`./svg/${name}`, import.meta.url), "utf8");
    const size = [64, 16, 32][index];
    const result = optimize(source.replace("<svg ", `<svg width="${size}" height="${size}" `), {
      multipass: true,
      plugins: [{ name: "preset-default", params: { overrides: { cleanupIds: false } } }],
    }).data;
    square(name, Buffer.from(result), size);
  }
  const sizes = [16, 32, 48];
  const entries = await Promise.all(sizes.map(async (size, index) => {
    const name = variants[[1, 2, 0][index]];
    const data = await sharp(outputs.get(name).data, { density: 288 }).resize(size, size).png(png).toBuffer();
    square(`favicon-${size}.png`, data, size);
    return { size, data };
  }));
  outputs.set("favicon.ico", { data: encodeIco(entries), sizes });

  const symbol = await silhouette(input);
  for (const [name, size, scale, background] of [
    ["apple-icon.png", 180, 0.78, night],
    ["icon-192.png", 192, 0.92],
    ["icon-512.png", 512, 0.92],
    ["maskable-512.png", 512, 0.72, night],
    ["ios/AppIcon-1024.png", 1024, 0.78, night],
  ]) {
    square(name, await icon(symbol, size, scale, background), size);
  }
  square("android/adaptive-background.png", await canvas(432, night).removeAlpha().png(png).toBuffer(), 432);
  for (const [density, [size, adaptive]] of Object.entries(densities)) {
    const path = `android/mipmap-${density}/ic_launcher`;
    square(`${path}.png`, await icon(symbol, size, 0.78, night), size);
    square(`${path}_round.png`, await icon(symbol, size, 0.72, night, true), size);
    square(`${path}_foreground.png`, await icon(symbol, adaptive, 60 / 108), adaptive);
  }
  return outputs;
}
