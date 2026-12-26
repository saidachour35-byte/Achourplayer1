import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  RefreshCw,
  Timer,
  Trash2,
  Tv,
} from 'lucide-react';
import {
  buildChannelsReport,
  buildFullReport,
  buildSplashReport,
  clearDiagnostics,
  copyDiagnosticText,
  DiagChannelAttempt,
  exportDiagnosticTxt,
  loadUnifiedDiagnostics,
  UnifiedDiagnosticSnapshot,
} from '../utils/diagnosticService';

interface DiagnosticViewProps {
  isRtl: boolean;
}

type DiagTab = 'channels' | 'splash' | 'reports';

const SOURCE_LABELS: Record<string, string> = {
  android_native: 'Android Native',
  capacitor: 'Capacitor',
  html_pre_splash: 'HTML Pre-Splash',
  react_app: 'React App',
  react_splash: 'React Splash',
  react_dashboard: 'React Dashboard',
  okhttp: 'OkHttp',
  media3: 'Media3',
  player: 'Player',
};

function fmtTime(wallMs?: number): string {
  if (!wallMs || wallMs <= 0) return '—';
  try {
    const d = new Date(wallMs);
    const pad = (n: number, len = 2) => String(n).padStart(len, '0');
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
  } catch {
    return String(wallMs);
  }
}

function outcomeClass(outcome: string): string {
  if (outcome === 'READY') return 'text-emerald-300 border-emerald-400/40 bg-emerald-500/15';
  if (outcome === 'FAILED') return 'text-red-300 border-red-400/40 bg-red-500/15';
  if (outcome === 'CANCELED' || outcome === 'SWITCHED_AWAY') return 'text-amber-300 border-amber-400/40 bg-amber-500/15';
  return 'text-sky-300 border-sky-400/40 bg-sky-500/15';
}

