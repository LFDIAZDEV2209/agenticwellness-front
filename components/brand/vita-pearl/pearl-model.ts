/**
 * Modelo puro de la Perla Viva de Vita (AWA-216). Sin DOM ni audio: recibe
 * niveles ya saneados y avanza física, expresión y color por `dt`.
 * Portado del prototipo aprobado `awa-216-burbuja-motion.html` sin la
 * secuencia de estudio, el audio simulado ni los controles de demostración.
 */

export type VitaPearlExpression =
  | "rest"
  | "idle"
  | "connecting"
  | "listening"
  | "thinking"
  | "speaking"
  | "muted"
  | "caring"
  | "delight";

/** `peek` es interno: el asomo espontáneo de Inicio en reposo, nunca una fase. */
export type PearlStateName = VitaPearlExpression | "greet" | "peek";

export type Hsl = [number, number, number];

interface PearlStateDef {
  face: number;
  breathAmp: number;
  breathPer: number;
  wob: number;
  stir: number;
  halo: number;
  flat: number;
  sy: number;
  eyeOpen: number;
  eyeSmile: number;
  mouthSmile: number;
  mouthW: number;
  gazeX: number;
  gazeY: number;
  tilt: number;
  pig: [Hsl, Hsl, Hsl, Hsl];
  haloC: Hsl;
  /** Momento breve: vuelve solo al estado sostenido. */
  oneShot?: number;
}

const NUM_KEYS = [
  "face", "breathAmp", "breathPer", "wob", "stir", "halo", "flat", "sy",
  "eyeOpen", "eyeSmile", "mouthSmile", "mouthW", "gazeX", "gazeY", "tilt",
] as const;
type NumKey = (typeof NUM_KEYS)[number];
type NumValues = Record<NumKey, number>;

