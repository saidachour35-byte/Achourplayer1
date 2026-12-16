// Watch History Persistence Service for Achour Player (Live, Movies & Series)
import { ParsedChannel } from '../components/LivePlayer';
import { initDB } from '../lib/db';
import {
  clearVodProgress,
  clearSeriesVodProgress,
  clearAllVodProgressByType,
  cleanVodEntityId
} from './vodProgressService';

export type WatchHistoryType = 'live' | 'movie' | 'series' | 'vod';
export const WATCH_HISTORY_CAT_ID = 'watch_history_cat';

const MAX_HISTORY_ITEMS = 100;

const normalizeType = (type: string): 'live' | 'movie' | 'series' => {
  const t = String(type || '').toLowerCase();
  if (t === 'series') return 'series';
  if (t === 'movie' || t === 'vod') return 'movie';
  return 'live';
};

const getStorageKey = (type: string, playlistId?: string): string => {
  const normType = normalizeType(type);
  const pid = playlistId && playlistId !== 'default' ? playlistId : 'global';
  return `achour_watch_history_${pid}_${normType}`;
};

const getLegacyKey = (type: string): string => {
  return `achour_watch_history_${normalizeType(type)}`;
};

const getLastWatchedKey = (playlistId?: string): string => {
  const pid = playlistId && playlistId !== 'default' ? playlistId : 'global';
  return `achour_last_watched_channel_${pid}`;
};

const getCanonicalHistoryId = (item: any, normType: 'live' | 'movie' | 'series'): string => {
  if (!item) return '';
  if (normType === 'series') {
    return cleanVodEntityId(item.series_id || item.stream_id || item.id || '');
  }
  return cleanVodEntityId(item.stream_id || item.id || '');
};

// In-memory cache & concurrency guards
const memoryCache = new Map<string, ParsedChannel[]>();
const idbHydratedSet = new Set<string>();
const clearedEpochsByType: Partial<Record<'live' | 'movie' | 'series', number>> = {};
const clearedEpochsByKey = new Map<string, number>();
const removedIdsByKey = new Map<string, Set<string>>();
let historyIdbQueue: Promise<void> = Promise.resolve();

const enqueueHistoryIdbOp = (fn: () => Promise<void>) => {
  historyIdbQueue = historyIdbQueue.then(fn).catch(() => {});
};

const mergeDeduplicatedHistory = (
  primary: ParsedChannel[],
  secondary: ParsedChannel[],
  normType: 'live' | 'movie' | 'series',
  removedSet?: Set<string>
): ParsedChannel[] => {
  const seen = new Set<string>();
  const merged: ParsedChannel[] = [];
  for (const list of [primary, secondary]) {
    for (const item of list) {
      const cid = getCanonicalHistoryId(item, normType);
      const sid = cleanVodEntityId(item?.stream_id || (item as any)?.id || '');
      const keyId = cid || sid;
      if (!keyId) continue;
      if (removedSet && (removedSet.has(keyId) || (sid && removedSet.has(sid)))) continue;
      if (seen.has(keyId) || (sid && seen.has(sid))) continue;
      seen.add(keyId);
      if (sid) seen.add(sid);
      merged.push({ ...item, type: normType });
    }
  }
  return merged.slice(0, MAX_HISTORY_ITEMS);
};

const hydrateFromIDBSync = (key: string, type: string, playlistId?: string) => {
  if (idbHydratedSet.has(key) || typeof window === 'undefined') return;
  idbHydratedSet.add(key);

  const normType = normalizeType(type);
  const startedAt = Date.now();

  initDB()
    .then(async (db) => {
      const rec = await db.get('metadata', `achour_watch_history_idb_${key}`);
      if (!rec || !Array.isArray(rec.items)) return;

      const typeEpoch = clearedEpochsByType[normType] || 0;
      const keyEpoch = clearedEpochsByKey.get(key) || 0;
      const recUpdatedAt = Number(rec.updatedAt || 0);
      if (recUpdatedAt <= Math.max(typeEpoch, keyEpoch) && Math.max(typeEpoch, keyEpoch) >= startedAt - 10000) {
        return;
      }
      if (Math.max(typeEpoch, keyEpoch) > recUpdatedAt) return;

      const currentMem = memoryCache.get(key) || [];
      const removedSet = removedIdsByKey.get(key);
      const merged = mergeDeduplicatedHistory(currentMem, rec.items, normType, removedSet);
      memoryCache.set(key, merged);
      try {
        localStorage.setItem(key, JSON.stringify(merged));
      } catch {}
      try {
        window.dispatchEvent(new CustomEvent('achour_watch_history_changed', { detail: { type: normType, playlistId } }));
      } catch {}
    })
    .catch(() => {});
};

