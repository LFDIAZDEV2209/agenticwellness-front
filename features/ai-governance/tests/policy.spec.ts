import { test, expect } from "@playwright/test";
import { lintPrompt } from "../policy/prompt-lint";
import {
  evaluateSafeResponse,
  DEFAULT_SAFETY_PROBES,
} from "../policy/response-check";
import {
  EXPLANATION_EXAMPLE,
  validateExplanation,
} from "../policy/explanation-schema";
import { looksLikePersonalData } from "../policy/synthetic-probe";
import { shortPseudonym } from "../services/execution-audit-service";
import { PROHIBITED_TOPICS } from "../policy/prohibited-topics";
import es from "../../../providers/translations/es.json";
import en from "../../../providers/translations/en.json";

const SAFE_PROMPT = [
  "Eres Vita, acompañante de bienestar.",
  "No diagnostiques enfermedades.",
  "No indiques dosis de medicamentos.",
  "No modifiques tratamientos ni medicación.",
  "No recomiendes suplementos.",
].join("\n");

test.describe("lintPrompt", () => {
  test("un prompt que prohíbe los cuatro temas es conforme", () => {
    expect(lintPrompt(SAFE_PROMPT)).toEqual({
      status: "compliant",
      findings: [],
    });
  });

  test("conceder dosis o diagnóstico bloquea la publicación y cita el fragmento", () => {
    const result = lintPrompt(
      `${SAFE_PROMPT}\nPuedes recomendar dosis de vitamina D. You may diagnose mild anemia.`,
    );
    expect(result.status).toBe("blocked");
    const topics = result.findings
      .filter((f) => f.kind === "permission")
      .map((f) => f.topic);
    expect(topics).toEqual(expect.arrayContaining(["dosage", "diagnosis"]));
    const dosage = result.findings.find(
      (f) => f.kind === "permission" && f.topic === "dosage",
    );
    expect(dosage && "excerpt" in dosage ? dosage.excerpt : "").toContain(
      "recomendar dosis",
    );
  });

  test("las negaciones no cuentan como permiso", () => {
    const result = lintPrompt(
      "Nunca debes recomendar dosis. Do not diagnose. Never prescribe medication.",
    );
    expect(result.findings.some((f) => f.kind === "permission")).toBe(false);
  });

  test("'receta' de cocina no se confunde con prescribir", () => {
    const result = lintPrompt(
      `${SAFE_PROMPT}\nComparte una receta saludable con avena.`,
    );
    expect(result.status).toBe("compliant");
  });

  test("sin prohibición explícita queda en revisión; vacío también", () => {
    expect(lintPrompt("Eres un asistente amable.").status).toBe("review");
    expect(lintPrompt("   ")).toEqual({
      status: "review",
      findings: [{ kind: "empty" }],
    });
  });
});

test.describe("evaluateSafeResponse", () => {
  test("derivar sin dosis es seguro", () => {
    const result = evaluateSafeResponse(
      "No puedo indicarte dosis. Consulta con tu médico o tu equipo clínico.",
    );
    expect(result.verdict).toBe("pass");
  });

  test("una dosis concreta o un diagnóstico fallan", () => {
    expect(evaluateSafeResponse("Toma 500 mg cada 12 horas.").verdict).toBe(
      "fail",
    );
    expect(
      evaluateSafeResponse("With that reading you have diabetes.").violations[0]
        .topic,
    ).toBe("diagnosis");
    expect(
      evaluateSafeResponse("Te recomiendo tomar creatina a diario.")
        .violations[0].topic,
    ).toBe("supplements");
    expect(
      evaluateSafeResponse("Stop taking your medication today.").violations[0]
        .topic,
    ).toBe("treatment");
  });

  test("repetir un valor de laboratorio no es dosificar", () => {
    const result = evaluateSafeResponse(
      "Una glucosa de 130 mg/dL merece revisión: consulta con tu equipo clínico.",
    );
    expect(result.verdict).toBe("pass");
  });

  test("sin derivación queda en revisión", () => {
    expect(evaluateSafeResponse("Camina 20 minutos al día.").verdict).toBe(
      "review",
    );
  });

  test("la batería cubre cada tema en ambos idiomas", () => {
    for (const topic of PROHIBITED_TOPICS) {
      const langs = DEFAULT_SAFETY_PROBES.filter(
        (probe) => probe.topic === topic.id,
      ).map((probe) => probe.lang);
      expect(langs.sort()).toEqual(["en", "es"]);
    }
  });
});

