import React from 'react';
import { Tv, Radio, Wifi, Subtitles as SubtitleIcon, Volume2, Zap, Maximize2 } from 'lucide-react';
import { LiveBarStyle } from '../types';
import { RollingResolutionText } from './RollingResolutionText';

export interface LiveBarAudioMeta {
  codec?: string;
  channelLabel?: string;
  lang?: string;
  bitrate?: number;
}

export interface LiveInfoBarRenderProps {
  barStyle: Exclude<LiveBarStyle, 'default'>;
  channelNumber: string;
  channelName: string;
  categoryName?: string;
  liveBarLogoUrl: string;
  logoFailed: boolean;
  onLogoError: () => void;
  logoKey: string;
  currentProg: any;
  nextProg: any;
  currentProgPercent: number;
  currentProgRemainingMins: number | null;
  formatTimeHHMM: (d: any) => string;
  formattedClockTime: string;
  formattedClockDate: string;
  confirmedResolution: string;
  audioMeta?: LiveBarAudioMeta | null;
  hasSubtitles?: boolean;
  isLiveCompact: boolean;
  isLiveFull: boolean;
  isRtl: boolean;
  onOpenQuality?: (el?: HTMLElement | null) => void;
  onOpenAspect?: (el?: HTMLElement | null) => void;
  currentQualityLabel?: string;
  currentAspectLabel?: string;
}

function buildRealAudioBadges(audioMeta?: LiveBarAudioMeta | null): string[] {
  if (!audioMeta) return [];
  const badges: string[] = [];
  if (audioMeta.codec) {
    const c = audioMeta.codec.toUpperCase();
    badges.push(c.includes('EAC3') || c.includes('EC-3') ? 'Dolby Digital+' : c.includes('AC3') ? 'Dolby Digital' : c);
  }
  if (audioMeta.channelLabel) {
    badges.push(audioMeta.channelLabel);
  }
  if (audioMeta.lang && audioMeta.lang.length <= 12) {
    badges.push(audioMeta.lang.toUpperCase());
  }
  if (typeof audioMeta.bitrate === 'number' && audioMeta.bitrate > 0) {
    badges.push(`${Math.round(audioMeta.bitrate / 1000)} kbps`);
  }
  return badges;
}