// Eagerly hydrate global keys at startup
if (typeof window !== 'undefined') {
  hydrateFromIDBSync(getStorageKey('movie'), 'movie');
  hydrateFromIDBSync(getStorageKey('series'), 'series');
  hydrateFromIDBSync(getStorageKey('live'), 'live');
}

export const getWatchHistory = (type: string, playlistId?: string): ParsedChannel[] => {
  if (typeof window === 'undefined') return [];
  const normType = normalizeType(type);
  const key = getStorageKey(normType, playlistId);
  hydrateFromIDBSync(key, normType, playlistId);

  if (memoryCache.has(key)) {
    return memoryCache.get(key) || [];
  }

  try {
    let raw = localStorage.getItem(key);
    if (!raw && (!playlistId || playlistId === 'default')) {
      raw = localStorage.getItem(getLegacyKey(normType));
    }

    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const deduped = mergeDeduplicatedHistory(parsed, [], normType);
        memoryCache.set(key, deduped);
        return deduped;
      }
    }
  } catch (e) {
    console.warn('[watchHistoryService] Failed to load history:', e);
  }

  memoryCache.set(key, []);
  return [];
};

export const addToWatchHistory = (type: string, channel: ParsedChannel, playlistId?: string): void => {
  if (typeof window === 'undefined' || !channel) return;
  const normType = normalizeType(type);
  const canonicalId = getCanonicalHistoryId(channel, normType);
  const rawSid = cleanVodEntityId(channel.stream_id || (channel as any).id || '');
  const targetId = canonicalId || rawSid;
  if (!targetId) return;

  const key = getStorageKey(normType, playlistId);
  const removedSet = removedIdsByKey.get(key);
  if (removedSet) {
    removedSet.delete(targetId);
    if (rawSid) removedSet.delete(rawSid);
  }

  const current = getWatchHistory(normType, playlistId);

  // Prevent duplicate records: remove any existing matching instance and move to front
  const filtered = current.filter(item => {
    const cid = getCanonicalHistoryId(item, normType);
    const sid = cleanVodEntityId(item.stream_id || (item as any).id || '');
    return cid !== targetId && sid !== targetId && (!rawSid || (cid !== rawSid && sid !== rawSid));
  });

  const normalizedEntry: ParsedChannel = {
    ...channel,
    stream_id: normType === 'series' ? targetId : (channel.stream_id || targetId),
    ...(normType === 'series' ? { series_id: targetId } : {}),
    type: normType,
    watchedAt: Date.now()
  } as ParsedChannel;

  const updated: ParsedChannel[] = [normalizedEntry, ...filtered].slice(0, MAX_HISTORY_ITEMS);
  memoryCache.set(key, updated);

  try {
    localStorage.setItem(key, JSON.stringify(updated));
    if (!playlistId || playlistId === 'default') {
      localStorage.setItem(getLegacyKey(normType), JSON.stringify(updated));
    }

    // Permanent serialized persistence in IndexedDB
    const snapshot = updated;
    enqueueHistoryIdbOp(async () => {
      const db = await initDB();
      await db.put('metadata', {
        id: `achour_watch_history_idb_${key}`,
        items: snapshot,
        updatedAt: Date.now()
      });
    });
  } catch (e) {
    console.warn('[watchHistoryService] Failed to persist history:', e);
  }

  try {
    window.dispatchEvent(new CustomEvent('achour_watch_history_changed', { detail: { type: normType, playlistId } }));
  } catch {}
};

