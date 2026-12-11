/**
 * Paleta curada de colores de acento. Única fuente de verdad de la UI: el
 * El valor persistido (localStorage `copp-accent` + `auth.UserPreferences`)
 * sigue siendo un HEX. Los valores predeterminados anteriores resuelven a Iris.
 *
 * `foreground` define el color de texto sobre el acento (WCAG AA): "light"
 * para acentos oscuros, "dark" para acentos claros (ej. Ámbar).
 */
export interface AccentColorOption {
  /** Slug legible para a11y/i18n. */
  key: string;
  /** Nombre visible (key de i18n). */
  name: string;
  /** Hex #RRGGBB que se persiste y aplica. */
  hex: string;
  /** Primer plano sobre el color primario: "light" (blanco) o "dark". */
  foreground: "light" | "dark";
}

export const DEFAULT_ACCENT = "#5845C2";
export const LEGACY_DEFAULT_ACCENTS = ["#023467", "#4A3FD0", "#5052D4"];
export const ACCENT_STORAGE_KEY = "copp-accent";

export const ACCENT_COLORS: AccentColorOption[] = [
  {
    key: "navy",
    name: "Iris",
    hex: DEFAULT_ACCENT,
    foreground: "light",
  },
  { key: "indigo", name: "Índigo", hex: "#4B0082", foreground: "light" },
  { key: "violeta", name: "Violeta", hex: "#7C3AED", foreground: "light" },
  { key: "teal", name: "Teal", hex: "#0D9488", foreground: "dark" },
  { key: "esmeralda", name: "Esmeralda", hex: "#10B981", foreground: "dark" },
  { key: "ambar", name: "Ámbar", hex: "#F59E0B", foreground: "dark" },
];

export const PRIMARY_FOREGROUND_LIGHT = "#FFFFFF";
export const PRIMARY_FOREGROUND_DARK = "#0B1420";

export function normalizeAccent(value: string | null | undefined) {
  if (!value) return null;
  const normalized = value.toUpperCase();
  if (normalized === "NAVY" || LEGACY_DEFAULT_ACCENTS.includes(normalized)) {
    return DEFAULT_ACCENT;
  }
  return /^#[0-9A-F]{6}$/.test(normalized) ? normalized : null;
}

/** Acentuado activo desde su hex (null si el hex no está en la paleta). */
export function findAccentOption(hex: string): AccentColorOption | null {
  const normalized = hex.toUpperCase();
  return ACCENT_COLORS.find((c) => c.hex.toUpperCase() === normalized) ?? null;
}
