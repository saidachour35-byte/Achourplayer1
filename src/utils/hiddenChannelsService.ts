// Persistent single-channel hide storage helper (localStorage-backed, keyed by unique channel identity)

export const HIDDEN_CHANNELS_STORAGE_KEY = 'achour_hidden_channels_v1';
export const HIDDEN_CHANNELS_CHANGED_EVENT = 'achour_hidden_channels_changed';

export interface HiddenChannelRecord {
  uniqueKey: string;
  playlistId: string;
  streamId: string;
  channelId?: string;
  name: string;
  categoryId?: string;
  categoryName?: string;
  logo?: string;
  url?: string;
  hiddenAt: number;
}

const normalizePart = (value: unknown): string => String(value ?? '').trim();

export function resolveChannelPlaylistId(ch: any, fallbackPlaylistId?: string): string {
  const fromChannel = normalizePart(ch?.playlist_id);
  if (fromChannel) return fromChannel;
  const fromFallback = normalizePart(fallbackPlaylistId);
  return fromFallback || 'default';
}

export function resolveChannelEntityId(ch: any, playlistType?: string): string {
  const streamId = normalizePart(ch?.stream_id);
  const rawId = normalizePart(ch?.id);
  const url = normalizePart(ch?.url || ch?.stream_url || ch?.direct_source);
  const isM3USynthetic =
    playlistType === 'm3u' ||
    /^m3u_\d+$/i.test(streamId) ||
    Boolean(ch?.tvg_id && streamId && streamId.startsWith(`${normalizePart(ch.tvg_id)}_`));

  if (isM3USynthetic && url) {
    return url;
  }
  if (streamId) return streamId;
  if (rawId) return rawId;
  return url;
}

export function buildHiddenChannelUniqueKey(
  ch: any,
  fallbackPlaylistId?: string,
  playlistType?: string
): string {
  const plId = resolveChannelPlaylistId(ch, fallbackPlaylistId);
  const entityId = resolveChannelEntityId(ch, playlistType);
  if (!entityId) return '';
  return `${plId}::${entityId}`;
}

function sanitizeRecord(raw: any): HiddenChannelRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const playlistId = normalizePart(raw.playlistId) || 'default';
  const streamId = normalizePart(raw.streamId);
  const channelId = normalizePart(raw.channelId);
  const uniqueKey = normalizePart(raw.uniqueKey) || (streamId ? `${playlistId}::${streamId}` : '');
  const name = normalizePart(raw.name) || streamId || uniqueKey;
  if (!uniqueKey) return null;

  return {
    uniqueKey,
    playlistId,
    streamId: streamId || uniqueKey.split('::').slice(1).join('::'),
    ...(channelId ? { channelId } : {}),
    name,
    ...(normalizePart(raw.categoryId) ? { categoryId: normalizePart(raw.categoryId) } : {}),
    ...(normalizePart(raw.categoryName) ? { categoryName: normalizePart(raw.categoryName) } : {}),
    ...(normalizePart(raw.logo) ? { logo: normalizePart(raw.logo) } : {}),
    ...(normalizePart(raw.url) ? { url: normalizePart(raw.url) } : {}),
    hiddenAt: typeof raw.hiddenAt === 'number' && !Number.isNaN(raw.hiddenAt) ? raw.hiddenAt : Date.now(),
  };
}

export function readHiddenChannels(): HiddenChannelRecord[] {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(HIDDEN_CHANNELS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: HiddenChannelRecord[] = [];
    for (const item of parsed) {
      const rec = sanitizeRecord(item);
      if (rec && !seen.has(rec.uniqueKey)) {
        seen.add(rec.uniqueKey);
        out.push(rec);
      }
    }
    return out;
  } catch (err) {
    console.warn('[HiddenChannels] Read error:', err);
    return [];
  }
}

function writeHiddenChannels(records: HiddenChannelRecord[]): HiddenChannelRecord[] {
  const seen = new Set<string>();
  const clean: HiddenChannelRecord[] = [];
  for (const r of records) {
    const rec = sanitizeRecord(r);
    if (rec && !seen.has(rec.uniqueKey)) {
      seen.add(rec.uniqueKey);
      clean.push(rec);
    }
  }

  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(HIDDEN_CHANNELS_STORAGE_KEY, JSON.stringify(clean));
      window.dispatchEvent(
        new CustomEvent(HIDDEN_CHANNELS_CHANGED_EVENT, {
          detail: { records: clean }
        })
      );
    } catch (err) {
      console.warn('[HiddenChannels] Save error:', err);
    }
  }

  return clean;
}

