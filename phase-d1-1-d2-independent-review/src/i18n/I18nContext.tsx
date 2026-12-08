import React, { createContext, useContext, useState, useEffect } from 'react';
import { en, type TranslationKeys } from './en';
import { bn } from './bn';
import type { Language } from '@/utils/format';

interface I18nContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  t: TranslationKeys;
}

export const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Language>(() => {
    const saved = localStorage.getItem('dpdc_lang');
    return saved === 'bn' ? 'bn' : 'en';
  });

  const setLang = (next: Language) => {
    setLangState(next);
    localStorage.setItem('dpdc_lang', next);
  };

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  return (
    <I18nContext.Provider value={{ lang, setLang, t: lang === 'bn' ? bn : en }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}