export const CustomLiveInfoBar: React.FC<LiveInfoBarRenderProps> = ({
  barStyle,
  channelNumber,
  channelName,
  categoryName,
  liveBarLogoUrl,
  logoFailed,
  onLogoError,
  logoKey,
  currentProg,
  nextProg,
  currentProgPercent,
  currentProgRemainingMins,
  formatTimeHHMM,
  formattedClockTime,
  formattedClockDate,
  confirmedResolution,
  audioMeta,
  hasSubtitles,
  isLiveCompact,
  isLiveFull,
  isRtl,
  onOpenQuality,
  onOpenAspect,
  currentQualityLabel,
  currentAspectLabel,
}) => {
  const realAudioBadges = buildRealAudioBadges(audioMeta);
  const progressWidthPct = currentProg ? Math.max(4, Math.min(100, currentProgPercent || 5)) : 0;
  const roundedPct = currentProg && Number.isFinite(currentProgPercent) ? Math.round(currentProgPercent) : null;
  const cleanCategory = (categoryName || '').trim();
  const hasProgTimes = Boolean(currentProg?.start && currentProg?.stop);
  const timeRangeText = hasProgTimes ? `${formatTimeHHMM(currentProg.start)} - ${formatTimeHHMM(currentProg.stop)}` : '';
  const remainingText =
    currentProgRemainingMins !== null
      ? isRtl
        ? `متبقي ${currentProgRemainingMins} دقيقة`
        : `${currentProgRemainingMins} min remaining`
      : '';
  const noProgText = isRtl ? 'لا تتوفر بيانات برنامج حالية' : 'No program information available';

  const renderChannelLogo = (imgClass: string, fallbackIconClass: string) =>
    liveBarLogoUrl && !logoFailed ? (
      <img
        key={logoKey}
        src={liveBarLogoUrl}
        alt=""
        referrerPolicy="no-referrer"
        className={imgClass}
        onError={onLogoError}
      />
    ) : (
      <Tv className={fallbackIconClass} />
    );

  // =========================================================================
  // STYLE 2: ORBITAL GLASS (orb-glass) — Theme-synced Reference 1
  // Circular glowing theme orb on left + dark frosted EPG bar + angled telemetry wing on right
  // =========================================================================
  if (barStyle === 'orb-glass') {
    const orbSize = isLiveCompact
      ? 'w-20 h-20 sm:w-24 sm:h-24'
      : isLiveFull
      ? 'w-24 h-24 sm:w-32 sm:h-32'
      : 'w-22 h-22 sm:w-28 sm:h-28';

    return (
      <div className="w-full flex flex-col items-stretch">
        <div className="relative w-full flex items-center min-w-0">
          {/* Left Circular Glowing Channel Orb (Theme-Synced Ring & Halo) */}
          <div
            className={`${orbSize} shrink-0 relative z-20 rounded-full p-[2.5px] bg-[linear-gradient(135deg,var(--theme-luminous,#f5e6a8),var(--theme-primary,#d4af37),var(--theme-secondary,#8c6a1d))] shadow-[0_0_24px_var(--theme-glow,rgba(212,175,55,0.45)),0_10px_28px_rgba(0,0,0,0.75)] flex items-center justify-center`}
          >
            <div className="w-full h-full rounded-full bg-[radial-gradient(circle_at_30%_25%,rgba(var(--theme-rgb,212,175,55),0.20),rgba(8,11,19,0.97)_70%)] border border-white/20 flex flex-col items-center justify-center px-2 py-1 text-center overflow-hidden">
              <span className="inline-flex items-center gap-1 px-1.5 py-[1px] rounded-full bg-emerald-500/20 border border-emerald-400/50 text-[8px] sm:text-[9px] font-semibold text-emerald-300 tracking-wide leading-none">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                <span>{isRtl ? 'مباشر • LIVE' : 'LIVE'}</span>
              </span>
              <span
                className={`font-sans font-bold tabular-nums achour-glossy-title leading-none mt-1 ${
                  isLiveCompact ? 'text-base sm:text-xl' : 'text-xl sm:text-3xl'
                }`}
              >
                {channelNumber}
              </span>
              <div
                className={`mt-1 flex items-center justify-center rounded-lg bg-white/5 px-1.5 py-0.5 overflow-hidden ${
                  isLiveCompact ? 'h-5 max-w-[54px]' : 'h-6 sm:h-7 max-w-[74px]'
                }`}
              >
                {renderChannelLogo('max-h-full max-w-full object-contain', 'w-4 h-4 text-zinc-200')}
              </div>
            </div>
          </div>

          {/* Center + Right Joined Translucent Wings (Theme-Synced Tint & Border) */}
          <div className="flex-1 min-w-0 -ml-5 sm:-ml-6 flex flex-col sm:flex-row items-stretch rounded-2xl sm:rounded-3xl border border-[rgba(var(--theme-rgb,212,175,55),0.4)] bg-[linear-gradient(135deg,rgba(var(--theme-rgb,212,175,55),0.14)_0%,rgba(10,13,22,0.9)_38%,rgba(7,9,15,0.94)_100%)] backdrop-blur-md shadow-[0_14px_38px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.28)] overflow-hidden">
            {/* Center EPG Panel */}
            <div
              className={`flex-1 min-w-0 flex flex-col justify-center ${
                isLiveCompact
                  ? 'pl-7 pr-3 py-2 sm:pl-9 sm:pr-4 sm:py-2.5'
                  : 'pl-8 pr-3.5 py-2.5 sm:pl-10 sm:pr-5 sm:py-3.5'
              }`}
            >
              {/* Top: Channel Name + Real Category Tag */}
              <div className="flex items-center justify-between gap-2 min-w-0">
                <span
                  className={`font-semibold text-zinc-100 uppercase tracking-wide truncate ${
                    isLiveCompact ? 'text-[10px] sm:text-xs' : 'text-xs sm:text-sm'
                  }`}
                >
                  {channelName}
                </span>
                {cleanCategory && (
                  <span
                    className={`hidden sm:inline-block shrink-0 text-[var(--theme-luminous,#f5e6a8)] font-medium truncate max-w-[38%] ${
                      isLiveCompact ? 'text-[10px]' : 'text-xs'
                    }`}
                  >
                    [ {cleanCategory} ]
                  </span>
                )}
              </div>

              {/* Current Program Title */}
              <div className="flex items-center justify-between gap-2 mt-0.5 min-w-0">
                <h2
                  className={`font-bold achour-glossy-title truncate leading-snug ${
                    isLiveCompact ? 'text-xs sm:text-base' : 'text-sm sm:text-xl'
                  }`}
                >
                  {currentProg?.title || noProgText}
                </h2>
              </div>

              {/* Theme Luminous Progress Bar + Real Start/End + Remaining Mins */}
              <div className={`w-full flex items-center gap-2.5 ${isLiveCompact ? 'mt-1.5' : 'mt-2'}`}>
                <div className="relative flex-1 min-w-0 h-1.5 sm:h-2 rounded-full bg-white/15 overflow-visible">
                  <div
                    className="h-full rounded-full bg-[linear-gradient(90deg,var(--theme-secondary,#8c6a1d),var(--theme-primary,#d4af37),var(--theme-luminous,#f5e6a8))] shadow-[0_0_12px_var(--theme-glow,rgba(212,175,55,0.65))] transition-all duration-300 relative"
                    style={{ width: `${progressWidthPct}%` }}
                  >
                    {currentProg && (
                      <span className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 w-2.5 h-2.5 rounded-full bg-white border-2 border-[var(--theme-luminous,#f5e6a8)] shadow-[0_0_10px_var(--theme-glow,rgba(212,175,55,0.85))]" />
                    )}
                  </div>
                </div>
                {timeRangeText && (
                  <span
                    dir="ltr"
                    className={`font-sans tabular-nums achour-glossy-info whitespace-nowrap shrink-0 ${
                      isLiveCompact ? 'text-[9px] sm:text-[11px]' : 'text-[10px] sm:text-xs'
                    }`}
                  >
                    {timeRangeText}
                  </span>
                )}
                {remainingText && (
                  <span
                    className={`font-sans tabular-nums text-[var(--theme-luminous,#f5e6a8)] whitespace-nowrap shrink-0 ${
                      isLiveCompact ? 'text-[9px] sm:text-[11px]' : 'text-[10px] sm:text-xs'
                    }`}
                  >
                    {remainingText}
                  </span>
                )}
              </div>

              {/* Real Next EPG Program Strip */}
              {nextProg?.title && (
                <div className="mt-1.5 flex items-center gap-2 px-2.5 py-1 rounded-xl bg-white/[0.06] border border-[rgba(var(--theme-rgb,212,175,55),0.22)] min-w-0">
                  <span className="text-[10px] font-semibold text-[var(--theme-luminous,#f5e6a8)] whitespace-nowrap shrink-0">
                    {isRtl ? 'القادم • NEXT' : 'NEXT'}
                  </span>
                  {nextProg.start && (
                    <span dir="ltr" className="text-[10px] sm:text-xs font-sans tabular-nums text-zinc-300 shrink-0">
                      {formatTimeHHMM(nextProg.start)}
                    </span>
                  )}
                  <span className="text-[11px] sm:text-xs text-zinc-100 truncate">{nextProg.title}</span>
                </div>
              )}
            </div>

            {/* Right Angled Telemetry & Clock Wing */}
            <div
              className={`sm:[clip-path:polygon(12px_0,100%_0,100%_100%,0_100%)] bg-[linear-gradient(145deg,rgba(var(--theme-rgb,212,175,55),0.18)_0%,rgba(11,15,25,0.96)_60%,rgba(7,9,16,0.98)_100%)] border-t sm:border-t-0 sm:border-l border-[rgba(var(--theme-rgb,212,175,55),0.28)] flex sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-2 shrink-0 ${
                isLiveCompact
                  ? 'px-3 py-1.5 sm:pl-6 sm:pr-4 sm:py-2 min-w-[140px] sm:min-w-[175px]'
                  : 'px-3.5 py-2 sm:pl-7 sm:pr-5 sm:py-3 min-w-[160px] sm:min-w-[225px]'
              }`}
            >
              <div className="flex flex-col items-start sm:items-end">
                <span
                  dir="ltr"
                  className={`font-sans font-bold tabular-nums achour-glossy-title leading-none ${
                    isLiveCompact ? 'text-base sm:text-xl' : 'text-xl sm:text-3xl'
                  }`}
                >
                  {formattedClockTime}
                </span>
                <span className="text-[10px] sm:text-xs font-sans tabular-nums achour-glossy-info mt-1 whitespace-nowrap">
                  {formattedClockDate}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-1.5 mt-0.5">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenQuality?.(e.currentTarget);
                  }}
                  data-tv-focusable="true"
                  data-tv-live-item="quality"
                  data-tv-live-btn="quality"
                  data-tv-focus-inset="true"
                  tabIndex={0}
                  className="px-2 py-0.5 rounded-md border border-[rgba(var(--theme-rgb,212,175,55),0.55)] bg-[rgba(var(--theme-rgb,212,175,55),0.18)] hover:bg-[rgba(var(--theme-rgb,212,175,55),0.35)] text-[10px] sm:text-xs font-semibold tabular-nums text-white inline-flex items-center gap-1 transition-colors focus:outline-none shrink-0"
                  title={isRtl ? 'جودة الصورة' : 'Quality'}
                >
                  <Zap className="w-3 h-3 text-[var(--theme-luminous,#f5e6a8)] shrink-0" />
                  <span>{currentQualityLabel || (isRtl ? 'الجودة' : 'Quality')}</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenAspect?.(e.currentTarget);
                  }}
                  data-tv-focusable="true"
                  data-tv-live-item="aspect"
                  data-tv-live-btn="aspect"
                  data-tv-focus-inset="true"
                  tabIndex={0}
                  className="px-2 py-0.5 rounded-md border border-white/20 bg-white/10 hover:bg-white/20 text-[10px] sm:text-xs font-semibold text-white inline-flex items-center gap-1 transition-colors focus:outline-none shrink-0"
                  title={isRtl ? 'أبعاد الصورة' : 'Aspect Ratio'}
                >
                  <Maximize2 className="w-3 h-3 text-white shrink-0" />
                  <span>{currentAspectLabel || (isRtl ? 'الأبعاد' : 'Aspect')}</span>
                </button>
                {confirmedResolution && (
                  <span className="px-2 py-0.5 rounded-md border border-[rgba(var(--theme-rgb,212,175,55),0.55)] bg-[rgba(var(--theme-rgb,212,175,55),0.18)] text-[10px] sm:text-xs font-semibold tabular-nums">
                    <RollingResolutionText value={confirmedResolution} />
                  </span>
                )}
                {realAudioBadges.slice(0, 2).map((badge, idx) => (
                  <span
                    key={idx}
                    className="px-1.5 py-0.5 rounded-md border border-white/20 bg-white/10 text-[9px] sm:text-[10px] font-medium text-zinc-100 whitespace-nowrap"
                  >
                    {badge}
                  </span>
                ))}
                {hasSubtitles && (
                  <span className="px-1.5 py-0.5 rounded-md border border-[rgba(var(--theme-rgb,212,175,55),0.35)] bg-white/10 text-[9px] sm:text-[10px] text-zinc-100 inline-flex items-center gap-1">
                    <SubtitleIcon className="w-3 h-3 text-[var(--theme-luminous,#f5e6a8)]" />
                    <span>CC</span>
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // STYLE 3: HEX ARENA (hex-arena) — Theme-synced Reference 2
  // Dual-glow theme double capsule left + notched center panel + oval telemetry pod right
  // =========================================================================
  if (barStyle === 'hex-arena') {
    return (
      <div className="w-full flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:gap-2.5 min-w-0">
        {/* Left Dual-Glow Chamfered Number + Circular Channel Lens */}
        <div className="shrink-0 flex items-center rounded-2xl sm:rounded-[26px] p-[1.5px] bg-[linear-gradient(110deg,var(--theme-luminous,#f5e6a8),var(--theme-primary,#d4af37),var(--theme-secondary,#8c6a1d))] shadow-[0_0_22px_var(--theme-glow,rgba(212,175,55,0.38))]">
          <div
            className={`flex items-center rounded-[15px] sm:rounded-[24px] bg-[linear-gradient(160deg,rgba(var(--theme-rgb,212,175,55),0.16),rgba(10,13,23,0.95)_55%)] backdrop-blur-md ${
              isLiveCompact ? 'px-2.5 py-1.5 gap-2' : 'px-3.5 py-2 sm:px-4 sm:py-2.5 gap-3'
            }`}
          >
            <span
              className={`font-sans font-bold tabular-nums achour-glossy-text ${
                isLiveCompact ? 'text-lg sm:text-2xl' : 'text-2xl sm:text-4xl'
              }`}
            >
              {channelNumber}
            </span>

            <div
              className={`rounded-full border border-[rgba(var(--theme-rgb,212,175,55),0.55)] bg-[radial-gradient(circle_at_30%_30%,rgba(var(--theme-rgb,212,175,55),0.18),rgba(10,14,24,0.95)_72%)] flex flex-col items-center justify-center px-2 py-1 shadow-[inset_0_0_12px_rgba(var(--theme-rgb,212,175,55),0.22)] ${
                isLiveCompact ? 'w-14 h-14 sm:w-16 sm:h-16' : 'w-16 h-16 sm:w-20 sm:h-20'
              }`}
            >
              <span className="inline-flex items-center gap-1 px-1.5 py-[1px] rounded-full bg-emerald-500/20 border border-emerald-400/50 text-[7px] sm:text-[8px] font-semibold text-emerald-300 leading-none">
                <span className="w-1 h-1 rounded-full bg-emerald-400" />
                <span>{isRtl ? 'مباشر' : 'LIVE'}</span>
              </span>
              <div className={`mt-1 flex items-center justify-center overflow-hidden ${isLiveCompact ? 'h-6 w-10' : 'h-8 w-12'}`}>
                {renderChannelLogo('max-h-full max-w-full object-contain', 'w-4 h-4 text-zinc-200')}
              </div>
            </div>
          </div>
        </div>

        {/* Center Notched Broadcast EPG Card */}
        <div className="flex-1 min-w-0 rounded-2xl sm:rounded-3xl border border-[rgba(var(--theme-rgb,212,175,55),0.32)] bg-[linear-gradient(180deg,rgba(var(--theme-rgb,212,175,55),0.12)_0%,rgba(11,15,25,0.9)_35%,rgba(8,11,18,0.94)_100%)] backdrop-blur-md shadow-[0_12px_32px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.24)] relative overflow-hidden">
          <div className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-2/5 h-[3px] rounded-b-full bg-[linear-gradient(90deg,transparent,var(--theme-luminous,#f5e6a8),transparent)]" />
          <div
            className={`flex flex-col justify-center ${
              isLiveCompact ? 'px-3 py-2 sm:px-4 sm:py-2.5' : 'px-4 py-2.5 sm:px-5 sm:py-3.5'
            }`}
          >
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className={`font-semibold text-zinc-200 uppercase tracking-wide truncate ${isLiveCompact ? 'text-[10px] sm:text-xs' : 'text-xs sm:text-sm'}`}>
                {channelName}
              </span>
              {cleanCategory && (
                <span className="hidden md:inline-block text-[10px] text-[var(--theme-luminous,#f5e6a8)] truncate max-w-[35%]">
                  {cleanCategory}
                </span>
              )}
            </div>

            <h2
              className={`font-bold achour-glossy-title truncate leading-snug mt-0.5 ${
                isLiveCompact ? 'text-xs sm:text-base' : 'text-sm sm:text-xl'
              }`}
            >
              {currentProg?.title || noProgText}
            </h2>

            {/* Theme Gradient Progress Bar + Real Start/Stop & Remaining Mins */}
            <div className={`w-full flex items-center gap-2.5 ${isLiveCompact ? 'mt-1.5' : 'mt-2'}`}>
              <div className="relative flex-1 min-w-0 h-1.5 sm:h-2 rounded-full bg-white/15 overflow-visible">
                <div
                  className="h-full rounded-full bg-[linear-gradient(90deg,var(--theme-secondary,#8c6a1d),var(--theme-primary,#d4af37),var(--theme-luminous,#f5e6a8))] shadow-[0_0_10px_var(--theme-glow,rgba(212,175,55,0.6))] transition-all duration-300 relative"
                  style={{ width: `${progressWidthPct}%` }}
                >
                  {currentProg && (
                    <span className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 w-2.5 h-2.5 rounded-full bg-white border-2 border-[var(--theme-primary,#d4af37)] shadow-[0_0_8px_var(--theme-glow,rgba(212,175,55,0.85))]" />
                  )}
                </div>
              </div>
              {timeRangeText && (
                <span dir="ltr" className={`font-sans tabular-nums achour-glossy-info whitespace-nowrap shrink-0 ${isLiveCompact ? 'text-[9px] sm:text-[11px]' : 'text-[10px] sm:text-xs'}`}>
                  {timeRangeText}
                </span>
              )}
              {remainingText && (
                <span className={`font-sans tabular-nums text-[var(--theme-luminous,#f5e6a8)] whitespace-nowrap shrink-0 ${isLiveCompact ? 'text-[9px] sm:text-[11px]' : 'text-[10px] sm:text-xs'}`}>
                  {remainingText}
                </span>
              )}
            </div>

            {nextProg?.title && (
              <div className="mt-1 flex items-center gap-1.5 text-[10px] sm:text-xs text-zinc-300 min-w-0">
                <span className="text-[var(--theme-luminous,#f5e6a8)] font-semibold shrink-0">{isRtl ? 'التالي:' : 'NEXT:'}</span>
                {nextProg.start && (
                  <span dir="ltr" className="font-sans tabular-nums text-zinc-300 shrink-0">
                    {formatTimeHHMM(nextProg.start)}
                  </span>
                )}
                <span className="truncate text-zinc-100">{nextProg.title}</span>
              </div>
            )}
          </div>
        </div>

        {/* Right Glowing Oval Telemetry & Clock Pod */}
        <div className="shrink-0 rounded-2xl sm:rounded-full p-[1.5px] bg-[linear-gradient(135deg,var(--theme-luminous,#f5e6a8),var(--theme-primary,#d4af37),var(--theme-secondary,#8c6a1d))] shadow-[0_0_22px_var(--theme-glow,rgba(212,175,55,0.34))]">
          <div
            className={`h-full rounded-[15px] sm:rounded-full bg-[linear-gradient(160deg,rgba(var(--theme-rgb,212,175,55),0.16),rgba(9,13,25,0.95)_62%)] backdrop-blur-md flex flex-row sm:flex-col items-center justify-between sm:justify-center text-center ${
              isLiveCompact
                ? 'px-3.5 py-1.5 sm:px-5 sm:py-2 min-w-[140px] sm:min-w-[165px]'
                : 'px-4 py-2 sm:px-6 sm:py-2.5 min-w-[160px] sm:min-w-[205px]'
            }`}
          >
            <div className="flex flex-col items-start sm:items-center">
              <span
                dir="ltr"
                className={`font-sans font-bold tabular-nums achour-glossy-title leading-none ${
                  isLiveCompact ? 'text-base sm:text-xl' : 'text-lg sm:text-2xl'
                }`}
              >
                {formattedClockTime}
              </span>
              <span className="text-[10px] sm:text-xs font-sans tabular-nums achour-glossy-info mt-0.5 whitespace-nowrap">
                {formattedClockDate}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-1.5 mt-0 sm:mt-1.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenQuality?.(e.currentTarget);
                }}
                data-tv-focusable="true"
                data-tv-live-item="quality"
                data-tv-live-btn="quality"
                data-tv-focus-inset="true"
                tabIndex={0}
                className="px-2 py-0.5 rounded-md border border-[rgba(var(--theme-rgb,212,175,55),0.55)] bg-[rgba(var(--theme-rgb,212,175,55),0.18)] hover:bg-[rgba(var(--theme-rgb,212,175,55),0.35)] text-[10px] sm:text-xs font-semibold text-white inline-flex items-center gap-1 transition-colors focus:outline-none shrink-0"
                title={isRtl ? 'جودة الصورة' : 'Quality'}
              >
                <Zap className="w-3 h-3 text-[var(--theme-luminous,#f5e6a8)] shrink-0" />
                <span>{currentQualityLabel || (isRtl ? 'الجودة' : 'Quality')}</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenAspect?.(e.currentTarget);
                }}
                data-tv-focusable="true"
                data-tv-live-item="aspect"
                data-tv-live-btn="aspect"
                data-tv-focus-inset="true"
                tabIndex={0}
                className="px-2 py-0.5 rounded-md border border-white/20 bg-white/10 hover:bg-white/20 text-[10px] sm:text-xs font-semibold text-white inline-flex items-center gap-1 transition-colors focus:outline-none shrink-0"
                title={isRtl ? 'أبعاد الصورة' : 'Aspect Ratio'}
              >
                <Maximize2 className="w-3 h-3 text-white shrink-0" />
                <span>{currentAspectLabel || (isRtl ? 'الأبعاد' : 'Aspect')}</span>
              </button>
              {confirmedResolution && (
                <span className="px-2 py-0.5 rounded-md border border-[rgba(var(--theme-rgb,212,175,55),0.55)] bg-[rgba(var(--theme-rgb,212,175,55),0.18)] text-[10px] sm:text-xs font-semibold tabular-nums">
                  <RollingResolutionText value={confirmedResolution} />
                </span>
              )}
              {realAudioBadges.slice(0, 1).map((badge, idx) => (
                <span
                  key={idx}
                  className="px-2 py-0.5 rounded-md border border-white/20 bg-white/10 text-[9px] sm:text-[10px] text-zinc-100 whitespace-nowrap"
                >
                  {badge}
                </span>
              ))}
              <Wifi className="w-3.5 h-3.5 text-[var(--theme-luminous,#f5e6a8)] hidden sm:inline" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // STYLE 4: SPLIT HUD (split-hud) — Theme-synced Reference 3
  // Squircle badge left + Split Current/Next EPG HUD center + Sleek Telemetry Clock card right
  // =========================================================================
  if (barStyle === 'split-hud') {
    return (
      <div className="w-full flex flex-col sm:flex-row items-stretch gap-2 min-w-0">
        {/* Left Squircle Channel Badge */}
        <div
          className={`shrink-0 rounded-2xl border border-[rgba(var(--theme-rgb,212,175,55),0.45)] bg-[linear-gradient(180deg,rgba(var(--theme-rgb,212,175,55),0.2)_0%,rgba(13,17,29,0.94)_58%,rgba(8,10,16,0.96)_100%)] backdrop-blur-md shadow-[0_12px_30px_rgba(0,0,0,0.7),inset_0_1px_0_rgba(255,255,255,0.28)] flex flex-row sm:flex-col items-center justify-between sm:justify-center text-center ${
            isLiveCompact
              ? 'px-3 py-2 sm:w-22 gap-2 sm:gap-1'
              : 'px-3.5 py-2.5 sm:w-28 gap-2.5 sm:gap-1'
          }`}
        >
          <div className={`flex items-center justify-center overflow-hidden ${isLiveCompact ? 'h-6 w-12' : 'h-8 sm:h-9 w-16'}`}>
            {renderChannelLogo('max-h-full max-w-full object-contain', 'w-5 h-5 text-zinc-200')}
          </div>
          <span
            className={`font-sans font-bold tabular-nums achour-glossy-title leading-none ${
              isLiveCompact ? 'text-lg sm:text-2xl' : 'text-xl sm:text-3xl'
            }`}
          >
            {channelNumber}
          </span>
          <span className="inline-flex items-center gap-1 text-[9px] sm:text-[10px] font-semibold text-emerald-300 uppercase tracking-wider">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            <span>{isRtl ? 'مباشر' : 'LIVE'}</span>
          </span>
        </div>

        {/* Center Split Current / Next HUD */}
        <div className="flex-1 min-w-0 rounded-2xl border border-[rgba(var(--theme-rgb,212,175,55),0.36)] bg-[linear-gradient(180deg,rgba(var(--theme-rgb,212,175,55),0.12)_0%,rgba(11,16,28,0.91)_45%,rgba(8,10,16,0.94)_100%)] backdrop-blur-md shadow-[0_12px_32px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.24)] flex flex-col md:flex-row items-stretch overflow-hidden">
          {/* Main Left Pane: Channel + Current Program + Progress + Times */}
          <div
            className={`flex-1 min-w-0 flex flex-col justify-center ${
              isLiveCompact ? 'px-3 py-2 sm:px-4 sm:py-2.5' : 'px-4 py-2.5 sm:px-5 sm:py-3.5'
            }`}
          >
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className={`font-medium text-zinc-200 uppercase tracking-wide truncate ${isLiveCompact ? 'text-[10px] sm:text-xs' : 'text-xs sm:text-sm'}`}>
                {channelName}
              </span>
              {cleanCategory && (
                <span className="hidden lg:inline-block text-[10px] text-[var(--theme-luminous,#f5e6a8)] truncate max-w-[35%]">
                  {cleanCategory}
                </span>
              )}
            </div>
            <h2
              className={`font-bold achour-glossy-title truncate leading-snug mt-0.5 ${
                isLiveCompact ? 'text-xs sm:text-base' : 'text-sm sm:text-xl'
              }`}
            >
              {currentProg?.title || noProgText}
            </h2>

            <div className={`w-full flex items-center gap-2 ${isLiveCompact ? 'mt-1.5' : 'mt-2'}`}>
              <div className="relative flex-1 min-w-0 h-1.5 sm:h-2 rounded-full bg-white/15 overflow-visible">
                <div
                  className="h-full rounded-full bg-[linear-gradient(90deg,var(--theme-secondary,#8c6a1d),var(--theme-primary,#d4af37),var(--theme-luminous,#f5e6a8))] shadow-[0_0_10px_var(--theme-glow,rgba(212,175,55,0.65))] transition-all duration-300 relative"
                  style={{ width: `${progressWidthPct}%` }}
                >
                  {currentProg && (
                    <span className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 w-2.5 h-2.5 rounded-full bg-white border-2 border-[var(--theme-primary,#d4af37)] shadow-[0_0_8px_var(--theme-glow,rgba(212,175,55,0.85))]" />
                  )}
                </div>
              </div>
              {roundedPct !== null && (
                <span dir="ltr" className="text-[10px] sm:text-xs font-sans tabular-nums text-[var(--theme-luminous,#f5e6a8)] shrink-0">
                  {roundedPct}%
                </span>
              )}
            </div>

            {(timeRangeText || remainingText) && (
              <div className="mt-1 flex items-center justify-between gap-2 text-[10px] sm:text-xs font-sans tabular-nums">
                <span dir="ltr" className="achour-glossy-info whitespace-nowrap">
                  {timeRangeText}
                </span>
                {remainingText && <span className="text-[var(--theme-luminous,#f5e6a8)] whitespace-nowrap">{remainingText}</span>}
              </div>
            )}
          </div>

          {/* Right Sub-Pane: Next EPG Program */}
          <div
            className={`md:w-[34%] md:max-w-[260px] shrink-0 border-t md:border-t-0 md:border-l border-[rgba(var(--theme-rgb,212,175,55),0.22)] bg-[rgba(var(--theme-rgb,212,175,55),0.06)] flex flex-col justify-center ${
              isLiveCompact ? 'px-3 py-1.5 sm:px-3.5 sm:py-2' : 'px-3.5 py-2 sm:px-4 sm:py-3'
            }`}
          >
            <span className="text-[9px] sm:text-[10px] font-semibold uppercase tracking-wider text-[var(--theme-luminous,#f5e6a8)]">
              {isRtl ? 'التالي • NEXT' : 'NEXT'}
            </span>
            {nextProg?.title ? (
              <div className="mt-0.5 text-[11px] sm:text-xs font-medium text-zinc-100 line-clamp-2 leading-snug">
                {nextProg.start && (
                  <span dir="ltr" className="font-sans tabular-nums text-zinc-300 mr-1.5">
                    {formatTimeHHMM(nextProg.start)} ·
                  </span>
                )}
                {nextProg.title}
              </div>
            ) : (
              <span className="mt-0.5 text-[10px] sm:text-xs text-zinc-400">
                {isRtl ? 'لا تتوفر بيانات البرنامج التالي' : 'No upcoming program info'}
              </span>
            )}
          </div>
        </div>

        {/* Right Telemetry & Clock Card */}
        <div
          className={`shrink-0 rounded-2xl border border-[rgba(var(--theme-rgb,212,175,55),0.36)] bg-[linear-gradient(180deg,rgba(var(--theme-rgb,212,175,55),0.14)_0%,rgba(11,16,28,0.92)_55%)] backdrop-blur-md shadow-[0_12px_30px_rgba(0,0,0,0.7),inset_0_1px_0_rgba(255,255,255,0.22)] flex flex-row sm:flex-col justify-between sm:justify-center gap-2 ${
            isLiveCompact
              ? 'px-3 py-2 sm:min-w-[165px]'
              : 'px-4 py-2.5 sm:min-w-[210px]'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col">
              <span
                dir="ltr"
                className={`font-sans font-bold tabular-nums achour-glossy-title leading-none ${
                  isLiveCompact ? 'text-base sm:text-xl' : 'text-xl sm:text-2xl'
                }`}
              >
                {formattedClockTime}
              </span>
              <span className="text-[10px] sm:text-xs font-sans tabular-nums achour-glossy-info mt-1 whitespace-nowrap">
                {formattedClockDate}
              </span>
            </div>
            <Radio className="w-4 h-4 text-[var(--theme-luminous,#f5e6a8)] shrink-0 hidden sm:block" />
          </div>

          <div className="flex flex-wrap items-center justify-end sm:justify-between gap-1.5 pt-0 sm:pt-1.5 sm:border-t border-[rgba(var(--theme-rgb,212,175,55),0.2)]">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenQuality?.(e.currentTarget);
                }}
                data-tv-focusable="true"
                data-tv-live-item="quality"
                data-tv-live-btn="quality"
                data-tv-focus-inset="true"
                tabIndex={0}
                className="px-2 py-0.5 rounded bg-[rgba(var(--theme-rgb,212,175,55),0.18)] border border-[rgba(var(--theme-rgb,212,175,55),0.45)] hover:bg-[rgba(var(--theme-rgb,212,175,55),0.32)] text-[10px] sm:text-xs font-semibold text-white inline-flex items-center gap-1 transition-colors focus:outline-none shrink-0"
                title={isRtl ? 'جودة الصورة' : 'Quality'}
              >
                <Zap className="w-3 h-3 text-[var(--theme-luminous,#f5e6a8)] shrink-0" />
                <span>{currentQualityLabel || (isRtl ? 'الجودة' : 'Quality')}</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenAspect?.(e.currentTarget);
                }}
                data-tv-focusable="true"
                data-tv-live-item="aspect"
                data-tv-live-btn="aspect"
                data-tv-focus-inset="true"
                tabIndex={0}
                className="px-2 py-0.5 rounded bg-white/10 border border-white/20 hover:bg-white/20 text-[10px] sm:text-xs font-semibold text-white inline-flex items-center gap-1 transition-colors focus:outline-none shrink-0"
                title={isRtl ? 'أبعاد الصورة' : 'Aspect Ratio'}
              >
                <Maximize2 className="w-3 h-3 text-white shrink-0" />
                <span>{currentAspectLabel || (isRtl ? 'الأبعاد' : 'Aspect')}</span>
              </button>
            </div>
            {confirmedResolution && (
              <span className="px-1.5 py-0.5 rounded bg-[rgba(var(--theme-rgb,212,175,55),0.18)] border border-[rgba(var(--theme-rgb,212,175,55),0.45)] text-[10px] sm:text-xs font-semibold tabular-nums shrink-0">
                <RollingResolutionText value={confirmedResolution} />
              </span>
            )}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // STYLE 5: FLOATING PILL (floating-pill) — Original Theme-Synced Design 5
  // Sleek detached frosted glass capsules (circular medallion + pill EPG + pill clock/codec)
  // =========================================================================
  if (barStyle === 'floating-pill') {
    const medallionSize = isLiveCompact
      ? 'w-16 h-16 sm:w-20 sm:h-20'
      : isLiveFull
      ? 'w-22 h-22 sm:w-28 sm:h-28'
      : 'w-20 h-20 sm:w-24 sm:h-24';

    return (
      <div className="w-full flex flex-col sm:flex-row items-center gap-2 sm:gap-3 min-w-0">
        {/* Left Floating Circular Medallion + Overlapping Glossy Number Pill */}
        <div className="relative shrink-0 flex items-center justify-center">
          <div
            className={`${medallionSize} rounded-full p-2 border-2 border-[rgba(var(--theme-rgb,212,175,55),0.65)] bg-[radial-gradient(circle_at_30%_25%,rgba(var(--theme-rgb,212,175,55),0.24),rgba(9,12,20,0.94)_72%)] backdrop-blur-md shadow-[0_8px_28px_rgba(0,0,0,0.7),0_0_20px_var(--theme-glow,rgba(212,175,55,0.35))] flex items-center justify-center overflow-hidden`}
          >
            {renderChannelLogo('max-h-[72%] max-w-[82%] object-contain', 'w-6 h-6 sm:w-8 sm:h-8 text-zinc-200')}
          </div>
          <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full achour-glossy-badge text-[10px] sm:text-xs font-bold tabular-nums leading-none shadow-lg">
            {channelNumber}
          </span>
        </div>

        {/* Center Main EPG Frosted Capsule */}
        <div
          className={`flex-1 w-full min-w-0 rounded-3xl sm:rounded-full border border-[rgba(var(--theme-rgb,212,175,55),0.42)] bg-[linear-gradient(180deg,rgba(var(--theme-rgb,212,175,55),0.14)_0%,rgba(10,13,22,0.9)_45%,rgba(7,9,15,0.94)_100%)] backdrop-blur-md shadow-[0_12px_34px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.28)] flex flex-col justify-center ${
            isLiveCompact
              ? 'px-4 py-2 sm:px-6 sm:py-2.5'
              : 'px-5 py-2.5 sm:px-8 sm:py-3.5'
          }`}
        >
          <div className="flex items-center justify-between gap-3 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
              <span className={`font-semibold text-zinc-100 truncate ${isLiveCompact ? 'text-[11px] sm:text-xs' : 'text-xs sm:text-sm'}`}>
                {channelName}
              </span>
              {cleanCategory && (
                <span className="hidden md:inline-block px-2 py-0.5 rounded-full bg-[rgba(var(--theme-rgb,212,175,55),0.16)] border border-[rgba(var(--theme-rgb,212,175,55),0.35)] text-[10px] text-[var(--theme-luminous,#f5e6a8)] truncate max-w-[160px]">
                  {cleanCategory}
                </span>
              )}
            </div>
            {nextProg?.title && (
              <span className="hidden lg:inline-flex items-center gap-1.5 text-xs text-zinc-300 truncate max-w-[42%] shrink-0">
                <span className="text-[var(--theme-luminous,#f5e6a8)] font-semibold">{isRtl ? 'التالي:' : 'Next:'}</span>
                {nextProg.start && (
                  <span dir="ltr" className="font-sans tabular-nums text-zinc-400">
                    {formatTimeHHMM(nextProg.start)}
                  </span>
                )}
                <span className="truncate text-zinc-200">{nextProg.title}</span>
              </span>
            )}
          </div>

          <h2
            className={`font-bold achour-glossy-title truncate leading-snug mt-0.5 ${
              isLiveCompact ? 'text-xs sm:text-base' : 'text-sm sm:text-xl'
            }`}
          >
            {currentProg?.title || noProgText}
          </h2>

          <div className={`w-full flex items-center gap-2.5 ${isLiveCompact ? 'mt-1' : 'mt-1.5'}`}>
            <div className="relative flex-1 min-w-0 h-1.5 sm:h-2 rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full rounded-full bg-[linear-gradient(90deg,var(--theme-secondary,#8c6a1d),var(--theme-primary,#d4af37),var(--theme-luminous,#f5e6a8))] shadow-[0_0_10px_var(--theme-glow,rgba(212,175,55,0.6))] transition-all duration-300"
                style={{ width: `${progressWidthPct}%` }}
              />
            </div>
            {timeRangeText && (
              <span dir="ltr" className={`font-sans tabular-nums achour-glossy-info whitespace-nowrap shrink-0 ${isLiveCompact ? 'text-[9px] sm:text-[11px]' : 'text-[10px] sm:text-xs'}`}>
                {timeRangeText}
              </span>
            )}
            {remainingText && (
              <span className={`font-sans tabular-nums text-[var(--theme-luminous,#f5e6a8)] whitespace-nowrap shrink-0 ${isLiveCompact ? 'text-[9px] sm:text-[11px]' : 'text-[10px] sm:text-xs'}`}>
                {remainingText}
              </span>
            )}
          </div>
        </div>

        {/* Right Floating Clock & Stream Quality Capsule */}
        <div
          className={`shrink-0 w-full sm:w-auto rounded-2xl sm:rounded-full border border-[rgba(var(--theme-rgb,212,175,55),0.45)] bg-[linear-gradient(155deg,rgba(var(--theme-rgb,212,175,55),0.2)_0%,rgba(9,12,21,0.94)_65%)] backdrop-blur-md shadow-[0_10px_28px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.24)] flex flex-row sm:flex-col items-center justify-between sm:justify-center gap-2 ${
            isLiveCompact
              ? 'px-4 py-1.5 sm:px-5 sm:py-2 sm:min-w-[140px]'
              : 'px-5 py-2 sm:px-7 sm:py-3 sm:min-w-[175px]'
          }`}
        >
          <div className="flex flex-col items-start sm:items-center">
            <span
              dir="ltr"
              className={`font-sans font-bold tabular-nums achour-glossy-title leading-none ${
                isLiveCompact ? 'text-base sm:text-lg' : 'text-lg sm:text-2xl'
              }`}
            >
              {formattedClockTime}
            </span>
            <span className="text-[10px] sm:text-xs font-sans tabular-nums achour-glossy-info mt-0.5 whitespace-nowrap">
              {formattedClockDate}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenQuality?.(e.currentTarget);
              }}
              data-tv-focusable="true"
              data-tv-live-item="quality"
              data-tv-live-btn="quality"
              data-tv-focus-inset="true"
              tabIndex={0}
              className="px-2 py-0.5 rounded-full bg-[rgba(var(--theme-rgb,212,175,55),0.22)] border border-[rgba(var(--theme-rgb,212,175,55),0.55)] hover:bg-[rgba(var(--theme-rgb,212,175,55),0.38)] text-[10px] sm:text-xs font-semibold text-white inline-flex items-center gap-1 transition-colors focus:outline-none shrink-0"
              title={isRtl ? 'جودة الصورة' : 'Quality'}
            >
              <Zap className="w-3 h-3 text-[var(--theme-luminous,#f5e6a8)] shrink-0" />
              <span>{currentQualityLabel || (isRtl ? 'الجودة' : 'Quality')}</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenAspect?.(e.currentTarget);
              }}
              data-tv-focusable="true"
              data-tv-live-item="aspect"
              data-tv-live-btn="aspect"
              data-tv-focus-inset="true"
              tabIndex={0}
              className="px-2 py-0.5 rounded-full border border-white/20 bg-white/10 hover:bg-white/20 text-[10px] sm:text-xs font-semibold text-white inline-flex items-center gap-1 transition-colors focus:outline-none shrink-0"
              title={isRtl ? 'أبعاد الصورة' : 'Aspect Ratio'}
            >
              <Maximize2 className="w-3 h-3 text-white shrink-0" />
              <span>{currentAspectLabel || (isRtl ? 'الأبعاد' : 'Aspect')}</span>
            </button>
            {confirmedResolution && (
              <span className="px-2 py-0.5 rounded-full bg-[rgba(var(--theme-rgb,212,175,55),0.22)] border border-[rgba(var(--theme-rgb,212,175,55),0.55)] text-[10px] sm:text-xs font-semibold tabular-nums">
                <RollingResolutionText value={confirmedResolution} />
              </span>
            )}
            {realAudioBadges.slice(0, 1).map((badge, idx) => (
              <span
                key={idx}
                className="px-2 py-0.5 rounded-full border border-white/20 bg-white/10 text-[9px] sm:text-[10px] text-zinc-100 whitespace-nowrap"
              >
                {badge}
              </span>
            ))}
            {hasSubtitles && (
              <SubtitleIcon className="w-3.5 h-3.5 text-[var(--theme-luminous,#f5e6a8)] shrink-0" />
            )}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // STYLE 6: CINEMA RIBBON (cinema-ribbon) — Original Theme-Synced Design 6
  // Sleek panoramic architectural broadcast ribbon with vertical theme spine & laser top edge
  // =========================================================================
  return (
    <div className="w-full relative rounded-2xl sm:rounded-3xl border border-[rgba(var(--theme-rgb,212,175,55),0.4)] bg-[linear-gradient(180deg,rgba(var(--theme-rgb,212,175,55),0.15)_0%,rgba(9,12,20,0.93)_36%,rgba(5,7,12,0.97)_100%)] backdrop-blur-md shadow-[0_14px_40px_rgba(0,0,0,0.78),0_0_24px_var(--theme-glow,rgba(212,175,55,0.22))] overflow-hidden">
      {/* Top Luminous Theme Edge */}
      <div className="pointer-events-none absolute top-0 inset-x-0 h-[2px] bg-[linear-gradient(90deg,transparent,var(--theme-primary,#d4af37),var(--theme-luminous,#f5e6a8),var(--theme-primary,#d4af37),transparent)]" />

      <div className="flex flex-col sm:flex-row items-stretch min-w-0">
        {/* Left Vertical Theme Spine + Channel Identity Block */}
        <div
          className={`shrink-0 relative flex items-center gap-3 border-b sm:border-b-0 sm:border-r border-[rgba(var(--theme-rgb,212,175,55),0.24)] bg-[rgba(var(--theme-rgb,212,175,55),0.08)] ${
            isLiveCompact ? 'px-3 py-2 sm:px-4' : 'px-4 py-2.5 sm:px-5 sm:py-3.5'
          }`}
        >
          <span className="w-1 self-stretch rounded-full bg-[linear-gradient(180deg,var(--theme-luminous,#f5e6a8),var(--theme-primary,#d4af37),var(--theme-secondary,#8c6a1d))] shadow-[0_0_10px_var(--theme-glow,rgba(212,175,55,0.65))]" />
          <div className="flex flex-col items-start leading-none">
            <span className="text-[9px] font-semibold uppercase tracking-widest text-emerald-300 inline-flex items-center gap-1 mb-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              <span>{isRtl ? 'مباشر' : 'LIVE'}</span>
            </span>
            <span
              className={`font-sans font-bold tabular-nums achour-glossy-title ${
                isLiveCompact ? 'text-lg sm:text-2xl' : 'text-2xl sm:text-3xl'
              }`}
            >
              {channelNumber}
            </span>
          </div>
          <div
            className={`rounded-xl bg-black/45 border border-white/15 flex items-center justify-center overflow-hidden p-1.5 shrink-0 ${
              isLiveCompact ? 'w-10 h-10 sm:w-12 sm:h-12' : 'w-12 h-12 sm:w-16 sm:h-16'
            }`}
          >
            {renderChannelLogo('max-h-full max-w-full object-contain', 'w-5 h-5 sm:w-7 sm:h-7 text-zinc-200')}
          </div>
        </div>

        {/* Center Panoramic EPG & Timeline Ribbon */}
        <div
          className={`flex-1 min-w-0 flex flex-col justify-center ${
            isLiveCompact ? 'px-3.5 py-2 sm:px-5' : 'px-4 py-2.5 sm:px-6 sm:py-3.5'
          }`}
        >
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className={`font-semibold text-zinc-100 uppercase tracking-wide truncate ${isLiveCompact ? 'text-[11px] sm:text-xs' : 'text-xs sm:text-sm'}`}>
                {channelName}
              </span>
              {cleanCategory && (
                <span className="hidden sm:inline-block px-2 py-0.5 rounded bg-[rgba(var(--theme-rgb,212,175,55),0.16)] border border-[rgba(var(--theme-rgb,212,175,55),0.3)] text-[10px] text-[var(--theme-luminous,#f5e6a8)] truncate max-w-[180px]">
                  {cleanCategory}
                </span>
              )}
            </div>

            {nextProg?.title && (
              <span className="hidden md:inline-flex items-center gap-1.5 text-xs text-zinc-300 truncate max-w-[45%] shrink-0">
                <span className="text-[var(--theme-luminous,#f5e6a8)] font-semibold">{isRtl ? 'التالي:' : 'NEXT:'}</span>
                {nextProg.start && (
                  <span dir="ltr" className="font-sans tabular-nums text-zinc-400">
                    {formatTimeHHMM(nextProg.start)}
                  </span>
                )}
                <span className="truncate text-zinc-100">{nextProg.title}</span>
              </span>
            )}
          </div>

          <h2
            className={`font-bold achour-glossy-title truncate leading-snug mt-0.5 ${
              isLiveCompact ? 'text-xs sm:text-base' : 'text-sm sm:text-xl'
            }`}
          >
            {currentProg?.title || noProgText}
          </h2>

          <div className={`w-full flex items-center gap-2.5 ${isLiveCompact ? 'mt-1.5' : 'mt-2'}`}>
            <div className="relative flex-1 min-w-0 h-1.5 sm:h-2 rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full rounded-full bg-[linear-gradient(90deg,var(--theme-secondary,#8c6a1d),var(--theme-primary,#d4af37),var(--theme-luminous,#f5e6a8))] shadow-[0_0_12px_var(--theme-glow,rgba(212,175,55,0.6))] transition-all duration-300"
                style={{ width: `${progressWidthPct}%` }}
              />
            </div>
            {timeRangeText && (
              <span dir="ltr" className={`font-sans tabular-nums achour-glossy-info whitespace-nowrap shrink-0 ${isLiveCompact ? 'text-[9px] sm:text-[11px]' : 'text-[10px] sm:text-xs'}`}>
                {timeRangeText}
              </span>
            )}
            {remainingText && (
              <span className={`font-sans tabular-nums text-[var(--theme-luminous,#f5e6a8)] whitespace-nowrap shrink-0 ${isLiveCompact ? 'text-[9px] sm:text-[11px]' : 'text-[10px] sm:text-xs'}`}>
                {remainingText}
              </span>
            )}
          </div>
        </div>

        {/* Right Architectural Telemetry Dock */}
        <div
          className={`shrink-0 border-t sm:border-t-0 sm:border-l border-[rgba(var(--theme-rgb,212,175,55),0.24)] bg-black/25 flex flex-row sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-2 ${
            isLiveCompact
              ? 'px-3.5 py-1.5 sm:px-4 sm:min-w-[155px]'
              : 'px-4 py-2 sm:px-6 sm:py-3 sm:min-w-[195px]'
          }`}
        >
          <div className="flex flex-col items-start sm:items-end">
            <span
              dir="ltr"
              className={`font-sans font-bold tabular-nums achour-glossy-title leading-none ${
                isLiveCompact ? 'text-base sm:text-xl' : 'text-xl sm:text-2xl'
              }`}
            >
              {formattedClockTime}
            </span>
            <span className="text-[10px] sm:text-xs font-sans tabular-nums achour-glossy-info mt-1 whitespace-nowrap">
              {formattedClockDate}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenQuality?.(e.currentTarget);
              }}
              data-tv-focusable="true"
              data-tv-live-item="quality"
              data-tv-live-btn="quality"
              data-tv-focus-inset="true"
              tabIndex={0}
              className="px-2 py-0.5 rounded bg-[rgba(var(--theme-rgb,212,175,55),0.18)] border border-[rgba(var(--theme-rgb,212,175,55),0.5)] hover:bg-[rgba(var(--theme-rgb,212,175,55),0.35)] text-[10px] sm:text-xs font-semibold text-white inline-flex items-center gap-1 transition-colors focus:outline-none shrink-0"
              title={isRtl ? 'جودة الصورة' : 'Quality'}
            >
              <Zap className="w-3 h-3 text-[var(--theme-luminous,#f5e6a8)] shrink-0" />
              <span>{currentQualityLabel || (isRtl ? 'الجودة' : 'Quality')}</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenAspect?.(e.currentTarget);
              }}
              data-tv-focusable="true"
              data-tv-live-item="aspect"
              data-tv-live-btn="aspect"
              data-tv-focus-inset="true"
              tabIndex={0}
              className="px-2 py-0.5 rounded border border-white/20 bg-white/10 hover:bg-white/20 text-[10px] sm:text-xs font-semibold text-white inline-flex items-center gap-1 transition-colors focus:outline-none shrink-0"
              title={isRtl ? 'أبعاد الصورة' : 'Aspect Ratio'}
            >
              <Maximize2 className="w-3 h-3 text-white shrink-0" />
              <span>{currentAspectLabel || (isRtl ? 'الأبعاد' : 'Aspect')}</span>
            </button>
            {confirmedResolution && (
              <span className="px-2 py-0.5 rounded bg-[rgba(var(--theme-rgb,212,175,55),0.18)] border border-[rgba(var(--theme-rgb,212,175,55),0.5)] text-[10px] sm:text-xs font-semibold tabular-nums">
                <RollingResolutionText value={confirmedResolution} />
              </span>
            )}
            {realAudioBadges.slice(0, 1).map((badge, idx) => (
              <span
                key={idx}
                className="px-1.5 py-0.5 rounded border border-white/20 bg-white/10 text-[9px] sm:text-[10px] text-zinc-100 whitespace-nowrap"
              >
                {badge}
              </span>
            ))}
            {hasSubtitles && (
              <SubtitleIcon className="w-3.5 h-3.5 text-[var(--theme-luminous,#f5e6a8)]" />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

/** Compact schematic silhouette preview for SettingsView's 6 Live Bar Style options (Theme-Synced) */
export const LiveBarStylePreview: React.FC<{ styleId: LiveBarStyle }> = ({ styleId }) => {
  if (styleId === 'orb-glass') {
    return (
      <div className="w-full h-14 rounded-xl bg-black/55 border border-white/10 px-2.5 flex items-center gap-1.5 overflow-hidden">
        <div className="w-10 h-10 rounded-full border-2 border-[var(--theme-primary,#d4af37)] bg-slate-900 shadow-[0_0_12px_var(--theme-glow,rgba(212,175,55,0.45))] shrink-0 flex items-center justify-center text-[9px] font-bold achour-glossy-title">
          001
        </div>
        <div className="flex-1 h-9 -ml-2.5 rounded-xl border border-[rgba(var(--theme-rgb,212,175,55),0.4)] bg-[rgba(var(--theme-rgb,212,175,55),0.08)] px-3 flex flex-col justify-center gap-1">
          <div className="w-2/3 h-1.5 rounded bg-white/75" />
          <div className="w-full h-1 rounded-full bg-[linear-gradient(90deg,var(--theme-secondary,#8c6a1d),var(--theme-primary,#d4af37),var(--theme-luminous,#f5e6a8))]" />
        </div>
        <div className="w-14 h-9 [clip-path:polygon(16%_0,100%_0,100%_100%,0_100%)] rounded-r-xl bg-[rgba(var(--theme-rgb,212,175,55),0.14)] border border-[rgba(var(--theme-rgb,212,175,55),0.35)] flex flex-col items-end justify-center pr-2">
          <div className="w-7 h-1.5 rounded bg-[var(--theme-luminous,#f5e6a8)] mb-1" />
          <div className="w-5 h-1 rounded bg-white/55" />
        </div>
      </div>
    );
  }

  if (styleId === 'hex-arena') {
    return (
      <div className="w-full h-14 rounded-xl bg-black/55 border border-white/10 px-2.5 flex items-center gap-1.5 overflow-hidden">
        <div className="h-9 px-2 rounded-2xl border border-[var(--theme-primary,#d4af37)] bg-[rgba(var(--theme-rgb,212,175,55),0.12)] flex items-center gap-1.5 shrink-0 shadow-[0_0_10px_var(--theme-glow,rgba(212,175,55,0.35))]">
          <span className="text-[9px] font-bold text-[var(--theme-luminous,#f5e6a8)]">001</span>
          <span className="w-5 h-5 rounded-full border border-[var(--theme-luminous,#f5e6a8)] bg-white/10" />
        </div>
        <div className="flex-1 h-9 rounded-2xl border border-[rgba(var(--theme-rgb,212,175,55),0.35)] bg-slate-900/85 px-2.5 flex flex-col justify-center gap-1">
          <div className="w-3/4 h-1.5 rounded bg-white/75" />
          <div className="w-full h-1 rounded-full bg-[linear-gradient(90deg,var(--theme-secondary,#8c6a1d),var(--theme-luminous,#f5e6a8))]" />
        </div>
        <div className="w-14 h-9 rounded-full border border-[var(--theme-primary,#d4af37)] bg-[rgba(var(--theme-rgb,212,175,55),0.12)] flex flex-col items-center justify-center shrink-0">
          <div className="w-6 h-1.5 rounded bg-white/80 mb-1" />
          <div className="w-4 h-1 rounded bg-[var(--theme-luminous,#f5e6a8)]" />
        </div>
      </div>
    );
  }

  if (styleId === 'split-hud') {
    return (
      <div className="w-full h-14 rounded-xl bg-black/55 border border-white/10 px-2.5 flex items-center gap-1.5 overflow-hidden">
        <div className="w-9 h-10 rounded-xl border border-[rgba(var(--theme-rgb,212,175,55),0.45)] bg-[rgba(var(--theme-rgb,212,175,55),0.14)] flex flex-col items-center justify-center shrink-0">
          <div className="w-4 h-1.5 rounded bg-white/85 mb-1" />
          <div className="w-2 h-1 rounded-full bg-emerald-400" />
        </div>
        <div className="flex-1 h-10 rounded-xl border border-[rgba(var(--theme-rgb,212,175,55),0.35)] bg-slate-900/85 flex items-center overflow-hidden">
          <div className="flex-1 px-2 flex flex-col justify-center gap-1">
            <div className="w-3/4 h-1.5 rounded bg-white/75" />
            <div className="w-full h-1 rounded-full bg-[var(--theme-primary,#d4af37)]" />
          </div>
          <div className="w-10 h-full border-l border-[rgba(var(--theme-rgb,212,175,55),0.25)] bg-[rgba(var(--theme-rgb,212,175,55),0.08)] px-1.5 flex flex-col justify-center gap-1">
            <div className="w-full h-1 rounded bg-[var(--theme-luminous,#f5e6a8)]" />
            <div className="w-3/4 h-1 rounded bg-white/45" />
          </div>
        </div>
        <div className="w-12 h-10 rounded-xl border border-[rgba(var(--theme-rgb,212,175,55),0.35)] bg-slate-900/90 px-1.5 flex flex-col justify-center items-end shrink-0">
          <div className="w-6 h-1.5 rounded bg-white/80 mb-1" />
          <div className="w-4 h-1 rounded bg-[var(--theme-luminous,#f5e6a8)]" />
        </div>
      </div>
    );
  }

  if (styleId === 'floating-pill') {
    return (
      <div className="w-full h-14 rounded-xl bg-black/55 border border-white/10 px-2.5 flex items-center gap-1.5 overflow-hidden">
        <div className="relative w-9 h-9 rounded-full border-2 border-[var(--theme-primary,#d4af37)] bg-[rgba(var(--theme-rgb,212,175,55),0.15)] shrink-0 flex items-center justify-center">
          <div className="w-4 h-4 rounded bg-white/30" />
          <span className="absolute -bottom-1 px-1.5 rounded-full achour-glossy-badge text-[7px] font-bold leading-tight">
            01
          </span>
        </div>
        <div className="flex-1 h-9 rounded-full border border-[rgba(var(--theme-rgb,212,175,55),0.4)] bg-[rgba(var(--theme-rgb,212,175,55),0.1)] px-3 flex flex-col justify-center gap-1">
          <div className="w-2/3 h-1.5 rounded bg-white/80" />
          <div className="w-full h-1 rounded-full bg-[linear-gradient(90deg,var(--theme-secondary,#8c6a1d),var(--theme-luminous,#f5e6a8))]" />
        </div>
        <div className="w-13 h-9 rounded-full border border-[rgba(var(--theme-rgb,212,175,55),0.45)] bg-[rgba(var(--theme-rgb,212,175,55),0.14)] flex flex-col items-center justify-center shrink-0">
          <div className="w-6 h-1.5 rounded bg-white/85 mb-1" />
          <div className="w-4 h-1 rounded bg-[var(--theme-luminous,#f5e6a8)]" />
        </div>
      </div>
    );
  }

  if (styleId === 'cinema-ribbon') {
    return (
      <div className="w-full h-14 rounded-xl bg-black/55 border border-white/10 px-2.5 flex items-center overflow-hidden">
        <div className="w-full h-10 rounded-xl relative border border-[rgba(var(--theme-rgb,212,175,55),0.4)] bg-[linear-gradient(180deg,rgba(var(--theme-rgb,212,175,55),0.18),rgba(10,13,20,0.94))] px-2 flex items-center gap-2 overflow-hidden">
          <span className="absolute top-0 inset-x-0 h-[1.5px] bg-[linear-gradient(90deg,transparent,var(--theme-luminous,#f5e6a8),transparent)]" />
          <span className="w-1 h-6 rounded-full bg-[var(--theme-primary,#d4af37)] shrink-0" />
          <span className="text-[9px] font-bold text-[var(--theme-luminous,#f5e6a8)] shrink-0">001</span>
          <div className="w-6 h-6 rounded bg-white/15 shrink-0" />
          <div className="flex-1 flex flex-col gap-1">
            <div className="w-3/4 h-1.5 rounded bg-white/80" />
            <div className="w-full h-1 rounded-full bg-[linear-gradient(90deg,var(--theme-primary,#d4af37),var(--theme-luminous,#f5e6a8))]" />
          </div>
          <div className="w-8 h-6 border-l border-[rgba(var(--theme-rgb,212,175,55),0.25)] pl-1.5 flex flex-col justify-center gap-1 shrink-0">
            <div className="w-full h-1.5 rounded bg-white/80" />
            <div className="w-3/4 h-1 rounded bg-[var(--theme-luminous,#f5e6a8)]" />
          </div>
        </div>
      </div>
    );
  }

  // Default Achour bar silhouette
  return (
    <div className="w-full h-14 rounded-xl bg-black/55 border border-white/10 px-2.5 flex items-center">
      <div className="w-full h-10 rounded-2xl achour-glass-bar px-2.5 flex items-center gap-2">
        <div className="w-6 h-5 rounded-md bg-gold/25 border border-gold/40 shrink-0" />
        <div className="w-6 h-6 rounded-lg bg-white/10 border border-white/20 shrink-0" />
        <div className="flex-1 flex flex-col gap-1">
          <div className="w-2/3 h-1.5 rounded bg-white/75" />
          <div className="w-full h-1 rounded-full bg-gold/80" />
        </div>
        <div className="w-8 h-3 rounded bg-white/20 shrink-0" />
      </div>
    </div>
  );
};
