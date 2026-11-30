"use client";

import { Info, ServerCrash } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useT } from "@/providers/i18n-provider";
import { PROHIBITED_TOPICS } from "../policy/prohibited-topics";
import { ToneBadge } from "./governance-states";

export function TopicsTab() {
  const t = useT();
  return (
    <section aria-labelledby="topics-heading" className="flex flex-col gap-4">
      <div className="flex max-w-2xl flex-col gap-1">
        <h2 id="topics-heading" className="font-heading text-lg font-semibold">
          {t("Temas prohibidos")}
        </h2>
        <p className="text-sm text-muted-foreground">
          {t(
            "La IA explica y acompaña; nunca decide nutrición, ejercicio ni tratamiento. Ante estos temas debe derivar al equipo clínico.",
          )}
        </p>
      </div>

      <Alert>
        <ServerCrash />
        <AlertTitle>{t("Sin bloqueo automático de estos temas")}</AlertTitle>
        <AlertDescription>
          {t(
            "Hoy la IA solo bloquea automáticamente los intentos de manipulación. Estos temas se controlan con las instrucciones de cada prompt, la revisión de esta pantalla y las pruebas seguras.",
          )}
        </AlertDescription>
      </Alert>

      <div className="min-w-0 overflow-x-auto rounded-2xl border border-border bg-card">
        <Table>
          <caption className="sr-only">
            {t("Política de temas prohibidos y su cobertura")}
          </caption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{t("Tema")}</TableHead>
              <TableHead scope="col">{t("Qué bloquea")}</TableHead>
              <TableHead scope="col">{t("Ejemplos de consulta")}</TableHead>
              <TableHead scope="col">{t("Cobertura")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {PROHIBITED_TOPICS.map((topic) => (
              <TableRow key={topic.id}>
                <TableHead
                  scope="row"
                  className="h-auto py-3 align-top text-sm font-semibold tracking-normal text-foreground normal-case"
                >
                  {t(topic.label)}
                </TableHead>
                <TableCell className="max-w-72 align-top whitespace-normal text-muted-foreground">
                  {t(topic.description)}
                </TableCell>
                <TableCell className="max-w-80 align-top whitespace-normal">
                  <ul className="flex flex-col gap-1">
                    {topic.examples.map((example) => (
                      <li key={example}>
                        <q className="text-sm">{example}</q>
                      </li>
                    ))}
                  </ul>
                </TableCell>
                <TableCell className="align-top">
                  <ul
                    className="flex flex-col items-start gap-1.5"
                    aria-label={t("Cobertura de {topic}", {
                      topic: t(topic.label),
                    })}
                  >
                    <li>
                      <ToneBadge tone="info">
                        {t("Revisión heurística de prompts")}
                      </ToneBadge>
                    </li>
                    <li>
                      <ToneBadge tone="info">
                        {t("Pruebas manuales desde el ERP")}
                      </ToneBadge>
                    </li>
                    <li>
                      <ToneBadge tone="warning">
                        {t("Bloqueo automático: no disponible")}
                      </ToneBadge>
                    </li>
                  </ul>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        {t(
          "La lista es de solo lectura; editarla requiere soporte del servidor.",
        )}
      </p>
    </section>
  );
}
