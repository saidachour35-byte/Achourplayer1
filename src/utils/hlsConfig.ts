// Unified HLS & stream configuration helpers
import Hls, { HlsConfig } from 'hls.js';
import { getPlatformUrl } from './platform';
import { isTVOrLowEndDevice } from './tvNavigation';

export function createUnifiedHlsConfig(
  isLive: boolean,
  isPreview: boolean,
  slotCount: number = 1,
  isMultiScreen: boolean = false
): Partial<HlsConfig> {
  const lowMem = isTVOrLowEndDevice();
  const isMulti = isMultiScreen || slotCount >= 2;

  return {
    enableWorker: true,
    lowLatencyMode: false,
    startFragPrefetch: isLive,
    backBufferLength: isMulti ? 6 : (lowMem ? 12 : 30),
    maxBufferLength: isMulti ? 15 : (lowMem ? 20 : 60),
    maxMaxBufferLength: isMulti ? 30 : (lowMem ? 45 : 120),
    maxBufferSize: isMulti
      ? 12 * 1024 * 1024
      : (lowMem ? 48 * 1024 * 1024 : 128 * 1024 * 1024),
    liveSyncDurationCount: 1,
    liveMaxLatencyDurationCount: isMulti ? 10 : Infinity,
    liveDurationInfinity: isLive,
    maxLiveSyncPlaybackRate: 1,
    maxAudioFramesDrift: 1,
    maxBufferHole: 0.5,
    highBufferWatchdogPeriod: isMulti ? 2 : 0,
    maxStarvationDelay: 4,
    nudgeOffset: 0.1,
    nudgeMaxRetry: 3,
    manifestLoadingMaxRetry: 2,
    manifestLoadingRetryDelay: 400,
    manifestLoadingMaxRetryTimeout: 4000,
    levelLoadingMaxRetry: 2,
    levelLoadingRetryDelay: 400,
    levelLoadingMaxRetryTimeout: 4000,
    fragLoadingMaxRetry: 3,
    fragLoadingRetryDelay: 500,
    fragLoadingMaxRetryTimeout: 6000,
    startLevel: isMulti ? 0 : -1,
    capLevelToPlayerSize: isMulti ? true : (lowMem && isPreview),
    testBandwidth: false,
    appendErrorMaxRetry: 4
  };
}

export function isLikelyXtreamLiveUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const u = new URL(trimmed);
    const path = u.pathname || '';
    const lowerPath = path.toLowerCase();
    const segments = path.split('/').filter(Boolean);
    if ((lowerPath.includes('/live/') || lowerPath.includes('/movie/') || lowerPath.includes('/series/')) && segments.length >= 3) {
      return true;
    }
    const q = (u.search || '').toLowerCase();
    if (q.includes('username=') && q.includes('password=')) {
      return true;
    }
    // Classic Xtream short URL format: http(s)://host:port/username/password/12345(.ts|.m3u8)
    if (segments.length === 3 && /^\d+(\.(ts|m3u8))?$/i.test(segments[2])) {
      return true;
    }
  } catch {
    const lower = trimmed.toLowerCase();
    if (lower.includes('/live/') || (lower.includes('username=') && lower.includes('password='))) {
      return true;
    }
  }
  return false;
}

export function isOpenPublicM3uLiveStream(
  rawUrl: string,
  isLive: boolean,
  mediaAny?: any,
  playlistType?: string
): boolean {
  if (!isLive || !rawUrl) return false;
  if (mediaAny?.isStalker || mediaAny?.preserveExtension) return false;
  if (playlistType === 'xtream' || playlistType === 'stalker') return false;
  if (String(mediaAny?.userAgent || '').includes('MAG200') || mediaAny?.headers?.['X-User-Agent']) {
    return false;
  }
  if (isLikelyXtreamLiveUrl(rawUrl)) return false;
  return true;
}

