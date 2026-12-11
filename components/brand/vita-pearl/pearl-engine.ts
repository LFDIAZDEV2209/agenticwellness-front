import {
  createPearlModel, dropOneShot, greet, nudge, press, release, setHeld, settle, step,
  type VitaPearlExpression,
} from "./pearl-model";
import { readPearlPalette } from "./pearl-palette";
import { createPearlRenderer, type PearlLayout } from "./pearl-render";

export interface PearlEngine {
  setExpression(expression: VitaPearlExpression): void;
  greet(): void;
  nudge(): void;
  press(): void;
  release(bounce: boolean): void;
  destroy(): void;
}

const MAX_DPR = 2;
const FRAME_INTERVAL = 1000 / 30;

/** El lienzo del ERP no monta con movimiento reducido y nunca muestrea audio. */
export function createPearlEngine({
  canvas, layout, expression, onFailure,
}: {
  canvas: HTMLCanvasElement;
  layout: PearlLayout;
  expression: VitaPearlExpression;
  onFailure: () => void;
}): PearlEngine {
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D no disponible");
  const ctx = context;
  const renderer = createPearlRenderer(layout);
  let palette = readPearlPalette(canvas);
  const model = createPearlModel(expression, false, true, palette.profiles);
  let width = 0;
  let height = 0;
  let dpr = 1;
  let raf: number | null = null;
  let lastStep = 0;
  let inView = typeof IntersectionObserver !== "function";
  let destroyed = false;

  const visible = () => !destroyed && inView && !document.hidden && width > 0;
  const schedule = () => {
    if (raf === null && visible()) raf = requestAnimationFrame(frame);
  };
  const stop = () => {
    if (raf !== null) cancelAnimationFrame(raf);
    raf = null;
    lastStep = 0;
  };
  const suspend = () => {
    stop();
    dropOneShot(model);
  };
  const fail = () => {
    if (destroyed) return;
    destroy();
    onFailure();
  };

  function paint() {
    if (destroyed || !width) return;
    try {
      renderer.draw(ctx, model, width, height, dpr, palette);
      if (canvas.dataset.pose !== model.state) canvas.dataset.pose = model.state;
      if (!canvas.hasAttribute("data-live")) canvas.dataset.live = "";
    } catch {
      fail();
    }
  }

  function frame(timestamp: number) {
    raf = null;
    if (!visible()) return;
    if (!lastStep || timestamp - lastStep >= FRAME_INTERVAL - 1) {
      step(model, lastStep ? (timestamp - lastStep) / 1000 : 1 / 30);
      lastStep = timestamp;
      paint();
    }
    schedule();
  }

  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    const nextWidth = Math.round(rect.width);
    const nextHeight = Math.round(rect.height);
    if (!nextWidth || !nextHeight) {
      width = height = 0;
      suspend();
      return;
    }
    const nextDpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    if (nextWidth === width && nextHeight === height && nextDpr === dpr) return;
    width = nextWidth;
    height = nextHeight;
    dpr = nextDpr;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    paint();
    schedule();
  };

  const onVisibility = () => {
    if (document.hidden) suspend();
    else schedule();
  };
  const theme = new MutationObserver(() => {
    try {
      palette = readPearlPalette(canvas);
      model.colors = palette.profiles;
      paint();
    } catch {
      fail();
    }
  });
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  const size = typeof ResizeObserver === "function" ? new ResizeObserver(resize) : null;
  size?.observe(canvas);
  const intersection = typeof IntersectionObserver === "function"
    ? new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      if (inView) schedule();
      else suspend();
    }) : null;
  // El halo desborda la caja. Se pausa según la caja, no según el halo.
  intersection?.observe(canvas.parentElement ?? canvas);
  document.addEventListener("visibilitychange", onVisibility);
  canvas.addEventListener("contextlost", fail);
  window.addEventListener("resize", resize);

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    stop();
    size?.disconnect();
    intersection?.disconnect();
    theme.disconnect();
    document.removeEventListener("visibilitychange", onVisibility);
    canvas.removeEventListener("contextlost", fail);
    window.removeEventListener("resize", resize);
    delete canvas.dataset.live;
    delete canvas.dataset.pose;
  }

  resize();

  return {
    setExpression(next) {
      if (destroyed || next === model.held) return;
      setHeld(model, next);
      // Se alcanza a pintar la sonrisa del logro sin posponer la redirección.
      if (next === "delight" && visible()) {
        settle(model);
        paint();
      }
      schedule();
    },
    greet() {
      if (visible()) greet(model);
    },
    nudge() {
      if (visible()) nudge(model);
    },
    press() {
      if (visible()) press(model);
    },
    release(bounce) {
      if (!destroyed) release(model, bounce);
    },
    destroy,
  };
}
