import { getCatalogMessages } from "../catalogMessages";

export default function CatalogFeedback({ status, empty, lang, retry }: { status: "loading" | "ready" | "error"; empty: boolean; lang: string; retry: () => void }) {
  const t = getCatalogMessages(lang);
  if (status === "loading") return <p role="status">{t.loading}</p>;
  if (status === "error") return <div role="alert"><p>{t.error}</p><button type="button" onClick={retry}>{t.retry}</button></div>;
  return empty ? <p role="status">{t.empty}</p> : null;
}
