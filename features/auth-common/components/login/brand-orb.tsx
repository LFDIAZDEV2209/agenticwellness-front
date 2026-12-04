"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const assets = "/brand/perla-iris";
const names = [
  "body",
  "eyes-open",
  "eyes-half",
  "eyes-closed",
  "eyes-gaze",
] as const;
const preference = "(prefers-reduced-motion: no-preference)";

function subscribe(listener: () => void) {
  const media = matchMedia(preference);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}

function ExpressionLayers({ onFailure }: { onFailure: () => void }) {
  const loaded = useRef(new Set<string>());
  const [ready, setReady] = useState(false);
  return (
    <div className="presence-layers" data-ready={ready || undefined}>
      {names.map((name) => (
        /* eslint-disable-next-line @next/next/no-img-element -- Capas canónicas ya comprimidas y en el mismo encuadre. */
        <img
          key={name}
          data-layer={name}
          src={`${assets}/expressions/${name}.webp`}
          alt=""
          width={512}
          height={512}
          loading="lazy"
          decoding="async"
          fetchPriority="low"
          onLoad={() => {
            loaded.current.add(name);
            if (loaded.current.size === names.length) setReady(true);
          }}
          onError={onFailure}
        />
      ))}
    </div>
  );
}

export function BrandOrb() {
  const stage = useRef<HTMLDivElement>(null);
  const [baseLoaded, setBaseLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const animate = useSyncExternalStore(
    subscribe,
    () => matchMedia(preference).matches,
    () => false,
  );

  useEffect(() => {
    const orb = stage.current;
    const scene = orb?.closest(".presence-login");
    if (!animate || !baseLoaded || failed || !orb || !scene) return;

    let next: ReturnType<typeof setTimeout>;
    let end: ReturnType<typeof setTimeout>;
    const blink = () => {
      next = setTimeout(
        () => {
          orb.setAttribute("data-blink", "");
          end = setTimeout(() => {
            orb.removeAttribute("data-blink");
            blink();
          }, 150);
        },
        2600 + Math.random() * 1600,
      );
    };
    blink();

    const fine = matchMedia("(hover: hover) and (pointer: fine)");
    const reset = () => {
      orb.style.removeProperty("--orb-x");
      orb.style.removeProperty("--orb-y");
    };
    const move = (event: Event) => {
      if (
        !fine.matches ||
        !(event instanceof PointerEvent) ||
        event.pointerType !== "mouse"
      )
        return;
      const { left, top, width, height } = scene.getBoundingClientRect();
      orb.style.setProperty(
        "--orb-x",
        `${((event.clientX - left) / width) * 2 - 1}`,
      );
      orb.style.setProperty(
        "--orb-y",
        `${((event.clientY - top) / height) * 2 - 1}`,
      );
    };
    scene.addEventListener("pointermove", move, { passive: true });
    scene.addEventListener("pointerleave", reset);
    fine.addEventListener("change", reset);
    return () => {
      clearTimeout(next);
      clearTimeout(end);
      orb.removeAttribute("data-blink");
      reset();
      fine.removeEventListener("change", reset);
      scene.removeEventListener("pointermove", move);
      scene.removeEventListener("pointerleave", reset);
    };
  }, [animate, baseLoaded, failed]);

  return (
    <div
      ref={stage}
      className="presence-orb"
      data-expression-fallback={failed || undefined}
      aria-hidden="true"
    >
      <span className="presence-orb-shadow" />
      <div className="presence-orb-frame">
        <picture className="presence-orb-base">
          <source
            type="image/webp"
            srcSet={`${assets}/hero-800.webp 800w, ${assets}/hero-1400.webp 1400w`}
            sizes="(min-width: 1024px) min(46vw, 640px), 232px"
          />
          <source
            type="image/png"
            srcSet={`${assets}/hero-800.png 800w, ${assets}/hero-1400.png 1400w`}
            sizes="(min-width: 1024px) min(46vw, 640px), 232px"
          />
          <img
            src={`${assets}/hero-800.png`}
            width={800}
            height={800}
            alt=""
            fetchPriority="high"
            ref={(image) => {
              if (image?.complete && image.naturalWidth) setBaseLoaded(true);
            }}
            onLoad={() => setBaseLoaded(true)}
          />
        </picture>
        {animate && baseLoaded && !failed && (
          <ExpressionLayers onFailure={() => setFailed(true)} />
        )}
      </div>
    </div>
  );
}
