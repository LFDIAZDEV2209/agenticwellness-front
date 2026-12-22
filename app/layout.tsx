import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { cookies } from "next/headers";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/providers/theme-provider";
import { AuthProvider } from "@/providers/auth-provider";
import { AccentProvider } from "@/providers/accent-provider";
import { I18nProvider } from "@/providers/i18n-provider";
import { ChartPaints } from "@/components/brand/chart-paints";
import {
  ACCENT_COLORS,
  ACCENT_STORAGE_KEY,
  DEFAULT_ACCENT,
  LEGACY_DEFAULT_ACCENTS,
  PRIMARY_FOREGROUND_DARK,
  PRIMARY_FOREGROUND_LIGHT,
} from "@/lib/config/accent-colors";
import "./globals.css";

/* Tipografía del ERP de Vita by Antares: Plus Jakarta Sans para display/headings, Inter
   para UI/cuerpo (mejor legibilidad en tablas y densidad de datos), Geist Mono
   intacto para código y cifras monoespaciadas. */
const plusJakarta = localFont({
  src: "./fonts/plus-jakarta-sans.woff2",
  variable: "--font-plus-jakarta",
  weight: "200 800",
  style: "normal",
});

const inter = localFont({
  src: "./fonts/inter.woff2",
  variable: "--font-inter",
  weight: "100 900",
  style: "normal",
});

const geistMono = localFont({
  src: "./fonts/geist-mono.woff2",
  variable: "--font-geist-mono",
  weight: "100 900",
  style: "normal",
});

/* Tipografía IBM Plex (Carbon). Se cargan aquí pero SOLO se aplican dentro
   de app/(dashboard)/health-tests (ver ese layout), para evaluar el look
   del módulo sin afectar al resto del ERP. */
const plexSans = localFont({
  src: [
    { path: "./fonts/ibm-plex-sans.woff2", weight: "400" },
    { path: "./fonts/ibm-plex-sans.woff2", weight: "500" },
    { path: "./fonts/ibm-plex-sans.woff2", weight: "600" },
    { path: "./fonts/ibm-plex-sans.woff2", weight: "700" },
  ],
  variable: "--font-plex",
  style: "normal",
});

const plexMono = localFont({
  src: [
    { path: "./fonts/ibm-plex-mono-400.woff2", weight: "400" },
    { path: "./fonts/ibm-plex-mono-500.woff2", weight: "500" },
    { path: "./fonts/ibm-plex-mono-600.woff2", weight: "600" },
  ],
  variable: "--font-plex-mono",
  style: "normal",
});

async function getRequestLanguage() {
  const cookieStore = await cookies();
  return cookieStore.get("copp_lang")?.value === "en" ? "en" : "es";
}

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getRequestLanguage();
  // Lockup: nombre «Vita by Antares» (sin traducir) + descriptor; D3: «IA» en
  // español y «AI» en inglés.
  const brand = "Vita by Antares";
  const descriptor = lang === "en" ? "Agentic Wellness AI" : "Agentic Wellness IA";
  return {
    title: { default: `${brand} | ${descriptor}`, template: `%s · ${brand}` },
    applicationName: brand,
    description:
      lang === "en"
        ? `Clinical administration panel for ${brand} · ${descriptor}`
        : `Panel de administración clínica de ${brand} · ${descriptor}`,
    // ERP privado: nunca indexable. Los iconos salen de las convenciones de
    // archivo (favicon.ico, icon.png, apple-icon.png: Bubble Buddy) y de manifest.ts.
    robots: { index: false, follow: false },
  };
}

