"use client";

import { Bot, TrendingUp, UsersRound, type LucideIcon } from "lucide-react";
import { useT } from "@/providers/i18n-provider";
import { BrandOrb } from "./brand-orb";

/** Capacidades reales del ERP, sin cifras ni promesas no sustentadas (D4). */
const CAPABILITIES: ReadonlyArray<{ icon: LucideIcon; label: string }> = [
  { icon: UsersRound, label: "Personas y programas" },
  { icon: Bot, label: "Agentes de IA" },
  { icon: TrendingUp, label: "Seguimiento del progreso" },
];

/**
 * Panel de marca del login (solo ≥ lg): índigo noche con el orbe de Agentic
 * Wellness y una declaración honesta del producto. Sustituye a la foto de stock,
 * la ola SMIL y las métricas fijas del diseño heredado.
 */
export function LoginBrandPanel() {
  const t = useT();
  return (
    <section
      aria-labelledby="login-brand-statement"
      className="aw-night relative hidden overflow-hidden lg:flex lg:flex-col lg:justify-end"
    >
      <BrandOrb className="aw-orb-stage absolute top-[9%] right-[8%] size-[clamp(300px,32vw,460px)]" />

      <div className="relative z-10 max-w-[40rem] px-14 pb-14 xl:px-16 xl:pb-16">
        <h2
          id="login-brand-statement"
          className="aw-rise font-heading max-w-[22ch] text-[clamp(26px,2.3vw,32px)] leading-[1.15] font-semibold tracking-tight text-balance text-aw-night-ink"
          style={{ "--aw-i": 2 } as React.CSSProperties}
        >
          {t("Bienestar acompañado por personas y agentes de IA.")}
        </h2>
        <p
          className="aw-rise mt-4 max-w-[42ch] text-[15px] leading-relaxed text-pretty text-aw-night-muted"
          style={{ "--aw-i": 3 } as React.CSSProperties}
        >
          {t("Administra el programa y acompaña el progreso de las personas.")}
        </p>
        <ul
          className="aw-rise mt-8 flex flex-wrap gap-x-6 gap-y-3"
          style={{ "--aw-i": 4 } as React.CSSProperties}
        >
          {CAPABILITIES.map(({ icon: Icon, label }) => (
            <li
              key={label}
              className="flex items-center gap-2 text-[13.5px] font-medium text-aw-night-ink"
            >
              <Icon className="size-4 text-aw-night-muted" aria-hidden="true" />
              {t(label)}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
