import { useCallback, useEffect, useRef, useState } from 'react';

/** Small data-loading hook: loading / refreshing / error states + manual reload. */
export function useFetch<T>(fn: () => Promise<T>, deps: any[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);

  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const run = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true); else setLoading(true);
    try {
      const res = await fn();
      if (alive.current) { setData(res); setError(null); }
    } catch (e: any) {
      if (alive.current) setError(e?.message || 'Something went wrong');
    } finally {
      if (alive.current) { setLoading(false); setRefreshing(false); }
    }
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { run(false); }, [run]);

  return { data, setData, loading, refreshing, error, reload: () => run(true), retry: () => run(false) };
}