export function getHiddenChannels(playlistId?: string): HiddenChannelRecord[] {
  const all = readHiddenChannels();
  const cleanPl = normalizePart(playlistId);
  if (!cleanPl) return all;
  return all.filter((r) => r.playlistId === cleanPl);
}

export function getHiddenChannelKeySet(playlistId?: string): Set<string> {
  const records = getHiddenChannels(playlistId);
  return new Set(records.map((r) => r.uniqueKey));
}

export function isSingleChannelHidden(
  ch: any,
  hiddenKeys: Set<string>,
  fallbackPlaylistId?: string,
  playlistType?: string
): boolean {
  if (!ch || hiddenKeys.size === 0) return false;
  const plId = resolveChannelPlaylistId(ch, fallbackPlaylistId);
  const key = buildHiddenChannelUniqueKey(ch, fallbackPlaylistId, playlistType);
  if (key && hiddenKeys.has(key)) return true;

  const streamId = normalizePart(ch.stream_id);
  if (streamId && hiddenKeys.has(`${plId}::${streamId}`)) return true;

  const chId = normalizePart(ch.id);
  if (chId && hiddenKeys.has(`${plId}::${chId}`)) return true;

  if (playlistType === 'm3u') {
    const url = normalizePart(ch.url || ch.stream_url || ch.direct_source);
    if (url && hiddenKeys.has(`${plId}::${url}`)) return true;
  }
  return false;
}

export function hideSingleChannel(
  ch: any,
  fallbackPlaylistId?: string,
  playlistType?: string
): HiddenChannelRecord[] {
  const uniqueKey = buildHiddenChannelUniqueKey(ch, fallbackPlaylistId, playlistType);
  if (!uniqueKey) return readHiddenChannels();

  const playlistId = resolveChannelPlaylistId(ch, fallbackPlaylistId);
  const streamId = normalizePart(ch?.stream_id) || resolveChannelEntityId(ch, playlistType);
  const current = readHiddenChannels();
  if (current.some((r) => r.uniqueKey === uniqueKey)) {
    return current;
  }

  const nextRecord: HiddenChannelRecord = {
    uniqueKey,
    playlistId,
    streamId,
    ...(normalizePart(ch?.id) ? { channelId: normalizePart(ch.id) } : {}),
    name: normalizePart(ch?.name) || streamId,
    ...(normalizePart(ch?.category_id) ? { categoryId: normalizePart(ch.category_id) } : {}),
    ...(normalizePart(ch?.category_name || ch?.category) ? { categoryName: normalizePart(ch.category_name || ch.category) } : {}),
    ...(normalizePart(ch?.stream_icon || ch?.logo || ch?.cover) ? { logo: normalizePart(ch.stream_icon || ch.logo || ch.cover) } : {}),
    ...(normalizePart(ch?.url || ch?.stream_url || ch?.direct_source) ? { url: normalizePart(ch.url || ch.stream_url || ch.direct_source) } : {}),
    hiddenAt: Date.now(),
  };

  return writeHiddenChannels([nextRecord, ...current]);
}

export function unhideSingleChannel(uniqueKey: string): HiddenChannelRecord[] {
  const cleanKey = normalizePart(uniqueKey);
  if (!cleanKey) return readHiddenChannels();
  const current = readHiddenChannels();
  const next = current.filter((r) => r.uniqueKey !== cleanKey);
  if (next.length === current.length) return current;
  return writeHiddenChannels(next);
}

export function restoreAllHiddenChannels(playlistId?: string): HiddenChannelRecord[] {
  const cleanPl = normalizePart(playlistId);
  if (!cleanPl) {
    return writeHiddenChannels([]);
  }
  const current = readHiddenChannels();
  const next = current.filter((r) => r.playlistId !== cleanPl);
  return writeHiddenChannels(next);
}

export function subscribeHiddenChannels(
  callback: (records: HiddenChannelRecord[]) => void
): () => void {
  if (typeof window === 'undefined') return () => {};

  const handleCustom = (event: Event) => {
    const detail = (event as CustomEvent)?.detail;
    callback(Array.isArray(detail?.records) ? detail.records : readHiddenChannels());
  };

  const handleStorage = (event: StorageEvent) => {
    if (event.key === HIDDEN_CHANNELS_STORAGE_KEY) {
      callback(readHiddenChannels());
    }
  };

  window.addEventListener(HIDDEN_CHANNELS_CHANGED_EVENT, handleCustom);
  window.addEventListener('storage', handleStorage);
  return () => {
    window.removeEventListener(HIDDEN_CHANNELS_CHANGED_EVENT, handleCustom);
    window.removeEventListener('storage', handleStorage);
  };
}
