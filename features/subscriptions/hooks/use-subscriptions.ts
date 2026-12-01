"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError } from "@/lib/api/http";
import { fetchSubscription, fetchSubscriptions, isPaymentReference } from "../services/subscriptions-service";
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
  const [revision, setRevision] = useState(0);
  const [response, setResponse] = useState<{
    key: string;
    result: SubscriptionDetail | null;
    error: SubscriptionsError | null;
  } | null>(null);
  const key = `${paymentId}:${revision}`;

  useEffect(() => {
    if (!valid) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const result = await fetchSubscription(paymentId, controller.signal);
        if (!controller.signal.aborted) setResponse({ key, result, error: null });
      } catch (error) {
        if (!controller.signal.aborted) setResponse({ key, result: null, error: classify(error) });
      }
    }, 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [paymentId, valid, key]);

  const retry = useCallback(() => setRevision((value) => value + 1), []);
  if (!valid) return { result: null, error: "not-found" as const, loading: false, retry };
  const current = response?.key === key;
  return {
    result: current ? response.result : null,
    error: current ? response.error : null,
    loading: !current,
    retry,
  };
}
