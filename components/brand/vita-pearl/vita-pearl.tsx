"use client";

import { useEffect, useEffectEvent, useImperativeHandle, useRef, useState, useSyncExternalStore, type Ref } from "react";
import { Burbuja } from "@/components/brand/burbuja";
import { cn } from "@/lib/utils";
import type { PearlEngine } from "./pearl-engine";
import type { VitaPearlExpression } from "./pearl-model";
import styles from "./vita-pearl.module.css";

export type { VitaPearlExpression } from "./pearl-model";

export interface VitaPearlHandle {
  greet(): void;
  nudge(): void;
  press(): void;
  release(bounce: boolean): void;
}

const MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const readReducedMotion = () => window.matchMedia(MOTION_QUERY).matches;
const serverReducedMotion = () => true;
const HERO_LAYOUT = { radius: 0.3, centerY: 0.48, faceScale: 1.18 };
const SMALL_LAYOUT = { ...HERO_LAYOUT, faceScale: 1.35 };

function subscribeReducedMotion(notify: () => void) {
  const media = window.matchMedia(MOTION_QUERY);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}

type StillExpression = VitaPearlExpression | "greet";
const STILL_FACES = {
  idle: { x: 0, y: 0, eye: 3.1, mouth: "M45 53 Q50 56 55 53" },
  listening: { x: 0, y: -1, eye: 3.6, mouth: "M46.5 53 Q50 55 53.5 53" },
  thinking: { x: 3, y: -3, eye: 2.8, mouth: "M47 53 H53" },
  caring: { x: 0, y: 1, eye: 1.8, mouth: "M45 53 Q50 57 55 53" },
  delight: { x: 0, y: -1, eye: 1.3, mouth: "M44 52 Q50 57 56 52 Q50 62 44 52" },
  greet: { x: 0, y: -1, eye: 2.4, mouth: "M44 52 Q50 59 56 52" },
  speaking: { x: 0, y: 0, eye: 2.9, mouth: "M46 53 Q50 51 54 53 Q50 58 46 53" },
  muted: { x: 0, y: 1, eye: 1.2, mouth: "M47 53 Q50 54 53 53" },
} satisfies Partial<Record<StillExpression, { x: number; y: number; eye: number; mouth: string }>>;

function StillFace({ expression }: { expression: StillExpression }) {
  if (expression === "rest" || expression === "connecting") return null;
  const pose = STILL_FACES[expression];
  return (
    <svg className={styles.face} data-slot="vita-pearl-face" viewBox="0 0 100 100" focusable="false">
      <g transform={`translate(${pose.x} ${pose.y + 5})`}>
        <ellipse cx="42.5" cy="43" rx="2.1" ry={pose.eye} />
        <ellipse cx="57.5" cy="43" rx="2.1" ry={pose.eye} />
        <path d={pose.mouth} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

/** Burbuja de Vita para escenas grandes. El lockup y el menú usan solo Burbuja. */
export function VitaPearl({
  className, expression = "idle", compact = false, ref,
}: {
  className?: string;
  expression?: VitaPearlExpression;
  compact?: boolean;
  ref?: Ref<VitaPearlHandle>;
}) {
  const reduced = useSyncExternalStore(subscribeReducedMotion, readReducedMotion, serverReducedMotion);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engine = useRef<PearlEngine>(null);
  const greetingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [stillGreeting, setStillGreeting] = useState<VitaPearlExpression | null>(null);
  const currentExpression = useEffectEvent(() => expression);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (reduced || !canvas) return;
    let canceled = false;
    let instance: PearlEngine | undefined;
    // El respaldo del servidor queda visible hasta que se dibuja un cuadro real.
    void import("./pearl-engine").then(({ createPearlEngine }) => {
      if (canceled || readReducedMotion()) return;
      let failed = false;
      instance = createPearlEngine({
        canvas,
        expression: currentExpression(),
        layout: compact ? SMALL_LAYOUT : HERO_LAYOUT,
        onFailure: () => { failed = true; engine.current = null; },
      });
      if (!failed) engine.current = instance;
    }).catch(() => { /* El respaldo queda visible si falla la carga o Canvas 2D. */ });
    return () => {
      canceled = true;
      instance?.destroy();
      if (engine.current === instance) engine.current = null;
    };
  }, [compact, reduced]);

  useEffect(() => { engine.current?.setExpression(expression); }, [expression]);
  useEffect(() => () => {
    if (greetingTimer.current !== null) clearTimeout(greetingTimer.current);
  }, []);

  useImperativeHandle(ref, () => ({
    greet() {
      if (engine.current) {
        engine.current.greet();
        return;
      }
      setStillGreeting(expression);
      if (greetingTimer.current !== null) clearTimeout(greetingTimer.current);
      greetingTimer.current = setTimeout(() => setStillGreeting(null), 2400);
    },
    nudge: () => engine.current?.nudge(),
    press: () => engine.current?.press(),
    release: (bounce) => engine.current?.release(bounce),
  }), [expression]);

  const still = stillGreeting === expression ? "greet" : expression;
  return (
    <span className={cn(styles.pearl, className)} data-slot="vita-pearl" data-expression={expression} aria-hidden="true">
      {!reduced && <canvas ref={canvasRef} className={styles.canvas} />}
      <span className={styles.fallback} data-pose={still}>
        <Burbuja className={styles.body} face={false} />
        <StillFace expression={still} />
      </span>
    </span>
  );
}
