"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api/http";
import {
  deleteSubscription,
  fetchSubscription,
  fetchSubscriptions,
  isPaymentReference,
  resendWelcomeEmail,
} from "../services/subscriptions-service";
import type { SubscriptionDetail, SubscriptionFilters, SubscriptionPage } from "../types";

export type SubscriptionsError = "forbidden" | "not-found" | "unavailable";

function classify(error: unknown): SubscriptionsError {
  if (error instanceof ApiError) {
    if (error.status === 403) return "forbidden";
    if (error.status === 404) return "not-found";
  }
  return "unavailable";
}

interface ListQuery {
  page: number;
  pageSize: number;
  filters: SubscriptionFilters;
  revision: number;
}

export const DEFAULT_PAGE_SIZE = 25;

export function useSubscriptions() {
  const [query, setQuery] = useState<ListQuery>({ page: 1, pageSize: DEFAULT_PAGE_SIZE, filters: {}, revision: 0 });
  const [response, setResponse] = useState<{
    query: ListQuery;
    result: SubscriptionPage | null;
    error: SubscriptionsError | null;
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    // El resultado pertenece a su consulta: nunca se presenta una página o filtro anterior.
    const timer = setTimeout(async () => {
      try {
        const result = await fetchSubscriptions(query.page, query.pageSize, query.filters, controller.signal);
        if (!controller.signal.aborted) setResponse({ query, result, error: null });
      } catch (error) {
        if (!controller.signal.aborted) setResponse({ query, result: null, error: classify(error) });
      }
    }, 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const setFilters = useCallback((filters: SubscriptionFilters) => {
    setQuery((previous) => ({ ...previous, page: 1, filters }));
  }, []);
  const setPage = useCallback((page: number) => setQuery((previous) => ({ ...previous, page })), []);
  const setPageSize = useCallback(
    (pageSize: number) => setQuery((previous) => ({ ...previous, page: 1, pageSize })),
    [],
  );
  const retry = useCallback(() => setQuery((previous) => ({ ...previous, revision: previous.revision + 1 })), []);

  const current = response?.query === query;
  return {
    result: current ? response.result : null,
    error: current ? response.error : null,
    loading: !current,
    pageSize: query.pageSize,
    filters: query.filters,
    setFilters,
    setPage,
    setPageSize,
    retry,
  };
}

export function useSubscriptionDetail(paymentId: string) {
  const valid = isPaymentReference(paymentId);
  // `silent`: revalidación tras una acción; conserva el detalle visible en vez del skeleton.
  const [revision, setRevision] = useState({ value: 0, silent: false });
  const [response, setResponse] = useState<{
    key: string;
    paymentId: string;
    result: SubscriptionDetail | null;
    error: SubscriptionsError | null;
  } | null>(null);
  const key = `${paymentId}:${revision.value}`;
  const silent = revision.silent;

  useEffect(() => {
    if (!valid) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const result = await fetchSubscription(paymentId, controller.signal);
        if (!controller.signal.aborted) setResponse({ key, paymentId, result, error: null });
      } catch (error) {
        if (controller.signal.aborted) return;
        const kind = classify(error);
        setResponse((previous) =>
          // Una revalidación silenciosa que falla por red no borra el detalle ya mostrado;
          // 404/403 sí reemplazan la vista porque cambian lo que el operador puede ver.
          silent && kind === "unavailable" && previous?.paymentId === paymentId && previous.result
            ? { ...previous, key }
            : { key, paymentId, result: null, error: kind },
        );
      }
    }, 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [paymentId, valid, key, silent]);

  const retry = useCallback(() => setRevision((previous) => ({ value: previous.value + 1, silent: false })), []);
  const refresh = useCallback(() => setRevision((previous) => ({ value: previous.value + 1, silent: true })), []);
  if (!valid) return { result: null, error: "not-found" as const, loading: false, refreshing: false, retry, refresh };
  const current = response?.key === key;
  if (!current && silent && response?.paymentId === paymentId && response.result)
    return { result: response.result, error: null, loading: false, refreshing: true, retry, refresh };
  return {
    result: current ? response.result : null,
    error: current ? response.error : null,
    loading: !current,
    refreshing: false,
    retry,
    refresh,
  };
}

export type ResendWelcomeOutcome =
  | { kind: "queued"; recipient: string }
  | { kind: "not-eligible" | "unavailable" | "not-found" | "forbidden" | "rate-limited" | "failed" };

function classifyResend(error: unknown): Exclude<ResendWelcomeOutcome["kind"], "queued"> {
  if (error instanceof ApiError) {
    if (error.status === 409) return "not-eligible";
    if (error.status === 503) return "unavailable";
    if (error.status === 404) return "not-found";
    if (error.status === 403) return "forbidden";
    if (error.status === 429) return "rate-limited";
  }
  return "failed";
}

/**
 * Reenvío del correo de bienvenida. Un solo envío a la vez: el ref bloquea
 * dobles clics antes de que React vuelva a renderizar el botón deshabilitado.
 * `onSettled` se invoca cuando el estado del servidor pudo cambiar (cola, conflicto o borrado)
 * para revalidar la traza.
 */
export function useResendWelcomeEmail(paymentId: string, onSettled: () => void) {
  const inFlight = useRef(false);
  const [state, setState] = useState<{
    paymentId: string;
    pending: boolean;
    outcome: ResendWelcomeOutcome | null;
  }>({ paymentId, pending: false, outcome: null });

  const resend = useCallback(
    async (recipient: string): Promise<ResendWelcomeOutcome | null> => {
      if (inFlight.current) return null;
      inFlight.current = true;
      setState({ paymentId, pending: true, outcome: null });
      let outcome: ResendWelcomeOutcome;
      try {
        await resendWelcomeEmail(paymentId);
        outcome = { kind: "queued", recipient };
      } catch (error) {
        outcome = { kind: classifyResend(error) };
      } finally {
        inFlight.current = false;
      }
      setState({ paymentId, pending: false, outcome });
      if (outcome.kind === "queued" || outcome.kind === "not-eligible" || outcome.kind === "not-found") onSettled();
      return outcome;
    },
    [paymentId, onSettled],
  );

  const current = state.paymentId === paymentId;
  return {
    pending: current && state.pending,
    outcome: current ? state.outcome : null,
    resend,
  };
}

export type DeleteSubscriptionOutcome = {
  kind: "deleted" | "not-eligible" | "not-found" | "forbidden" | "failed";
};

function classifyDelete(error: unknown): Exclude<DeleteSubscriptionOutcome["kind"], "deleted"> {
  if (error instanceof ApiError) {
    // Cualquier 409 se trata como no elegible (`subscription_delete_not_eligible`).
    if (error.status === 409) return "not-eligible";
    if (error.status === 404) return "not-found";
    if (error.status === 403) return "forbidden";
  }
  return "failed";
}

/**
 * Eliminación de una suscripción simulada. Sin borrado optimista: la vista solo cambia
 * con la respuesta de Auth. Un solo envío a la vez (el ref bloquea dobles clics).
 * `onSettled` revalida el detalle cuando el estado del servidor pudo cambiar o es incierto
 * (conflicto, ya eliminada o fallo de red); un `403` no cambia nada y no revalida.
 */
export function useDeleteSubscription(paymentId: string, onSettled: () => void) {
  const inFlight = useRef(false);
  const [state, setState] = useState<{
    paymentId: string;
    pending: boolean;
    outcome: DeleteSubscriptionOutcome | null;
  }>({ paymentId, pending: false, outcome: null });

  const remove = useCallback(async (): Promise<DeleteSubscriptionOutcome | null> => {
    if (inFlight.current) return null;
    inFlight.current = true;
    setState({ paymentId, pending: true, outcome: null });
    let outcome: DeleteSubscriptionOutcome;
    try {
      await deleteSubscription(paymentId);
      outcome = { kind: "deleted" };
    } catch (error) {
      outcome = { kind: classifyDelete(error) };
    } finally {
      inFlight.current = false;
    }
    // Tras el éxito la vista navega a la lista: se conserva `pending` para no reactivar la acción.
    setState({ paymentId, pending: outcome.kind === "deleted", outcome });
    if (outcome.kind !== "deleted" && outcome.kind !== "forbidden") onSettled();
    return outcome;
  }, [paymentId, onSettled]);

  const current = state.paymentId === paymentId;
  return {
    pending: current && state.pending,
    outcome: current ? state.outcome : null,
    remove,
  };
}
