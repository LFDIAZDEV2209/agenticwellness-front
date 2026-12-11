import type { Hsl, PearlColorProfiles } from "./pearl-model";

export interface PearlPalette {
  dark: boolean;
  highlight: Hsl;
  core: Hsl;
  edge: Hsl;
  shade: Hsl;
  ink: Hsl;
  shadow: Hsl;
  pink: Hsl;
  rim: readonly Hsl[];
  spark: readonly Hsl[];
  profiles: PearlColorProfiles;
}

// Los tokens de color directo de la Perla son hex sRGB. Los derivados CSS
// (halos del fondo, por ejemplo) no se leen aquí ni dependen del acento.
function hexToHsl(hex: string): Hsl {
  if (!/^#[\da-f]{6}$/i.test(hex)) throw new Error("Token de nácar inválido");
  const value = Number.parseInt(hex.slice(1), 16);
  const r = (value >> 16) / 255, g = ((value >> 8) & 255) / 255, b = (value & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
  const light = (max + min) / 2;
  if (delta === 0) return [0, 0, light * 100];
  const hue = max === r ? (g - b) / delta : max === g ? 2 + (b - r) / delta : 4 + (r - g) / delta;
  return [(hue * 60 + 360) % 360, (delta / (1 - Math.abs(2 * light - 1))) * 100, light * 100];
}

export function readPearlPalette(element: HTMLElement): PearlPalette {
  const style = getComputedStyle(element);
  const token = (name: string) => hexToHsl(style.getPropertyValue(`--pearl-${name}`).trim());
  const highlight = token("highlight"), core = token("core"), edge = token("edge");
  const shade = token("shade"), ink = token("ink"), shadow = token("shadow");
  const iris = token("iris"), cyan = token("cyan"), pink = token("pink");
  const mint = token("mint"), warm = token("warm");
  const rest: PearlColorProfiles["rest"] = { pig: [edge, cyan, pink, mint], haloC: iris };
  return {
    dark: style.colorScheme === "dark",
    highlight, core, edge, shade, ink, shadow, pink,
    rim: [cyan, edge, pink, warm, mint, cyan],
    spark: [mint, cyan, edge, pink],
    profiles: {
      rest, idle: rest, peek: rest,
      connecting: { pig: [iris, cyan, edge, core], haloC: iris },
      greet: { pig: [edge, pink, cyan, core], haloC: pink },
      listening: { pig: [cyan, mint, edge, cyan], haloC: cyan },
      thinking: { pig: [iris, edge, cyan, pink], haloC: iris },
      speaking: { pig: [edge, pink, iris, cyan], haloC: pink },
      muted: { pig: [edge, core, core, cyan], haloC: edge },
      caring: { pig: [warm, pink, warm, core], haloC: warm },
      delight: { pig: [mint, cyan, edge, mint], haloC: mint },
    },
  };
}
