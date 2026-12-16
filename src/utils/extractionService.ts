// Achour Player background IPTV playlist extraction service
import { Playlist } from '../types';
import {
  saveChannels,
  saveCategories,
  saveCategoryBucketsBatch,
  saveStreamingBatch,
  saveXtreamPlaylistConfig,
  setPlaylistExtractionStatus,
  getPlaylistExtractionStatus,
  getCategoriesByPlaylistAndType,
  getChannelsByPlaylistAndType,
  clearPlaylistData,
  clearChannelsQueryCache,
  CompactChannelRecord,
  ExtractionStatusRecord
} from '../lib/db';
import { xtreamFetch, iptvGlobalCache } from './iptv';
import { getPlatformUrl, getNativeStreamProxyPort, isNativeApp } from './platform';
import { parseExpiryDate } from './subscription';
import {
  authenticateStalkerPortal,
  fetchStalkerLiveCategories,
  fetchStalkerVodCategories,
  fetchStalkerSeriesCategories,
  fetchAllStalkerLiveChannels,
  fetchStalkerVodAndSeriesCatalog,
  StalkerCatalogResumeState,
  StalkerPageCheckpointEvent,
  StalkerLiveCatalogTelemetry,
  StalkerWatchdogDiagnostic,
  StalkerExtractionPerfReport,
  getStalkerExtractionPerfReportData,
  saveStalkerExtractionPerfReport,
  scrubSensitiveText,
  onStalkerBackgroundPauseChange,
  clearStalkerListCache
} from './stalker';
import {
  FastJsonObjectBatchScanner,
  mapXtreamItemToCompact,
  StreamingM3UParser,
  parseM3UChunksAsync,
  ParsedM3UEntry,
  StreamingBatchResult
} from './streamScanner';

export {
  FastJsonObjectBatchScanner,
  FastJsonObjectBatchScanner as StreamingJsonArrayParser,
  StreamingM3UParser,
  parseM3UChunksAsync
};
export type { ParsedM3UEntry, StreamingBatchResult };

export interface ExtractionSectionMetrics {
  startedAt: number | null;
  endedAt: number | null;
  durationMs: number;
  completed: boolean;
  count: number;
  ratePerMin: number;
  completedPages?: number;
  remainingPages?: number;
  failedPages?: number;
  retryingPages?: number;
  totalKnownPages?: number;
}

export type ExtractionWatchdogAlert = StalkerWatchdogDiagnostic;

export interface ExtractionTelemetrySnapshot {
  runId: string;
  totalStartedAt: number;
  totalEndedAt: number | null;
  totalDurationMs: number;
  sections: {
    live: ExtractionSectionMetrics;
    movie: ExtractionSectionMetrics;
    series: ExtractionSectionMetrics;
  };
  watchdog?: ExtractionWatchdogAlert | null;
}

export interface ExtractionRunReport {
  runId: string;
  playlistId: string;
  playlistName: string;
  playlistType: 'm3u' | 'xtream' | 'stalker';
  status: 'completed' | 'incomplete' | 'error';
  generatedAt: string;
  totalStartedAt: number;
  totalEndedAt: number;
  totalDurationMs: number;
  sections: {
    live: ExtractionSectionMetrics;
    movie: ExtractionSectionMetrics;
    series: ExtractionSectionMetrics;
  };
  failedMoviesCategories?: number;
  failedSeriesCategories?: number;
  incompleteReason?: string | null;
  watchdog?: ExtractionWatchdogAlert | null;
}

const LAST_EXTRACTION_REPORT_KEY = 'achour_last_extraction_report';
const EXTRACTION_REPORT_HISTORY_KEY = 'achour_extraction_reports_history';

export function getLastExtractionReport(): ExtractionRunReport | null {
  try {
    const raw = localStorage.getItem(LAST_EXTRACTION_REPORT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as ExtractionRunReport) : null;
  } catch {
    return null;
  }
}

export function getExtractionReportHistory(): ExtractionRunReport[] {
  try {
    const raw = localStorage.getItem(EXTRACTION_REPORT_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ExtractionRunReport[]) : [];
  } catch {
    return [];
  }
}

export function saveExtractionRunReport(report: ExtractionRunReport): void {
  try {
    localStorage.setItem(LAST_EXTRACTION_REPORT_KEY, JSON.stringify(report));
    const history = getExtractionReportHistory().filter((r) => r && r.runId !== report.runId);
    const updated = [report, ...history].slice(0, 20);
    localStorage.setItem(EXTRACTION_REPORT_HISTORY_KEY, JSON.stringify(updated));
  } catch {}
}

export interface ExtractionProgress {
  playlistId?: string;
  runId?: string;
  stage: 'idle' | 'downloading' | 'parsing' | 'categorizing' | 'saving' | 'verifying' | 'paused' | 'completed' | 'error';
  percent: number;
  message: string;
  silent?: boolean;
  counts?: {
    live: number;
    movie: number;
    series: number;
  };
  completedTypes?: Array<'live' | 'movie' | 'series'>;
  liveReady?: boolean;
  movieReady?: boolean;
  seriesReady?: boolean;
  categoriesReady?: boolean;
  telemetry?: ExtractionTelemetrySnapshot;
  finalReport?: ExtractionRunReport;
}

export type ProgressCallback = (progress: ExtractionProgress) => void;

const yieldToEventLoop = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

/**
 * Handles the complete lifecycle of IPTV playlist extraction and persistence.
 * Optimized for low-RAM TV hardware (Fire TV Stick 4K 1st Gen / Fire OS 6 / 1.5GB RAM):
 * - Offloads network streaming, scanning & bucketed DB commits to a dedicated Web Worker
 * - Uses 64KB native loopback streaming relay on Android APK to eliminate CapacitorHttp heap OOM
 * - Writes primary-key `channel_buckets` (up to 2,000 compact records per bucket, 0 secondary indexes)
 * - Prioritizes Parallel Categories -> Live TV First -> Movies -> Series so Live TV is usable in seconds
 * - Exposes a live pub/sub progress bus so UI screens stay synchronized without restarting/freezing.
 */
export class ExtractionService {
  private static activeExtractions = new Map<string, Promise<boolean>>();
  private static abortControllers = new Map<string, AbortController>();
  private static activeWorkers = new Map<string, Worker>();
  private static subscribers = new Map<string, Set<ProgressCallback>>();
  private static latestProgress = new Map<string, ExtractionProgress>();
  private static suppressedPauseIds = new Set<string>();

  static isExtracting(playlistId: string): boolean {
    return this.activeExtractions.has(playlistId);
  }

  static isAnyExtracting(): boolean {
    return this.activeExtractions.size > 0;
  }

  static getLatestProgress(playlistId: string): ExtractionProgress | null {
    return this.latestProgress.get(playlistId) || null;
  }

  static subscribe(playlistId: string, cb: ProgressCallback): () => void {
    let set = this.subscribers.get(playlistId);
    if (!set) {
      set = new Set();
      this.subscribers.set(playlistId, set);
    }
    set.add(cb);

    const existing = this.latestProgress.get(playlistId);
    if (existing) {
      try { cb(existing); } catch {}
    }

    return () => {
      const s = this.subscribers.get(playlistId);
      if (s) {
        s.delete(cb);
        if (s.size === 0) this.subscribers.delete(playlistId);
      }
    };
  }

  private static emitGlobalProgress(playlistId: string, progress: ExtractionProgress) {
    const payload: ExtractionProgress = { ...progress, playlistId };
    this.latestProgress.set(playlistId, payload);

    try {
      (window as any).__ACHOUR_EXTRACTION_PROGRESS__ =
        payload.stage === 'completed' ? null : payload;
      window.dispatchEvent(new CustomEvent('achour_extraction_progress', { detail: payload }));
    } catch {}

    const set = this.subscribers.get(playlistId);
    if (set) {
      for (const cb of Array.from(set)) {
        try { cb(payload); } catch {}
      }
    }
  }

  private static emitTypeReady(playlistId: string, mediaType: 'live' | 'movie' | 'series' | 'categories', count: number) {
    try {
      window.dispatchEvent(
        new CustomEvent('achour_type_ready', {
          detail: { playlistId, mediaType, count }
        })
      );
    } catch {}
  }

  static cancel(playlistId: string, suppressPauseSave = false) {
    if (suppressPauseSave) {
      this.suppressedPauseIds.add(playlistId);
    }
    const w = this.activeWorkers.get(playlistId);
    if (w) {
      try { w.postMessage({ type: 'cancel' }); } catch {}
      setTimeout(() => {
        try { w.terminate(); } catch {}
      }, 200);
      this.activeWorkers.delete(playlistId);
    }
    const ctrl = this.abortControllers.get(playlistId);
    if (ctrl) {
      try { ctrl.abort(); } catch {}
      this.abortControllers.delete(playlistId);
    }
    this.activeExtractions.delete(playlistId);
  }

  static cancelAll(suppressPauseSave = true) {
    for (const id of Array.from(this.activeExtractions.keys())) {
      this.cancel(id, suppressPauseSave);
    }
    for (const [id, ctrl] of this.abortControllers.entries()) {
      if (suppressPauseSave) this.suppressedPauseIds.add(id);
      try { ctrl.abort(); } catch {}
    }
    for (const w of this.activeWorkers.values()) {
      try { w.terminate(); } catch {}
    }
    this.abortControllers.clear();
    this.activeWorkers.clear();
    this.activeExtractions.clear();
  }

