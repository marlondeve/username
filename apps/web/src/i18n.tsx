import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  AppLanguage,
  BoardTile,
  CornerDilemmaTheme,
  DEFAULT_QR_CONFIG,
  DEFAULT_QR_SUBTITLE_EN,
  DEFAULT_QR_TITLE_EN,
  DisplayMode,
  GamePhase,
  RoleType,
  formatMC,
  getLocalizedTileDescription,
  getLocalizedTileName,
} from '@meritum/protocol';
import { APP_BASE_PATH } from './basePath.js';

const STORAGE_KEY = 'meritum_ui_lang';

type LangListener = (lang: AppLanguage) => void;
const listeners = new Set<LangListener>();

function readStoredLanguage(): AppLanguage {
  try {
    const stored = typeof window !== 'undefined' ? window.localStorage.getItem(STORAGE_KEY) : null;
    if (stored === 'en' || stored === 'es') return stored;
  } catch {
    // ignore storage errors
  }
  return 'es';
}

let currentGlobalLanguage: AppLanguage = readStoredLanguage();

export function getGlobalAppLanguage(): AppLanguage {
  return currentGlobalLanguage;
}

export function setGlobalAppLanguage(next: AppLanguage): void {
  if (next !== 'es' && next !== 'en') return;
  const changed = currentGlobalLanguage !== next;
  currentGlobalLanguage = next;
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, next);
    }
  } catch {
    // ignore storage errors
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = next;
  }
  if (changed) {
    for (const listener of listeners) {
      listener(next);
    }
  }
}

export function translatePhase(phase: GamePhase, lang: AppLanguage): string {
  const es: Record<GamePhase, string> = {
    LOBBY: 'Sala de Espera',
    ROUND_OPEN: 'Apertura de Ronda',
    ROLL: 'Lanzamiento de Dados',
    MOVE_SETTLE: 'Movimiento y Liquidación',
    INVEST: 'Inversión y Mercado',
    ROUND_CLOSE: 'Cierre de Ronda',
    FINISHED: 'Evento Finalizado',
  };
  const en: Record<GamePhase, string> = {
    LOBBY: 'Lobby',
    ROUND_OPEN: 'Round Open',
    ROLL: 'Dice Roll',
    MOVE_SETTLE: 'Move & Settlement',
    INVEST: 'Invest & Market',
    ROUND_CLOSE: 'Round Close',
    FINISHED: 'Event Finished',
  };
  return (lang === 'en' ? en : es)[phase] ?? phase;
}

export function translatePhaseShort(phase: GamePhase, lang: AppLanguage): string {
  const es: Record<GamePhase, string> = {
    LOBBY: 'LOBBY',
    ROUND_OPEN: 'APERTURA',
    ROLL: 'DADOS',
    MOVE_SETTLE: 'LIQUIDACIÓN',
    INVEST: 'INVERSIÓN',
    ROUND_CLOSE: 'CIERRE',
    FINISHED: 'FINALIZADO',
  };
  const en: Record<GamePhase, string> = {
    LOBBY: 'LOBBY',
    ROUND_OPEN: 'OPENING',
    ROLL: 'DICE ROLL',
    MOVE_SETTLE: 'SETTLEMENT',
    INVEST: 'INVESTING',
    ROUND_CLOSE: 'CLOSING',
    FINISHED: 'FINISHED',
  };
  return (lang === 'en' ? en : es)[phase] ?? phase;
}

export function translateDisplayMode(mode: DisplayMode, lang: AppLanguage): string {
  const es: Record<DisplayMode, string> = {
    INTRO: 'Intro',
    LOBBY_QR: 'Lobby QR',
    BOARD_3D: 'Tablero 3D',
    RANKING: 'Ranking',
    PAUSE: 'Pausa',
    ANNOUNCEMENT: 'Anuncio',
    PODIUM: 'Podio Final',
  };
  const en: Record<DisplayMode, string> = {
    INTRO: 'Intro',
    LOBBY_QR: 'Lobby QR',
    BOARD_3D: '3D Board',
    RANKING: 'Ranking',
    PAUSE: 'Paused',
    ANNOUNCEMENT: 'Announcement',
    PODIUM: 'Final Podium',
  };
  return (lang === 'en' ? en : es)[mode] ?? mode;
}

export function translateRole(role: RoleType, lang: AppLanguage): string {
  const es: Record<RoleType, string> = {
    TEAM: 'Equipo',
    BANK: 'Banca',
    ADMIN: 'Administración',
    DISPLAY: 'Pantalla Gigante',
    POLICE: 'Policía del Mercado',
  };
  const en: Record<RoleType, string> = {
    TEAM: 'Team',
    BANK: 'Bank',
    ADMIN: 'Admin',
    DISPLAY: 'Big Screen Display',
    POLICE: 'Market Police',
  };
  return (lang === 'en' ? en : es)[role] ?? role;
}

export function translateCornerTheme(
  theme: CornerDilemmaTheme | undefined,
  lang: AppLanguage
): string {
  if (theme === 'GOVERNMENT') return lang === 'en' ? 'Government' : 'Gobierno';
  if (theme === 'MARKET') return 'Market';
  return lang === 'en' ? 'Bank' : 'Banca';
}

export function localizeQrTitle(rawTitle: string | undefined, lang: AppLanguage): string {
  const value = (rawTitle ?? '').trim();
  if (!value || value === DEFAULT_QR_CONFIG.title) {
    return lang === 'en' ? DEFAULT_QR_TITLE_EN : DEFAULT_QR_CONFIG.title;
  }
  return value;
}

