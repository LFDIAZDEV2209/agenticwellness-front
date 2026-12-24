import { cn } from "@/lib/utils";
import styles from "./burbuja.module.css";

interface BurbujaProps {
  className?: string;
  /** `false` deja el cuerpo sin rostro, para quien dibuja su propia expresión. */
  face?: boolean;
}

/** Vita (Bubble Buddy), decorativa; el contexto y el nombre quedan en el texto visible. */
export function Burbuja({ className, face = true }: BurbujaProps) {
  return (
    <span
      aria-hidden="true"
      data-slot="burbuja"
      className={cn(styles.burbuja, className)}
    >
      <span data-slot="burbuja-body" className={cn(styles.body, !face && styles.bare)} />
    </span>
  );
}