export default function DiagnosticView({ isRtl }: DiagnosticViewProps) {
  const [tab, setTab] = useState<DiagTab>('channels');
  const [snapshot, setSnapshot] = useState<UnifiedDiagnosticSnapshot>(() => loadUnifiedDiagnostics());
  const [expandedAttemptId, setExpandedAttemptId] = useState<number | null>(null);
  const [expandedSessionSeq, setExpandedSessionSeq] = useState<number | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const refresh = useCallback(() => {
    const next = loadUnifiedDiagnostics();
    setSnapshot(next);
    if (expandedSessionSeq === null && next.splashSessions.length > 0) {
      setExpandedSessionSeq(next.splashSessions[0].launchSeq);
    }
  }, [expandedSessionSeq]);

  useEffect(() => {
    refresh();
  }, []);

  const flashStatus = useCallback((text: string, ok = true) => {
    setStatusMsg({ text, ok });
    setTimeout(() => setStatusMsg((cur) => (cur?.text === text ? null : cur)), 3200);
  }, []);

  const channelsReport = useMemo(() => buildChannelsReport(snapshot), [snapshot]);
  const splashReport = useMemo(() => buildSplashReport(snapshot), [snapshot]);
  const fullReport = useMemo(() => buildFullReport(snapshot), [snapshot]);

  const handleCopy = async (kind: 'channels' | 'splash' | 'full') => {
    const text = kind === 'channels' ? channelsReport : kind === 'splash' ? splashReport : fullReport;
    const ok = await copyDiagnosticText(text);
    if (ok) {
      flashStatus(
        isRtl
          ? kind === 'channels'
            ? 'تم نسخ تقرير القنوات بنجاح'
            : kind === 'splash'
            ? 'تم نسخ تقرير Splash Screen بنجاح'
            : 'تم نسخ التقرير الكامل بنجاح'
          : 'Diagnostic report copied to clipboard',
        true
      );
    } else {
      flashStatus(
        isRtl ? 'تعذّر النسخ التلقائي — افتح تبويب التقارير أو استخدم تصدير TXT' : 'Clipboard unavailable — use Export TXT',
        false
      );
    }
  };

  const handleExportTxt = () => {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const filename = `achour_diagnostic_${stamp}.txt`;
    const res = exportDiagnosticTxt(filename, fullReport);
    if (res.ok) {
      flashStatus(
        isRtl ? `تم تصدير الملف: ${res.path || filename}` : `Exported: ${res.path || filename}`,
        true
      );
    } else {
      flashStatus(
        isRtl ? `فشل تصدير الملف: ${res.error || 'خطأ غير معروف'}` : `Export failed: ${res.error || 'unknown'}`,
        false
      );
    }
  };

  const handleClear = () => {
    if (!confirmClear) {
      setConfirmClear(true);
      setTimeout(() => setConfirmClear(false), 5000);
      return;
    }
    clearDiagnostics('all');
    setConfirmClear(false);
    setExpandedAttemptId(null);
    refresh();
    flashStatus(isRtl ? 'تم مسح سجلات التشخيص' : 'Diagnostic logs cleared', true);
  };

  const renderAttemptCard = (att: DiagChannelAttempt) => {
    const expanded = expandedAttemptId === att.attemptId;
    return (
      <div
        key={`${att.attemptId}-${att.playbackGeneration}`}
        className="rounded-2xl border border-white/10 bg-white/[0.04] overflow-hidden"
      >
        <button
          type="button"
          data-tv-focusable="true"
          tabIndex={0}
          onClick={() => setExpandedAttemptId(expanded ? null : att.attemptId)}
          className={`w-full p-3 flex flex-col gap-1.5 cursor-pointer hover:bg-white/[0.08] ${isRtl ? 'text-right' : 'text-left'}`}
        >
          <div className="flex items-center justify-between gap-2 w-full flex-wrap">
            <div className="flex items-center gap-2 min-w-0">
              <span className={`px-2 py-0.5 rounded-lg border text-[11px] font-semibold shrink-0 ${outcomeClass(att.outcome)}`}>
                {att.outcome}
              </span>
              <span className="text-sm font-medium achour-glossy-text truncate">
                #{att.attemptNumber} · {att.title || (isRtl ? 'قناة بدون اسم' : 'Untitled Channel')}
              </span>
              {att.isPublicM3u && (
                <span className="px-2 py-0.5 rounded-md bg-gold/15 border border-gold/35 text-gold text-[10px] font-medium shrink-0">
                  Public M3U
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 text-xs text-zinc-300 tabular-nums shrink-0">
              <span>{fmtTime(att.startedAtWallMs)}</span>
              {att.durationToReadyMs >= 0 && (
                <span className="text-emerald-300">READY {att.durationToReadyMs}ms</span>
              )}
              {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-300">
            <span>HTTP: <strong className="text-white">{att.httpStatus || '—'}</strong></span>
            <span>Proto: <strong className="text-white">{att.httpProtocol || '—'}</strong></span>
            <span>CT: <strong className="text-white">{att.contentType || '—'}</strong></span>
            <span>Kind: <strong className="text-gold">{att.resolvedKind || '—'} → {att.activeStreamKind || '—'}</strong></span>
            {att.redirectCount > 0 && <span>Redirects: <strong className="text-amber-300">{att.redirectCount}</strong></span>}
            {att.canceled && <span className="text-amber-300 font-medium">{isRtl ? 'أُلغي' : 'Canceled'}</span>}
            {att.retried && <span className="text-sky-300 font-medium">{isRtl ? `إعادة (${att.retryCount})` : `Retried (${att.retryCount})`}</span>}
          </div>

          {att.errorCodeName && (
            <div className="text-[11px] text-red-300 truncate w-full">
              {isRtl ? 'الخطأ:' : 'Error:'} {att.errorCodeName} {att.errorMessage}
            </div>
          )}
        </button>

        {expanded && (
          <div className="px-3 pb-3 pt-2 border-t border-white/10 bg-black/30 space-y-2 text-xs">
            <div className="space-y-1 break-all text-zinc-300">
              <div><strong className="text-white">{isRtl ? 'الرابط الأصلي:' : 'Original URL:'}</strong> {att.originalUrl}</div>
              {att.finalUrl && att.finalUrl !== att.originalUrl && (
                <div><strong className="text-amber-200">{isRtl ? 'الرابط النهائي بعد Redirect:' : 'Final URL:'}</strong> {att.finalUrl}</div>
              )}
              {att.redirects?.length > 0 && (
                <div><strong className="text-amber-200">{isRtl ? 'سلسلة Redirect:' : 'Redirects:'}</strong> {att.redirects.join(' | ')}</div>
              )}
              <div>
                <strong className="text-white">{isRtl ? 'اكتشاف النوع:' : 'Kind Detection:'}</strong>{' '}
                url={att.urlDetectedKind} | remembered={att.rememberedKindAtStart || 'none'} | resolved={att.resolvedKind} | active={att.activeStreamKind} | compatTs={String(att.compatTsMode)}
              </div>
              {att.responseConnectionHeader && (
                <div><strong className="text-white">Response Connection:</strong> {att.responseConnectionHeader}</div>
              )}
              {att.errorCauseChain && (
                <div className="text-red-300"><strong>{isRtl ? 'سلسلة الأسباب:' : 'Cause Chain:'}</strong> {att.errorCauseChain}</div>
              )}
            </div>

            {att.events?.length > 0 && (
              <div className="space-y-1 pt-1 border-t border-white/10">
                <div className="text-[11px] font-semibold text-gold">
                  {isRtl ? 'التسلسل الزمني للأحداث:' : 'Chronological Events:'}
                </div>
                <div className="space-y-1 max-h-60 overflow-y-auto no-scrollbar">
                  {att.events.map((ev, i) => (
                    <div
                      key={i}
                      dir="ltr"
                      className="text-[11px] font-mono bg-white/[0.03] rounded-lg px-2 py-1 text-zinc-200 break-all"
                    >
                      <span className="text-gold">+{ev.tMs ?? 0}ms</span>{' '}
                      <span className="text-zinc-400">[{fmtTime(ev.wallMs)}]</span>{' '}
                      <span className="text-sky-300">[{SOURCE_LABELS[ev.source] || ev.source}]</span>{' '}
                      <span className="font-semibold text-white">{ev.event}</span>
                      {ev.detail ? <span className="text-zinc-300"> — {ev.detail}</span> : null}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-3 pb-4">
      {/* Device / Bridge status strip */}
      <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-300">
        <div className="flex items-center gap-2 min-w-0">
          <Tv size={16} className="text-gold shrink-0" />
          <span className="truncate">
            {snapshot.nativeBridgeAvailable
              ? `${snapshot.device.manufacturer || ''} ${snapshot.device.model || ''} · Android ${snapshot.device.androidVersion || ''} (SDK ${snapshot.device.sdkInt || ''})`
              : isRtl
              ? 'وضع معاينة الويب — السجلات الكاملة من Android Native/Media3 تعمل على APK'
              : 'Web Preview mode — full Android Native/Media3 logs activate on APK'}
          </span>
        </div>
        <span className="text-[11px] text-zinc-400">
          {isRtl
            ? `محاولات: ${snapshot.channelAttempts.length} · جلسات بدء: ${snapshot.splashSessions.length}`
            : `Attempts: ${snapshot.channelAttempts.length} · Launches: ${snapshot.splashSessions.length}`}
        </span>
      </div>

      {/* Primary Action Bar (Full Fire TV D-Pad/OK support) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        <button
          type="button"
          data-tv-focusable="true"
          tabIndex={0}
          onClick={() => handleCopy('channels')}
          className="px-3 py-2.5 rounded-xl border border-gold/40 bg-gold/15 hover:bg-gold hover:text-black text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Copy size={14} />
          <span className="truncate">{isRtl ? 'نسخ تقرير القنوات' : 'Copy Channels'}</span>
        </button>
        <button
          type="button"
          data-tv-focusable="true"
          tabIndex={0}
          onClick={() => handleCopy('splash')}
          className="px-3 py-2.5 rounded-xl border border-gold/40 bg-gold/15 hover:bg-gold hover:text-black text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Copy size={14} />
          <span className="truncate">{isRtl ? 'نسخ تقرير Splash Screen' : 'Copy Splash'}</span>
        </button>
        <button
          type="button"
          data-tv-focusable="true"
          tabIndex={0}
          onClick={() => handleCopy('full')}
          className="px-3 py-2.5 rounded-xl border border-white/15 bg-white/[0.06] hover:border-gold/50 hover:bg-white/[0.12] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Copy size={14} />
          <span className="truncate">{isRtl ? 'نسخ التقرير الكامل' : 'Copy Full'}</span>
        </button>
        <button
          type="button"
          data-tv-focusable="true"
          tabIndex={0}
          onClick={handleExportTxt}
          className="px-3 py-2.5 rounded-xl border border-white/15 bg-white/[0.06] hover:border-gold/50 hover:bg-white/[0.12] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Download size={14} />
          <span className="truncate">{isRtl ? 'تصدير TXT' : 'Export TXT'}</span>
        </button>
        <button
          type="button"
          data-tv-focusable="true"
          tabIndex={0}
          onClick={refresh}
          className="px-3 py-2.5 rounded-xl border border-white/15 bg-white/[0.06] hover:border-gold/50 hover:bg-white/[0.12] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <RefreshCw size={14} />
          <span className="truncate">{isRtl ? 'تحديث' : 'Refresh'}</span>
        </button>
        <button
          type="button"
          data-tv-focusable="true"
          tabIndex={0}
          onClick={handleClear}
          className={`px-3 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
            confirmClear
              ? 'border-red-400 bg-red-600 text-white'
              : 'border-red-500/30 bg-red-500/10 hover:bg-red-500/25 text-red-200'
          }`}
        >
          <Trash2 size={14} />
          <span className="truncate">
            {confirmClear ? (isRtl ? 'تأكيد المسح؟' : 'Confirm?') : isRtl ? 'مسح السجلات' : 'Clear Logs'}
          </span>
        </button>
      </div>

      {statusMsg && (
        <div
          className={`px-3 py-2 rounded-xl border text-xs flex items-center gap-2 ${
            statusMsg.ok
              ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
              : 'border-amber-400/40 bg-amber-500/15 text-amber-200'
          }`}
        >
          {statusMsg.ok ? <Check size={14} /> : <AlertTriangle size={14} />}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* Tabs */}
      <div className="grid grid-cols-3 gap-2">
        {([
          { id: 'channels', label: isRtl ? 'القنوات (Public M3U)' : 'Channels', icon: Activity },
          { id: 'splash', label: 'Splash Screen', icon: Timer },
          { id: 'reports', label: isRtl ? 'معاينة التقرير' : 'Report Preview', icon: Copy },
        ] as const).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-tv-focusable="true"
              tabIndex={0}
              onClick={() => setTab(item.id)}
              className={`px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                active
                  ? 'border-gold achour-glossy-surface'
                  : 'border-white/10 bg-white/[0.04] hover:border-gold/40'
              }`}
            >
              <Icon size={15} className="shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB: CHANNELS & PUBLIC M3U */}
      {tab === 'channels' && (
        <div className="space-y-3">
          {snapshot.comparisons.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs sm:text-sm font-semibold text-gold">
                {isRtl ? 'مقارنة تلقائية بين المحاولة الأولى والثانية' : 'Automatic Attempt 1 vs Attempt 2 Comparison'}
              </h3>
              {snapshot.comparisons.map((cmp) => (
                <div
                  key={cmp.channelKey}
                  className="rounded-2xl border border-gold/40 bg-gold/[0.06] p-3 space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-white">{cmp.title}</span>
                    <span className="text-[11px] text-zinc-200">
                      #{cmp.firstAttempt.attemptNumber} ({cmp.firstAttempt.outcome}) ←→ #{cmp.secondAttempt.attemptNumber} ({cmp.secondAttempt.outcome})
                    </span>
                  </div>
                  <div className="text-[11px] text-zinc-300 break-all">{cmp.firstAttempt.originalUrl}</div>
                  {cmp.differences.length === 0 ? (
                    <div className="text-zinc-300 text-[11px]">
                      {isRtl ? 'لم تُرصد اختلافات في الحقول المتتبَّعة بين المحاولتين.' : 'No field differences detected between attempts.'}
                    </div>
                  ) : (
                    <div className="space-y-1">
                      {cmp.differences.map((d, i) => (
                        <div
                          key={i}
                          className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 rounded-lg bg-black/30 px-2.5 py-1.5 text-[11px]"
                        >
                          <span className="font-semibold text-gold">{d.field}</span>
                          <span className="text-red-200 break-all">#{cmp.firstAttempt.attemptNumber}: {d.firstValue}</span>
                          <span className="text-emerald-200 break-all">#{cmp.secondAttempt.attemptNumber}: {d.secondValue}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="space-y-2">
            <h3 className="text-xs sm:text-sm font-semibold achour-glossy-title">
              {isRtl ? 'سجل محاولات التشغيل (الأحدث أولاً)' : 'Recorded Playback Attempts (Newest First)'}
            </h3>
            {snapshot.channelAttempts.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-xs text-zinc-300 text-center">
                {isRtl
                  ? 'لا توجد محاولات مسجلة بعد. افتح قناة من Live / Public M3U ثم عد إلى هنا لرؤية السجلات والمقارنة.'
                  : 'No channel attempts recorded yet. Open a Live / Public M3U channel and return here.'}
              </div>
            ) : (
              snapshot.channelAttempts.map(renderAttemptCard)
            )}
          </div>
        </div>
      )}

      {/* TAB: SPLASH SCREEN & APP STARTUP */}
      {tab === 'splash' && (
        <div className="space-y-2.5">
          {snapshot.splashSessions.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-xs text-zinc-300 text-center">
              {isRtl ? 'لا توجد جلسات بدء تطبيق مسجلة بعد.' : 'No startup sessions recorded yet.'}
            </div>
          ) : (
            snapshot.splashSessions.map((session) => {
              const expanded = expandedSessionSeq === session.launchSeq;
              const dupCount = session.duplicates?.length || 0;
              return (
                <div
                  key={session.launchSeq}
                  className="rounded-2xl border border-white/10 bg-white/[0.04] overflow-hidden"
                >
                  <button
                    type="button"
                    data-tv-focusable="true"
                    tabIndex={0}
                    onClick={() => setExpandedSessionSeq(expanded ? null : session.launchSeq)}
                    className={`w-full p-3 flex items-center justify-between gap-2 cursor-pointer hover:bg-white/[0.08] ${isRtl ? 'text-right' : 'text-left'}`}
                  >
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="text-sm font-semibold achour-glossy-text">
                        {isRtl ? `تشغيل رقم #${session.launchSeq}` : `Launch #${session.launchSeq}`}
                      </span>
                      <span className="text-xs text-zinc-300 tabular-nums">{fmtTime(session.startedAtWallMs)}</span>
                      <span className="px-2 py-0.5 rounded-md bg-white/10 text-[11px] text-zinc-200 tabular-nums">
                        {session.lastEventElapsedMs ?? 0}ms
                      </span>
                      {dupCount > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[10px] font-medium">
                          {isRtl ? `تكرار (${dupCount})` : `Duplicates (${dupCount})`}
                        </span>
                      )}
                      {session.hasError && (
                        <span className="px-2 py-0.5 rounded-md bg-red-500/20 border border-red-400/40 text-red-200 text-[10px] font-medium">
                          {isRtl ? 'أخطاء' : 'Errors'}
                        </span>
                      )}
                    </div>
                    {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </button>

                  {expanded && (
                    <div className="px-3 pb-3 pt-2 border-t border-white/10 bg-black/30 space-y-2 text-xs">
                      {dupCount > 0 && (
                        <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-2 text-[11px] text-amber-200 space-y-0.5">
                          <div className="font-semibold">
                            {isRtl ? 'تحذير: تم رصد تكرار مراحل بدء/Splash:' : 'Duplicate startup/splash stages detected:'}
                          </div>
                          {session.duplicates?.map((d, idx) => (
                            <div key={idx}>• {d}</div>
                          ))}
                        </div>
                      )}
                      <div className="space-y-1 max-h-72 overflow-y-auto no-scrollbar">
                        {(session.events || []).map((ev, i) => (
                          <div
                            key={i}
                            dir="ltr"
                            className={`text-[11px] font-mono rounded-lg px-2 py-1 break-all ${
                              ev.error ? 'bg-red-500/15 text-red-200' : 'bg-white/[0.03] text-zinc-200'
                            }`}
                          >
                            <span className="text-gold">+{ev.elapsedMs}ms</span>{' '}
                            <span className="text-emerald-300">(Δ+{ev.deltaMs}ms)</span>{' '}
                            <span className="text-zinc-400">[{fmtTime(ev.wallMs)}]</span>{' '}
                            <span className="text-sky-300">[{SOURCE_LABELS[ev.source] || ev.source}]</span>{' '}
                            <span className="font-semibold text-white">{ev.stage}</span>
                            {ev.repeatCount && ev.repeatCount > 1 ? (
                              <span className="text-amber-300"> (x{ev.repeatCount})</span>
                            ) : null}
                            {ev.detail ? <span className="text-zinc-300"> — {ev.detail}</span> : null}
                            {ev.error ? <span className="text-red-300"> | ERROR: {ev.error}</span> : null}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB: REPORT PREVIEW */}
      {tab === 'reports' && (
        <div className="space-y-2">
          <div className="text-[11px] text-zinc-300">
            {isRtl
              ? 'يُخفي هذا التقرير تلقائياً كلمات المرور ورموز الوصول وبيانات Xtream وملفات تعريف الارتباط.'
              : 'Passwords, tokens, Xtream credentials, and cookies are automatically redacted.'}
          </div>
          <pre
            dir="ltr"
            className="w-full max-h-[52vh] overflow-auto rounded-2xl border border-white/10 bg-black/45 p-3 text-[11px] font-mono text-zinc-100 whitespace-pre-wrap break-all select-text"
          >
            {fullReport}
          </pre>
        </div>
      )}
    </div>
  );
}
