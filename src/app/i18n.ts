import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import type { LanguageCode } from '../contracts/domain';
import english from '../locales/en.json';
import chinese from '../locales/zh-CN.json';

const languageStorageKey = 'timetoshop.language';

function savedLanguage(): LanguageCode {
  try {
    return localStorage.getItem(languageStorageKey) === 'zh-CN' ? 'zh-CN' : 'en';
  } catch {
    return 'en';
  }
}

void i18n.use(initReactI18next).init({
  lng: savedLanguage(),
  fallbackLng: 'en',
  resources: {
    en: { translation: english },
    'zh-CN': { translation: chinese },
  },
  interpolation: { escapeValue: false },
});

export async function setLanguage(language: LanguageCode): Promise<void> {
  await i18n.changeLanguage(language);
  document.documentElement.lang = language;
  try {
    localStorage.setItem(languageStorageKey, language);
  } catch {
    // The language still changes for this session if storage is unavailable.
  }
}

document.documentElement.lang = i18n.language;

export default i18n;