export const viewport: Viewport = {
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f5fc" },
    { media: "(prefers-color-scheme: dark)", color: "#141021" },
  ],
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const lang = await getRequestLanguage();

  return (
    <html
      lang={lang}
      className={`${plusJakarta.variable} ${inter.variable} ${geistMono.variable} ${plexSans.variable} ${plexMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      {/* suppressHydrationWarning: extensiones del navegador inyectan
          atributos ajenos (bis_skin_checked, __processed_*) en html/body
          antes de la hidratación; el markup de la app es consistente. */}
      <body
        className="min-h-full flex flex-col font-sans"
        suppressHydrationWarning
      >
        {/* Guard global de hidratación. Script INLINE PLANO (no next/script):
          se serializa tal cual en el HTML y se ejecuta SÍNCRONO durante el
          parseo, ANTES de que React hidrate. Algunas extensiones del navegador
          marcan elementos del DOM (bis_skin_checked, __processed_*) en rondas
          durante el parseo, provocando falsos mismatches de hidratación en
          cualquier ruta (incluidos divs internos de Next.js). El observer
          limpia esas marcas hasta el evento `load` (la hidratación ya ocurrió
          antes). El circuit-breaker global evita un ping-pong infinito en el
          caso teórico de una extensión que re-marca en respuesta a cada
          remoción. También silencia rechazos de promesas de extensiones
          (chrome-extension://) que ensucian la consola en desarrollo. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function () {
  var PATTERN = /^(bis_skin_checked|__processed_[a-f0-9-]{8,}__)$/;
  var removals = 0;
  var windowStart = Date.now();
  var observer = null;
  var LIMIT_PER_SEC = 1000;

  function clean(root) {
    if (!root || !root.attributes) return;
    var attrs = root.attributes;
    for (var i = attrs.length - 1; i >= 0; i--) {
      var name = attrs[i].name;
      if (PATTERN.test(name)) {
        var now = Date.now();
        if (now - windowStart > 1000) { removals = 0; windowStart = now; }
        if (++removals > LIMIT_PER_SEC) return;
        root.removeAttribute(name);
      }
    }
  }

  clean(document.documentElement);
  clean(document.head);
  if (document.body) clean(document.body);

  if ("MutationObserver" in window) {
    observer = new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        var m = mutations[i];
        if (m.type === "childList") {
          for (var j = 0; j < m.addedNodes.length; j++) {
            if (m.addedNodes[j].nodeType === 1) clean(m.addedNodes[j]);
          }
        } else if (m.type === "attributes" && m.attributeName && PATTERN.test(m.attributeName)) {
          clean(m.target);
        }
      }
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
    });
  }
  window.addEventListener("load", function () {
    if (observer) observer.disconnect();
  }, { once: true });

  window.addEventListener("unhandledrejection", function (e) {
    try {
      var stack = e && e.reason && e.reason.stack;
      if (typeof stack === "string" && stack.indexOf("chrome-extension://") !== -1) {
        e.preventDefault();
      }
    } catch (err) {}
  });
})();`,
          }}
        />
        {/* Tema y acento antes de hidratar: evitan el destello claro al recargar
            una sesión oscura. Sus providers mantienen la selección en runtime. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function () {
  try {
    document.documentElement.classList.toggle("dark", localStorage.getItem("copp-theme") === "dark");
    var v = localStorage.getItem(${JSON.stringify(ACCENT_STORAGE_KEY)});
    if (v && /^#[0-9a-fA-F]{6}$/.test(v)) {
      v = v.toUpperCase();
      if (${JSON.stringify([DEFAULT_ACCENT, ...LEGACY_DEFAULT_ACCENTS])}.includes(v)) return;
      var root = document.documentElement;
      root.setAttribute("data-custom-accent", "");
      var s = root.style;
      s.setProperty("--accent-color", v);
      s.setProperty("--accent-action-foreground", ${JSON.stringify(ACCENT_COLORS.filter((color) => color.foreground === "dark").map((color) => color.hex))}.includes(v) ? ${JSON.stringify(PRIMARY_FOREGROUND_DARK)} : ${JSON.stringify(PRIMARY_FOREGROUND_LIGHT)});
    }
  } catch (e) {}
})();`,
          }}
        />
        <ChartPaints />
        <ThemeProvider>
          <AuthProvider>
            <AccentProvider>
              <I18nProvider initialLang={lang}>
                <TooltipProvider>{children}</TooltipProvider>
              </I18nProvider>
            </AccentProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
