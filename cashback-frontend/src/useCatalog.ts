import { useCallback, useEffect, useState } from "react";
import { CatalogOffer, CatalogProvider, demoCatalogProvider } from "./catalog";
import { readSyntheticStorefront, SyntheticStorefrontRead, SyntheticStorefrontSource } from './partnerIntegration/storefrontProvider';

/** Read-only synthetic branch; legacy useCatalog and its retry contract remain unchanged. */
export function useSyntheticStorefront(source: SyntheticStorefrontSource) {
  const [saved, setSaved] = useState<{ source: SyntheticStorefrontSource; read: SyntheticStorefrontRead } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const publish = (read: SyntheticStorefrontRead) => { if (!controller.signal.aborted) setSaved({ source, read }); };
    const timer = setTimeout(() => { publish({ status: 'failed', view: null }); controller.abort(); }, 8000);
    void readSyntheticStorefront(source, controller.signal).then(publish)
      .catch(() => publish({ status: 'failed', view: null })).finally(() => clearTimeout(timer));
    return () => { controller.abort(); clearTimeout(timer); };
  }, [source]);
  return saved?.source === source ? saved.read : { status: 'loading' as const, view: null };
}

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
