"use client";

import type { RefObject } from "react";
import { useT } from "@/providers/i18n-provider";
import { VitaPearl, type VitaPearlExpression, type VitaPearlHandle } from "@/components/brand/vita-pearl/vita-pearl";

export function LoginBrandPanel({ expression, pearlRef }: {
  expression: VitaPearlExpression;
  pearlRef: RefObject<VitaPearlHandle | null>;
}) {
  const t = useT();
  return (
    <div className="presence-scene">
      <button
        type="button"
        aria-label="Vita"
        className="presence-burbuja"
        disabled={expression === "thinking" || expression === "delight"}
        onClick={() => pearlRef.current?.greet()}
        onPointerDown={(event) => { if (event.button === 0) pearlRef.current?.press(); }}
        onPointerUp={() => pearlRef.current?.release(true)}
        onPointerLeave={() => pearlRef.current?.release(false)}
        onPointerCancel={() => pearlRef.current?.release(false)}
      >
        <VitaPearl ref={pearlRef} expression={expression} />
      </button>
      <p className="presence-welcome" aria-hidden="true">
        <span />
        {t("Hola de nuevo. Cuando entres, retomamos donde lo dejaste.")}
      </p>
    </div>
  );
}
