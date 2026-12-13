import { useEffect, useState } from "react";
import { demoPartnerProvider, PartnerDirectory, PartnerProvider, validatePartnerDirectory } from "../partnerDirectory";
import { getPartnerMessages } from "../partnerMessages";

export default function PartnerDirectoryPanel({ lang, provider = demoPartnerProvider }: { lang: string; provider?: PartnerProvider }) {
  const t = getPartnerMessages(lang);
  const [attempt, setAttempt] = useState(0);
  const [read, setRead] = useState<{ provider: PartnerProvider; status: "loading" | "ready" | "error"; data?: PartnerDirectory }>({ provider, status: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    setRead({ provider, status: "loading" });
    void Promise.resolve().then(() => provider.load(controller.signal)).then(validatePartnerDirectory).then(data => {
      if (!controller.signal.aborted) setRead({ provider, status: "ready", data });
    }).catch(() => { if (!controller.signal.aborted) setRead({ provider, status: "error" }); });
    return () => controller.abort();
  }, [provider, attempt]);
  const current = read.provider === provider ? read : { status: "loading" as const, data: undefined };
  return <section aria-label={t.title}>
    <h2>{t.title}</h2>
    <p>{t.notice}</p>
    {current.status === "loading" && <p role="status">{t.loading}</p>}
    {current.status === "error" && <div role="alert"><p>{t.error}</p><button type="button" onClick={() => setAttempt(value => value + 1)}>{t.retry}</button></div>}
    {current.status === "ready" && (current.data.partners.length === 0 ? <p role="status">{t.empty}</p> : <ul style={{ textAlign: "left" }}>
      {current.data.partners.map(partner => <li key={partner.id}>
        <strong>{t.partner} {partner.name}</strong> — {partner.status === "demo" ? t.demo : partner.status === "not-connected" ? t.disconnected : t.active}
        <ul>{current.data.sellers.filter(seller => seller.partnerId === partner.id).map(seller => <li key={seller.id}>{t.seller} {seller.name}</li>)}</ul>
      </li>)}
    </ul>)}
  </section>;
}
