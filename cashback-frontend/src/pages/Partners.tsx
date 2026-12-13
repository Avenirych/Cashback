import { useLang } from "../context/LanguageContext";
import PartnerDirectoryPanel from "../components/PartnerDirectoryPanel";
import { PartnerProvider } from "../partnerDirectory";

// Intentionally not registered as a new route; no legacy backend request is made.
export default function Partners({ provider }: { provider?: PartnerProvider } = {}) {
  const { lang } = useLang();
  return <main style={{ padding: "24px 16px", background: "linear-gradient(to bottom, #f5e8d3, #e3d2b8)", color: "#173a33" }}>
    <PartnerDirectoryPanel lang={lang} provider={provider} />
  </main>;
}
