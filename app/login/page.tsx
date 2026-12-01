"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/providers/auth-provider";
import { getDemoCredentials } from "@/lib/api/auth-service";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Sparkles,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { LanguageToggle } from "@/components/ui/LanguageToggle";
import { SlideToConfirm } from "@/components/brand/slide-to-confirm";
import { BrandLockup } from "@/features/auth-common/components/login/brand-lockup";
import { LoginBrandPanel } from "@/features/auth-common/components/login/login-brand-panel";
import { useT } from "@/providers/i18n-provider";

/** Índice de la entrada escalonada (`aw-rise`, ver globals.css). */
const rise = (i: number) => ({ "--aw-i": i }) as React.CSSProperties;

/**
 * Banner de sesión expirada: se muestra cuando se llega al login con
 * `?expired=1` (cierre por inactividad o refresh token inválido).
 * Se aísla en Suspense porque useSearchParams requiere boundary en
 * prerender estático.
 */
function ExpiredBanner() {
  const searchParams = useSearchParams();
  const t = useT();

  if (searchParams.get("expired") !== "1") return null;

  return (
    <div
      role="alert"
      className="mt-6 flex items-center gap-2 rounded-xl bg-warning-soft px-3.5 py-3 text-[13px] text-warning-soft-foreground"
    >
      <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
      {t("Tu sesión expiró. Inicia sesión nuevamente para continuar.")}
    </div>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const { login, user, loading: sessionLoading } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const t = useT();

  // Si ya hay una sesión activa (restaurada por cookie al cargar), no tiene
  // sentido ver el login: redirige al dashboard.
  useEffect(() => {
    if (!sessionLoading && user) {
      router.replace("/dashboard");
    }
  }, [sessionLoading, user, router]);

  // Lógica de autenticación intacta: solo cambió el gatillo (slide o Enter).
  const doLogin = async () => {
    setError("");
    setSubmitting(true);

    const result = await login(email, password, remember);

    if (!result.success) {
      setError(result.error || t("Error inesperado. Intenta de nuevo."));
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await doLogin();
  };

  // Rellena los campos con las credenciales demo (solo en desarrollo).
  const fillDemo = (demoEmail: string, demoPassword: string) => {
    setEmail(demoEmail);
    setPassword(demoPassword);
    setError("");
  };

  return (
    <div className="aw-login grid min-h-dvh w-full grid-cols-1 overflow-x-hidden lg:grid-cols-[minmax(0,560px)_1fr]">
      {/* ─── Formulario ─── */}
      <main className="aw-login-canvas flex min-h-dvh flex-col px-5 py-6 sm:px-10 sm:py-8 lg:px-14">
        <div className="mx-auto flex w-full max-w-[400px] flex-1 flex-col">
          {/* Cabecera: marca e idioma en el mismo eje que el formulario */}
          <header
            className="aw-rise flex items-center justify-between gap-4"
            style={rise(0)}
          >
            <BrandLockup />
            <LanguageToggle className="flex items-center gap-2 rounded-full border border-aw-line bg-aw-surface px-3.5 py-2 text-sm font-medium text-aw-muted transition-colors hover:bg-aw-surface hover:text-aw-ink" />
          </header>

          <div className="flex flex-1 flex-col justify-center py-10 sm:py-12">
            <h1
              className="aw-rise font-heading text-[clamp(30px,4vw,38px)] leading-[1.08] tracking-tight text-balance"
              style={rise(1)}
            >
              <span className="block font-semibold text-aw-ink">
                {t("Inicia sesión")}
              </span>
              <span className="block font-semibold text-aw-violet">
                {t("en tu consola clínica")}
              </span>
            </h1>
            <p
              className="aw-rise mt-4 max-w-[40ch] text-[15px] leading-relaxed text-pretty text-aw-muted"
              style={rise(2)}
            >
              {t("Personas, programas y agentes de IA en un solo lugar.")}
            </p>

            {/* Sesión expirada (por inactividad o cookie corrupta) */}
            <Suspense fallback={null}>
              <ExpiredBanner />
            </Suspense>

            {/* Formulario */}
            <form
              onSubmit={handleSubmit}
              className="aw-rise mt-8 flex flex-col gap-5"
              style={rise(3)}
            >
              <div className="flex flex-col gap-2">
                <Label
                  htmlFor="email"
                  className="text-[13px] font-semibold text-aw-ink"
                >
                  {t("Correo electrónico")}
                </Label>
                <div className="relative">
                  <Mail
                    className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-aw-muted"
                    aria-hidden="true"
                  />
                  <Input
                    id="email"
                    type="email"
                    placeholder={t("nombre@clinica.com")}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="aw-field h-12 pr-3.5 pl-10 text-[15px] sm:h-12"
                    autoComplete="email"
                    disabled={submitting}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <Label
                  htmlFor="password"
                  className="text-[13px] font-semibold text-aw-ink"
                >
                  {t("Contraseña")}
                </Label>
                <div className="relative">
                  <KeyRound
                    className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-aw-muted"
                    aria-hidden="true"
                  />
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="aw-field h-12 pr-12 pl-10 text-[15px] sm:h-12"
                    autoComplete="current-password"
                    disabled={submitting}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute top-1/2 right-1.5 flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-aw-muted transition-colors hover:text-aw-violet focus-visible:outline-2 focus-visible:outline-aw-focus"
                    aria-label={
                      showPassword
                        ? t("Ocultar contraseña")
                        : t("Mostrar contraseña")
                    }
                  >
                    {showPassword ? (
                      <EyeOff className="size-4" aria-hidden="true" />
                    ) : (
                      <Eye className="size-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <label className="flex w-fit cursor-pointer items-center gap-2.5 pt-0.5">
                <Checkbox
                  checked={remember}
                  onCheckedChange={(v) => setRemember(v === true)}
                />
                <span className="text-[13.5px] text-aw-muted">
                  {t("Recordar sesión")}
                </span>
              </label>

              {error && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-xl bg-destructive-soft px-3.5 py-3 text-[13px] text-destructive"
                >
                  <AlertTriangle
                    className="size-4 shrink-0"
                    aria-hidden="true"
                  />
                  {error}
                </div>
              )}

              {/* Sin un botón submit el navegador bloquea el envío implícito con
                  Enter en formularios de varios campos. Este botón invisible y
                  fuera del orden de tabulación lo restablece; el control visible
                  sigue siendo el slider. */}
              <button
                type="submit"
                tabIndex={-1}
                aria-hidden="true"
                className="sr-only"
              >
                {t("Comencemos")}
              </button>

              {/* CTA: desliza para iniciar sesión (Enter también funciona) */}
              <SlideToConfirm
                label={t("Comencemos")}
                busyLabel={t("Verificando credenciales...")}
                busy={submitting}
                onConfirm={() => void doLogin()}
                className="mt-1"
              />
            </form>

            {/* Credenciales de demostración, solo en desarrollo */}
            {process.env.NODE_ENV === "development" && (
              <div className="mt-7 flex items-start gap-3 rounded-[var(--aw-radius)] border border-aw-line bg-aw-surface p-4">
                <Sparkles
                  className="mt-0.5 size-5 shrink-0 text-aw-violet"
                  aria-hidden="true"
                />
                <div className="flex min-w-0 flex-col gap-2">
                  <span className="text-[12px] font-semibold text-aw-ink">
                    {t("Credenciales de demostración")}
                  </span>
                  {getDemoCredentials().map((cred) => (
                    <button
                      key={cred.email}
                      type="button"
                      onClick={() => fillDemo(cred.email, cred.password)}
                      className="group flex cursor-pointer flex-wrap items-center gap-2 text-left text-[11.5px] text-aw-muted transition-colors hover:text-aw-violet"
                    >
                      <CheckCircle2
                        className="size-3 text-aw-violet"
                        aria-hidden="true"
                      />
                      <span className="font-mono">{cred.email}</span>
                      <span className="text-aw-muted/60">·</span>
                      <span className="font-mono">{cred.password}</span>
                      <span className="ml-auto rounded bg-muted px-1.5 py-0.5 text-[11px]">
                        {cred.role}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Pie: dato verificable sobre el transporte, sin exagerar (D4) */}
          <footer
            className="aw-rise flex items-center gap-2 text-[12.5px] text-aw-muted"
            style={rise(4)}
          >
            <Lock className="size-3.5 shrink-0" aria-hidden="true" />
            {t("Conexión cifrada (TLS)")}
          </footer>
        </div>
      </main>

      {/* ─── Panel de marca (solo desktop) ─── */}
      <LoginBrandPanel />
    </div>
  );
}
