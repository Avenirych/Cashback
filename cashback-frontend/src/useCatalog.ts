import { useCallback, useEffect, useState } from "react";
import { CatalogOffer, CatalogProvider, demoCatalogProvider } from "./catalog";

export function useCatalog(provider: CatalogProvider = demoCatalogProvider) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ provider: CatalogProvider; status: "loading" | "ready" | "error"; items: readonly CatalogOffer[] }>({ provider, status: "loading", items: [] });
  useEffect(() => {
    const controller = new AbortController();
    setState({ provider, status: "loading", items: [] });
    void Promise.resolve().then(() => provider.load(controller.signal)).then(items => {
      if (!controller.signal.aborted) setState({ provider, status: "ready", items });
    }).catch(() => {
      if (!controller.signal.aborted) setState({ provider, status: "error", items: [] });
    });
    return () => controller.abort();
  }, [provider, attempt]);
  const retry = useCallback(() => setAttempt(value => value + 1), []);
  return { ...(state.provider === provider ? state : { status: "loading" as const, items: [] }), retry };
}
