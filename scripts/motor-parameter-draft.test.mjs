import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("../features/settings/lib/motor-parameter-draft.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const { latestStoredVersion, editableFields, bandFields, buildParameterPatch, fieldProblem } =
  await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);

const params = {
  pct: { bajar: { s: 0.1, m: 0.15, max: 0.2 } },
  pro: { bajar: 1.6, masa: 1.8, def: 2 },
  band: { bajar: [-0.75, -0.25], masa: [0.1, 0.35], def: [-0.5, -0.1], otro: [1, 2] },
  fat: { rest: 0.28, train: 0.24 },
  floorF: 1200, floorM: 1500, adhMin: 0.7, defCut: 10,
};

test("la base es la revisión almacenada más alta, no la vigente tras una reversión", () => {
  assert.equal(latestStoredVersion([{ version: 3 }, { version: 5 }, { version: 1 }]), 5);
  assert.equal(latestStoredVersion([]), undefined);
});

test("los campos escalares no incluyen las bandas, que se editan aparte", () => {
  const paths = editableFields(params).map(field => field.path);
  assert.ok(paths.includes("floorF"));
  assert.ok(paths.includes("pct.bajar.max"));
  assert.ok(paths.includes("fat.rest"));
  assert.ok(!paths.some(path => path.startsWith("band")));
  const floor = editableFields(params).find(field => field.path === "floorF");
  assert.deepEqual([floor.integer, floor.min, floor.max], [true, 1200, 2500]);
});

test("el parche contiene solo los valores cambiados, anidados como espera el API", () => {
  const fields = editableFields(params);
  const { patch, changed, problems } = buildParameterPatch(fields, { floorF: "1300", "fat.rest": "0,3", floorM: "1500" });
  assert.deepEqual(problems, {});
  assert.deepEqual(changed.sort(), ["fat.rest", "floorF"]);
  assert.deepEqual(patch, { floorF: 1300, fat: { rest: 0.3 } });
});

test("sin cambios no produce parche", () => {
  const { patch, changed } = buildParameterPatch(editableFields(params), {});
  assert.deepEqual(patch, {});
  assert.equal(changed.length, 0);
});

test("valores inválidos se reportan por campo y no entran al parche", () => {
  const fields = editableFields(params);
  const { patch, problems } = buildParameterPatch(fields, { floorF: "1250.5", floorM: "", adhMin: "0.5", "pro.def": "abc", defCut: "1e3" });
  assert.deepEqual(problems, { floorF: "integer", floorM: "required", adhMin: "min", "pro.def": "number", defCut: "number" });
  assert.deepEqual(patch, {});
  assert.equal(fieldProblem(fields.find(f => f.path === "floorF"), "2600"), "max");
});

test("expone las bandas de los objetivos conocidos con su rango", () => {
  const bands = bandFields(params);
  assert.deepEqual(bands.map(band => band.goal), ["bajar", "masa", "def"]);
  const masa = bands.find(band => band.goal === "masa");
  assert.deepEqual([masa.lo.path, masa.lo.value, masa.lo.min, masa.lo.max], ["band.masa.lo", 0.1, 0, 2]);
  assert.deepEqual([masa.hi.path, masa.hi.value], ["band.masa.hi", 0.35]);
  const bajar = bands.find(band => band.goal === "bajar");
  assert.deepEqual([bajar.lo.min, bajar.lo.max], [-2, 0]);
  assert.deepEqual(bandFields({ band: { bajar: [-1], masa: "x" } }), []);
  assert.deepEqual(bandFields({ floorF: 1200 }), []);
});

test("una banda modificada se envía completa y las intactas se omiten", () => {
  const fields = editableFields(params);
  const bands = bandFields(params);
  const { patch, changed, problems } = buildParameterPatch(fields, { "band.bajar.hi": "-0,2", floorF: "1300" }, bands);
  assert.deepEqual(problems, {});
  assert.deepEqual(changed.sort(), ["band.bajar", "floorF"]);
  assert.deepEqual(patch, { floorF: 1300, band: { bajar: [-0.75, -0.2] } });
  // Escribir el mismo valor almacenado no cuenta como cambio.
  const same = buildParameterPatch(fields, { "band.masa.lo": "0.10", "band.masa.hi": "0.35" }, bands);
  assert.deepEqual(same.patch, {});
  assert.equal(same.changed.length, 0);
});

test("los límites de banda respetan el rango del objetivo y el inferior debe ser menor", () => {
  const fields = editableFields(params);
  const bands = bandFields(params);
  const outOfRange = buildParameterPatch(fields, { "band.bajar.lo": "-2.5", "band.masa.hi": "2.1", "band.def.hi": "0.1" }, bands);
  assert.deepEqual(outOfRange.problems, { "band.bajar.lo": "min", "band.masa.hi": "max", "band.def.hi": "max" });
  assert.deepEqual(outOfRange.patch, {});
  const inverted = buildParameterPatch(fields, { "band.masa.lo": "0.5", "band.masa.hi": "0.5", "band.def.lo": "-0.05" }, bands);
  assert.deepEqual(inverted.problems, { "band.masa.hi": "order", "band.def.hi": "order" });
  assert.deepEqual(inverted.patch, {});
  const empty = buildParameterPatch(fields, { "band.bajar.lo": " " }, bands);
  assert.deepEqual(empty.problems, { "band.bajar.lo": "required" });
  const edges = buildParameterPatch(fields, { "band.bajar.lo": "-2", "band.bajar.hi": "0", "band.masa.lo": "0", "band.masa.hi": "2" }, bands);
  assert.deepEqual(edges.problems, {});
  assert.deepEqual(edges.patch, { band: { bajar: [-2, 0], masa: [0, 2] } });
});