export const PEARL_STATES: Record<PearlStateName, PearlStateDef> = {
  rest: {
    face: 0, breathAmp: 0.03, breathPer: 5.2, wob: 1, stir: 0.18, halo: 0.22, flat: 0.16, sy: 1,
    eyeOpen: 1, eyeSmile: 0, mouthSmile: 0.1, mouthW: 0.2, gazeX: 0, gazeY: 0, tilt: 0,
    pig: [[262, 70, 83], [205, 70, 85], [322, 58, 87], [168, 45, 84]], haloC: [265, 70, 72],
  },
  // En el ERP, la primera impresión ya tiene ojos. El asomo los anima sin perder el reposo.
  idle: {
    face: 0.7, breathAmp: 0.032, breathPer: 5.2, wob: 1, stir: 0.2, halo: 0.22, flat: 0.16, sy: 1,
    eyeOpen: 0.95, eyeSmile: 0.12, mouthSmile: 0.26, mouthW: 0.2, gazeX: 0, gazeY: 0, tilt: 0,
    pig: [[262, 70, 83], [205, 70, 85], [322, 58, 87], [168, 45, 84]], haloC: [265, 70, 72],
  },
  // Conectando: sin rostro (aún no hay nadie al otro lado), la materia se reúne.
  connecting: {
    face: 0, breathAmp: 0.028, breathPer: 3.6, wob: 1.1, stir: 0.6, halo: 0.3, flat: 0.16, sy: 1,
    eyeOpen: 1, eyeSmile: 0, mouthSmile: 0.1, mouthW: 0.2, gazeX: 0, gazeY: 0, tilt: 0,
    pig: [[258, 66, 80], [214, 68, 83], [290, 56, 85], [190, 50, 84]], haloC: [258, 66, 70],
  },
  greet: {
    face: 1, breathAmp: 0.02, breathPer: 4.2, wob: 1.3, stir: 0.38, halo: 0.42, flat: 0.14, sy: 1.02,
    eyeOpen: 1, eyeSmile: 0.55, mouthSmile: 0.6, mouthW: 0.24, gazeX: 0, gazeY: -0.12, tilt: -0.05,
    pig: [[282, 74, 81], [330, 72, 85], [205, 74, 83], [255, 70, 86]], haloC: [295, 70, 72], oneShot: 2.4,
  },
  // Asomo de Inicio: el rostro sale un momento, parpadea y sonríe apenas, con
  // el color y la boca cerrada del reposo (no imita escuchar ni hablar).
  peek: {
    face: 0.86, breathAmp: 0.024, breathPer: 4.6, wob: 1.05, stir: 0.22, halo: 0.26, flat: 0.15, sy: 1.02,
    eyeOpen: 1, eyeSmile: 0.3, mouthSmile: 0.3, mouthW: 0.16, gazeX: 0, gazeY: -0.08, tilt: 0,
    pig: [[262, 70, 83], [205, 70, 85], [322, 58, 87], [168, 45, 84]], haloC: [265, 70, 72], oneShot: 2.3,
  },
  listening: {
    face: 1, breathAmp: 0.026, breathPer: 4.2, wob: 0.75, stir: 0.26, halo: 0.42, flat: 0.15, sy: 1.03,
    eyeOpen: 1, eyeSmile: 0.08, mouthSmile: 0.14, mouthW: 0.13, gazeX: 0, gazeY: -0.05, tilt: 0.09,
    pig: [[200, 76, 79], [176, 55, 81], [248, 70, 83], [214, 80, 87]], haloC: [202, 80, 64],
  },
  thinking: {
    face: 0.95, breathAmp: 0.022, breathPer: 5.6, wob: 0.8, stir: 1, halo: 0.3, flat: 0.17, sy: 0.99,
    eyeOpen: 0.78, eyeSmile: 0, mouthSmile: -0.02, mouthW: 0.13, gazeX: 0.42, gazeY: -0.42, tilt: -0.03,
    pig: [[252, 62, 73], [276, 58, 77], [224, 62, 80], [300, 45, 83]], haloC: [254, 62, 62],
  },
  speaking: {
    face: 1, breathAmp: 0.014, breathPer: 3.8, wob: 1, stir: 0.45, halo: 0.38, flat: 0.15, sy: 1.01,
    eyeOpen: 0.95, eyeSmile: 0.22, mouthSmile: 0.22, mouthW: 0.2, gazeX: 0, gazeY: 0, tilt: 0,
    pig: [[288, 70, 79], [326, 68, 83], [252, 74, 81], [200, 60, 85]], haloC: [288, 70, 68],
  },
  // Micrófono silenciado: rostro presente, párpados bajos, tono apagado y quieto.
  muted: {
    face: 0.9, breathAmp: 0.02, breathPer: 6.4, wob: 0.55, stir: 0.1, halo: 0.12, flat: 0.18, sy: 0.98,
    eyeOpen: 0.38, eyeSmile: 0.12, mouthSmile: 0.04, mouthW: 0.12, gazeX: 0, gazeY: 0.1, tilt: 0,
    pig: [[252, 22, 80], [226, 24, 83], [276, 18, 85], [206, 18, 84]], haloC: [250, 18, 70],
  },
  caring: {
    face: 1, breathAmp: 0.03, breathPer: 7.2, wob: 0.55, stir: 0.14, halo: 0.5, flat: 0.22, sy: 0.93,
    eyeOpen: 0.56, eyeSmile: 0.42, mouthSmile: 0.36, mouthW: 0.2, gazeX: 0, gazeY: 0.08, tilt: 0.04,
    pig: [[18, 80, 85], [342, 64, 85], [34, 84, 87], [288, 42, 87]], haloC: [18, 78, 72],
  },
  delight: {
    face: 1, breathAmp: 0.018, breathPer: 3.8, wob: 1.4, stir: 0.6, halo: 0.52, flat: 0.14, sy: 1.02,
    eyeOpen: 1, eyeSmile: 0.92, mouthSmile: 0.8, mouthW: 0.26, gazeX: 0, gazeY: -0.18, tilt: 0,
    pig: [[162, 58, 78], [188, 70, 81], [262, 66, 84], [140, 50, 85]], haloC: [162, 60, 58], oneShot: 2.8,
  },
};

export interface PearlRing { born: number; strength: number }
export interface PearlMote { a: number; d: number; v: number; life: number; max: number; r: number; color: number }
interface Scheduled { t: number; fn: () => void; done?: boolean }
export type PearlColorProfiles = Record<PearlStateName, Pick<PearlStateDef, "pig" | "haloC">>;

