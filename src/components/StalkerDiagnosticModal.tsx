// @ts-nocheck
import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Copy, Check, RefreshCw, Trash2, Activity, X } from 'lucide-react';
import { Language, Playlist } from '../types';
import {
  StalkerDiagnosticReport,
  getStalkerDiagnosticReport,
  getStalkerDiagnosticReportData,
  clearStalkerDiagnosticReport,
  runStalkerExpiryDiagnostic
} from '../utils/stalker';
import { pushBackHandler, BackPriority, ensureInitialFocus } from '../utils/tvNavigation';

interface StalkerDiagnosticModalProps {
  isOpen: boolean;
  playlist: Playlist | null;
  language: Language;
  onClose: () => void;
}

export default function StalkerDiagnosticModal({
  isOpen,
  playlist,
  language,
  onClose
}: StalkerDiagnosticModalProps) {
  const isRtl = language === 'ar';
  const [report, setReport] = useState<StalkerDiagnosticReport | null>(() => getStalkerDiagnosticReportData());
  const [reportText, setReportText] = useState<string>(() => getStalkerDiagnosticReport());
  const [running, setRunning] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const syncDiagnosticReport = () => {
      setReport(getStalkerDiagnosticReportData());
      setReportText(getStalkerDiagnosticReport());
    };
    syncDiagnosticReport();

    window.addEventListener('achour_stalker_diag_updated', syncDiagnosticReport);

    const unregister = pushBackHandler(() => {
      onClose();
      return true;
    }, BackPriority.MODAL);

    const tmr = setTimeout(() => {
      const root = document.querySelector<HTMLElement>('[data-tv-diag-modal="true"]');
      if (root) ensureInitialFocus(root);
    }, 80);

    return () => {
      window.removeEventListener('achour_stalker_diag_updated', syncDiagnosticReport);
      unregister();
      clearTimeout(tmr);
    };
  }, [isOpen, onClose]);

  const handleRunDiagnostic = async () => {
    if (!playlist || running) return;
    const portal = playlist.url || playlist.portal || '';
    const mac = playlist.macAddress || '';
    if (!portal || !mac) return;

    setRunning(true);
    try {
      const res = await runStalkerExpiryDiagnostic(portal, mac);
      setReport(res);
      setReportText(JSON.stringify(res, null, 2));
    } catch {
      setReport(getStalkerDiagnosticReportData());
      setReportText(getStalkerDiagnosticReport());
    } finally {
      setRunning(false);
    }
  };

  const handleCopyReport = async () => {
    const text = reportText || getStalkerDiagnosticReport();
    if (!text) return;
    setCopyError(false);

    let ok = false;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch {
      ok = false;
    }

    if (!ok) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        ta.style.top = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ta.setSelectionRange(0, text.length);
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }

    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } else {
      setCopyError(true);
      setTimeout(() => setCopyError(false), 2500);
    }
  };

  const handleClear = () => {
    clearStalkerDiagnosticReport();
    setReport(null);
    setReportText(getStalkerDiagnosticReport());
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-black/75 achour-modal-backdrop select-none"
      >
        <motion.div
          role="dialog"
          aria-modal="true"
          data-tv-modal="true"
          data-tv-diag-modal="true"
          initial={{ scale: 0.97, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.97, opacity: 0 }}
          transition={{ duration: 0.1 }}
          onClick={(e) => e.stopPropagation()}
          className={`w-[min(95vw,760px)] max-h-[88vh] achour-glass-modal border-gold/40 rounded-2xl p-4 sm:p-5 flex flex-col gap-3 ${isRtl ? 'font-cairo text-right' : 'text-left'}`}
        >
          {/* Header */}
          <div className={`flex items-center justify-between pb-2.5 border-b border-white/10 shrink-0 ${isRtl ? 'flex-row-reverse' : ''}`}>
            <div className={`flex items-center gap-2.5 min-w-0 ${isRtl ? 'flex-row-reverse' : ''}`}>
              <div className="p-2 rounded-lg bg-gold text-black shrink-0">
                <Activity size={17} />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold achour-glossy-title truncate">
                  {isRtl ? 'تقرير تشخيص انتهاء اشتراك Stalker' : 'Stalker Expiry Diagnostic Report'}
                </h3>
                <p className="text-[11px] text-zinc-400 truncate">
                  {playlist?.name || 'Stalker Portal'} • {isRtl ? 'خالي من MAC/Token/كلمات المرور' : 'Scrubbed of MAC/Token/Passwords'}
                </p>
              </div>
            </div>
            <button
              type="button"
              data-tv-focusable="true"
              tabIndex={0}
              onClick={onClose}
              className="p-1.5 text-zinc-400 hover:text-white rounded-full hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              aria-label={isRtl ? 'إغلاق' : 'Close'}
            >
              <X size={18} />
            </button>
          </div>

          {/* Step status overview */}
          {report && report.steps && report.steps.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 shrink-0">
              {report.steps.map((st) => (
                <div
                  key={st.step}
                  className={`p-2 rounded-xl border text-[11px] ${
                    !st.executed
                      ? 'bg-white/[0.03] border-white/10 text-zinc-400'
                      : st.success
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                        : 'bg-red-500/10 border-red-500/30 text-red-300'
                  }`}
                >
                  <div className="font-sans font-semibold truncate">{st.step}</div>
                  <div className="text-[10px] opacity-90 mt-0.5 truncate">
                    {!st.executed
                      ? (isRtl ? 'لم يُنفذ (وُجد سابقاً)' : 'Skipped')
                      : st.success
                        ? `HTTP ${st.httpStatus ?? 200} • ${st.fields.length} ${isRtl ? 'حقل' : 'fields'}`
                        : `HTTP ${st.httpStatus ?? 'ERR'}`}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Action toolbar */}
          <div className={`flex flex-wrap items-center gap-2 shrink-0 ${isRtl ? 'flex-row-reverse' : ''}`}>
            {playlist && (
              <button
                type="button"
                data-tv-focusable="true"
                tabIndex={0}
                disabled={running}
                onClick={handleRunDiagnostic}
                className="px-3.5 py-2 bg-gold hover:bg-gold/90 text-black rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw size={14} className={running ? 'animate-spin' : ''} />
                <span>
                  {running
                    ? (isRtl ? 'جاري الفحص...' : 'Checking...')
                    : (isRtl ? 'تشخيص الآن' : 'Run Check Now')}
                </span>
              </button>
            )}

            <button
              type="button"
              data-tv-focusable="true"
              tabIndex={0}
              onClick={handleCopyReport}
              className="px-3.5 py-2 bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              <span>
                {copied
                  ? (isRtl ? 'تم نسخ التقرير!' : 'Report Copied!')
                  : copyError
                    ? (isRtl ? 'حدد النص وانسخه يدوياً' : 'Select text below to copy')
                    : (isRtl ? 'نسخ التقرير' : 'Copy Report')}
              </span>
            </button>

            <button
              type="button"
              data-tv-focusable="true"
              tabIndex={0}
              onClick={handleClear}
              className="px-3 py-2 bg-white/10 hover:bg-white/15 text-zinc-300 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 size={13} />
              <span>{isRtl ? 'مسح' : 'Clear'}</span>
            </button>
          </div>

          {/* Diagnostic JSON report body (selectable on mobile) */}
          <div className="flex-1 min-h-0 overflow-y-auto bg-black/55 border border-white/10 rounded-xl p-3">
            <pre
              dir="ltr"
              className="text-[11px] leading-relaxed font-mono text-zinc-200 whitespace-pre-wrap break-all select-text text-left"
            >
              {reportText}
            </pre>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
