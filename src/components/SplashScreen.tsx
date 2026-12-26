import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackPriority, isTVOrLowEndDevice, pushBackHandler } from '../utils/tvNavigation';
import { isFireTVDevice } from '../utils/players';
import { recordStartupDiag } from '../utils/diagnosticService';

interface SplashScreenProps {
  onComplete: () => void;
  onFirstPainted?: () => void;
  royalThemeId?: string;
  soundTrack?: string;
  splashStyle?: string;
  backgroundImageUrl?: string | null;
  isPreview?: boolean;
}

const FIRE_TV_SPLASH_LOGO_DATA_URI = "data:image/jpeg;base64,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";
const SPLASH_DURATION_MS = 10000;
const EXIT_FADE_MS = 180;
const RING_CIRCUMFERENCE = 251.2;

const NUMBER_COLORS = [
  '#ff4b4b',
  '#ff8c00',
  '#ffd700',
  '#00e676',
  '#00b0ff',
  '#7c4dff',
  '#ff4081',
  '#00e5ff',
  '#69f0ae',
  '#ffd740',
  '#ff6e40',
];

const BRAND_LETTERS = [
  { char: 'A', color: '#ff4b4b' },
  { char: 'c', color: '#ff8c00' },
  { char: 'h', color: '#ffd700' },
  { char: 'o', color: '#00e676' },
  { char: 'u', color: '#00b0ff' },
  { char: 'r', color: '#7c4dff' },
  { char: ' ', color: 'transparent' },
  { char: 'P', color: '#ff4081' },
  { char: 'l', color: '#00e5ff' },
  { char: 'a', color: '#69f0ae' },
  { char: 'y', color: '#ffd740' },
  { char: 'e', color: '#ff6e40' },
  { char: 'r', color: '#e040fb' },
];

const PARTICLE_COLORS = ['#ff4b4b', '#ffd700', '#00e676', '#00b0ff', '#7c4dff', '#ff4081', '#00e5ff'];

