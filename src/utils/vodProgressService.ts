import { ParsedChannel } from '../components/LivePlayer';
import { initDB } from '../lib/db';

export const MIN_RESUME_POSITION_SEC = 5;
export const MIN_RESUME_POS_SEC = 5;
export const MIN_COMPLETION_POS_SEC = 300;

export interface VodProgressSnapshot {
  mediaTitle?: string;
  streamIcon?: string;
  categoryId?: string;
  categoryName?: string;
  mediaUrl?: string;
  containerExtension?: string;
  rating?: string;
  releaseDate?: string;
  durationLabel?: string;
}

export interface VodProgressRecord {
  id: string;
  mediaType: 'movie' | 'series';
  playlistId: string;
  streamId: string;
  seriesId?: string;
  episodeId?: string;
  seasonNum?: number;
  episodeNum?: number;
  episodeTitle?: string;
  positionSec: number;
  durationSec: number;
  completed: boolean;
  updatedAt: number;
  legacyEpisodeIndex?: number;
  snapshot?: VodProgressSnapshot;
}

export const cleanVodEntityId = (id: any, _playlistId?: string, _seriesId?: string): string => {
  if (id === null || id === undefined) return '';
  return String(id).trim();
};

export const formatPlaybackClock = (sec: number): string => {
  if (!Number.isFinite(sec) || sec <= 0) return '00:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};

const buildRecordKey = (
  playlistId: string,
  mediaType: 'movie' | 'series' | 'live',
  streamId: string,
  seriesId?: string,
  episodeId?: string
): string => {
  const pid = playlistId && playlistId !== 'default' ? playlistId : 'global';
  const cleanSid = cleanVodEntityId(streamId);
  if (mediaType === 'series' || seriesId) {
    const sId = cleanVodEntityId(seriesId || streamId);
    const epId = cleanVodEntityId(episodeId || streamId);
    return `${pid}_series_${sId}_${epId}`;
  }
  return `${pid}_movie_${cleanSid}`;
};

// In-memory master progress dictionary + tombstones & serialized IDB writes
let inMemoryStore: Record<string, VodProgressRecord> | null = null;
let idbProgressHydrated = false;
const deletedProgressKeys = new Set<string>();
const clearedTypeEpochs: Partial<Record<'movie' | 'series', number>> = {};
let idbWriteQueue: Promise<void> = Promise.resolve();

const enqueueIdbProgressWrite = (storeSnapshot: Record<string, VodProgressRecord>) => {
  idbWriteQueue = idbWriteQueue
    .then(async () => {
      const db = await initDB();
      await db.put('metadata', {
        id: 'achour_vod_progress_store',
        store: storeSnapshot,
        updatedAt: Date.now()
      });
    })
    .catch(() => {});
};

const hydrateVodProgressFromIDB = () => {
  if (idbProgressHydrated || typeof window === 'undefined') return;
  idbProgressHydrated = true;

  initDB()
    .then(async (db) => {
      const rec = await db.get('metadata', 'achour_vod_progress_store');
      if (rec && rec.store && typeof rec.store === 'object') {
        const store = getProgressStore();
        let changed = false;
        for (const k of Object.keys(rec.store)) {
          if (deletedProgressKeys.has(k)) continue;
          const incoming = rec.store[k] as VodProgressRecord;
          if (!incoming || !incoming.streamId) continue;
          const typeClearEpoch = clearedTypeEpochs[incoming.mediaType];
          if (typeClearEpoch && (incoming.updatedAt || 0) <= typeClearEpoch) continue;
          const existing = store[k];
          if (!existing || (incoming.updatedAt || 0) > (existing.updatedAt || 0)) {
            store[k] = incoming;
            changed = true;
          }
        }
        inMemoryStore = store;
        if (changed) {
          try {
            localStorage.setItem('achour_vod_progress', JSON.stringify(store));
          } catch {}
          try {
            window.dispatchEvent(new CustomEvent('achour_vod_progress_changed', { detail: { hydrated: true } }));
          } catch {}
        }
      }
    })
    .catch(() => {});
};

const getProgressStore = (): Record<string, VodProgressRecord> => {
  if (inMemoryStore !== null) {
    return inMemoryStore;
  }
  hydrateVodProgressFromIDB();

  const store: Record<string, VodProgressRecord> = {};
  if (typeof window === 'undefined') {
    inMemoryStore = store;
    return store;
  }

  try {
    const globalRaw = localStorage.getItem('achour_vod_progress');
    if (globalRaw) {
      try {
        const parsed = JSON.parse(globalRaw);
        if (parsed && typeof parsed === 'object') {
          Object.assign(store, parsed);
        }
      } catch {}
    }

    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('achour_vod_progress_')) {
        try {
          const val = localStorage.getItem(k);
          if (val) {
            const p = JSON.parse(val);
            if (p && typeof p === 'object') {
              if (Array.isArray(p)) {
                p.forEach((item: any) => {
                  if (item && item.id) store[item.id] = item;
                });
              } else {
                Object.assign(store, p);
              }
            }
          }
        } catch {}
      }
    }
  } catch (e) {
    console.warn('[vodProgressService] Failed to load progress store:', e);
  }

  inMemoryStore = store;
  return store;
};

