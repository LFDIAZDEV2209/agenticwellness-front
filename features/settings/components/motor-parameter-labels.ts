import type { useT } from "@/providers/i18n-provider";

const parameterLabels: Record<string, string> = {
  floorF: "Piso energético femenino",
  floorM: "Piso energético masculino",
  step: "Paso de ajuste",
  adhMin: "Adherencia mínima",
  weighMin: "Pesajes mínimos",
  defCut: "Límite de semanas en definición",
  carbMin: "Mínimo de carbohidratos",
  proCap: "Tope de proteína",
  "fat.rest": "Grasa en descanso",
  "fat.train": "Grasa en entrenamiento",
};

const goalLabels: Record<string, string> = { bajar: "Pérdida de peso", masa: "Ganancia muscular", def: "Definición" };
const configLabels: Record<string, string> = {
  pct: "Porcentaje objetivo",
  pro: "Proteína por kilogramo",
  band: "Banda de ajuste",
  breakEvery: "Intervalo entre descargas",
};
const paceLabels: Record<string, string> = { s: "Ritmo bajo", m: "Ritmo moderado", max: "Ritmo máximo" };

export function goalLabel(goal: string, t: ReturnType<typeof useT>) {
  return goalLabels[goal] ? t(goalLabels[goal]) : goal;
}

export function parameterLabel(path: string, t: ReturnType<typeof useT>) {
  if (parameterLabels[path]) return t(parameterLabels[path]);
  const [group, goal, pace] = path.split(".");
  if (configLabels[group] && goalLabels[goal]) {
    return [t(configLabels[group]), t(goalLabels[goal]), pace && paceLabels[pace] ? t(paceLabels[pace]) : null]
      .filter(Boolean).join(" · ");
  }
  return path;
}