export interface PearlModel {
  t: number;
  stateT: number;
  state: PearlStateName;
  held: VitaPearlExpression;
  reduced: boolean;
  cur: NumValues;
  colors: PearlColorProfiles;
  pig: Hsl[];
  haloC: Hsl;
  sy: number;
  syV: number;
  hop: number;
  hopV: number;
  airborne: boolean;
  override: number | null;
  pressed: boolean;
  blinkAt: number;
  blinkP: number;
  winkSide: -1 | 0 | 1;
  lastNudge: number;
  sacAt: number;
  sacX: number;
  sacY: number;
  /** Envolvente de la voz del paciente (solo escuchando). */
  env: number;
  /** Envolvente de la voz de Vita (solo hablando). */
  envSpk: number;
  /** Hay lector real de salida; sin él la boca queda quieta, nunca simulada. */
  hasOutput: boolean;
  /** Asomos espontáneos en reposo (solo Inicio). */
  ambient: boolean;
  peekAt: number;
  peekN: number;
  /** Miradas breves de atención mientras hay rostro. */
  glanceAt: number;
  glanceX: number;
  glanceY: number;
  ringCool: number;
  rings: PearlRing[];
  motes: PearlMote[];
  sched: Scheduled[];
  noiseT: number;
}

export interface PearlLevels {
  /** Nivel saneado 0..1 de la voz del paciente, o `null` si no se lee. */
  input: number | null;
  /** Nivel saneado 0..1 de la voz de Vita, o `null` si no se lee. */
  output: number | null;
}

const GRAVITY = 22;

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const approach = (c: number, t: number, rate: number, dt: number) => t + (c - t) * Math.exp(-rate * dt);
export const smooth = (x: number) => { const v = clamp(x, 0, 1); return v * v * (3 - 2 * v); };
const lerpHue = (a: number, b: number, k: number) => { const d = ((b - a + 540) % 360) - 180; return (a + d * k + 360) % 360; };
const copy = (c: Hsl): Hsl => [c[0], c[1], c[2]];
/** Nivel externo a 0..1; cualquier valor no finito cuenta como silencio. */
export const sanitizeLevel = (raw: unknown): number =>
  typeof raw === "number" && Number.isFinite(raw) ? clamp(raw, 0, 1) : 0;

export function stateDef(model: PearlModel): PearlStateDef {
  return PEARL_STATES[model.state];
}

/** Primer asomo temprano; después alterna con respiración sin rostro. */
const FIRST_PEEK = [1.6, 0.8] as const;
const PEEK_GAP = [4.2, 3] as const;
const nextIn = ([base, spread]: readonly [number, number]) => base + Math.random() * spread;

export function createPearlModel(
  expression: VitaPearlExpression, reduced = false, ambient = false, colors: PearlColorProfiles = PEARL_STATES,
): PearlModel {
  const def = PEARL_STATES[expression];
  const cur = {} as NumValues;
  for (const key of NUM_KEYS) cur[key] = def[key];
  const model: PearlModel = {
    t: 0, stateT: 0, state: expression, held: expression, reduced,
    cur, colors, pig: colors[expression].pig.map(copy), haloC: copy(colors[expression].haloC),
    sy: 1, syV: 0, hop: 0, hopV: 0, airborne: false, override: null, pressed: false,
    blinkAt: 2.5, blinkP: -1, winkSide: 0, lastNudge: -Infinity, sacAt: 0, sacX: 0, sacY: 0,
    env: 0, envSpk: 0, hasOutput: false, ringCool: 0,
    ambient, peekAt: nextIn(FIRST_PEEK), peekN: 0, glanceAt: 0.8, glanceX: 0, glanceY: 0,
    rings: [], motes: [], sched: [], noiseT: 0,
  };
  return model;
}

function at(model: PearlModel, t: number, fn: () => void) { model.sched.push({ t, fn }); }

function doHop(model: PearlModel, height: number) {
  if (model.reduced) return;
  model.hopV = -Math.sqrt(2 * GRAVITY * height);
  model.airborne = true;
}

function burst(model: PearlModel, count: number) {
  if (model.reduced) return;
  for (let i = 0; i < count; i++) {
    model.motes.push({
      a: -Math.PI / 2 + (Math.random() - 0.5) * 2.2,
      d: 0.55 + Math.random() * 0.25,
      v: 0.9 + Math.random() * 0.9,
      life: 0,
      max: 1.1 + Math.random() * 0.7,
      r: 0.025 + Math.random() * 0.03,
      color: i % 4,
    });
  }
}

