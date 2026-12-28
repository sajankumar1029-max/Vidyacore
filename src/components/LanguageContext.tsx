"use client";

import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { UILang } from "@/lib/medium";

interface LanguageContextValue {
  lang: UILang;
  isHindi: boolean;
  lockedByMedium: boolean;
  setLang: (next: UILang) => void;
  toggleLang: () => void;
  t: (en: string, hi: string) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: "EN",
  isHindi: false,
  lockedByMedium: false,
  setLang: () => {},
  toggleLang: () => {},
  t: (en) => en,
});

export function LanguageProvider({
  children,
  initialLang,
  locked = false,
}: {
  children: React.ReactNode;
  initialLang?: UILang;
  locked?: boolean;
}) {
  const [lang, setLangState] = useState<UILang>(initialLang || "EN");

  useEffect(() => {
    if (initialLang) {
      setLangState(initialLang);
      if (typeof document !== "undefined") {
        document.documentElement.lang = initialLang === "HI" ? "hi" : "en";
      }
      return;
    }
    try {
      const saved = localStorage.getItem("vc-lang");
      if (saved === "HI" || saved === "EN") {
        setLangState(saved);
        document.documentElement.lang = saved === "HI" ? "hi" : "en";
      }
    } catch {
      // ignore storage errors
    }
  }, [initialLang]);

  const setLang = useCallback(
    (next: UILang) => {
      if (locked) return;
      setLangState(next);
      try {
        localStorage.setItem("vc-lang", next);
      } catch {}
      if (typeof document !== "undefined") {
        document.documentElement.lang = next === "HI" ? "hi" : "en";
      }
    },
    [locked]
  );

  const toggleLang = useCallback(() => {
    setLang(lang === "HI" ? "EN" : "HI");
  }, [lang, setLang]);

  const t = useCallback(
    (en: string, hi: string) => (lang === "HI" ? hi : en),
    [lang]
  );

  return (
    <LanguageContext.Provider
      value={{ lang, isHindi: lang === "HI", lockedByMedium: locked, setLang, toggleLang, t }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

export function useLang() {
  return useContext(LanguageContext);
}