export function resolveUnifiedStreamUrls(
  rawUrl: string,
  isLive: boolean,
  isNativeActive: boolean,
  mediaAny?: any,
  playlistType?: string
) {
  let playUrl = rawUrl || '';
  const preserveExtension = Boolean(
    mediaAny?.preserveExtension ||
    mediaAny?.isStalker ||
    String(mediaAny?.userAgent || '').includes('MAG200') ||
    mediaAny?.headers?.['X-User-Agent']
  );

  if (isLive && playUrl && !preserveExtension) {
    const shouldRewriteTsToM3u8 =
      !isNativeActive ||
      playlistType === 'xtream' ||
      isLikelyXtreamLiveUrl(playUrl);
    if (shouldRewriteTsToM3u8 && playUrl.endsWith('.ts')) {
      playUrl = playUrl.replace(/\.ts$/, '.m3u8');
    }
  }

  let extraParams: Record<string, string> | undefined;
  if (!isNativeActive && preserveExtension && mediaAny) {
    const params: Record<string, string> = {};
    const ua = mediaAny?.userAgent || mediaAny?.http_user_agent || mediaAny?.headers?.['User-Agent'];
    const xua = mediaAny?.headers?.['X-User-Agent'];
    const ref = mediaAny?.referer || mediaAny?.http_referrer || mediaAny?.headers?.['Referer'];
    const cookie = mediaAny?.cookie || mediaAny?.headers?.['Cookie'];
    if (typeof ua === 'string' && ua.trim()) params.ua = ua.trim();
    if (typeof xua === 'string' && xua.trim()) params.xua = xua.trim();
    if (typeof ref === 'string' && ref.trim()) params.referer = ref.trim();
    if (typeof cookie === 'string' && cookie.trim()) params.cookie = cookie.trim();
    if (typeof mediaAny?.stalkerMac === 'string' && mediaAny.stalkerMac.trim()) {
      params.stalker_mac = mediaAny.stalkerMac.trim();
    }
    if (typeof mediaAny?.stalkerPortal === 'string' && mediaAny.stalkerPortal.trim()) {
      params.stalker_portal = mediaAny.stalkerPortal.trim();
    }
    if (Object.keys(params).length > 0) {
      extraParams = params;
    }
  }

  const activeStreamUrl =
    playUrl &&
    (playUrl.startsWith('http://') || playUrl.startsWith('https://')) &&
    !playUrl.includes('/api/proxy/stream')
      ? getPlatformUrl('stream', playUrl, extraParams)
      : playUrl;

  const rawSourceNoQuery = String(playUrl || rawUrl || '')
    .split('?')[0]
    .toLowerCase();
  const isDirectVideoContainer = /\.(mp4|mkv|avi|mov|webm|m4v|flv|wmv|ts)$/i.test(rawSourceNoQuery);
  const isExplicitHls =
    rawSourceNoQuery.includes('.m3u8') ||
    rawSourceNoQuery.includes('smil:') ||
    String(activeStreamUrl || '').toLowerCase().includes('.m3u8');
  const isHls = isLive
    ? isExplicitHls || !/\.(mp4|mkv|avi|mov|webm|m4v|flv)$/i.test(rawSourceNoQuery)
    : isExplicitHls || !isDirectVideoContainer;

  return {
    playUrl,
    activeStreamUrl,
    rawSourceNoQuery,
    isDirectVideoContainer,
    isExplicitHls,
    isHls
  };
}

export function buildUnifiedNativeHeaders(mediaAny: any): Record<string, string> | undefined {
  const customHeaders: Record<string, string> = {};
  if (mediaAny?.headers && typeof mediaAny.headers === 'object') {
    Object.entries(mediaAny.headers).forEach(([k, v]) => {
      if (typeof v === 'string' && v.trim()) customHeaders[k] = v.trim();
    });
  }
  const customUa = mediaAny?.userAgent || mediaAny?.http_user_agent;
  if (typeof customUa === 'string' && customUa.trim()) {
    customHeaders['User-Agent'] = customUa.trim();
  }
  const customRef = mediaAny?.referer || mediaAny?.http_referrer;
  if (typeof customRef === 'string' && customRef.trim()) {
    customHeaders['Referer'] = customRef.trim();
  }
  const customCookie = mediaAny?.cookie;
  if (typeof customCookie === 'string' && customCookie.trim() && !customHeaders['Cookie']) {
    customHeaders['Cookie'] = customCookie.trim();
  }
  return Object.keys(customHeaders).length > 0 ? customHeaders : undefined;
}

export { Hls };