if (typeof window !== 'undefined') {
  hydrateVodProgressFromIDB();
}

const persistProgressStore = (store: Record<string, VodProgressRecord>, playlistId?: string) => {
  if (typeof window === 'undefined') return;
  inMemoryStore = store;

  try {
    const serialized = JSON.stringify(store);
    localStorage.setItem('achour_vod_progress', serialized);

    if (playlistId && playlistId !== 'default') {
      const pid = playlistId;
      const perPlStore: Record<string, VodProgressRecord> = {};
      for (const k in store) {
        if (k.startsWith(`${pid}_`)) {
          perPlStore[k] = store[k];
        }
      }
      localStorage.setItem(`achour_vod_progress_${pid}`, JSON.stringify(perPlStore));
    }

    // Permanent serialized persistence in IndexedDB
    enqueueIdbProgressWrite({ ...store });
  } catch (e) {
    console.warn('[vodProgressService] Failed to persist progress store:', e);
  }
};

export const saveVodProgress = (params: {
  mediaType: 'movie' | 'series';
  playlistId: string;
  streamId: string;
  seriesId?: string;
  episodeId?: string;
  seasonNum?: number;
  episodeNum?: number;
  episodeTitle?: string;
  positionSec: number;
  durationSec: number;
  legacyEpisodeIndex?: number;
  notify?: boolean;
  snapshot?: VodProgressSnapshot;
}): void => {
  if (typeof window === 'undefined') return;
  const {
    mediaType,
    playlistId,
    streamId,
    seriesId,
    episodeId,
    seasonNum,
    episodeNum,
    episodeTitle,
    positionSec,
    durationSec,
    legacyEpisodeIndex,
    notify = false,
    snapshot
  } = params;

  if (!streamId || !Number.isFinite(positionSec)) return;

  const key = buildRecordKey(playlistId, mediaType, streamId, seriesId, episodeId);
  deletedProgressKeys.delete(key);
  const store = getProgressStore();
  const existing = store[key];

  // Completed threshold: within 15 seconds of the end or >= 95% watched
  const nearEnd =
    durationSec > 0 &&
    (positionSec >= Math.max(10, durationSec - 15) || (durationSec >= 20 && positionSec / durationSec >= 0.95));
  const isCompleted = nearEnd || Boolean(existing?.completed && durationSec > 0 && positionSec >= Math.max(0, durationSec - 20));

  const updatedRecord: VodProgressRecord = {
    id: key,
    mediaType,
    playlistId: playlistId || 'global',
    streamId: cleanVodEntityId(streamId),
    seriesId: seriesId ? cleanVodEntityId(seriesId) : undefined,
    episodeId: episodeId ? cleanVodEntityId(episodeId) : undefined,
    seasonNum: seasonNum ?? existing?.seasonNum,
    episodeNum: episodeNum ?? existing?.episodeNum,
    episodeTitle: episodeTitle || existing?.episodeTitle,
    positionSec: Math.floor(positionSec),
    durationSec: Math.floor(durationSec || existing?.durationSec || 0),
    completed: isCompleted,
    updatedAt: Date.now(),
    legacyEpisodeIndex: legacyEpisodeIndex ?? existing?.legacyEpisodeIndex,
    snapshot: snapshot || existing?.snapshot
  };

  store[key] = updatedRecord;
  persistProgressStore(store, playlistId);

  if (notify) {
    try {
      window.dispatchEvent(
        new CustomEvent('achour_vod_progress_changed', { detail: { key, record: updatedRecord } })
      );
    } catch {}
  }
};

