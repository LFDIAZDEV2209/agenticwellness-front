import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import {
  celebrate,
  createPearlModel,
  dropOneShot,
  greet,
  press,
  release,
  setHeld,
  setReduced,
  settle,
  step,
} from "../components/brand/vita-pearl/pearl-model.ts";

// AWA-216: comprobaciones del prototipo aprobado, portadas al modelo puro.
const run = (model, seconds, levels) => {
  const frames = Math.round(seconds * 60);
  for (let i = 0; i < frames; i++) step(model, 1 / 60, levels);
};

describe("Perla Viva: modelo", () => {
  beforeEach(() => { mock.method(Math, "random", () => 0.5); });
  afterEach(() => { mock.restoreAll(); });

  it("reposa sin rostro y respira anclada al suelo", () => {
    const model = createPearlModel("rest");
    run(model, 2);
    assert.ok(model.cur.face < (0.02));
    assert.equal(model.hop, 0);
    let min = 2, max = 0;
    for (let i = 0; i < 360; i++) { step(model, 1 / 60); min = Math.min(min, model.sy); max = Math.max(max, model.sy); }
    assert.ok(max - min > (0.01));
  });

  it("escuchando muestra el rostro", () => {
    const model = createPearlModel("rest");
    setHeld(model, "listening");
    run(model, 1.5);
    assert.ok(model.cur.face > (0.95));
  });

  it("el saludo salta, aplasta y vuelve al estado sostenido", () => {
    const model = createPearlModel("rest");
    setHeld(model, "listening");
    run(model, 1);
    greet(model);
    let hop = 0, squash = 0;
    for (let i = 0; i < 36; i++) { step(model, 1 / 60); hop = Math.min(hop, model.hop); squash = Math.max(squash, Math.abs(model.sy - 1)); }
    assert.ok(hop < (-0.05));
    assert.ok(squash > (0.06));
    run(model, 2);
    assert.equal(model.state, "listening");
  });

  it("una fase real corta el saludo", () => {
    const model = createPearlModel("connecting");
    greet(model);
    run(model, 0.3);
    setHeld(model, "speaking");
    assert.equal(model.state, "speaking");
  });

  it("descarta el saludo que ocurrió sin verse", () => {
    const model = createPearlModel("rest");
    greet(model);
    press(model);
    dropOneShot(model);
    assert.equal(model.state, "rest");
    assert.equal(model.pressed, false);
  });

  it("el logro reutilizable salta y vuelve al estado sostenido", () => {
    const model = createPearlModel("rest");
    setHeld(model, "caring");
    celebrate(model);
    let peak = 0;
    for (let i = 0; i < 60; i++) { step(model, 1 / 60); peak = Math.min(peak, model.hop); }
    assert.ok(peak < (-0.05));
    run(model, 3);
    assert.equal(model.state, "caring");
  });

  it("presionar aplasta y soltar rebota", () => {
    const model = createPearlModel("rest");
    run(model, 1);
    press(model);
    run(model, 0.4);
    assert.ok(model.sy < (0.9));
    release(model, true);
    let max = 0;
    for (let i = 0; i < 30; i++) { step(model, 1 / 60); max = Math.max(max, model.sy); }
    assert.ok(max > (1.02));
  });

  it("solo la voz real mueve la boca y el borde", () => {
    const silent = createPearlModel("speaking");
    run(silent, 1, { input: null, output: null });
    assert.equal(silent.envSpk, 0);
    assert.equal(silent.hasOutput, false);

    const speaking = createPearlModel("speaking");
    run(speaking, 0.5, { input: null, output: 0.8 });
    assert.ok(speaking.envSpk > (0.6));

    const listening = createPearlModel("listening");
    run(listening, 0.5, { input: 0.9, output: 0.9 });
    assert.ok(listening.env > (0.6));
    assert.equal(listening.envSpk, 0);
    assert.ok(listening.rings.length > (0));
  });

  it("sanea niveles no finitos o fuera de rango", () => {
    const model = createPearlModel("speaking");
    run(model, 0.5, { input: null, output: Number.NaN });
    assert.equal(model.envSpk, 0);
    run(model, 0.5, { input: null, output: 40 });
    assert.ok(model.envSpk <= (1));
  });

  it("con reduced motion no hay salto, partículas, remolino ni audio", () => {
    const model = createPearlModel("rest", true);
    setReduced(model, true);
    celebrate(model);
    run(model, 0.6);
    assert.equal(model.hop, 0);
    assert.equal(model.hopV, 0);
    assert.equal(model.motes.length, 0);
    const noise = model.noiseT;
    run(model, 1);
    assert.equal(model.noiseT, noise);
    assert.ok(model.cur.face > (0.9));
    setHeld(model, "listening");
    run(model, 1, { input: 1, output: 1 });
    assert.equal(model.env, 0);
    assert.equal(model.rings.length, 0);
  });

  it("settle deja expresiones quietas distintas por fase", () => {
    const pose = (expression) => {
      const model = createPearlModel(expression, true);
      settle(model);
      return { ...model.cur };
    };
    assert.equal(pose("rest").face, 0);
    assert.equal(pose("connecting").face, 0);
    assert.equal(pose("listening").face, 1);
    assert.ok(pose("thinking").gazeY < (-0.3));
    assert.ok(pose("muted").eyeOpen < (0.5));
    assert.ok(pose("speaking").eyeOpen > (0.9));
  });
});
