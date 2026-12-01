import sharp from "sharp";
import { png } from "./icons.mjs";

export const backgrounds = { Claro: "#eff0f5", Oscuro: "#141634" };

function uri(data, type) {
  return `data:image/${type};base64,${data.toString("base64")}`;
}

function image(data, alt, type = "png") {
  return `<img alt="${alt}" src="${uri(data, type)}">`;
}

function document(title, body, css) {
  return `<!doctype html><html lang="es"><meta charset="utf-8">
<title>${title}</title><style>
*{box-sizing:border-box}body{margin:0;background:#eff0f5;color:#141634;font:16px Arial,sans-serif}
h1,h2,p,figure{margin:0}h1{font-size:28px;letter-spacing:-.02em;padding:24px}h2{font-size:18px}
img{display:block;object-fit:contain}figcaption{margin-top:10px}section{padding:20px 24px}
${css}
</style><main><h1>${title}</h1>${body}</main></html>`;
}

async function capture(browser, html, width, height = 800) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  try {
    await page.setContent(html);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map((element) => element.decode()));
      if (document.documentElement.scrollWidth > innerWidth) throw new Error("Desbordamiento horizontal.");
    });
    return await page.screenshot({ fullPage: true, animations: "disabled" });
  } finally {
    await page.close();
  }
}

export async function sheets(browser, icons, expressions, comparison) {
  const rows = (tiles, extra = "") => Object.entries(backgrounds).map(([theme, color]) =>
    `<section style="background:${color};color:${theme === "Oscuro" ? "#eff0f5" : "#141634"}">
      <h2>${theme}</h2><div class="tiles">${tiles}</div>${extra}</section>`).join("");
  const strip = [16, 32, 48, 180, 512].map((size) => {
    const name = size <= 48 ? `favicon-${size}.png` : size === 180 ? "apple-icon.png" : "icon-512.png";
    const data = icons.get(name).data;
    return `<figure><div class="tile" style="--size:${size}px">${image(data, `Perla Iris a ${size} px`)}</div>
      <figcaption>${size} px</figcaption></figure>`;
  }).join("");
  const zoom = [16, 32, 48].map((size) =>
    `<figure>${image(icons.get(`favicon-${size}.png`).data, `Glifo de ${size} px ampliado`)}
      <figcaption>${size} px · ampliado</figcaption></figure>`).join("");
  const stripHtml = document("Perla Iris · escala de iconos", rows(strip + zoom), `
    .tiles{display:grid;grid-template-columns:repeat(3,minmax(0,1fr)) 188px 512px;gap:12px;align-items:end}
    .tile{height:512px;display:grid;place-items:center}.tile img{width:var(--size);height:var(--size)}
    .tiles figure:nth-child(n+6) img{width:96px;height:96px;image-rendering:pixelated}
    figure{text-align:center}.tiles figure:nth-child(n+6) img{margin:auto}
    @media(max-width:860px){
      .tiles{grid-template-columns:repeat(3,minmax(0,1fr));align-items:center;row-gap:20px}
      .tile{height:auto}.tile img{max-width:100%;height:auto}
      .tiles figure:nth-child(4){grid-column:1/-1}
      .tiles figure:nth-child(5){grid-column:1/-1;grid-row:4}
      .tiles figure:nth-child(n+6) img{width:min(96px,100%);height:auto}
    }
  `);
  const expressionTiles = Object.entries(expressions).map(([label, data]) =>
    `<figure>${image(data, `Perla Iris · ${label}`)}<figcaption>${label}</figcaption></figure>`).join("");
  const comparisonTiles = Object.entries(comparison).map(([label, data]) =>
    `<figure>${image(data, label)}<figcaption>${label}</figcaption></figure>`).join("");
  const expressionHtml = document("Perla Iris · expresiones",
    rows(expressionTiles, `<div class="comparison">${comparisonTiles}</div>`), `
    .tiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
    .comparison{display:grid;grid-template-columns:repeat(2,minmax(0,512px));justify-content:center;gap:24px}
    img{width:100%;aspect-ratio:1;object-fit:contain}
    figure{text-align:center}
  `);
  return {
    evidence: {
      "strip-16-32-48-180-512.png": await capture(browser, stripHtml, 1190, 800),
      "expression-sheet.png": await capture(browser, expressionHtml, 1190, 800),
    },
    stripPreview: (width) => capture(browser, stripHtml, width),
  };
}

export async function heroPreview(browser, webp, width, theme) {
  const html = document(`Perla Iris · ${theme.toLowerCase()}`,
    image(webp, "Orbe Perla Iris en 3D", "webp"), `
    body{background:${backgrounds[theme]};color:${theme === "Oscuro" ? "#eff0f5" : "#141634"}}
    img{width:min(100%,800px);margin:auto;aspect-ratio:1}
  `);
  return capture(browser, html, width);
}

export async function compareLayers(full, layers, size) {
  const composite = await sharp({
    create: { width: size, height: size, channels: 4, background: "#0000" },
  }).composite(layers.map((input) => ({ input }))).png(png).toBuffer();
  const metrics = {};
  for (const [theme, background] of Object.entries(backgrounds)) {
    const backgroundRGB = [...Buffer.from(background.slice(1), "hex")];
    const [reference, actual] = await Promise.all([full, composite].map((input) =>
      sharp(input).flatten({ background }).raw().toBuffer()));
    let error = 0, changed = 0, visible = 0;
    for (let i = 0; i < reference.length; i += 3) {
      const delta = Math.max(
        Math.abs(reference[i] - actual[i]),
        Math.abs(reference[i + 1] - actual[i + 1]),
        Math.abs(reference[i + 2] - actual[i + 2]),
      );
      if (delta === 0 && backgroundRGB.every((channel, c) => reference[i + c] === channel)) continue;
      error += delta;
      visible++;
      if (delta > 16) changed++;
    }
    metrics[theme] = {
      meanMaxChannelError: Number((error / visible).toFixed(4)),
      visiblePixelsAbove16Percent: Number((changed / visible * 100).toFixed(4)),
    };
  }
  return { composite, metrics };
}