export const markVodCompleted = (params: {
  mediaType: 'movie' | 'series';
  playlistId: string;
  streamId: string;
  seriesId?: string;
  episodeId?: string;
  seasonNum?: number;
  episodeNum?: number;
  episodeTitle?: string;
  durationSec?: number;
  legacyEpisodeIndex?: number;
}): void => {
  if (typeof window === 'undefined') return;
  const { mediaType, playlistId, streamId, seriesId, episodeId, durationSec } = params;
  const key = buildRecordKey(playlistId, mediaType, streamId, seriesId, episodeId);
  const store = getProgressStore();
  const existing = store[key];

  if (existing) {
    existing.completed = true;
    existing.positionSec = Math.floor(durationSec || existing.durationSec || 0);
    existing.updatedAt = Date.now();
  } else {
    store[key] = {
      id: key,
      mediaType,
      playlistId: playlistId || 'global',
      streamId: cleanVodEntityId(streamId),
      seriesId: seriesId ? cleanVodEntityId(seriesId) : undefined,
      episodeId: episodeId ? cleanVodEntityId(episodeId) : undefined,
      seasonNum: params.seasonNum,
      episodeNum: params.episodeNum,
      episodeTitle: params.episodeTitle,
      positionSec: Math.floor(durationSec || 0),
      durationSec: Math.floor(durationSec || 0),
      completed: true,
      updatedAt: Date.now(),
      legacyEpisodeIndex: params.legacyEpisodeIndex
    };
  }

  persistProgressStore(store, playlistId);

  try {
    window.dispatchEvent(
      new CustomEvent('achour_vod_progress_changed', { detail: { key, completed: true } })
    );
  } catch {}
};

export const clearVodProgress = (params: {
  mediaType: 'movie' | 'series';
  playlistId: string;
  streamId: string;
  seriesId?: string;
  episodeId?: string;
  legacyEpisodeIndex?: number;
}): void => {
  if (typeof window === 'undefined') return;
  const { mediaType, playlistId, streamId, seriesId, episodeId } = params;
  const key = buildRecordKey(playlistId, mediaType, streamId, seriesId, episodeId);
  deletedProgressKeys.add(key);
  const store = getProgressStore();

  let changed = false;
  if (store[key]) {
    delete store[key];
    changed = true;
  }

  // Also clean any fallback matching entries for this entity
  const cleanSid = cleanVodEntityId(streamId);
  const pid = playlistId && playlistId !== 'default' ? playlistId : 'global';
  for (const k of Object.keys(store)) {
    const rec = store[k];
    if (!rec || rec.mediaType !== mediaType) continue;
    const recPidMatch = !playlistId || playlistId === 'default' || rec.playlistId === pid || rec.playlistId === playlistId || rec.playlistId === 'global';
    if (!recPidMatch) continue;
    if (mediaType === 'series' && seriesId) {
      const sId = cleanVodEntityId(seriesId);
      const epId = cleanVodEntityId(episodeId || streamId);
      if (rec.seriesId === sId && (rec.episodeId === epId || rec.streamId === epId)) {
        deletedProgressKeys.add(k);
        delete store[k];
        changed = true;
      }
    } else if (mediaType === 'movie' && rec.streamId === cleanSid) {
      deletedProgressKeys.add(k);
      delete store[k];
      changed = true;
    }
  }

  if (changed) {
    persistProgressStore(store, playlistId);
  }

  try {
    window.dispatchEvent(
      new CustomEvent('achour_vod_progress_changed', { detail: { key, cleared: true } })
    );
  } catch {}
};

