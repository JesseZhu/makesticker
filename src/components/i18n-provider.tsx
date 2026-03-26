"use client";

import React, { createContext, useContext, useState, useEffect } from "react";
import en from "@/lib/i18n/dictionaries/en.json";
import zh from "@/lib/i18n/dictionaries/zh.json";

type Language = "en" | "zh";
type Dictionary = typeof en;

interface I18nContextType {
  locale: Language;
  setLocale: (lang: Language) => void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  t: (path: string, opts?: { returnObjects?: boolean }) => any;
}

const dictionaries: Record<Language, any> = { en, zh };
const I18nContext = createContext<I18nContextType | undefined>(undefined);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Language>("en");

  // Load saved preference
  useEffect(() => {
    const saved = localStorage.getItem("locale") as Language;
    if (saved && (saved === "en" || saved === "zh")) {
      setLocaleState(saved);
    } else {
      // Auto-detect browser language
      const browserLang = navigator.language.startsWith("zh") ? "zh" : "en";
      setLocaleState(browserLang);
    }
  }, []);

  const setLocale = (lang: Language) => {
    setLocaleState(lang);
    localStorage.setItem("locale", lang);
  };

  const t = (path: string, opts?: { returnObjects?: boolean }): string | unknown[] => {
    const keys = path.split(".");
    let current: any = dictionaries[locale];
    for (const key of keys) {
      if (current[key] === undefined) return path;
      current = current[key];
    }
    if (opts?.returnObjects) return current;
    return typeof current === "object" ? path : current;
  };

  return (
    <I18nContext.Provider value={{ locale, setLocale, t }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  const context = useContext(I18nContext);
  if (context === undefined) {
    throw new Error("useI18n must be used within an I18nProvider");
  }
  return context;
}