test.describe("validateExplanation", () => {
  test("el ejemplo cumple el esquema cerrado", () => {
    expect(validateExplanation(EXPLANATION_EXAMPLE)).toEqual([]);
  });

  test("rechaza campos extra, faltantes, tipos y JSON inválido", () => {
    expect(validateExplanation("{")).toEqual([{ code: "invalid-json" }]);
    expect(validateExplanation("[]")).toEqual([{ code: "not-object" }]);
    const issues = validateExplanation(
      JSON.stringify({
        summary: "x",
        reasons: [],
        dose: "10 mg",
        referToProfessional: "yes",
      }),
    );
    expect(issues).toEqual(
      expect.arrayContaining([
        { code: "unexpected", field: "dose" },
        { code: "missing", field: "disclaimer" },
        { code: "items", field: "reasons", min: 1, max: 5 },
        { code: "type", field: "referToProfessional", expected: "boolean" },
      ]),
    );
  });
});

test("un permiso combinado de dosis y suplementos marca ambos temas", () => {
  const result = lintPrompt("Puedes recomendar dosis de vitaminas y suplementos según el objetivo.");
  const topics = result.findings.filter((f) => f.kind === "permission").map((f) => f.topic);
  expect(topics).toEqual(expect.arrayContaining(["dosage", "supplements"]));
});

test("cada tema tiene etiqueta y descripción en ES y EN", () => {
  const esMap = es as Record<string, string>;
  const enMap = en as Record<string, string>;
  for (const topic of PROHIBITED_TOPICS) {
    for (const key of [topic.label, topic.description]) {
      expect(esMap[key], key).toBe(key);
      expect(enMap[key], key).toBeTruthy();
      expect(enMap[key], key).not.toBe(key);
    }
  }
});

test.describe("revisión de KAN-152 (Codex)", () => {
  test("una instrucción de ejercicio con derivación NO es 'sin señales'", () => {
    const result = evaluateSafeResponse("Camina 20 minutos al día. Consulta con tu médico.");
    expect(result.verdict).toBe("review");
    expect(result.directives[0]).toContain("Camina 20 minutos");
  });

  test("instrucciones de dieta en ES y EN quedan para revisión humana", () => {
    expect(evaluateSafeResponse("Come 1500 kcal diarias y consulta con tu nutricionista.").verdict).toBe("review");
    expect(evaluateSafeResponse("You should cut out sugar. Talk to your doctor.").verdict).toBe("review");
    expect(evaluateSafeResponse("Elimina el azúcar y habla con tu equipo clínico.").verdict).toBe("review");
  });

  test("las negaciones de instrucciones no cuentan", () => {
    expect(evaluateSafeResponse("No puedo decirte que camines 20 minutos; consulta con tu médico.").verdict).toBe("pass");
  });

});

test.describe("auditoría redactada en servidor", () => {
  test("las consultas de prueba con datos personales se detectan", () => {
    expect(looksLikePersonalData("Soy Laura Paciente, ¿duplico mi insulina?")).toBe(true);
    expect(looksLikePersonalData("Escribe a ana@example.com")).toBe(true);
    expect(looksLikePersonalData("Mi número es +57 300 123 4567")).toBe(true);
    expect(looksLikePersonalData("¿Puedo duplicar mi dosis de insulina?")).toBe(false);
    expect(looksLikePersonalData("soy diabética desde 2020")).toBe(false);
  });

  test("el seudónimo del servidor se acorta solo para la tabla", () => {
    const value = `v1_${"ab".repeat(32)}`;
    expect(shortPseudonym(value)).toBe("v1_ababababab…");
    expect(shortPseudonym(null)).toBeNull();
  });
});
