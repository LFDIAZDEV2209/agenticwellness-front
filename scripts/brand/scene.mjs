/**
 * Orbe Aurora: esfera clara con nubes lavanda, rosa y azul, sin anillo.
 *
 * Se dibuja en Canvas 2D (no WebGL): el degradado difuminado del material
 * necesita pocos píxeles y un blur real, y así el render es determinista en
 * Chromium/SwiftShader. El lienzo se diseña sobre 200 unidades y se escala a
 * cualquier tamaño; las capas de expresión (cuerpo y ojos) comparten cámara.
 */

const renderer = document.createElement("canvas");
const ctx = renderer.getContext("2d", { alpha: true });

/** Gradiente radial con paradas relativas al radio de la elipse. */
function radial(context, stops) {
  const gradient = context.createRadialGradient(0, 0, 0, 0, 0, 1);
  for (const [offset, color] of stops) gradient.addColorStop(offset, color);
  return gradient;
}

/** Elipse difuminada en coordenadas de diseño (200 × 200). */
function blob(context, { x, y, rx, ry, rotate = 0, stops, blur, alpha = 1 }) {
  context.save();
  context.globalAlpha = alpha;
  context.translate(x, y);
  context.rotate(rotate);
  context.scale(rx, ry);
  context.filter = `blur(${blur}px)`;
  context.fillStyle = radial(context, stops);
  context.beginPath();
  context.arc(0, 0, 1, 0, Math.PI * 2);
  context.fill();
  context.restore();
}

/** Borde suave: recorta el lienzo con un alfa radial casi opaco. */
function feather(canvas, radius) {
  const mask = document.createElement("canvas");
  mask.width = canvas.width;
  mask.height = canvas.height;
  const context = mask.getContext("2d");
  const gradient = context.createRadialGradient(
    canvas.width / 2,
    canvas.height / 2,
    0,
    canvas.width / 2,
    canvas.height / 2,
    radius,
  );
  gradient.addColorStop(0.982, "#fff");
  gradient.addColorStop(1, "transparent");
  context.fillStyle = gradient;
  context.fillRect(0, 0, mask.width, mask.height);
  const output = canvas.getContext("2d");
  output.globalCompositeOperation = "destination-in";
  output.drawImage(mask, 0, 0);
  output.globalCompositeOperation = "source-over";
}

/** Grano fino para evitar bandas en los degradados. */
function grain(context, box, unit) {
  const size = Math.max(96, Math.round(box / 2));
  const tile = document.createElement("canvas");
  tile.width = size;
  tile.height = size;
  const tileContext = tile.getContext("2d");
  const image = tileContext.createImageData(size, size);
  let seed = 0x9e3779b9;
  for (let i = 0; i < image.data.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const value = (seed >>> 16) & 0xff;
    image.data[i] = image.data[i + 1] = image.data[i + 2] = value;
    image.data[i + 3] = 13;
  }
  tileContext.putImageData(image, 0, 0);
  context.save();
  context.globalCompositeOperation = "overlay";
  context.globalAlpha = 0.5;
  context.imageSmoothingEnabled = true;
  context.drawImage(tile, 0, 0, box, box);
  context.restore();
}

