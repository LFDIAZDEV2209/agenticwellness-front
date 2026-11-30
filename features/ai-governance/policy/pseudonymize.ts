/**
 * Enmascarado PARCIAL en el borde de presentación (KAN-152).
 *
 * Limitación conocida: el backend todavía devuelve `userId` y el contenido
 * íntegro de las ejecuciones, así que los datos llegan al navegador. Esto solo
 * reduce la exposición en pantalla (correos, teléfonos, UUID, URLs, números
 * largos, claves identificadoras y autopresentaciones con nombre); NO detecta
 * nombres sueltos ni garantiza anonimato. La auditoría anonimizada depende de
 * DTOs redactados en servidor (bloqueante backend, ver KAN-152-blockers.md).
 */

export type MaskLang = "es" | "en";

type TokenKey = "email" | "id" | "url" | "phone" | "number" | "name" | "hidden";

const TOKENS: Record<MaskLang, Record<TokenKey, string>> = {
  es: {
    email: "[correo]",
    id: "[id]",
    url: "[url]",
    phone: "[teléfono]",
    number: "[número]",
    name: "[nombre]",
    hidden: "[oculto]",
  },
  en: {
    email: "[email]",
    id: "[id]",
    url: "[url]",
    phone: "[phone]",
    number: "[number]",
    name: "[name]",
    hidden: "[hidden]",
  },
};

/** Claves que contienen identificadores directos y se ocultan del contenido. */
const DIRECT_IDENTIFIER_KEYS =
  /^(user_?id|patient_?id|person_?id|account_?id|email|e_?mail|phone|phone_?number|telefono|tel[eé]fono|first_?name|last_?name|full_?name|name|nombre|apellidos?|document(_?number)?|documento|national_?id|cedula|c[eé]dula|address|direcci[oó]n|birth_?date|fecha_?nacimiento|ip(_?address)?)$/i;

const PATTERNS: [RegExp, TokenKey, boolean?][] = [
  [/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "email"],
  [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "id"],
  [/\bhttps?:\/\/\S+/gi, "url"],
  // Teléfonos: +57 300 123 4567, (601) 555-1234, 3001234567.
  [
    /(?:\+\d{1,3}[\s-]?)?(?:\(\d{2,4}\)[\s-]?)?\d{3}[\s-]?\d{3,4}[\s-]?\d{3,4}\b/g,
    "phone",
  ],
  // Documentos u otros números largos (7 o más dígitos seguidos).
  [/\b\d{7,}\b/g, "number"],
  // Autopresentaciones con nombre propio ("soy Laura Pérez", "my name is John Doe").
  // Sin flag `i` a propósito: el nombre debe empezar en mayúscula.
  [
    /\b([Ss]oy|[Mm]e llamo|[Mm]i nombre es|[Mm]y name is|I am|I'm)\s+\p{Lu}[\p{L}'-]+(?:\s+\p{Lu}[\p{L}'-]+){0,3}/gu,
    "name",
    true,
  ],
];

/** Enmascara en texto libre los identificadores que la heurística reconoce. */
export function scrubText(text: string, lang: MaskLang = "es"): string {
  return PATTERNS.reduce(
    (acc, [pattern, key, keepIntro]) =>
      acc.replace(
        pattern,
        keepIntro ? `$1 ${TOKENS[lang][key]}` : TOKENS[lang][key],
      ),
    text,
  );
}

/** true si la heurística encuentra algún identificador en el texto. */
export function containsIdentifiers(text: string): boolean {
  return scrubText(text) !== text;
}

/** Recorre un valor JSON y oculta claves identificadoras y texto sensible (claves incluidas). */
export function scrubValue(
  value: unknown,
  lang: MaskLang = "es",
  depth = 0,
): unknown {
  if (depth > 12) return TOKENS[lang].hidden;
  if (typeof value === "string") return scrubText(value, lang);
  if (Array.isArray(value))
    return value.map((item) => scrubValue(item, lang, depth + 1));
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [
        // Una clave también puede ser un identificador (p. ej. un correo usado como clave).
        scrubText(key, lang),
        DIRECT_IDENTIFIER_KEYS.test(key)
          ? TOKENS[lang].hidden
          : scrubValue(item, lang, depth + 1),
      ]),
    );
  }
  return value;
}

/** FNV-1a de 32 bits: estable, síncrono y sin dependencias (no es criptográfico). */
function fnv1a(input: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Referencia corta para agrupar consultas en pantalla. NO es un seudónimo
 * de privacidad: es reversible por quien tenga el ID y el ID ya llega al
 * navegador. El seudónimo real debe generarse en servidor (HMAC, bloqueante).
 */
export function pseudonym(userId: string | null | undefined): string | null {
  if (!userId) return null;
  return `P-${fnv1a(`coppaddresd-audit:${userId}`).toString(36).toUpperCase().padStart(7, "0")}`;
}