export const removeFromWatchHistory = (type: string, streamId: string, playlistId?: string): void => {
  if (typeof window === 'undefined' || !streamId) return;
  const normType = normalizeType(type);
  const targetId = cleanVodEntityId(streamId);
  if (!targetId) return;

  const key = getStorageKey(normType, playlistId);
  if (!removedIdsByKey.has(key)) removedIdsByKey.set(key, new Set());
  removedIdsByKey.get(key)!.add(targetId);

  const current = getWatchHistory(normType, playlistId);
  const filtered = current.filter(item => {
    const cid = getCanonicalHistoryId(item, normType);
    const sid = cleanVodEntityId(item.stream_id || (item as any).id || '');
    return cid !== targetId && sid !== targetId;
  });

  memoryCache.set(key, filtered);

  try {
    localStorage.setItem(key, JSON.stringify(filtered));
    if (!playlistId || playlistId === 'default') {
      localStorage.setItem(getLegacyKey(normType), JSON.stringify(filtered));
    }
    const snapshot = filtered;
    enqueueHistoryIdbOp(async () => {
      const db = await initDB();
      await db.put('metadata', {
        id: `achour_watch_history_idb_${key}`,
        items: snapshot,
        updatedAt: Date.now()
      });
    });
  } catch (e) {
    console.warn('[watchHistoryService] Failed to remove item from history:', e);
  }

  // Also clear associated VOD progress so removed item doesn't retain stale resume prompt
  const pid = playlistId || 'global';
  if (normType === 'movie') {
    clearVodProgress({ mediaType: 'movie', playlistId: pid, streamId: targetId });
  } else if (normType === 'series') {
    clearSeriesVodProgress(pid, targetId);
  }

  try {
    window.dispatchEvent(new CustomEvent('achour_watch_history_changed', { detail: { type: normType, playlistId } }));
  } catch {}
};

export const saveLastWatchedChannel = (channel: ParsedChannel, playlistId?: string): void => {
  if (typeof window === 'undefined' || !channel) return;
  const record = {
    channel,
    timestamp: Date.now()
  };

  try {
    const key = getLastWatchedKey(playlistId);
    localStorage.setItem(key, JSON.stringify(record));
    localStorage.setItem('achour_last_watched_channel', JSON.stringify(record));
  } catch (e) {
    console.warn('[watchHistoryService] Failed to save last watched channel:', e);
  }
};

export const getLastWatchedChannel = (playlistId?: string): { channel: ParsedChannel; timestamp: number } | null => {
  if (typeof window === 'undefined') return null;
  try {
    const key = getLastWatchedKey(playlistId);
    let raw = localStorage.getItem(key);
    if (!raw) {
      raw = localStorage.getItem('achour_last_watched_channel');
    }
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.channel) return parsed;
    }
  } catch {}
  return null;
};

export const getLatestWatchedChannel = (playlistId?: string): ParsedChannel | null => {
  const rec = getLastWatchedChannel(playlistId);
  return rec?.channel || null;
};

export const clearWatchHistoryByType = (type: string, playlistId?: string): void => {
  if (typeof window === 'undefined') return;
  const normType = normalizeType(type);
  const now = Date.now();

  if (playlistId) {
    const key = getStorageKey(normType, playlistId);
    clearedEpochsByKey.set(key, now);
    memoryCache.set(key, []);
    removedIdsByKey.delete(key);
    try {
      localStorage.removeItem(key);
      if (playlistId === 'default') {
        localStorage.removeItem(getLegacyKey(normType));
      }
    } catch {}
    enqueueHistoryIdbOp(async () => {
      const db = await initDB();
      await db.delete('metadata', `achour_watch_history_idb_${key}`);
    });
  } else {
    clearedEpochsByType[normType] = now;
    for (const k of Array.from(memoryCache.keys())) {
      if (k.endsWith(`_${normType}`)) {
        memoryCache.set(k, []);
        clearedEpochsByKey.set(k, now);
      }
    }
    removedIdsByKey.clear();
    try {
      localStorage.removeItem(getLegacyKey(normType));
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && k.startsWith('achour_watch_history_') && k.endsWith(`_${normType}`)) {
          localStorage.removeItem(k);
        }
      }
    } catch {}
    enqueueHistoryIdbOp(async () => {
      const db = await initDB();
      const allKeys = await db.getAllKeys('metadata');
      for (const mk of allKeys) {
        if (typeof mk === 'string' && mk.startsWith('achour_watch_history_idb_') && mk.endsWith(`_${normType}`)) {
          await db.delete('metadata', mk);
        }
      }
    });
  }

  // Also clear associated VOD progress records for movies or series
  if (normType === 'movie' || normType === 'series') {
    clearAllVodProgressByType(normType, playlistId);
  }

  try {
    window.dispatchEvent(new CustomEvent('achour_watch_history_changed', { detail: { type: normType, playlistId } }));
  } catch {}
};

export const clearWatchHistory = (playlistId?: string): void => {
  clearWatchHistoryByType('live', playlistId);
  clearWatchHistoryByType('movie', playlistId);
  clearWatchHistoryByType('series', playlistId);
};