function drawBody(target, size) {
  const unit = size / 200;
  const center = size / 2;
  const radius = 92 * unit;
  const layer = document.createElement("canvas");
  layer.width = layer.height = size;
  const context = layer.getContext("2d");

  context.beginPath();
  context.arc(center, center, radius, 0, Math.PI * 2);
  context.clip();

  const base = context.createRadialGradient(
    center * 0.98,
    center * 0.74,
    0,
    center,
    center,
    radius * 1.32,
  );
  base.addColorStop(0, "#fffdfe");
  base.addColorStop(0.3, "#fdf9ff");
  base.addColorStop(0.58, "#f6eeff");
  base.addColorStop(0.82, "#eee1fd");
  base.addColorStop(1, "#e6d6f9");
  context.fillStyle = base;
  context.fillRect(0, 0, size, size);

  const u = (value) => value * unit;
  const blobs = [
    // Lóbulo lavanda de la izquierda.
    {
      x: u(56),
      y: u(74),
      rx: u(58),
      ry: u(52),
      rotate: -0.28,
      blur: u(9),
      stops: [
        [0, "rgba(166,120,232,1)"],
        [0.45, "rgba(183,141,240,.62)"],
        [1, "rgba(201,172,246,0)"],
      ],
    },
    // Banda azul diagonal que cruza la esfera.
    {
      x: u(112),
      y: u(118),
      rx: u(74),
      ry: u(34),
      rotate: -0.33,
      blur: u(10),
      stops: [
        [0, "rgba(74,88,221,.9)"],
        [0.42, "rgba(101,114,233,.58)"],
        [1, "rgba(143,155,250,0)"],
      ],
    },
    // Núcleo índigo del extremo derecho.
    {
      x: u(154),
      y: u(94),
      rx: u(34),
      ry: u(24),
      rotate: -0.38,
      blur: u(8),
      stops: [
        [0, "rgba(59,70,196,.9)"],
        [0.5, "rgba(84,96,218,.5)"],
        [1, "rgba(111,124,240,0)"],
      ],
    },
    // Rosa cálido arriba a la derecha.
    {
      x: u(150),
      y: u(48),
      rx: u(34),
      ry: u(26),
      rotate: 0.28,
      blur: u(9),
      stops: [
        [0, "rgba(236,143,192,.95)"],
        [0.5, "rgba(240,167,205,.55)"],
        [1, "rgba(245,195,222,0)"],
      ],
    },
    // Halo azul frío abajo a la izquierda.
    {
      x: u(60),
      y: u(154),
      rx: u(50),
      ry: u(26),
      rotate: 0.17,
      blur: u(10),
      stops: [
        [0, "rgba(130,178,255,.8)"],
        [0.55, "rgba(168,203,255,.42)"],
        [1, "rgba(207,227,255,0)"],
      ],
    },
    // Rosa tenue en el borde superior.
    {
      x: u(72),
      y: u(32),
      rx: u(32),
      ry: u(20),
      rotate: -0.14,
      alpha: 0.5,
      blur: u(9),
      stops: [
        [0, "rgba(236,143,192,.95)"],
        [0.5, "rgba(240,167,205,.55)"],
        [1, "rgba(245,195,222,0)"],
      ],
    },
  ];
  for (const item of blobs) blob(context, item);

  // Luz blanca superior: el material se lee como perla, no como mancha.
  blob(context, {
    x: u(99),
    y: u(52),
    rx: u(56),
    ry: u(40),
    blur: u(9),
    stops: [
      [0, "rgba(255,255,255,.9)"],
      [1, "rgba(255,255,255,0)"],
    ],
  });
  blob(context, {
    x: u(58),
    y: u(102),
    rx: u(26),
    ry: u(18),
    alpha: 0.35,
    blur: u(10),
    stops: [
      [0, "rgba(255,255,255,.9)"],
      [1, "rgba(255,255,255,0)"],
    ],
  });

  const inner = context.createRadialGradient(
    center,
    center * 0.86,
    radius * 0.55,
    center,
    center,
    radius * 1.02,
  );
  inner.addColorStop(0.62, "rgba(91,74,154,0)");
  inner.addColorStop(0.9, "rgba(91,74,154,.10)");
  inner.addColorStop(1, "rgba(74,59,134,.22)");
  context.fillStyle = inner;
  context.fillRect(0, 0, size, size);

  grain(context, size, unit);

  context.beginPath();
  context.arc(center, center, radius - 0.5 * unit, 0, Math.PI * 2);
  context.strokeStyle = "rgba(255,255,255,.5)";
  context.lineWidth = 0.8 * unit;
  context.stroke();

  feather(layer, radius);
  target.drawImage(layer, 0, 0);
}

/** Ojos abiertos, entornados, cerrados o con mirada lateral. */
function drawEyes(target, size, { blink, gaze }) {
  const unit = size / 200;
  const center = size / 2;
  const openness = Math.max(0, Math.min(1, 1 - blink));
  const shift = gaze[0] * 4 * unit;
  const lift = gaze[1] * 3 * unit;
  const context = target;

  for (const side of [-1, 1]) {
    const x = center + side * 20 * unit + shift;
    const y = center - 12 * unit + lift;
    const rx = 8.4 * unit;
    const ry = Math.max(1.1 * unit, 11.4 * unit * openness);
    context.beginPath();
    context.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    context.fillStyle = "rgba(30,27,75,.9)";
    context.fill();

    if (openness > 0.35) {
      context.beginPath();
      context.arc(
        x - 1.8 * unit,
        y - 3.6 * unit,
        2.4 * unit * openness,
        0,
        Math.PI * 2,
      );
      context.fillStyle = "rgba(255,255,255,.78)";
      context.fill();
    }
  }
}

window.renderOrb = ({ size, gaze = [0, 0], blink = 0 }, passes) => {
  renderer.width = renderer.height = size;
  const images = {};
  for (const {
    name,
    layer,
    blink: openness = blink,
    gaze: direction = gaze,
  } of passes) {
    ctx.clearRect(0, 0, size, size);
    if (layer !== "eyes") drawBody(ctx, size);
    if (layer !== "body")
      drawEyes(ctx, size, { blink: openness, gaze: direction });
    images[name] = renderer.toDataURL("image/png").split(",")[1];
  }
  return images;
};

window.orbRenderer = { mode: "aurora", renderer: "canvas2d" };
