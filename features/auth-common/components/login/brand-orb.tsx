import { cn } from "@/lib/utils";

/**
 * Orbe de marca de Agentic Wellness a gran escala para el panel del login.
 * Reproduce la geometría y los degradados exactos de
 * `public/brand/agentic-wellness-symbol.svg` (copia de
 * `agenticwellness-web/public/logo-symbol.svg`); se dibuja inline solo para poder
 * animar por separado el orbe y el anillo (clases `aw-orb` y `aw-ring` en
 * globals.css, activas únicamente con `prefers-reduced-motion: no-preference`).
 * Es decorativo: el nombre de la marca ya está en el lockup del formulario.
 */
export function BrandOrb({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={cn("overflow-visible", className)}
    >
      <defs>
        <radialGradient id="aw-orb-core" cx="38%" cy="32%" r="72%">
          <stop offset="0" stopColor="#f5f3ff" />
          <stop offset=".32" stopColor="#a78bfa" />
          <stop offset=".62" stopColor="#4f46e5" />
          <stop offset="1" stopColor="#1e1b4b" />
        </radialGradient>
        <linearGradient
          id="aw-orb-ring"
          x1="6"
          y1="40"
          x2="58"
          y2="22"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#d946ef" />
          <stop offset=".5" stopColor="#6366f1" />
          <stop offset="1" stopColor="#22d3ee" />
        </linearGradient>
      </defs>
      <g className="aw-orb">
        <circle cx="32" cy="31" r="19" fill="url(#aw-orb-core)" />
        <path
          d="M24.5 31.5c1.2-2 3.6-2 4.8 0M34.7 31.5c1.2-2 3.6-2 4.8 0"
          stroke="#ecfeff"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      </g>
      <g className="aw-ring">
        <ellipse
          cx="32"
          cy="36"
          rx="28"
          ry="8.5"
          transform="rotate(-14 32 36)"
          stroke="url(#aw-orb-ring)"
          strokeWidth="3.2"
          strokeDasharray="120 26"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}