export const clearSeriesVodProgress = (playlistId: string, seriesId: string): void => {
  if (typeof window === 'undefined' || !seriesId) return;
  const sId = cleanVodEntityId(seriesId);
  const pid = playlistId && playlistId !== 'default' ? playlistId : 'global';
  const store = getProgressStore();
  let changed = false;

  for (const k of Object.keys(store)) {
    const rec = store[k];
    if (!rec || rec.mediaType !== 'series') continue;
    const pidMatch = !playlistId || playlistId === 'default' || rec.playlistId === pid || rec.playlistId === playlistId || rec.playlistId === 'global';
    if (pidMatch && (rec.seriesId === sId || rec.streamId === sId)) {
      deletedProgressKeys.add(k);
      delete store[k];
      changed = true;
    }
  }

  if (changed) {
    persistProgressStore(store, playlistId);
  }

  try {
    window.dispatchEvent(
      new CustomEvent('achour_vod_progress_changed', { detail: { seriesId: sId, cleared: true } })
    );
  } catch {}
};

export const clearAllVodProgressByType = (mediaType: 'movie' | 'series', playlistId?: string): void => {
  if (typeof window === 'undefined') return;
  const store = getProgressStore();
  const pid = playlistId && playlistId !== 'default' ? playlistId : undefined;
  let changed = false;

  if (!pid) {
    clearedTypeEpochs[mediaType] = Date.now();
  }

  for (const k of Object.keys(store)) {
    const rec = store[k];
    if (!rec || rec.mediaType !== mediaType) continue;
    if (!pid || rec.playlistId === pid || rec.playlistId === playlistId || rec.playlistId === 'global') {
      deletedProgressKeys.add(k);
      delete store[k];
      changed = true;
    }
  }

  if (changed || !pid) {
    persistProgressStore(store, playlistId);
  }

  try {
    window.dispatchEvent(
      new CustomEvent('achour_vod_progress_changed', { detail: { mediaType, clearedAll: true } })
    );
  } catch {}
};

export const getVodProgress = (query: {
  mediaType: 'movie' | 'series' | 'live';
  playlistId: string;
  streamId: string;
  seriesId?: string;
  episodeId?: string;
  legacyEpisodeIndex?: number;
}): VodProgressRecord | null => {
  if (typeof window === 'undefined') return null;
  const { mediaType, playlistId, streamId, seriesId, episodeId } = query;
  if (!streamId) return null;

  const normType = mediaType === 'series' ? 'series' : 'movie';
  const pid = playlistId && playlistId !== 'default' ? playlistId : 'global';
  const key = buildRecordKey(
    pid,
    normType,
    streamId,
    seriesId,
    episodeId
  );
  const store = getProgressStore();

  if (store[key]) {
    return store[key];
  }

  // Fallback search prioritizing current playlistId
  const cleanSid = cleanVodEntityId(streamId);
  const sId = cleanVodEntityId(seriesId || streamId);
  const epId = cleanVodEntityId(episodeId || streamId);
  let crossPlaylistMatch: VodProgressRecord | null = null;

  for (const k in store) {
    const item = store[k];
    if (!item || item.mediaType !== normType) continue;
    const isSamePl = item.playlistId === pid || item.playlistId === playlistId || item.playlistId === 'global' || pid === 'global';

    if (normType === 'series' || seriesId) {
      if (item.seriesId === sId && (item.episodeId === epId || item.streamId === epId)) {
        if (isSamePl) return item;
        if (!crossPlaylistMatch) crossPlaylistMatch = item;
      }
    } else {
      if (item.mediaType === 'movie' && (item.streamId === cleanSid || k.endsWith(`_movie_${cleanSid}`))) {
        if (isSamePl) return item;
        if (!crossPlaylistMatch) crossPlaylistMatch = item;
      }
    }
  }

  return crossPlaylistMatch;
};

