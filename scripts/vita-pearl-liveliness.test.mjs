import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import {
  createPearlModel,
  nudge,
  PEARL_STATES,
  setHeld,
  setReduced,
  settle,
  step,
} from "../components/brand/vita-pearl/pearl-model.ts";

// AWA-216 (seguimiento): una Perla más viva sin fingir escucha ni voz.
const FPS = 30;
const trace = (model, seconds, levels) => {
  const out = { states: [], face: [], sy: [], tilt: [], gazeX: [], blinks: 0 };
  let blinking = false;
  for (let i = 0; i < Math.round(seconds * FPS); i++) {
    step(model, 1 / FPS, levels?.(model.t));
    out.states.push(model.state);
    out.face.push(model.cur.face);
    out.sy.push(model.sy);
    out.tilt.push(model.cur.tilt);
    out.gazeX.push(model.cur.gazeX);
    if (model.blinkP >= 0 && !blinking) out.blinks += 1;
    blinking = model.blinkP >= 0;
  }
  return out;
};
const range = (values) => Math.max(...values) - Math.min(...values);
/** Tramos consecutivos en `peek`: [inicio, fin] en segundos. */
const peeks = (states) => {
  const spans = [];
  states.forEach((state, i) => {
    if (state !== "peek") return;
    const prev = spans.at(-1);
    if (prev && prev[1] === i - 1) prev[1] = i;
    else spans.push([i, i]);
  });
  return spans.map(([a, b]) => [a / FPS, b / FPS]);
};

describe("Perla Viva: asomo de Inicio", () => {
  beforeEach(() => { mock.method(Math, "random", () => 0.5); });
  afterEach(() => { mock.restoreAll(); });

  it("asoma temprano y alterna con respiración sin rostro, cada pocos segundos", () => {
    const model = createPearlModel("rest", false, true);
    const run = trace(model, 20);
    const spans = peeks(run.states);
    assert.ok(spans.length >= (2));
    assert.ok(spans[0][0] > (1.2));
    assert.ok(spans[0][0] < (3));
    // Entre asomos hay reposo de varios segundos, y el rostro se va del todo.
    for (let i = 1; i < spans.length; i++) {
      const gap = spans[i][0] - spans[i - 1][1];
      assert.ok(gap > (3.5));
      assert.ok(gap < (8));
      const between = run.face.slice(Math.round(spans[i - 1][1] * FPS) + 45, Math.round(spans[i][0] * FPS));
      assert.ok(Math.min(...between) < (0.05));
    }
    // Durante el asomo el rostro se ve y parpadea.
    const [start, end] = spans[0];
    assert.ok(Math.max(...run.face.slice(start * FPS, end * FPS)) > (0.6));
    assert.ok(run.blinks >= (1));
  });

  it("alterna el lado de la mirada entre asomos", () => {
    const model = createPearlModel("rest", false, true);
    const run = trace(model, 14);
    const spans = peeks(run.states);
    const sideOf = ([a, b]) => Math.sign(run.gazeX[Math.round(((a + b) / 2) * FPS)]);
    assert.notEqual(sideOf(spans[0]), 0);
    assert.equal(sideOf(spans[1]), -sideOf(spans[0]));
  });

  it("asoma con el color y la boca cerrada del reposo: no imita escuchar, hablar ni cuidar", () => {
    assert.deepEqual(PEARL_STATES.peek.pig, PEARL_STATES.rest.pig);
    assert.deepEqual(PEARL_STATES.peek.haloC, PEARL_STATES.rest.haloC);
    const model = createPearlModel("rest", false, true);
    const states = new Set(trace(model, 20).states);
    assert.deepEqual([...states].sort(), ["peek", "rest"]);
  });

  it("sin `ambient` (voz), con reduced motion o en una fase real no asoma", () => {
    assert.deepEqual(new Set(trace(createPearlModel("rest"), 12).states), new Set(["rest"]));
    const reduced = createPearlModel("rest", true, true);
    settle(reduced);
    const still = trace(reduced, 12);
    assert.deepEqual(new Set(still.states), new Set(["rest"]));
    assert.equal(Math.max(...still.face), 0);
    const calling = createPearlModel("rest", false, true);
    setHeld(calling, "listening");
    assert.ok(!trace(calling, 12).states.includes("peek"));
  });

  it("pasar a reduced motion a mitad de asomo deja de animar", () => {
    const model = createPearlModel("rest", false, true);
    trace(model, 2.6);
    setReduced(model, true);
    const after = trace(model, 10);
    assert.ok(after.states.filter((s) => s === "peek").length < (3 * FPS));
    assert.equal(after.states.at(-1), "rest");
    assert.ok(range(after.sy.slice(-FPS)) < (0.001));
  });

  it("presionar o volver de una llamada reinicia la cuenta, sin asomo atrasado", () => {
    const model = createPearlModel("rest", false, true);
    setHeld(model, "speaking");
    trace(model, 30);
    setHeld(model, "rest");
    const run = trace(model, 3.4);
    assert.ok(!run.states.includes("peek"));
  });
});