  /**
   * Resets in-memory IPTV caches, active progress pointers, and cancels in-flight extractions
   * when switching active playlist, while strictly preserving IndexedDB data of all playlists.
   */
  static async purgeStorageForSwitch(keepM3uFileKeys: string[] = []): Promise<void> {
    this.cancelAll(false);
    try {
      (window as any).__ACHOUR_EXTRACTION_PROGRESS__ = null;
    } catch {}
    try {
      iptvGlobalCache.clear();
      clearChannelsQueryCache();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('achour_clear_session_cache'));
      }
    } catch {}
    try {
      localStorage.removeItem('achour_last_stream_id');
      const keepSet = new Set(keepM3uFileKeys.filter(Boolean));
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('achour_m3u_file_') && !keepSet.has(k)) {
          keysToRemove.push(k);
        }
      }
      for (const k of keysToRemove) {
        localStorage.removeItem(k);
      }
    } catch {}
  }

  static async extract(
    playlist: Playlist,
    onProgress?: ProgressCallback,
    force = false,
    options?: { silent?: boolean; retryFailedPagesOnly?: boolean }
  ): Promise<boolean> {
    const playlistId = playlist.id;
    this.suppressedPauseIds.delete(playlistId);

    const unsubscribe = onProgress ? this.subscribe(playlistId, onProgress) : () => {};

    // Attach cleanly to existing active extraction instead of returning fake progress
    const existingPromise = this.activeExtractions.get(playlistId);
    if (existingPromise) {
      try {
        return await existingPromise;
      } finally {
        unsubscribe();
      }
    }

    const runPromise = this.executeExtraction(playlist, force, options);
    this.activeExtractions.set(playlistId, runPromise);

    try {
      return await runPromise;
    } finally {
      unsubscribe();
      if (this.activeExtractions.get(playlistId) === runPromise) {
        this.activeExtractions.delete(playlistId);
      }
    }
  }

  /**
   * Silently retries only pending/failed pages in the background on reopen without wiping saved data
   * or blocking the user with the full-screen extraction modal.
   */
  static async resumeFailedInBackground(playlist: Playlist, onProgress?: ProgressCallback): Promise<boolean> {
    return this.extract(playlist, onProgress, false, {
      silent: true,
      retryFailedPagesOnly: true
    });
  }

  private static async executeExtraction(
    playlist: Playlist,
    force: boolean,
    options?: { silent?: boolean; retryFailedPagesOnly?: boolean }
  ): Promise<boolean> {
    const playlistId = playlist.id;
    const isSilent = Boolean(options?.silent);
    const runId = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    const controller = new AbortController();
    this.abortControllers.set(playlistId, controller);

    const existingStatus = !force || playlist.type === 'stalker'
      ? await getPlaylistExtractionStatus(playlistId)
      : null;
    let lastPercent = existingStatus?.stage === 'paused' ? (existingStatus.percent || 5) : 5;
    let currentCounts = {
      live: existingStatus?.counts?.live || 0,
      movie: existingStatus?.counts?.movie || 0,
      series: existingStatus?.counts?.series || 0
    };
    const resumeState: Partial<ExtractionStatusRecord> & { stalkerResume?: any } = {
      completedTypes: existingStatus?.completedTypes || [],
      liveReady: existingStatus?.liveReady || false,
      movieReady: existingStatus?.movieReady || false,
      seriesReady: existingStatus?.seriesReady || false,
      categoriesReady: existingStatus?.categoriesReady || false,
      completedCategories: existingStatus?.completedCategories || {},
      m3uSavedEntries: existingStatus?.m3uSavedEntries || 0,
      savedOffsetByType: existingStatus?.savedOffsetByType || {},
      bucketSeq: existingStatus?.bucketSeq,
      stalkerResume: (existingStatus as any)?.stalkerResume
    };

    const emitProgress = (p: ExtractionProgress) => {
      lastPercent = p.percent;
      if (p.counts) currentCounts = p.counts;
      if (p.completedTypes) resumeState.completedTypes = p.completedTypes;
      if (typeof p.liveReady === 'boolean') resumeState.liveReady = p.liveReady;
      if (typeof p.movieReady === 'boolean') resumeState.movieReady = p.movieReady;
      if (typeof p.seriesReady === 'boolean') resumeState.seriesReady = p.seriesReady;
      if (typeof p.categoriesReady === 'boolean') resumeState.categoriesReady = p.categoriesReady;
      const withRun: ExtractionProgress = { ...p, runId: p.runId || runId };
      this.emitGlobalProgress(playlistId, isSilent ? { ...withRun, silent: true } : withRun);
    };

    const updateResumeCheckpoint = (patch: Partial<ExtractionStatusRecord> & { stalkerResume?: any }) => {
      if (patch.completedTypes) resumeState.completedTypes = patch.completedTypes;
      if (typeof patch.liveReady === 'boolean') resumeState.liveReady = patch.liveReady;
      if (typeof patch.movieReady === 'boolean') resumeState.movieReady = patch.movieReady;
      if (typeof patch.seriesReady === 'boolean') resumeState.seriesReady = patch.seriesReady;
      if (typeof patch.categoriesReady === 'boolean') resumeState.categoriesReady = patch.categoriesReady;
      if (patch.completedCategories) resumeState.completedCategories = patch.completedCategories;
      if (patch.savedOffsetByType) resumeState.savedOffsetByType = patch.savedOffsetByType;
      if (typeof patch.m3uSavedEntries === 'number') resumeState.m3uSavedEntries = patch.m3uSavedEntries;
      if (typeof patch.bucketSeq === 'number') resumeState.bucketSeq = patch.bucketSeq;
      if (patch.counts) currentCounts = patch.counts;
      if (typeof patch.percent === 'number') lastPercent = patch.percent;
      if (patch.stalkerResume !== undefined) resumeState.stalkerResume = patch.stalkerResume;
    };

    try {
      if (!force && existingStatus && existingStatus.stage === 'completed') {
        emitProgress({
          stage: 'completed',
          percent: 100,
          message: 'تم التحميل من الذاكرة المحلية',
          counts: existingStatus.counts || { live: 0, movie: 0, series: 0 },
          liveReady: true,
          movieReady: true,
          seriesReady: true,
          categoriesReady: true,
          completedTypes: ['live', 'movie', 'series']
        });
        return true;
      }

      if (force && playlist.type !== 'stalker') {
        await clearPlaylistData(playlistId);
        lastPercent = 5;
        currentCounts = { live: 0, movie: 0, series: 0 };
        resumeState.completedTypes = [];
        resumeState.liveReady = false;
        resumeState.movieReady = false;
        resumeState.seriesReady = false;
        resumeState.categoriesReady = false;
        resumeState.completedCategories = {};
        resumeState.savedOffsetByType = {};
        resumeState.m3uSavedEntries = 0;
      }

      let effectivePlaylist: Playlist = { ...playlist };

      // Auto-Upgrade M3U URLs with embedded Xtream credentials (get.php?username=...&password=...)
      if (effectivePlaylist.url && !effectivePlaylist.url.startsWith('local_file://')) {
        try {
          const testUrl = new URL(effectivePlaylist.url.startsWith('http') ? effectivePlaylist.url : 'http://' + effectivePlaylist.url);
          const u = testUrl.searchParams.get('username') || effectivePlaylist.username;
          const p = testUrl.searchParams.get('password') || effectivePlaylist.password;
          if (u && p) {
            effectivePlaylist = {
              ...effectivePlaylist,
              type: 'xtream',
              username: u,
              password: p,
              url: testUrl.origin,
              portal: testUrl.origin
            };

            try {
              const rawLocal = localStorage.getItem('achour_local_playlists');
              if (rawLocal) {
                const list: Playlist[] = JSON.parse(rawLocal);
                const updated = list.map(item => item.id === playlist.id ? { ...item, ...effectivePlaylist } : item);
                localStorage.setItem('achour_local_playlists', JSON.stringify(updated));
              }
            } catch {}
          }
        } catch {}
      }

      emitProgress({
        stage: 'downloading',
        percent: Math.max(5, lastPercent),
        message: existingStatus?.stage === 'paused' ? 'جاري استئناف الاستخراج...' : 'جاري الاتصال بالسيرفر...',
        counts: currentCounts,
        liveReady: resumeState.liveReady,
        movieReady: resumeState.movieReady,
        seriesReady: resumeState.seriesReady,
        categoriesReady: resumeState.categoriesReady,
        completedTypes: resumeState.completedTypes
      });

      // Use Dedicated Off-Thread Web Worker for Xtream & Remote M3U whenever Worker is supported
      const canUseWorker =
        typeof Worker !== 'undefined' &&
        (effectivePlaylist.type === 'xtream' ||
          (effectivePlaylist.type === 'm3u' && Boolean(effectivePlaylist.url) && !effectivePlaylist.url!.startsWith('local_file://')));

      if (canUseWorker) {
        try {
          const workerOk = await this.runExtractionInWorker(
            effectivePlaylist,
            existingStatus,
            force,
            controller.signal,
            emitProgress,
            updateResumeCheckpoint
          );
          if (workerOk) return true;
        } catch (workerErr: any) {
          if (workerErr?.name === 'AbortError' || controller.signal.aborted) throw workerErr;
          console.warn('[ExtractionService] Worker fell back to main-thread fast pipeline:', workerErr?.message);
        }
      }

      if (effectivePlaylist.type === 'm3u') {
        return await this.extractM3UStreaming(effectivePlaylist, emitProgress, controller.signal, existingStatus, updateResumeCheckpoint);
      } else if (effectivePlaylist.type === 'xtream') {
        return await this.extractXtreamBatched(effectivePlaylist, emitProgress, controller.signal, existingStatus, updateResumeCheckpoint);
      } else if (effectivePlaylist.type === 'stalker') {
        return await this.extractStalker(
          effectivePlaylist,
          emitProgress,
          controller.signal,
          force,
          existingStatus,
          updateResumeCheckpoint,
          Boolean(options?.retryFailedPagesOnly),
          runId
        );
      }

      return false;
    } catch (error: any) {
      if (error?.name === 'AbortError' || controller.signal.aborted) {
        if (this.suppressedPauseIds.has(playlistId)) {
          this.suppressedPauseIds.delete(playlistId);
          return false;
        }
        await setPlaylistExtractionStatus(playlistId, {
          stage: 'paused',
          percent: lastPercent,
          message: 'تم إيقاف الاستخراج مؤقتاً',
          counts: currentCounts,
          completedTypes: resumeState.completedTypes,
          liveReady: resumeState.liveReady,
          movieReady: resumeState.movieReady,
          seriesReady: resumeState.seriesReady,
          categoriesReady: resumeState.categoriesReady,
          completedCategories: resumeState.completedCategories,
          savedOffsetByType: resumeState.savedOffsetByType,
          bucketSeq: resumeState.bucketSeq,
          m3uSavedEntries: resumeState.m3uSavedEntries ?? (currentCounts.live + currentCounts.movie + currentCounts.series),
          ...(resumeState.stalkerResume ? { stalkerResume: resumeState.stalkerResume } : {})
        } as any);
        emitProgress({
          stage: 'paused',
          percent: lastPercent,
          message: 'تم إيقاف الاستخراج مؤقتاً (يمكن المشاهدة أو الاستئناف)',
          counts: currentCounts,
          completedTypes: resumeState.completedTypes,
          liveReady: resumeState.liveReady,
          movieReady: resumeState.movieReady,
          seriesReady: resumeState.seriesReady,
          categoriesReady: resumeState.categoriesReady
        });
        return false;
      }

      const hasPartialSaved =
        Boolean(resumeState.liveReady) ||
        Boolean(resumeState.movieReady) ||
        Boolean(resumeState.seriesReady) ||
        Boolean(resumeState.stalkerResume) ||
        currentCounts.live + currentCounts.movie + currentCounts.series > 0;
      await setPlaylistExtractionStatus(playlistId, {
        stage: hasPartialSaved ? 'paused' : 'error',
        percent: hasPartialSaved ? lastPercent : 0,
        message: `فشل الاستخراج: ${error?.message || 'خطأ غير معروف'}`,
        counts: currentCounts,
        completedTypes: resumeState.completedTypes,
        liveReady: resumeState.liveReady,
        movieReady: resumeState.movieReady,
        seriesReady: resumeState.seriesReady,
        categoriesReady: resumeState.categoriesReady,
        completedCategories: resumeState.completedCategories,
        savedOffsetByType: resumeState.savedOffsetByType,
        bucketSeq: resumeState.bucketSeq,
        m3uSavedEntries: resumeState.m3uSavedEntries ?? (currentCounts.live + currentCounts.movie + currentCounts.series),
        ...(resumeState.stalkerResume ? { stalkerResume: resumeState.stalkerResume } : {})
      });
      emitProgress({
        stage: hasPartialSaved ? 'paused' : 'error',
        percent: hasPartialSaved ? lastPercent : 0,
        message: `فشل الاستخراج: ${error?.message || 'خطأ غير معروف'}`,
        counts: currentCounts,
        completedTypes: resumeState.completedTypes,
        liveReady: resumeState.liveReady,
        movieReady: resumeState.movieReady,
        seriesReady: resumeState.seriesReady,
        categoriesReady: resumeState.categoriesReady
      });
      return false;
    } finally {
      this.suppressedPauseIds.delete(playlistId);
      if (this.abortControllers.get(playlistId) === controller) {
        this.abortControllers.delete(playlistId);
      }
      const w = this.activeWorkers.get(playlistId);
      if (w) {
        try { w.terminate(); } catch {}
        this.activeWorkers.delete(playlistId);
      }
    }
  }

  private static runExtractionInWorker(
    playlist: Playlist,
    existingStatus: ExtractionStatusRecord | null,
    force: boolean,
    signal: AbortSignal,
    emitProgress: (p: ExtractionProgress) => void,
    onCheckpoint: (patch: Partial<ExtractionStatusRecord>) => void
  ): Promise<boolean> {
    return new Promise((resolve, reject) => {
      if (signal.aborted) {
        reject(new DOMException('Extraction aborted by user', 'AbortError'));
        return;
      }

      let worker: Worker;
      try {
        worker = new Worker(new URL('../workers/iptvExtractor.worker.ts', import.meta.url), {
          type: 'module'
        });
      } catch (initErr) {
        reject(initErr);
        return;
      }

      const playlistId = playlist.id;
      this.activeWorkers.set(playlistId, worker);
      let settled = false;

      const cleanup = () => {
        signal.removeEventListener('abort', onAbort);
        if (this.activeWorkers.get(playlistId) === worker) {
          this.activeWorkers.delete(playlistId);
        }
        try { worker.terminate(); } catch {}
      };

      const onAbort = () => {
        try { worker.postMessage({ type: 'cancel' }); } catch {}
        if (!settled) {
          settled = true;
          setTimeout(() => cleanup(), 150);
          reject(new DOMException('Extraction aborted by user', 'AbortError'));
        }
      };
      signal.addEventListener('abort', onAbort, { once: true });

      worker.onmessage = (event: MessageEvent<any>) => {
        if (settled) return;
        const msg = event.data;
        if (!msg) return;

        if (msg.kind === 'progress') {
          onCheckpoint({
            counts: msg.counts,
            completedTypes: msg.completedTypes,
            liveReady: msg.liveReady,
            movieReady: msg.movieReady,
            seriesReady: msg.seriesReady,
            categoriesReady: msg.categoriesReady,
            savedOffsetByType: msg.savedOffsetByType,
            bucketSeq: msg.bucketSeq,
            m3uSavedEntries: msg.m3uSavedEntries,
            percent: msg.percent
          });
          emitProgress({
            stage: msg.stage || 'saving',
            percent: msg.percent ?? 10,
            message: msg.message || '',
            counts: msg.counts,
            completedTypes: msg.completedTypes,
            liveReady: msg.liveReady,
            movieReady: msg.movieReady,
            seriesReady: msg.seriesReady,
            categoriesReady: msg.categoriesReady
          });
        } else if (msg.kind === 'type_ready') {
          this.emitTypeReady(playlistId, msg.mediaType, msg.count || 0);
        } else if (msg.kind === 'done') {
          settled = true;
          cleanup();
          const st: ExtractionStatusRecord = msg.status || {
            stage: 'completed',
            percent: 100,
            message: 'تم استخراج القائمة بالكامل'
          };
          emitProgress({
            stage: 'completed',
            percent: 100,
            message: st.message || 'تم استخراج القائمة بالكامل',
            counts: st.counts,
            completedTypes: st.completedTypes || ['live', 'movie', 'series'],
            liveReady: true,
            movieReady: true,
            seriesReady: true,
            categoriesReady: true
          });
          resolve(true);
        } else if (msg.kind === 'aborted') {
          settled = true;
          cleanup();
          reject(new DOMException('Extraction aborted by user', 'AbortError'));
        } else if (msg.kind === 'error') {
          settled = true;
          cleanup();
          reject(new Error(msg.message || 'Worker failed'));
        }
      };

      worker.onerror = (err) => {
        if (!settled) {
          settled = true;
          cleanup();
          reject(new Error(err?.message || 'Worker execution error'));
        }
      };

      let cleanHost = (playlist.url || '').trim().replace(/\/+$/, '').replace(/\/(player_api|get|index)\.php.*$/i, '');
      if (cleanHost && !cleanHost.startsWith('http')) cleanHost = 'http://' + cleanHost;

      worker.postMessage({
        type: 'start',
        playlistId,
        mode: playlist.type === 'xtream' ? 'xtream' : 'm3u',
        isNativeApp: isNativeApp(),
        nativeProxyPort: getNativeStreamProxyPort(),
        origin: typeof window !== 'undefined' ? window.location.origin : '',
        force,
        existingStatus: existingStatus || null,
        cleanHost,
        username: playlist.username || '',
        password: playlist.password || '',
        m3uUrl: playlist.url || ''
      });
    });
  }

  private static async persistStreamingBatch(
    playlistId: string,
    batch: StreamingBatchResult,
    signal: AbortSignal
  ) {
    await saveStreamingBatch(playlistId, batch, signal);
  }

  private static async extractM3UStreaming(
    playlist: Playlist,
    onProgress: ProgressCallback,
    signal: AbortSignal,
    existingStatus: ExtractionStatusRecord | null,
    onCheckpoint?: (patch: Partial<ExtractionStatusRecord>) => void
  ): Promise<boolean> {
    const playlistId = playlist.id;
    const url = playlist.url || '';

    // Route M3U links with Xtream credentials directly to Xtream endpoint
    if (url.includes('username=') && url.includes('password=')) {
      try {
        const testUrl = new URL(url.startsWith('http') ? url : 'http://' + url);
        const u = testUrl.searchParams.get('username');
        const p = testUrl.searchParams.get('password');
        if (u && p) {
          return await this.extractXtreamBatched({
            ...playlist,
            type: 'xtream',
            username: u,
            password: p,
            url: testUrl.origin,
            portal: testUrl.origin
          }, onProgress, signal, existingStatus, onCheckpoint);
        }
      } catch {}
    }

    const skipEntries = existingStatus?.stage === 'paused'
      ? Math.max(
          existingStatus.m3uSavedEntries || 0,
          (existingStatus.counts?.live || 0) + (existingStatus.counts?.movie || 0) + (existingStatus.counts?.series || 0)
        )
      : 0;

    let lastCheckpointItems = skipEntries;
    const recordM3UBatch = async (curCounts: { live: number; movie: number; series: number }, pct: number) => {
      const totalSaved = curCounts.live + curCounts.movie + curCounts.series;
      onCheckpoint?.({ counts: curCounts, m3uSavedEntries: totalSaved, percent: pct });
      if (totalSaved - lastCheckpointItems >= 12000) {
        lastCheckpointItems = totalSaved;
        await setPlaylistExtractionStatus(playlistId, {
          stage: 'saving',
          percent: pct,
          message: `جاري الحفظ التدريجي (${totalSaved.toLocaleString()})...`,
          counts: curCounts,
          m3uSavedEntries: totalSaved
        });
      }
    };

    // Handle local M3U content stored locally in chunks without .split('\n')
    if (url.startsWith('local_file://')) {
      const fileName = url.replace('local_file://', '');
      const localContent = localStorage.getItem('achour_m3u_file_' + fileName) || '';
      if (!localContent) throw new Error('الملف المحلي فارغ');

      const totalLen = localContent.length;
      const CHUNK_CHARS = 1024 * 1024;
      let processedChars = 0;
      async function* localChunkGenerator() {
        for (let offset = 0; offset < totalLen; offset += CHUNK_CHARS) {
          processedChars = Math.min(totalLen, offset + CHUNK_CHARS);
          yield localContent.slice(offset, offset + CHUNK_CHARS);
        }
      }

      const counts = await parseM3UChunksAsync(
        localChunkGenerator(),
        async (batch, curCounts) => {
          await this.persistStreamingBatch(playlistId, batch, signal);
          const totalItems = curCounts.live + curCounts.movie + curCounts.series;
          const pct = Math.min(98, 12 + Math.round((processedChars / Math.max(1, totalLen)) * 85));
          await recordM3UBatch(curCounts, pct);
          onProgress({
            stage: 'saving',
            percent: Math.max(12, pct),
            message: `تم حفظ ${totalItems.toLocaleString()} عنصر...`,
            counts: curCounts
          });
        },
        { batchSize: 2500, signal, skipEntries }
      );

      const totalSaved = counts.live + counts.movie + counts.series;
      const finalStatus = {
        stage: 'completed' as const,
        percent: 100,
        message: 'تم استخراج القائمة بنجاح',
        counts,
        m3uSavedEntries: totalSaved,
        completedTypes: ['live', 'movie', 'series'] as ('live' | 'movie' | 'series')[],
        liveReady: true,
        movieReady: true,
        seriesReady: true,
        categoriesReady: true
      };
      await setPlaylistExtractionStatus(playlistId, finalStatus);
      this.emitTypeReady(playlistId, 'live', counts.live);
      this.emitTypeReady(playlistId, 'movie', counts.movie);
      this.emitTypeReady(playlistId, 'series', counts.series);
      onProgress(finalStatus);
      return true;
    }

    if (!url) throw new Error('رابط القائمة فارغ');

    const fetchUrl = getPlatformUrl('m3u', url);
    onProgress({ stage: 'downloading', percent: Math.max(10, existingStatus?.percent || 10), message: 'جاري فتح تدفق البيانات...' });

    const response = await fetch(fetchUrl, { signal });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const contentLengthHeader = response.headers.get('content-length');
    const totalBytes = contentLengthHeader ? parseInt(contentLengthHeader, 10) : 0;
    let receivedBytes = 0;

    if (response.body) {
      const reader = response.body.getReader();
      async function* streamReaderGenerator() {
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) {
              receivedBytes += value.byteLength;
              yield value;
            }
          }
        } finally {
          reader.releaseLock();
        }
      }

      const counts = await parseM3UChunksAsync(
        streamReaderGenerator(),
        async (batch, curCounts) => {
          await this.persistStreamingBatch(playlistId, batch, signal);
          const totalItems = curCounts.live + curCounts.movie + curCounts.series;
          const pct = totalBytes > 0
            ? Math.min(98, 12 + Math.round((receivedBytes / totalBytes) * 85))
            : Math.min(96, 15 + Math.round((1 - Math.exp(-totalItems / 35000)) * 80));

          await recordM3UBatch(curCounts, pct);
          onProgress({
            stage: 'saving',
            percent: pct,
            message: `جاري الحفظ التدريجي (${totalItems.toLocaleString()})...`,
            counts: curCounts
          });
        },
        { batchSize: 2500, signal, skipEntries }
      );

      const totalSaved = counts.live + counts.movie + counts.series;
      const finalStatus = {
        stage: 'completed' as const,
        percent: 100,
        message: 'تم استخراج القائمة بنجاح',
        counts,
        m3uSavedEntries: totalSaved,
        completedTypes: ['live', 'movie', 'series'] as ('live' | 'movie' | 'series')[],
        liveReady: true,
        movieReady: true,
        seriesReady: true,
        categoriesReady: true
      };
      await setPlaylistExtractionStatus(playlistId, finalStatus);
      this.emitTypeReady(playlistId, 'live', counts.live);
      this.emitTypeReady(playlistId, 'movie', counts.movie);
      this.emitTypeReady(playlistId, 'series', counts.series);
      onProgress(finalStatus);
      return true;
    } else {
      const text = await response.text();
      const CHUNK_CHARS = 1024 * 1024;
      let processedChars = 0;
      async function* textChunkGenerator() {
        for (let offset = 0; offset < text.length; offset += CHUNK_CHARS) {
          processedChars = Math.min(text.length, offset + CHUNK_CHARS);
          yield text.slice(offset, offset + CHUNK_CHARS);
        }
      }
      const counts = await parseM3UChunksAsync(
        textChunkGenerator(),
        async (batch, curCounts) => {
          await this.persistStreamingBatch(playlistId, batch, signal);
          const totalItems = curCounts.live + curCounts.movie + curCounts.series;
          const pct = Math.min(98, 12 + Math.round((processedChars / Math.max(1, text.length)) * 85));
          await recordM3UBatch(curCounts, pct);
          onProgress({
            stage: 'saving',
            percent: pct,
            message: `جاري الحفظ (${totalItems.toLocaleString()})...`,
            counts: curCounts
          });
        },
        { batchSize: 2500, signal, skipEntries }
      );

      const totalSaved = counts.live + counts.movie + counts.series;
      const finalStatus = {
        stage: 'completed' as const,
        percent: 100,
        message: 'تم استخراج القائمة بنجاح',
        counts,
        m3uSavedEntries: totalSaved,
        completedTypes: ['live', 'movie', 'series'] as ('live' | 'movie' | 'series')[],
        liveReady: true,
        movieReady: true,
        seriesReady: true,
        categoriesReady: true
      };
      await setPlaylistExtractionStatus(playlistId, finalStatus);
      this.emitTypeReady(playlistId, 'live', counts.live);
      this.emitTypeReady(playlistId, 'movie', counts.movie);
      this.emitTypeReady(playlistId, 'series', counts.series);
      onProgress(finalStatus);
      return true;
    }
  }

  private static async saveRawXtreamSlices(
    rawList: any[],
    startOrderIndex: number,
    type: 'live' | 'movie' | 'series',
    playlistId: string,
    cleanHost: string,
    encodedUser: string,
    encodedPass: string,
    signal: AbortSignal,
    onSliceSaved?: (savedTotalForType: number) => void
  ): Promise<number> {
    const SLICE = 4000;
    const total = rawList.length;
    for (let i = 0; i < total; i += SLICE) {
      if (signal.aborted) throw new DOMException('Extraction aborted by user', 'AbortError');
      const end = Math.min(i + SLICE, total);
      const grouped = new Map<string, CompactChannelRecord[]>();
      for (let j = i; j < end; j++) {
        const { categoryId, record } = mapXtreamItemToCompact(
          rawList[j],
          startOrderIndex + j,
          type,
          cleanHost,
          encodedUser,
          encodedPass
        );
        let arr = grouped.get(categoryId);
        if (!arr) {
          arr = [];
          grouped.set(categoryId, arr);
        }
        arr.push(record);
      }
      await saveCategoryBucketsBatch(playlistId, type, grouped, signal);
      onSliceSaved?.(startOrderIndex + end);
      await yieldToEventLoop();
    }
    return total;
  }

  /**
   * Main-thread fallback fast streaming Xtream JSON parser using FastJsonObjectBatchScanner
   * + bucketed IndexedDB writes.
   */
  private static async streamXtreamArray(
    cleanHost: string,
    username: string,
    password: string,
    encodedUser: string,
    encodedPass: string,
    action: string,
    type: 'live' | 'movie' | 'series',
    playlistId: string,
    signal: AbortSignal,
    skipItems: number,
    onBatchSaved: (totalProcessed: number, bytesReceived: number, contentLength: number) => Promise<void>
  ): Promise<{ ok: boolean; isArray: boolean; totalItems: number }> {
    const apiUrl = `${cleanHost}/player_api.php`;
    const fetchUrl = getPlatformUrl('xtream', apiUrl, { username, password, action });

    const response = await fetch(fetchUrl, {
      signal,
      headers: {
        Accept: 'application/json, text/plain, */*',
        'User-Agent': 'IPTVSmartersPro/3.1.5 (Linux; Android 12)'
      }
    });

    if (!response.ok && response.status !== 884) {
      return { ok: false, isArray: true, totalItems: 0 };
    }
    if (!response.body) {
      return { ok: false, isArray: true, totalItems: 0 };
    }

    const contentLengthHeader = response.headers.get('content-length');
    const contentLength = contentLengthHeader ? parseInt(contentLengthHeader, 10) || 0 : 0;
    let bytesReceived = 0;

    const scanner = new FastJsonObjectBatchScanner(600, skipItems);
    const decoder = new TextDecoder('utf-8');
    const reader = response.body.getReader();

    let groupedBuffer = new Map<string, CompactChannelRecord[]>();
    let bufferedCount = 0;

    const flushBuckets = async () => {
      if (groupedBuffer.size === 0) return;
      const snap = groupedBuffer;
      groupedBuffer = new Map();
      bufferedCount = 0;
      await saveCategoryBucketsBatch(playlistId, type, snap, signal);
      await onBatchSaved(scanner.totalItems, bytesReceived, contentLength);
      await yieldToEventLoop();
    };

    const collectBatch = (items: Array<{ item: any; index: number }>) => {
      for (let i = 0; i < items.length; i++) {
        const entry = items[i];
        const { categoryId, record } = mapXtreamItemToCompact(
          entry.item,
          entry.index,
          type,
          cleanHost,
          encodedUser,
          encodedPass
        );
        let arr = groupedBuffer.get(categoryId);
        if (!arr) {
          arr = [];
          groupedBuffer.set(categoryId, arr);
        }
        arr.push(record);
        bufferedCount++;
      }
    };

    try {
      while (true) {
        if (signal.aborted) throw new DOMException('Extraction aborted by user', 'AbortError');
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.byteLength > 0) {
          bytesReceived += value.byteLength;
          const chunkText = decoder.decode(value, { stream: true });
          scanner.feedChunk(chunkText, collectBatch);
          if (scanner.invalidNotArray) {
            try { await reader.cancel(); } catch {}
            return { ok: false, isArray: false, totalItems: 0 };
          }
          if (bufferedCount >= 3500) {
            await flushBuckets();
          }
        }
      }

      const tail = decoder.decode();
      if (tail) scanner.feedChunk(tail, collectBatch);
      scanner.finish(collectBatch);
      await flushBuckets();
    } finally {
      try { reader.releaseLock(); } catch {}
    }

    return { ok: true, isArray: !scanner.invalidNotArray, totalItems: scanner.totalItems };
  }

  private static async extractXtreamBatched(
    playlist: Playlist,
    onProgress: ProgressCallback,
    signal: AbortSignal,
    existingStatus: ExtractionStatusRecord | null,
    onCheckpoint?: (patch: Partial<ExtractionStatusRecord>) => void
  ): Promise<boolean> {
    const { url, username, password } = playlist;
    const playlistId = playlist.id;
    let cleanHost = (url || '').trim().replace(/\/+$/, '').replace(/\/(player_api|get|index)\.php.*$/i, '');
    if (cleanHost && !cleanHost.startsWith('http')) cleanHost = 'http://' + cleanHost;

    const u = username ? encodeURIComponent(username) : '';
    const p = password ? encodeURIComponent(password) : '';

    await saveXtreamPlaylistConfig(playlistId, { cleanHost, encodedUser: u, encodedPass: p });

    const completedSet = new Set<'live' | 'movie' | 'series'>(existingStatus?.completedTypes || []);
    const completedCatSets: Record<'live' | 'movie' | 'series', Set<string>> = {
      live: new Set<string>(existingStatus?.completedCategories?.live || []),
      movie: new Set<string>(existingStatus?.completedCategories?.movie || []),
      series: new Set<string>(existingStatus?.completedCategories?.series || [])
    };
    const savedOffsetByType: Partial<Record<'live' | 'movie' | 'series', number>> = {
      ...(existingStatus?.savedOffsetByType || {})
    };
    const counts = {
      live: existingStatus?.counts?.live || 0,
      movie: existingStatus?.counts?.movie || 0,
      series: existingStatus?.counts?.series || 0
    };

    const serializeCompletedCategories = (): Partial<Record<'live' | 'movie' | 'series', string[]>> => ({
      live: Array.from(completedCatSets.live),
      movie: Array.from(completedCatSets.movie),
      series: Array.from(completedCatSets.series)
    });

    const syncCheckpoint = (pct: number) => {
      onCheckpoint?.({
        percent: pct,
        counts: { ...counts },
        completedTypes: Array.from(completedSet),
        liveReady: completedSet.has('live'),
        movieReady: completedSet.has('movie'),
        seriesReady: completedSet.has('series'),
        categoriesReady: true,
        completedCategories: serializeCompletedCategories(),
        savedOffsetByType: { ...savedOffsetByType }
      });
    };

    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');

    const typeConfigs: Array<{
      type: 'live' | 'movie' | 'series';
      action: string;
      catAction: string;
      label: string;
      startPct: number;
      endPct: number;
    }> = [
      { type: 'live', action: 'get_live_streams', catAction: 'get_live_categories', label: 'القنوات المباشرة', startPct: 12, endPct: 36 },
      { type: 'movie', action: 'get_vod_streams', catAction: 'get_vod_categories', label: 'الأفلام', startPct: 36, endPct: 76 },
      { type: 'series', action: 'get_series', catAction: 'get_series_categories', label: 'المسلسلات', startPct: 76, endPct: 99 }
    ];

    const categoriesByType: Record<'live' | 'movie' | 'series', any[]> = {
      live: [],
      movie: [],
      series: []
    };

    onProgress({ stage: 'categorizing', percent: 6, message: 'جاري تجهيز جميع الأقسام...', counts: { ...counts } });
    await Promise.all(
      typeConfigs.map(async (cfg) => {
        if (signal.aborted) return;
        let storedCats = await getCategoriesByPlaylistAndType(playlistId, cfg.type);
        if (!storedCats || storedCats.length === 0) {
          const catRes = await xtreamFetch(cleanHost, username || '', password || '', cfg.catAction, {}, 1, signal);
          if (catRes.ok && catRes.rawList?.length) {
            const mappedCats = catRes.rawList.map((c: any, idx: number) => ({
              category_id: String(c.category_id || c.id || idx),
              category_name: String(c.category_name || c.name || ''),
              type: cfg.type,
              orderIndex: idx
            }));
            await saveCategories(mappedCats, cfg.type, playlistId, { batchSize: 2000, signal });
            storedCats = mappedCats;
          } else {
            storedCats = [];
          }
        }
        categoriesByType[cfg.type] = storedCats;
      })
    );

    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    this.emitTypeReady(playlistId, 'categories', categoriesByType.live.length + categoriesByType.movie.length + categoriesByType.series.length);
    syncCheckpoint(12);

    // Priority order: LIVE -> MOVIES -> SERIES
    for (const cfg of typeConfigs) {
      if (completedSet.has(cfg.type)) continue;
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');

      const pctSpan = cfg.endPct - cfg.startPct;
      const resumeOffset = existingStatus?.stage === 'paused' ? (savedOffsetByType[cfg.type] || 0) : 0;

      try {
        onProgress({
          stage: 'downloading',
          percent: cfg.startPct,
          message: resumeOffset > 0
            ? `استكمال ${cfg.label} من العنصر ${resumeOffset.toLocaleString()}...`
            : `جاري تحميل ${cfg.label}...`,
          counts: { ...counts },
          liveReady: completedSet.has('live'),
          movieReady: completedSet.has('movie'),
          seriesReady: completedSet.has('series'),
          categoriesReady: true,
          completedTypes: Array.from(completedSet)
        });

        let handled = false;
        let lastPersistedOffset = resumeOffset;

        try {
          const streamResult = await this.streamXtreamArray(
            cleanHost,
            username || '',
            password || '',
            u,
            p,
            cfg.action,
            cfg.type,
            playlistId,
            signal,
            resumeOffset,
            async (totalProcessed, bytesReceived, contentLength) => {
              counts[cfg.type] = Math.max(counts[cfg.type], totalProcessed);
              savedOffsetByType[cfg.type] = totalProcessed;

              const ratio = contentLength > 0
                ? Math.min(0.98, bytesReceived / contentLength)
                : Math.min(0.95, 1 - Math.exp(-totalProcessed / (cfg.type === 'live' ? 12000 : cfg.type === 'movie' ? 85000 : 25000)));
              const pct = Math.min(cfg.endPct - 1, cfg.startPct + Math.max(1, Math.round(ratio * pctSpan)));

              syncCheckpoint(pct);
              onProgress({
                stage: 'saving',
                percent: pct,
                message: `حفظ ${cfg.label}: ${totalProcessed.toLocaleString()}`,
                counts: { ...counts },
                liveReady: completedSet.has('live'),
                movieReady: completedSet.has('movie'),
                seriesReady: completedSet.has('series'),
                categoriesReady: true,
                completedTypes: Array.from(completedSet)
              });

              if (totalProcessed - lastPersistedOffset >= 15000) {
                lastPersistedOffset = totalProcessed;
                await setPlaylistExtractionStatus(playlistId, {
                  stage: 'saving',
                  percent: pct,
                  message: `تم حفظ ${totalProcessed.toLocaleString()} من ${cfg.label}...`,
                  counts: { ...counts },
                  completedTypes: Array.from(completedSet),
                  liveReady: completedSet.has('live'),
                  movieReady: completedSet.has('movie'),
                  seriesReady: completedSet.has('series'),
                  categoriesReady: true,
                  completedCategories: serializeCompletedCategories(),
                  savedOffsetByType: { ...savedOffsetByType }
                });
              }
            }
          );

          if (streamResult.ok && streamResult.isArray && streamResult.totalItems > 0) {
            counts[cfg.type] = streamResult.totalItems;
            savedOffsetByType[cfg.type] = streamResult.totalItems;
            handled = true;
          }
        } catch (streamErr: any) {
          if (streamErr?.name === 'AbortError' || signal.aborted) throw streamErr;
          console.warn(`[extractXtreamBatched] Streaming ${cfg.type} fell back:`, streamErr?.message);
        }

        if (!handled) {
          const bulkRes = await xtreamFetch(cleanHost, username || '', password || '', cfg.action, {}, 1, signal);

          if (bulkRes.ok && bulkRes.rawList && bulkRes.rawList.length > 0) {
            const totalLen = bulkRes.rawList.length;
            const startAt = resumeOffset < totalLen ? resumeOffset : 0;
            const remainingSlice = startAt > 0 ? bulkRes.rawList.slice(startAt) : bulkRes.rawList;
            const savedCount = await this.saveRawXtreamSlices(
              remainingSlice,
              startAt,
              cfg.type,
              playlistId,
              cleanHost,
              u,
              p,
              signal,
              (curTotal) => {
                counts[cfg.type] = curTotal;
                savedOffsetByType[cfg.type] = curTotal;
                const pct = cfg.startPct + Math.round((curTotal / totalLen) * pctSpan);
                syncCheckpoint(pct);
                onProgress({
                  stage: 'saving',
                  percent: pct,
                  message: `حفظ ${cfg.label} (${curTotal.toLocaleString()} / ${totalLen.toLocaleString()})`,
                  counts: { ...counts },
                  liveReady: completedSet.has('live'),
                  movieReady: completedSet.has('movie'),
                  seriesReady: completedSet.has('series'),
                  categoriesReady: true
                });
              }
            );
            counts[cfg.type] = startAt + savedCount;
            savedOffsetByType[cfg.type] = counts[cfg.type];
            bulkRes.rawList.length = 0;
          } else {
            const cats = categoriesByType[cfg.type];
            const doneCatSet = completedCatSets[cfg.type];
            const totalCats = cats.length;

            if (totalCats > 0) {
              const CONCURRENCY = 4;
              let cursor = 0;
              const pooledGrouped = new Map<string, CompactChannelRecord[]>();
              let pooledCount = 0;

              const runWorker = async () => {
                while (cursor < totalCats && !signal.aborted) {
                  const cIdx = cursor++;
                  const cat = cats[cIdx];
                  const catId = String(cat.category_id || cat.id || '');
                  if (!catId || doneCatSet.has(catId)) continue;

                  const res = await xtreamFetch(
                    cleanHost,
                    username || '',
                    password || '',
                    cfg.action,
                    { category_id: catId },
                    1,
                    signal
                  );

                  if (res.ok && res.rawList && res.rawList.length > 0) {
                    const startIdx = counts[cfg.type];
                    counts[cfg.type] += res.rawList.length;
                    for (let k = 0; k < res.rawList.length; k++) {
                      const { categoryId, record } = mapXtreamItemToCompact(
                        res.rawList[k],
                        startIdx + k,
                        cfg.type,
                        cleanHost,
                        u,
                        p
                      );
                      let arr = pooledGrouped.get(categoryId);
                      if (!arr) {
                        arr = [];
                        pooledGrouped.set(categoryId, arr);
                      }
                      arr.push(record);
                      pooledCount++;
                    }
                    res.rawList.length = 0;
                  }
                  doneCatSet.add(catId);

                  if (pooledCount >= 3000) {
                    const snap = new Map(pooledGrouped);
                    pooledGrouped.clear();
                    pooledCount = 0;
                    await saveCategoryBucketsBatch(playlistId, cfg.type, snap, signal);
                    const pctAfter = cfg.startPct + Math.round(((cIdx + 1) / totalCats) * pctSpan);
                    syncCheckpoint(pctAfter);
                    onProgress({
                      stage: 'saving',
                      percent: pctAfter,
                      message: `${cfg.label}: ${counts[cfg.type].toLocaleString()} عنصر`,
                      counts: { ...counts },
                      liveReady: completedSet.has('live'),
                      movieReady: completedSet.has('movie'),
                      seriesReady: completedSet.has('series'),
                      categoriesReady: true
                    });
                  }
                }
              };

              await Promise.all(Array.from({ length: Math.min(CONCURRENCY, totalCats) }, () => runWorker()));
              if (pooledGrouped.size > 0) {
                await saveCategoryBucketsBatch(playlistId, cfg.type, pooledGrouped, signal);
              }
            }
          }
        }
      } catch (typeErr: any) {
        if (typeErr?.name === 'AbortError' || signal.aborted) throw typeErr;
        console.warn(`[extractXtreamBatched] ${cfg.type} skipped or failed:`, typeErr);
      }

      completedSet.add(cfg.type);
      this.emitTypeReady(playlistId, cfg.type, counts[cfg.type]);
      syncCheckpoint(cfg.endPct);

      await setPlaylistExtractionStatus(playlistId, {
        stage: 'saving',
        percent: cfg.endPct,
        message: cfg.type === 'live'
          ? `القنوات المباشرة جاهزة (${counts.live.toLocaleString()})`
          : `تم حفظ ${cfg.label} (${counts[cfg.type].toLocaleString()})`,
        counts: { ...counts },
        completedTypes: Array.from(completedSet),
        liveReady: completedSet.has('live'),
        movieReady: completedSet.has('movie'),
        seriesReady: completedSet.has('series'),
        categoriesReady: true,
        completedCategories: serializeCompletedCategories(),
        savedOffsetByType: { ...savedOffsetByType }
      });

      onProgress({
        stage: 'saving',
        percent: cfg.endPct,
        message: cfg.type === 'live'
          ? `القنوات المباشرة جاهزة للمشاهدة (${counts.live.toLocaleString()})`
          : `تم حفظ ${cfg.label} (${counts[cfg.type].toLocaleString()})`,
        counts: { ...counts },
        completedTypes: Array.from(completedSet),
        liveReady: completedSet.has('live'),
        movieReady: completedSet.has('movie'),
        seriesReady: completedSet.has('series'),
        categoriesReady: true
      });
      await yieldToEventLoop();
    }

    const finalStatus: ExtractionStatusRecord = {
      stage: 'completed',
      percent: 100,
      message: 'تم استخراج القائمة بالكامل',
      counts: { ...counts },
      completedTypes: ['live', 'movie', 'series'],
      liveReady: true,
      movieReady: true,
      seriesReady: true,
      categoriesReady: true,
      completedCategories: serializeCompletedCategories(),
      savedOffsetByType: { ...savedOffsetByType }
    };

    await setPlaylistExtractionStatus(playlistId, finalStatus);
    onProgress(finalStatus);
    return true;
  }

  private static async extractStalker(
    playlist: Playlist,
    onProgress: ProgressCallback,
    signal?: AbortSignal,
    force = false,
    existingStatus: ExtractionStatusRecord | null = null,
    onCheckpoint?: (patch: Partial<ExtractionStatusRecord> & { stalkerResume?: any }) => void,
    retryFailedPagesOnly = false,
    runIdArg?: string
  ): Promise<boolean> {
    const playlistId = playlist.id;
    const portalUrl = playlist.url || playlist.portal || '';
    const macAddress = playlist.macAddress || '';
    const runId = runIdArg || `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

    if (force) {
      clearStalkerListCache(portalUrl, macAddress);
    }

    const isResuming = Boolean(existingStatus) && existingStatus!.stage !== 'completed';
    const preserveExistingSavedData = Boolean(existingStatus) && (isResuming || force);
    const counts = {
      live: preserveExistingSavedData ? (existingStatus?.counts?.live || 0) : 0,
      movie: preserveExistingSavedData ? (existingStatus?.counts?.movie || 0) : 0,
      series: preserveExistingSavedData ? (existingStatus?.counts?.series || 0) : 0
    };
    const completedTypes: Array<'live' | 'movie' | 'series'> = isResuming && existingStatus?.completedTypes
      ? [...existingStatus.completedTypes]
      : [];
    const bucketSeqRef = { current: existingStatus?.bucketSeq || Math.floor((Date.now() % 1_000_000) * 100) };
    let persistedResumeRef: any = (preserveExistingSavedData ? (existingStatus as any)?.stalkerResume : null) || undefined;

    const totalStartedAt = Date.now();
    let totalEndedAt: number | null = null;
    const initialSectionCounts = {
      live: counts.live,
      movie: counts.movie,
      series: counts.series
    };
    const sectionStats: {
      live: ExtractionSectionMetrics;
      movie: ExtractionSectionMetrics;
      series: ExtractionSectionMetrics;
    } = {
      live: {
        startedAt: null,
        endedAt: null,
        durationMs: 0,
        completed: false,
        count: counts.live,
        ratePerMin: 0
      },
      movie: {
        startedAt: null,
        endedAt: null,
        durationMs: 0,
        completed: false,
        count: counts.movie,
        ratePerMin: 0,
        completedPages: 0,
        remainingPages: 0,
        failedPages: 0,
        retryingPages: 0,
        totalKnownPages: 0
      },
      series: {
        startedAt: null,
        endedAt: null,
        durationMs: 0,
        completed: false,
        count: counts.series,
        ratePerMin: 0,
        completedPages: 0,
        remainingPages: 0,
        failedPages: 0,
        retryingPages: 0,
        totalKnownPages: 0
      }
    };
    let latestWatchdogAlert: ExtractionWatchdogAlert | null = null;
    let finalReportEmitted = false;

    const computeDurationMs = (startedAt: number | null, endedAt: number | null, now: number): number => {
      if (startedAt === null) return 0;
      return Math.max(1, (endedAt !== null ? endedAt : now) - startedAt);
    };

    const computeRealRatePerMin = (key: 'live' | 'movie' | 'series', durationMs: number): number => {
      const totalCount = counts[key];
      const deltaCount = totalCount - initialSectionCounts[key];
      const effectiveItems = initialSectionCounts[key] > 0 && deltaCount > 0 ? deltaCount : totalCount;
      if (effectiveItems <= 0 || durationMs <= 0) return 0;
      const denomMs = Math.max(durationMs, 1000);
      return Math.round((effectiveItems * 60000) / denomMs);
    };

    const buildTelemetrySnapshot = (now = Date.now()): ExtractionTelemetrySnapshot => {
      const liveDur = computeDurationMs(sectionStats.live.startedAt, sectionStats.live.endedAt, now);
      const movieDur = computeDurationMs(sectionStats.movie.startedAt, sectionStats.movie.endedAt, now);
      const seriesDur = computeDurationMs(sectionStats.series.startedAt, sectionStats.series.endedAt, now);

      sectionStats.live.count = counts.live;
      sectionStats.live.durationMs = liveDur;
      sectionStats.live.ratePerMin = computeRealRatePerMin('live', liveDur);

      sectionStats.movie.count = counts.movie;
      sectionStats.movie.durationMs = movieDur;
      sectionStats.movie.ratePerMin = computeRealRatePerMin('movie', movieDur);

      sectionStats.series.count = counts.series;
      sectionStats.series.durationMs = seriesDur;
      sectionStats.series.ratePerMin = computeRealRatePerMin('series', seriesDur);

      return {
        runId,
        totalStartedAt,
        totalEndedAt,
        totalDurationMs: Math.max(1, (totalEndedAt !== null ? totalEndedAt : now) - totalStartedAt),
        sections: {
          live: { ...sectionStats.live },
          movie: { ...sectionStats.movie },
          series: { ...sectionStats.series }
        },
        watchdog: latestWatchdogAlert ? { ...latestWatchdogAlert } : null
      };
    };

    let latestStalkerProgress: ExtractionProgress = {
      runId,
      stage: 'downloading',
      percent: isResuming ? Math.max(8, existingStatus?.percent || 8) : 8,
      message: isResuming ? 'جاري استئناف الاتصال ببوابة Stalker...' : 'جاري الاتصال ببوابة Stalker والمصادقة...',
      counts: { ...counts },
      completedTypes: [...completedTypes],
      liveReady: isResuming ? Boolean(existingStatus?.liveReady) : false,
      movieReady: isResuming ? Boolean(existingStatus?.movieReady) : false,
      seriesReady: isResuming ? Boolean(existingStatus?.seriesReady) : false,
      categoriesReady: isResuming ? Boolean(existingStatus?.categoriesReady) : false,
      telemetry: buildTelemetrySnapshot()
    };

    const emitStalkerProgress = (p: ExtractionProgress) => {
      const enriched: ExtractionProgress = {
        ...p,
        runId,
        telemetry: p.telemetry || buildTelemetrySnapshot()
      };
      latestStalkerProgress = enriched;
      onProgress(enriched);
    };

    const buildAndPublishReport = (
      status: ExtractionRunReport['status'],
      extras?: { failedMoviesCategories?: number; failedSeriesCategories?: number; incompleteReason?: string | null }
    ): ExtractionRunReport => {
      const now = Date.now();
      totalEndedAt = now;
      if (sectionStats.live.startedAt !== null && sectionStats.live.endedAt === null) {
        sectionStats.live.endedAt = now;
      }
      if (sectionStats.movie.startedAt !== null && sectionStats.movie.endedAt === null) {
        sectionStats.movie.endedAt = now;
      }
      if (sectionStats.series.startedAt !== null && sectionStats.series.endedAt === null) {
        sectionStats.series.endedAt = now;
      }
      const snap = buildTelemetrySnapshot(now);
      const report: ExtractionRunReport = {
        runId,
        playlistId,
        playlistName: playlist.name || 'Stalker',
        playlistType: 'stalker',
        status,
        generatedAt: new Date(now).toISOString(),
        totalStartedAt,
        totalEndedAt: now,
        totalDurationMs: snap.totalDurationMs,
        sections: snap.sections,
        failedMoviesCategories: extras?.failedMoviesCategories || 0,
        failedSeriesCategories: extras?.failedSeriesCategories || 0,
        incompleteReason: extras?.incompleteReason || null,
        watchdog: latestWatchdogAlert
      };
      if (!finalReportEmitted) {
        finalReportEmitted = true;
        saveExtractionRunReport(report);
        try {
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('achour_extraction_report', { detail: report }));
          }
        } catch {}
      }
      return report;
    };

    // React-independent 1s background ticker so elapsed timers stay accurate even while modal is hidden
    const telemetryTicker = setInterval(() => {
      if (signal?.aborted) return;
      if (latestStalkerProgress.stage === 'completed' || latestStalkerProgress.stage === 'paused' || latestStalkerProgress.stage === 'error') {
        return;
      }
      emitStalkerProgress({
        ...latestStalkerProgress,
        counts: { ...counts },
        completedTypes: [...completedTypes]
      });
    }, 1000);

    const unsubscribePause = onStalkerBackgroundPauseChange((paused) => {
      if (signal?.aborted) return;
      emitStalkerProgress({
        ...latestStalkerProgress,
        stage: latestStalkerProgress.stage === 'downloading' ? 'downloading' : 'saving',
        message: paused
          ? 'تم إيقاف استخراج المكتبة مؤقتاً أثناء التشغيل...'
          : 'جاري استئناف استخراج المكتبة من الصفحة المتوقفة...',
        counts: { ...counts },
        completedTypes: [...completedTypes]
      });
    });

    const extractStartPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
    let authMs = 0;
    let categoriesMs = 0;
    let liveMs = 0;
    let vodSeriesStartDelayMs = 0;
    let dbPersistenceWaitMs = 0;
    let vodTotalElapsedMs: number | null = null;
    let seriesTotalElapsedMs: number | null = null;
    let finalPerfStatus: StalkerExtractionPerfReport['finalStatus'] = 'in_progress';
    let perfSavedByExtract = false;

    const persistMergedPerfTelemetry = (
      catalogPerf?: StalkerExtractionPerfReport | null,
      statusOverride?: StalkerExtractionPerfReport['finalStatus'],
      errMsg?: string
    ) => {
      const basePerf = catalogPerf || getStalkerExtractionPerfReportData();
      const totalMs = Math.max(1, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - extractStartPerf));
      const computedVodSeriesStartDelay = vodSeriesStartDelayMs > 0
        ? vodSeriesStartDelayMs
        : Math.max(0, Math.round(authMs + categoriesMs + liveMs));
      if (!basePerf) {
        if (!errMsg) return;
        saveStalkerExtractionPerfReport({
          reportVersion: 2,
          source: 'real_extraction',
          generatedAt: new Date().toISOString(),
          platform: isNativeApp() ? 'native' : 'web',
          finalStatus: statusOverride || finalPerfStatus,
          timings: {
            totalExtractMs: totalMs,
            authMs: Math.round(authMs),
            categoriesMs: Math.round(categoriesMs),
            liveMs: Math.round(liveMs),
            vodSeriesStartDelayMs: computedVodSeriesStartDelay,
            vodSeriesActiveMs: 0,
            vodTotalMs: vodTotalElapsedMs,
            seriesTotalMs: seriesTotalElapsedMs,
            dbPersistenceWaitMs: Math.round(dbPersistenceWaitMs)
          },
          pages: {
            requested: 0,
            received: 0,
            extractedWithItems: 0,
            emptyReturnedPages: 0,
            failedOrUnrecognizedPages: 0,
            vodRequested: 0,
            vodReceived: 0,
            vodExtractedWithItems: 0,
            seriesRequested: 0,
            seriesReceived: 0,
            seriesExtractedWithItems: 0,
            wildcardRequested: 0,
            categoryRequested: 0,
            missingOrFailedCategories: []
          },
          counts: {
            moviesExtracted: counts.movie,
            hybridSeriesExtracted: 0,
            seriesExtracted: counts.series,
            moviesReportedByPortal: 0,
            seriesReportedByPortal: 0
          },
          requests: {
            totalHttpRequests: 0,
            succeededRequests: 0,
            failedRequests: 0,
            vodRequests: 0,
            seriesRequests: 0,
            wildcardRequests: 0,
            categoryRequests: 0,
            pZeroFallbackRequests: 0,
            genreFallbackRequests: 0,
            authRetryRequests: 0,
            capHttpFallbackCount: 0,
            httpStatusCounts: {},
            transportCounts: {}
          },
          latencyMs: { min: 0, avg: 0, p50: 0, p95: 0, max: 0, sumAllRequestsMs: 0 },
          concurrency: {
            configuredGlobal: 10,
            categoryLimit: 4,
            perCategoryPageLimit: 3,
            observedPeakHttpConcurrency: 0,
            effectiveSpeedupRatio: 1,
            executionPattern: 'parallel_shared_pool',
            minAdaptiveGlobal: 10,
            finalAdaptiveGlobal: 10,
            rateLimit429Count: 0
          },
          duplicationAndWaste: {
            duplicateQueryCount: 0,
            topDuplicateQueries: [],
            rawVodItemsReceived: 0,
            uniqueVodItemsKept: counts.movie,
            duplicateVodItemsSkipped: 0,
            rawSeriesItemsReceived: 0,
            uniqueSeriesItemsKept: counts.series,
            duplicateSeriesItemsSkipped: 0,
            phase1WildcardRejectedVod: false,
            phase1VodRejectReason: null,
            phase1VodWastedRequests: 0,
            phase1VodWastedMs: 0,
            phase1WildcardRejectedSeries: false,
            phase1SeriesRejectReason: null,
            phase1SeriesWastedRequests: 0,
            phase1SeriesWastedMs: 0
          },
          completeness: {
            vodCategoriesTotal: 0,
            vodComplete: false,
            vodFailedCategories: 0,
            vodEmptyConfirmedCategories: 0,
            seriesCategoriesTotal: 0,
            seriesComplete: false,
            seriesFailedCategories: 0,
            seriesEmptyConfirmedCategories: 0
          },
          phases: [],
          errors: [{ error: scrubSensitiveText(errMsg, { mac: macAddress, portalUrl }), count: 1 }],
          failedRequests: [],
          requestDurations: [],
          bottlenecks: [`Extraction stopped before VOD/Series phase: ${scrubSensitiveText(errMsg, { mac: macAddress, portalUrl })}`],
          slowestRequests: []
        });
        perfSavedByExtract = true;
        return;
      }

      const mergedReport: StalkerExtractionPerfReport = {
        ...basePerf,
        finalStatus: statusOverride || (finalPerfStatus === 'in_progress' ? basePerf.finalStatus : finalPerfStatus),
        timings: {
          ...basePerf.timings,
          totalExtractMs: totalMs,
          authMs: Math.round(authMs),
          categoriesMs: Math.round(categoriesMs),
          liveMs: Math.round(liveMs),
          vodSeriesStartDelayMs: computedVodSeriesStartDelay,
          vodTotalMs: vodTotalElapsedMs ?? (basePerf.timings.vodTotalMs !== null ? computedVodSeriesStartDelay + basePerf.timings.vodTotalMs : null),
          seriesTotalMs: seriesTotalElapsedMs ?? (basePerf.timings.seriesTotalMs !== null ? computedVodSeriesStartDelay + basePerf.timings.seriesTotalMs : null),
          dbPersistenceWaitMs: Math.round(dbPersistenceWaitMs)
        },
        errors: errMsg
          ? [{ error: scrubSensitiveText(errMsg, { mac: macAddress, portalUrl }), count: 1 }, ...basePerf.errors]
          : basePerf.errors
      };
      saveStalkerExtractionPerfReport(mergedReport);
      perfSavedByExtract = true;
    };

    try {
      emitStalkerProgress(latestStalkerProgress);

      const authT0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const auth = await authenticateStalkerPortal(portalUrl, macAddress, false, signal);
      authMs = Math.max(0, (typeof performance !== 'undefined' ? performance.now() : Date.now()) - authT0);
      if (!auth.ok || !auth.token) {
        throw new Error(auth.error || 'فشلت مصادقة بوابة Stalker');
      }
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

      // Sync genuine expiry date (or strip stale bogus values like phone numbers from older runs)
      try {
        const rawLocal = localStorage.getItem('achour_local_playlists');
        if (rawLocal) {
          const list: Playlist[] = JSON.parse(rawLocal);
          let changed = false;
          const updated = list.map((it) => {
            if (it.id !== playlistId) return it;
            if (auth.expDate) {
              if (it.expDate !== auth.expDate) {
                changed = true;
                return { ...it, expDate: auth.expDate };
              }
              return it;
            }
            if (it.expDate && !parseExpiryDate(it.expDate).hasDate) {
              changed = true;
              const copy = { ...it };
              delete copy.expDate;
              return copy;
            }
            return it;
          });
          if (changed) {
            localStorage.setItem('achour_local_playlists', JSON.stringify(updated));
          }
        }
        if (auth.expDate && typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('achour_playlists_updated', {
              detail: { playlistId, expDate: auth.expDate }
            })
          );
        }
      } catch {}

      let liveCatsRaw: any[] = [];
      let vodCatsRaw: any[] = [];
      let seriesCatsRaw: any[] = [];
      const catsT0 = typeof performance !== 'undefined' ? performance.now() : Date.now();

      const [savedLiveCats, savedVodCats, savedSeriesCats] = await Promise.all([
        getCategoriesByPlaylistAndType(playlistId, 'live'),
        getCategoriesByPlaylistAndType(playlistId, 'movie'),
        getCategoriesByPlaylistAndType(playlistId, 'series')
      ]);
      liveCatsRaw = savedLiveCats;
      vodCatsRaw = savedVodCats;
      seriesCatsRaw = savedSeriesCats;

      const needLiveCats = liveCatsRaw.length === 0;
      const needVodCats = vodCatsRaw.length === 0;
      const needSeriesCats = seriesCatsRaw.length === 0;
      const reusedSavedCategories = !needLiveCats || !needVodCats || !needSeriesCats;

      if (needLiveCats || needVodCats || needSeriesCats) {
        emitStalkerProgress({
          stage: 'categorizing',
          percent: 16,
          message: 'جاري جلب التصنيفات والمجموعات...',
          counts: { ...counts },
          completedTypes: [...completedTypes]
        });

        const [fetchedLiveCats, fetchedVodCats, fetchedSeriesCats] = await Promise.all([
          needLiveCats ? fetchStalkerLiveCategories(portalUrl, macAddress, auth.token, signal).catch(() => []) : Promise.resolve(liveCatsRaw),
          needVodCats ? fetchStalkerVodCategories(portalUrl, macAddress, auth.token, signal).catch(() => []) : Promise.resolve(vodCatsRaw),
          needSeriesCats ? fetchStalkerSeriesCategories(portalUrl, macAddress, auth.token, signal).catch(() => []) : Promise.resolve(seriesCatsRaw)
        ]);

        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

        if (needLiveCats && fetchedLiveCats.length > 0) {
          liveCatsRaw = fetchedLiveCats;
          await saveCategories(
            liveCatsRaw.map((c, idx) => ({ ...c, orderIndex: idx })),
            'live',
            playlistId,
            { signal }
          );
        }
        if (needVodCats && fetchedVodCats.length > 0) {
          vodCatsRaw = fetchedVodCats;
          await saveCategories(
            vodCatsRaw.map((c, idx) => ({ ...c, orderIndex: idx })),
            'movie',
            playlistId,
            { signal }
          );
        }
        if (needSeriesCats && fetchedSeriesCats.length > 0) {
          seriesCatsRaw = fetchedSeriesCats;
          await saveCategories(
            seriesCatsRaw.map((c, idx) => ({ ...c, orderIndex: idx })),
            'series',
            playlistId,
            { signal }
          );
        }
      }
      categoriesMs = Math.max(0, (typeof performance !== 'undefined' ? performance.now() : Date.now()) - catsT0);

      this.emitTypeReady(playlistId, 'categories', liveCatsRaw.length + vodCatsRaw.length + seriesCatsRaw.length);

      let lastProgressAt = 0;

      // 1. Live TV channels (extraction requests/pagination/saving left untouched; independent timer/rate/count tracked cleanly)
      const liveT0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const existingLiveSaved = preserveExistingSavedData
        ? await getChannelsByPlaylistAndType(playlistId, 'live')
        : [];
      const seenLiveIds = new Set<string>();
      for (const ch of existingLiveSaved) {
        const sid = String(ch.stream_id || ch.id || '');
        if (sid) seenLiveIds.add(sid);
      }
      const skipLiveExtraction = preserveExistingSavedData && Boolean(existingStatus?.liveReady) && existingLiveSaved.length > 0;
      sectionStats.live.startedAt = Date.now();
      initialSectionCounts.live = existingLiveSaved.length;

      if (skipLiveExtraction) {
        counts.live = existingLiveSaved.length;
        sectionStats.live.endedAt = sectionStats.live.startedAt;
        sectionStats.live.completed = true;
        if (!completedTypes.includes('live')) completedTypes.push('live');
        this.emitTypeReady(playlistId, 'live', counts.live);
      } else {
        emitStalkerProgress({
          stage: 'downloading',
          percent: 25,
          message: 'جاري استخراج قنوات البث المباشر...',
          counts: { ...counts },
          categoriesReady: true,
          completedTypes: [...completedTypes]
        });

        let liveOrderOffset = existingLiveSaved.length;
        const liveCatsKnown = new Set(liveCatsRaw.map(c => c.category_id));
        const missingLiveCats: Array<{ category_id: string; category_name: string; type: 'live'; orderIndex: number }> = [];
        let liveBuffer: any[] = [];
        const BULK_LIVE_THRESHOLD = 2000;

        const flushLiveBuffer = async (forceFlush = false) => {
          if (liveBuffer.length === 0 || (!forceFlush && liveBuffer.length < BULK_LIVE_THRESHOLD)) return;
          const toWrite = liveBuffer;
          liveBuffer = [];
          await saveChannels(toWrite, 'live', playlistId, { signal, startOrderIndex: liveOrderOffset, bucketSeqRef });
          liveOrderOffset += toWrite.length;
        };

        await fetchAllStalkerLiveChannels(
          portalUrl,
          macAddress,
          auth.token,
          liveCatsRaw,
          async (batch, _totalSoFar) => {
            for (const ch of batch) {
              const sid = String(ch.stream_id || '');
              if (sid && seenLiveIds.has(sid)) continue;
              if (sid) seenLiveIds.add(sid);
              if (ch.category_id && !liveCatsKnown.has(ch.category_id)) {
                liveCatsKnown.add(ch.category_id);
                missingLiveCats.push({
                  category_id: ch.category_id,
                  category_name: ch.category_name || (ch.category_id === 'uncategorized' ? 'General' : ch.category_id),
                  type: 'live',
                  orderIndex: liveCatsRaw.length + missingLiveCats.length
                });
              }
              liveBuffer.push(ch);
            }
            await flushLiveBuffer(false);
            counts.live = seenLiveIds.size;
            const now = Date.now();
            if (now - lastProgressAt >= 250 || counts.live === batch.length) {
              lastProgressAt = now;
              emitStalkerProgress({
                stage: 'saving',
                percent: Math.min(48, 25 + Math.round(Math.min(1, counts.live / 2000) * 20)),
                message: `تم استخراج ${counts.live} قناة بث مباشر...`,
                counts: { ...counts },
                categoriesReady: true,
                completedTypes: [...completedTypes]
              });
            }
          },
          signal
        );

        await flushLiveBuffer(true);

        if (missingLiveCats.length > 0) {
          await saveCategories(missingLiveCats, 'live', playlistId, { signal });
        }
        counts.live = seenLiveIds.size;
        sectionStats.live.endedAt = Date.now();
        sectionStats.live.completed = true;
        if (!completedTypes.includes('live')) completedTypes.push('live');
        await setPlaylistExtractionStatus(playlistId, {
          stage: 'saving',
          percent: 50,
          message: `اكتمل البث المباشر (${counts.live} قناة)`,
          counts: { ...counts },
          completedTypes: [...completedTypes],
          liveReady: true,
          categoriesReady: true,
          bucketSeq: bucketSeqRef.current
        });
        onCheckpoint?.({
          percent: 50,
          counts: { ...counts },
          completedTypes: [...completedTypes],
          liveReady: true,
          categoriesReady: true,
          bucketSeq: bucketSeqRef.current
        });
        this.emitTypeReady(playlistId, 'live', counts.live);
        emitStalkerProgress({
          stage: 'saving',
          percent: 50,
          message: `اكتمل البث المباشر (${counts.live} قناة)`,
          counts: { ...counts },
          liveReady: true,
          categoriesReady: true,
          completedTypes: [...completedTypes]
        });
      }
      liveMs = Math.max(0, (typeof performance !== 'undefined' ? performance.now() : Date.now()) - liveT0);
      vodSeriesStartDelayMs = Math.max(0, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - extractStartPerf));

      // 2 & 3. Unified Shared Queue + Worker Pool + Single Consumer DB Persistence for Movies & Series
      const skipVodAlreadyReady = preserveExistingSavedData && Boolean(existingStatus?.movieReady);
      const skipSeriesAlreadyReady = preserveExistingSavedData && Boolean(existingStatus?.seriesReady);
      if (skipVodAlreadyReady) {
        sectionStats.movie.startedAt = Date.now();
        sectionStats.movie.endedAt = sectionStats.movie.startedAt;
        sectionStats.movie.completed = true;
        vodTotalElapsedMs = Math.round(vodSeriesStartDelayMs);
      }
      if (skipSeriesAlreadyReady) {
        sectionStats.series.startedAt = Date.now();
        sectionStats.series.endedAt = sectionStats.series.startedAt;
        sectionStats.series.completed = true;
        seriesTotalElapsedMs = Math.round(vodSeriesStartDelayMs);
      }

      const [savedMoviesList, savedSeriesList] = await Promise.all([
        getChannelsByPlaylistAndType(playlistId, 'movie'),
        getChannelsByPlaylistAndType(playlistId, 'series')
      ]);

      const seenMovieIds = new Set<string>();
      const savedMovieCountByCat: Record<string, number> = {};
      for (const m of savedMoviesList) {
        const sid = String(m.stream_id || m.id || '');
        if (sid) seenMovieIds.add(sid);
        const cid = String(m.category_id || 'uncategorized');
        savedMovieCountByCat[cid] = (savedMovieCountByCat[cid] || 0) + 1;
      }

      const seenSeriesIds = new Set<string>();
      const savedSeriesCountByCat: Record<string, number> = {};
      for (const s of savedSeriesList) {
        const sid = String(s.series_id || s.stream_id || s.id || '');
        if (sid) seenSeriesIds.add(sid);
        const cid = String(s.category_id || 'uncategorized');
        savedSeriesCountByCat[cid] = (savedSeriesCountByCat[cid] || 0) + 1;
      }

      if (savedMoviesList.length > 0) counts.movie = savedMoviesList.length;
      if (savedSeriesList.length > 0) counts.series = savedSeriesList.length;
      initialSectionCounts.movie = savedMoviesList.length;
      initialSectionCounts.series = savedSeriesList.length;

      const storedStalkerResume = (preserveExistingSavedData ? (existingStatus as any)?.stalkerResume : null) || {};
      const persistedResume: any = {
        vod: {
          completed: skipVodAlreadyReady || Boolean(storedStalkerResume?.vod?.completed),
          wildcardCompleted: Boolean(storedStalkerResume?.vod?.wildcardCompleted),
          useGenreParam: Boolean(storedStalkerResume?.vod?.useGenreParam),
          totalReported: storedStalkerResume?.vod?.totalReported,
          perPage: storedStalkerResume?.vod?.perPage,
          expectedPages: storedStalkerResume?.vod?.expectedPages,
          pageOffset: storedStalkerResume?.vod?.pageOffset,
          firstPageSignature: storedStalkerResume?.vod?.firstPageSignature,
          categories: storedStalkerResume?.vod?.categories ? { ...storedStalkerResume.vod.categories } : {},
          completedPages: Array.isArray(storedStalkerResume?.vod?.completedPages) ? [...storedStalkerResume.vod.completedPages] : [],
          failedPages: Array.isArray(storedStalkerResume?.vod?.failedPages) ? [...storedStalkerResume.vod.failedPages] : []
        },
        series: {
          completed: skipSeriesAlreadyReady || Boolean(storedStalkerResume?.series?.completed),
          wildcardCompleted: Boolean(storedStalkerResume?.series?.wildcardCompleted),
          useGenreParam: Boolean(storedStalkerResume?.series?.useGenreParam),
          totalReported: storedStalkerResume?.series?.totalReported,
          perPage: storedStalkerResume?.series?.perPage,
          expectedPages: storedStalkerResume?.series?.expectedPages,
          pageOffset: storedStalkerResume?.series?.pageOffset,
          firstPageSignature: storedStalkerResume?.series?.firstPageSignature,
          categories: storedStalkerResume?.series?.categories ? { ...storedStalkerResume.series.categories } : {},
          completedPages: Array.isArray(storedStalkerResume?.series?.completedPages) ? [...storedStalkerResume.series.completedPages] : [],
          failedPages: Array.isArray(storedStalkerResume?.series?.failedPages) ? [...storedStalkerResume.series.failedPages] : []
        }
      };
      persistedResumeRef = persistedResume;

      const runtimeResumeState: StalkerCatalogResumeState = {
        vod: {
          completed: persistedResume.vod.completed,
          wildcardCompleted: persistedResume.vod.wildcardCompleted,
          useGenreParam: persistedResume.vod.useGenreParam,
          totalReported: persistedResume.vod.totalReported,
          perPage: persistedResume.vod.perPage,
          expectedPages: persistedResume.vod.expectedPages,
          pageOffset: persistedResume.vod.pageOffset,
          firstPageSignature: persistedResume.vod.firstPageSignature,
          seenIds: seenMovieIds,
          savedCountByCategory: savedMovieCountByCat,
          categories: persistedResume.vod.categories,
          completedPages: new Set<number>(persistedResume.vod.completedPages),
          failedPages: new Set<number>(persistedResume.vod.failedPages)
        },
        series: {
          completed: persistedResume.series.completed,
          wildcardCompleted: persistedResume.series.wildcardCompleted,
          useGenreParam: persistedResume.series.useGenreParam,
          totalReported: persistedResume.series.totalReported,
          perPage: persistedResume.series.perPage,
          expectedPages: persistedResume.series.expectedPages,
          pageOffset: persistedResume.series.pageOffset,
          firstPageSignature: persistedResume.series.firstPageSignature,
          seenIds: seenSeriesIds,
          savedCountByCategory: savedSeriesCountByCat,
          categories: persistedResume.series.categories,
          completedPages: new Set<number>(persistedResume.series.completedPages),
          failedPages: new Set<number>(persistedResume.series.failedPages)
        }
      };

      let movieOrderOffset = savedMoviesList.length;
      let seriesOrderOffset = savedSeriesList.length;
      let movieExpectedTotal = 0;
      let seriesExpectedTotal = 0;
      let movieEmittedInitial = savedMoviesList.length > 0;
      let seriesEmittedInitial = savedSeriesList.length > 0;

      const movieCatsKnown = new Set(vodCatsRaw.map(c => c.category_id));
      const seriesCatsKnown = new Set(seriesCatsRaw.map(c => c.category_id));
      const missingMovieCats: Array<{ category_id: string; category_name: string; type: 'movie'; orderIndex: number }> = [];
      const missingSeriesCats: Array<{ category_id: string; category_name: string; type: 'series'; orderIndex: number }> = [];

      let movieBuffer: any[] = [];
      let seriesBuffer: any[] = [];
      const FIRST_FLUSH_THRESHOLD = 150;
      const BULK_FLUSH_THRESHOLD = 2000;

      // Single Consumer DB write queue: strictly sequential IndexedDB commits for Movies, Series, and post-commit checkpoints
      let dbWriteChain: Promise<void> = Promise.resolve();
      let dbPendingWrites = 0;
      let lastCheckpointPersistAt = 0;
      let pendingVodCheckpoints: Array<{ categoryId: string; page: number }> = [];
      let pendingSerCheckpoints: Array<{ categoryId: string; page: number }> = [];

      const completedPageSets = {
        vod: new Map<string, Set<number>>(),
        series: new Map<string, Set<number>>()
      };
      const dirtyCompletedCategories = {
        vod: new Set<string>(),
        series: new Set<string>()
      };
      for (const secKey of ['vod', 'series'] as const) {
        const cats = persistedResume[secKey].categories || {};
        for (const [cid, rec] of Object.entries<any>(cats)) {
          completedPageSets[secKey].set(cid, new Set<number>(Array.isArray(rec?.completedPages) ? rec.completedPages : []));
        }
      }
      const syncResumePageArrays = () => {
        for (const secKey of ['vod', 'series'] as const) {
          const dirty = dirtyCompletedCategories[secKey];
          if (dirty.size === 0) continue;
          const cats = persistedResume[secKey].categories;
          for (const cid of dirty) {
            const set = completedPageSets[secKey].get(cid);
            if (set && cats[cid]) {
              cats[cid].completedPages = Array.from(set).sort((a, b) => a - b);
            }
          }
          dirty.clear();
        }
      };

      const commitCheckpointPages = (secKey: 'vod' | 'series', entries: Array<{ categoryId: string; page: number }>) => {
        if (entries.length === 0) return;
        const sec = persistedResume[secKey];
        for (const { categoryId, page } of entries) {
          if (categoryId === '*') {
            if (!sec.completedPages.includes(page)) sec.completedPages.push(page);
            sec.failedPages = sec.failedPages.filter((p: number) => p !== page);
          } else {
            let prevCat = sec.categories[categoryId];
            if (!prevCat) {
              prevCat = { completedPages: [], failedPages: [] };
              sec.categories[categoryId] = prevCat;
            }
            let pageSet = completedPageSets[secKey].get(categoryId);
            if (!pageSet) {
              pageSet = new Set<number>(prevCat.completedPages || []);
              completedPageSets[secKey].set(categoryId, pageSet);
            }
            if (!pageSet.has(page)) {
              pageSet.add(page);
              dirtyCompletedCategories[secKey].add(categoryId);
            }
            if (Array.isArray(prevCat.failedPages)) {
              prevCat.failedPages = prevCat.failedPages.filter((p: number) => p !== page);
            }
          }
        }
      };

      const enqueueDbFlush = (forceFlush = false): Promise<void> => {
        const movieThresh = movieEmittedInitial ? BULK_FLUSH_THRESHOLD : FIRST_FLUSH_THRESHOLD;
        const seriesThresh = seriesEmittedInitial ? BULK_FLUSH_THRESHOLD : FIRST_FLUSH_THRESHOLD;
        const flushMovies = movieBuffer.length > 0 && (forceFlush || movieBuffer.length >= movieThresh);
        const flushSeries = seriesBuffer.length > 0 && (forceFlush || seriesBuffer.length >= seriesThresh);
        if (!flushMovies && !flushSeries) {
          if (forceFlush) {
            if (pendingVodCheckpoints.length > 0 && movieBuffer.length === 0 && dbPendingWrites === 0) {
              commitCheckpointPages('vod', pendingVodCheckpoints.splice(0));
            }
            if (pendingSerCheckpoints.length > 0 && seriesBuffer.length === 0 && dbPendingWrites === 0) {
              commitCheckpointPages('series', pendingSerCheckpoints.splice(0));
            }
            return dbWriteChain;
          }
          return Promise.resolve();
        }

        const mSlice = flushMovies ? movieBuffer : [];
        const mCpSlice = flushMovies ? pendingVodCheckpoints.splice(0) : [];
        if (flushMovies) {
          movieBuffer = [];
          movieEmittedInitial = true;
        }
        const sSlice = flushSeries ? seriesBuffer : [];
        const sCpSlice = flushSeries ? pendingSerCheckpoints.splice(0) : [];
        if (flushSeries) {
          seriesBuffer = [];
          seriesEmittedInitial = true;
        }

        const mStart = movieOrderOffset;
        movieOrderOffset += mSlice.length;
        const sStart = seriesOrderOffset;
        seriesOrderOffset += sSlice.length;

        const dbWriteStartPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
        dbPendingWrites++;
        dbWriteChain = dbWriteChain
          .catch(() => {})
          .then(async () => {
            try {
              if (signal?.aborted) return;
              if (mSlice.length > 0) {
                await saveChannels(mSlice, 'movie', playlistId, { signal, startOrderIndex: mStart, bucketSeqRef });
                commitCheckpointPages('vod', mCpSlice);
              }
              if (sSlice.length > 0) {
                await saveChannels(sSlice, 'series', playlistId, { signal, startOrderIndex: sStart, bucketSeqRef });
                commitCheckpointPages('series', sCpSlice);
              }
            } catch (dbErr: any) {
              if (dbErr?.name !== 'AbortError' && !signal?.aborted) {
                console.warn('[ExtractionService] Non-fatal IndexedDB batch write error:', dbErr?.message || dbErr);
              }
            } finally {
              dbPendingWrites = Math.max(0, dbPendingWrites - 1);
              dbPersistenceWaitMs += Math.max(0, (typeof performance !== 'undefined' ? performance.now() : Date.now()) - dbWriteStartPerf);
            }
          });

        if (forceFlush || dbPendingWrites >= 8) {
          return dbWriteChain;
        }
        return Promise.resolve();
      };

      let vodCompletedVerified = skipVodAlreadyReady;
      let seriesCompletedVerified = skipSeriesAlreadyReady;

      const emitCatalogProgress = (vodDoneNow = vodCompletedVerified, seriesDoneNow = seriesCompletedVerified) => {
        const mReady = vodDoneNow || vodCompletedVerified;
        const sReady = seriesDoneNow || seriesCompletedVerified;
        const now = Date.now();
        if (now - lastProgressAt < 250 && !mReady && !sReady) return;
        lastProgressAt = now;

        const mDenom = movieExpectedTotal > counts.movie ? movieExpectedTotal : Math.max(counts.movie * 2, 15000);
        const sDenom = seriesExpectedTotal > counts.series ? seriesExpectedTotal : Math.max(counts.series * 2, 6000);
        const mFrac = mReady ? 1 : (counts.movie > 0 ? Math.min(1, counts.movie / mDenom) : 0);
        const sFrac = sReady ? 1 : (counts.series > 0 ? Math.min(1, counts.series / sDenom) : 0);
        const pct = Math.min(97, 52 + Math.round(((mFrac + sFrac) / 2) * 45));

        const statusMsg = !mReady
          ? `جاري استخراج وحفظ الأفلام (${counts.movie})...`
          : !sReady
            ? `اكتملت الأفلام (${counts.movie}) — جاري استخراج وحفظ المسلسلات (${counts.series})...`
            : `اكتملت المكتبة — أفلام: ${counts.movie} | مسلسلات: ${counts.series}`;

        emitStalkerProgress({
          stage: 'saving',
          percent: pct,
          message: statusMsg,
          counts: { ...counts },
          liveReady: true,
          movieReady: mReady,
          seriesReady: sReady,
          categoriesReady: true,
          completedTypes: [...completedTypes]
        });
      };

      if (!skipVodAlreadyReady || !skipSeriesAlreadyReady) {
        emitStalkerProgress({
          stage: 'downloading',
          percent: 52,
          message: !skipVodAlreadyReady
            ? 'جاري استخراج وحفظ الأفلام...'
            : 'جاري استخراج وحفظ المسلسلات...',
          counts: { ...counts },
          liveReady: true,
          movieReady: skipVodAlreadyReady,
          seriesReady: skipSeriesAlreadyReady,
          categoriesReady: true,
          completedTypes: [...completedTypes]
        });
      }

      // Bind persistedResume reference early so abort recovery always captures latest sets
      onCheckpoint?.({
        percent: latestStalkerProgress.percent,
        counts: { ...counts },
        completedTypes: [...completedTypes],
        liveReady: true,
        movieReady: skipVodAlreadyReady,
        seriesReady: skipSeriesAlreadyReady,
        categoriesReady: true,
        bucketSeq: bucketSeqRef.current,
        stalkerResume: persistedResume
      });

      const catalogResult = await (async () => {
        try {
          return await fetchStalkerVodAndSeriesCatalog(
            portalUrl,
            macAddress,
            auth.token,
            vodCatsRaw,
            seriesCatsRaw,
            {
              includeVod: !skipVodAlreadyReady,
              includeSeries: !skipSeriesAlreadyReady,
              vodCategoryIds: movieCatsKnown,
              resumeState: runtimeResumeState,
              retryFailedPagesOnly: retryFailedPagesOnly || (force && Boolean((existingStatus as any)?.stalkerResume)),
              globalConcurrencyLimit: 16,
              categoryConcurrencyLimit: 6,
              perCategoryPageConcurrencyLimit: 4,
              signal,
              getExternalBackpressureCount: () => dbPendingWrites,
              onWatchdog: (diag) => {
                latestWatchdogAlert = diag;
                emitStalkerProgress({
                  ...latestStalkerProgress,
                  counts: { ...counts },
                  completedTypes: [...completedTypes]
                });
              },
              onTelemetry: (tel: StalkerLiveCatalogTelemetry) => {
                if (tel.movie.startedAt !== null && sectionStats.movie.startedAt === null) {
                  sectionStats.movie.startedAt = tel.movie.startedAt;
                }
                if (tel.movie.endedAt !== null && sectionStats.movie.endedAt === null && vodCompletedVerified) {
                  sectionStats.movie.endedAt = tel.movie.endedAt;
                }
                sectionStats.movie.completedPages = tel.movie.completedPages;
                sectionStats.movie.remainingPages = tel.movie.remainingPages;
                sectionStats.movie.failedPages = tel.movie.failedPages;
                sectionStats.movie.retryingPages = tel.movie.retryingPages;
                sectionStats.movie.totalKnownPages = tel.movie.totalKnownPages;

                if (tel.series.startedAt !== null && sectionStats.series.startedAt === null) {
                  sectionStats.series.startedAt = tel.series.startedAt;
                }
                if (tel.series.endedAt !== null && sectionStats.series.endedAt === null && seriesCompletedVerified) {
                  sectionStats.series.endedAt = tel.series.endedAt;
                }
                sectionStats.series.completedPages = tel.series.completedPages;
                sectionStats.series.remainingPages = tel.series.remainingPages;
                sectionStats.series.failedPages = tel.series.failedPages;
                sectionStats.series.retryingPages = tel.series.retryingPages;
                sectionStats.series.totalKnownPages = tel.series.totalKnownPages;

                if (tel.watchdog) {
                  latestWatchdogAlert = tel.watchdog;
                }
              },
              onVodBatch: async (moviesBatch, _hybridBatch, totalExpected) => {
                if (totalExpected && totalExpected > movieExpectedTotal) {
                  movieExpectedTotal = totalExpected;
                }
                if (sectionStats.movie.startedAt === null) sectionStats.movie.startedAt = Date.now();
                if (moviesBatch.length === 0) return;
                for (const m of moviesBatch) {
                  seenMovieIds.add(m.stream_id);
                  if (m.category_id && !movieCatsKnown.has(m.category_id)) {
                    movieCatsKnown.add(m.category_id);
                    missingMovieCats.push({
                      category_id: m.category_id,
                      category_name: m.category_name || (m.category_id === 'uncategorized' ? 'Movies' : m.category_id),
                      type: 'movie',
                      orderIndex: vodCatsRaw.length + missingMovieCats.length
                    });
                  }
                }
                movieBuffer.push(...moviesBatch);
                counts.movie = seenMovieIds.size;
                await enqueueDbFlush(false);
                emitCatalogProgress();
              },
              onSeriesBatch: async (seriesBatch, totalExpected) => {
                if (totalExpected && totalExpected > seriesExpectedTotal) {
                  seriesExpectedTotal = totalExpected;
                }
                if (sectionStats.series.startedAt === null) sectionStats.series.startedAt = Date.now();
                if (seriesBatch.length === 0) return;
                for (const s of seriesBatch) {
                  seenSeriesIds.add(s.stream_id);
                  if (s.category_id && !seriesCatsKnown.has(s.category_id)) {
                    seriesCatsKnown.add(s.category_id);
                    missingSeriesCats.push({
                      category_id: s.category_id,
                      category_name: s.category_name || (s.category_id === 'uncategorized' ? 'Series' : s.category_id),
                      type: 'series',
                      orderIndex: seriesCatsRaw.length + missingSeriesCats.length
                    });
                  }
                }
                seriesBuffer.push(...seriesBatch);
                counts.series = seenSeriesIds.size;
                await enqueueDbFlush(false);
                emitCatalogProgress();
              },
              onSectionComplete: async (section, completeness) => {
                if (!completeness.isComplete) return;
                if (section === 'movie' && !vodCompletedVerified) {
                  await enqueueDbFlush(true);
                  await dbWriteChain.catch(() => {});
                  if (pendingVodCheckpoints.length > 0) {
                    commitCheckpointPages('vod', pendingVodCheckpoints.splice(0));
                  }
                  syncResumePageArrays();
                  if (missingMovieCats.length > 0) {
                    const catsToSave = missingMovieCats.splice(0, missingMovieCats.length);
                    await saveCategories(catsToSave, 'movie', playlistId, { signal });
                  }
                  counts.movie = seenMovieIds.size;
                  vodCompletedVerified = true;
                  if (sectionStats.movie.startedAt === null) sectionStats.movie.startedAt = Date.now();
                  sectionStats.movie.endedAt = Date.now();
                  sectionStats.movie.completed = true;
                  sectionStats.movie.remainingPages = 0;
                  sectionStats.movie.retryingPages = 0;
                  vodTotalElapsedMs = computeDurationMs(sectionStats.movie.startedAt, sectionStats.movie.endedAt, Date.now());
                  persistedResume.vod.completed = true;
                  if (!completedTypes.includes('movie')) completedTypes.push('movie');
                  onCheckpoint?.({
                    percent: latestStalkerProgress.percent,
                    counts: { ...counts },
                    completedTypes: [...completedTypes],
                    liveReady: true,
                    movieReady: true,
                    seriesReady: seriesCompletedVerified,
                    categoriesReady: true,
                    bucketSeq: bucketSeqRef.current,
                    stalkerResume: persistedResume
                  });
                  await setPlaylistExtractionStatus(playlistId, {
                    stage: 'saving',
                    percent: Math.max(latestStalkerProgress.percent, seriesCompletedVerified ? 97 : 75),
                    message: `اكتمل استخراج الأفلام (${counts.movie})`,
                    counts: { ...counts },
                    completedTypes: [...completedTypes],
                    liveReady: true,
                    movieReady: true,
                    seriesReady: seriesCompletedVerified,
                    categoriesReady: true,
                    bucketSeq: bucketSeqRef.current,
                    stalkerResume: persistedResume
                  } as any);
                  this.emitTypeReady(playlistId, 'movie', counts.movie);
                  emitCatalogProgress(true, seriesCompletedVerified);
                } else if (section === 'series' && !seriesCompletedVerified) {
                  await enqueueDbFlush(true);
                  await dbWriteChain.catch(() => {});
                  if (pendingSerCheckpoints.length > 0) {
                    commitCheckpointPages('series', pendingSerCheckpoints.splice(0));
                  }
                  syncResumePageArrays();
                  if (missingSeriesCats.length > 0) {
                    const catsToSave = missingSeriesCats.splice(0, missingSeriesCats.length);
                    await saveCategories(catsToSave, 'series', playlistId, { signal });
                  }
                  counts.series = seenSeriesIds.size;
                  seriesCompletedVerified = true;
                  if (sectionStats.series.startedAt === null) sectionStats.series.startedAt = Date.now();
                  sectionStats.series.endedAt = Date.now();
                  sectionStats.series.completed = true;
                  sectionStats.series.remainingPages = 0;
                  sectionStats.series.retryingPages = 0;
                  seriesTotalElapsedMs = computeDurationMs(sectionStats.series.startedAt, sectionStats.series.endedAt, Date.now());
                  persistedResume.series.completed = true;
                  if (!completedTypes.includes('series')) completedTypes.push('series');
                  onCheckpoint?.({
                    percent: latestStalkerProgress.percent,
                    counts: { ...counts },
                    completedTypes: [...completedTypes],
                    liveReady: true,
                    movieReady: vodCompletedVerified,
                    seriesReady: true,
                    categoriesReady: true,
                    bucketSeq: bucketSeqRef.current,
                    stalkerResume: persistedResume
                  });
                  await setPlaylistExtractionStatus(playlistId, {
                    stage: 'saving',
                    percent: Math.max(latestStalkerProgress.percent, vodCompletedVerified ? 97 : 75),
                    message: `اكتمل استخراج المسلسلات (${counts.series})`,
                    counts: { ...counts },
                    completedTypes: [...completedTypes],
                    liveReady: true,
                    movieReady: vodCompletedVerified,
                    seriesReady: true,
                    categoriesReady: true,
                    bucketSeq: bucketSeqRef.current,
                    stalkerResume: persistedResume
                  } as any);
                  this.emitTypeReady(playlistId, 'series', counts.series);
                  emitCatalogProgress(vodCompletedVerified, true);
                }
              },
              onCheckpoint: (ev: StalkerPageCheckpointEvent) => {
                const secKey = ev.mediaType === 'movie' ? 'vod' : 'series';
                const sec = persistedResume[secKey];
                if (ev.wildcardCompleted) {
                  sec.wildcardCompleted = true;
                }
                if (ev.useGenreParam && ev.categoryId === '*') {
                  sec.useGenreParam = true;
                }
                if (ev.categoryId === '*') {
                  if (ev.totalReported !== undefined) sec.totalReported = ev.totalReported;
                  if (ev.perPage !== undefined) sec.perPage = ev.perPage;
                  if (ev.expectedPages !== undefined) sec.expectedPages = ev.expectedPages;
                  if (ev.pageOffset !== undefined) sec.pageOffset = ev.pageOffset;
                  if (ev.firstPageSignature !== undefined) sec.firstPageSignature = ev.firstPageSignature;
                  if (typeof ev.page === 'number') {
                    if (ev.pageFailed) {
                      if (!sec.failedPages.includes(ev.page)) sec.failedPages.push(ev.page);
                      sec.completedPages = sec.completedPages.filter((p: number) => p !== ev.page);
                    } else if (ev.pageSaved) {
                      const bufEmpty = secKey === 'vod' ? movieBuffer.length === 0 : seriesBuffer.length === 0;
                      if (bufEmpty && dbPendingWrites === 0) {
                        commitCheckpointPages(secKey, [{ categoryId: '*', page: ev.page }]);
                      } else {
                        (secKey === 'vod' ? pendingVodCheckpoints : pendingSerCheckpoints).push({ categoryId: '*', page: ev.page });
                      }
                    } else {
                      commitCheckpointPages(secKey, [{ categoryId: '*', page: ev.page }]);
                    }
                  }
                } else if (ev.categoryId) {
                  let prevCat = sec.categories[ev.categoryId];
                  if (!prevCat) {
                    prevCat = { completedPages: [], failedPages: [] };
                    sec.categories[ev.categoryId] = prevCat;
                  }
                  if (typeof ev.page === 'number') {
                    if (ev.pageFailed) {
                      if (!prevCat.failedPages) prevCat.failedPages = [];
                      if (!prevCat.failedPages.includes(ev.page)) prevCat.failedPages.push(ev.page);
                      const pageSet = completedPageSets[secKey].get(ev.categoryId);
                      if (pageSet?.delete(ev.page)) {
                        dirtyCompletedCategories[secKey].add(ev.categoryId);
                      }
                    } else if (ev.pageSaved) {
                      const bufEmpty = secKey === 'vod' ? movieBuffer.length === 0 : seriesBuffer.length === 0;
                      if (bufEmpty && dbPendingWrites === 0) {
                        commitCheckpointPages(secKey, [{ categoryId: ev.categoryId, page: ev.page }]);
                      } else {
                        (secKey === 'vod' ? pendingVodCheckpoints : pendingSerCheckpoints).push({ categoryId: ev.categoryId, page: ev.page });
                      }
                    } else {
                      commitCheckpointPages(secKey, [{ categoryId: ev.categoryId, page: ev.page }]);
                    }
                  }
                  if (ev.totalReported !== undefined) prevCat.totalReported = ev.totalReported;
                  if (ev.perPage !== undefined) prevCat.perPage = ev.perPage;
                  if (ev.startPage !== undefined) prevCat.startPage = ev.startPage;
                  if (ev.expectedPages !== undefined) prevCat.expectedPages = ev.expectedPages;
                  if (ev.pageOffset !== undefined) prevCat.pageOffset = ev.pageOffset;
                  if (ev.firstPageSignature !== undefined) prevCat.firstPageSignature = ev.firstPageSignature;
                  if (ev.useGenreParam !== undefined) prevCat.useGenreParam = ev.useGenreParam;
                  if (ev.emptyConfirmed !== undefined) prevCat.emptyConfirmed = ev.emptyConfirmed;
                  if (ev.categoryCompleted !== undefined) prevCat.completed = ev.categoryCompleted;
                }

                const now = Date.now();
                if ((now - lastCheckpointPersistAt >= 1500 || ev.wildcardCompleted || ev.pageFailed) && !signal?.aborted) {
                  lastCheckpointPersistAt = now;
                  syncResumePageArrays();
                  onCheckpoint?.({
                    percent: latestStalkerProgress.percent,
                    counts: { ...counts },
                    completedTypes: [...completedTypes],
                    liveReady: true,
                    movieReady: vodCompletedVerified,
                    seriesReady: seriesCompletedVerified,
                    categoriesReady: true,
                    bucketSeq: bucketSeqRef.current,
                    stalkerResume: persistedResume
                  });
                  dbWriteChain = dbWriteChain
                    .catch(() => {})
                    .then(async () => {
                      if (signal?.aborted) return;
                      try {
                        await setPlaylistExtractionStatus(playlistId, {
                          stage: 'saving',
                          percent: latestStalkerProgress.percent,
                          message: latestStalkerProgress.message,
                          counts: { ...counts },
                          completedTypes: [...completedTypes],
                          liveReady: true,
                          movieReady: vodCompletedVerified,
                          seriesReady: seriesCompletedVerified,
                          categoriesReady: true,
                          bucketSeq: bucketSeqRef.current,
                          stalkerResume: persistedResume
                        } as any);
                      } catch {}
                    });
                }
              }
            }
          );
        } finally {
          if (movieBuffer.length > 0 || seriesBuffer.length > 0) {
            await enqueueDbFlush(true);
          }
          await dbWriteChain.catch(() => {});
          if (pendingVodCheckpoints.length > 0 && movieBuffer.length === 0) {
            commitCheckpointPages('vod', pendingVodCheckpoints.splice(0));
          }
          if (pendingSerCheckpoints.length > 0 && seriesBuffer.length === 0) {
            commitCheckpointPages('series', pendingSerCheckpoints.splice(0));
          }
          syncResumePageArrays();
        }
      })();

      // Enqueue any remaining hybrid series that weren't covered by dedicated type=series
      const remainingHybrid = catalogResult.hybridSeries.filter((s) => !seenSeriesIds.has(s.stream_id));
      if (remainingHybrid.length > 0) {
        for (const s of remainingHybrid) {
          seenSeriesIds.add(s.stream_id);
          if (s.category_id && !seriesCatsKnown.has(s.category_id)) {
            seriesCatsKnown.add(s.category_id);
            missingSeriesCats.push({
              category_id: s.category_id,
              category_name: s.category_name || (s.category_id === 'uncategorized' ? 'Series' : s.category_id),
              type: 'series',
              orderIndex: seriesCatsRaw.length + missingSeriesCats.length
            });
          }
        }
        seriesBuffer.push(...remainingHybrid);
        counts.series = seenSeriesIds.size;
      }

      // Single Consumer final flush & wait for ALL pending IDB writes to complete
      await enqueueDbFlush(true);
      await dbWriteChain.catch(() => {});
      if (pendingVodCheckpoints.length > 0 && movieBuffer.length === 0) {
        commitCheckpointPages('vod', pendingVodCheckpoints.splice(0));
      }
      if (pendingSerCheckpoints.length > 0 && seriesBuffer.length === 0) {
        commitCheckpointPages('series', pendingSerCheckpoints.splice(0));
      }
      syncResumePageArrays();

      if (missingMovieCats.length > 0) {
        await saveCategories(missingMovieCats, 'movie', playlistId, { signal });
      }
      if (missingSeriesCats.length > 0) {
        await saveCategories(missingSeriesCats, 'series', playlistId, { signal });
      }

      counts.movie = seenMovieIds.size;
      counts.series = seenSeriesIds.size;

      const vodDone = vodCompletedVerified || skipVodAlreadyReady || catalogResult.vodCompleteness.isComplete;
      const seriesDone = seriesCompletedVerified || skipSeriesAlreadyReady || catalogResult.seriesCompleteness.isComplete;
      vodCompletedVerified = vodDone;
      seriesCompletedVerified = seriesDone;
      persistedResume.vod.completed = vodDone;
      persistedResume.series.completed = seriesDone;

      if (vodDone) {
        if (sectionStats.movie.startedAt === null) sectionStats.movie.startedAt = Date.now();
        if (sectionStats.movie.endedAt === null) sectionStats.movie.endedAt = Date.now();
        sectionStats.movie.completed = true;
        sectionStats.movie.remainingPages = 0;
        sectionStats.movie.retryingPages = 0;
        if (vodTotalElapsedMs === null) {
          vodTotalElapsedMs = computeDurationMs(sectionStats.movie.startedAt, sectionStats.movie.endedAt, Date.now());
        }
      }
      if (seriesDone) {
        if (sectionStats.series.startedAt === null) sectionStats.series.startedAt = Date.now();
        if (sectionStats.series.endedAt === null) sectionStats.series.endedAt = Date.now();
        sectionStats.series.completed = true;
        sectionStats.series.remainingPages = 0;
        sectionStats.series.retryingPages = 0;
        if (seriesTotalElapsedMs === null) {
          seriesTotalElapsedMs = computeDurationMs(sectionStats.series.startedAt, sectionStats.series.endedAt, Date.now());
        }
      }

      if (vodDone && !completedTypes.includes('movie')) completedTypes.push('movie');
      if (seriesDone && !completedTypes.includes('series')) completedTypes.push('series');

      if (vodDone) this.emitTypeReady(playlistId, 'movie', counts.movie);
      if (seriesDone) this.emitTypeReady(playlistId, 'series', counts.series);

      emitCatalogProgress(vodDone, seriesDone);

      const totalExtracted = counts.live + counts.movie + counts.series;
      if (totalExtracted === 0 && liveCatsRaw.length === 0 && vodCatsRaw.length === 0 && seriesCatsRaw.length === 0) {
        throw new Error('اتصلت البوابة بنجاح لكنها لم تُرجع أي قنوات أو أفلام أو مسلسلات');
      }

      if (!vodDone || !seriesDone) {
        const failedVodCount = catalogResult.vodCompleteness.failedCategories.length;
        const failedSeriesCount = catalogResult.seriesCompleteness.failedCategories.length;
        const partialMessage = `لم يكتمل استخراج جميع المجموعات (أفلام فاشلة: ${failedVodCount}، مسلسلات فاشلة: ${failedSeriesCount})`;
        const partialReport = buildAndPublishReport('incomplete', {
          failedMoviesCategories: failedVodCount,
          failedSeriesCategories: failedSeriesCount,
          incompleteReason: partialMessage
        });
        const partialStatus: ExtractionProgress = {
          runId,
          stage: 'paused',
          percent: Math.min(96, Math.max(latestStalkerProgress.percent, 80)),
          message: partialMessage,
          counts: { ...counts },
          completedTypes: Array.from(new Set(completedTypes)),
          liveReady: true,
          movieReady: vodDone,
          seriesReady: seriesDone,
          categoriesReady: true,
          telemetry: buildTelemetrySnapshot(partialReport.totalEndedAt),
          finalReport: partialReport
        };
        onCheckpoint?.({
          percent: partialStatus.percent,
          counts: partialStatus.counts,
          completedTypes: partialStatus.completedTypes,
          liveReady: true,
          movieReady: vodDone,
          seriesReady: seriesDone,
          categoriesReady: true,
          bucketSeq: bucketSeqRef.current,
          stalkerResume: persistedResume
        });
        finalPerfStatus = 'paused';
        persistMergedPerfTelemetry(catalogResult.perfReport, 'paused', partialMessage);
        await setPlaylistExtractionStatus(playlistId, {
          ...partialStatus,
          bucketSeq: bucketSeqRef.current,
          stalkerResume: persistedResume
        } as any);
        emitStalkerProgress(partialStatus);
        return false;
      }

      finalPerfStatus = 'completed';
      persistMergedPerfTelemetry(catalogResult.perfReport, 'completed');
      const finalReport = buildAndPublishReport('completed');

      const finalStatus: ExtractionProgress = {
        runId,
        stage: 'completed',
        percent: 100,
        message: 'اكتمل تجهيز بوابة Stalker بنجاح',
        counts: { ...counts },
        completedTypes: ['live', 'movie', 'series'],
        liveReady: true,
        movieReady: true,
        seriesReady: true,
        categoriesReady: true,
        telemetry: buildTelemetrySnapshot(finalReport.totalEndedAt),
        finalReport
      };
      await setPlaylistExtractionStatus(playlistId, {
        ...finalStatus,
        bucketSeq: bucketSeqRef.current,
        stalkerResume: persistedResume
      } as any);
      emitStalkerProgress(finalStatus);
      return true;
    } catch (err: any) {
      try {
        onCheckpoint?.({
          percent: latestStalkerProgress.percent,
          counts: { ...counts },
          completedTypes: [...completedTypes],
          liveReady: latestStalkerProgress.liveReady,
          movieReady: latestStalkerProgress.movieReady,
          seriesReady: latestStalkerProgress.seriesReady,
          categoriesReady: true,
          bucketSeq: bucketSeqRef.current,
          stalkerResume: persistedResumeRef
        });
      } catch {}
      const isAborted = err?.name === 'AbortError' || signal?.aborted;
      finalPerfStatus = isAborted ? 'aborted' : 'error';
      if (!isAborted) {
        buildAndPublishReport('error', { incompleteReason: err?.message || String(err) });
      }
      if (!perfSavedByExtract) {
        persistMergedPerfTelemetry(null, finalPerfStatus, finalPerfStatus === 'error' ? (err?.message || String(err)) : undefined);
      }
      throw err;
    } finally {
      clearInterval(telemetryTicker);
      if (!perfSavedByExtract && getStalkerExtractionPerfReportData()) {
        persistMergedPerfTelemetry(getStalkerExtractionPerfReportData(), finalPerfStatus === 'in_progress' ? 'paused' : finalPerfStatus);
      }
      unsubscribePause();
    }
  }
}
