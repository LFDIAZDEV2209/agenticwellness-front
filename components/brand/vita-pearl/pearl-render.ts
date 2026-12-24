import { clamp, smooth, type PearlModel } from "./pearl-model";
import type { PearlPalette } from "./pearl-palette";

/**
 * Dibujo 2D de la Perla Viva: masa nacarada iridiscente que se deforma,
 * aplastada/estirada desde su base, con pigmentos internos, sombreado de
 * volumen, borde iridiscente, especulares y un rostro que asoma.
 * Sin `shadowBlur` por cuadro (caro en Android de gama baja).
 */

export interface PearlLayout {
  /** Radio del cuerpo respecto al lado menor del lienzo. */
  radius: number;
  /** Centro vertical del cuerpo respecto al alto del lienzo (0..1). */
  centerY: number;
  /** Escala del rostro: en Inicio la Perla es pequeña y el rostro debe leerse. */
  faceScale?: number;
}

interface Geometry {
  W: number;
  H: number;
  R: number;
  cx: number;
  gy: number;
  yb: number;
  sx: number;
  sy: number;
  ox: number;
  oy: number;
  tilt: number;
}

type Hsl = readonly number[];
type Ctx = CanvasRenderingContext2D;

const N = 72;
const AMPS = [0, 0, 0.032, 0.022, 0.014, 0.008];

/** Silueta de Bubble Buddy: radio cada 15°, en sentido horario desde la derecha, medido sobre su arte. */
const OUTLINE = [
  0.99, 1.023, 1.036, 1.006, 0.96, 0.955, 0.965, 0.985, 1.015, 1.036, 1.036, 1.019,
  0.99, 0.948, 0.914, 0.897, 0.893, 0.895, 0.895, 0.893, 0.891, 0.897, 0.914, 0.952,
];
/** Interpola la silueta con Catmull-Rom para que no se noten los 24 puntos medidos. */
function outline(angle: number): number {
  const at = (((angle / (Math.PI * 2)) * 24) % 24 + 24) % 24;
  const i = Math.floor(at), f = at - i;
  const [a, b, c, d] = [i + 23, i, i + 1, i + 2].map((k) => OUTLINE[k % 24]);
  return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
}

const hsla = (c: Hsl, a: number) =>
  `hsla(${c[0].toFixed(1)},${c[1].toFixed(1)}%,${c[2].toFixed(1)}%,${a.toFixed(3)})`;
const noiseK = (k: number, t: number) =>
  Math.sin(t * (0.37 + k * 0.11) + k * 1.7) * 0.6 + Math.sin(t * (0.23 + k * 0.07) * 1.9 + k * 4.1) * 0.4;

export interface PearlRenderer {
  /** Dibuja un cuadro. `W`/`H` en píxeles CSS; el contexto ya trae la escala DPR. */
  draw(ctx: Ctx, model: PearlModel, W: number, H: number, dpr: number, palette: PearlPalette): void;
}

