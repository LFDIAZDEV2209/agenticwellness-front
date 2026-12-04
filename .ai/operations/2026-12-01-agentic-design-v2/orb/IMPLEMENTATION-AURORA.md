# Orbe Aurora — implementación (perla-iris-2)

Fecha: 2026-12-04. Sustituye la perla con anillo por una esfera clara y
difuminada, con nubes lavanda/rosa/azul, ojos y parpadeo. Sin anillo.

## Alcance aplicado

| Superficie                 | Cambio                                                                                                                                                                 |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ERP (`coppaddresd-front`)  | `features/auth-common/components/login/brand-orb.tsx` y `app/login/presence.css`: capas `body` + `eyes-*`, sin `ring-*` ni brillo de anillo.                           |
| ERP iconos                 | `app/icon.svg`, `app/favicon.ico`, `app/apple-icon.png`, `public/brand/{icon-192,icon-512,maskable-512}.png` y `public/brand/agentic-wellness-symbol.svg` regenerados. |
| Web (`coppadresdWeb`)      | `AgentPresence` con capas y parpadeo; `BrandMark` inline redibujado; `logo-symbol.svg`, `favicon.svg` y `og-cover.jpg` nuevos.                                         |
| Móvil (`antares-paciente`) | `PerlaOrb` con 5 capas; `perla-orb.css` sin ondas/anillos; assets canónicos copiados.                                                                                  |
| Nativos                    | iOS `AppIcon-1024`, `LaunchBrand`, tres splashes; Android mipmaps, `app_brand_mark`, `splash.png`.                                                                     |

## Generación canónica

`coppaddresd-front/scripts/brand/scene.mjs` dibuja la orbe en Canvas 2D
(degradados + blur + grano) y produce:

- `hero-800/1400` (PNG y WebP) para el login y respaldos.
- `expressions/body.webp` + `eyes-{open,half,closed,gaze}.webp` (512 px).
- Iconos, favicons, manifest y evidencias vía `generate.mjs`.

`brand-assets.json` queda en versión `perla-iris-2`; el presupuesto de
expresiones es 90 KB (real: ~25 KB por capas).

## Verificación ejecutada

- `node --test scripts/brand/brand-assets.test.mjs` — 7/7.
- `corepack yarn build` (ERP) — OK.
- `npm run build` (web) y `npm run build` (móvil) — OK.
- `npm run test -- PerlaOrb.test.tsx VoiceOrb.test.tsx` — 9/9.
- Maestro (chromium): home de la web, sección del agente y login del ERP;
  orb visible con ojos y parpadeo; ERP: 1 parpadeo observado en 12 s.
- Capturas: `.tmp/orb-lab/{web-final-hero,web-final-agent,erp-final-login,web-mobile,erp-mobile}.png`.
