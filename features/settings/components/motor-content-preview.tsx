"use client";

import { useId, useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/providers/i18n-provider";
import type { MotorDraft } from "../services/motor-content-review-service";
import type { MotorParameterValue } from "../services/motor-parameter-history-service";
import { parameterLabel } from "./motor-parameter-labels";

type Content = Record<string, MotorParameterValue>;

function record(value?: MotorParameterValue): Content {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function text(value?: MotorParameterValue): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function flatten(content: Content, prefix = ""): [string, MotorParameterValue][] {
  return Object.entries(content).flatMap(([key, value]) => {
    const path = prefix ? prefix + "." + key : key;
    return value && typeof value === "object" && !Array.isArray(value) ? flatten(record(value), path) : [[path, value]];
  });
}

export function MotorContentPreview({ draft }: { draft: MotorDraft }) {
  const { t, lang } = useI18n();
  const title = useId();
  const content = draft.parameters;
  const number = new Intl.NumberFormat(lang, { maximumSignificantDigits: 21, useGrouping: false });
  const format = (value: MotorParameterValue): string => typeof value === "number" ? number.format(value)
    : Array.isArray(value) ? value.map(format).join(" / ")
    : value === null ? t("Sin valor") : typeof value === "string" ? value : JSON.stringify(value);

  return <section aria-labelledby={title} className="min-w-0">
    <h4 id={title} className="font-heading text-base font-semibold">{t("Contenido del borrador")}</h4>
    <div className="mt-3">
      {draft.contentKind === "legal-notices" ? <NoticePreview content={record(content.notices)} />
        : draft.contentKind === "food-catalog" ? <CatalogPreview items={record(content.foods)} kind="food" />
        : draft.contentKind === "exercise-catalog" ? <CatalogPreview items={record(content.exercises)} kind="exercise" />
        : <div role="group" aria-labelledby={title} tabIndex={0}
          className="max-h-72 overflow-auto rounded-xl border bg-background/60 focus-visible:outline-2 focus-visible:outline-ring">
          <dl className="grid divide-y sm:grid-cols-2 sm:divide-y-0">
            {flatten(content).map(([path, value]) => <div key={path} className="flex min-w-0 justify-between gap-3 border-border px-4 py-2.5 sm:border-b sm:odd:border-r">
              <dt className="min-w-0 wrap-anywhere text-sm text-muted-foreground">{parameterLabel(path, t)}</dt>
              <dd className="min-w-0 text-right text-sm font-semibold wrap-anywhere tabular-nums">{format(value)}</dd>
            </div>)}
          </dl>
        </div>}
    </div>
  </section>;
}

const noticeLabels: Record<string, string> = { diet: "Nutrición", exercise: "Ejercicio", vitals: "Signos vitales" };

function NoticePreview({ content }: { content: Content }) {
  const { t } = useI18n();
  return <div className="divide-y rounded-xl border bg-background/60">
    {Object.entries(content).map(([id, value]) => {
      const notice = record(value);
      return <div key={id} className="p-4">
        <h5 className="mb-3 text-sm font-semibold">{noticeLabels[id] ? t(noticeLabels[id]) : id}</h5>
        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
          {(["es", "en"] as const).map(lang => <div key={lang} className="rounded-lg bg-muted/55 p-3">
            <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{lang === "es" ? t("Español") : t("Inglés")}</span>
            <p lang={lang} className="mt-1.5 text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere">{text(notice[lang]) ?? t("Sin valor")}</p>
          </div>)}
        </div>
      </div>;
    })}
  </div>;
}

function CatalogPreview({ items, kind }: { items: Content; kind: "food" | "exercise" }) {
  const { t, lang } = useI18n();
  const [query, setQuery] = useState("");
  const title = useId();
  const normalize = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase(lang);
  const locales = lang === "en" ? ["en", "es"] : ["es", "en"];
  const rows = Object.entries(items).map(([id, value]) => {
    const entry = record(value);
    const labels = kind === "food" ? locales.map(key => text(entry[key])) : locales.map(key => text(record(record(entry.guide)[key]).n));
    return { id, entry, labels };
  }).sort((a, b) => (a.labels[0] ?? a.id).localeCompare(b.labels[0] ?? b.id, lang));
  const matching = rows.filter(row => [row.id, ...row.labels].some(value => value && normalize(value).includes(normalize(query.trim()))));
  return <div className="overflow-hidden rounded-xl border bg-background/60">
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b p-3">
      <label className="relative min-w-0 flex-1 basis-44">
        <span className="sr-only">{t("Buscar en el catálogo")}</span>
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input type="search" className="min-h-10 bg-card pl-9" placeholder={t("Buscar en el catálogo")} value={query}
          onChange={event => setQuery(event.target.value)} />
      </label>
      <p id={title} role="status" className="text-xs text-muted-foreground">
        {t("{shown} de {total} elementos", { shown: String(matching.length), total: String(rows.length) })}
      </p>
    </div>
    <div role="group" aria-labelledby={title} tabIndex={0} className="max-h-80 overflow-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
      {kind === "food" && matching.length > 0 && <p className="border-b bg-muted/40 px-4 py-2 text-xs text-muted-foreground">{t("Valores nutricionales por 100 g")}</p>}
      {matching.length === 0 ? <p className="p-4 text-sm text-muted-foreground">{t("No hay resultados.")}</p> :
        <ul className="divide-y">
          {matching.map(({ id, entry, labels }) => <li key={id} className="min-w-0 px-4 py-3">
            {kind === "food" ? <>
              <p className="text-sm font-medium wrap-anywhere">{labels[0] ?? labels[1] ?? id}</p>
              {labels[0] && labels[1] && <p lang={locales[1]} className="mt-0.5 text-xs text-muted-foreground wrap-anywhere">{labels[1]}</p>}
              <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground tabular-nums">
                {([[t("Energía"), "kcal", "kcal"], [t("Proteína"), "protein", "g"], [t("Carbohidratos"), "carbs", "g"], [t("Grasas"), "fat", "g"], [t("Fibra"), "fiberG", "g"]] as const)
                  .map(([label, key, unit]) => typeof entry[key] === "number" && <span key={key}>{label} <strong className="font-semibold text-foreground">{new Intl.NumberFormat(lang).format(entry[key])} {unit}</strong></span>)}
              </div>
            </> : <details className="group">
              <summary className="cursor-pointer rounded-sm text-sm font-medium wrap-anywhere focus-visible:outline-2 focus-visible:outline-ring">{labels[0] ?? labels[1] ?? id}</summary>
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                {locales.map(key => {
                  const guide = record(record(entry.guide)[key]);
                  const steps = Array.isArray(guide.s) ? guide.s : [];
                  return <div key={key} lang={key} className="rounded-lg bg-muted/55 p-3 text-sm">
                    <p className="font-medium">{text(guide.n)}</p>
                    <p className="mt-1 text-muted-foreground">{text(record(entry.description)[key])}</p>
                    <ol className="mt-2 list-decimal space-y-1 pl-5">{steps.map((step, index) => <li key={index}>{text(step)}</li>)}</ol>
                    {([[t("Respiración"), "b"], [t("Variante más fácil"), "e"], [t("Variante más difícil"), "h"], [t("Errores comunes"), "m"]] as const)
                      .map(([label, field]) => text(guide[field]) && <p key={field} className="mt-2 leading-relaxed"><span className="font-medium">{label}</span> · {text(guide[field])}</p>)}
                  </div>;
                })}
              </div>
            </details>}
          </li>)}
        </ul>}
    </div>
  </div>;
}
