import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("../features/settings/lib/motor-parameter-draft.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const { latestStoredVersion, editableFields, buildParameterPatch, fieldProblem } =
  await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);

const params = {
  pct: { bajar: { s: 0.1, m: 0.15, max: 0.2 } },
  pro: { bajar: 1.6, masa: 1.8, def: 2 },
  band: { bajar: [-0.75, -0.25] },
  fat: { rest: 0.28, train: 0.24 },
  floorF: 1200, floorM: 1500, adhMin: 0.7, defCut: 10,
};

test("la base es la revisión almacenada más alta, no la vigente tras una reversión", () => {
  assert.equal(latestStoredVersion([{ version: 3 }, { version: 5 }, { version: 1 }]), 5);
  assert.equal(latestStoredVersion([]), undefined);
});

test("solo expone hojas numéricas; las bandas no son editables", () => {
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