describe("Perla Viva: fases de llamada más vivas", () => {
  beforeEach(() => { mock.method(Math, "random", () => 0.5); });
  afterEach(() => { mock.restoreAll(); });

  const held = (expression) => {
    const model = createPearlModel("rest");
    setHeld(model, expression);
    trace(model, 1.5);
    return model;
  };

  it("escucha en silencio: respira, se mece y parpadea seguido, con la boca cerrada", () => {
    const model = held("listening");
    const run = trace(model, 10, () => ({ input: 0, output: null }));
    assert.ok(Math.min(...run.face) > (0.95));
    assert.ok(range(run.sy) > (0.04));
    assert.ok(range(run.tilt) > (0.08));
    assert.ok(run.blinks >= (3));
    assert.equal(model.envSpk, 0);
    assert.equal(model.hasOutput, false);
  });

  it("escuchando, la voz real del paciente lo asienta e inclina hacia ella", () => {
    const silent = held("listening");
    const quiet = trace(silent, 3, () => ({ input: 0, output: null }));
    const voiced = held("listening");
    const loud = trace(voiced, 3, (t) => ({ input: 0.5 + 0.5 * Math.sin(t * 9), output: null }));
    const avg = (v) => v.reduce((a, b) => a + b, 0) / v.length;
    assert.ok(avg(loud.sy) < (avg(quiet.sy) - 0.01));
    assert.ok(avg(loud.tilt) > (avg(quiet.tilt) + 0.02));
  });

  it("hablando, la voz de Vita lo estira; en silencio no se estira", () => {
    const spoken = held("speaking");
    const talk = trace(spoken, 3, (t) => ({ input: null, output: 0.5 + 0.5 * Math.sin(t * 11) }));
    const pause = held("speaking");
    const still = trace(pause, 3, () => ({ input: null, output: 0 }));
    assert.ok(Math.max(...talk.sy) > (Math.max(...still.sy) + 0.03));
    assert.ok(range(talk.sy) > (range(still.sy)));
    assert.equal(pause.envSpk, 0);
  });

  it("pensando y silenciado mantienen el rostro visible, con miradas propias", () => {
    const thinking = held("thinking");
    const t = trace(thinking, 4);
    assert.ok(Math.min(...t.face) > (0.85));
    assert.ok(range(t.tilt) > (0.04));
    const muted = held("muted");
    const m = trace(muted, 4);
    assert.ok(Math.min(...m.face) > (0.8));
    assert.ok(muted.cur.eyeOpen < (0.5));
  });

  it("con reduced motion cada fase es un rostro quieto y distinto", () => {
    const pose = (expression) => {
      const model = createPearlModel(expression, true);
      settle(model);
      trace(model, 2, () => ({ input: 1, output: 1 }));
      return { ...model.cur, sy: model.sy, env: model.env, envSpk: model.envSpk };
    };
    const listening = pose("listening");
    const speaking = pose("speaking");
    const muted = pose("muted");
    assert.equal(listening.face, 1);
    assert.equal(listening.sy, 1);
    assert.equal(listening.env, 0);
    assert.equal(speaking.envSpk, 0);
    assert.ok(Math.abs(listening.tilt - PEARL_STATES.listening.tilt) < 1e-5);
    assert.ok(Math.abs(muted.eyeOpen - PEARL_STATES.muted.eyeOpen) < 1e-5);
    assert.equal(pose("rest").face, 0);
  });
});

describe("Perla Viva: presencia en el ERP", () => {
  beforeEach(() => { mock.method(Math, "random", () => 0.5); });
  afterEach(() => { mock.restoreAll(); });

  it("muestra la cara desde el primer cuadro, parpadea, guiña y asoma sin audio", () => {
    const model = createPearlModel("idle", false, true);
    assert.ok(model.cur.face > 0.65);
    let blink = false;
    let wink = false;
    for (let i = 0; i < 22 * FPS; i++) {
      step(model, 1 / FPS);
      if (model.blinkP > 0.2 && model.blinkP < 0.8) {
        if (model.winkSide) wink = true;
        else blink = true;
      }
      assert.ok(model.cur.face >= 0.69);
      assert.equal(model.env, 0);
      assert.equal(model.envSpk, 0);
    }
    assert.equal(blink && wink, true);
  });

  it("escribir estira la masa sin voz, limita los pulsos y no mueve una pose estática", () => {
    const model = createPearlModel("listening");
    trace(model, 1);
    nudge(model);
    const kick = model.syV;
    nudge(model);
    assert.equal(model.syV, kick);
    const still = createPearlModel("listening", true);
    nudge(still);
    assert.equal(still.syV, 0);
    assert.ok(Math.max(...trace(model, 0.3).sy) > 1.08);
    assert.equal(model.env, 0);
  });
});
