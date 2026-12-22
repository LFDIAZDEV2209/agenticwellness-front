import type { MetadataRoute } from "next";

/**
 * Manifest mínimo de identidad de Vita by Antares para el ERP. No convierte el
 * ERP en PWA instalable (`display: "browser"`, sin service worker nuevo): solo
 * aporta nombre, colores e iconos de marca a navegadores y accesos directos.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Vita by Antares · ERP",
    short_name: "Vita",
    description: "Vita by Antares · Agentic Wellness AI clinical administration panel",
    start_url: "/",
    display: "browser",
    background_color: "#f7f5fc",
    theme_color: "#30245e",
    icons: [
      {
        src: "/brand/perla-iris/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/brand/perla-iris/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/brand/perla-iris/maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
