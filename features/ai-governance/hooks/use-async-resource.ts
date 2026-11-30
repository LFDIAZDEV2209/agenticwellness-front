"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError } from "@/lib/api/http";

export type ResourceError = "forbidden" | "unavailable";

export interface AsyncResource<T> {
  data: T | null;
  loading: boolean;
  error: ResourceError | null;
  reload: () => void;
}

/**
 * Carga asíncrona con clave de refresco: nunca hace setState síncrono dentro
 * del efecto y descarta respuestas de peticiones obsoletas.
 */
export function useAsyncResource<T>(
  loader: () => Promise<T>,
  key: string,
): AsyncResource<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ResourceError | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [loadedKey, setLoadedKey] = useState(key);

  // Cambio de clave (filtros): marca carga durante el render, no en el efecto.
  if (loadedKey !== key) {
    setLoadedKey(key);
    setLoading(true);
  }

  useEffect(() => {
    let active = true;
    loader()
      .then((result) => {
        if (!active) return;
        setData(result);
        setError(null);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setError(
          cause instanceof ApiError && cause.code === "forbidden"
            ? "forbidden"
            : "unavailable",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
    // `loader` se recrea en cada render; la clave describe sus dependencias.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, refreshKey]);

  const reload = useCallback(() => {
    setLoading(true);
    setRefreshKey((value) => value + 1);
  }, []);

  return { data, loading, error, reload };
}
