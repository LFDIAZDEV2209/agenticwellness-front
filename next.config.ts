import path from "path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // El indicador N de Next dev se superpone a controles móviles durante QA.
  devIndicators: false,
  output: "standalone",

  // El root de Turbopack es este repo. Sin esto, Next autodetecta lockfiles
  // sueltos en carpetas superiores (fuera del repo) y emite un warning.
  turbopack: {
    root: path.join(__dirname),
  },

  async redirects() {
    return [
      { source: "/program/today", destination: "/program/dashboard?view=hoy", permanent: false },
      { source: "/program/activity-log", destination: "/program/dashboard?view=bitacora", permanent: false },
      { source: "/program/cofres", destination: "/program/adherencia?view=cofres", permanent: false },
      { source: "/program/xp-rules", destination: "/program/adherencia?view=reglas-xp", permanent: false },
      { source: "/program/templates", destination: "/program/gestion?view=plantillas", permanent: false },
      { source: "/program/enrollments", destination: "/program/gestion?view=perfil-360", permanent: false },
      { source: "/program/enrollments/:id", destination: "/program/gestion?view=perfil-360&patient=:id", permanent: false },
      { source: "/program/content", destination: "/program/gestion?view=contenido", permanent: false },
      { source: "/program/scores", destination: "/program/gestion?view=perfil-360", permanent: false },
      { source: "/program/weaknesses", destination: "/program/clinica?view=debilidades", permanent: false },
      { source: "/program/adaptations", destination: "/program/clinica?view=adaptaciones", permanent: false },
      { source: "/program/interventions", destination: "/program/clinica?view=intervenciones", permanent: false },
      { source: "/program/patients/:id", destination: "/program/gestion?view=perfil-360&patient=:id", permanent: false },

      // ── F1: people-area redirects ──────────────────────────────────
      { source: "/professionals/new", destination: "/people/new", permanent: true },
      { source: "/professionals/importar", destination: "/employees/importar", permanent: true },
      { source: "/professionals/:id", destination: "/employees/:id", permanent: true },
      { source: "/professionals", destination: "/employees", permanent: true },
      { source: "/employees/new", destination: "/people/new", permanent: true },
      { source: "/patients/new", destination: "/people/new?mode=patient", permanent: true },
      { source: "/users/nuevo", destination: "/people/new", permanent: true },
      { source: "/employees/importar", destination: "/people/importar", permanent: true },
      { source: "/patients/importar", destination: "/people/importar", permanent: true },
      { source: "/users/importar", destination: "/people/importar", permanent: true },
    ];
  },

  // Almacenamiento de la comunidad (portadas, logos, media): el ERP en dev
  // reenvía /storage al gateway (única entrada pública), igual que /api.
  async rewrites() {
    const storageTarget = process.env.NEXT_PUBLIC_GATEWAY_URL ?? "http://localhost:5080";
    return [
      ...(process.env.NODE_ENV === "development"
        ? [{ source: "/api/:path*", destination: `${storageTarget}/api/:path*` }]
        : []),
      { source: "/storage/:path*", destination: `${storageTarget}/storage/:path*` },
    ];
  },
};

export default nextConfig;