function enter(model: PearlModel, name: PearlStateName) {
  const prev = model.state;
  model.state = name;
  model.stateT = 0;
  model.sched.length = 0;
  model.override = null;
  if (!model.reduced) {
    if (name === "greet") {
      at(model, 0, () => { model.override = 0.88; });
      at(model, 0.14, () => { model.override = null; doHop(model, 0.16); });
    } else if (name === "delight") {
      at(model, 0, () => { model.override = 0.82; });
      at(model, 0.2, () => { model.override = null; doHop(model, 0.36); burst(model, 10); });
      at(model, 1.05, () => doHop(model, 0.1));
    } else if (name === "caring") {
      model.syV -= 0.6;
    } else if (name === "listening") {
      model.syV += 0.8;
    } else if (name === "thinking") {
      model.sacAt = 0;
    } else if (name === "peek") {
      // Se agacha un poco y se estira al asomar, sin despegar del suelo.
      at(model, 0, () => { model.override = 0.93; });
      at(model, 0.16, () => { model.override = null; model.syV += 1.4; });
      model.peekN += 1;
    }
  }
  if ((name === "rest" || name === "idle") && model.ambient) model.peekAt = model.t + nextIn(PEEK_GAP);
  if (prev !== name) model.blinkAt = model.t + 0.45 + Math.random() * 0.6;
  model.glanceAt = model.t + 0.6;
}

/** Próximo parpadeo: más seguido cuando presta atención. */
function blinkGap(model: PearlModel) {
  if (model.state === "listening") return 1.6 + Math.random() * 2.4;
  if (model.state === "speaking") return 1.8 + Math.random() * 2.6;
  if (model.state === "muted") return 2.6 + Math.random() * 3;
  return 2.2 + Math.random() * 3;
}

/**
 * Vida de los objetivos con rostro (sin reduced motion): miradas breves, el
 * vaivén atento al escuchar y el asomo que mira a un lado y al otro.
 */
function liveTargets(model: PearlModel, tgt: NumValues) {
  const st = model.state;
  const t = model.t;
  if (st === "listening" || st === "speaking" || st === "muted") {
    if (t >= model.glanceAt) {
      model.glanceAt = t + 1.4 + Math.random() * 1.8;
      const centre = Math.random() < 0.35;
      model.glanceX = centre ? 0 : (Math.random() - 0.5) * 0.4;
      model.glanceY = centre ? 0 : (Math.random() - 0.5) * 0.14;
    }
    tgt.gazeX += model.glanceX;
    tgt.gazeY += model.glanceY;
  }
  if (st === "listening") {
    // Atento aunque nadie hable: se mece y se inclina hacia la voz.
    tgt.tilt += 0.06 * Math.sin((t * 2 * Math.PI) / 3.4) + model.env * 0.12;
    tgt.gazeY -= model.env * 0.06;
    tgt.eyeOpen = Math.min(1.08, tgt.eyeOpen + model.env * 0.1);
  } else if (st === "speaking") {
    tgt.tilt += 0.05 * Math.sin(t * 1.9) * (0.4 + model.envSpk);
    tgt.eyeSmile += model.envSpk * 0.16;
  } else if (st === "thinking") {
    tgt.tilt += 0.05 * Math.sin(t * 0.9);
  } else if (st === "peek") {
    const side = model.peekN % 2 ? -1 : 1;
    tgt.gazeX = side * 0.24;
    tgt.tilt = side * 0.07;
    // Un asomo sí y otro no, la sonrisa es más clara.
    if (model.peekN % 2 === 0) { tgt.eyeSmile = 0.5; tgt.mouthSmile = 0.42; }
  }
}

/** Estado sostenido real (fase de llamada o reposo). Corta un momento breve en curso. */
export function setHeld(model: PearlModel, expression: VitaPearlExpression) {
  model.held = expression;
  if (model.state !== expression) enter(model, expression);
}

/** Saludo breve: asoma el rostro y vuelve al estado sostenido. */
export function greet(model: PearlModel) { enter(model, "greet"); }

/** Momento de logro reutilizable. Solo debe dispararlo un logro real. */
export function celebrate(model: PearlModel) { enter(model, "delight"); }

export function press(model: PearlModel) { model.pressed = true; }