export default function SplashScreen({
  onComplete,
  onFirstPainted,
  soundTrack = 'epic_royal_fanfare',
  splashStyle = 'royal_gold_particles',
  backgroundImageUrl = null,
  isPreview = false,
}: SplashScreenProps) {
  const [timeLeft, setTimeLeft] = useState(10);
  const [isExiting, setIsExiting] = useState(false);
  const isFireTV = useMemo(() => isFireTVDevice(), []);
  const logoSrc = isFireTV ? FIRE_TV_SPLASH_LOGO_DATA_URI : '/app_icon.png';
  const isLowEnd = useMemo(() => isTVOrLowEndDevice(), []);
  const activeStyle = splashStyle || 'royal_gold_particles';

  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const onFirstPaintedRef = useRef(onFirstPainted);
  onFirstPaintedRef.current = onFirstPainted;

  const progressCircleRef = useRef<SVGCircleElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const activeOscsRef = useRef<Set<OscillatorNode>>(new Set());
  const audioStartedRef = useRef(false);
  const isAliveRef = useRef(true);
  const isFinishingRef = useRef(false);
  const exitTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopAllAudio = useCallback(() => {
    const ctx = audioCtxRef.current;
    const masterGain = masterGainRef.current;
    audioCtxRef.current = null;
    masterGainRef.current = null;

    if (masterGain && ctx && ctx.state !== 'closed') {
      try {
        const now = ctx.currentTime;
        masterGain.gain.cancelScheduledValues(now);
        masterGain.gain.setValueAtTime(masterGain.gain.value, now);
        masterGain.gain.linearRampToValueAtTime(0, now + 0.02);
      } catch {
        // ignore
      }
    }

    activeOscsRef.current.forEach((osc) => {
      try {
        osc.stop();
      } catch {
        // ignore
      }
      try {
        osc.disconnect();
      } catch {
        // ignore
      }
    });
    activeOscsRef.current.clear();

    if (ctx && ctx.state !== 'closed') {
      try {
        ctx.close().catch(() => {});
      } catch {
        // ignore
      }
    }
  }, []);

  const triggerExitToHome = useCallback(() => {
    if (isFinishingRef.current || !isAliveRef.current) return;
    isFinishingRef.current = true;
    recordStartupDiag('react_splash', 'REACT_SPLASH_EXIT_START', `isPreview=${isPreview} isFireTv=${isFireTV}`);
    stopAllAudio();

    if (progressCircleRef.current) {
      progressCircleRef.current.style.strokeDashoffset = '0';
    }

    // Fire TV: instant direct handoff to already-rendered Home UI without opacity fade or black flash
    if (isFireTV) {
      setTimeLeft(0);
      onCompleteRef.current();
      return;
    }

    setIsExiting(true);
    exitTimeoutRef.current = setTimeout(() => {
      if (isAliveRef.current) {
        onCompleteRef.current();
      }
    }, EXIT_FADE_MS);
  }, [isFireTV, stopAllAudio]);

  const particles = useMemo(() => {
    const count = isLowEnd ? 8 : 14;
    return Array.from({ length: count }, (_, i) => {
      const leftPct = 6 + ((i * 73) % 88);
      const topPct = 6 + ((i * 41) % 88);
      const dx = (i % 3 === 0 ? 1 : -1) * (18 + (i % 4) * 14);
      const dy = (i % 2 === 0 ? 1 : -1) * (24 + (i % 5) * 14);
      const dur = 3.2 + (i % 4) * 0.7;
      const delay = -(i * 0.45);
      const color = PARTICLE_COLORS[i % PARTICLE_COLORS.length];
      return { leftPct, topPct, dx, dy, dur, delay, color };
    });
  }, [isLowEnd]);

  useEffect(() => {
    const unregister = pushBackHandler(() => {
      if (isPreview) {
        triggerExitToHome();
      }
      return true;
    }, BackPriority.PLAYER + 50);
    return unregister;
  }, [isPreview, triggerExitToHome]);

  useEffect(() => {
    if (!backgroundImageUrl) return;
    const bgImg = new Image();
    bgImg.decoding = 'async';
    bgImg.src = backgroundImageUrl;
    if (typeof bgImg.decode === 'function') {
      bgImg.decode().catch(() => {});
    }
    return () => {
      bgImg.onload = null;
      bgImg.onerror = null;
    };
  }, [backgroundImageUrl]);

  useEffect(() => {
    isAliveRef.current = true;
    isFinishingRef.current = false;
    audioStartedRef.current = false;
    setIsExiting(false);
    setTimeLeft(10);

    const startWallMs = Date.now();
    const startPerfMs = performance.now();
    let clockStarted = !isFireTV;
    let virtualElapsedMs = 0;
    let lastSamplePerfMs = startPerfMs;
    let rafId = 0;
    let rafInnerId = 0;
    let watchdogId: ReturnType<typeof setInterval> | null = null;
    let hardDeadlineTimer: ReturnType<typeof setTimeout> | null = null;
    let firstPaintTimer: ReturnType<typeof setTimeout> | null = null;
    let fireTvStageTimer: ReturnType<typeof setTimeout> | null = null;
    let firstPaintedDispatched = false;
    let lastSecondShown = 10;
    let unlockListenerAttached = false;

    recordStartupDiag('react_splash', 'REACT_SPLASH_MOUNT', `isPreview=${isPreview} isFireTv=${isFireTV} style=${activeStyle}`);

    const notifyFirstPaintedOnce = () => {
      if (firstPaintedDispatched || !isAliveRef.current || isFinishingRef.current) return;
      firstPaintedDispatched = true;
      recordStartupDiag('react_splash', 'REACT_SPLASH_FIRST_PAINT', `isPreview=${isPreview} isFireTv=${isFireTV}`);
      onFirstPaintedRef.current?.();
    };

    const getElapsedMs = () => {
      if (!isFireTV) {
        return Math.max(0, performance.now() - startPerfMs, Date.now() - startWallMs);
      }
      if (!clockStarted) return 0;
      const nowPerf = performance.now();
      const rawDelta = Math.max(0, nowPerf - lastSamplePerfMs);
      lastSamplePerfMs = nowPerf;
      // Clamp heavy initial Dashboard mount stalls on Fire TV so countdown never jumps from 10 to 8
      const clampedDelta = rawDelta > 280 ? 120 : rawDelta;
      virtualElapsedMs = Math.min(SPLASH_DURATION_MS, virtualElapsedMs + clampedDelta);
      return virtualElapsedMs;
    };

    const ensureAudioContext = (): AudioContext | null => {
      if (soundTrack === 'mute' || !isAliveRef.current || isFinishingRef.current) return null;
      try {
        const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioContextClass) return null;
        if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
          audioCtxRef.current = new AudioContextClass();
        }
        const ctx = audioCtxRef.current;
        if (!ctx || ctx.state === 'closed') return null;
        if (!masterGainRef.current) {
          const master = ctx.createGain();
          master.gain.setValueAtTime(0.24, ctx.currentTime);
          master.connect(ctx.destination);
          masterGainRef.current = master;
        }
        return ctx;
      } catch {
        return null;
      }
    };

    const playClockTick = () => {
      if (soundTrack === 'mute' || !isAliveRef.current || isFinishingRef.current || document.hidden) return;
      const ctx = ensureAudioContext();
      const masterGain = masterGainRef.current;
      if (!ctx || !masterGain || ctx.state === 'closed') return;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
        return;
      }
      try {
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const clickOsc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(1450, now);
        osc.frequency.exponentialRampToValueAtTime(480, now + 0.032);

        clickOsc.type = 'sine';
        clickOsc.frequency.setValueAtTime(2400, now);
        clickOsc.frequency.exponentialRampToValueAtTime(700, now + 0.018);

        gain.gain.setValueAtTime(0.45, now);
        gain.gain.exponentialRampToValueAtTime(1e-4, now + 0.045);

        osc.connect(gain);
        clickOsc.connect(gain);
        gain.connect(masterGain);

        activeOscsRef.current.add(osc);
        activeOscsRef.current.add(clickOsc);
        osc.onended = () => {
          activeOscsRef.current.delete(osc);
          activeOscsRef.current.delete(clickOsc);
          try {
            osc.disconnect();
            clickOsc.disconnect();
            gain.disconnect();
          } catch {
            // ignore
          }
        };

        osc.start(now);
        clickOsc.start(now);
        osc.stop(now + 0.05);
        clickOsc.stop(now + 0.05);
      } catch {
        // ignore
      }
    };

    const triggerInitialTick = () => {
      if (audioStartedRef.current || soundTrack === 'mute') return;
      audioStartedRef.current = true;
      playClockTick();
    };

    const removeUnlockListeners = () => {
      if (!unlockListenerAttached) return;
      unlockListenerAttached = false;
      window.removeEventListener('pointerdown', handleAudioUnlock, true);
      window.removeEventListener('touchstart', handleAudioUnlock, true);
      window.removeEventListener('click', handleAudioUnlock, true);
      window.removeEventListener('keydown', handleAudioUnlock, true);
    };

    const handleAudioUnlock = () => {
      if (!isAliveRef.current || isFinishingRef.current) {
        removeUnlockListeners();
        return;
      }
      const ctx = ensureAudioContext();
      if (ctx && ctx.state === 'suspended') {
        ctx
          .resume()
          .then(() => {
            if (!isAliveRef.current || isFinishingRef.current) {
              stopAllAudio();
              return;
            }
            audioStartedRef.current = true;
            playClockTick();
            removeUnlockListeners();
          })
          .catch(() => {});
      } else if (ctx && ctx.state === 'running') {
        triggerInitialTick();
        removeUnlockListeners();
      }
    };

    const startSynchronizedAudioAfterPaint = () => {
      if (soundTrack === 'mute' || !isAliveRef.current || isFinishingRef.current || document.hidden) return;
      const ctx = ensureAudioContext();
      if (!ctx) return;

      if (ctx.state === 'running') {
        triggerInitialTick();
      } else if (ctx.state === 'suspended') {
        ctx
          .resume()
          .then(() => {
            if (!isAliveRef.current || isFinishingRef.current || document.hidden) {
              stopAllAudio();
              return;
            }
            triggerInitialTick();
            removeUnlockListeners();
          })
          .catch(() => {});

        if (!unlockListenerAttached) {
          unlockListenerAttached = true;
          window.addEventListener('pointerdown', handleAudioUnlock, { capture: true, passive: true });
          window.addEventListener('touchstart', handleAudioUnlock, { capture: true, passive: true });
          window.addEventListener('click', handleAudioUnlock, { capture: true, passive: true });
          window.addEventListener('keydown', handleAudioUnlock, { capture: true, passive: true });
        }
      }
    };

    const updateFrame = () => {
      if (!isAliveRef.current || isFinishingRef.current) return;
      const elapsed = getElapsedMs();
      const ratio = Math.min(1, elapsed / SPLASH_DURATION_MS);
      const remainingMs = Math.max(0, SPLASH_DURATION_MS - elapsed);

      if (progressCircleRef.current) {
        progressCircleRef.current.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - ratio));
      }

      if (masterGainRef.current && audioCtxRef.current && audioCtxRef.current.state === 'running') {
        const remainingRatio = Math.max(0, remainingMs / SPLASH_DURATION_MS);
        const vol = remainingRatio < 0.2 ? (remainingRatio / 0.2) * 0.24 : 0.24;
        try {
          masterGainRef.current.gain.setValueAtTime(vol, audioCtxRef.current.currentTime);
        } catch {
          // ignore
        }
      }

      if (elapsed >= SPLASH_DURATION_MS || remainingMs <= 0) {
        removeUnlockListeners();
        triggerExitToHome();
        return;
      }

      const nextSecond = Math.max(1, Math.ceil(remainingMs / 1000));
      if (nextSecond !== lastSecondShown) {
        lastSecondShown = nextSecond;
        setTimeLeft(nextSecond);
        playClockTick();
      }

      rafId = requestAnimationFrame(updateFrame);
    };

    const handleVisibilityOrHide = () => {
      if (document.hidden) {
        stopAllAudio();
      } else if (isAliveRef.current && !isFinishingRef.current) {
        lastSamplePerfMs = performance.now();
        if (getElapsedMs() >= SPLASH_DURATION_MS) {
          removeUnlockListeners();
          triggerExitToHome();
        }
      }
    };

    window.addEventListener('pagehide', stopAllAudio);
    window.addEventListener('achour_native_pause', stopAllAudio);
    window.addEventListener('achour_native_stop', stopAllAudio);
    document.addEventListener('visibilitychange', handleVisibilityOrHide);
    window.addEventListener('achour_native_resume', handleVisibilityOrHide);

    // Always start watchdog and hard deadline outside RAF so throttled WebViews never get stuck on splash
    watchdogId = setInterval(() => {
      if (!isAliveRef.current || isFinishingRef.current) return;
      const elapsed = getElapsedMs();
      if (elapsed >= SPLASH_DURATION_MS) {
        removeUnlockListeners();
        triggerExitToHome();
        return;
      }
      const sec = Math.max(1, Math.ceil((SPLASH_DURATION_MS - elapsed) / 1000));
      if (sec !== lastSecondShown) {
        lastSecondShown = sec;
        setTimeLeft(sec);
        playClockTick();
      }
    }, 250);

    hardDeadlineTimer = setTimeout(() => {
      if (isAliveRef.current && !isFinishingRef.current) {
        removeUnlockListeners();
        triggerExitToHome();
      }
    }, isFireTV ? SPLASH_DURATION_MS + 4000 : SPLASH_DURATION_MS + 350);

    if (isFireTV) {
      // On Fire TV: paint logo & 10 cleanly first, anchor clock after initial paint, and mount Home behind splash once settled
      firstPaintTimer = setTimeout(() => {
        if (!clockStarted && isAliveRef.current && !isFinishingRef.current) {
          clockStarted = true;
          lastSamplePerfMs = performance.now();
        }
        notifyFirstPaintedOnce();
      }, 600);

      rafId = requestAnimationFrame(() => {
        if (!isAliveRef.current || isFinishingRef.current) return;
        rafInnerId = requestAnimationFrame(() => {
          if (!isAliveRef.current || isFinishingRef.current) return;
          clockStarted = true;
          lastSamplePerfMs = performance.now();
          startSynchronizedAudioAfterPaint();
          fireTvStageTimer = setTimeout(() => {
            notifyFirstPaintedOnce();
          }, 350);
          rafId = requestAnimationFrame(updateFrame);
        });
      });
    } else {
      firstPaintTimer = setTimeout(() => {
        notifyFirstPaintedOnce();
      }, 120);

      rafId = requestAnimationFrame(() => {
        if (!isAliveRef.current || isFinishingRef.current) return;
        notifyFirstPaintedOnce();
        startSynchronizedAudioAfterPaint();
        rafId = requestAnimationFrame(updateFrame);
      });
    }

    return () => {
      isAliveRef.current = false;
      cancelAnimationFrame(rafId);
      cancelAnimationFrame(rafInnerId);
      if (firstPaintTimer) clearTimeout(firstPaintTimer);
      if (fireTvStageTimer) clearTimeout(fireTvStageTimer);
      if (watchdogId) clearInterval(watchdogId);
      if (hardDeadlineTimer) clearTimeout(hardDeadlineTimer);
      if (exitTimeoutRef.current) clearTimeout(exitTimeoutRef.current);
      removeUnlockListeners();
      window.removeEventListener('pagehide', stopAllAudio);
      window.removeEventListener('achour_native_pause', stopAllAudio);
      window.removeEventListener('achour_native_stop', stopAllAudio);
      document.removeEventListener('visibilitychange', handleVisibilityOrHide);
      window.removeEventListener('achour_native_resume', handleVisibilityOrHide);
      stopAllAudio();
      recordStartupDiag('react_splash', 'REACT_SPLASH_UNMOUNT', `isPreview=${isPreview} isFireTv=${isFireTV}`);
    };
  }, [isFireTV, splashStyle, soundTrack, stopAllAudio, triggerExitToHome]);

  return (
    <div
      className="fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-[#020205] select-none overflow-hidden font-sans"
      style={
        isFireTV
          ? { opacity: 1, pointerEvents: 'auto' }
          : {
              opacity: isExiting ? 0 : 1,
              transition: `opacity ${EXIT_FADE_MS}ms ease-out`,
              pointerEvents: isExiting ? 'none' : 'auto',
              contain: 'layout style paint',
            }
      }
    >
      <div className="absolute inset-0 pointer-events-none overflow-hidden flex items-center justify-center">
        {activeStyle === 'royal_gold_particles' && (
          <div
            className="absolute w-[760px] h-[760px] rounded-full achour-splash-pulse"
            style={{
              background:
                'radial-gradient(circle at center, rgba(255,215,0,0.34) 0%, rgba(124,77,255,0.22) 38%, rgba(255,75,75,0.12) 58%, transparent 74%)',
            }}
          />
        )}

        {activeStyle === 'holographic_crown' && (
          <div
            className="absolute w-[620px] h-[620px] rounded-full border border-cyan-400/35 opacity-65 achour-splash-spin"
            style={{
              background:
                'radial-gradient(circle at center, rgba(0,229,255,0.28) 0%, rgba(124,77,255,0.2) 55%, transparent 80%)',
            }}
          />
        )}

        {activeStyle === 'diamond_beam_pulse' && (
          <div
            className="absolute w-[680px] h-[680px] rounded-full opacity-60 achour-splash-spin-rev"
            style={{
              background:
                'radial-gradient(circle at center, rgba(255,215,0,0.32) 0%, rgba(0,176,255,0.24) 40%, rgba(124,77,255,0.16) 60%, transparent 76%)',
            }}
          />
        )}

        {activeStyle === 'cyber_pulsar' && (
          <div
            className="absolute w-[560px] h-[560px] rounded-3xl rotate-45 border-2 border-emerald-400/40 achour-splash-pulse"
            style={{
              background:
                'radial-gradient(circle at center, rgba(0,230,118,0.25) 0%, rgba(0,176,255,0.2) 60%, transparent 82%)',
            }}
          />
        )}

        {activeStyle === 'cinematic_epic_zoom' && (
          <div
            className="absolute inset-0 achour-splash-pulse"
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(147,51,234,0.35) 0%, rgba(219,39,119,0.2) 48%, transparent 78%)',
            }}
          />
        )}

        {activeStyle === 'fireworks_party' && (
          <div
            className="absolute w-[720px] h-[720px] rounded-full achour-splash-pulse"
            style={{
              background:
                'radial-gradient(circle at center, rgba(255,64,129,0.35) 0%, rgba(255,213,79,0.28) 45%, transparent 74%)',
            }}
          />
        )}

        {activeStyle === 'matrix_neon_rain' && (
          <div className="absolute inset-0 bg-[radial-gradient(#00e5ff_1px,transparent_1px)] [background-size:24px_24px] opacity-25 achour-splash-pulse" />
        )}

        {activeStyle === 'laser_pulse_grid' && (
          <div
            className="absolute w-[760px] h-[760px] rounded-full border border-red-500/35 achour-splash-spin"
            style={{
              background:
                'radial-gradient(circle at center, rgba(255,75,75,0.24) 0%, rgba(255,140,0,0.12) 48%, transparent 74%)',
            }}
          />
        )}

        {activeStyle === 'supernova_explosion' && (
          <div
            className="absolute w-[750px] h-[750px] rounded-full achour-splash-pulse"
            style={{
              background:
                'radial-gradient(circle at center, rgba(255,140,0,0.4) 0%, rgba(124,77,255,0.28) 52%, transparent 76%)',
            }}
          />
        )}

        {activeStyle === 'golden_fire_phoenix' && (
          <div
            className="absolute w-[720px] h-[720px] rounded-full achour-splash-pulse"
            style={{
              background:
                'radial-gradient(circle at center, rgba(255,215,0,0.38) 0%, rgba(255,110,64,0.3) 45%, transparent 75%)',
            }}
          />
        )}

        {particles.map((p, i) => (
          <div
            key={i}
            className="absolute w-2 h-2 rounded-full achour-splash-particle"
            style={{
              left: `${p.leftPct}%`,
              top: `${p.topPct}%`,
              backgroundColor: p.color,
              ['--dx' as any]: `${p.dx}px`,
              ['--dy' as any]: `${p.dy}px`,
              ['--dur' as any]: `${p.dur}s`,
              animationDelay: `${p.delay}s`,
            }}
          />
        ))}
      </div>

      <div className="relative flex flex-col items-center justify-center z-10 max-w-[90vw] px-3">
        <div
          className="relative mb-3 sm:mb-4 shadow-[0_15px_40px_rgba(0,0,0,0.85)] rounded-[20px] sm:rounded-[24px] p-0.5 sm:p-1 bg-gradient-to-br from-amber-400/55 via-purple-600/40 to-blue-500/55 achour-splash-logo-float"
        >
          <div className="w-24 h-24 sm:w-28 sm:h-28 md:w-36 md:h-36 rounded-[18px] sm:rounded-[22px] overflow-hidden bg-[#0b0d14] flex items-center justify-center relative">
            <img
              src={logoSrc}
              alt="Achour Player"
              loading="eager"
              decoding="sync"
              fetchPriority="high"
              className="relative z-10 w-full h-full object-cover opacity-100"
              style={isFireTV ? { opacity: 1, visibility: 'visible', backfaceVisibility: 'hidden' } : undefined}
            />
            <div className="absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/30 to-transparent pointer-events-none z-20 achour-splash-sweep" />
          </div>
        </div>

        <div dir="ltr" className="flex flex-wrap justify-center mb-4 sm:mb-5">
          {BRAND_LETTERS.map((item, index) => (
            <span
              key={index}
              className={`text-lg sm:text-2xl md:text-3xl font-semibold tracking-wide sm:tracking-wider mx-[1px] sm:mx-1 inline-block achour-splash-letter ${item.char === ' ' ? 'w-2 sm:w-3' : ''}`}
              style={{
                color: item.color,
                textShadow: isLowEnd ? `0 0 10px ${item.color}99` : `0 0 16px ${item.color}, 0 0 28px ${item.color}66`,
                animationDelay: `${index * 70}ms`,
              }}
            >
              {item.char}
            </span>
          ))}
        </div>

        <div className="relative w-16 h-16 sm:w-20 sm:h-20 flex items-center justify-center">
          <svg
            className={`absolute inset-0 w-full h-full ${
              activeStyle === 'laser_pulse_grid' ? 'achour-splash-spin-fast' : 'achour-splash-spin'
            }`}
            viewBox="0 0 100 100"
          >
            <defs>
              <linearGradient id="rainbowDottedGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#ff4b4b" />
                <stop offset="20%" stopColor="#ff8c00" />
                <stop offset="40%" stopColor="#ffd700" />
                <stop offset="60%" stopColor="#00e676" />
                <stop offset="80%" stopColor="#00b0ff" />
                <stop offset="100%" stopColor="#7c4dff" />
              </linearGradient>
            </defs>
            <circle
              cx="50"
              cy="50"
              r="40"
              fill="none"
              stroke="rgba(255, 255, 255, 0.14)"
              strokeWidth="5"
              strokeDasharray="4 8"
              strokeLinecap="round"
            />
            <circle
              ref={progressCircleRef}
              cx="50"
              cy="50"
              r="40"
              fill="none"
              stroke="url(#rainbowDottedGrad)"
              strokeWidth="7"
              strokeDasharray={String(RING_CIRCUMFERENCE)}
              strokeDashoffset={String(RING_CIRCUMFERENCE)}
              strokeLinecap="round"
            />
          </svg>
          <div className="flex flex-col items-center justify-center z-10">
            <span
              className="text-xl sm:text-2xl font-semibold font-sans tabular-nums leading-none"
              style={{
                color: NUMBER_COLORS[timeLeft % NUMBER_COLORS.length],
                textShadow: `0 0 12px ${NUMBER_COLORS[timeLeft % NUMBER_COLORS.length]}`,
              }}
            >
              {timeLeft}
            </span>
            <span className="text-[7px] sm:text-[8px] uppercase tracking-widest text-white/60 font-medium mt-0.5">
              SEC
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
