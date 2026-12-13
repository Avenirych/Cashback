import { Link } from "react-router";
import { useLang } from "../context/LanguageContext";

const messages: Record<string, { title: string; description: string; home: string }> = {
  en: { title: "Page not found", description: "The page you are looking for is unavailable. Please check the address or return to the home page.", home: "Go to home page" },
  ru: { title: "Страница не найдена", description: "Эта страница недоступна. Проверьте адрес или вернитесь на главную.", home: "На главную" },
  de: { title: "Seite nicht gefunden", description: "Diese Seite ist nicht verfügbar. Prüfen Sie die Adresse oder kehren Sie zur Startseite zurück.", home: "Zur Startseite" },
  fr: { title: "Page introuvable", description: "Cette page est indisponible. Vérifiez l’adresse ou revenez à l’accueil.", home: "Retour à l’accueil" },
};

export default function NotFound() {
  const { lang } = useLang();
  const t = messages[lang.toLowerCase()] || messages.en;
  return (
    <main style={{ minHeight: "calc(100vh - 72px)", display: "grid", placeItems: "center", padding: "24px 16px", background: "linear-gradient(to bottom, #f5e8d3, #e3d2b8)", boxSizing: "border-box" }}>
      <section aria-labelledby="not-found-title" style={{ width: "min(680px, 100%)", boxSizing: "border-box", padding: "32px 20px", borderRadius: "18px", background: "rgba(255,255,255,0.78)", textAlign: "center", color: "#2a2928" }}>
        <p style={{ fontSize: "clamp(48px, 12vw, 96px)", fontWeight: 700, margin: 0 }}>404</p>
        <h1 id="not-found-title">{t.title}</h1>
        <p>{t.description}</p>
        <Link to="/" style={{ display: "inline-block", padding: "12px 18px", borderRadius: "12px", background: "#005fcc", color: "white" }}>{t.home}</Link>
      </section>
    </main>
  );
}
