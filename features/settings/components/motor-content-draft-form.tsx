"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/providers/i18n-provider";
import { motorContentLabels, readMotorBundle, stageMotorBundle, type MotorBundleKind, type MotorDraft } from "../services/motor-content-review-service";

const kinds = ["food-catalog", "exercise-catalog", "legal-notices"] as const;
const sections = { diet: "Nutrición", exercise: "Ejercicio", vitals: "Signos vitales" } as const;
const starter = { "food-catalog": { foods: {}, alternatives: {} }, "exercise-catalog": { exercises: {} } };

export function MotorContentDraftForm({ onCreated }: { onCreated: (draft: MotorDraft) => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<MotorBundleKind>("food-catalog");
  return <div className="space-y-3 rounded-lg border p-3">
    <Button type="button" variant="outline" aria-expanded={open} onClick={() => setOpen(value => !value)}>
      {t("Crear borrador de contenido")}
    </Button>
    {open && <>
      <label className="grid max-w-md gap-1 text-sm font-medium">{t("Tipo de contenido")}
        <select className="min-h-11 rounded-lg border border-input bg-background px-3" value={kind}
          onChange={event => setKind(event.target.value as MotorBundleKind)}>
          {kinds.map(value => <option key={value} value={value}>{t(motorContentLabels[value])}</option>)}
        </select>
      </label>
      <BundleFields key={kind} kind={kind} onCreated={draft => { onCreated(draft); setOpen(false); }} />
    </>}
  </div>;
}

function BundleFields({ kind, onCreated }: { kind: MotorBundleKind; onCreated: (draft: MotorDraft) => void }) {
  const t = useT();
  const [reference, setReference] = useState<Awaited<ReturnType<typeof readMotorBundle>> | "error">();
  const [reason, setReason] = useState("");
  const [section, setSection] = useState<keyof typeof sections>("diet");
  const [es, setEs] = useState("");
  const [en, setEn] = useState("");
  const [payload, setPayload] = useState(kind === "legal-notices" ? "" : JSON.stringify(starter[kind], null, 2));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const request = useRef<AbortController>(null);
  useEffect(() => {
    const controller = new AbortController();
    void readMotorBundle(kind, controller.signal).then(
      value => { if (!controller.signal.aborted) setReference(value); },
      () => { if (!controller.signal.aborted) setReference("error"); },
    );
    return () => { controller.abort(); request.current?.abort(); };
  }, [kind]);
  if (reference === undefined) return <p role="status">{t("Cargando revisiones de parámetros")}</p>;
  if (reference === "error") return <p role="alert">{t("No se pudo cargar la revisión base.")}</p>;

  async function save() {
    if (request.current || !reference || reference === "error" || !reason.trim()) return;
    setFailed(false);
    let data: unknown;
    try {
      data = kind === "legal-notices" ? { notices: { [section]: { es: es.trim(), en: en.trim() } } } : JSON.parse(payload);
    } catch {
      setFailed(true);
      return;
    }
    if (!data || typeof data !== "object" || Array.isArray(data)) { setFailed(true); return; }
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    try {
      const draft = await stageMotorBundle(kind, reference.version, reason.trim(), data, controller.signal);
      if (!controller.signal.aborted) onCreated(draft);
    } catch {
      if (!controller.signal.aborted) setFailed(true);
    } finally {
      if (!controller.signal.aborted) setBusy(false);
      request.current = null;
    }
  }
  return <form className="max-w-2xl space-y-3 text-sm" aria-busy={busy} onSubmit={event => { event.preventDefault(); void save(); }}>
    <label className="grid gap-1 font-medium">{t("Motivo del borrador")}
      <Input value={reason} maxLength={500} required onChange={event => setReason(event.target.value)} />
    </label>
    {kind === "legal-notices" ? <>
      <label className="grid gap-1 font-medium">{t("Pantalla del aviso")}
        <select value={section} className="min-h-11 rounded-lg border border-input bg-background px-3"
          onChange={event => setSection(event.target.value as keyof typeof sections)}>
          {Object.entries(sections).map(([key, title]) => <option key={key} value={key}>{t(title)}</option>)}
        </select>
      </label>
      <label className="grid gap-1 font-medium">{t("Aviso en español")}
        <Textarea required maxLength={2000} value={es} onChange={event => setEs(event.target.value)} />
      </label>
      <label className="grid gap-1 font-medium">{t("Aviso en inglés")}
        <Textarea required maxLength={2000} value={en} onChange={event => setEn(event.target.value)} />
      </label>
    </> : <label className="grid gap-1 font-medium">{t("Cambios del catálogo (JSON)")}
      <Textarea required maxLength={262144} rows={6} className="font-mono" value={payload}
        onChange={event => setPayload(event.target.value)} />
    </label>}
    <details className="rounded-md border p-2">
      <summary className="cursor-pointer font-medium">{t("Ver contenido base")} · {t("Versión {version}", { version: String(reference.version) })}</summary>
      <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap wrap-anywhere text-xs">{JSON.stringify(reference.content, null, 2)}</pre>
    </details>
    {failed && <p role="alert">{t("No se pudo guardar el borrador. Revisa los datos y la versión base.")}</p>}
    <Button type="submit" className="min-h-11" disabled={busy || !reason.trim() || kind === "legal-notices" && (!es.trim() || !en.trim())}>
      {t("Guardar borrador")}
    </Button>
  </form>;
}
