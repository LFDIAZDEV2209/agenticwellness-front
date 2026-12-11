"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { CheckCircle2, Info, ReceiptText, RefreshCw, X } from "lucide-react";
import { SectionHeader } from "@/components/layout/section-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useI18n, useT } from "@/providers/i18n-provider";
import { useSubscriptions } from "../hooks/use-subscriptions";
import { takeDeletedSubscription } from "../lib/delete-eligibility";
import { formatAmount, formatUtcDay, planLabel, statusLabel, supportReferenceOf } from "../lib/format";
import { SUBSCRIPTION_STATUSES, type SubscriptionItem, type SubscriptionStatus } from "../types";
import { EmailStatusText, ModeBadge, StatusBadge } from "./subscription-badges";

const selectClass =
  "h-9 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";
const emptyDraft = { q: "", status: "", from: "", to: "" };

export function SubscriptionsSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="space-y-3 rounded-2xl border border-border bg-card p-5">
      <span className="sr-only">{label}</span>
      {Array.from({ length: 5 }, (_, index) => (
        <Skeleton key={index} className="h-11 w-full" />
      ))}
    </div>
  );
}

/** Clave de lectura: qué significa cada distintivo, sin prometer más de lo registrado. */
export function SubscriptionsReadingKey() {
  const t = useT();
  return (
    <aside
      aria-label={t("Cómo leer esta vista")}
      className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 text-[13px] leading-5 sm:flex-row sm:items-start sm:gap-6"
    >
      <p className="flex min-w-0 flex-1 flex-col gap-1.5">
        <ModeBadge mode="simulated" />
        <span className="text-muted-foreground">
          {t("Checkout de prueba: no hubo cobro ni proveedor de pago.")}
        </span>
      </p>
      <p className="flex min-w-0 flex-1 flex-col gap-1.5">
        <ModeBadge mode="live" />
        <span className="text-muted-foreground">
          {t("Consulta el historial para ver si hubo un cobro.")}
        </span>
      </p>
      <p className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <Info aria-hidden="true" className="size-3.5 text-info" />
          {t("Correo de acceso")}
        </span>
        <span className="text-muted-foreground">
          {t("SMTP aceptado indica que el relay recibió el mensaje, no que llegó a la bandeja.")}
        </span>
      </p>
    </aside>
  );
}

function Period({ item }: { item: SubscriptionItem }) {
  const { lang } = useI18n();
  return (
    <span className="tabular-nums">
      {formatUtcDay(item.confirmedAt, lang)}
      <span aria-hidden="true" className="px-1 text-muted-foreground">→</span>
      <span className="sr-only"> – </span>
      {formatUtcDay(item.expiresAt, lang)}
      <span className="ml-1 text-[11px] font-semibold text-muted-foreground">UTC</span>
    </span>
  );
}

function ReferenceLink({ item }: { item: SubscriptionItem }) {
  const t = useT();
  return (
    <Link
      href={`/subscriptions/${encodeURIComponent(item.paymentId)}`}
      className="font-mono text-[11.5px] leading-5 font-medium break-all text-primary underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
    >
      {supportReferenceOf(item) ?? t("Sin referencia de soporte registrada")}
    </Link>
  );
}

/**
 * Aviso tras eliminar una suscripción simulada: se lee una sola vez del registro que deja la
 * eliminación confirmada (nunca de la URL). La región viva existe vacía desde el montaje y recibe el foco:
 * la acción que el operador usó ya no existe y el aviso se anuncia de forma fiable.
 */
function DeletedNotice() {
  const t = useT();
  const [notice, setNotice] = useState<{ reference: string | null } | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const deleted = takeDeletedSubscription();
    if (!deleted) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- aviso de un solo uso tras eliminar, intencional
    setNotice(deleted);
  }, []);

  useEffect(() => {
    if (notice) ref.current?.focus();
  }, [notice]);

  return (
    // Vacía no ocupa espacio (compensa el gap) pero sigue en el árbol de accesibilidad.
    <div ref={ref} role="status" tabIndex={-1} className="-mb-5 outline-none has-[>div]:mb-0">
      {notice && (
        <div className="flex items-start gap-3 rounded-2xl border border-success/30 bg-success-soft p-4 text-success-soft-foreground">
          <CheckCircle2 aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm">
            <p className="font-semibold [overflow-wrap:anywhere]">
              {notice.reference
                ? t("Se eliminó la suscripción simulada {reference}.", { reference: notice.reference })
                : t("Se eliminó la suscripción simulada.")}
            </p>
            <p>{t("Ya no aparece en esta lista. Ninguna cuenta de usuario se modificó.")}</p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t("Cerrar aviso")}
            onClick={() => setNotice(null)}
            className="text-current hover:bg-success/10"
          >
            <X aria-hidden="true" />
          </Button>
        </div>
      )}
    </div>
  );
}

