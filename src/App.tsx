// @ts-nocheck
/**
 * Achour Player Root Component
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import Dashboard from './components/Dashboard';
import SplashScreen from './components/SplashScreen';
import AnimatedBackground from './components/AnimatedBackground';
import { motion, AnimatePresence } from 'framer-motion';
import { AppSettings, Language } from './types';
import { applyRoyalTheme, APP_BACKGROUNDS, getFocusGlowCssVars, resolveDesignSettings, resolveFocusGlowSettings, resolveThemeRgb, ROYAL_THEMES } from './utils/themeManager';
import { DEFAULT_PLAYERS } from './components/SettingsView';
import { runStorageCleanup } from './utils/storageCleanup';
import { parseTVKeyEvent, executeBackHandler, isTextInput, initGlobalFocusSync, isNativeCapacitorApp, isTVOrLowEndDevice } from './utils/tvNavigation';
import { Monitor, Smartphone } from 'lucide-react';
import { isTVDevice, getPublicId } from './utils/platform';
import { isFireTVDevice } from './utils/players';
import TvPreviewModal from './components/TvPreviewModal';

const DEFAULT_SETTINGS: AppSettings = {
  language: 'en',
  hiddenCategories: [],
  hiddenLiveCategories: [],
  hiddenMovieCategories: [],
  hiddenSeriesCategories: [],
  timeFormat: '24h',
  viewMode: 'grid',
  autoPlayLastChannel: false,
  vodSortBy: 'newest',
  posterSize: 'medium',
  showPosterTitles: false,
  posterFocusStyle: 'classic',
  posterFocusIntensity: 35,
  useExternalPlayer: false,
  externalPlayers: DEFAULT_PLAYERS,
  selectedPlayer: 'Achour Player (مدمج - Native)',
  installedPlayers: ['Achour Player (مدمج - Native)'],
  activePlaylistId: null,
  searchHistory: {
    movies: [],
    series: [],
  },
  royalThemeColor: 'volcanic-amber',
  customThemeColor: null,
  icon3DStyle: 'style-gold-3d',
  iconDisplayMode: 'icons-only',
  iconPack: 'pack-3d',
  frameShape: 'rounded-square',
  glassOpacity: 16,
  glassBlur: 10,
  backgroundStyle: 'bg-raouche-rocks-beirut',
  backgroundOpacity: 62,
  customBackground: null,
  splashSoundTrack: 'epic_royal_fanfare',
  splashStyle: 'royal_gold_particles',
  iconScale: 'md',
  frameScale: 'md',
  tileSpacing: 'md',
  dashboardAlignment: 'bottom',
  dashboardHorizontalAlignment: 'center',
  zoomScale: 85,
  windowScales: {
    global: 100,
    details: 100,
    playerPopups: 100,
    confirm: 100,
    settings: 100,
    playlists: 100,
  },
  multiViewFullSplit: false,
  liveBarSize: 'default',
  seekStep: 10,
  dashboardFocusMode: 'both',
  dashboardLabelFocusGlow: true,
  focusVisualStyle: 'frameless-glow',
  focusGlowEnabled: true,
  focusGlowIntensity: 75,
  focusGlowSpread: 55,
  focusGlowPerStyle: {},
  dashboardLabelColorMode: 'theme',
  dashboardLabelCustomColor: null,
};
import { App as CapacitorApp } from '@capacitor/app';
import { StatusBar } from '@capacitor/status-bar';
import XtreamDebugOverlay from './components/XtreamDebugOverlay';

const TV_LAUNCH_LOGO_DATA_URI =
  'data:image/jpeg;base64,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';

export default function App() {
  const isTvStartup = React.useMemo(() => isTVDevice() || isFireTVDevice(), []);
  const [userId, setUserId] = useState<string>(() => getPublicId());
  const [showSplash, setShowSplash] = useState<boolean>(() => !(isTVDevice() || isFireTVDevice()));
  const [splashIsPreview, setSplashIsPreview] = useState(false);
  const [splashFirstPainted, setSplashFirstPainted] = useState(false);
  const [tvDashboardRendered, setTvDashboardRendered] = useState<boolean>(() => !(isTVDevice() || isFireTVDevice()));
  const [tvBackgroundReady, setTvBackgroundReady] = useState<boolean>(() => !(isTVDevice() || isFireTVDevice()));
  const [tvHomeReady, setTvHomeReady] = useState<boolean>(() => !(isTVDevice() || isFireTVDevice()));
  const [isRestricted, setIsRestricted] = useState(false);
  const [tvPreviewMode, setTvPreviewMode] = useState<boolean>(() => {
    if (typeof window === 'undefined' || isNativeCapacitorApp()) return false;
    try {
      return new URLSearchParams(window.location.search).get('tvPreview') === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const stopFocusSync = initGlobalFocusSync();
    if (isTVOrLowEndDevice()) {
      document.documentElement.classList.add('achour-tv-perf');
    }
    if (isTVDevice()) {
      document.documentElement.classList.add('achour-tv-ui');
    }

    try {
      StatusBar.hide().catch(() => {});
    } catch (e) {}

    setIsRestricted(false);
    return () => {
      stopFocusSync();
    };
  }, []);

  const [settings, setSettings] = useState<AppSettings>(() => {
    const saved = localStorage.getItem('achour_settings_v2');
    const langInitialized = localStorage.getItem('achour_lang_initialized_v3');
    const userSelectedLang = localStorage.getItem('achour_user_selected_lang');
    const userSetViewMode = localStorage.getItem('achour_viewmode_user_set');
    const dockV1Migrated = localStorage.getItem('achour_glossy_dock_v1');
    if (!saved) {
      localStorage.setItem('achour_lang_initialized_v3', 'true');
      localStorage.setItem('achour_glossy_dock_v1', 'true');
      return DEFAULT_SETTINGS;
    }
    try {
      const parsed = JSON.parse(saved);
      let lang = parsed.language;
      if (!langInitialized && !userSelectedLang) {
        lang = 'en';
        localStorage.setItem('achour_lang_initialized_v3', 'true');
      }
      const bgValid = parsed.backgroundStyle && APP_BACKGROUNDS.some(b => b.id === parsed.backgroundStyle);
      const resolvedViewMode = (!userSetViewMode && parsed.viewMode === 'list')
        ? 'grid'
        : (parsed.viewMode || DEFAULT_SETTINGS.viewMode);
      const resolvedDesign = resolveDesignSettings(parsed);
      let migratedDisplayMode = resolvedDesign.iconDisplayMode;
      let migratedAlignment = parsed.dashboardAlignment || DEFAULT_SETTINGS.dashboardAlignment;
      let migratedFocusMode = parsed.dashboardFocusMode || DEFAULT_SETTINGS.dashboardFocusMode;
      if (!dockV1Migrated) {
        localStorage.setItem('achour_glossy_dock_v1', 'true');
        const wasPreviousDefault =
          resolvedDesign.iconPack === 'pack-3d' &&
          resolvedDesign.frameShape === 'rounded-square' &&
          resolvedDesign.iconDisplayMode === 'with-frames';
        if (wasPreviousDefault) {
          migratedDisplayMode = 'icons-only';
        }
        if (!parsed.dashboardAlignment || parsed.dashboardAlignment === 'center') {
          migratedAlignment = 'bottom';
        }
        if (!parsed.dashboardFocusMode || parsed.dashboardFocusMode === 'frame') {
          migratedFocusMode = 'both';
        }
      }
      let migratedFocusVisualStyle = parsed.focusVisualStyle || DEFAULT_SETTINGS.focusVisualStyle;
      if (!localStorage.getItem('achour_focus_frameless_v1')) {
        localStorage.setItem('achour_focus_frameless_v1', 'true');
        if (!parsed.focusVisualStyle || parsed.focusVisualStyle === 'lamp-halo') {
          migratedFocusVisualStyle = 'frameless-glow';
        }
      }
      if (!localStorage.getItem('achour_focus_contour_v3')) {
        localStorage.setItem('achour_focus_contour_v3', 'true');
        if (!localStorage.getItem('achour_user_set_focus_mode') && migratedFocusMode === 'label') {
          migratedFocusMode = 'both';
        }
      }
      const rawSelectedPlayer = String(parsed.selectedPlayer || DEFAULT_SETTINGS.selectedPlayer);
      const isLegacyLibVlcSelected = /libvlc/i.test(rawSelectedPlayer);
      const migratedSelectedPlayer = isLegacyLibVlcSelected ? 'ExoPlayer' : rawSelectedPlayer;
      const migratedUseExternalPlayer = isLegacyLibVlcSelected ? false : parsed.useExternalPlayer;
      const migratedExternalPlayers = Array.isArray(parsed.externalPlayers)
        ? parsed.externalPlayers.filter((p: string) => !/libvlc/i.test(String(p || '')))
        : DEFAULT_SETTINGS.externalPlayers;
      const migratedInstalledPlayers = Array.isArray(parsed.installedPlayers)
        ? parsed.installedPlayers.filter((p: string) => !/libvlc/i.test(String(p || '')))
        : DEFAULT_SETTINGS.installedPlayers;
      const themeValid = Boolean(parsed.royalThemeColor && ROYAL_THEMES.some(t => t.id === parsed.royalThemeColor));
      const volcanicMigrated = localStorage.getItem('achour_volcanic_amber_default_v1');
      if (!volcanicMigrated) {
        localStorage.setItem('achour_volcanic_amber_default_v1', 'true');
      }
      const resolvedThemeColor = !volcanicMigrated
        ? DEFAULT_SETTINGS.royalThemeColor
        : themeValid
        ? parsed.royalThemeColor
        : DEFAULT_SETTINGS.royalThemeColor;
      const resolvedCustomThemeColor = !volcanicMigrated ? null : (parsed.customThemeColor ?? null);
      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        royalThemeColor: resolvedThemeColor,
        customThemeColor: resolvedCustomThemeColor,
        selectedPlayer: migratedSelectedPlayer,
        useExternalPlayer: migratedUseExternalPlayer ?? DEFAULT_SETTINGS.useExternalPlayer,
        externalPlayers: migratedExternalPlayers,
        installedPlayers: migratedInstalledPlayers,
        iconDisplayMode: migratedDisplayMode,
        iconPack: resolvedDesign.iconPack,
        frameShape: resolvedDesign.frameShape,
        glassOpacity: resolvedDesign.glassOpacity,
        glassBlur: resolvedDesign.glassBlur,
        dashboardAlignment: migratedAlignment,
        dashboardFocusMode: migratedFocusMode,
        focusVisualStyle: migratedFocusVisualStyle,
        viewMode: resolvedViewMode,
        language: lang || 'en',
        backgroundStyle: bgValid ? parsed.backgroundStyle : DEFAULT_SETTINGS.backgroundStyle,
        backgroundOpacity:
          typeof parsed.backgroundOpacity === 'number' && !Number.isNaN(parsed.backgroundOpacity)
            ? Math.max(0, Math.min(100, Math.round(parsed.backgroundOpacity)))
            : DEFAULT_SETTINGS.backgroundOpacity,
        posterFocusStyle:
          parsed.posterFocusStyle === 'gallery-spotlight' ||
          parsed.posterFocusStyle === 'neon-glow' ||
          parsed.posterFocusStyle === 'classic'
            ? parsed.posterFocusStyle
            : DEFAULT_SETTINGS.posterFocusStyle,
        posterFocusIntensity:
          typeof parsed.posterFocusIntensity === 'number' && !Number.isNaN(parsed.posterFocusIntensity)
            ? Math.max(10, Math.min(80, Math.round(parsed.posterFocusIntensity)))
            : DEFAULT_SETTINGS.posterFocusIntensity,
        searchHistory: {
          ...DEFAULT_SETTINGS.searchHistory,
          ...(parsed.searchHistory || {})
        }
      };
    } catch (e) {
      return DEFAULT_SETTINGS;
    }
  });

  useEffect(() => {
    try {
      const id = getPublicId();
      if (id) setUserId(id);
    } catch (err) {
      console.warn('App initialization notice:', err);
    }
    const runDeferredCleanup = () => {
      try {
        runStorageCleanup();
      } catch (err) {
        console.warn('App initialization storage notice:', err);
      }
    };
    const w = window as any;
    let idleId: any = null;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    if (typeof w.requestIdleCallback === 'function') {
      idleId = w.requestIdleCallback(runDeferredCleanup, { timeout: 1200 });
    } else {
      fallbackTimer = setTimeout(runDeferredCleanup, 450);
    }
    return () => {
      if (idleId !== null && typeof w.cancelIdleCallback === 'function') {
        w.cancelIdleCallback(idleId);
      }
      if (fallbackTimer) clearTimeout(fallbackTimer);
    };
  }, []);

  useEffect(() => {
    if (isTvStartup) return;
    const isFireTV = isFireTVDevice();
    if (!showSplash) {
      try {
        (window as any).AchourNative?.clearLaunchBackground?.();
      } catch {}
      return;
    }
    const mountFallbackTimer = setTimeout(() => {
      setSplashFirstPainted(true);
    }, isFireTV ? 900 : 350);
    const splashTimer = setTimeout(() => {
      setShowSplash(false);
      setSplashIsPreview(false);
    }, isFireTV ? 14500 : 11500);
    return () => {
      clearTimeout(mountFallbackTimer);
      clearTimeout(splashTimer);
    };
  }, [showSplash, isTvStartup]);

  useEffect(() => {
    if (!isTvStartup || tvHomeReady) return;
    if (!tvDashboardRendered || !tvBackgroundReady) return;

    let cancelled = false;
    let raf1 = 0;
    let raf2 = 0;
    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        if (cancelled) return;
        setTvHomeReady(true);
        try {
          (window as any).AchourNative?.clearLaunchBackground?.();
        } catch {}
      });
    });

    return () => {
      cancelled = true;
      if (raf1) cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [isTvStartup, tvHomeReady, tvDashboardRendered, tvBackgroundReady]);

  const handleTvBackgroundReady = React.useCallback(() => {
    setTvBackgroundReady(true);
  }, []);

  const handleTvDashboardRendered = React.useCallback(() => {
    setTvDashboardRendered(true);
  }, []);

  useEffect(() => {
    if (!isTvStartup && splashFirstPainted && isFireTVDevice()) {
      try {
        (window as any).AchourNative?.clearLaunchBackground?.();
      } catch {}
    }
  }, [splashFirstPainted, isTvStartup]);

  const prevPlaylistIdRef = useRef<string | undefined>(settings.activePlaylistId);
  const settingsSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestSettingsRef = useRef<AppSettings>(settings);
  latestSettingsRef.current = settings;

  useEffect(() => {
    const flushSettings = () => {
      if (settingsSaveTimerRef.current) {
        clearTimeout(settingsSaveTimerRef.current);
        settingsSaveTimerRef.current = null;
      }
      try {
        localStorage.setItem('achour_settings_v2', JSON.stringify(latestSettingsRef.current));
      } catch (e) {}
    };

    const recoverUiFromForeground = () => {
      try {
        StatusBar.hide().catch(() => {});
      } catch {}
      try {
        (window as any).AchourNative?.clearLaunchBackground?.();
      } catch {}

      // Defer one frame so React components finish handling resume first
      requestAnimationFrame(() => {
        const hasVodActive = Boolean(document.querySelector('[data-vod-native-active="true"]'));
        const hasMultiActive = Boolean(document.querySelector('[data-multiview-native-hole="true"]'));
        if (!hasVodActive && !hasMultiActive) {
          document.documentElement.classList.remove('native-player-active', 'native-player-preview');
          document.body.classList.remove('native-player-active', 'native-player-preview');
          document.documentElement.style.removeProperty('--native-preview-clip');
        }
      });
    };

    const onVisibility = () => {
      if (document.hidden) {
        flushSettings();
      } else {
        recoverUiFromForeground();
      }
    };

    const onNativeResume = () => recoverUiFromForeground();

    (window as any).__ACHOUR_FLUSH_SETTINGS__ = flushSettings;
    window.addEventListener('pagehide', flushSettings);
    window.addEventListener('beforeunload', flushSettings);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('achour_native_resume', onNativeResume);

    let disposed = false;
    let capStateListener: Promise<any> | null = null;
    try {
      capStateListener = CapacitorApp.addListener('appStateChange', ({ isActive }: any) => {
        if (isActive) {
          recoverUiFromForeground();
        } else {
          flushSettings();
        }
      });
      Promise.resolve(capStateListener)
        .then((handle: any) => {
          if (disposed && handle && typeof handle.remove === 'function') {
            Promise.resolve(handle.remove()).catch(() => {});
          }
        })
        .catch(() => {});
    } catch {}

    return () => {
      disposed = true;
      flushSettings();
      delete (window as any).__ACHOUR_FLUSH_SETTINGS__;
      window.removeEventListener('pagehide', flushSettings);
      window.removeEventListener('beforeunload', flushSettings);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('achour_native_resume', onNativeResume);
    };
  }, []);

  useEffect(() => {
    if (settingsSaveTimerRef.current) {
      clearTimeout(settingsSaveTimerRef.current);
    }
    settingsSaveTimerRef.current = setTimeout(() => {
      settingsSaveTimerRef.current = null;
      try {
        localStorage.setItem('achour_settings_v2', JSON.stringify(latestSettingsRef.current));
      } catch (e) {}
    }, 150);

    if (settings.activePlaylistId !== prevPlaylistIdRef.current) {
      prevPlaylistIdRef.current = settings.activePlaylistId;
      (async () => {
        const { iptvGlobalCache } = await import('./utils/iptv');
        iptvGlobalCache.clear();
      })();
    }

    const nextDir = settings.language === 'ar' ? 'rtl' : 'ltr';
    if (document.documentElement.dir !== nextDir) {
      document.documentElement.dir = nextDir;
    }
    if (document.documentElement.lang !== settings.language) {
      document.documentElement.lang = settings.language;
    }

    const scaleVal = Math.max(0.6, Math.min(1.5, ((settings.zoomScale || 100) * 0.95) / 100));
    const rootStyle = document.documentElement.style;
    const setVarIfChanged = (name: string, val: string) => {
      if (rootStyle.getPropertyValue(name) !== val) {
        rootStyle.setProperty(name, val);
      }
    };
    setVarIfChanged('--achour-zoom-scale', String(scaleVal));

    const ws = settings.windowScales || {};
    const globalWScale = (typeof ws.global === 'number' ? ws.global : 100) / 100;
    const calcWindowFactor = (val?: number) => {
      const f = globalWScale * ((typeof val === 'number' ? val : 100) / 100);
      return Math.max(0.6, Math.min(1.45, Number(f.toFixed(3))));
    };
    setVarIfChanged('--achour-wscale-details', String(calcWindowFactor(ws.details)));
    setVarIfChanged('--achour-wscale-player', String(calcWindowFactor(ws.playerPopups)));
    setVarIfChanged('--achour-wscale-confirm', String(calcWindowFactor(ws.confirm)));
    setVarIfChanged('--achour-wscale-settings', String(calcWindowFactor(ws.settings)));
    setVarIfChanged('--achour-wscale-playlists', String(calcWindowFactor(ws.playlists)));

    applyRoyalTheme(
      settings.royalThemeColor || 'volcanic-amber',
      settings.customThemeColor,
      settings.glassOpacity,
      settings.glassBlur
    );

    const nextFocusShape = settings.focusVisualStyle || 'frameless-glow';
    if (document.documentElement.getAttribute('data-focus-shape') !== nextFocusShape) {
      document.documentElement.setAttribute('data-focus-shape', nextFocusShape);
    }
    const resolvedGlow = resolveFocusGlowSettings(settings, nextFocusShape);
    const nextGlowEnabled = resolvedGlow.enabled ? 'true' : 'false';
    if (document.documentElement.getAttribute('data-focus-glow-enabled') !== nextGlowEnabled) {
      document.documentElement.setAttribute('data-focus-glow-enabled', nextGlowEnabled);
    }
    const activeRgb = resolveThemeRgb(
      settings.royalThemeColor || 'volcanic-amber',
      settings.customThemeColor
    );
    const glowVars = getFocusGlowCssVars(resolvedGlow, activeRgb);
    for (const [k, v] of Object.entries(glowVars)) {
      setVarIfChanged(k, v);
    }

    const nextPosterStyle =
      settings.posterFocusStyle === 'gallery-spotlight' || settings.posterFocusStyle === 'neon-glow'
        ? settings.posterFocusStyle
        : 'classic';
    if (document.documentElement.getAttribute('data-poster-focus-style') !== nextPosterStyle) {
      document.documentElement.setAttribute('data-poster-focus-style', nextPosterStyle);
    }
    const clampedPosterIntensity =
      typeof settings.posterFocusIntensity === 'number' && !Number.isNaN(settings.posterFocusIntensity)
        ? Math.max(10, Math.min(80, Math.round(settings.posterFocusIntensity)))
        : 35;
    setVarIfChanged('--poster-focus-intensity', (clampedPosterIntensity / 100).toFixed(2));
    setVarIfChanged('--poster-focus-intensity-pct', `${clampedPosterIntensity}%`);
  }, [settings]);

  useEffect(() => {
    for (let i = 0; i < 10; i++) {
      window.history.pushState({ page: 'achour_app' }, '', window.location.href);
    }

    const handlePopState = (e: PopStateEvent) => {
      window.history.pushState({ page: 'achour_app' }, '', window.location.href);
      executeBackHandler();
    };
    window.addEventListener('popstate', handlePopState);

    const triggerBack = (): boolean => {
      const handled = executeBackHandler();
      if (handled) return true;

      const event = new CustomEvent('app_back_pressed');
      window.dispatchEvent(event);
      return false;
    };

    (window as any).handleAndroidBack = () => {
      triggerBack();
    };

    let disposed = false;
    let capBackListener: Promise<any> | null = null;
    try {
      capBackListener = CapacitorApp.addListener('backButton', ({ canGoBack }: any) => {
        triggerBack();
      });
      Promise.resolve(capBackListener)
        .then((handle: any) => {
          if (disposed && handle && typeof handle.remove === 'function') {
            Promise.resolve(handle.remove()).catch(() => {});
          }
        })
        .catch(() => {});
    } catch (e) {}

    const handleGlobalBack = (e: KeyboardEvent) => {
      const action = parseTVKeyEvent(e);
      if (action === 'BACK') {
        if (e.key === 'Backspace' && isTextInput(document.activeElement)) {
          return;
        }

        e.preventDefault();
        e.stopPropagation();
        triggerBack();
      }
    };

    window.addEventListener('keydown', handleGlobalBack, { capture: true });
    return () => {
      disposed = true;
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('keydown', handleGlobalBack, { capture: true });
      delete (window as any).handleAndroidBack;
    };
  }, []);

  const effectiveScale = Math.max(0.6, Math.min(1.5, ((settings.zoomScale || 100) * 0.95) / 100));
  const isRtl = settings.language === 'ar';
  const activeBgImageUrl = React.useMemo(() => {
    const customBg = settings.customBackground as any;
    if (typeof customBg === 'string' && customBg.trim()) return customBg.trim();
    if (customBg && typeof customBg === 'object' && customBg.type === 'image' && customBg.url) {
      return String(customBg.url);
    }
    const found =
      APP_BACKGROUNDS.find(b => b.id === (settings.backgroundStyle || 'bg-raouche-rocks-beirut')) ||
      APP_BACKGROUNDS[0];
    return found?.imageUrl || null;
  }, [settings.backgroundStyle, settings.customBackground]);
  const homeStageReady = isTvStartup || !showSplash || splashFirstPainted;

  return (
    <div
      className={`achour-app-shell h-screen w-screen bg-transparent text-white selection:bg-gold/30 ${isRtl ? 'font-cairo' : 'font-sans'} relative overflow-hidden`}
      style={{ '--achour-zoom-scale': effectiveScale } as React.CSSProperties}
      onScroll={(e) => {
        if (e.currentTarget.scrollTop !== 0) e.currentTarget.scrollTop = 0;
        if (e.currentTarget.scrollLeft !== 0) e.currentTarget.scrollLeft = 0;
      }}
    >
      {homeStageReady && (
        <div className="achour-animated-bg fixed inset-0 pointer-events-none z-0">
          <AnimatedBackground
            settings={settings}
            onBackgroundReady={isTvStartup ? handleTvBackgroundReady : undefined}
          />
        </div>
      )}

      <XtreamDebugOverlay />

      {!isTvStartup && showSplash && (
        <SplashScreen
          onFirstPainted={() => setSplashFirstPainted(true)}
          onComplete={() => {
            setShowSplash(false);
            setSplashIsPreview(false);
          }}
          royalThemeId={settings.royalThemeColor || 'volcanic-amber'}
          soundTrack={settings.splashSoundTrack || 'epic_royal_fanfare'}
          splashStyle={settings.splashStyle || 'royal_gold_particles'}
          backgroundImageUrl={activeBgImageUrl}
          isPreview={splashIsPreview}
        />
      )}

      {isTvStartup && !tvHomeReady && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-[9999] bg-[#020205] flex items-center justify-center select-none pointer-events-auto"
        >
          <div className="w-[144px] h-[144px] rounded-[22px] overflow-hidden flex items-center justify-center">
            <img
              src={TV_LAUNCH_LOGO_DATA_URI}
              alt="Achour Player"
              decoding="sync"
              className="w-full h-full object-cover block"
            />
          </div>
        </div>
      )}

      <AnimatePresence>
        {isRestricted && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="fixed inset-0 z-[100] achour-modal-backdrop flex flex-col items-center justify-center p-8 text-center"
          >
            <div className="w-24 h-24 rounded-full bg-red-500/20 flex items-center justify-center mb-6 border border-red-500/40">
              <Smartphone size={48} className="text-red-500" />
            </div>
            <h1 className="text-2xl font-semibold uppercase tracking-widest achour-glossy-title mb-4">
              {settings.language === 'ar' ? 'الجهاز غير مدعوم' : 'Device Not Supported'}
            </h1>
            <div className="max-w-md space-y-4 text-zinc-300 font-normal">
              <p className="text-sm">
                {settings.language === 'ar' 
                  ? 'عذراً، هذا التطبيق مصمم حصرياً للعمل على أجهزة Fire TV و Android Box.' 
                  : 'Sorry, this application is exclusively designed for Fire TV and Android Box devices.'}
              </p>
              <div className="p-4 rounded-2xl achour-glass-modal flex items-center gap-4 text-left rtl:text-right">
                <Monitor className="text-gold shrink-0" size={24} />
                <p className="text-xs">
                  {settings.language === 'ar'
                    ? 'يرجى فتح التطبيق من خلال شاشة التلفاز للحصول على أفضل تجربة.'
                    : 'Please launch the app on your TV screen for the best experience.'}
                </p>
              </div>
            </div>
            <div className="mt-8 text-[10px] font-sans font-normal achour-glossy-info uppercase tracking-widest">
              Achour Player • TV Edition Only
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div
        className="fixed inset-0 z-10 overflow-hidden bg-transparent"
        onScroll={(e) => {
          if (e.currentTarget.scrollTop !== 0) e.currentTarget.scrollTop = 0;
          if (e.currentTarget.scrollLeft !== 0) e.currentTarget.scrollLeft = 0;
        }}
      >
        <div
          className={`bg-transparent transition-transform duration-75 ${isRestricted ? 'opacity-25 pointer-events-none' : ''}`}
          style={{
            transform: `scale(${effectiveScale})`,
            transformOrigin: isRtl ? 'top right' : 'top left',
            width: `${100 / effectiveScale}%`,
            height: `${100 / effectiveScale}%`,
          }}
        >
          {userId && homeStageReady && (
            <Dashboard 
              userId={userId} 
              settings={settings} 
              onUpdateSettings={setSettings} 
              onTriggerSplash={() => {
                if (isTvStartup) return;
                setSplashIsPreview(true);
                setShowSplash(true);
              }}
              startupSplashComplete={isTvStartup ? tvHomeReady : !showSplash}
              onHomeRendered={isTvStartup ? handleTvDashboardRendered : undefined}
            />
          )}
        </div>
      </div>

      {!isNativeCapacitorApp() && tvPreviewMode && (
        <TvPreviewModal
          isOpen={tvPreviewMode}
          onClose={() => setTvPreviewMode(false)}
          settings={settings}
          userId={userId}
          onUpdateSettings={setSettings}
        />
      )}
    </div>
  );
}
