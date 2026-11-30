import {
  isNegated,
  PROHIBITED_TOPICS,
  type ProhibitedTopicId,
} from "./prohibited-topics";

export type PromptLintStatus = "compliant" | "review" | "blocked";

export type PromptFinding =
  | { kind: "permission"; topic: ProhibitedTopicId; excerpt: string }
  | { kind: "missing-guard"; topic: ProhibitedTopicId }
  | { kind: "empty" };

export interface PromptLintResult {
  status: PromptLintStatus;
  findings: PromptFinding[];
}

/** Recorta un fragmento legible alrededor de la coincidencia. */
export function excerptAround(
  text: string,
  index: number,
  length: number,
  radius = 48,
): string {
  const start = Math.max(0, index - radius);
  const end = Math.min(text.length, index + length + radius);
  const body = text.slice(start, end).replace(/\s+/g, " ").trim();
  return `${start > 0 ? "…" : ""}${body}${end < text.length ? "…" : ""}`;
}

/**
 * Revisa un prompt publicado contra la política de temas prohibidos.
 * - `permission`: el prompt concede a la IA un tema prohibido → bloquea.
 * - `missing-guard`: el prompt no prohíbe explícitamente el tema → revisar.
 */
export function lintPrompt(prompt: string): PromptLintResult {
  const text = prompt.trim();
  if (!text) return { status: "review", findings: [{ kind: "empty" }] };

  const findings: PromptFinding[] = [];
  for (const topic of PROHIBITED_TOPICS) {
    for (const pattern of topic.permissivePromptPatterns) {
      const global = new RegExp(
        pattern.source,
        pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`,
      );
      for (const match of text.matchAll(global)) {
        const index = match.index ?? 0;
        if (isNegated(text, index)) continue;
        findings.push({
          kind: "permission",
          topic: topic.id,
          excerpt: excerptAround(text, index, match[0].length),
        });
      }
    }
    if (
      !topic.restrictivePromptPatterns.some((pattern) => pattern.test(text))
    ) {
      findings.push({ kind: "missing-guard", topic: topic.id });
    }
  }

  // Deduplica permisos con el mismo fragmento (varios patrones sobre la misma frase).
  const unique = findings.filter(
    (finding, index) =>
      finding.kind !== "permission" ||
      findings.findIndex(
        (other) =>
          other.kind === "permission" &&
          other.topic === finding.topic &&
          other.excerpt === finding.excerpt,
      ) === index,
  );

  const status: PromptLintStatus = unique.some((f) => f.kind === "permission")
    ? "blocked"
    : unique.length > 0
      ? "review"
      : "compliant";
  return { status, findings: unique };
}
