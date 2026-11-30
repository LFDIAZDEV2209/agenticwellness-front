"use client";

import { useState } from "react";
import { CalendarClock, FileText, Smartphone } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Markdown } from "@/components/markdown";
import { NativeSelect } from "@/components/ui/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { LegalDocumentsSection } from "@/features/settings/components/legal-documents-section";
import { useAppContext } from "@/providers/context-provider";
import { useI18n, useT } from "@/providers/i18n-provider";
import type { AsyncResource } from "../hooks/use-async-resource";
import type { LegalValidity } from "../services/governance-service";
import { formatDateTime } from "./execution-format";
import {
  EmptyState,
  ErrorState,
  LoadingRows,
  ToneBadge,
} from "./governance-states";

export function LegalTab({
  resource,
}: {
  resource: AsyncResource<LegalValidity[]>;
}) {
  const t = useT();
  const { lang } = useI18n();
  const { can } = useAppContext();
  const [previewCode, setPreviewCode] = useState<string | null>(null);

  if (!can("LegalDocuments.View")) {
    return (
      <Alert role="alert">
        <FileText />
        <AlertTitle>{t("Acceso restringido")}</AlertTitle>
        <AlertDescription>
          {t(
            "Necesitas el permiso de documentos legales para ver y publicar avisos.",
          )}
        </AlertDescription>
      </Alert>
    );
  }

  const items = resource.data ?? [];
  const published = items.filter((item) => item.current);
  const preview =
    published.find((item) => item.document.code === previewCode) ??
    published[0] ??
    null;

  return (
    <div className="flex flex-col gap-6">
      <section
        aria-labelledby="validity-heading"
        className="flex flex-col gap-4"
      >
        <div className="flex max-w-2xl flex-col gap-1">
          <h2
            id="validity-heading"
            className="font-heading text-lg font-semibold"
          >
            {t("Vigencia de avisos legales")}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t(
              "Versión publicada vigente de cada aviso según el ERP. Publicar una versión nueva reemplaza la vigente al instante.",
            )}
          </p>
        </div>

        {resource.loading ? (
          <LoadingRows label={t("Cargando vigencia de avisos")} rows={3} />
        ) : resource.error ? (
          <ErrorState
            error={resource.error}
            onRetry={resource.reload}
            subject={t("la vigencia de avisos")}
          />
        ) : items.length === 0 ? (
          <EmptyState
            icon={FileText}
            title={t("Sin avisos legales")}
            description={t(
              "Crea el primer aviso con el editor de abajo y publícalo para que la app lo muestre.",
            )}
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 2xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
            <div className="min-w-0 overflow-x-auto rounded-2xl border border-border bg-card">
              <Table>
                <caption className="sr-only">
                  {t("Vigencia por aviso legal")}
                </caption>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">{t("Aviso")}</TableHead>
                    <TableHead scope="col">{t("Versión vigente")}</TableHead>
                    <TableHead scope="col">{t("Publicado")}</TableHead>
                    <TableHead scope="col">{t("Expira")}</TableHead>
                    <TableHead scope="col">{t("Estado")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map(({ document, current, pendingDrafts }) => (
                    <TableRow key={document.id}>
                      <TableHead
                        scope="row"
                        className="h-auto max-w-56 py-3 text-sm font-medium tracking-normal whitespace-normal text-foreground normal-case"
                      >
                        <span className="block">{document.title}</span>
                        <span className="font-mono text-xs font-normal text-muted-foreground">
                          {document.code}
                        </span>
                      </TableHead>
                      <TableCell className="tabular-nums">
                        {current ? `v${current.versionLabel}` : "—"}
                      </TableCell>
                      <TableCell className="whitespace-nowrap tabular-nums">
                        {current
                          ? formatDateTime(current.createdAt, lang)
                          : "—"}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {t("Sin expiración")}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col items-start gap-1">
                          {current ? (
                            <ToneBadge tone="success">{t("Vigente")}</ToneBadge>
                          ) : (
                            <ToneBadge tone="neutral">
                              {t("Sin publicar")}
                            </ToneBadge>
                          )}
                          {pendingDrafts > 0 && (
                            <ToneBadge tone="info">
                              {pendingDrafts === 1
                                ? t("1 borrador pendiente")
                                : t("{count} borradores pendientes", {
                                    count: String(pendingDrafts),
                                  })}
                            </ToneBadge>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Smartphone
                    aria-hidden="true"
                    className="size-4 text-primary"
                  />
                  {t("Vista previa del contenido publicado")}
                </CardTitle>
                <CardDescription>
                  {t("Mostrarlo en la app móvil está pendiente de integración.")}
                </CardDescription>
                {published.length > 1 && (
                  <CardAction className="w-56 max-w-full">
                    <NativeSelect
                      ariaLabel={t("Aviso a previsualizar")}
                      value={preview?.document.code ?? ""}
                      onChange={setPreviewCode}
                      options={published.map((item) => ({
                        value: item.document.code,
                        label: item.document.title,
                      }))}
                    />
                  </CardAction>
                )}
              </CardHeader>
              <CardContent>
                {preview?.current ? (
                  <article
                    tabIndex={0}
                    aria-label={t("Vista previa de {title}", {
                      title: preview.document.title,
                    })}
                    className="max-h-80 overflow-auto rounded-xl border border-border bg-background p-4 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <p className="mb-2 text-xs text-muted-foreground">
                      {t("Versión {version}", {
                        version: preview.current.versionLabel,
                      })}
                    </p>
                    <Markdown content={preview.current.content} />
                  </article>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    {t("Ningún aviso publicado todavía.")}
                  </p>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        <Alert>
          <CalendarClock />
          <AlertTitle>
            {t("La publicación es inmediata")}
          </AlertTitle>
          <AlertDescription>
            {t(
              "Aún no se puede programar una fecha de inicio o de expiración: cada aviso rige desde que se publica hasta que se publique una versión nueva.",
            )}
          </AlertDescription>
        </Alert>
      </section>

      <LegalDocumentsSection onChange={resource.reload} embedded />
    </div>
  );
}
