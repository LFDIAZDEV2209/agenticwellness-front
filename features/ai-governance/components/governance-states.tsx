"use client";

import type { LucideIcon } from "lucide-react";
import {
  AlertTriangle,
  CheckCircle2,
  CircleAlert,
  CircleDashed,
  ShieldX,
} from "lucide-react";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useT } from "@/providers/i18n-provider";
import type { ResourceError } from "../hooks/use-async-resource";

/** Esqueleto accesible: anuncia la carga una sola vez a lectores de pantalla. */
export function LoadingRows({
  label,
  rows = 4,
}: {
  label: string;
  rows?: number;
}) {
  return (
    <div role="status" aria-label={label} className="flex flex-col gap-3">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} className="h-14 w-full rounded-xl" />
      ))}
    </div>
  );
}

export function ErrorState({
  error,
  onRetry,
  subject,
}: {
  error: ResourceError;
  onRetry: () => void;
  subject: string;
}) {
  const t = useT();
  const forbidden = error === "forbidden";
  return (
    <Alert variant="destructive" role="alert">
      {forbidden ? <ShieldX /> : <AlertTriangle />}
      <AlertTitle>
        {forbidden
          ? t("Acceso restringido")
          : t("No se pudo cargar {subject}", { subject })}
      </AlertTitle>
      <AlertDescription>
        {forbidden
          ? t("Tu rol no tiene permiso para consultar esta información.")
          : t("Revisa tu conexión o inténtalo de nuevo en unos segundos.")}
      </AlertDescription>
      {!forbidden && (
        <AlertAction>
          <Button size="sm" variant="outline" onClick={onRetry}>
            {t("Reintentar")}
          </Button>
        </AlertAction>
      )}
    </Alert>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  children?: React.ReactNode;
}) {
  return (
    <Empty className="flex-none border border-border bg-card py-10">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon aria-hidden="true" />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      {children}
    </Empty>
  );
}

export type Tone = "success" | "warning" | "danger" | "neutral" | "info";

const toneClass: Record<Tone, string> = {
  success: "bg-success-soft text-success-soft-foreground",
  warning: "bg-warning-soft text-warning-soft-foreground",
  danger: "bg-destructive-soft text-destructive-soft-foreground",
  info: "bg-info-soft text-info-soft-foreground",
  neutral: "bg-muted text-muted-foreground",
};

const toneIcon: Record<Tone, LucideIcon> = {
  success: CheckCircle2,
  warning: CircleAlert,
  danger: ShieldX,
  info: CircleAlert,
  neutral: CircleDashed,
};

/** Insignia de estado: color + icono + texto (nunca solo color, WCAG 1.4.1). */
export function ToneBadge({
  tone,
  children,
  className,
}: {
  tone: Tone;
  children: React.ReactNode;
  className?: string;
}) {
  const Icon = toneIcon[tone];
  return (
    <Badge variant="secondary" className={cn(toneClass[tone], className)}>
      <Icon data-icon="inline-start" aria-hidden="true" />
      {children}
    </Badge>
  );
}
