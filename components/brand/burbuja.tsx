import { cn } from "@/lib/utils";
import styles from "./burbuja.module.css";

interface BurbujaProps {
  className?: string;
  animate?: boolean;
}

/** Presencia decorativa de Vita; el contexto y el nombre quedan en el texto visible. */
export function Burbuja({ className, animate = false }: BurbujaProps) {
  return (
    <span
      aria-hidden="true"
      data-slot="burbuja"
      data-motion={animate ? "float" : undefined}
      className={cn(styles.burbuja, className)}
    >
      <span data-slot="burbuja-body" className={styles.body} />
    </span>
  );
}
