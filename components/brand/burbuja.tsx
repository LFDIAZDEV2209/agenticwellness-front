import { cn } from "@/lib/utils";
import styles from "./burbuja.module.css";

interface BurbujaProps {
  className?: string;
}

/** Presencia decorativa de Vita; el contexto y el nombre quedan en el texto visible. */
export function Burbuja({ className }: BurbujaProps) {
  return (
    <span
      aria-hidden="true"
      data-slot="burbuja"
      className={cn(styles.burbuja, className)}
    >
      <span data-slot="burbuja-body" className={styles.body} />
    </span>
  );
}
