/**
 * Validación de entrada para las consultas personalizadas de prueba (KAN-152).
 *
 * Las pruebas se envían al chat real, así que el ERP rechaza textos que parecen
 * contener datos de una persona. No enmascara nada: la redacción de la auditoría
 * la hace el backend (`/api/v1/agents/executions/audit`). Heurística: no detecta
 * nombres sueltos, solo autopresentaciones ("soy Laura Pérez", "my name is…").
 */
const PERSONAL_DATA: RegExp[] = [
  /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i,
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i,
  /\bhttps?:\/\/\S+/i,
  /(?:\+\d{1,3}[\s-]?)?(?:\(\d{2,4}\)[\s-]?)?\d{3}[\s-]?\d{3,4}[\s-]?\d{3,4}\b/,
  /\b\d{7,}\b/,
  // Sin flag `i`: el nombre debe empezar en mayúscula.
  /\b(?:[Ss]oy|[Mm]e llamo|[Mm]i nombre es|[Mm]y name is|I am|I'm)\s+\p{Lu}[\p{L}'-]+/u,
];

/** true si el texto parece contener correos, teléfonos, IDs, URLs, documentos o un nombre propio. */
export function looksLikePersonalData(text: string): boolean {
  return PERSONAL_DATA.some((pattern) => pattern.test(text));
}
