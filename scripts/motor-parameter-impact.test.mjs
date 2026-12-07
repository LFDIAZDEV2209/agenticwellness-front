import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("../features/settings/lib/motor-parameter-impact.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const { parseParameterImpact, dayChanges, impactFreshness } =
  await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);

const nutrition = (kcal) => ({ kcal, proteinG: 120, carbsG: 200, fatG: 60, fiberG: 30, waterMl: 2500 });
const state = (kcal, extra = {}) => ({ nutrition: nutrition(kcal), scheduledBreak: false, deload: false, exerciseMinutes: 45, ...extra });
const expected = { draftId: "d1", draftHash: "h1" };
const response = (overrides = {}) => ({
  draftId: "d1", draftHash: "h1", draftStatus: "pending", baseVersion: 4, currentVersion: 4, prospectiveVersion: 5, appliesDraft: true,
  days: [
    { day: 10, before: state(1800), after: state(1750) },
    { day: 11, before: state(1800), after: state(1800) },
    { day: 12, before: state(1800, { scheduledBreak: true }), after: state(1800, { scheduledBreak: true, deload: true }) },
  ],
  ...overrides,
});

test("acepta una estimación válida del mismo borrador", () => {
  const impact = parseParameterImpact(response(), expected);
  assert.equal(impact.days.length, 3);
  assert.equal(impactFreshness(impact, { status: "pending", baseVersion: 4 }), "current");
});

test("descarta respuestas de otro borrador, otra huella o mal formadas", () => {
  assert.equal(parseParameterImpact(response({ draftId: "d2" }), expected), null);
  assert.equal(parseParameterImpact(response({ draftHash: "otra" }), expected), null);
  assert.equal(parseParameterImpact(null, expected), null);
  assert.equal(parseParameterImpact(response({ days: "x" }), expected), null);
  assert.equal(parseParameterImpact(response({ appliesDraft: "true" }), expected), null);
  const nine = Array.from({ length: 9 }, (_, index) => ({ day: index + 1, before: state(1), after: state(1) }));
  assert.equal(parseParameterImpact(response({ days: nine }), expected), null);
  const unordered = response().days.slice().reverse();
  assert.equal(parseParameterImpact(response({ days: unordered }), expected), null);
  const negative = [{ day: 1, before: state(-5), after: state(1) }];
  assert.equal(parseParameterImpact(response({ days: negative }), expected), null);
  const missing = [{ day: 1, before: { ...state(1), nutrition: { kcal: 1 } }, after: state(1) }];
  assert.equal(parseParameterImpact(response({ days: missing }), expected), null);
});

test("acepta nutrición nula y lista vacía de días", () => {
  const days = [{ day: 365, before: { ...state(1), nutrition: null }, after: state(1700) }];
  const impact = parseParameterImpact(response({ days }), expected);
  assert.deepEqual(dayChanges(impact.days[0]).map(change => change.metric), ["kcal", "proteinG", "carbsG", "fatG", "fiberG", "waterMl"]);
  assert.deepEqual(parseParameterImpact(response({ days: [] }), expected).days, []);
});

test("trata ejercicio y descarga nulos como no disponibles, no como cero ni falso", () => {
  const unavailable = { ...state(1800), deload: null, exerciseMinutes: null };
  const days = [
    { day: 1, before: unavailable, after: unavailable },
    { day: 2, before: state(1800), after: unavailable },
  ];
  const impact = parseParameterImpact(response({ days }), expected);
  assert.equal(impact.days[0].after.deload, null);
  assert.deepEqual(dayChanges(impact.days[0]), []);
  assert.deepEqual(dayChanges(impact.days[1]), [
    { metric: "exerciseMinutes", before: 45, after: null }, { metric: "deload", before: false, after: null },
  ]);
  const breakless = [{ day: 1, before: { ...state(1), scheduledBreak: null }, after: state(1) }];
  assert.equal(parseParameterImpact(response({ days: breakless }), expected), null);
});

test("solo informa las métricas que cambian", () => {
  const impact = parseParameterImpact(response(), expected);
  assert.deepEqual(dayChanges(impact.days[0]), [{ metric: "kcal", before: 1800, after: 1750 }]);
  assert.deepEqual(dayChanges(impact.days[1]), []);
  assert.deepEqual(dayChanges(impact.days[2]), [{ metric: "deload", before: false, after: true }]);
});

test("marca estimaciones desactualizadas o no aplicables", () => {
  const draft = { status: "pending", baseVersion: 4 };
  assert.equal(impactFreshness(parseParameterImpact(response({ draftStatus: "revoked" }), expected), draft), "closed");
  assert.equal(impactFreshness(parseParameterImpact(response({ currentVersion: 5 }), expected), draft), "version-moved");
  assert.equal(impactFreshness(parseParameterImpact(response({ baseVersion: 3 }), expected), draft), "version-moved");
  assert.equal(impactFreshness(parseParameterImpact(response({ appliesDraft: false }), expected), draft), "not-applied");
});
