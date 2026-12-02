import React, { createContext, useContext, useState } from "react";

interface LanguageContextType {
  lang: string; // "en" | "ru" | "de" | "fr"
  setLang: (lang: string) => void;
}

const LanguageContext = createContext<LanguageContextType>({
  lang: "en",
  setLang: () => {},
});

function language(value: string | null): string {
  return (value || "en").toLowerCase();
}

function savedLanguage(): string {
  try { return language(localStorage.getItem("lang")); }
  catch { return "en"; }
}

export const LanguageProvider = ({ children }: { children: React.ReactNode }) => {
  const [lang, setLangState] = useState<string>(savedLanguage);

  const setLang = (newLang: string) => {
    const normalized = language(newLang);
    setLangState(normalized);
    try { localStorage.setItem("lang", normalized); }
    catch { /* Storage denial must not prevent in-memory language changes. */ }
  };

  return (
    <LanguageContext.Provider value={{ lang, setLang }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLang = () => useContext(LanguageContext);
