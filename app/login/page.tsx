"use client";

import { Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, ArrowRight, Eye, EyeOff, Lock, Mail, Sparkles } from "lucide-react";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/providers/i18n-provider";
import { getDemoCredentials } from "@/lib/api/auth-service";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LanguageToggle } from "@/components/ui/LanguageToggle";
import { BrandLockup } from "@/features/auth-common/components/login/brand-lockup";
import { LoginBrandPanel } from "@/features/auth-common/components/login/login-brand-panel";
import type { VitaPearlHandle } from "@/components/brand/vita-pearl/vita-pearl";
import "./presence.css";

const fallbackError = "Error inesperado. Intenta de nuevo.";

function ExpiredBanner() {
  const searchParams = useSearchParams();
  const t = useT();
  if (searchParams.get("expired") !== "1") return null;
  return (
    <p role="alert" className="presence-notice bg-warning-soft text-warning-soft-foreground">
      <AlertTriangle aria-hidden="true" />
      {t("Tu sesión expiró. Inicia sesión nuevamente para continuar.")}
    </p>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const { login, user, loading: sessionLoading } = useAuth();
  const t = useT();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [succeeded, setSucceeded] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const inFlight = useRef(false);
  const pearl = useRef<VitaPearlHandle>(null);
  const expression = succeeded ? "delight" : submitting ? "thinking" : editing ? "listening" : error ? "caring" : "idle";

  const reactToTyping = () => {
    setEditing(true);
    pearl.current?.nudge();
  };

  useEffect(() => {
    if (!sessionLoading && user) router.replace("/dashboard");
  }, [sessionLoading, user, router]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setError("");
    setSubmitting(true);

    try {
      const result = await login(email, password, remember);
      if (result.success) {
        setSucceeded(true);
        return;
      }
      setError(result.error || fallbackError);
    } catch {
      setError(fallbackError);
    }
    inFlight.current = false;
    setEditing(false);
    setSubmitting(false);
  };

  return (
    <div className="presence-login" data-state={succeeded ? "success" : submitting ? "busy" : error ? "error" : "idle"}>
      <header className="presence-header">
        <BrandLockup />
        <LanguageToggle className="presence-language" includeLocaleInName />
      </header>

      <main className="presence-layout">
        <LoginBrandPanel expression={expression} pearlRef={pearl} />

        <section className="presence-card-shell" aria-labelledby="login-heading">
          <div className="presence-card">
            <h1 id="login-heading" className="font-heading">{t("Inicia sesión")}</h1>
            <p className="presence-intro">{t("Personas, programas y agentes de IA en un solo lugar.")}</p>
            <Suspense fallback={null}>
              <ExpiredBanner />
            </Suspense>

            <form method="post" onSubmit={handleSubmit} className="presence-form" aria-busy={submitting}>
              <div className="presence-field">
                <Label htmlFor="email">{t("Correo electrónico")}</Label>
                <div className="presence-control">
                  <Mail className="presence-field-icon" aria-hidden="true" />
                  <Input id="email" name="email" type="email" autoComplete="username"
                    placeholder={t("nombre@clinica.com")} value={email}
                    onFocus={() => setEditing(true)} onBlur={() => setEditing(false)}
                    onChange={(event) => { setEmail(event.target.value); reactToTyping(); }} readOnly={submitting} />
                </div>
              </div>

              <div className="presence-field">
                <Label htmlFor="password">{t("Contraseña")}</Label>
                <div className="presence-control">
                  <Lock className="presence-field-icon" aria-hidden="true" />
                  <Input id="password" name="password" type={showPassword ? "text" : "password"}
                    autoComplete="current-password" placeholder="••••••••" value={password}
                    onFocus={() => setEditing(true)} onBlur={() => setEditing(false)}
                    onChange={(event) => { setPassword(event.target.value); reactToTyping(); }} readOnly={submitting} />
                  <button type="button" className="presence-password-toggle" onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? t("Ocultar contraseña") : t("Mostrar contraseña")}>
                    {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                  </button>
                </div>
              </div>

              <label className="presence-remember">
                <Checkbox
                  aria-labelledby="remember-session-label"
                  checked={remember}
                  onCheckedChange={(value) => setRemember(value === true)}
                  disabled={submitting}
                />
                <span id="remember-session-label">{t("Recordar sesión")}</span>
              </label>

              <Button type="submit" className="presence-submit" disabled={submitting}>
                <span>{submitting ? t("Verificando credenciales...") : t("Comencemos")}</span>
                <span className="presence-submit-icon" aria-hidden="true"><ArrowRight /></span>
              </Button>
            </form>

            <span className="sr-only" role="status">
              {submitting && !succeeded ? t("Verificando credenciales...") : ""}
            </span>
            {error && (
              <p role="alert" className="presence-notice bg-destructive-soft text-destructive-soft-foreground">
                <AlertTriangle aria-hidden="true" />
                {t(error)}
              </p>
            )}

            <footer className="presence-footer">
              <Lock aria-hidden="true" />
              {t("Conexión cifrada (TLS)")}
            </footer>

            {process.env.NODE_ENV === "development" && (
              <div className="presence-demo">
                <Sparkles aria-hidden="true" />
                <div>
                  <p>{t("Credenciales de demostración")}</p>
                  {getDemoCredentials().map((demo) => (
                    <button key={demo.email} type="button" disabled={submitting} onClick={() => {
                      setEmail(demo.email);
                      setPassword(demo.password);
                      setError("");
                    }}>
                      <span className="font-mono">{demo.email}</span>
                      <span className="font-mono">{demo.password}</span>
                      <span>{t("Administrador")}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
