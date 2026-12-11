"use client";

import { useT } from "@/providers/i18n-provider";
import { Burbuja } from "@/components/brand/burbuja";

export function LoginBrandPanel() {
  const t = useT();
  return (
    <div className="presence-scene" aria-hidden="true">
      <Burbuja className="presence-burbuja" animate />
      <p className="presence-welcome">
        <span />
        {t("Hola de nuevo. Cuando entres, retomamos donde lo dejaste.")}
      </p>
    </div>
  );
}