export function createPearlRenderer(layout: PearlLayout): PearlRenderer {
  const pts: [number, number][] = Array.from({ length: N }, () => [0, 0]);
  const body = pts.map((_, i) => outline((i / N) * Math.PI * 2));
  const G: Geometry = { W: 0, H: 0, R: 0, cx: 0, gy: 0, yb: 0, sx: 1, sy: 1, ox: 0, oy: 0, tilt: 0 };

  function computeShape(m: PearlModel) {
    const R = G.R;
    const c = m.cur;
    const t = m.noiseT;
    const rm = m.reduced;
    const wob = rm ? 0.5 : c.wob;
    const flat = c.flat;
    const think = m.state === "thinking" && !rm ? smooth(m.stateT / 0.8) : 0;
    for (let i = 0; i < N; i++) {
      const th = (i / N) * Math.PI * 2;
      let r = body[i];
      for (let k = 2; k <= 5; k++) {
        const n = rm ? (k === 2 ? 0.6 : k === 3 ? -0.4 : 0.3) : noiseK(k, t);
        r += wob * AMPS[k] * n * Math.sin(k * th + (rm ? k : t * (0.18 + k * 0.05)));
      }
      if (!rm) {
        r += think * 0.04 * Math.sin(3 * th - m.t * 1.1);
        r += m.envSpk * 0.06 * (0.55 + 0.45 * Math.cos(2 * th));
        r += m.env * 0.035 * Math.sin(7 * th + m.t * 7) + m.env * 0.03;
      }
      const s = Math.sin(th);
      if (s > 0) r *= 1 - flat * Math.pow(s, 5);
      pts[i][0] = Math.cos(th) * r;
      pts[i][1] = s * r;
    }
    // Inclinación sobre la base, cizalla y aplastamiento anclado al suelo.
    const yb = 1 - flat * 0.55;
    const sy = m.sy;
    const sx = 1 + (1 - sy) * 0.9;
    const tilt = c.tilt;
    const ct = Math.cos(tilt * 0.6);
    const st = Math.sin(tilt * 0.6);
    G.sx = sx; G.sy = sy; G.yb = yb; G.tilt = tilt * 0.6;
    G.ox = G.cx;
    G.oy = G.gy - yb * R + m.hop * R;
    for (const p of pts) {
      let x = p[0];
      const y = p[1];
      x += tilt * 0.35 * Math.max(0, -y);
      let dy = y - yb;
      x *= sx;
      dy *= sy;
      const rx = x * ct - dy * st;
      const ry = x * st + dy * ct;
      p[0] = G.ox + rx * R;
      p[1] = G.oy + (yb + ry) * R;
    }
  }

  /** Coordenadas locales del cuerpo → lienzo. */
  function tf(x: number, y: number): [number, number] {
    const R = G.R;
    const yb = G.yb;
    const lx = (x + (G.tilt / 0.6) * 0.35 * Math.max(0, -y)) * G.sx;
    const dy = (y - yb) * G.sy;
    const ct = Math.cos(G.tilt);
    const s = Math.sin(G.tilt);
    return [G.ox + (lx * ct - dy * s) * R, G.oy + (yb + lx * s + dy * ct) * R];
  }

  function tracePath(ctx: Ctx, scale: number, cx: number, cy: number) {
    const n = pts.length;
    const g = (i: number): readonly [number, number] => {
      const p = pts[(i + n) % n];
      return scale === 1 ? p : [cx + (p[0] - cx) * scale, cy + (p[1] - cy) * scale];
    };
    const p0 = g(0);
    ctx.moveTo(p0[0], p0[1]);
    for (let i = 0; i < n; i++) {
      const a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2);
      ctx.bezierCurveTo(
        b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6,
        c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6,
        c[0], c[1],
      );
    }
    ctx.closePath();
  }

  function drawEye(ctx: Ctx, x: number, y: number, w: number, h: number, open: number, smile: number, palette: PearlPalette) {
    const R = G.R;
    const hh = h * open;
    ctx.fillStyle = hsla(palette.ink, 0.86);
    ctx.strokeStyle = ctx.fillStyle;
    if (hh < R * 0.03) {
      ctx.beginPath();
      ctx.lineCap = "round";
      ctx.lineWidth = R * 0.03;
      ctx.moveTo(x - w * 0.6, y);
      ctx.quadraticCurveTo(x, y - R * 0.03 * (smile - 0.3) * 2, x + w * 0.6, y);
      ctx.stroke();
      return;
    }
    const top = hh * 0.5;
    const bot = hh * 0.5 * (1 - 2.3 * smile);
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y);
    ctx.bezierCurveTo(x - w / 2, y - top * 1.33, x + w / 2, y - top * 1.33, x + w / 2, y);
    ctx.bezierCurveTo(x + w / 2, y + bot * 1.33, x - w / 2, y + bot * 1.33, x - w / 2, y);
    ctx.fill();
    const catchlight = open * (1 - smile * 1.2);
    if (catchlight > 0.15) {
      ctx.fillStyle = hsla(palette.highlight, 0.85 * catchlight);
      ctx.beginPath();
      ctx.arc(x + w * 0.16, y - top * 0.48, R * 0.017, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawMouth(ctx: Ctx, x: number, y: number, w: number, smile: number, open: number, palette: PearlPalette) {
    const R = G.R;
    const cy0 = y - smile * R * 0.035;
    const ctrl = y + smile * R * 0.09;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = hsla(palette.ink, 0.86);
    ctx.lineWidth = R * 0.026;
    if (open > 0.04) {
      const low = ctrl + open * R * 0.13;
      ctx.beginPath();
      ctx.moveTo(x - w / 2, cy0);
      ctx.quadraticCurveTo(x, ctrl - open * R * 0.05, x + w / 2, cy0);
      ctx.quadraticCurveTo(x, low + open * R * 0.07, x - w / 2, cy0);
      ctx.fillStyle = hsla(palette.ink, 0.82);
      ctx.fill();
      ctx.stroke();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = hsla(palette.pink, 0.45);
      ctx.beginPath();
      ctx.ellipse(x, low + open * R * 0.05, w * 0.26, open * R * 0.06, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.moveTo(x - w / 2, cy0);
      ctx.quadraticCurveTo(x, ctrl, x + w / 2, cy0);
      ctx.stroke();
    }
  }

  function mouthOpening(m: PearlModel, fv: number) {
    if (m.pressed) return 0;
    if (m.state === "speaking") {
      // Sin lector real (o con reduced motion) la boca queda entreabierta y quieta.
      return m.reduced || !m.hasOutput ? 0.28 : clamp(m.envSpk * 1.2, 0, 1);
    }
    return m.state === "delight" ? 0.18 * fv : 0;
  }

  function drawFace(ctx: Ctx, m: PearlModel, fv: number, palette: PearlPalette) {
    const R = G.R;
    const c = m.cur;
    const gx = c.gazeX;
    const gy = c.gazeY;
    const eyesA = smooth(fv * 1.5);
    const mouthA = smooth(fv * 1.6 - 0.55);
    const rise = (1 - fv) * 0.08;
    const fc = tf(gx * 0.2, -0.1 + gy * 0.16 + rise);
    ctx.save();
    ctx.translate(fc[0], fc[1]);
    ctx.rotate(G.tilt);
    const fs = (layout.faceScale ?? 1) * (0.9 + 0.1 * fv);
    ctx.scale(G.sx * fs, G.sy * fs);
    const blink = m.blinkP >= 0 ? Math.sin(Math.PI * m.blinkP) : 0;
    const spread = R * 0.15 * (1 - Math.abs(gx) * 0.18);
    const ew = R * 0.07;
    const eh = R * 0.15;
    const ex = gx * R * 0.04;
    ctx.globalAlpha = eyesA;
    for (let s = -1; s <= 1; s += 2) {
      const squeeze = 1 - Math.max(0, gx * s) * 0.25;
      const lid = m.winkSide && m.winkSide !== s ? 0 : blink;
      drawEye(ctx, ex + s * spread, 0, ew * squeeze, eh, c.eyeOpen * (1 - lid), c.eyeSmile, palette);
    }
    ctx.globalAlpha = mouthA;
    drawMouth(ctx, ex * 1.3, R * 0.2, R * c.mouthW, c.mouthSmile, mouthOpening(m, fv), palette);
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  return {
    draw(ctx, m, W, H, dpr, palette) {
      const { core, edge, dark, highlight, shade, shadow } = palette;
      G.W = W;
      G.H = H;
      G.R = Math.min(W, H) * layout.radius;
      G.cx = W / 2;
      // El cuerpo ocupa ~2R de alto (aplanado en la base): se ancla el suelo bajo el centro pedido.
      G.gy = H * layout.centerY + G.R * 0.92;
      const R = G.R;
      const c = m.cur;
      const rm = m.reduced;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      computeShape(m);
      const cy = tf(0, 0)[1];
      const cx = G.ox;

      // Halo
      const ha = c.halo * (dark ? 1 : 0.8);
      // El halo se apaga antes del borde del lienzo: sin cajas visibles alrededor.
      const haloR = Math.max(R * 1.2, Math.min(R * 2.3, cx, W - cx, cy, H - cy));
      const hg = ctx.createRadialGradient(cx, cy, R * 0.6, cx, cy, haloR);
      hg.addColorStop(0, hsla(m.haloC, ha));
      hg.addColorStop(0.45, hsla(m.haloC, ha * 0.35));
      hg.addColorStop(1, hsla(m.haloC, 0));
      ctx.fillStyle = hg;
      ctx.fillRect(0, 0, W, H);
      // Escucha con reduced motion: contorno quieto en vez del borde que sigue la voz.
      if (rm && m.state === "listening") {
        ctx.beginPath();
        tracePath(ctx, 1.16, cx, cy);
        ctx.strokeStyle = hsla(m.haloC, 0.55);
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      // Sombra de contacto con el suelo
      const lift = clamp(-m.hop / 0.4, 0, 1);
      const sw = R * 1.05 * G.sx * (1 - lift * 0.35);
      const sa = (dark ? 0.45 : 0.2) * (1 - lift * 0.55);
      ctx.save();
      ctx.translate(G.cx, G.gy + R * 0.02);
      ctx.scale(1, 0.16);
      const sg = ctx.createRadialGradient(0, 0, 0, 0, 0, sw);
      sg.addColorStop(0, hsla(shadow, sa));
      sg.addColorStop(1, hsla(shadow, 0));
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(0, 0, sw, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Ecos de la voz del paciente
      for (const ring of m.rings) {
        const age = (m.t - ring.born) / 1.25;
        const e = 1 - Math.pow(1 - age, 3);
        ctx.beginPath();
        tracePath(ctx, 1.04 + e * 0.42, cx, cy);
        ctx.strokeStyle = hsla(m.haloC, (1 - age) * 0.5 * ring.strength);
        ctx.lineWidth = 1.6 * (1 - age) + 0.4;
        ctx.stroke();
      }

      // Cuerpo
      ctx.save();
      ctx.beginPath();
      tracePath(ctx, 1, 0, 0);
      const base = ctx.createRadialGradient(cx - R * 0.28, cy - R * 0.4, R * 0.05, cx, cy, R * 1.15);
      base.addColorStop(0, hsla(highlight, 1));
      base.addColorStop(0.55, hsla(core, 1));
      base.addColorStop(1, hsla(edge, 1));
      ctx.fillStyle = base;
      ctx.fill();
      ctx.clip();
      // Pigmentos que se remueven por dentro
      const tt = m.noiseT;
      const stirBoost = m.state === "thinking" ? 1 : 0;
      for (let p = 0; p < 4; p++) {
        const ang = tt * (0.35 + p * 0.09) * (p % 2 ? -1 : 1) * (1 + stirBoost * 0.6) + p * 1.57;
        const rad = R * (0.46 + 0.1 * Math.sin(tt * 0.5 + p * 2.1));
        const px = cx + Math.cos(ang) * rad * G.sx;
        const py = cy + Math.sin(ang) * rad * 0.85 * G.sy;
        const pr = R * (0.62 + 0.12 * Math.sin(tt * 0.7 + p));
        const pg = ctx.createRadialGradient(px, py, 0, px, py, pr);
        pg.addColorStop(0, hsla(m.pig[p], 0.95));
        pg.addColorStop(0.55, hsla(m.pig[p], 0.5));
        pg.addColorStop(1, hsla(m.pig[p], 0));
        ctx.fillStyle = pg;
        ctx.fillRect(cx - R * 2, cy - R * 2, R * 4, R * 4);
      }
      // Pensando: chispas que orbitan por dentro
      if (m.state === "thinking" && !rm) {
        const tk = smooth(m.stateT / 0.8);
        for (let u = 0; u < 3; u++) {
          const a = m.t * 1.4 + u * 2.09;
          const mx = cx + Math.cos(a) * R * 0.55 * G.sx;
          const my = cy + R * 0.05 + Math.sin(a) * R * 0.28;
          const mg = ctx.createRadialGradient(mx, my, 0, mx, my, R * 0.16);
          mg.addColorStop(0, hsla(highlight, 0.75 * tk));
          mg.addColorStop(1, hsla(highlight, 0));
          ctx.fillStyle = mg;
          ctx.beginPath();
          ctx.arc(mx, my, R * 0.16, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // Brillo donde asoma el rostro
      const fv = smooth(c.face);
      if (fv > 0) {
        const fc = tf(c.gazeX * 0.2, -0.1 + c.gazeY * 0.16);
        const fg = ctx.createRadialGradient(fc[0], fc[1], 0, fc[0], fc[1], R * 0.62);
        fg.addColorStop(0, hsla(highlight, 0.24 * fv));
        fg.addColorStop(1, hsla(highlight, 0));
        ctx.fillStyle = fg;
        ctx.fillRect(cx - R * 2, cy - R * 2, R * 4, R * 4);
      }
      // Sombreado de volumen
      const vg = ctx.createRadialGradient(cx - R * 0.22, cy - R * 0.3, R * 0.35, cx, cy + R * 0.05, R * 1.12);
      vg.addColorStop(0, hsla(shade, 0));
      vg.addColorStop(0.75, hsla(shade, 0.05));
      vg.addColorStop(1, hsla(shade, dark ? 0.32 : 0.18));
      ctx.fillStyle = vg;
      ctx.fillRect(cx - R * 2, cy - R * 2, R * 4, R * 4);
      // Borde iridiscente (mitad interior del trazo, por el recorte)
      ctx.beginPath();
      tracePath(ctx, 1, 0, 0);
      let rim: CanvasGradient;
      const rot = (rm ? 0 : m.noiseT * 0.25) + (m.haloC[0] / 360) * Math.PI * 2;
      if (typeof ctx.createConicGradient === "function") {
        rim = ctx.createConicGradient(rot, cx, cy);
        palette.rim.forEach((h, i) => rim.addColorStop(i / (palette.rim.length - 1), hsla(h, 0.85)));
      } else {
        rim = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
        rim.addColorStop(0, hsla(palette.rim[0], 0.85));
        rim.addColorStop(0.5, hsla(palette.pink, 0.85));
        rim.addColorStop(1, hsla(palette.rim[4], 0.85));
      }
      ctx.strokeStyle = rim;
      ctx.lineWidth = R * 0.09;
      ctx.globalAlpha = 0.55;
      ctx.stroke();
      ctx.strokeStyle = hsla(highlight, 0.7);
      ctx.lineWidth = R * 0.022;
      ctx.stroke();
      ctx.globalAlpha = 1;
      // Especulares
      const sp = tf(-0.36, -0.58);
      ctx.save();
      ctx.translate(sp[0], sp[1]);
      ctx.rotate(-0.55 + G.tilt);
      ctx.scale(1, 0.55);
      const spg = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 0.3);
      spg.addColorStop(0, hsla(highlight, 0.95));
      spg.addColorStop(0.4, hsla(highlight, 0.45));
      spg.addColorStop(1, hsla(highlight, 0));
      ctx.fillStyle = spg;
      ctx.beginPath();
      ctx.arc(0, 0, R * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      const sp2 = tf(0.5, -0.42);
      const s2 = ctx.createRadialGradient(sp2[0], sp2[1], 0, sp2[0], sp2[1], R * 0.12);
      s2.addColorStop(0, hsla(highlight, 0.5));
      s2.addColorStop(1, hsla(highlight, 0));
      ctx.fillStyle = s2;
      ctx.beginPath();
      ctx.arc(sp2[0], sp2[1], R * 0.12, 0, Math.PI * 2);
      ctx.fill();

      if (fv > 0.01) drawFace(ctx, m, fv, palette);
      ctx.restore();

      // Chispas de logro
      for (const o of m.motes) {
        const lf = o.life / o.max;
        const dist = o.d + o.v * lf * 0.9;
        const ox = G.cx + Math.cos(o.a) * dist * R * 1.25;
        const oy = cy + Math.sin(o.a) * dist * R * 1.1 - lf * R * 0.35;
        const al = Math.sin(Math.PI * clamp(lf * 1.2, 0, 1)) * 0.9;
        const rr = o.r * R * (1 - lf * 0.4);
        const og = ctx.createRadialGradient(ox - rr * 0.3, oy - rr * 0.3, 0, ox, oy, rr);
        const spark = palette.spark[o.color];
        og.addColorStop(0, hsla(highlight, al));
        og.addColorStop(0.6, hsla(spark, al * 0.8));
        og.addColorStop(1, hsla(spark, 0));
        ctx.fillStyle = og;
        ctx.beginPath();
        ctx.arc(ox, oy, rr, 0, Math.PI * 2);
        ctx.fill();
      }
    },
  };
}
