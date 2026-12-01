"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { LockKeyhole } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/lib/api/http";
import { useI18n, useT } from "@/providers/i18n-provider";
import { createMotorFollowUp, readMotorFollowUps, type FollowUpKind } from "../services/motor-timeline-service";

const denied = (error: unknown) => error instanceof ApiError && [401, 403, 404].includes(error.status);
const selectClass = "min-h-11 min-w-0 rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring";

export function MotorFollowUps({ patientId, mayWrite }: { patientId: string; mayWrite: boolean }) {
  const t = useT();
  const { lang } = useI18n();
  const [query, setQuery] = useState({ page: 1 });
  const [result, setResult] = useState<{
    query: typeof query; data?: Awaited<ReturnType<typeof readMotorFollowUps>>; denied?: boolean;
  }>();
  const [announcement, setAnnouncement] = useState("");
  const current = result?.query === query ? result : undefined;
  const data = current?.data;
  const labels = { note: t("Nota interna"), contact: t("Contacto"), adherence: t("Adherencia"), progress: t("Evolución") };
  const channels = { phone: t("Llamada"), message: t("Mensaje"), "in-person": t("Presencial") };
  const outcomes = { reached: t("Contactada"), "no-answer": t("Sin respuesta") };
  const dates = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

  useEffect(() => {
    const request = new AbortController();
    readMotorFollowUps(patientId, query.page, request.signal).then(
      data => { if (!request.signal.aborted) setResult({ query, data }); },
      error => { if (!request.signal.aborted) setResult({ query, denied: denied(error) }); },
    );
    return () => request.abort();
  }, [patientId, query]);

  if (current?.denied) return null;
  return <section aria-labelledby="motor-follow-ups-title" className="grid min-w-0 gap-4 rounded-xl border bg-card p-4 sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="grid gap-1">
        <h2 id="motor-follow-ups-title" className="flex items-center gap-2 font-medium"><LockKeyhole className="size-4" aria-hidden="true" />{t("Seguimiento interno")}</h2>
        <p className="text-sm text-muted-foreground">{t("Solo para el equipo autorizado. No se incluye en el CSV.")}</p>
      </div>
      {mayWrite && current?.data && <FollowUpDialog patientId={patientId} onSaved={() => {
        setAnnouncement(t("Seguimiento guardado"));
        setQuery({ page: 1 });
      }} />}
    </div>
    <p role="status" className="sr-only">{announcement}</p>
    {!current ? <div role="status"><span className="sr-only">{t("Cargando seguimiento")}</span><Skeleton className="h-20" /></div>
      : !data ? <div role="alert" className="grid justify-items-start gap-2">
        <p>{t("No se pudo cargar el seguimiento.")}</p>
        <Button variant="outline" onClick={() => setQuery({ ...query })}>{t("Reintentar")}</Button>
      </div> : <>
        {data.items.length === 0 ? <p className="text-sm text-muted-foreground">{t("No hay seguimientos registrados.")}</p>
          : <ol className="divide-y border-t">{data.items.map(item => <li key={item.id} className="grid gap-1 py-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-sm font-medium">{labels[item.kind]}</h3>
              <time className="text-xs text-muted-foreground" dateTime={item.createdAt}>{dates.format(new Date(item.createdAt))} UTC</time>
            </div>
            {item.channel && item.outcome && <p className="text-xs text-muted-foreground">
              {channels[item.channel as keyof typeof channels]} · {outcomes[item.outcome as keyof typeof outcomes]}
            </p>}
            <p className="whitespace-pre-wrap break-words text-sm">{item.text}</p>
          </li>)}</ol>}
        {(data.page > 1 || data.hasNext) && <nav aria-label={t("Paginación del seguimiento")} className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={data.page <= 1} onClick={() => setQuery({ page: data.page - 1 })}>{t("Página anterior")}</Button>
          <Button variant="outline" disabled={!data.hasNext} onClick={() => setQuery({ page: data.page + 1 })}>{t("Página siguiente")}</Button>
        </nav>}
      </>}
  </section>;
}