export const getSeriesEpisodesProgressMap = (
  playlistId: string,
  seriesId: string
): Record<string, VodProgressRecord> => {
  const result: Record<string, VodProgressRecord> = {};
  if (typeof window === 'undefined' || !seriesId) return result;

  const sId = cleanVodEntityId(seriesId);
  const pid = playlistId && playlistId !== 'default' ? playlistId : 'global';
  const store = getProgressStore();

  for (const k in store) {
    const item = store[k];
    if (item.mediaType === 'series' && item.seriesId === sId) {
      const isSamePl = item.playlistId === pid || item.playlistId === playlistId || item.playlistId === 'global' || pid === 'global';
      if (!isSamePl) continue;
      const epId = item.episodeId || item.streamId;
      if (epId) {
        result[epId] = item;
      }
    }
  }

  return result;
};

export const getSeriesEpisodeProgressMap = getSeriesEpisodesProgressMap;

export const getSeriesLastUnfinishedEpisode = (
  playlistId: string,
  seriesId: string
): VodProgressRecord | null => {
  if (typeof window === 'undefined' || !seriesId) return null;
  const sId = cleanVodEntityId(seriesId);
  const pid = playlistId && playlistId !== 'default' ? playlistId : 'global';
  const store = getProgressStore();

  let latestUnfinished: VodProgressRecord | null = null;
  for (const k in store) {
    const item = store[k];
    if (item.mediaType === 'series' && item.seriesId === sId) {
      const isSamePl = item.playlistId === pid || item.playlistId === playlistId || item.playlistId === 'global' || pid === 'global';
      if (!isSamePl) continue;
      const nearEnd = item.durationSec > 0 && item.positionSec >= Math.max(10, item.durationSec - 15);
      if (!item.completed && !nearEnd && item.positionSec >= MIN_RESUME_POSITION_SEC) {
        if (!latestUnfinished || item.updatedAt > latestUnfinished.updatedAt) {
          latestUnfinished = item;
        }
      }
    }
  }

  return latestUnfinished;
};

export const getSeriesLastWatchedEpisode = (
  playlistId: string,
  seriesId: string
): VodProgressRecord | null => {
  if (typeof window === 'undefined' || !seriesId) return null;
  const sId = cleanVodEntityId(seriesId);
  const pid = playlistId && playlistId !== 'default' ? playlistId : 'global';
  const store = getProgressStore();

  let latest: VodProgressRecord | null = null;
  for (const k in store) {
    const item = store[k];
    if (item.mediaType === 'series' && item.seriesId === sId) {
      const isSamePl = item.playlistId === pid || item.playlistId === playlistId || item.playlistId === 'global' || pid === 'global';
      if (!isSamePl) continue;
      if (!latest || item.updatedAt > latest.updatedAt) {
        latest = item;
      }
    }
  }

  return latest;
};

export const getSeriesProgressSummary = (
  playlistId: string,
  seriesId: string
): { episodeId: string; completed: boolean; positionSec: number } => {
  const ep = getSeriesLastUnfinishedEpisode(playlistId, seriesId) || getSeriesLastWatchedEpisode(playlistId, seriesId);
  return {
    episodeId: ep?.episodeId || ep?.streamId || '',
    completed: ep?.completed || false,
    positionSec: ep?.positionSec || 0
  };
};

export const getSeriesSeasonProgressMap = (
  playlistId: string,
  seriesId: string
): Record<number, { watched: number; total: number }> => {
  const map: Record<number, { watched: number; total: number }> = {};
  const epMap = getSeriesEpisodesProgressMap(playlistId, seriesId);
  for (const epId in epMap) {
    const rec = epMap[epId];
    const sNum = rec.seasonNum || 1;
    if (!map[sNum]) map[sNum] = { watched: 0, total: 0 };
    map[sNum].total++;
    if (rec.completed) map[sNum].watched++;
  }
  return map;
};

export const getVodProgressMap = (
  playlistId: string,
  mediaType: 'movie' | 'series'
): Record<string, VodProgressRecord> => {
  const store = getProgressStore();
  const res: Record<string, VodProgressRecord> = {};
  for (const k in store) {
    const item = store[k];
    if (item.mediaType === mediaType) {
      res[item.streamId] = item;
    }
  }
  return res;
};