/** Pulso leve al escribir. No usa el contenido del campo ni simula audio. */
export function nudge(model: PearlModel) {
  if (model.reduced || model.t - model.lastNudge < 0.22) return;
  model.lastNudge = model.t;
  model.syV = Math.min(2.2, model.syV + 1.25);
}

/** Suelta la presión; `bounce` agrega el rebote del soltar (no en una cancelación). */
export function release(model: PearlModel, bounce: boolean) {
  if (!model.pressed) return;
  model.pressed = false;
  if (bounce && !model.reduced) model.syV += 3.2;
}

export function setReduced(model: PearlModel, reduced: boolean) {
  model.reduced = reduced;
  if (!reduced) return;
  model.rings.length = 0;
  model.motes.length = 0;
  model.hop = 0;
  model.hopV = 0;
  model.airborne = false;
  model.sched.length = 0;
  model.override = null;
  model.pressed = false;
  model.env = 0;
  model.envSpk = 0;
  model.blinkP = -1;
  model.winkSide = 0;
}

function targets(model: PearlModel): NumValues {
  const def = stateDef(model);
  const tgt = {} as NumValues;
  for (const key of NUM_KEYS) tgt[key] = def[key];
  if (model.pressed && !model.reduced) {
    tgt.face = Math.max(tgt.face, 0.9);
    tgt.eyeOpen = 0.18;
    tgt.eyeSmile = 0.7;
    tgt.mouthSmile = 0.55;
    tgt.mouthW = 0.22;
  }
  return tgt;
}

/**
 * Vuelve un momento breve vencido a su estado sostenido. Con reduced motion
 * no hay bucle: el componente lo llama al vencer el temporizador.
 */
export function expireOneShot(model: PearlModel) {
  const def = stateDef(model);
  if (def.oneShot && model.stateT >= def.oneShot) enter(model, model.held);
}

/** Descarta un momento breve en curso (p. ej. la superficie dejó de verse). */
export function dropOneShot(model: PearlModel) {
  model.pressed = false;
  if (stateDef(model).oneShot) enter(model, model.held);
}

/** Lleva el modelo directo a su pose quieta: el cuadro estático de reduced motion. */
export function settle(model: PearlModel) {
  const def = model.colors[model.state];
  const tgt = targets(model);
  for (const key of NUM_KEYS) model.cur[key] = tgt[key];
  for (let p = 0; p < 4; p++) model.pig[p] = copy(def.pig[p]);
  model.haloC = copy(def.haloC);
  model.sy = 1;
  model.syV = 0;
  model.hop = 0;
  model.hopV = 0;
  model.airborne = false;
  model.env = 0;
  model.envSpk = 0;
  model.blinkP = -1;
  model.winkSide = 0;
}