function FollowUpDialog({ patientId, onSaved }: { patientId: string; onSaved: () => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [kind, setKind] = useState<FollowUpKind>("note");
  const [text, setText] = useState("");
  const [channel, setChannel] = useState("");
  const [outcome, setOutcome] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<"denied" | "conflict" | "retry">();
  const key = useRef("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  function openChanged(next: boolean) {
    if (saving) return;
    if (!next && (text.trim() || kind !== "note" || channel || outcome)) {
      setDiscard(true);
      return;
    }
    setDiscard(false);
    if (next) {
      key.current = crypto.randomUUID();
      setKind("note");
      setText("");
      setChannel("");
      setOutcome("");
      setError(undefined);
    }
    setOpen(next);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (request.current || discard || !text.trim() || kind === "contact" && (!channel || !outcome)) return;
    const abort = new AbortController();
    request.current = abort;
    setSaving(true);
    setError(undefined);
    try {
      await createMotorFollowUp(patientId, { kind, text: text.trim(), ...(kind === "contact" && { channel, outcome }) }, key.current, abort.signal);
      if (abort.signal.aborted) return;
      setOpen(false);
      onSaved();
    } catch (cause) {
      if (!abort.signal.aborted) setError(denied(cause) ? "denied"
        : cause instanceof ApiError && cause.status === 409 ? "conflict" : "retry");
    } finally {
      request.current = null;
      if (!abort.signal.aborted) setSaving(false);
    }
  }

  return <Dialog open={open} onOpenChange={openChanged}>
    <DialogTrigger render={<Button variant="outline" className="min-h-11" />}>{t("Agregar seguimiento")}</DialogTrigger>
    <DialogContent size="sm" showCloseButton={false}>
      <DialogHeader>
        <DialogTitle>{t("Agregar seguimiento")}</DialogTitle>
        <DialogDescription>{t("Interna. No es visible para la persona en la app ni se incluye en el CSV.")}</DialogDescription>
      </DialogHeader>
      {discard ? <div className="grid gap-3">
        <p role="alert">{t("¿Descartar el registro?")}</p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => setDiscard(false)}>{t("Seguir editando")}</Button>
          <Button variant="destructive" onClick={() => { setDiscard(false); setOpen(false); }}>{t("Descartar")}</Button>
        </div>
      </div> : <form onSubmit={save} className="grid gap-4" aria-busy={saving}>
        <label className="grid gap-1 font-medium">{t("Tipo de seguimiento")}
          <select className={selectClass} value={kind} disabled={saving} onChange={e => setKind(e.target.value as FollowUpKind)}>
            <option value="note">{t("Nota interna")}</option>
            <option value="contact">{t("Contacto")}</option>
            <option value="adherence">{t("Adherencia")}</option>
            <option value="progress">{t("Evolución")}</option>
          </select>
        </label>
        {kind === "contact" && <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 font-medium">{t("Canal")}
            <select className={selectClass} required disabled={saving} value={channel} onChange={e => setChannel(e.target.value)}>
              <option value="">{t("Selecciona un canal")}</option>
              <option value="phone">{t("Llamada")}</option>
              <option value="message">{t("Mensaje")}</option>
              <option value="in-person">{t("Presencial")}</option>
            </select>
          </label>
          <label className="grid gap-1 font-medium">{t("Resultado")}
            <select className={selectClass} required disabled={saving} value={outcome} onChange={e => setOutcome(e.target.value)}>
              <option value="">{t("Selecciona un resultado")}</option>
              <option value="reached">{t("Contactada")}</option>
              <option value="no-answer">{t("Sin respuesta")}</option>
            </select>
          </label>
        </div>}
        <label className="grid gap-1 font-medium">{t("Nota")}
          <Textarea rows={4} maxLength={2000} required disabled={saving} value={text} onChange={e => setText(e.target.value)} />
        </label>
        {error && <p role="alert" className="text-sm text-destructive">{error === "denied"
          ? t("Ya no tienes acceso para guardar este seguimiento.") : error === "conflict"
            ? t("Este seguimiento pudo haberse guardado. Revisa el historial antes de crear otro.")
            : t("No se pudo guardar el seguimiento. Tus datos siguen en el formulario.")}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" disabled={saving} onClick={() => openChanged(false)}>{t("Cancelar")}</Button>
          <Button type="submit" disabled={saving || !text.trim() || error === "denied" || error === "conflict"}>
            {saving ? t("Guardando…") : t("Guardar seguimiento")}
          </Button>
        </div>
      </form>}
    </DialogContent>
  </Dialog>;
}
