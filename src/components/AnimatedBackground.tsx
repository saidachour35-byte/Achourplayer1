
import React, { useEffect, useMemo, useRef } from 'react';
import { AppSettings } from '../types';
import { APP_BACKGROUNDS } from '../utils/themeManager';
import { isFireTVDevice } from '../utils/players';

export default function AnimatedBackground({
  settings,
  onBackgroundReady,
}: {
  settings?: AppSettings | any;
  onBackgroundReady?: () => void;
}) {
  const isFireTV = useMemo(() => isFireTVDevice(), []);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const readyNotifiedRef = useRef(false);
  const customBg = settings?.customBackground;
  const customUrl =
    typeof customBg === 'string' && customBg.trim()
      ? customBg.trim()
      : customBg && typeof customBg === 'object' && customBg.url
      ? String(customBg.url)
      : null;
  const isCustomVideo =
    Boolean(customBg && typeof customBg === 'object' && customBg.type === 'video' && customUrl);

  const bgConfig = useMemo(() => {
    const styleId = settings?.backgroundStyle || 'bg-raouche-rocks-beirut';
    return APP_BACKGROUNDS.find((b) => b.id === styleId) || APP_BACKGROUNDS[0];
  }, [settings?.backgroundStyle]);

  const activeImageUrl = customUrl && !isCustomVideo ? customUrl : bgConfig?.imageUrl || null;

  const notifyReady = React.useCallback(() => {
    if (readyNotifiedRef.current) return;
    readyNotifiedRef.current = true;
    onBackgroundReady?.();
  }, [onBackgroundReady]);

  const isLocalImageAsset = Boolean(
    !isCustomVideo &&
    activeImageUrl &&
    !/^https?:\/\//i.test(activeImageUrl)
  );

  useEffect(() => {
    if (!onBackgroundReady || readyNotifiedRef.current) return;
    // Never block startup on remote network images or custom videos; gradient backdrop renders cleanly immediately
    if (!isLocalImageAsset) {
      notifyReady();
      return;
    }
    const el = imgRef.current;
    if (el && el.complete) {
      if (typeof el.decode === 'function') {
        el.decode().catch(() => {}).finally(notifyReady);
      } else {
        notifyReady();
      }
    }
  }, [isLocalImageAsset, activeImageUrl, onBackgroundReady, notifyReady]);

  // backgroundOpacity controls the dark dimming scrim overlay (0% = natural photo, 62% = balanced default, 100% = full dim)
  const dimmingOpacity =
    typeof settings?.backgroundOpacity === 'number' && !Number.isNaN(settings.backgroundOpacity)
      ? Math.max(0, Math.min(100, settings.backgroundOpacity)) / 100
      : 0.62;

  return (
    <div
      className="fixed inset-0 pointer-events-none z-0 overflow-hidden bg-[#020205]"
      style={{ background: bgConfig?.previewGradient || '#020205' }}
    >
      {isCustomVideo && customUrl ? (
        <video
          key={customUrl}
          src={customUrl}
          autoPlay
          loop
          muted
          playsInline
          className="absolute inset-0 w-full h-full object-cover"
        />
      ) : (
        activeImageUrl && (
          <img
            ref={imgRef}
            key={activeImageUrl}
            src={activeImageUrl}
            alt={bgConfig?.nameEn || 'Background'}
            loading={isFireTV ? 'eager' : undefined}
            decoding="async"
            onLoad={(e) => {
              if (!onBackgroundReady || readyNotifiedRef.current) return;
              const img = e.currentTarget;
              if (typeof img.decode === 'function') {
                img.decode().catch(() => {}).finally(notifyReady);
              } else {
                notifyReady();
              }
            }}
            onError={notifyReady}
            className={`absolute inset-0 w-full h-full object-cover ${isFireTV ? '' : 'transition-opacity duration-500'}`}
          />
        )
      )}
      <div
        className={`absolute inset-0 bg-black pointer-events-none ${isFireTV ? '' : 'transition-opacity duration-300'}`}
        style={{ opacity: dimmingOpacity }}
      />
    </div>
  );
}