/** Avanza la simulación. `dt` se acota para que un cuadro tardío no dispare la física. */
export function step(model: PearlModel, rawDt: number, levels: PearlLevels = { input: null, output: null }) {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  const rm = model.reduced;
  model.t += dt;
  model.stateT += dt;
  for (const action of model.sched) {
    if (!action.done && model.stateT >= action.t) { action.done = true; action.fn(); }
  }
  expireOneShot(model);
  if (model.ambient && !rm && !model.pressed && (model.state === "rest" || model.state === "idle") && model.t >= model.peekAt) {
    enter(model, "peek");
  }
  const def = model.colors[model.state];

  const rate = rm ? 9 : 3.2;
  const rateFast = rm ? 12 : 6;
  const tgt = targets(model);
  if (model.state === "thinking" && !rm) {
    if (model.t >= model.sacAt) {
      model.sacAt = model.t + 1 + Math.random() * 0.9;
      const side = Math.random() < 0.65 ? 1 : -1;
      model.sacX = side * (0.3 + Math.random() * 0.2);
      model.sacY = -0.32 - Math.random() * 0.15;
    }
    tgt.gazeX = model.sacX;
    tgt.gazeY = model.sacY;
  }
  if (!rm) liveTargets(model, tgt);
  for (const key of NUM_KEYS) {
    const r = key === "face"
      ? (tgt.face > model.cur.face ? (rm ? 7 : 4.2) : (rm ? 7 : 2.6))
      : key.startsWith("gaze") ? (rm ? 14 : 7)
        : key === "eyeOpen" || key === "eyeSmile" || key === "mouthSmile" ? rateFast : rate;
    model.cur[key] = approach(model.cur[key], tgt[key], r, dt);
  }
  const ck = 1 - Math.exp(-(rm ? 5 : 1.8) * dt);
  for (let p = 0; p < 4; p++) {
    const a = model.pig[p];
    const b = def.pig[p];
    a[0] = lerpHue(a[0], b[0], ck);
    a[1] += (b[1] - a[1]) * ck;
    a[2] += (b[2] - a[2]) * ck;
  }
  model.haloC[0] = lerpHue(model.haloC[0], def.haloC[0], ck);
  model.haloC[1] += (def.haloC[1] - model.haloC[1]) * ck;
  model.haloC[2] += (def.haloC[2] - model.haloC[2]) * ck;

  // Solo niveles reales: escucha lee al paciente, habla lee a Vita.
  const inLvl = !rm && model.state === "listening" && levels.input != null ? sanitizeLevel(levels.input) : 0;
  const outLvl = !rm && model.state === "speaking" && levels.output != null ? sanitizeLevel(levels.output) : 0;
  model.hasOutput = levels.output != null;
  model.env = approach(model.env, inLvl, inLvl > model.env ? 28 : 9, dt);
  model.envSpk = approach(model.envSpk, outLvl, outLvl > model.envSpk ? 30 : 12, dt);
  if (rm) { model.env = 0; model.envSpk = 0; }
  model.ringCool -= dt;
  if (!rm && model.state === "listening" && model.env > 0.42 && model.ringCool <= 0) {
    model.rings.push({ born: model.t, strength: model.env });
    model.ringCool = 0.34;
  }

  if (!rm) model.noiseT += dt * (0.55 + model.cur.stir * 0.9);

  const breath = rm ? 0 : model.cur.breathAmp * Math.sin((model.t * 2 * Math.PI) / model.cur.breathPer);
  // Hablando se estira con la voz de Vita; escuchando se asienta y ensancha.
  let syT = model.cur.sy + breath + (rm ? 0 : model.envSpk * 0.1 - model.env * 0.06);
  if (model.override != null) syT = model.override;
  if (model.pressed && !rm) syT = 0.84;
  if (model.airborne) {
    syT = 1 + clamp(Math.abs(model.hopV) * 0.035, 0, 0.13);
    model.hopV += GRAVITY * dt;
    model.hop += model.hopV * dt;
    if (model.hop >= 0 && model.hopV > 0) {
      model.hop = 0;
      model.syV -= model.hopV * 0.9;
      model.hopV = 0;
      model.airborne = false;
      if (model.state === "delight") burst(model, 4);
    }
  }
  if (rm) {
    model.sy = approach(model.sy, 1, 10, dt);
    model.syV = 0;
    model.hop = 0;
    model.hopV = 0;
    model.airborne = false;
  } else {
    model.syV += (-(model.sy - syT) * 170 - model.syV * 10.5) * dt;
    model.sy = clamp(model.sy + model.syV * dt, 0.68, 1.3);
  }
  if (!rm && model.cur.face > 0.3) {
    if (model.blinkP < 0 && model.t >= model.blinkAt) {
      model.blinkP = 0;
      // Cada tercer asomo del ERP saluda con un ojo, sin convertir cada parpadeo en guiño.
      model.winkSide = model.held === "idle" && model.state === "peek" && model.peekN % 3 === 2 ? 1 : 0;
    }
    if (model.blinkP >= 0) {
      model.blinkP += dt / (model.winkSide ? 0.33 : 0.17);
      if (model.blinkP >= 1) {
        model.blinkP = -1;
        model.winkSide = 0;
        const double = model.state === "caring" && Math.random() < 0.35;
        model.blinkAt = model.t + (double ? 0.18 : blinkGap(model));
      }
    }
  } else {
    model.blinkP = -1;
    model.winkSide = 0;
  }
  for (let i = model.rings.length - 1; i >= 0; i--) {
    if (model.t - model.rings[i].born > 1.25 || rm) model.rings.splice(i, 1);
  }
  for (let i = model.motes.length - 1; i >= 0; i--) {
    const mote = model.motes[i];
    mote.life += dt;
    if (mote.life > mote.max || rm) model.motes.splice(i, 1);
  }
}