export function localizeQrSubtitle(rawSubtitle: string | undefined, lang: AppLanguage): string {
  const value = (rawSubtitle ?? '').trim();
  if (!value) return '';
  if (value === DEFAULT_QR_CONFIG.subtitle) {
    return lang === 'en' ? DEFAULT_QR_SUBTITLE_EN : DEFAULT_QR_CONFIG.subtitle;
  }
  return value;
}

export interface I18nContextValue {
  lang: AppLanguage;
  isEn: boolean;
  setLang: (next: AppLanguage) => void;
  tr: (es: string, en: string) => string;
  tPhase: (phase: GamePhase) => string;
  tPhaseShort: (phase: GamePhase) => string;
  tDisplayMode: (mode: DisplayMode) => string;
  tRole: (role: RoleType) => string;
  tCornerTheme: (theme?: CornerDilemmaTheme) => string;
  tTileName: (tile: Pick<BoardTile, 'type' | 'name'>) => string;
  tTileDesc: (tile: Pick<BoardTile, 'descriptionEs' | 'descriptionEn'>) => string;
  tMc: (cents: number, includeUnit?: boolean) => string;
  tTime: (iso: string) => string;
  tQrTitle: (rawTitle?: string) => string;
  tQrSubtitle: (rawSubtitle?: string) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<AppLanguage>(() => currentGlobalLanguage);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
  }, [lang]);

  useEffect(() => {
    const onLangChange: LangListener = (next) => {
      setLangState(next);
    };
    listeners.add(onLangChange);

    // Sync across browser tabs in the same origin
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && (e.newValue === 'es' || e.newValue === 'en')) {
        setGlobalAppLanguage(e.newValue);
      }
    };
    window.addEventListener('storage', onStorage);

    // Bootstrap active session language from server (works even on unauthenticated login screens)
    const params = new URLSearchParams(window.location.search);
    const sessionHint = (params.get('session') || params.get('join') || '').trim().toLowerCase();
    const wantsDemo = sessionHint === 'demo' || sessionHint === 'demo26' || sessionHint === 'ses_demo_meritum';
    fetch(`${APP_BASE_PATH}/api/health`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        const srvLang = wantsDemo ? data.demoLanguage ?? data.language : data.language;
        if (srvLang === 'es' || srvLang === 'en') {
          setGlobalAppLanguage(srvLang);
        }
      })
      .catch(() => {
        // ignore offline bootstrap failure
      });

    return () => {
      listeners.delete(onLangChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const value = useMemo<I18nContextValue>(
    () => ({
      lang,
      isEn: lang === 'en',
      setLang: setGlobalAppLanguage,
      tr: (es: string, en: string) => (lang === 'en' ? en : es),
      tPhase: (phase: GamePhase) => translatePhase(phase, lang),
      tPhaseShort: (phase: GamePhase) => translatePhaseShort(phase, lang),
      tDisplayMode: (mode: DisplayMode) => translateDisplayMode(mode, lang),
      tRole: (role: RoleType) => translateRole(role, lang),
      tCornerTheme: (theme?: CornerDilemmaTheme) => translateCornerTheme(theme, lang),
      tTileName: (tile: Pick<BoardTile, 'type' | 'name'>) => getLocalizedTileName(tile, lang),
      tTileDesc: (tile: Pick<BoardTile, 'descriptionEs' | 'descriptionEn'>) =>
        getLocalizedTileDescription(tile, lang),
      tMc: (cents: number, includeUnit = true) => formatMC(cents, includeUnit, lang),
      tTime: (iso: string) =>
        new Date(iso).toLocaleTimeString(lang === 'en' ? 'en-US' : 'es-ES', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
      tQrTitle: (rawTitle?: string) => localizeQrTitle(rawTitle, lang),
      tQrSubtitle: (rawSubtitle?: string) => localizeQrSubtitle(rawSubtitle, lang),
    }),
    [lang]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    // Graceful fallback if rendered outside provider (e.g. unit tests)
    const fallbackLang = currentGlobalLanguage;
    return {
      lang: fallbackLang,
      isEn: fallbackLang === 'en',
      setLang: setGlobalAppLanguage,
      tr: (es: string, en: string) => (fallbackLang === 'en' ? en : es),
      tPhase: (phase: GamePhase) => translatePhase(phase, fallbackLang),
      tPhaseShort: (phase: GamePhase) => translatePhaseShort(phase, fallbackLang),
      tDisplayMode: (mode: DisplayMode) => translateDisplayMode(mode, fallbackLang),
      tRole: (role: RoleType) => translateRole(role, fallbackLang),
      tCornerTheme: (theme?: CornerDilemmaTheme) => translateCornerTheme(theme, fallbackLang),
      tTileName: (tile: Pick<BoardTile, 'type' | 'name'>) => getLocalizedTileName(tile, fallbackLang),
      tTileDesc: (tile: Pick<BoardTile, 'descriptionEs' | 'descriptionEn'>) =>
        getLocalizedTileDescription(tile, fallbackLang),
      tMc: (cents: number, includeUnit = true) => formatMC(cents, includeUnit, fallbackLang),
      tTime: (iso: string) =>
        new Date(iso).toLocaleTimeString(fallbackLang === 'en' ? 'en-US' : 'es-ES', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
      tQrTitle: (rawTitle?: string) => localizeQrTitle(rawTitle, fallbackLang),
      tQrSubtitle: (rawSubtitle?: string) => localizeQrSubtitle(rawSubtitle, fallbackLang),
    };
  }
  return ctx;
}
