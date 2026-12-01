"use client";

import { useT } from "@/providers/i18n-provider";
import { BrandOrb } from "./brand-orb";

export function LoginBrandPanel() {
  const t = useT();
  return (
    <div className="presence-scene" aria-hidden="true">
      <BrandOrb />
      <p className="presence-welcome">
        <span />
        {t("Hola de nuevo. Cuando entres, retomamos donde lo dejaste.")}
      </p>
    </div>
  );
}
