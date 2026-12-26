// Compact auto-saving channel/category actions & reorder modal (src/components/PositionEditModal.tsx)
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { motion } from 'framer-motion';
import { X, ChevronUp, ChevronDown, Star, EyeOff } from 'lucide-react';
import { useI18n } from '../utils/i18n';
import { Language } from '../types';
import {
  isLongPressModalGraceActive,
  isSafeBackdropClick,
  markLongPressModalOpened
} from '../utils/tvNavigation';

interface PositionEditModalProps {
  type: 'category' | 'channel';
  id: string;
  name: string;
  currentIndex: number;
  maxPosition?: number;
  onSave: (newPosition: number, closeAfter?: boolean) => void;
  onClose: () => void;
  onToggleFavorite?: () => void;
  onHideChannel?: () => void;
  isFavorite?: boolean;
  language: Language;
}

export default function PositionEditModal({
  type,
  id,
  name,
  currentIndex,
  maxPosition,
  onSave,
  onClose,
  onToggleFavorite,
  onHideChannel,
  isFavorite,
  language
}: PositionEditModalProps) {
  const { t, isRtl } = useI18n(language);
  const [position, setPosition] = useState<string>('');
  const pendingTypedRef = useRef<string>('');
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openedAtRef = useRef<number>(Date.now());
  const backdropDownRef = useRef<boolean>(false);
  const prevTargetIdRef = useRef<string>(id);

  useEffect(() => {
    if (prevTargetIdRef.current !== id) {
      prevTargetIdRef.current = id;
      openedAtRef.current = Date.now();
      markLongPressModalOpened(700);
    }
    setPosition('');
    pendingTypedRef.current = '';
  }, [id, currentIndex]);

  useEffect(() => {
    openedAtRef.current = Date.now();
    markLongPressModalOpened(700);
    return () => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, []);

  const clampPos = useCallback((val: number) => {
    const minClamped = Math.max(1, val);
    return maxPosition && maxPosition > 0 ? Math.min(maxPosition, minClamped) : minClamped;
  }, [maxPosition]);

  const clearPendingTimer = useCallback(() => {
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
  }, []);

  const commitTypedPosition = useCallback((rawStr: string, closeAfter: boolean): boolean => {
    clearPendingTimer();
    const targetPos = parseInt(rawStr, 10);
    if (!isNaN(targetPos) && targetPos > 0) {
      const clamped = clampPos(targetPos);
      pendingTypedRef.current = '';
      setPosition('');
      onSave(clamped, closeAfter);
      return true;
    }
    return false;
  }, [clearPendingTimer, clampPos, onSave]);

  const scheduleTypedAutoSave = useCallback((nextVal: string) => {
    setPosition(nextVal);
    pendingTypedRef.current = nextVal;
    clearPendingTimer();
    const parsed = parseInt(nextVal, 10);
    if (!isNaN(parsed) && parsed > 0) {
      autoSaveTimerRef.current = setTimeout(() => {
        autoSaveTimerRef.current = null;
        commitTypedPosition(pendingTypedRef.current, false);
      }, 420);
    }
  }, [clearPendingTimer, commitTypedPosition]);

  const handleSafeClose = useCallback(() => {
    const raw = pendingTypedRef.current.trim();
    if (raw) {
      const committed = commitTypedPosition(raw, true);
      if (committed) return;
    }
    clearPendingTimer();
    onClose();
  }, [commitTypedPosition, clearPendingTimer, onClose]);

  // Up arrow button moves item UP in the list (toward #1 -> lower number) and auto-saves
  const handleMoveUp = () => {
    if (isLongPressModalGraceActive()) return;
    const typedNum = parseInt(pendingTypedRef.current, 10);
    const currentNum = !isNaN(typedNum) && typedNum > 0 ? typedNum : (currentIndex + 1);
    clearPendingTimer();
    pendingTypedRef.current = '';
    setPosition('');
    onSave(clampPos(currentNum - 1), false);
  };

  // Down arrow button moves item DOWN in the list (toward #N -> higher number) and auto-saves
  const handleMoveDown = () => {
    if (isLongPressModalGraceActive()) return;
    const typedNum = parseInt(pendingTypedRef.current, 10);
    const currentNum = !isNaN(typedNum) && typedNum > 0 ? typedNum : (currentIndex + 1);
    clearPendingTimer();
    pendingTypedRef.current = '';
    setPosition('');
    onSave(clampPos(currentNum + 1), false);
  };

  const handleToggleFavoriteClick = () => {
    if (isLongPressModalGraceActive()) return;
    onToggleFavorite?.();
  };

  const handleHideChannelClick = () => {
    if (isLongPressModalGraceActive()) return;
    clearPendingTimer();
    pendingTypedRef.current = '';
    onHideChannel?.();
  };

  // Handle remote numeric keys & Escape/Back cleanly while auto-saving entered values
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeTag = document.activeElement?.tagName?.toUpperCase();
      const isInputFocused = activeTag === 'INPUT' || activeTag === 'TEXTAREA';

      if (e.key === 'Escape' || e.keyCode === 27) {
        e.preventDefault();
        e.stopPropagation();
        handleSafeClose();
        return;
      }

      if (isInputFocused) {
        if (e.key === 'Enter' || e.keyCode === 13 || e.key === 'Select' || e.keyCode === 23) {
          e.preventDefault();
          e.stopPropagation();
          if (e.repeat || isLongPressModalGraceActive()) return;
          handleSafeClose();
        }
        return;
      }

      const isTopRowDigit = (e.key >= '0' && e.key <= '9') || (e.keyCode >= 48 && e.keyCode <= 57);
      const isNumpadDigit = e.keyCode >= 96 && e.keyCode <= 105;

      if (isTopRowDigit || isNumpadDigit) {
        e.preventDefault();
        e.stopPropagation();
        const digit = (e.key >= '0' && e.key <= '9')
          ? e.key
          : String(isNumpadDigit ? e.keyCode - 96 : e.keyCode - 48);
        const nextStr = (pendingTypedRef.current + digit).slice(0, 5);
        scheduleTypedAutoSave(nextStr);
      } else if (e.key === 'Backspace' || e.keyCode === 8 || e.key === 'Delete' || e.keyCode === 46) {
        e.preventDefault();
        e.stopPropagation();
        scheduleTypedAutoSave(pendingTypedRef.current.slice(0, -1));
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [handleSafeClose, scheduleTypedAutoSave]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.08 }}
      onPointerDown={(e) => {
        backdropDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (isSafeBackdropClick(e, openedAtRef.current, backdropDownRef.current)) {
          handleSafeClose();
        }
        backdropDownRef.current = false;
      }}
      className="fixed inset-0 z-[100] flex items-center justify-center p-3 bg-black/70 achour-modal-backdrop select-none"
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        data-tv-modal="true"
        data-achour-window-cat="playerPopups"
        initial={{ scale: 0.97, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.97, opacity: 0 }}
        transition={{ duration: 0.08 }}
        onClick={(e) => e.stopPropagation()}
        className={`w-[min(86vw,380px)] max-h-[80vh] achour-glass-modal border-gold/45 rounded-2xl p-3 flex flex-col gap-2.5 overflow-y-auto no-scrollbar ${isRtl ? 'font-cairo text-right' : 'text-left'}`}
      >
        {/* Compact Modal Header */}
        <div className={`flex items-center justify-between gap-2 pb-2 border-b border-white/10 shrink-0 ${isRtl ? 'flex-row-reverse' : ''}`}>
          <div className={`flex items-center gap-2 min-w-0 flex-1 ${isRtl ? 'flex-row-reverse' : ''}`}>
            <span className="px-2 py-0.5 rounded-lg bg-white/[0.08] border border-gold/35 text-xs font-semibold text-gold font-sans tabular-nums shrink-0">
              #{currentIndex + 1}{maxPosition ? `/${maxPosition}` : ''}
            </span>
            <h3 className="text-xs sm:text-sm font-semibold achour-glossy-title truncate">
              {name}
            </h3>
          </div>
          <button
            type="button"
            onClick={handleSafeClose}
            data-tv-modal="reorder"
            data-tv-focusable="true"
            tabIndex={0}
            className="p-1 text-zinc-400 hover:text-white rounded-full hover:bg-white/10 outline-none shrink-0 cursor-pointer"
            aria-label={t('close')}
          >
            <X size={16} />
          </button>
        </div>

        {/* Direct Order Number Input + Move Up 1 / Move Down 1 (Auto-Saves Immediately) */}
        <div className="flex items-center gap-1.5 bg-white/[0.05] p-1.5 rounded-xl border border-white/10">
          <button
            type="button"
            onClick={handleMoveDown}
            data-tv-modal="reorder"
            data-tv-move-down="true"
            data-tv-focusable="true"
            tabIndex={0}
            className="p-2 bg-white/10 hover:bg-gold hover:text-black rounded-lg text-gold transition-colors outline-none cursor-pointer shrink-0"
            title={isRtl ? 'تحريك لأسفل (1)' : 'Move Down 1'}
            aria-label={isRtl ? 'تحريك لأسفل 1' : 'Move Down 1'}
          >
            <ChevronDown size={18} />
          </button>

          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={5}
            value={position}
            onChange={(e) => scheduleTypedAutoSave(e.target.value.replace(/[^0-9]/g, '').slice(0, 5))}
            onBlur={() => {
              const raw = pendingTypedRef.current.trim();
              if (raw) commitTypedPosition(raw, false);
            }}
            data-tv-modal="reorder"
            data-tv-focusable="true"
            tabIndex={0}
            className="flex-1 min-w-0 bg-white/[0.06] border border-gold/40 rounded-lg py-1 px-2 text-center text-base text-white font-semibold font-sans tabular-nums outline-none focus:border-gold"
            placeholder={String(currentIndex + 1)}
            aria-label={isRtl ? 'رقم الترتيب' : 'Position number'}
          />

          <button
            type="button"
            onClick={handleMoveUp}
            data-tv-modal="reorder"
            data-tv-move-up="true"
            data-tv-focusable="true"
            tabIndex={0}
            className="p-2 bg-white/10 hover:bg-gold hover:text-black rounded-lg text-gold transition-colors outline-none cursor-pointer shrink-0"
            title={isRtl ? 'تحريك لأعلى (1)' : 'Move Up 1'}
            aria-label={isRtl ? 'تحريك لأعلى 1' : 'Move Up 1'}
          >
            <ChevronUp size={18} />
          </button>
        </div>

        {/* Channel Actions: Favorite Toggle + Hide Channel */}
        {type === 'channel' && (onToggleFavorite || onHideChannel) && (
          <div className="flex flex-col gap-1.5">
            {onToggleFavorite && (
              <button
                type="button"
                onClick={handleToggleFavoriteClick}
                data-tv-modal="reorder"
                data-tv-focusable="true"
                tabIndex={0}
                className={`w-full py-2 px-3 rounded-xl flex items-center justify-center gap-2 font-medium text-xs transition-colors outline-none cursor-pointer ${
                  isFavorite
                    ? 'bg-gold/20 text-gold border border-gold'
                    : 'bg-white/5 text-zinc-200 hover:text-white hover:bg-white/10 border border-white/10'
                }`}
              >
                <Star size={14} className={isFavorite ? 'fill-gold text-gold' : ''} />
                <span>{isFavorite ? (isRtl ? 'إلغاء المفضلة' : 'Remove Favorite') : (isRtl ? 'إضافة للمفضلة' : 'Add Favorite')}</span>
              </button>
            )}

            {onHideChannel && (
              <button
                type="button"
                onClick={handleHideChannelClick}
                data-tv-modal="reorder"
                data-tv-focusable="true"
                tabIndex={0}
                className="w-full py-2 px-3 rounded-xl flex items-center justify-center gap-2 font-medium text-xs transition-colors outline-none cursor-pointer bg-red-950/40 hover:bg-red-600/80 text-red-200 hover:text-white border border-red-500/35"
              >
                <EyeOff size={14} />
                <span>{t('hide_channel')}</span>
              </button>
            )}
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}