export function SubscriptionsList() {
  const t = useT();
  const { lang } = useI18n();
  const { result, loading, error, pageSize, setFilters, setPage, setPageSize, retry } = useSubscriptions();
  const [draft, setDraft] = useState(emptyDraft);
  const invalidDates = Boolean(draft.from && draft.to && draft.from > draft.to);

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (invalidDates) return;
    // Auth interpreta `from`/`to` como días UTC completos e inclusivos: se envían tal cual.
    setFilters({
      q: draft.q.trim() || undefined,
      status: (draft.status || undefined) as SubscriptionStatus | undefined,
      from: draft.from || undefined,
      to: draft.to || undefined,
    });
  }

  function clearFilters() {
    setDraft(emptyDraft);
    setFilters({});
  }

  const totalPages = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1;

  return (
    <>
      <DeletedNotice />
      <SubscriptionsReadingKey />

      <section aria-label={t("Filtros de suscripciones")} className="rounded-2xl border border-border bg-card p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold">{t("Filtros")}</h2>
          <Button variant="outline" size="sm" onClick={retry} disabled={loading}>
            <RefreshCw data-icon="inline-start" />
            {t("Actualizar")}
          </Button>
        </div>
        <form onSubmit={applyFilters} className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <label className="flex min-w-0 flex-col gap-2 text-sm sm:col-span-2">
            {t("Referencia de soporte o correo")}
            <Input
              type="search"
              value={draft.q}
              maxLength={254}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => setDraft({ ...draft, q: event.target.value })}
            />
          </label>
          <label className="flex min-w-0 flex-col gap-2 text-sm sm:col-span-2 xl:col-span-2">
            {t("Estado")}
            <select
              value={draft.status}
              onChange={(event) => setDraft({ ...draft, status: event.target.value })}
              className={selectClass}
            >
              <option value="">{t("Todos los estados")}</option>
              {SUBSCRIPTION_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {statusLabel(status, t)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-w-0 flex-col gap-2 text-sm">
            {t("Desde (UTC)")}
            <Input
              type="date"
              value={draft.from}
              max={draft.to || undefined}
              onChange={(event) => setDraft({ ...draft, from: event.target.value })}
              aria-invalid={invalidDates}
              aria-describedby={invalidDates ? "subscriptions-date-error" : "subscriptions-date-hint"}
            />
          </label>
          <label className="flex min-w-0 flex-col gap-2 text-sm">
            {t("Hasta (UTC)")}
            <Input
              type="date"
              value={draft.to}
              min={draft.from || undefined}
              onChange={(event) => setDraft({ ...draft, to: event.target.value })}
              aria-invalid={invalidDates}
              aria-describedby={invalidDates ? "subscriptions-date-error" : "subscriptions-date-hint"}
            />
          </label>
          <p id="subscriptions-date-hint" className="self-end pb-2 text-xs text-muted-foreground sm:col-span-2">
            {t("Filtra por fecha de confirmación del pago, en días UTC completos.")}
          </p>
          {invalidDates && (
            <p role="alert" id="subscriptions-date-error" className="text-sm text-destructive sm:col-span-2 xl:col-span-4">
              {t("La fecha Desde debe ser anterior o igual a Hasta.")}
            </p>
          )}
          <div className="flex flex-wrap gap-2 sm:col-span-2 xl:col-span-4">
            <Button type="submit" disabled={invalidDates}>
              {t("Aplicar filtros")}
            </Button>
            <Button type="button" variant="ghost" onClick={clearFilters}>
              {t("Limpiar filtros")}
            </Button>
          </div>
        </form>
      </section>

      {loading ? (
        <SubscriptionsSkeleton label={t("Cargando suscripciones")} />
      ) : error ? (
        <div role="alert" className="flex flex-col items-start gap-3 rounded-2xl border border-border bg-card p-5 text-sm">
          <p>
            {error === "forbidden"
              ? t("No tienes permiso para consultar las suscripciones.")
              : t("No se pudieron cargar las suscripciones.")}
          </p>
          {error !== "forbidden" && (
            <Button variant="outline" size="sm" onClick={retry}>
              {t("Reintentar")}
            </Button>
          )}
        </div>
      ) : (
        result && (
          <section
            aria-label={t("Suscripciones registradas")}
            className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card"
          >
            <SectionHeader
              title={t("Suscripciones registradas")}
              description={
                result.total === 1
                  ? t("1 suscripción · Confirmación más reciente primero")
                  : t("{total} suscripciones · Confirmación más reciente primero", { total: String(result.total) })
              }
              icon={ReceiptText}
            />
            {result.items.length === 0 ? (
              <p role="status" className="p-6 text-sm text-muted-foreground">
                {t("No hay suscripciones para estos filtros.")}
              </p>
            ) : (
              <>
                {/* Móvil: tarjetas apiladas (primero en el DOM). Escritorio: tabla. */}
                <ul aria-label={t("Suscripciones registradas")} className="divide-y divide-border lg:hidden">
                  {result.items.map((item) => (
                    <li key={item.paymentId} className="flex min-w-0 flex-col gap-2.5 p-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <ModeBadge mode={item.mode} />
                        <StatusBadge status={item.status} />
                      </div>
                      <ReferenceLink item={item} />
                      <p className="text-sm font-medium [overflow-wrap:anywhere]">{item.email}</p>
                      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-[13px]">
                        <div className="flex flex-col">
                          <dt className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t("Plan")}</dt>
                          <dd>{planLabel(item.plan, t)}</dd>
                        </div>
                        <div className="flex flex-col">
                          <dt className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t("Precio del plan")}</dt>
                          <dd className="tabular-nums">{formatAmount(item.amountCents, item.currency, lang)}</dd>
                        </div>
                        <div className="col-span-2 flex flex-col">
                          <dt className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t("Período")}</dt>
                          <dd><Period item={item} /></dd>
                        </div>
                        <div className="col-span-2 flex flex-col gap-1">
                          <dt className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t("Correo de acceso")}</dt>
                          <dd><EmailStatusText status={item.emailStatus} /></dd>
                        </div>
                      </dl>
                    </li>
                  ))}
                </ul>
                <Table aria-label={t("Suscripciones registradas")} containerProps={{ className: "hidden lg:block" }}>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("Referencia de soporte")}</TableHead>
                      <TableHead>{t("Correo del pagador")}</TableHead>
                      <TableHead>{t("Modo")}</TableHead>
                      <TableHead>{t("Plan y precio")}</TableHead>
                      <TableHead>{t("Estado")}</TableHead>
                      <TableHead>{t("Período (UTC)")}</TableHead>
                      <TableHead>{t("Correo de acceso")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {result.items.map((item) => (
                      <TableRow key={item.paymentId}>
                        <TableCell className="w-[11.5rem] min-w-[11.5rem] whitespace-normal">
                          <ReferenceLink item={item} />
                        </TableCell>
                        <TableCell className="max-w-56 break-all whitespace-normal">{item.email}</TableCell>
                        <TableCell><ModeBadge mode={item.mode} /></TableCell>
                        <TableCell className="whitespace-nowrap">
                          <span className="block">{planLabel(item.plan, t)}</span>
                          <span className="block text-xs text-muted-foreground tabular-nums">
                            {formatAmount(item.amountCents, item.currency, lang)}
                          </span>
                        </TableCell>
                        <TableCell><StatusBadge status={item.status} /></TableCell>
                        <TableCell className="whitespace-nowrap"><Period item={item} /></TableCell>
                        <TableCell className="min-w-36 whitespace-normal"><EmailStatusText status={item.emailStatus} /></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border p-4 text-xs text-muted-foreground">
              <span aria-live="polite">
                {t("Página {page} de {totalPages}", { page: String(result.page), totalPages: String(totalPages) })}
              </span>
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2">
                  {t("Registros por página")}
                  <select
                    className={selectClass}
                    value={pageSize}
                    onChange={(event) => setPageSize(Number(event.target.value))}
                  >
                    {[25, 50, 100].map((size) => (
                      <option key={size} value={size}>
                        {size}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" disabled={result.page <= 1} onClick={() => setPage(result.page - 1)}>
                    {t("Anterior")}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={result.page >= totalPages}
                    onClick={() => setPage(result.page + 1)}
                  >
                    {t("Siguiente")}
                  </Button>
                </div>
              </div>
            </div>
          </section>
        )
      )}
    </>
  );
}
