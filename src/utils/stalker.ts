// Isolated Stalker Portal / Ministra API client for Achour Player
import { Playlist } from '../types';
import { getPlatformUrl, isNativeApp } from './platform';
import { Capacitor, CapacitorHttp } from '@capacitor/core';

export interface StalkerAuthResult {
  ok: boolean;
  token: string;
  profile?: any;
  expDate?: string | null;
  resolvedEndpoint?: string;
  error?: string;
}

export interface StalkerEpgProgram {
  title: string;
  description: string;
  start: Date;
  stop: Date;
  channelId?: string;
}

export interface StalkerCategoryResumeInfo {
  completed?: boolean;
  totalReported?: number;
  perPage?: number;
  startPage?: number;
  expectedPages?: number;
  pageOffset?: number;
  firstPageSignature?: string;
  completedPages?: number[];
  failedPages?: number[];
  useGenreParam?: boolean;
  savedCount?: number;
  emptyConfirmed?: boolean;
}

export interface StalkerCatalogResumeState {
  vod?: {
    completed?: boolean;
    wildcardCompleted?: boolean;
    useGenreParam?: boolean;
    totalReported?: number;
    perPage?: number;
    expectedPages?: number;
    pageOffset?: number;
    firstPageSignature?: string;
    categories?: Record<string, StalkerCategoryResumeInfo>;
    savedCountByCategory?: Record<string, number>;
    seenIds?: string[] | Set<string>;
    completedPages?: number[] | Set<number>;
    failedPages?: number[] | Set<number>;
  };
  series?: {
    completed?: boolean;
    wildcardCompleted?: boolean;
    useGenreParam?: boolean;
    totalReported?: number;
    perPage?: number;
    expectedPages?: number;
    pageOffset?: number;
    firstPageSignature?: string;
    categories?: Record<string, StalkerCategoryResumeInfo>;
    savedCountByCategory?: Record<string, number>;
    seenIds?: string[] | Set<string>;
    completedPages?: number[] | Set<number>;
    failedPages?: number[] | Set<number>;
  };
}

export interface StalkerPageCheckpointEvent {
  mediaType: 'movie' | 'series';
  categoryId: string;
  page?: number;
  totalReported?: number;
  perPage?: number;
  startPage?: number;
  expectedPages?: number;
  pageOffset?: number;
  firstPageSignature?: string;
  categoryCompleted?: boolean;
  emptyConfirmed?: boolean;
  useGenreParam?: boolean;
  wildcardCompleted?: boolean;
  pageFailed?: boolean;
  failedPage?: number;
  pageSaved?: boolean;
}

export interface StalkerCategoryItem {
  category_id: string;
  category_name: string;
  type: 'live' | 'movie' | 'series';
}

export interface StalkerMediaItem {
  stream_id: string;
  name: string;
  stream_icon?: string;
  logo?: string;
  cover?: string;
  url: string;
  category_id: string;
  category_name: string;
  type: 'live' | 'movie' | 'series';
  num?: number;
  orderIndex?: number;
  epg_channel_id?: string;
  tvg_id?: string;
  plot?: string;
  cast?: string;
  director?: string;
  genre?: string;
  rating?: string | number;
  releaseDate?: string;
  duration?: string;
  series_id?: string;
  container_extension?: string;
}

interface TokenCacheEntry {
  token: string;
  expiresAt: number;
  resolvedEndpoint?: string;
  expDate?: string | null;
  profile?: any;
}

export interface StalkerCategoryAudit {
  category_id: string;
  category_name: string;
  status: 'complete' | 'partial' | 'empty_confirmed' | 'failed';
  itemsCount: number;
  failedPages: number[];
}

export interface StalkerCollectionCompleteness {
  isComplete: boolean;
  usedWildcardOnly: boolean;
  totalReported: number;
  extractedCount: number;
  failedCategories: StalkerCategoryAudit[];
  confirmedEmptyCategories: StalkerCategoryAudit[];
  populatedCategoriesCount: number;
}

const TOKEN_TTL_MS = 10 * 60 * 1000;
const tokenCache = new Map<string, TokenCacheEntry>();
const inflightAuthCache = new Map<string, Promise<StalkerAuthResult>>();
const inflightForceAuthCache = new Map<string, Promise<StalkerAuthResult>>();
const nativeEndpointCache = new Map<string, string>();
const nativeSessionCookies = new Map<string, Map<string, string>>();
const inflightCreateLinkCache = new Map<string, Promise<string>>();
const vodListCache = new Map<
  string,
  {
    movies: StalkerMediaItem[];
    hybridSeries: StalkerMediaItem[];
    completeness: StalkerCollectionCompleteness;
    expiresAt: number;
  }
>();
const seriesListCache = new Map<
  string,
  {
    series: StalkerMediaItem[];
    completeness: StalkerCollectionCompleteness;
    expiresAt: number;
  }
>();
const zeroIndexedTypes = new Set<string>();
const zeroIndexProbedTypes = new Set<string>();

export interface StalkerDiagFieldInfo {
  path: string;
  type: string;
  format: string;
}

export interface StalkerDiagCandidateInfo {
  path: string;
  type: string;
  format: string;
  matchedExpiryKey: boolean;
  looksLikeExpiryValue: boolean;
  parseStalkerExpiryResult: string | null;
  verdict: string;
}

export interface StalkerDiagAttemptInfo {
  endpointPath: string;
  transport: 'native_cap' | 'native_fetch' | 'web_proxy';
  httpStatus?: number;
  ok: boolean;
  jsonParsed: boolean;
  nonJsonReason?: string;
  error?: string;
}

export interface StalkerDiagStepResult {
  step: string;
  typeParam: string;
  actionParam: string;
  executed: boolean;
  success: boolean;
  httpStatus?: number;
  error?: string;
  attempts: StalkerDiagAttemptInfo[];
  fields: StalkerDiagFieldInfo[];
  expiryCandidates: StalkerDiagCandidateInfo[];
  extractedExpiry: string | null;
  parseReasonIfEmpty?: string;
}

export interface StalkerPerfSlowRequestSample {
  phase: string;
  mediaType: 'vod' | 'series';
  categoryId: string;
  usedGenreParam: boolean;
  page: string;
  durationMs: number;
  httpStatus?: number;
  ok: boolean;
  transport: 'native_cap' | 'native_fetch' | 'web_proxy';
  retryAttempt: number;
  capFallback?: boolean;
  error?: string;
}

export interface StalkerPerfPhaseMetric {
  phase: string;
  durationMs: number;
  mode: 'parallel' | 'sequential' | 'hybrid';
  requestsCount: number;
  failedRequestsCount: number;
  avgRequestMs: number;
  maxRequestMs: number;
  note?: string;
}

export interface StalkerPerfRequestLogEntry {
  seq: number;
  phase: string;
  mediaType: 'vod' | 'series';
  categoryId: string;
  page: string;
  durationMs: number;
  httpStatus?: number;
  ok: boolean;
  error?: string;
}

export interface StalkerExtractionPerfReport {
  reportVersion: number;
  source: 'real_extraction' | 'cache_hit' | 'manual_probe';
  generatedAt: string;
  platform: 'native' | 'web';
  finalStatus: 'completed' | 'paused' | 'error' | 'aborted' | 'in_progress';
  stopReason?: string;
  timings: {
    totalExtractMs: number;
    authMs: number;
    categoriesMs: number;
    liveMs: number;
    vodSeriesStartDelayMs: number;
    vodSeriesActiveMs: number;
    vodTotalMs: number | null;
    seriesTotalMs: number | null;
    dbPersistenceWaitMs: number;
  };
  pages: {
    requested: number;
    received: number;
    extractedWithItems: number;
    emptyReturnedPages: number;
    failedOrUnrecognizedPages: number;
    succeededPages?: number;
    failedPages?: number;
    pendingPages?: number;
    retryCount?: number;
    lastProcessedPage?: { mediaType: 'vod' | 'series'; categoryId: string; page: number } | null;
    vodRequested: number;
    vodReceived: number;
    vodExtractedWithItems: number;
    seriesRequested: number;
    seriesReceived: number;
    seriesExtractedWithItems: number;
    wildcardRequested: number;
    categoryRequested: number;
    missingOrFailedCategories: Array<{
      mediaType: 'movie' | 'series';
      categoryId: string;
      categoryName: string;
      status: string;
      itemsCount: number;
      failedPages: number[];
    }>;
  };
  counts: {
    moviesExtracted: number;
    hybridSeriesExtracted: number;
    seriesExtracted: number;
    moviesReportedByPortal: number;
    seriesReportedByPortal: number;
  };
  requests: {
    totalHttpRequests: number;
    succeededRequests: number;
    failedRequests: number;
    duplicateRequestsSkipped?: number;
    retriedRequests?: number;
    vodRequests: number;
    seriesRequests: number;
    wildcardRequests: number;
    categoryRequests: number;
    pZeroFallbackRequests: number;
    genreFallbackRequests: number;
    authRetryRequests: number;
    capHttpFallbackCount: number;
    httpStatusCounts: Record<string, number>;
    transportCounts: Record<string, number>;
  };
  latencyMs: {
    min: number;
    avg: number;
    p50: number;
    p95: number;
    max: number;
    sumAllRequestsMs: number;
  };
  concurrency: {
    configuredGlobal: number;
    categoryLimit: number;
    perCategoryPageLimit: number;
    observedPeakHttpConcurrency: number;
    activeWorkers?: number;
    peakWorkers?: number;
    effectiveSpeedupRatio: number;
    executionPattern: 'parallel_shared_pool' | 'sequential_or_low_concurrency' | 'mixed_with_sequential_barriers';
    minAdaptiveGlobal: number;
    finalAdaptiveGlobal: number;
    rateLimit429Count: number;
  };
  duplicationAndWaste: {
    duplicateQueryCount: number;
    topDuplicateQueries: Array<{ signature: string; count: number }>;
    rawVodItemsReceived: number;
    uniqueVodItemsKept: number;
    duplicateVodItemsSkipped: number;
    rawSeriesItemsReceived: number;
    uniqueSeriesItemsKept: number;
    duplicateSeriesItemsSkipped: number;
    phase1WildcardRejectedVod: boolean;
    phase1VodRejectReason: string | null;
    phase1VodWastedRequests: number;
    phase1VodWastedMs: number;
    phase1WildcardRejectedSeries: boolean;
    phase1SeriesRejectReason: string | null;
    phase1SeriesWastedRequests: number;
    phase1SeriesWastedMs: number;
  };
  completeness: {
    vodCategoriesTotal: number;
    vodComplete: boolean;
    vodFailedCategories: number;
    vodEmptyConfirmedCategories: number;
    seriesCategoriesTotal: number;
    seriesComplete: boolean;
    seriesFailedCategories: number;
    seriesEmptyConfirmedCategories: number;
  };
  phases: StalkerPerfPhaseMetric[];
  errors: Array<{ error: string; count: number }>;
  failedRequests: StalkerPerfSlowRequestSample[];
  requestDurations: StalkerPerfRequestLogEntry[];
  bottlenecks: string[];
  slowestRequests: StalkerPerfSlowRequestSample[];
}

export interface StalkerVodSeriesLiveProbeSummary {
  probedAt: string;
  durationMs: number;
  vodCategoriesCount: number;
  seriesCategoriesCount: number;
  vodWildcard?: {
    ok: boolean;
    durationMs: number;
    totalReported: number;
    perPage: number;
    expectedPages: number;
    error?: string;
  };
  seriesWildcard?: {
    ok: boolean;
    durationMs: number;
    totalReported: number;
    perPage: number;
    expectedPages: number;
    error?: string;
  };
  vodFirstCategory?: {
    categoryId: string;
    ok: boolean;
    durationMs: number;
    totalReported: number;
    perPage: number;
    expectedPages: number;
    error?: string;
  };
  seriesFirstCategory?: {
    categoryId: string;
    ok: boolean;
    durationMs: number;
    totalReported: number;
    perPage: number;
    expectedPages: number;
    error?: string;
  };
  errors: string[];
}

export interface StalkerDiagnosticReport {
  reportVersion: number;
  generatedAt: string;
  platform: 'native' | 'web';
  finalAuthOk: boolean;
  finalExtractedExpiry: string | null;
  authError?: string;
  summaryReasons: string[];
  steps: StalkerDiagStepResult[];
  vodSeriesExtraction?: StalkerExtractionPerfReport | null;
  vodSeriesLiveProbe?: StalkerVodSeriesLiveProbeSummary | null;
}

const STALKER_DIAG_STORAGE_KEY = 'achour_stalker_diag_report';
const STALKER_PERF_STORAGE_KEY = 'achour_stalker_perf_report';

const SENSITIVE_KEY_RE = /(?:^|_)(mac|token|random|pass|pwd|password|cookie|auth|sn|serial|device_id|device_id2|uid|signature|sign|key|secret|login|username|user|fname|lname|name|full_name|email|mail|ip|address|pin|metrics|ls|account_number|parent_password|stb_sn|hw_version_2|hash)(?:$|_)/i;
const EXPIRY_OR_DATE_KEY_RE = /(exp|end|valid|date|time|tariff|plan|pack|sub|bill|finish|period|status|block|active|trial|phone|note|info|msg|comment)/i;

const sanitizeEndpointPath = (rawUrl: string): string => {
  try {
    const u = new URL(rawUrl, 'http://localhost');
    return u.pathname || '/';
  } catch {
    const clean = String(rawUrl || '').split('?')[0];
    return clean.replace(/^https?:\/\/[^/]+/i, '') || '/';
  }
};

export const scrubSensitiveText = (
  input: unknown,
  secrets: { mac?: string; token?: string; portalUrl?: string } = {}
): string => {
  let str = String(input ?? '');
  if (!str) return '';
  if (secrets.mac) {
    const escaped = secrets.mac.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    str = str.replace(new RegExp(escaped, 'gi'), '[REDACTED_MAC]');
  }
  if (secrets.token && secrets.token.length >= 4) {
    const escaped = secrets.token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    str = str.replace(new RegExp(escaped, 'g'), '[REDACTED_TOKEN]');
  }
  if (secrets.portalUrl) {
    try {
      const u = new URL(normalizeStalkerPortalUrl(secrets.portalUrl));
      if (u.host) {
        const escapedHost = u.host.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        str = str.replace(new RegExp(escapedHost, 'gi'), '[REDACTED_HOST]');
      }
    } catch {}
  }
  // Scrub any remaining MAC patterns, bearer tokens, URL query params, cookies, or hosts
  str = str.replace(/([0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}/g, '[REDACTED_MAC]');
  str = str.replace(/Bearer\s+[^\s,;]+/gi, 'Bearer [REDACTED_TOKEN]');
  str = str.replace(/(mac|token|password|pwd|cookie|sn|uid|device_id\d*)=([^&\s;]+)/gi, '$1=[REDACTED]');
  str = str.replace(/https?:\/\/[^/\s]+/gi, 'http://[REDACTED_HOST]');
  return str.slice(0, 400);
};

const describeValueFormat = (keyName: string, value: unknown): { format: string; isDateLike: boolean } => {
  if (value === null) return { format: 'null', isDateLike: false };
  if (value === undefined) return { format: 'undefined', isDateLike: false };
  if (Array.isArray(value)) return { format: `array(len=${value.length})`, isDateLike: false };
  if (typeof value === 'object') return { format: `object(keys=${Object.keys(value).length})`, isDateLike: false };
  if (typeof value === 'boolean') return { format: `boolean(${value})`, isDateLike: false };

  const raw = String(value).trim();
  const isPhoneKey = /(?:^|_)phone(?:$|_)/i.test(keyName);

  if (typeof value === 'string' && raw === '') {
    return { format: 'empty_string', isDateLike: false };
  }

  // Check explicit date/timestamp patterns first (even if inside phone/comment/etc.)
  if (/^\d+$/.test(raw)) {
    const n = Number(raw);
    if ((raw.length === 10 || raw.length === 13) && !isPhoneKey) {
      const sec = raw.length === 10 ? n : Math.floor(n / 1000);
      if (sec >= 946684800 && sec <= 4102444800) {
        const iso = new Date(sec * 1000).toISOString().slice(0, 19) + 'Z';
        return { format: `unix_${raw.length === 10 ? 'sec' : 'ms'}(${iso})`, isDateLike: true };
      }
    }
    if (raw.length === 8 && /^(19|20|21)\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$/.test(raw) && !isPhoneKey) {
      return { format: `date_yyyymmdd(${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)})`, isDateLike: true };
    }
    if (raw === '0' || raw === '1') {
      return { format: `number_flag(${raw})`, isDateLike: false };
    }
    if (isPhoneKey) {
      return { format: `[REDACTED_PHONE_DIGITS](len=${raw.length})`, isDateLike: false };
    }
    return { format: `${typeof value}_digits(len=${raw.length})`, isDateLike: false };
  }

  if (/^0{4}-0{2}-0{2}/.test(raw) || /^1970-01-01/.test(raw)) {
    return { format: `placeholder_zero_date(${raw})`, isDateLike: true };
  }
  if (/^\d{4}[./-]\d{1,2}[./-]\d{1,2}(?:[T\s]+\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?$/i.test(raw)) {
    const shape = raw.replace(/\d/g, '0');
    const yearMatch = raw.match(/^(\d{4})/);
    return { format: `date_ymd(${shape}, year=${yearMatch?.[1] || '?'})`, isDateLike: true };
  }
  if (/^\d{1,2}[./-]\d{1,2}[./-]\d{4}(?:\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]m)?)?$/i.test(raw)) {
    const shape = raw.replace(/\d/g, '0');
    const yearMatch = raw.match(/(\d{4})/);
    return { format: `date_dmy_or_mdy(${shape}, year=${yearMatch?.[1] || '?'})`, isDateLike: true };
  }
  if (/[a-zA-Z]{3,}/.test(raw) && /\d{4}/.test(raw) && !Number.isNaN(Date.parse(raw))) {
    const iso = new Date(Date.parse(raw)).toISOString().slice(0, 19) + 'Z';
    const shape = raw.replace(/[A-Za-z]+/g, 'Word').replace(/\d+/g, '0');
    return { format: `natural_date_string("${shape}" -> ${iso})`, isDateLike: true };
  }

  if (isPhoneKey || SENSITIVE_KEY_RE.test(keyName)) {
    return { format: `[REDACTED](len=${raw.length})`, isDateLike: false };
  }

  const lower = raw.toLowerCase();
  if (['unlimited', 'infinite', 'lifetime', 'forever', 'none', 'n/a', 'na', 'null', 'undefined', 'active', 'blocked', 'expired'].includes(lower)) {
    return { format: `keyword("${lower}")`, isDateLike: true };
  }

  if (EXPIRY_OR_DATE_KEY_RE.test(keyName)) {
    // Show only safe shape (digits->0, alpha->a) so no personal strings leak
    const safeShape = raw.slice(0, 48).replace(/[A-Za-z]+/g, 'a').replace(/\d+/g, '0');
    return { format: `string(len=${raw.length}, shape="${safeShape}")`, isDateLike: true };
  }

  return { format: `${typeof value}(len=${raw.length})`, isDateLike: false };
};

const inspectStalkerPayloadForDiag = (
  payload: any,
  options?: { allowAccountInfoPhone?: boolean }
): {
  fields: StalkerDiagFieldInfo[];
  expiryCandidates: StalkerDiagCandidateInfo[];
  extractedExpiry: string | null;
} => {
  const fields: StalkerDiagFieldInfo[] = [];
  const expiryCandidates: StalkerDiagCandidateInfo[] = [];
  const visited = new Set<any>();

  const walk = (node: any, path: string, keyName: string, depth: number) => {
    if (fields.length >= 250 || depth > 6) return;

    if (node === null || node === undefined || typeof node !== 'object') {
      const { format, isDateLike } = describeValueFormat(keyName, node);
      const jsType = node === null ? 'null' : typeof node;
      fields.push({ path: path || '(root)', type: jsType, format });

      const lowerKey = keyName.toLowerCase();
      const matchedExact = STALKER_EXPIRY_KEYS.some((k) => k === lowerKey);
      const matchedPartial = STALKER_EXPIRY_KEYS.some((sk) => lowerKey.includes(sk));
      const isAccountInfoPhonePath = Boolean(options?.allowAccountInfoPhone && (path === 'js.phone'));
      const matchedKey = matchedExact || matchedPartial || isAccountInfoPhonePath;
      const keySuggestsDate = EXPIRY_OR_DATE_KEY_RE.test(keyName);

      if (matchedKey || isDateLike || (keySuggestsDate && node !== null && String(node).trim() !== '')) {
        const looksValid = looksLikeExpiryValue(node);
        const parsedCand = isAccountInfoPhonePath
          ? extractAccountInfoPhoneExpiry(payload)
          : parseStalkerExpiryCandidate(node);
        let verdict = 'ignored_non_expiry';
        if (parsedCand && matchedKey) {
          verdict = 'ACCEPTED';
        } else if (parsedCand && !matchedKey) {
          verdict = 'DATE_VALUE_FOUND_BUT_KEY_NOT_IN_STALKER_EXPIRY_KEYS';
        } else if (matchedKey && !looksValid) {
          verdict = 'REJECTED_BY_looksLikeExpiryValue';
        } else if (matchedKey && !parsedCand) {
          verdict = 'REJECTED_BY_parseStalkerExpiryCandidate';
        } else if (!parsedCand && isDateLike) {
          verdict = 'DATE_LIKE_UNPARSED_OR_PLACEHOLDER';
        }
        expiryCandidates.push({
          path: path || '(root)',
          type: jsType,
          format,
          matchedExpiryKey: matchedKey,
          looksLikeExpiryValue: looksValid,
          parseStalkerExpiryResult: parsedCand,
          verdict
        });
      }
      return;
    }

    if (visited.has(node)) return;
    visited.add(node);

    if (Array.isArray(node)) {
      fields.push({ path: path || '(root)', type: 'array', format: `array(len=${node.length})` });
      const sampleCount = Math.min(node.length, 3);
      for (let i = 0; i < sampleCount; i++) {
        walk(node[i], `${path}[${i}]`, keyName, depth + 1);
      }
      return;
    }

    if (path) {
      fields.push({ path, type: 'object', format: `object(keys=${Object.keys(node).length})` });
    }
    for (const [k, v] of Object.entries(node)) {
      const childPath = path ? `${path}.${k}` : k;
      walk(v, childPath, k, depth + 1);
    }
  };

  if (payload !== null && payload !== undefined) {
    walk(payload, '', '', 0);
  }

  return {
    fields,
    expiryCandidates,
    extractedExpiry:
      extractStalkerExpiryDate(payload) ||
      (options?.allowAccountInfoPhone ? extractAccountInfoPhoneExpiry(payload) : null)
  };
};

interface ActiveAuthDiagCollector {
  secrets: { mac: string; portalUrl: string; token?: string };
  steps: StalkerDiagStepResult[];
  pendingAttemptsByAction: Map<string, StalkerDiagAttemptInfo[]>;
}

const activeAuthDiagCollectors = new Map<string, ActiveAuthDiagCollector>();
let lastStalkerDiagnosticReport: StalkerDiagnosticReport | null = (() => {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(STALKER_DIAG_STORAGE_KEY);
      if (raw) return JSON.parse(raw) as StalkerDiagnosticReport;
    }
  } catch {}
  return null;
})();

const saveStalkerDiagnosticReport = (report: StalkerDiagnosticReport) => {
  const merged: StalkerDiagnosticReport = {
    ...report,
    vodSeriesExtraction:
      report.vodSeriesExtraction !== undefined
        ? report.vodSeriesExtraction
        : lastStalkerDiagnosticReport?.vodSeriesExtraction ?? lastStalkerPerfReport ?? null,
    vodSeriesLiveProbe:
      report.vodSeriesLiveProbe !== undefined
        ? report.vodSeriesLiveProbe
        : lastStalkerDiagnosticReport?.vodSeriesLiveProbe ?? null
  };
  lastStalkerDiagnosticReport = merged;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STALKER_DIAG_STORAGE_KEY, JSON.stringify(merged));
    }
  } catch {}
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('achour_stalker_diag_updated', { detail: merged }));
    }
  } catch {}
};

export const getStalkerDiagnosticReportData = (): StalkerDiagnosticReport | null => lastStalkerDiagnosticReport;

export const getStalkerDiagnosticReport = (): string => {
  if (!lastStalkerDiagnosticReport) {
    return 'No Stalker diagnostic report captured yet. Run extraction or click "تشخيص الآن / Run Check" on a Stalker playlist.';
  }
  try {
    return JSON.stringify(lastStalkerDiagnosticReport, null, 2);
  } catch {
    return 'Failed to serialize diagnostic report';
  }
};

export const clearStalkerDiagnosticReport = (): void => {
  lastStalkerDiagnosticReport = null;
  lastStalkerPerfReport = null;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(STALKER_DIAG_STORAGE_KEY);
      localStorage.removeItem(STALKER_PERF_STORAGE_KEY);
    }
  } catch {}
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('achour_stalker_diag_updated', { detail: null }));
      window.dispatchEvent(new CustomEvent('achour_stalker_perf_updated', { detail: null }));
    }
  } catch {}
};

interface ActiveVodSeriesPerfCollector {
  secrets: { mac: string; portalUrl: string; token?: string };
  startedAtPerf: number;
  activeHttpCount: number;
  observedPeakHttpConcurrency: number;
  totalHttpRequests: number;
  succeededRequests: number;
  failedRequests: number;
  vodRequests: number;
  seriesRequests: number;
  wildcardRequests: number;
  categoryRequests: number;
  pZeroFallbackRequests: number;
  genreFallbackRequests: number;
  authRetryRequests: number;
  capHttpFallbackCount: number;
  rateLimit429Count: number;
  httpStatusCounts: Record<string, number>;
  transportCounts: Record<string, number>;
  durationsMs: number[];
  sumAllRequestsMs: number;
  queryCounts: Map<string, number>;
  phaseRequestCounts: Map<string, { total: number; failed: number; durationsMs: number[] }>;
  errorCounts: Map<string, number>;
  failedSamples: StalkerPerfSlowRequestSample[];
  requestDurations: StalkerPerfRequestLogEntry[];
  slowestRequests: StalkerPerfSlowRequestSample[];
  recordHttp: (sample: {
    phase: string;
    mediaType: 'vod' | 'series';
    categoryId: string;
    usedGenreParam: boolean;
    page: string;
    isWildcard: boolean;
    durationMs: number;
    httpStatus?: number;
    ok: boolean;
    transport: 'native_cap' | 'native_fetch' | 'web_proxy';
    retryAttempt: number;
    capFallback?: boolean;
    error?: string;
  }) => void;
}

const activeVodSeriesPerfCollectors = new Map<string, ActiveVodSeriesPerfCollector>();

let lastStalkerPerfReport: StalkerExtractionPerfReport | null = (() => {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(STALKER_PERF_STORAGE_KEY);
      if (raw) return JSON.parse(raw) as StalkerExtractionPerfReport;
    }
  } catch {}
  return null;
})();

export const saveStalkerExtractionPerfReport = (report: StalkerExtractionPerfReport): void => {
  lastStalkerPerfReport = report;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STALKER_PERF_STORAGE_KEY, JSON.stringify(report));
    }
  } catch {}
  const baseDiag: StalkerDiagnosticReport = lastStalkerDiagnosticReport
    ? { ...lastStalkerDiagnosticReport, vodSeriesExtraction: report }
    : {
        reportVersion: 2,
        generatedAt: report.generatedAt,
        platform: report.platform,
        finalAuthOk: true,
        finalExtractedExpiry: null,
        summaryReasons: [],
        steps: [],
        vodSeriesExtraction: report,
        vodSeriesLiveProbe: null
      };
  saveStalkerDiagnosticReport(baseDiag);
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('achour_stalker_perf_updated', { detail: report }));
    }
  } catch {}
};

export const getStalkerExtractionPerfReportData = (): StalkerExtractionPerfReport | null => lastStalkerPerfReport;

export const getStalkerExtractionPerfReport = (): string => {
  if (!lastStalkerPerfReport) {
    return 'No Stalker extraction performance report recorded yet. Run a Stalker extraction first to capture real portal timing telemetry.';
  }
  try {
    return JSON.stringify(lastStalkerPerfReport, null, 2);
  } catch {
    return 'Failed to serialize Stalker performance report';
  }
};

export const clearStalkerExtractionPerfReport = (): void => {
  lastStalkerPerfReport = null;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(STALKER_PERF_STORAGE_KEY);
    }
  } catch {}
  if (lastStalkerDiagnosticReport) {
    saveStalkerDiagnosticReport({
      ...lastStalkerDiagnosticReport,
      vodSeriesExtraction: null
    });
  }
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('achour_stalker_perf_updated', { detail: null }));
    }
  } catch {}
};

const computeLatencyPercentiles = (durations: number[]): StalkerExtractionPerfReport['latencyMs'] => {
  if (!durations || durations.length === 0) {
    return { min: 0, avg: 0, p50: 0, p95: 0, max: 0, sumAllRequestsMs: 0 };
  }
  const sorted = [...durations].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const pick = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * q))];
  return {
    min: Math.round(sorted[0]),
    avg: Math.round(sum / sorted.length),
    p50: Math.round(pick(0.5)),
    p95: Math.round(pick(0.95)),
    max: Math.round(sorted[sorted.length - 1]),
    sumAllRequestsMs: Math.round(sum)
  };
};

let stalkerExtractionConcurrency = 16;
export const getStalkerExtractionConcurrency = (): number => stalkerExtractionConcurrency;
export const setStalkerExtractionConcurrency = (limit: number): void => {
  const num = Number(limit);
  if (!Number.isFinite(num)) return;
  stalkerExtractionConcurrency = Math.max(1, Math.min(24, Math.floor(num)));
};

const activePauseHandles = new Set<symbol>();
const pauseWaiters = new Set<() => void>();
const pauseListeners = new Set<(paused: boolean) => void>();

export const isStalkerBackgroundPaused = (): boolean => activePauseHandles.size > 0;

export const onStalkerBackgroundPauseChange = (cb: (paused: boolean) => void): (() => void) => {
  pauseListeners.add(cb);
  return () => {
    pauseListeners.delete(cb);
  };
};

export const acquireStalkerBackgroundPause = (reason = 'playback'): (() => void) => {
  const handle = Symbol(reason);
  const wasPaused = activePauseHandles.size > 0;
  activePauseHandles.add(handle);
  if (!wasPaused) {
    for (const cb of Array.from(pauseListeners)) {
      try { cb(true); } catch {}
    }
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    activePauseHandles.delete(handle);
    if (activePauseHandles.size === 0) {
      for (const resolve of Array.from(pauseWaiters)) {
        try { resolve(); } catch {}
      }
      pauseWaiters.clear();
      for (const cb of Array.from(pauseListeners)) {
        try { cb(false); } catch {}
      }
    }
  };
};

export async function waitWhileStalkerPaused(signal?: AbortSignal): Promise<void> {
  while (activePauseHandles.size > 0) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const onResume = () => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener('abort', onAbort);
        resolve();
      };
      const onAbort = () => {
        if (settled) return;
        settled = true;
        pauseWaiters.delete(onResume);
        reject(new DOMException('Aborted', 'AbortError'));
      };
      pauseWaiters.add(onResume);
      signal?.addEventListener('abort', onAbort, { once: true });
      if (activePauseHandles.size === 0) {
        pauseWaiters.delete(onResume);
        onResume();
      }
    });
  }
}

export const STALKER_USER_AGENT =
  'Mozilla/5.0 (QtEmbedded; U; Linux; C) AppleWebKit/533.3 (KHTML, like Gecko) MAG200 stbapp ver: 2 rev: 250 Mobile Safari/533.3';
export const STALKER_X_USER_AGENT = 'Model: MAG250; Link: WiFi';

export const clearStalkerListCache = (portalUrl?: string, macAddress?: string): void => {
  if (!portalUrl && !macAddress) {
    vodListCache.clear();
    seriesListCache.clear();
    inflightCreateLinkCache.clear();
    zeroIndexedTypes.clear();
    zeroIndexProbedTypes.clear();
    return;
  }
  const prefix = portalUrl && macAddress ? `${normalizeStalkerPortalUrl(portalUrl)}|${normalizeStalkerMac(macAddress)}|` : '';
  const rawPrefix = portalUrl && macAddress ? `${portalUrl}|${macAddress}|` : '';
  const normPortal = portalUrl ? normalizeStalkerPortalUrl(portalUrl) : '';
  if (normPortal) {
    for (const k of Array.from(zeroIndexedTypes.values())) {
      if (k.startsWith(`${normPortal}|`)) zeroIndexedTypes.delete(k);
    }
    for (const k of Array.from(zeroIndexProbedTypes.values())) {
      if (k.startsWith(`${normPortal}|`)) zeroIndexProbedTypes.delete(k);
    }
  }
  for (const k of Array.from(vodListCache.keys())) {
    if (!prefix || k.startsWith(prefix) || (rawPrefix && k.startsWith(rawPrefix))) {
      vodListCache.delete(k);
    }
  }
  for (const k of Array.from(seriesListCache.keys())) {
    if (!prefix || k.startsWith(prefix) || (rawPrefix && k.startsWith(rawPrefix))) {
      seriesListCache.delete(k);
    }
  }
};

export const getStalkerPlaybackHeaders = (
  portalUrl: string,
  macAddress: string
): {
  headers: Record<string, string>;
  userAgent: string;
  referer: string;
  cookie: string;
  xUserAgent: string;
} => {
  const cleanPortal = normalizeStalkerPortalUrl(portalUrl);
  const cleanMac = normalizeStalkerMac(macAddress);
  let origin = cleanPortal;
  try {
    origin = new URL(cleanPortal).origin;
  } catch {}
  const sessionKey = `${origin}|${cleanMac}`;
  const cookieParts = [
    `mac=${encodeURIComponent(cleanMac)}`,
    'stb_lang=en',
    'timezone=GMT'
  ];
  const jar = nativeSessionCookies.get(sessionKey);
  if (jar) {
    for (const [ck, cv] of jar.entries()) {
      cookieParts.push(`${ck}=${cv}`);
    }
  }
  const cookie = `${cookieParts.join('; ')};`;
  const referer = `${origin || cleanPortal}/c/`;
  const headers: Record<string, string> = {
    'User-Agent': STALKER_USER_AGENT,
    'X-User-Agent': STALKER_X_USER_AGENT,
    'Referer': referer,
    'Cookie': cookie
  };
  return {
    headers,
    userAgent: STALKER_USER_AGENT,
    referer,
    cookie,
    xUserAgent: STALKER_X_USER_AGENT
  };
};

async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<void>,
  signal?: AbortSignal,
  pauseAware = false
): Promise<void> {
  if (!items || items.length === 0) return;
  let nextIdx = 0;
  const workerCount = Math.max(1, Math.min(concurrency, items.length));
  const runners = Array.from({ length: workerCount }, async () => {
    while (true) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      if (pauseAware) {
        await waitWhileStalkerPaused(signal);
      }
      const idx = nextIdx++;
      if (idx >= items.length) break;
      await worker(items[idx], idx);
    }
  });
  await Promise.all(runners);
}

const deriveStalkerIdentity = (mac: string): { sn: string; deviceId: string } => {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < mac.length; i++) {
    const ch = mac.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  const hexA = h1.toString(16).toUpperCase().padStart(8, '0');
  const hexB = h2.toString(16).toUpperCase().padStart(8, '0');
  const sn = (hexA + hexB).slice(0, 13);
  const deviceId = (hexA + hexB).repeat(4);
  return { sn, deviceId };
};

export const STALKER_URL_PREFIX = 'stalker://';

export const normalizeStalkerPortalUrl = (rawUrl: string): string => {
  let clean = String(rawUrl || '').trim().replace(/\/+$/, '');
  if (!clean) return '';
  if (!/^https?:\/\//i.test(clean)) {
    clean = 'http://' + clean;
  }
  return clean;
};

export const normalizeStalkerMac = (rawMac: string): string => {
  const cleaned = String(rawMac || '').trim().toUpperCase();
  const hexOnly = cleaned.replace(/[^0-9A-F]/g, '');
  if (hexOnly.length === 12) {
    return hexOnly.match(/.{2}/g)!.join(':');
  }
  return cleaned;
};

export const isValidStalkerMac = (rawMac: string): boolean => {
  const normalized = normalizeStalkerMac(rawMac);
  return /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(normalized);
};

export const buildStalkerCandidateEndpoints = (portalUrl: string): string[] => {
  const clean = normalizeStalkerPortalUrl(portalUrl).split('?')[0].replace(/\/+$/, '');
  const candidates: string[] = [];
  const pushUnique = (u: string) => {
    if (u && !candidates.includes(u)) candidates.push(u);
  };
  const cached = nativeEndpointCache.get(clean);
  if (cached) pushUnique(cached);
  if (/\/(load|portal)\.php$/i.test(clean)) {
    pushUnique(clean);
  }
  let origin = '';
  try {
    origin = new URL(clean).origin;
  } catch {}
  const hadTrailingC = /\/c$/i.test(clean);
  const withoutC = clean.replace(/\/c$/i, '');
  if (/\/stalker_portal$/i.test(withoutC)) {
    pushUnique(`${withoutC}/server/load.php`);
    pushUnique(`${withoutC}/portal.php`);
  } else if (hadTrailingC) {
    pushUnique(`${withoutC}/portal.php`);
    pushUnique(`${withoutC}/server/load.php`);
    pushUnique(`${withoutC}/stalker_portal/server/load.php`);
  } else {
    pushUnique(`${withoutC}/server/load.php`);
    pushUnique(`${withoutC}/portal.php`);
    pushUnique(`${withoutC}/stalker_portal/server/load.php`);
  }
  if (origin && origin !== withoutC) {
    pushUnique(`${origin}/portal.php`);
    pushUnique(`${origin}/server/load.php`);
    pushUnique(`${origin}/stalker_portal/server/load.php`);
  }
  return candidates;
};

export const stripStalkerCmdPrefix = (rawCmd: string): string => {
  let cmd = String(rawCmd || '').replace(/\\\//g, '/').trim();
  if (!cmd) return '';
  cmd = cmd.replace(/^(?:(?:ffrt\d*|ffmpeg|ffplay|vlc|auto|solution)\b\s*)+/i, '').trim();
  cmd = cmd.replace(/^["']|["']$/g, '').trim();
  if (/^-[a-z0-9_-]+/i.test(cmd)) {
    const schemeMatch = cmd.match(/\b((?:https?|rtmps?|rtsps?):\/\/\S+)/i);
    if (schemeMatch && schemeMatch[1]) {
      cmd = schemeMatch[1];
    }
  }
  if (/^(?:https?|rtmps?|rtsps?):\/\//i.test(cmd) && /\s+-\S/.test(cmd)) {
    cmd = cmd.split(/\s+/)[0];
  }
  return cmd.replace(/^["']|["']$/g, '').trim();
};

export const encodeStalkerCmd = (
  stalkerType: 'itv' | 'vod' | 'series',
  cmd: string,
  itemId?: string | number,
  seriesEp?: string | number
): string => {
  const payload = {
    t: stalkerType,
    c: String(cmd || ''),
    i: itemId !== undefined && itemId !== null ? String(itemId) : '',
    s: seriesEp !== undefined && seriesEp !== null ? String(seriesEp) : ''
  };
  const json = JSON.stringify(payload);
  return `${STALKER_URL_PREFIX}${encodeURIComponent(json)}`;
};

export const decodeStalkerCmd = (
  rawUrl: string
): { t: 'itv' | 'vod' | 'series'; c: string; i: string; s: string } | null => {
  if (!rawUrl || !rawUrl.startsWith(STALKER_URL_PREFIX)) return null;
  try {
    const encoded = rawUrl.slice(STALKER_URL_PREFIX.length);
    const parsed = JSON.parse(decodeURIComponent(encoded));
    if (parsed && typeof parsed === 'object') {
      return {
        t: parsed.t === 'vod' || parsed.t === 'series' ? parsed.t : 'itv',
        c: String(parsed.c || ''),
        i: String(parsed.i || ''),
        s: String(parsed.s || '')
      };
    }
  } catch {}
  return null;
};

export const isStalkerPlayableRef = (url?: string | null): boolean => {
  if (!url) return false;
  const trimmed = String(url).trim();
  return (
    trimmed.startsWith(STALKER_URL_PREFIX) ||
    /^(?:ffrt\d*|ffmpeg|auto|solution)\s+/i.test(trimmed) ||
    trimmed.startsWith('/media/')
  );
};

export const resolveStalkerLogo = (
  rawLogo: unknown,
  portalUrl: string,
  precomputedOrigin?: string,
  isStalkerPortalPath?: boolean
): string | undefined => {
  if (rawLogo === undefined || rawLogo === null) return undefined;
  const trimmed = String(rawLogo).trim();
  if (!trimmed || trimmed === '0' || trimmed.toLowerCase() === 'null' || trimmed.toLowerCase() === 'undefined') return undefined;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('//')) return `http:${trimmed}`;
  let origin = precomputedOrigin || '';
  if (!origin) {
    try {
      origin = new URL(normalizeStalkerPortalUrl(portalUrl)).origin;
    } catch {}
  }
  if (!origin) return undefined;

  // Relative path starting with slash
  if (trimmed.startsWith('/')) {
    return `${origin}${trimmed}`;
  }

  // Path with directory prefix
  if (/^(?:misc\/logos\/|logos\/|images\/)/i.test(trimmed)) {
    return `${origin}/${trimmed.replace(/^\/+/, '')}`;
  }
  if (/^320\//i.test(trimmed)) {
    return `${origin}/misc/logos/${trimmed}`;
  }

  // If portal URL explicitly includes stalker_portal
  if (isStalkerPortalPath ?? portalUrl.toLowerCase().includes('stalker_portal')) {
    return `${origin}/stalker_portal/misc/logos/320/${trimmed}`;
  }

  // Modern Stalker / XUI.ONE / Xtream UI (e.g. /c): channel logos and movie covers live at /images/<filename>
  return `${origin}/images/${trimmed}`;
};

const isStalkerAuthFailureText = (rawText: string): boolean => {
  const cleaned = String(rawText || '').replace(/^\uFEFF/, '').trim();
  return /^authorization failed\.?$/i.test(cleaned) || /^access denied\.?$/i.test(cleaned);
};

const parseJsonLenient = (rawText: string): any => {
  const cleaned = String(rawText || '').replace(/^\uFEFF/, '').trim();
  if (!cleaned || isStalkerAuthFailureText(cleaned)) {
    return null;
  }
  try {
    return JSON.parse(cleaned);
  } catch {
    // Strip leading PHP Notices/Warnings when response still contains a JSON Stalker envelope
    if (/<!DOCTYPE|<html[\s>]|<title>/i.test(cleaned) && !/"js"\s*:/.test(cleaned)) {
      return null;
    }
    const jsIdx = cleaned.indexOf('{"js"');
    const objStart = jsIdx >= 0 ? jsIdx : cleaned.indexOf('{');
    const arrStart = cleaned.indexOf('[');
    const startIdx = objStart >= 0 && (arrStart < 0 || objStart < arrStart) ? objStart : arrStart;
    if (startIdx >= 0) {
      const endChar = cleaned[startIdx] === '[' ? ']' : '}';
      const endIdx = cleaned.lastIndexOf(endChar);
      if (endIdx > startIdx) {
        try {
          return JSON.parse(cleaned.slice(startIdx, endIdx + 1));
        } catch {}
      }
    }
    return null;
  }
};

const storeNativeResponseCookies = (sessionKey: string, resHeaders: any) => {
  if (!resHeaders || typeof resHeaders !== 'object') return;
  const rawSetCookie = resHeaders['set-cookie'] ?? resHeaders['Set-Cookie'];
  if (!rawSetCookie) return;
  const list = Array.isArray(rawSetCookie) ? rawSetCookie : [String(rawSetCookie)];
  let jar = nativeSessionCookies.get(sessionKey);
  for (const sc of list) {
    const firstPart = String(sc).split(';')[0];
    const eqIdx = firstPart.indexOf('=');
    if (eqIdx > 0) {
      const cName = firstPart.slice(0, eqIdx).trim();
      const cVal = firstPart.slice(eqIdx + 1).trim();
      if (cName && cName !== 'mac' && cName !== 'stb_lang' && cName !== 'timezone' && cVal && cVal !== 'deleted') {
        if (!jar) {
          jar = new Map<string, string>();
          nativeSessionCookies.set(sessionKey, jar);
        }
        jar.set(cName, cVal);
      }
    }
  }
};

async function nativeExecuteRequest(
  targetUrl: string,
  headers: Record<string, string>,
  timeoutMs: number,
  signal?: AbortSignal,
  cookieSessionKey?: string
): Promise<{ status: number; text: string; data?: any; url?: string; transport?: 'native_cap' | 'native_fetch'; capFallbackError?: string }> {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  // CapacitorHttp on Android native executes via OkHttp and preserves Cookie & User-Agent headers
  const hasCapacitorHttp =
    Capacitor.isPluginAvailable('CapacitorHttp') ||
    Boolean((window as any)?.Capacitor?.Plugins?.CapacitorHttp) ||
    Capacitor.isNativePlatform();

  let capFallbackError: string | undefined;

  if (hasCapacitorHttp) {
    try {
      const abortPromise = new Promise<never>((_, reject) => {
        if (signal?.aborted) {
          reject(new DOMException('Aborted', 'AbortError'));
          return;
        }
        signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
      });

      const capRes = await Promise.race([
        CapacitorHttp.request({
          method: 'GET',
          url: targetUrl,
          headers,
          connectTimeout: Math.min(timeoutMs, 30000),
          readTimeout: timeoutMs,
          responseType: 'text'
        }),
        abortPromise
      ]);

      if (cookieSessionKey && capRes.headers) {
        storeNativeResponseCookies(cookieSessionKey, capRes.headers);
      }

      const status = Number(capRes.status) || 200;
      let text = '';
      if (typeof capRes.data === 'string') {
        text = capRes.data;
      } else if (capRes.data !== null && capRes.data !== undefined) {
        text = JSON.stringify(capRes.data);
      }
      return { status, text, data: typeof capRes.data === 'object' ? capRes.data : undefined, url: typeof capRes.url === 'string' ? capRes.url : undefined, transport: 'native_cap' };
    } catch (err: any) {
      if (err?.name === 'AbortError' || signal?.aborted) throw err;
      capFallbackError = err?.message || String(err);
      // If CapacitorHttp threw, fall through to fetch
    }
  }

  // Standard fetch fallback
  const controller = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const res = await fetch(targetUrl, { signal: controller.signal, headers });
    const text = await res.text();
    return { status: res.status, text, url: res.url, transport: 'native_fetch', capFallbackError };
  } catch (fetchErr: any) {
    if (timedOut && !signal?.aborted) {
      const timeoutErr = new Error(
        capFallbackError
          ? `cap=${capFallbackError}; fetch=Request timeout after ${timeoutMs}ms`
          : `Request timeout after ${timeoutMs}ms`
      );
      throw timeoutErr;
    }
    if (capFallbackError && fetchErr && typeof fetchErr === 'object') {
      fetchErr.message = `cap=${capFallbackError}; fetch=${fetchErr.message || String(fetchErr)}`;
    }
    throw fetchErr;
  } finally {
    clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onAbort);
  }
}

export async function stalkerRequest(
  portalUrl: string,
  macAddress: string,
  params: Record<string, string | number | undefined>,
  token?: string,
  signal?: AbortSignal,
  _retriedAuth = false
): Promise<any> {
  const cleanPortal = normalizeStalkerPortalUrl(portalUrl);
  const cleanMac = normalizeStalkerMac(macAddress);
  if (!cleanPortal || !cleanMac) {
    throw new Error('Missing Stalker Portal URL or MAC address');
  }

  const queryParams: Record<string, string> = {};
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null) {
      queryParams[k] = String(v);
    }
  });
  if (!queryParams.JsHttpRequest) {
    queryParams.JsHttpRequest = '1-xml';
  }

  const actionName = String(queryParams.action || 'unknown');
  const typeName = String(queryParams.type || 'unknown');
  const canRetryAuth = !_retriedAuth && actionName !== 'handshake';
  const diagKey = `${cleanPortal}|${cleanMac}`;
  const isDiagTargetAction =
    actionName === 'handshake' || actionName === 'get_profile' || actionName === 'get_main_info';
  const diagCollector = isDiagTargetAction ? activeAuthDiagCollectors.get(diagKey) : undefined;
  const diagStepKey = `${typeName}/${actionName}`;
  const pushDiagAttempt = (attempt: StalkerDiagAttemptInfo) => {
    if (!diagCollector) return;
    const list = diagCollector.pendingAttemptsByAction.get(diagStepKey) || [];
    list.push(attempt);
    diagCollector.pendingAttemptsByAction.set(diagStepKey, list);
  };

  const perfCollector =
    (typeName === 'vod' || typeName === 'series') && actionName === 'get_ordered_list'
      ? activeVodSeriesPerfCollectors.get(diagKey)
      : undefined;
  const reqPerfStart = perfCollector ? (typeof performance !== 'undefined' ? performance.now() : Date.now()) : 0;
  const reqIsWildcard = queryParams.category === '*' && (queryParams.genre === '*' || !queryParams.genre);
  const reqUsesGenre = Boolean(queryParams.genre && queryParams.genre !== '*');
  const reqCatId = reqUsesGenre
    ? `genre:${queryParams.genre}`
    : (queryParams.category || '*');
  const reqPage = String(queryParams.p ?? '');
  const reqPhaseGuess = reqIsWildcard
    ? `phase1_wildcard_${typeName}`
    : (reqPage === '0' || reqPage === '1' ? `probe_or_page1_${typeName}` : `pool_pages_${typeName}`);
  let perfRecordedForCall = false;
  if (perfCollector && !_retriedAuth) {
    perfCollector.activeHttpCount++;
    if (perfCollector.activeHttpCount > perfCollector.observedPeakHttpConcurrency) {
      perfCollector.observedPeakHttpConcurrency = perfCollector.activeHttpCount;
    }
  }
  const finalizePerfCall = (info: {
    httpStatus?: number;
    ok: boolean;
    transport: 'native_cap' | 'native_fetch' | 'web_proxy';
    capFallback?: boolean;
    error?: string;
  }) => {
    if (!perfCollector || perfRecordedForCall) return;
    perfRecordedForCall = true;
    if (!_retriedAuth) {
      perfCollector.activeHttpCount = Math.max(0, perfCollector.activeHttpCount - 1);
    }
    const nowPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const durationMs = Math.max(0, nowPerf - reqPerfStart);
    perfCollector.recordHttp({
      phase: reqPhaseGuess,
      mediaType: typeName as 'vod' | 'series',
      categoryId: reqCatId,
      usedGenreParam: reqUsesGenre,
      page: reqPage,
      isWildcard: reqIsWildcard,
      durationMs,
      httpStatus: info.httpStatus,
      ok: info.ok,
      transport: info.transport,
      retryAttempt: _retriedAuth ? 1 : 0,
      capFallback: info.capFallback,
      error: info.error ? scrubSensitiveText(info.error, { mac: cleanMac, token, portalUrl: cleanPortal }) : undefined
    });
  };

  try {
    if (isNativeApp()) {
      const candidates = buildStalkerCandidateEndpoints(cleanPortal);
      const { sn } = deriveStalkerIdentity(cleanMac);
      const origin = (() => {
        try {
          return new URL(cleanPortal).origin;
        } catch {
          return cleanPortal;
        }
      })();
      const getStatusPriority = (s: number) => {
        if (s === 429) return 5;
        if (s === 512 || s === 403 || s === 401) return 4;
        if (s >= 500 && s !== 502) return 3;
        if (s > 0 && s !== 404 && s !== 502) return 2;
        if (s === 404) return 1;
        return 0;
      };
      let lastStatus = 0;
      let lastTransport: 'native_cap' | 'native_fetch' = 'native_cap';
      let lastCapFallback = false;
      let lastErrText: string | undefined;
      const timeoutMs = queryParams.action === 'get_all_channels' ? 45000 : 16000;
      const cacheEpKey = cleanPortal.split('?')[0].replace(/\/+$/, '');
      const cachedEp = nativeEndpointCache.get(cacheEpKey);
      const cookieSessionKey = `${origin}|${cleanMac}`;

      const buildHeaders = (): Record<string, string> => {
        const pb = getStalkerPlaybackHeaders(cleanPortal, cleanMac);
        const h: Record<string, string> = {
          'User-Agent': pb.userAgent,
          'X-User-Agent': pb.xUserAgent,
          'SN': sn,
          'Cookie': pb.cookie,
          'Referer': pb.referer,
          'Accept': 'application/json, text/javascript, */*; q=0.01'
        };
        if (token) {
          h['Authorization'] = `Bearer ${token}`;
        }
        return h;
      };

      const isDnsHostFailureText = (msg?: string): boolean =>
        Boolean(msg && /unable to resolve host|unknownhost|no address associated|enotfound|eai_again|err_name_not_resolved/i.test(msg));

      const isPagingAction = queryParams.action === 'get_ordered_list';
      const effectiveCandidates = cachedEp && isPagingAction ? [cachedEp] : candidates;

      for (const endpoint of effectiveCandidates) {
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        const qs = new URLSearchParams(queryParams).toString();
        const targetUrl = `${endpoint}${endpoint.includes('?') ? '&' : '?'}${qs}`;
        const epPath = sanitizeEndpointPath(endpoint);

        try {
          const { status, text, data, url: responseUrl, transport, capFallbackError } = await nativeExecuteRequest(targetUrl, buildHeaders(), timeoutMs, signal, cookieSessionKey);
          lastTransport = transport || 'native_cap';
          if (capFallbackError) lastCapFallback = true;
          if ((status === 401 || isStalkerAuthFailureText(text)) && canRetryAuth) {
            pushDiagAttempt({
              endpointPath: epPath,
              transport: transport || 'native_cap',
              httpStatus: status,
              ok: false,
              jsonParsed: false,
              nonJsonReason: isStalkerAuthFailureText(text) ? 'auth_failure_text' : `http_${status}`,
              error: capFallbackError ? scrubSensitiveText(capFallbackError, { mac: cleanMac, token, portalUrl: cleanPortal }) : undefined
            });
            finalizePerfCall({
              httpStatus: status,
              ok: false,
              transport: transport || 'native_cap',
              capFallback: Boolean(capFallbackError),
              error: 'auth_retry'
            });
            const fresh = await authenticateStalkerPortal(cleanPortal, cleanMac, true, signal);
            if (fresh.ok && fresh.token) {
              return stalkerRequest(portalUrl, macAddress, params, fresh.token, signal, true);
            }
          }
          const parsed = (data && typeof data === 'object') ? data : parseJsonLenient(text);
          const isSuccess = status >= 200 && status < 300 && parsed !== null;
          if (diagCollector) {
            let nonJsonReason: string | undefined;
            if (!isSuccess && parsed === null) {
              if (isStalkerAuthFailureText(text)) nonJsonReason = 'auth_failure_text';
              else if (!text || !text.trim()) nonJsonReason = 'empty_body';
              else if (/<!DOCTYPE|<html/i.test(text)) nonJsonReason = 'html_response';
              else nonJsonReason = `unparseable_text(len=${text.length})`;
            }
            pushDiagAttempt({
              endpointPath: epPath,
              transport: transport || 'native_cap',
              httpStatus: status,
              ok: isSuccess,
              jsonParsed: parsed !== null,
              nonJsonReason,
              error: capFallbackError ? scrubSensitiveText(`cap_fallback: ${capFallbackError}`, { mac: cleanMac, token, portalUrl: cleanPortal }) : undefined
            });
          }
          if (isSuccess) {
            const landedUrl = responseUrl || targetUrl;
            const resolvedEndpoint = landedUrl.split('?')[0].replace(/\/+$/, '');
            nativeEndpointCache.set(cacheEpKey, resolvedEndpoint || endpoint);
            finalizePerfCall({
              httpStatus: status,
              ok: true,
              transport: transport || 'native_cap',
              capFallback: Boolean(capFallbackError)
            });
            return parsed;
          }
          if (getStatusPriority(status) > getStatusPriority(lastStatus)) {
            lastStatus = status;
          }
          if (status === 429) {
            break;
          }
          if (cachedEp && endpoint === cachedEp) {
            nativeEndpointCache.delete(cacheEpKey);
          }
        } catch (err: any) {
          if (signal?.aborted) throw err;
          lastErrText = err?.message || String(err);
          const dnsFailed = isDnsHostFailureText(lastErrText);
          if (diagCollector) {
            pushDiagAttempt({
              endpointPath: epPath,
              transport: 'native_cap',
              ok: false,
              jsonParsed: false,
              error: scrubSensitiveText(lastErrText, { mac: cleanMac, token, portalUrl: cleanPortal })
            });
          }
          if (dnsFailed) {
            // Host DNS resolution failed — do not delete cached endpoint path or multiply DNS pressure across 4-5 paths
            break;
          }
          if (cachedEp && endpoint === cachedEp) {
            nativeEndpointCache.delete(cacheEpKey);
          }
        }
      }
      finalizePerfCall({
        httpStatus: lastStatus || undefined,
        ok: false,
        transport: lastTransport,
        capFallback: lastCapFallback,
        error: lastErrText || (lastStatus ? `HTTP ${lastStatus}` : 'native_request_failed')
      });
      const scrubbedErrText = lastErrText
        ? scrubSensitiveText(lastErrText, { mac: cleanMac, token, portalUrl: cleanPortal })
        : '';
      throw new Error(
        lastStatus === 512 || lastStatus === 403
          ? `البوابة رفضت الاتصال أو عنوان MAC غير مُفعّل (HTTP ${lastStatus})`
          : lastStatus === 429
          ? 'تم تجاوز حد الطلبات من البوابة (HTTP 429)'
          : lastStatus
          ? `Failed to connect to Stalker Portal (HTTP ${lastStatus})`
          : scrubbedErrText
          ? `Failed to connect to Stalker Portal (${scrubbedErrText})`
          : 'Failed to connect to Stalker Portal'
      );
    }

    const proxyParams: Record<string, string> = {
      ...queryParams,
      mac: cleanMac
    };
    if (token) {
      proxyParams.token = token;
    }

    const proxyUrl = getPlatformUrl('stalker', cleanPortal, proxyParams);
    const requestTimeoutMs = queryParams.action === 'get_all_channels' ? 48000 : 18000;
    const controller = new AbortController();
    let timedOut = false;
    const timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, requestTimeoutMs);
    const onAbort = () => controller.abort();
    signal?.addEventListener('abort', onAbort, { once: true });

    try {
      const res = await fetch(proxyUrl, {
        signal: controller.signal,
        headers: {
          Accept: 'application/json, text/plain, */*'
        }
      });
      const text = await res.text();
      const parsed = parseJsonLenient(text);
      if (diagCollector) {
        let nonJsonReason: string | undefined;
        if (parsed === null) {
          if (isStalkerAuthFailureText(text)) nonJsonReason = 'auth_failure_text';
          else if (!text || !text.trim()) nonJsonReason = 'empty_body';
          else if (/<!DOCTYPE|<html/i.test(text)) nonJsonReason = 'html_response';
          else nonJsonReason = `unparseable_text(len=${text.length})`;
        }
        pushDiagAttempt({
          endpointPath: sanitizeEndpointPath(proxyUrl),
          transport: 'web_proxy',
          httpStatus: res.status,
          ok: res.ok && parsed !== null,
          jsonParsed: parsed !== null,
          nonJsonReason,
          error: !res.ok && parsed?.error
            ? scrubSensitiveText(parsed.error, { mac: cleanMac, token, portalUrl: cleanPortal })
            : undefined
        });
      }
      if ((res.status === 401 || isStalkerAuthFailureText(text) || parsed?.error === 'Authorization failed.') && canRetryAuth) {
        finalizePerfCall({
          httpStatus: res.status,
          ok: false,
          transport: 'web_proxy',
          error: 'auth_retry'
        });
        const fresh = await authenticateStalkerPortal(cleanPortal, cleanMac, true, signal);
        if (fresh.ok && fresh.token) {
          return stalkerRequest(portalUrl, macAddress, params, fresh.token, signal, true);
        }
      }
      if (!res.ok) {
        finalizePerfCall({
          httpStatus: res.status,
          ok: false,
          transport: 'web_proxy',
          error: parsed?.error || parsed?.message || `HTTP ${res.status}`
        });
        throw new Error(parsed?.error || parsed?.message || `HTTP ${res.status}`);
      }
      if (parsed === null) {
        finalizePerfCall({
          httpStatus: res.status,
          ok: false,
          transport: 'web_proxy',
          error: 'Invalid JSON response from Stalker Portal'
        });
        throw new Error('Invalid JSON response from Stalker Portal');
      }
      finalizePerfCall({
        httpStatus: res.status,
        ok: true,
        transport: 'web_proxy'
      });
      return parsed;
    } catch (err: any) {
      if (timedOut && !signal?.aborted) {
        const timeoutErr = new Error(`Request timeout after ${requestTimeoutMs}ms`);
        if (diagCollector) {
          pushDiagAttempt({
            endpointPath: sanitizeEndpointPath(proxyUrl),
            transport: 'web_proxy',
            httpStatus: 504,
            ok: false,
            jsonParsed: false,
            error: timeoutErr.message
          });
        }
        finalizePerfCall({
          httpStatus: 504,
          ok: false,
          transport: 'web_proxy',
          error: timeoutErr.message
        });
        throw timeoutErr;
      }
      if (signal?.aborted || err?.name === 'AbortError') {
        finalizePerfCall({
          ok: false,
          transport: 'web_proxy',
          error: 'aborted'
        });
        throw err;
      }
      if (diagCollector) {
        const alreadyLogged = (diagCollector.pendingAttemptsByAction.get(diagStepKey) || []).some(
          (a) => a.httpStatus !== undefined
        );
        if (!alreadyLogged) {
          pushDiagAttempt({
            endpointPath: sanitizeEndpointPath(proxyUrl),
            transport: 'web_proxy',
            ok: false,
            jsonParsed: false,
            error: scrubSensitiveText(err?.message || String(err), { mac: cleanMac, token, portalUrl: cleanPortal })
          });
        }
      }
      finalizePerfCall({
        ok: false,
        transport: 'web_proxy',
        error: err?.message || String(err)
      });
      throw err;
    } finally {
      clearTimeout(timeoutId);
      signal?.removeEventListener('abort', onAbort);
    }
  } finally {
    if (perfCollector && !perfRecordedForCall) {
      finalizePerfCall({
        ok: false,
        transport: isNativeApp() ? 'native_cap' : 'web_proxy',
        error: signal?.aborted ? 'aborted' : 'terminated'
      });
    }
  }
}

const MIN_VALID_EXPIRY_YEAR = 2000;
const MAX_VALID_EXPIRY_YEAR = 2100;
const MIN_VALID_UNIX_SEC = 946684800; // 2000-01-01T00:00:00Z
const MAX_VALID_UNIX_SEC = 4102444800; // 2100-01-01T00:00:00Z
const HAS_MONTH_NAME_RE = /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/i;
const PHONE_TEXT_OR_PARENS_RE = /^\s*\+|[()]|\b(?:tel|phone|fax|mobile|mob|whatsapp|call|support|ext|vip)\b/i;

export const parseStalkerExpiryCandidate = (raw: unknown): string | null => {
  if (raw === null || raw === undefined || typeof raw === 'boolean' || typeof raw === 'object') {
    return null;
  }
  const str = String(raw).trim();
  if (!str) return null;
  const lower = str.toLowerCase();
  if (
    lower === '0' ||
    lower === 'null' ||
    lower === 'undefined' ||
    lower === 'none' ||
    lower === 'n/a' ||
    lower === 'unlimited' ||
    lower === 'infinite' ||
    lower === 'lifetime' ||
    lower === 'forever' ||
    lower === '0000-00-00' ||
    lower === '0000-00-00 00:00:00' ||
    lower === '1970-01-01' ||
    lower === '1970-01-01 00:00:00' ||
    str.startsWith('+')
  ) {
    return null;
  }

  // Pure integer UNIX timestamp (rejects short/arbitrary integers & phone numbers)
  if (/^\d+$/.test(str)) {
    const num = Number(str);
    if (!Number.isFinite(num)) return null;
    if (str.length === 10 && num >= MIN_VALID_UNIX_SEC && num <= MAX_VALID_UNIX_SEC) {
      return str;
    }
    if (str.length === 13 && num >= MIN_VALID_UNIX_SEC * 1000 && num <= MAX_VALID_UNIX_SEC * 1000) {
      return str;
    }
    return null;
  }

  // European DD.MM.YYYY / DD/MM/YYYY / DD-MM-YYYY (with optional HH:mm[:ss])
  const dmyMatch = str.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    const hh = dmyMatch[4] ? Number(dmyMatch[4]) : 0;
    const mm = dmyMatch[5] ? Number(dmyMatch[5]) : 0;
    const ss = dmyMatch[6] ? Number(dmyMatch[6]) : 0;
    if (
      year >= MIN_VALID_EXPIRY_YEAR &&
      year <= MAX_VALID_EXPIRY_YEAR &&
      month >= 1 &&
      month <= 12 &&
      day >= 1 &&
      day <= 31
    ) {
      const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
      const d = new Date(iso);
      if (!Number.isNaN(d.getTime()) && d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day) {
        return iso;
      }
    }
    return null;
  }

  // ISO / SQL YYYY-MM-DD / YYYY/MM/DD
  const ymdMatch = str.match(/^(\d{4})[./-](\d{1,2})[./-](\d{1,2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})?)?$/);
  if (ymdMatch) {
    const year = Number(ymdMatch[1]);
    const month = Number(ymdMatch[2]);
    const day = Number(ymdMatch[3]);
    if (
      year >= MIN_VALID_EXPIRY_YEAR &&
      year <= MAX_VALID_EXPIRY_YEAR &&
      month >= 1 &&
      month <= 12 &&
      day >= 1 &&
      day <= 31
    ) {
      const normalized = str.includes('T') ? str : str.replace(/[./]/g, '-').replace(' ', 'T');
      const d = new Date(normalized);
      if (!Number.isNaN(d.getTime())) {
        return str;
      }
    }
    return null;
  }

  // Natural date strings (e.g. "March 25, 2027", "25 Mar 2027") - require a recognized month name + 4-digit year so arbitrary text + year (e.g. "Call 2026") fails
  if (
    /[a-zA-Z]/.test(str) &&
    !PHONE_TEXT_OR_PARENS_RE.test(str) &&
    (HAS_MONTH_NAME_RE.test(str) || /\b(?:GMT|UTC)\b/i.test(str)) &&
    /\d{4}/.test(str)
  ) {
    const parsedMs = Date.parse(str);
    if (!Number.isNaN(parsedMs)) {
      const y = new Date(parsedMs).getUTCFullYear();
      if (y >= MIN_VALID_EXPIRY_YEAR && y <= MAX_VALID_EXPIRY_YEAR) {
        return str;
      }
    }
  }

  return null;
};

export const extractAccountInfoPhoneExpiry = (accData: any): string | null => {
  if (!accData || typeof accData !== 'object') return null;
  const jsObj = accData.js && typeof accData.js === 'object' ? accData.js : null;
  if (!jsObj || !Object.prototype.hasOwnProperty.call(jsObj, 'phone')) return null;

  const rawPhone = jsObj.phone;
  if (rawPhone === null || rawPhone === undefined || typeof rawPhone === 'boolean' || typeof rawPhone === 'object') {
    return null;
  }

  const str = String(rawPhone).trim();
  if (!str) return null;

  // Reject standard phone numbers: '+' prefixes, parentheses, telephone labels, or unpunctuated numeric-only phone strings
  if (PHONE_TEXT_OR_PARENS_RE.test(str) || /^\d+$/.test(str)) {
    return null;
  }

  if (!looksLikeExpiryValue(str)) return null;
  return parseStalkerExpiryCandidate(str);
};
const STALKER_EXPIRY_KEYS = [
  'end_date',
  'exp_date',
  'expire_date',
  'expire_billing_date',
  'tariff_expired_date',
  'account_expire_date',
  'subscription_end_date',
  'valid_until',
  'expires',
  'expire',
  'end',
  'date_end',
  'expire_at',
  'expires_at',
  'valid_to',
  'validity',
  'end_subscription',
  'subscription_expires',
  'tariff_end_date',
  'package_end',
  'end_tariff',
  'billing_end',
  'account_expires',
  'stb_expire',
  'mac_expire',
  'tariff_expired',
  'expire_billing',
  'end_billing',
  'finish_date',
  'expired',
  'expiry',
  'expiry_date',
  'subscription_end',
  'end_period',
  'period_end',
  'tariff_end',
  'tariff_expire',
  'account_expire',
  'user_expire',
  'service_expire',
  'sub_expire',
  'end_date_s'
] as const;

const looksLikeExpiryValue = (value: unknown): boolean => {
  const str = String(value ?? '').trim();
  return str.length > 0 &&
    str.toLowerCase() !== 'null' &&
    str.toLowerCase() !== 'undefined' &&
    !str.startsWith('0000') &&
    str !== '0';
};

export const extractStalkerExpiryDate = (payload: any): string | null => {
  if (!payload) return null;

  const visited = new Set<any>();

  const scanRecursive = (obj: any, depth = 0): string | null => {
    if (!obj || typeof obj !== 'object' || depth > 8 || visited.has(obj)) {
      return null;
    }
    visited.add(obj);

    if (Array.isArray(obj)) {
      for (const item of obj) {
        const found = scanRecursive(item, depth + 1);
        if (found) return found;
      }
      return null;
    }

    for (const key of STALKER_EXPIRY_KEYS) {
      if (Object.prototype.hasOwnProperty.call(obj, key)) {
        const value = obj[key];
        if (looksLikeExpiryValue(value)) {
          const candidate = parseStalkerExpiryCandidate(value);
          if (candidate) return candidate;
        }
      }
    }

    for (const [k, v] of Object.entries(obj)) {
      if (v && typeof v === 'object' && !visited.has(v)) {
        const found = scanRecursive(v, depth + 1);
        if (found) return found;
      } else if (typeof v === 'string' || typeof v === 'number') {
        const lowerKey = k.toLowerCase();
        if (STALKER_EXPIRY_KEYS.some(sk => lowerKey.includes(sk))) {
          if (looksLikeExpiryValue(v)) {
            const candidate = parseStalkerExpiryCandidate(v);
            if (candidate) return candidate;
          }
        }
      }
    }

    return null;
  };

  return scanRecursive(payload);
};

export function getLatestCachedStalkerToken(portalUrl: string, macAddress: string): string {
  const cleanPortal = normalizeStalkerPortalUrl(portalUrl);
  const cleanMac = normalizeStalkerMac(macAddress);
  const cached = tokenCache.get(`${cleanPortal}|${cleanMac}`);
  return cached && cached.expiresAt > Date.now() ? cached.token : '';
}

export async function authenticateStalkerPortal(
  portalUrl: string,
  macAddress: string,
  forceRefresh = false,
  signal?: AbortSignal
): Promise<StalkerAuthResult> {
  const cleanPortal = normalizeStalkerPortalUrl(portalUrl);
  const cleanMac = normalizeStalkerMac(macAddress);

  if (!cleanPortal) {
    return { ok: false, token: '', error: 'يرجى إدخال رابط بوابة Stalker' };
  }
  if (!isValidStalkerMac(cleanMac)) {
    return { ok: false, token: '', error: 'صيغة عنوان MAC غير صالحة (المتوقع 00:1A:79:XX:XX:XX)' };
  }

  const cacheKey = `${cleanPortal}|${cleanMac}`;
  const cached = tokenCache.get(cacheKey);
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
    return {
      ok: true,
      token: cached.token,
      resolvedEndpoint: cached.resolvedEndpoint,
      expDate: cached.expDate ?? null,
      profile: cached.profile ?? null
    };
  }

  if (forceRefresh) {
    const existingForce = inflightForceAuthCache.get(cacheKey);
    if (existingForce) {
      return existingForce;
    }
  } else {
    const existingInflight = inflightAuthCache.get(cacheKey);
    if (existingInflight) {
      return existingInflight;
    }
  }

  let runAuth: Promise<StalkerAuthResult> | undefined = undefined;
  runAuth = (async (): Promise<StalkerAuthResult> => {
    const diagCollector: ActiveAuthDiagCollector = {
      secrets: { mac: cleanMac, portalUrl: cleanPortal },
      steps: [],
      pendingAttemptsByAction: new Map()
    };
    activeAuthDiagCollectors.set(cacheKey, diagCollector);

    const recordDiagStep = (
      typeParam: string,
      actionParam: string,
      payload: any,
      errorMsg: string | undefined,
      executed: boolean
    ): string | null => {
      const stepKey = `${typeParam}/${actionParam}`;
      const attempts = diagCollector.pendingAttemptsByAction.get(stepKey) || [];
      diagCollector.pendingAttemptsByAction.delete(stepKey);
      const lastAttempt = attempts[attempts.length - 1];
      const httpStatus = attempts.find((a) => a.ok)?.httpStatus ?? lastAttempt?.httpStatus;

      if (!executed) {
        diagCollector.steps.push({
          step: stepKey,
          typeParam,
          actionParam,
          executed: false,
          success: false,
          attempts: [],
          fields: [],
          expiryCandidates: [],
          extractedExpiry: null,
          parseReasonIfEmpty: 'skipped_because_earlier_step_extracted_expiry'
        });
        return null;
      }

      const inspected = payload !== null && payload !== undefined
        ? inspectStalkerPayloadForDiag(payload, {
            allowAccountInfoPhone: typeParam === 'account_info' && actionParam === 'get_main_info'
          })
        : { fields: [], expiryCandidates: [], extractedExpiry: null };

      let parseReasonIfEmpty: string | undefined;
      if (!inspected.extractedExpiry) {
        if (errorMsg) {
          parseReasonIfEmpty = `request_failed: ${errorMsg}`;
        } else if (payload === null || payload === undefined) {
          parseReasonIfEmpty = 'response_payload_null_or_unparseable';
        } else if (inspected.expiryCandidates.length === 0) {
          parseReasonIfEmpty = 'no_expiry_or_date_like_fields_found_in_response';
        } else {
          const verdicts = Array.from(new Set(inspected.expiryCandidates.map((c) => `${c.path}:${c.verdict}`)));
          parseReasonIfEmpty = verdicts.join('; ');
        }
      }

      diagCollector.steps.push({
        step: stepKey,
        typeParam,
        actionParam,
        executed: true,
        success: !errorMsg && payload !== null && payload !== undefined,
        httpStatus,
        error: errorMsg ? scrubSensitiveText(errorMsg, diagCollector.secrets) : undefined,
        attempts,
        fields: inspected.fields,
        expiryCandidates: inspected.expiryCandidates,
        extractedExpiry: inspected.extractedExpiry,
        parseReasonIfEmpty
      });
      return inspected.extractedExpiry;
    };

    const finalizeAndPersistDiag = (finalAuthOk: boolean, finalExp: string | null, authError?: string) => {
      if (activeAuthDiagCollectors.get(cacheKey) === diagCollector) {
        activeAuthDiagCollectors.delete(cacheKey);
      }
      const summaryReasons: string[] = [];
      for (const st of diagCollector.steps) {
        if (!st.executed) continue;
        if (!st.success) {
          summaryReasons.push(`${st.step} FAILED (HTTP ${st.httpStatus ?? 'N/A'}): ${st.error || 'unknown error'}`);
        } else if (st.extractedExpiry) {
          summaryReasons.push(`${st.step} extracted expiry (${st.extractedExpiry})`);
        } else if (st.expiryCandidates.length > 0) {
          const unaccepted = st.expiryCandidates.map((c) => `${c.path} [${c.format}] -> ${c.verdict}`);
          summaryReasons.push(`${st.step} OK but expiry not extracted: ${unaccepted.join(', ')}`);
        } else {
          summaryReasons.push(`${st.step} OK (HTTP ${st.httpStatus ?? 200}, ${st.fields.length} fields) -> no expiry/date field present`);
        }
      }
      saveStalkerDiagnosticReport({
        reportVersion: 1,
        generatedAt: new Date().toISOString(),
        platform: isNativeApp() ? 'native' : 'web',
        finalAuthOk,
        finalExtractedExpiry: finalExp,
        authError: authError ? scrubSensitiveText(authError, diagCollector.secrets) : undefined,
        summaryReasons,
        steps: diagCollector.steps
      });
    };

    try {
      let handshakeData: any = null;
      let handshakeErr: string | undefined;
      try {
        handshakeData = await stalkerRequest(
          cleanPortal,
          cleanMac,
          { type: 'stb', action: 'handshake', token: '', prehash: '0' },
          undefined,
          signal
        );
      } catch (err: any) {
        if (err?.name === 'AbortError' || signal?.aborted) throw err;
        handshakeErr = err?.message || String(err);
        recordDiagStep('stb', 'handshake', null, handshakeErr, true);
        throw err;
      }

      const token = handshakeData?.js?.token ? String(handshakeData.js.token).trim() : '';
      if (token) diagCollector.secrets.token = token;
      recordDiagStep('stb', 'handshake', handshakeData, handshakeErr, true);

      if (!token) {
        const msg = 'فشلت المصادقة مع البوابة أو عنوان MAC مرفوض';
        finalizeAndPersistDiag(false, null, msg);
        return {
          ok: false,
          token: '',
          error: msg
        };
      }

      const { sn, deviceId } = deriveStalkerIdentity(cleanMac);
      const randomVal = handshakeData?.js?.random ? String(handshakeData.js.random) : '';
      const metricsStr = JSON.stringify({
        mac: cleanMac,
        sn,
        model: 'MAG250',
        type: 'STB',
        uid: deviceId,
        random: randomVal
      });

      let profileErr: string | undefined;
      const profileData = await stalkerRequest(
        cleanPortal,
        cleanMac,
        {
          type: 'stb',
          action: 'get_profile',
          hd: '1',
          ver: 'ImageDescription: 0.2.18-r23-250; ImageDate: Wed Aug 29 10:49:53 EEST 2018; PORTAL version: 5.5.0; API Version: JS API version: 343; STB API version: 146; Player Engine version: 0x58c',
          num_banks: '2',
          sn,
          stb_type: 'MAG250',
          client_type: 'STB',
          image_version: '218',
          video_out: 'hdmi',
          device_id: deviceId,
          device_id2: deviceId,
          auth_second_step: '0',
          hw_version: '1.7-BD-00',
          not_valid_token: '0',
          metrics: metricsStr,
          timestamp: String(Math.floor(Date.now() / 1000))
        },
        token,
        signal
      ).catch((err: any) => {
        if (err?.name === 'AbortError' || signal?.aborted) throw err;
        profileErr = err?.message || String(err);
        return null;
      });
      recordDiagStep('stb', 'get_profile', profileData, profileErr, true);

      const profileJs = profileData?.js;
      // Note: In Stalker/Ministra (xpcom.common.js), status === 0 is ACTIVE, status === 1 is BLOCKED/CUT OFF.
      const isExplicitlyBlocked =
        profileJs &&
        typeof profileJs === 'object' &&
        (
          profileJs.blocked === 1 ||
          profileJs.blocked === '1' ||
          profileJs.blocked === true ||
          ((profileJs.status === 1 || profileJs.status === '1') &&
            profileJs.blocked !== 0 &&
            profileJs.blocked !== '0' &&
            profileJs.blocked !== false)
        );
      if (isExplicitlyBlocked) {
        const blockMsg = String(profileJs?.block_msg || 'الحساب محظور أو غير مصرح له على هذه البوابة');
        finalizeAndPersistDiag(false, null, blockMsg);
        return {
          ok: false,
          token: '',
          error: blockMsg
        };
      }

      // Extract genuine expiry date strictly (original auth/fallback sequence)
      let expDate: string | null =
        extractStalkerExpiryDate(profileJs) ||
        extractStalkerExpiryDate(profileData) ||
        extractStalkerExpiryDate(handshakeData?.js) ||
        extractStalkerExpiryDate(handshakeData);

      if (!expDate) {
        let accErr: string | undefined;
        let accData: any = null;
        try {
          accData = await stalkerRequest(
            cleanPortal,
            cleanMac,
            { type: 'account_info', action: 'get_main_info' },
            token,
            signal
          );
          expDate =
            extractStalkerExpiryDate(accData?.js) ||
            extractStalkerExpiryDate(accData) ||
            extractAccountInfoPhoneExpiry(accData);
        } catch (err: any) {
          if (err?.name === 'AbortError' || signal?.aborted) throw err;
          accErr = err?.message || String(err);
        }
        recordDiagStep('account_info', 'get_main_info', accData, accErr, true);
      } else {
        recordDiagStep('account_info', 'get_main_info', null, undefined, false);
      }

      if (!expDate) {
        let stbMainErr: string | undefined;
        let stbMainData: any = null;
        try {
          stbMainData = await stalkerRequest(
            cleanPortal,
            cleanMac,
            { type: 'stb', action: 'get_main_info' },
            token,
            signal
          );
          expDate = extractStalkerExpiryDate(stbMainData?.js) || extractStalkerExpiryDate(stbMainData);
        } catch (err: any) {
          if (err?.name === 'AbortError' || signal?.aborted) throw err;
          stbMainErr = err?.message || String(err);
        }
        recordDiagStep('stb', 'get_main_info', stbMainData, stbMainErr, true);
      } else {
        recordDiagStep('stb', 'get_main_info', null, undefined, false);
      }

      finalizeAndPersistDiag(true, expDate || null);

      tokenCache.set(cacheKey, {
        token,
        expiresAt: Date.now() + TOKEN_TTL_MS,
        expDate: expDate || null,
        profile: profileJs || null
      });

      return {
        ok: true,
        token,
        profile: profileJs || null,
        expDate: expDate || null
      };
    } catch (err: any) {
      if (err?.name === 'AbortError' || signal?.aborted) throw err;
      const errMsg = err?.message || 'تعذر الاتصال ببوابة Stalker';
      finalizeAndPersistDiag(false, null, errMsg);
      return {
        ok: false,
        token: '',
        error: errMsg
      };
    } finally {
      if (activeAuthDiagCollectors.get(cacheKey) === diagCollector) {
        activeAuthDiagCollectors.delete(cacheKey);
      }
      if (inflightAuthCache.get(cacheKey) === runAuth) {
        inflightAuthCache.delete(cacheKey);
      }
      if (inflightForceAuthCache.get(cacheKey) === runAuth) {
        inflightForceAuthCache.delete(cacheKey);
      }
    }
  })();

  if (forceRefresh) {
    inflightForceAuthCache.set(cacheKey, runAuth);
  } else {
    inflightAuthCache.set(cacheKey, runAuth);
  }
  return runAuth;
}

export async function runStalkerExpiryDiagnostic(
  portalUrl: string,
  macAddress: string,
  signal?: AbortSignal
): Promise<StalkerDiagnosticReport> {
  const probeStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const auth = await authenticateStalkerPortal(portalUrl, macAddress, true, signal);
  const cleanPortal = normalizeStalkerPortalUrl(portalUrl);
  const cleanMac = normalizeStalkerMac(macAddress);
  let liveProbe: StalkerVodSeriesLiveProbeSummary | null = null;

  if (auth.ok && auth.token) {
    const errors: string[] = [];
    const probePage = async (reqType: 'vod' | 'series', categoryId: string) => {
      const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
      try {
        const res = await stalkerRequest(
          cleanPortal,
          cleanMac,
          {
            type: reqType,
            action: 'get_ordered_list',
            movie_id: '0',
            season_id: '0',
            episode_id: '0',
            category: categoryId,
            genre: '*',
            sortby: 'added',
            fav: '0',
            hd: '0',
            not_ended: '0',
            p: '1'
          },
          auth.token,
          signal
        );
        const dt = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0);
        const parsed = extractStalkerList(res);
        const perPage = Math.max(1, parsed.maxPageItems || parsed.items.length || 14);
        const totalReported = parsed.hasTotalItems ? parsed.rawTotalItems : parsed.items.length;
        const expectedPages = totalReported > 0 ? Math.ceil(totalReported / perPage) : 0;
        if (!parsed.recognizedEnvelope) {
          const msg = `${reqType}(cat=${categoryId}): Unrecognized envelope (${dt}ms)`;
          errors.push(msg);
          return { ok: false, durationMs: dt, totalReported: 0, perPage, expectedPages: 0, error: msg };
        }
        return { ok: true, durationMs: dt, totalReported, perPage, expectedPages };
      } catch (err: any) {
        if (err?.name === 'AbortError' || signal?.aborted) throw err;
        const dt = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0);
        const errMsg = scrubSensitiveText(err?.message || String(err), { mac: cleanMac, token: auth.token, portalUrl: cleanPortal });
        errors.push(`${reqType}(cat=${categoryId}): ${errMsg}`);
        return { ok: false, durationMs: dt, totalReported: 0, perPage: 14, expectedPages: 0, error: errMsg };
      }
    };

    try {
      const [vodCats, seriesCats, vodWc, seriesWc] = await Promise.all([
        fetchStalkerVodCategories(cleanPortal, cleanMac, auth.token, signal).catch((e: any) => {
          errors.push(`vod_categories: ${scrubSensitiveText(e?.message || String(e), { mac: cleanMac, token: auth.token, portalUrl: cleanPortal })}`);
          return [] as StalkerCategoryItem[];
        }),
        fetchStalkerSeriesCategories(cleanPortal, cleanMac, auth.token, signal).catch((e: any) => {
          errors.push(`series_categories: ${scrubSensitiveText(e?.message || String(e), { mac: cleanMac, token: auth.token, portalUrl: cleanPortal })}`);
          return [] as StalkerCategoryItem[];
        }),
        probePage('vod', '*'),
        probePage('series', '*')
      ]);

      const [vodFirstCat, seriesFirstCat] = await Promise.all([
        vodCats.length > 0 ? probePage('vod', vodCats[0].category_id).then((r) => ({ categoryId: vodCats[0].category_id, ...r })) : Promise.resolve(undefined),
        seriesCats.length > 0 ? probePage('series', seriesCats[0].category_id).then((r) => ({ categoryId: seriesCats[0].category_id, ...r })) : Promise.resolve(undefined)
      ]);

      liveProbe = {
        probedAt: new Date().toISOString(),
        durationMs: Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - probeStart),
        vodCategoriesCount: vodCats.length,
        seriesCategoriesCount: seriesCats.length,
        vodWildcard: vodWc,
        seriesWildcard: seriesWc,
        vodFirstCategory: vodFirstCat,
        seriesFirstCategory: seriesFirstCat,
        errors
      };
    } catch (err: any) {
      if (err?.name === 'AbortError' || signal?.aborted) throw err;
    }
  }

  const saved = getStalkerDiagnosticReportData();
  if (saved) {
    if (liveProbe) {
      const updated: StalkerDiagnosticReport = {
        ...saved,
        vodSeriesLiveProbe: liveProbe
      };
      saveStalkerDiagnosticReport(updated);
      return updated;
    }
    return saved;
  }
  return {
    reportVersion: 2,
    generatedAt: new Date().toISOString(),
    platform: isNativeApp() ? 'native' : 'web',
    finalAuthOk: false,
    finalExtractedExpiry: null,
    authError: 'No diagnostic report generated',
    summaryReasons: ['Diagnostic did not produce output'],
    steps: [],
    vodSeriesExtraction: lastStalkerPerfReport ?? null,
    vodSeriesLiveProbe: liveProbe
  };
}

export async function ensureStalkerToken(
  portalUrl: string,
  macAddress: string,
  signal?: AbortSignal
): Promise<string> {
  const auth = await authenticateStalkerPortal(portalUrl, macAddress, false, signal);
  if (!auth.ok || !auth.token) {
    throw new Error(auth.error || 'Stalker authentication failed');
  }
  return auth.token;
}

const toStalkerObjectArray = (val: any): any[] => {
  if (Array.isArray(val)) {
    return val.filter((v) => v && typeof v === 'object');
  }
  if (val && typeof val === 'object') {
    return Object.values(val).filter((v) => v && typeof v === 'object' && !Array.isArray(v));
  }
  return [];
};

export interface StalkerExtractedListResult {
  items: any[];
  totalItems: number;
  rawTotalItems: number;
  hasTotalItems: boolean;
  maxPageItems: number;
  hasMaxPageItems: boolean;
  recognizedEnvelope: boolean;
}

export const extractStalkerList = (res: any): StalkerExtractedListResult => {
  const js =
    res?.js !== undefined
      ? res.js
      : res?.data !== undefined
        ? res.data
        : Array.isArray(res) || res?.channels !== undefined || res?.items !== undefined || res?.list !== undefined
          ? res
          : undefined;
  if (js === undefined || js === null || js === false || js === true) {
    return {
      items: [],
      totalItems: 0,
      rawTotalItems: 0,
      hasTotalItems: false,
      maxPageItems: 14,
      hasMaxPageItems: false,
      recognizedEnvelope: false
    };
  }
  if (Array.isArray(js)) {
    const items = toStalkerObjectArray(js);
    return {
      items,
      totalItems: items.length,
      rawTotalItems: items.length,
      hasTotalItems: false,
      maxPageItems: items.length || 14,
      hasMaxPageItems: false,
      recognizedEnvelope: true
    };
  }
  if (typeof js === 'object') {
    const candidateCollection =
      js.data !== undefined
        ? js.data
        : js.items !== undefined
          ? js.items
          : js.channels !== undefined
            ? js.channels
            : js.list !== undefined
              ? js.list
              : undefined;
    if (candidateCollection !== undefined) {
      const items = toStalkerObjectArray(candidateCollection);
      const rawTotalVal = js.total_items ?? js.total;
      const parsedTotal = rawTotalVal !== undefined && rawTotalVal !== null && rawTotalVal !== '' ? Number(rawTotalVal) : NaN;
      const hasTotalItems = Number.isFinite(parsedTotal) && parsedTotal >= 0;
      const rawTotalItems = hasTotalItems ? Math.floor(parsedTotal) : 0;

      const rawMaxPage = js.max_page_items;
      const parsedMaxPage = rawMaxPage !== undefined && rawMaxPage !== null && rawMaxPage !== '' ? Number(rawMaxPage) : NaN;
      const hasMaxPageItems = Number.isFinite(parsedMaxPage) && parsedMaxPage > 0;
      const maxPageItems = hasMaxPageItems ? Math.floor(parsedMaxPage) : (items.length || 14);

      return {
        items,
        totalItems: hasTotalItems && rawTotalItems > 0 ? rawTotalItems : items.length,
        rawTotalItems,
        hasTotalItems,
        maxPageItems,
        hasMaxPageItems,
        recognizedEnvelope: true
      };
    }
    // PHP associative object directly keyed by stream ID / index
    const directItems = toStalkerObjectArray(js);
    if (directItems.length > 0 && (directItems[0]?.id !== undefined || directItems[0]?.name !== undefined || directItems[0]?.title !== undefined)) {
      return {
        items: directItems,
        totalItems: directItems.length,
        rawTotalItems: directItems.length,
        hasTotalItems: false,
        maxPageItems: directItems.length || 14,
        hasMaxPageItems: false,
        recognizedEnvelope: true
      };
    }
  }
  return {
    items: [],
    totalItems: 0,
    rawTotalItems: 0,
    hasTotalItems: false,
    maxPageItems: 14,
    hasMaxPageItems: false,
    recognizedEnvelope: false
  };
};

const extractStalkerCategoriesList = (
  res: any,
  type: 'live' | 'movie' | 'series'
): StalkerCategoryItem[] => {
  const js = res?.js;
  const raw = Array.isArray(js)
    ? js
    : Array.isArray(js?.data)
      ? js.data
      : js?.data && typeof js.data === 'object'
        ? Object.values(js.data)
        : js && typeof js === 'object'
          ? Object.values(js)
          : [];
  const seen = new Set<string>();
  const result: StalkerCategoryItem[] = [];
  for (const cat of raw) {
    if (!cat || typeof cat !== 'object' || Array.isArray(cat)) continue;
    const cid = String(cat.id ?? cat.category_id ?? cat.genre_id ?? '').trim();
    const cname = String(cat.title ?? cat.name ?? cat.category_name ?? '').trim();
    if (!cid || cid === '*' || cid.toLowerCase() === 'all') continue;
    if (seen.has(cid)) continue;
    seen.add(cid);
    result.push({ category_id: cid, category_name: cname || `Category ${cid}`, type });
  }
  return result;
};

export interface PaginatedStalkerResult {
  ok: boolean;
  envelopeValid: boolean;
  items: any[];
  rawItemsCount: number;
  totalReported: number;
  hasReliableTotal: boolean;
  perPage: number;
  expectedPages: number;
  completedPagesCount: number;
  failedPageNumbers: number[];
  abortedEarly: boolean;
}

interface FetchPaginatedOptions {
  concurrencyLimit?: number;
  pauseAware?: boolean;
  onPage?: (items: any[], page: number, totalItems: number) => Promise<void> | void;
}

async function fetchPaginatedStalkerListDetailed(
  portalUrl: string,
  macAddress: string,
  token: string,
  baseParams: Record<string, string>,
  signal?: AbortSignal,
  options: FetchPaginatedOptions = {}
): Promise<PaginatedStalkerResult> {
  const pauseAware = Boolean(options.pauseAware);
  const onPage = options.onPage;
  const configuredConc = options.concurrencyLimit ?? getStalkerExtractionConcurrency();
  const effectiveConcurrency = Math.max(1, Math.min(24, Math.floor(configuredConc)));
  const indexKey = `${normalizeStalkerPortalUrl(portalUrl)}|${baseParams.type || 'all'}`;

  if (pauseAware) {
    await waitWhileStalkerPaused(signal);
  }

  const startPageNum = zeroIndexedTypes.has(indexKey) ? 0 : 1;

  let firstRes: any;
  try {
    firstRes = await stalkerRequest(
      portalUrl,
      macAddress,
      { ...baseParams, p: String(startPageNum) },
      token,
      signal
    );
  } catch (err: any) {
    if (err?.name === 'AbortError' || signal?.aborted) throw err;
    return {
      ok: false,
      envelopeValid: false,
      items: [],
      rawItemsCount: 0,
      totalReported: 0,
      hasReliableTotal: false,
      perPage: 14,
      expectedPages: 0,
      completedPagesCount: 0,
      failedPageNumbers: [startPageNum],
      abortedEarly: false
    };
  }

  const pageSig = (items: any[]) =>
    items.map((i) => `${i?.id ?? i?.video_id ?? ''}|${i?.name ?? i?.title ?? ''}`).join('||');

  let firstParsed = extractStalkerList(firstRes);
  let actualStartPage = startPageNum;
  let preFetchedLogicalPage2: any[] | null = null;

  const shouldProbeZeroIndex =
    startPageNum === 1 &&
    (firstParsed.items.length === 0
      ? (firstParsed.rawTotalItems > 0 || !zeroIndexProbedTypes.has(indexKey) || !firstParsed.recognizedEnvelope)
      : (!zeroIndexProbedTypes.has(indexKey) && (firstParsed.rawTotalItems > firstParsed.items.length || !firstParsed.hasTotalItems)));

  if (shouldProbeZeroIndex) {
    zeroIndexProbedTypes.add(indexKey);
    if (pauseAware) await waitWhileStalkerPaused(signal);
    const zeroRes = await stalkerRequest(
      portalUrl,
      macAddress,
      { ...baseParams, p: '0' },
      token,
      signal
    ).catch((err: any) => {
      if (err?.name === 'AbortError' || signal?.aborted) throw err;
      return null;
    });
    const zeroParsed = zeroRes ? extractStalkerList(zeroRes) : null;
    if (zeroParsed && zeroParsed.items.length > 0) {
      if (firstParsed.items.length === 0 || pageSig(zeroParsed.items) !== pageSig(firstParsed.items)) {
        if (firstParsed.items.length > 0) {
          preFetchedLogicalPage2 = firstParsed.items;
        }
        zeroIndexedTypes.add(indexKey);
        firstRes = zeroRes;
        firstParsed = zeroParsed;
        actualStartPage = 0;
      }
    } else if (firstParsed.items.length === 0 && !firstParsed.recognizedEnvelope && zeroParsed && zeroParsed.recognizedEnvelope) {
      firstParsed = zeroParsed;
    }
  }

  if (firstParsed.items.length === 0) {
    if (!firstParsed.recognizedEnvelope) {
      return {
        ok: false,
        envelopeValid: false,
        items: [],
        rawItemsCount: 0,
        totalReported: 0,
        hasReliableTotal: false,
        perPage: 14,
        expectedPages: 0,
        completedPagesCount: 0,
        failedPageNumbers: [actualStartPage],
        abortedEarly: false
      };
    }
    if (firstParsed.rawTotalItems > 0) {
      // Server claimed items exist yet returned empty data on first page; retry once
      await new Promise((r) => setTimeout(r, 300));
      if (pauseAware) await waitWhileStalkerPaused(signal);
      const retryRes = await stalkerRequest(
        portalUrl,
        macAddress,
        { ...baseParams, p: String(actualStartPage) },
        token,
        signal
      ).catch(() => null);
      const retryParsed = retryRes ? extractStalkerList(retryRes) : null;
      if (retryParsed && retryParsed.items.length > 0) {
        firstParsed = retryParsed;
      } else {
        return {
          ok: false,
          envelopeValid: true,
          items: [],
          rawItemsCount: 0,
          totalReported: firstParsed.rawTotalItems,
          hasReliableTotal: true,
          perPage: firstParsed.maxPageItems || 14,
          expectedPages: 1,
          completedPagesCount: 0,
          failedPageNumbers: [actualStartPage],
          abortedEarly: false
        };
      }
    } else {
      return {
        ok: true,
        envelopeValid: true,
        items: [],
        rawItemsCount: 0,
        totalReported: 0,
        hasReliableTotal: firstParsed.hasTotalItems,
        perPage: firstParsed.maxPageItems || 14,
        expectedPages: 1,
        completedPagesCount: 1,
        failedPageNumbers: [],
        abortedEarly: false
      };
    }
  }

  const firstCount = firstParsed.items.length;
  const explicitMaxPage = firstParsed.hasMaxPageItems ? firstParsed.maxPageItems : 0;
  const hasReliableTotal = firstParsed.hasTotalItems && firstParsed.rawTotalItems > 0;
  const totalReported = hasReliableTotal ? firstParsed.rawTotalItems : firstCount;

  // Never artificially inflate perPage (no 500/2000 assumptions).
  // Use the smaller of firstCount and max_page_items so we never skip unrequested pages.
  const perPage =
    explicitMaxPage > 0 && firstCount > 0
      ? Math.min(firstCount, explicitMaxPage)
      : Math.max(1, firstCount || explicitMaxPage || 14);

  const expectedPages = hasReliableTotal
    ? Math.max(1, Math.ceil(totalReported / perPage))
    : 1;
  const minExpectedPagesFromFirstCount = hasReliableTotal && firstCount > 0
    ? Math.max(1, Math.ceil(totalReported / firstCount))
    : expectedPages;

  const allItems: any[] = [...firstParsed.items];
  if (onPage) {
    await onPage(firstParsed.items, 1, totalReported);
  }

  const shouldProbeUnknownTotal =
    !hasReliableTotal &&
    firstCount > 0 &&
    (explicitMaxPage === 0 || firstCount >= explicitMaxPage);

  if (expectedPages <= 1 && !shouldProbeUnknownTotal && !preFetchedLogicalPage2) {
    return {
      ok: true,
      envelopeValid: true,
      items: allItems,
      rawItemsCount: allItems.length,
      totalReported,
      hasReliableTotal,
      perPage,
      expectedPages: 1,
      completedPagesCount: 1,
      failedPageNumbers: [],
      abortedEarly: false
    };
  }

  const firstSignature = pageSig(firstParsed.items);
  const pageOffset = actualStartPage === 0 ? -1 : 0;

  let nextPageToDispatch = preFetchedLogicalPage2 ? 3 : 2;
  let nextPageToEmit = 2;
  let abortAllRemaining = false;
  let duplicateFirstPagesOnHead = 0;
  let cooldownUntil = 0;
  let completedPagesCount = preFetchedLogicalPage2 ? 2 : 1;
  const failedPages = new Set<number>();

  const completedPages = new Map<number, any[]>();
  if (preFetchedLogicalPage2) {
    completedPages.set(2, preFetchedLogicalPage2);
  }
  const pendingEmitItems: any[] = [];
  let highestEmittedPage = 1;
  let lastEmitTs = Date.now();
  let emitQueue: Promise<void> = Promise.resolve();

  const enqueueOnPage = (items: any[], pageNum: number) => {
    if (!onPage || items.length === 0) return;
    const chunk = items;
    emitQueue = emitQueue.then(() => onPage(chunk, pageNum, totalReported));
  };

  const flushEmitBuffer = (force = false) => {
    while (completedPages.has(nextPageToEmit)) {
      const pageItems = completedPages.get(nextPageToEmit)!;
      completedPages.delete(nextPageToEmit);
      if (pageItems.length > 0) {
        allItems.push(...pageItems);
        pendingEmitItems.push(...pageItems);
      }
      highestEmittedPage = nextPageToEmit;
      nextPageToEmit++;
    }

    if (completedPages.size >= 160) {
      const readyPages = Array.from(completedPages.keys()).sort((a, b) => a - b);
      for (const rp of readyPages) {
        const pageItems = completedPages.get(rp)!;
        completedPages.delete(rp);
        if (pageItems.length > 0) {
          allItems.push(...pageItems);
          pendingEmitItems.push(...pageItems);
        }
        if (rp > highestEmittedPage) highestEmittedPage = rp;
      }
      while (nextPageToEmit <= highestEmittedPage && !completedPages.has(nextPageToEmit)) {
        nextPageToEmit++;
      }
    }

    const now = Date.now();
    if (
      pendingEmitItems.length > 0 &&
      (force || pendingEmitItems.length >= 280 || now - lastEmitTs >= 350)
    ) {
      const batch = pendingEmitItems.splice(0, pendingEmitItems.length);
      lastEmitTs = now;
      enqueueOnPage(batch, highestEmittedPage);
    }
  };

  const fetchSinglePage = async (
    p: number,
    maxAttempts = 4
  ): Promise<{ ok: boolean; items: any[]; envelopeValid: boolean }> => {
    const apiPage = String(p + pageOffset);
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      if (pauseAware) {
        await waitWhileStalkerPaused(signal);
      }

      const waitCooldown = cooldownUntil - Date.now();
      if (waitCooldown > 0) {
        await new Promise((r) => setTimeout(r, Math.min(waitCooldown, 2500)));
      }

      try {
        const res = await stalkerRequest(
          portalUrl,
          macAddress,
          { ...baseParams, p: apiPage },
          token,
          signal
        );
        const parsed = extractStalkerList(res);
        if (!parsed.recognizedEnvelope) {
          throw new Error('Unrecognized Stalker list response envelope');
        }
        // If server reported total_items covering this page, empty is transient -> retry
        if (parsed.items.length === 0 && hasReliableTotal && p < minExpectedPagesFromFirstCount && attempt < maxAttempts - 1) {
          await new Promise((r) => setTimeout(r, 250 + attempt * 200));
          continue;
        }
        return { ok: true, items: parsed.items, envelopeValid: true };
      } catch (err: any) {
        if (err?.name === 'AbortError' || signal?.aborted) throw err;
        const msg = String(err?.message || '');
        if (msg.includes('429') || msg.includes('503') || msg.includes('502') || msg.includes('حد الطلبات')) {
          const backoffMs = Math.min(3500, 350 * Math.pow(2, attempt) + Math.floor(Math.random() * 200));
          cooldownUntil = Math.max(cooldownUntil, Date.now() + backoffMs);
        }
        if (attempt < maxAttempts - 1) {
          const delayMs = 240 * Math.pow(2, attempt) + Math.floor(Math.random() * 160);
          await new Promise((r) => setTimeout(r, delayMs));
        }
      }
    }
    return { ok: false, items: [], envelopeValid: false };
  };

  if (hasReliableTotal) {
    let trailingEmptyAfterMin = 0;
    const workerCount = Math.max(1, Math.min(effectiveConcurrency, expectedPages - 1));
    const workers = Array.from({ length: workerCount }, async (_, workerIdx) => {
      if (workerIdx > 0) {
        await new Promise((r) => setTimeout(r, Math.min(180, workerIdx * 10)));
      }
      while (true) {
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        if (abortAllRemaining) break;
        if (pauseAware) {
          await waitWhileStalkerPaused(signal);
        }
        const p = nextPageToDispatch++;
        if (p > expectedPages) break;

        const res = await fetchSinglePage(p, 4);
        if (abortAllRemaining) break;

        if (!res.ok) {
          failedPages.add(p);
          completedPages.set(p, []);
          flushEmitBuffer(false);
          continue;
        }

        if (res.items.length === 0 && p > minExpectedPagesFromFirstCount) {
          trailingEmptyAfterMin++;
          completedPagesCount++;
          completedPages.set(p, []);
          flushEmitBuffer(false);
          if (trailingEmptyAfterMin >= 2) {
            abortAllRemaining = true;
            break;
          }
          continue;
        }

        if (res.items.length === 0 && p < minExpectedPagesFromFirstCount) {
          // Unexpected empty page inside reported range
          failedPages.add(p);
          completedPages.set(p, []);
          flushEmitBuffer(false);
          continue;
        }

        trailingEmptyAfterMin = 0;
        if (p <= 4 && res.items.length > 0 && pageSig(res.items) === firstSignature) {
          duplicateFirstPagesOnHead++;
          if (duplicateFirstPagesOnHead >= 3) {
            abortAllRemaining = true;
            break;
          }
        }

        completedPagesCount++;
        completedPages.set(p, res.items);
        flushEmitBuffer(false);
      }
    });

    await Promise.all(workers);

    // Gentle low-concurrency recovery pass for any failed pages before finalizing
    if (failedPages.size > 0 && !abortAllRemaining) {
      const toRetry = Array.from(failedPages).sort((a, b) => a - b);
      await runWithConcurrency(
        toRetry,
        Math.min(2, effectiveConcurrency),
        async (p) => {
          await new Promise((r) => setTimeout(r, 350));
          const retried = await fetchSinglePage(p, 3);
          if (retried.ok && (retried.items.length > 0 || p >= minExpectedPagesFromFirstCount)) {
            failedPages.delete(p);
            completedPagesCount++;
            if (retried.items.length > 0) {
              completedPages.set(p, retried.items);
            }
          }
        },
        signal,
        pauseAware
      );
    }
  } else {
    // Portal omitted total_items: probe forward in bounded windows until empty/duplicate end
    let probePage = 2;
    const windowSize = Math.max(1, Math.min(effectiveConcurrency, 6));
    while (!abortAllRemaining) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      if (pauseAware) {
        await waitWhileStalkerPaused(signal);
      }
      const batchPages = Array.from({ length: windowSize }, (_, i) => probePage + i);
      probePage += windowSize;

      const results = await Promise.all(
        batchPages.map(async (p) => ({ p, res: await fetchSinglePage(p, 3) }))
      );
      results.sort((a, b) => a.p - b.p);

      let reachedEnd = false;
      for (const { p, res } of results) {
        if (!res.ok) {
          failedPages.add(p);
          continue;
        }
        if (res.items.length === 0) {
          reachedEnd = true;
          break;
        }
        if (p <= 4 && pageSig(res.items) === firstSignature) {
          duplicateFirstPagesOnHead++;
          if (duplicateFirstPagesOnHead >= 3) {
            abortAllRemaining = true;
            reachedEnd = true;
            break;
          }
        }
        completedPagesCount++;
        completedPages.set(p, res.items);
      }
      flushEmitBuffer(false);
      if (reachedEnd || failedPages.size >= windowSize) break;
    }
  }

  if (completedPages.size > 0) {
    const remainingKeys = Array.from(completedPages.keys()).sort((a, b) => a - b);
    for (const rp of remainingKeys) {
      const pageItems = completedPages.get(rp)!;
      completedPages.delete(rp);
      if (pageItems.length > 0) {
        allItems.push(...pageItems);
        pendingEmitItems.push(...pageItems);
      }
      if (rp > highestEmittedPage) highestEmittedPage = rp;
    }
  }
  flushEmitBuffer(true);
  await emitQueue;

  return {
    ok: failedPages.size === 0,
    envelopeValid: true,
    items: allItems,
    rawItemsCount: allItems.length,
    totalReported,
    hasReliableTotal,
    perPage,
    expectedPages,
    completedPagesCount,
    failedPageNumbers: Array.from(failedPages).sort((a, b) => a - b),
    abortedEarly: abortAllRemaining && duplicateFirstPagesOnHead >= 3
  };
}

async function fetchPaginatedStalkerList(
  portalUrl: string,
  macAddress: string,
  token: string,
  baseParams: Record<string, string>,
  onPage?: (items: any[], page: number, totalItems: number) => Promise<void> | void,
  signal?: AbortSignal,
  concurrencyLimit?: number,
  pauseAware = false
): Promise<any[]> {
  const result = await fetchPaginatedStalkerListDetailed(portalUrl, macAddress, token, baseParams, signal, {
    concurrencyLimit,
    pauseAware,
    onPage
  });
  return result.items;
}

export async function fetchStalkerLiveCategories(
  portalUrl: string,
  macAddress: string,
  token: string,
  signal?: AbortSignal
): Promise<StalkerCategoryItem[]> {
  const res = await stalkerRequest(
    portalUrl,
    macAddress,
    { type: 'itv', action: 'get_genres' },
    token,
    signal
  );
  return extractStalkerCategoriesList(res, 'live');
}

export async function fetchStalkerVodCategories(
  portalUrl: string,
  macAddress: string,
  token: string,
  signal?: AbortSignal
): Promise<StalkerCategoryItem[]> {
  const res = await stalkerRequest(
    portalUrl,
    macAddress,
    { type: 'vod', action: 'get_categories' },
    token,
    signal
  );
  return extractStalkerCategoriesList(res, 'movie');
}

export async function fetchStalkerSeriesCategories(
  portalUrl: string,
  macAddress: string,
  token: string,
  signal?: AbortSignal
): Promise<StalkerCategoryItem[]> {
  const res = await stalkerRequest(
    portalUrl,
    macAddress,
    { type: 'series', action: 'get_categories' },
    token,
    signal
  ).catch(() => null);
  return extractStalkerCategoriesList(res, 'series');
}

export function mapStalkerLiveChannel(
  ch: any,
  idx: number,
  portalUrl: string,
  catMap: Map<string, string>,
  fallbackCategoryId?: string
): StalkerMediaItem {
  const sid = String(ch.id ?? ch.ch_id ?? `itv_${idx}`).trim();
  const rawCid = ch.tv_genre_id ?? ch.category_id ?? ch.genre_id;
  const rawCidStr = rawCid !== undefined && rawCid !== null ? String(rawCid).trim() : '';
  const cid =
    rawCidStr && (rawCidStr !== '0' || catMap.has('0'))
      ? rawCidStr
      : (fallbackCategoryId || 'uncategorized');
  const cname = catMap.get(cid) || String(ch.genre_name || ch.category_name || '').trim();
  const cmdStr = String(
    ch.cmd ||
    ch.url ||
    (Array.isArray(ch.cmds) && ch.cmds[0] ? (ch.cmds[0].url || ch.cmds[0].cmd) : '') ||
    ''
  ).trim();
  const rawLogo =
    ch.logo ??
    ch.stream_icon ??
    ch.logo_320 ??
    ch.logo_url ??
    ch.icon ??
    ch.tvg_logo ??
    ch.channel_icon ??
    ch.channel_logo ??
    ch.pic ??
    ch.screenshot_uri ??
    ch.poster ??
    ch.cover ??
    ch.image;
  const logo = resolveStalkerLogo(rawLogo, portalUrl);
  const pickEpgId = (...vals: unknown[]): string | undefined => {
    for (const v of vals) {
      if (v === undefined || v === null) continue;
      const s = String(v).trim();
      if (s && s !== '0' && s.toLowerCase() !== 'null' && s.toLowerCase() !== 'undefined') {
        return s;
      }
    }
    return undefined;
  };
  const epgId = pickEpgId(ch.epg_channel_id, ch.xmltv_id, ch.epg_id, ch.xmltv, ch.ch_id, ch.id);
  const tvgId = pickEpgId(ch.tvg_id, ch.xmltv_id, ch.epg_id, epgId);

  let origin = '';
  try {
    origin = new URL(normalizeStalkerPortalUrl(portalUrl)).origin;
  } catch {}
  const stalkerHeaders = {
    'User-Agent': STALKER_USER_AGENT,
    'X-User-Agent': STALKER_X_USER_AGENT,
    'Referer': `${origin || portalUrl}/c/`
  };

  return {
    stream_id: sid,
    name: String(ch.name || ch.title || `Channel ${idx + 1}`).trim(),
    logo,
    stream_icon: logo,
    cover: logo,
    url: encodeStalkerCmd('itv', cmdStr, sid),
    category_id: cid,
    category_name: cname,
    type: 'live',
    num: ch.number ? Number(ch.number) || (idx + 1) : (idx + 1),
    orderIndex: idx,
    epg_channel_id: epgId,
    tvg_id: tvgId,
    isStalker: true,
    preserveExtension: true,
    headers: stalkerHeaders,
    userAgent: stalkerHeaders['User-Agent'],
    referer: stalkerHeaders['Referer']
  } as any;
}

const STALKER_EPG_CACHE_TTL_MS = 5 * 60 * 1000;
const STALKER_EPG_EMPTY_TTL_MS = 45 * 1000;
const STALKER_EPG_MAX_CACHE_ENTRIES = 250;
const stalkerChannelEpgCache = new Map<
  string,
  { programs: StalkerEpgProgram[]; fetchedAt: number; ttlMs: number }
>();
const inflightStalkerChannelEpg = new Map<string, Promise<StalkerEpgProgram[]>>();

export const clearStalkerEpgCache = (portalUrl?: string, macAddress?: string): void => {
  if (!portalUrl && !macAddress) {
    stalkerChannelEpgCache.clear();
    return;
  }
  const prefix = portalUrl && macAddress
    ? `${normalizeStalkerPortalUrl(portalUrl)}|${normalizeStalkerMac(macAddress)}|`
    : '';
  for (const key of Array.from(stalkerChannelEpgCache.keys())) {
    if (!prefix || key.startsWith(prefix)) {
      stalkerChannelEpgCache.delete(key);
    }
  }
};

const extractStalkerChannelEpgCandidateIds = (channel: any): string[] => {
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (val: unknown) => {
    if (val === undefined || val === null) return;
    const s = String(val).trim();
    if (!s || s === '0' || s === 'uncategorized' || s.toLowerCase() === 'null' || seen.has(s)) return;
    seen.add(s);
    out.push(s);
  };
  const decoded = channel?.url ? decodeStalkerCmd(String(channel.url)) : null;
  // Portal internal Stalker channel ID comes first for get_short_epg?ch_id=...
  push(decoded?.i);
  push(channel?.stream_id);
  push(channel?.ch_id);
  push(channel?.epg_channel_id);
  push(channel?.tvg_id);
  return out;
};

const parseStalkerEpgDate = (tsVal: any, strVal: any): Date | null => {
  if (tsVal !== undefined && tsVal !== null && String(tsVal).trim() !== '') {
    const n = Number(tsVal);
    if (Number.isFinite(n) && n > 0) {
      return new Date(n < 1e12 ? n * 1000 : n);
    }
  }
  if (strVal !== undefined && strVal !== null) {
    const cleaned = String(strVal).trim();
    if (!cleaned || cleaned === '0' || cleaned === '0000-00-00 00:00:00') return null;
    if (/^\d+$/.test(cleaned)) {
      const n = Number(cleaned);
      if (Number.isFinite(n) && n > 0) {
        return new Date(n < 1e12 ? n * 1000 : n);
      }
    }
    // XMLTV compact YYYYMMDDHHmmss [offset]
    const xmlM = cleaned.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?(?:\s*([+-])(\d{2}):?(\d{2})|Z)?/);
    if (xmlM && cleaned.length >= 12 && !cleaned.includes('-')) {
      const y = parseInt(xmlM[1], 10);
      const mo = parseInt(xmlM[2], 10) - 1;
      const d = parseInt(xmlM[3], 10);
      const h = parseInt(xmlM[4], 10);
      const mi = parseInt(xmlM[5], 10);
      const s = xmlM[6] ? parseInt(xmlM[6], 10) : 0;
      if (xmlM[7]) {
        const sign = xmlM[7] === '-' ? -1 : 1;
        const offsetMins = sign * (parseInt(xmlM[8], 10) * 60 + parseInt(xmlM[9], 10));
        return new Date(Date.UTC(y, mo, d, h, mi, s) - offsetMins * 60000);
      }
      if (cleaned.endsWith('Z')) return new Date(Date.UTC(y, mo, d, h, mi, s));
      return new Date(y, mo, d, h, mi, s);
    }
    const isoAttempt = cleaned.includes('T') ? cleaned : cleaned.replace(' ', 'T');
    const d = new Date(isoAttempt);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return null;
};

const decodeStalkerEpgString = (val: unknown): string => {
  if (val === undefined || val === null) return '';
  let str = String(val).trim();
  if (!str) return '';
  if (/^[A-Za-z0-9+/=]+$/.test(str) && str.length >= 4 && str.length % 4 === 0 && !str.includes(' ')) {
    try {
      const binary = atob(str);
      const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
      const decoded = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
      if (decoded && !/\uFFFD/.test(decoded)) {
        str = decoded.trim();
      }
    } catch {}
  }
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
};

const extractStalkerEpgListForChannel = (res: any, candidateIds: string[]): any[] => {
  if (!res || typeof res !== 'object') return [];
  const root =
    res?.js?.data !== undefined
      ? res.js.data
      : res?.js?.epg !== undefined
        ? res.js.epg
        : res?.js !== undefined
          ? res.js
          : res?.data !== undefined
            ? res.data
            : res;

  if (!root || typeof root !== 'object') return [];
  if (Array.isArray(root)) {
    return root.filter((item) => item && typeof item === 'object');
  }

  // Some portals return a multi-channel object keyed by ch_id (e.g. { "412": [...] }).
  // STRICTLY select only keys belonging to THIS channel's candidate IDs (never another channel).
  const rootKeys = Object.keys(root);
  const candidateLowerSet = new Set(candidateIds.map((c) => c.toLowerCase()));
  for (const cand of candidateIds) {
    if (Array.isArray(root[cand])) {
      return root[cand].filter((item: any) => item && typeof item === 'object');
    }
  }
  for (const rk of rootKeys) {
    if (candidateLowerSet.has(rk.toLowerCase()) && Array.isArray(root[rk])) {
      return root[rk].filter((item: any) => item && typeof item === 'object');
    }
  }

  // Single-channel nested object fallback (e.g. { data: [...] } inside data)
  if (Array.isArray(root.epg_listings)) return root.epg_listings;
  if (Array.isArray(root.listings)) return root.listings;
  if (Array.isArray(root.programs)) return root.programs;

  // Numeric-indexed PHP object map whose values are program objects directly
  const vals = Object.values(root);
  if (
    vals.length > 0 &&
    vals.every((v: any) => v && typeof v === 'object' && !Array.isArray(v)) &&
    rootKeys.every((k) => /^\d+$/.test(k)) &&
    ((vals[0] as any)?.name !== undefined ||
      (vals[0] as any)?.title !== undefined ||
      (vals[0] as any)?.start_timestamp !== undefined)
  ) {
    return vals as any[];
  }

  return [];
};

export const parseStalkerEpgPrograms = (
  rawItems: any[],
  allowedChannelIds: Set<string>
): StalkerEpgProgram[] => {
  if (!Array.isArray(rawItems) || rawItems.length === 0) return [];
  const allowedLower = new Set(Array.from(allowedChannelIds).map((id) => id.toLowerCase()));
  const seen = new Set<string>();
  const out: StalkerEpgProgram[] = [];

  for (const item of rawItems) {
    if (!item || typeof item !== 'object') continue;
    const itemChId = item.ch_id ?? item.channel_id ?? item.epg_id;
    if (itemChId !== undefined && itemChId !== null && String(itemChId).trim() !== '' && String(itemChId).trim() !== '0') {
      const chStr = String(itemChId).trim();
      if (allowedChannelIds.size > 0 && !allowedChannelIds.has(chStr) && !allowedLower.has(chStr.toLowerCase())) {
        continue;
      }
    }

    const startDate = parseStalkerEpgDate(
      item.start_timestamp ?? item.start_ts,
      item.time ?? item.t_time ?? item.start ?? item.start_time
    );
    let stopDate = parseStalkerEpgDate(
      item.stop_timestamp ?? item.end_timestamp ?? item.stop_ts,
      item.time_to ?? item.t_time_to ?? item.end ?? item.stop ?? item.end_time
    );
    if (!startDate) continue;
    if (!stopDate && item.duration !== undefined && item.duration !== null) {
      const durSec = Number(item.duration);
      if (Number.isFinite(durSec) && durSec > 0) {
        stopDate = new Date(startDate.getTime() + durSec * 1000);
      }
    }
    if (!stopDate || stopDate.getTime() <= startDate.getTime()) continue;

    const title = decodeStalkerEpgString(item.name ?? item.title ?? item.progname ?? item.program_name);
    if (!title) continue;
    const description = decodeStalkerEpgString(item.descr ?? item.description ?? item.info ?? '');

    const dedupKey = `${startDate.getTime()}|${stopDate.getTime()}|${title}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    out.push({
      title,
      description,
      start: startDate,
      stop: stopDate,
      channelId: itemChId !== undefined && itemChId !== null ? String(itemChId).trim() : undefined
    });
  }

  out.sort((a, b) => a.start.getTime() - b.start.getTime());
  return out;
};

export async function fetchStalkerChannelEpg(
  portalUrl: string,
  macAddress: string,
  channel: any,
  signal?: AbortSignal,
  options?: { forceRefresh?: boolean; size?: number }
): Promise<StalkerEpgProgram[]> {
  const cleanPortal = normalizeStalkerPortalUrl(portalUrl);
  const cleanMac = normalizeStalkerMac(macAddress);
  const candidateIds = extractStalkerChannelEpgCandidateIds(channel);
  if (!cleanPortal || !cleanMac || candidateIds.length === 0) return [];

  const primaryCid = candidateIds[0];
  const cacheKey = `${cleanPortal}|${cleanMac}|${primaryCid}`;
  const now = Date.now();

  if (!options?.forceRefresh) {
    const cached = stalkerChannelEpgCache.get(cacheKey);
    if (cached && now - cached.fetchedAt < cached.ttlMs) {
      return cached.programs;
    }
  }

  const existingInflight = inflightStalkerChannelEpg.get(cacheKey);
  if (existingInflight) {
    return existingInflight;
  }

  let task!: Promise<StalkerEpgProgram[]>;
  task = (async (): Promise<StalkerEpgProgram[]> => {
    try {
      const token = await ensureStalkerToken(cleanPortal, cleanMac, signal);
      const allowedSet = new Set(candidateIds);
      const limitStr = String(options?.size ?? 12);

      for (const candId of candidateIds) {
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

        // 1. Standard Stalker short EPG per channel
        const shortRes = await stalkerRequest(
          cleanPortal,
          cleanMac,
          { type: 'itv', action: 'get_short_epg', ch_id: candId, size: limitStr },
          token,
          signal
        ).catch(() => null);

        const shortRaw = extractStalkerEpgListForChannel(shortRes, candidateIds);
        const shortPrograms = parseStalkerEpgPrograms(shortRaw, allowedSet);
        if (shortPrograms.length > 0) {
          if (stalkerChannelEpgCache.size >= STALKER_EPG_MAX_CACHE_ENTRIES) {
            const oldestKey = stalkerChannelEpgCache.keys().next().value;
            if (oldestKey !== undefined) stalkerChannelEpgCache.delete(oldestKey);
          }
          stalkerChannelEpgCache.set(cacheKey, {
            programs: shortPrograms,
            fetchedAt: Date.now(),
            ttlMs: STALKER_EPG_CACHE_TTL_MS
          });
          return shortPrograms;
        }

        // 2. Fallback: Stalker get_epg_info scoped to period=1 (today/short window)
        const infoRes = await stalkerRequest(
          cleanPortal,
          cleanMac,
          { type: 'itv', action: 'get_epg_info', period: '1', ch_id: candId },
          token,
          signal
        ).catch(() => null);

        const infoRaw = extractStalkerEpgListForChannel(infoRes, candidateIds);
        const infoPrograms = parseStalkerEpgPrograms(infoRaw, allowedSet);
        if (infoPrograms.length > 0) {
          if (stalkerChannelEpgCache.size >= STALKER_EPG_MAX_CACHE_ENTRIES) {
            const oldestKey = stalkerChannelEpgCache.keys().next().value;
            if (oldestKey !== undefined) stalkerChannelEpgCache.delete(oldestKey);
          }
          stalkerChannelEpgCache.set(cacheKey, {
            programs: infoPrograms,
            fetchedAt: Date.now(),
            ttlMs: STALKER_EPG_CACHE_TTL_MS
          });
          return infoPrograms;
        }
      }

      // Isolate missing/empty EPG cleanly for this channel only
      stalkerChannelEpgCache.set(cacheKey, {
        programs: [],
        fetchedAt: Date.now(),
        ttlMs: STALKER_EPG_EMPTY_TTL_MS
      });
      return [];
    } catch (err: any) {
      if (err?.name === 'AbortError' || signal?.aborted) throw err;
      stalkerChannelEpgCache.set(cacheKey, {
        programs: [],
        fetchedAt: Date.now(),
        ttlMs: STALKER_EPG_EMPTY_TTL_MS
      });
      return [];
    } finally {
      if (inflightStalkerChannelEpg.get(cacheKey) === task) {
        inflightStalkerChannelEpg.delete(cacheKey);
      }
    }
  })();

  inflightStalkerChannelEpg.set(cacheKey, task);
  return task;
}

export function mapStalkerVodOrSeriesItem(
  item: any,
  idx: number,
  portalUrl: string,
  catMap: Map<string, string>,
  mediaType: 'movie' | 'series',
  fallbackCategoryId?: string,
  precomputed?: {
    origin: string;
    isStalkerPortalPath: boolean;
    headers: { 'User-Agent': string; 'X-User-Agent': string; Referer: string };
  }
): StalkerMediaItem {
  const sid = String(item.id ?? item.video_id ?? `${mediaType}_${idx}`).trim();
  const primaryCat =
    item.category_id !== undefined && item.category_id !== null ? String(item.category_id).trim() : '';
  const genreFallback = String(item.cat_genre_id_1 ?? item.genre_id_1 ?? item.genre_id ?? '').trim();

  let cid = 'uncategorized';
  if (primaryCat && primaryCat !== '*' && (primaryCat !== '0' || catMap.has('0')) && (catMap.has(primaryCat) || !fallbackCategoryId)) {
    cid = primaryCat;
  } else if (fallbackCategoryId) {
    cid = fallbackCategoryId;
  } else if (primaryCat && primaryCat !== '*' && (primaryCat !== '0' || catMap.has('0'))) {
    cid = primaryCat;
  } else if (genreFallback && genreFallback !== '0' && catMap.has(genreFallback)) {
    cid = genreFallback;
  }
  const cname = catMap.get(cid) || String(item.category_name || item.genres_str || '').trim();
  const rawPoster =
    item.screenshot_uri ??
    item.cover ??
    item.poster ??
    item.stream_icon ??
    item.movie_image ??
    item.cover_big ??
    item.logo ??
    item.pic ??
    item.image ??
    item.backdrop_path ??
    item.poster_path;
  const poster = precomputed
    ? resolveStalkerLogo(rawPoster, portalUrl, precomputed.origin, precomputed.isStalkerPortalPath)
    : resolveStalkerLogo(rawPoster, portalUrl);
  const cmdStr = String(
    item.cmd ||
    item.url ||
    (Array.isArray(item.files) && item.files[0] ? (item.files[0].url || item.files[0].cmd) : '') ||
    ''
  ).trim();

  let stalkerHeaders = precomputed?.headers;
  if (!stalkerHeaders) {
    let origin = '';
    try {
      origin = new URL(normalizeStalkerPortalUrl(portalUrl)).origin;
    } catch {}
    stalkerHeaders = {
      'User-Agent': STALKER_USER_AGENT,
      'X-User-Agent': STALKER_X_USER_AGENT,
      'Referer': `${origin || portalUrl}/c/`
    };
  }

  return {
    stream_id: sid,
    series_id: mediaType === 'series' ? sid : undefined,
    name: String(item.name || item.o_name || item.title || `${mediaType === 'series' ? 'Series' : 'Movie'} ${idx + 1}`).trim(),
    logo: poster,
    stream_icon: poster,
    cover: poster,
    url: encodeStalkerCmd(mediaType === 'series' ? 'series' : 'vod', cmdStr, sid),
    category_id: cid,
    category_name: cname,
    type: mediaType,
    orderIndex: idx,
    plot: item.description ? String(item.description).trim() : undefined,
    cast: item.actors ? String(item.actors).trim() : undefined,
    director: item.director ? String(item.director).trim() : undefined,
    genre: item.genres_str ? String(item.genres_str).trim() : undefined,
    rating: item.rating_imdb || item.rating_kinopoisk || item.rating || undefined,
    releaseDate: item.year ? String(item.year).trim() : undefined,
    duration: item.time ? String(item.time).trim() : undefined,
    container_extension: 'mp4',
    isStalker: true,
    preserveExtension: true,
    headers: stalkerHeaders,
    userAgent: stalkerHeaders['User-Agent'],
    referer: stalkerHeaders['Referer']
  } as any;
}

export async function fetchAllStalkerLiveChannels(
  portalUrl: string,
  macAddress: string,
  token: string,
  categories: StalkerCategoryItem[],
  onBatch?: (batch: StalkerMediaItem[], totalSoFar: number) => Promise<void> | void,
  signal?: AbortSignal
): Promise<StalkerMediaItem[]> {
  const catMap = new Map(categories.map(c => [c.category_id, c.category_name]));
  const seen = new Set<string>();
  const collected: StalkerMediaItem[] = [];

  // 1. Try get_all_channels (fastest single-request endpoint on modern Stalker portals)
  try {
    const allRes = await stalkerRequest(
      portalUrl,
      macAddress,
      { type: 'itv', action: 'get_all_channels', force_ch_link_check: '0' },
      token,
      signal
    );
    const parsed = extractStalkerList(allRes);
    if (parsed.items.length > 0) {
      for (let i = 0; i < parsed.items.length; i++) {
        const mapped = mapStalkerLiveChannel(parsed.items[i], i, portalUrl, catMap);
        if (!seen.has(mapped.stream_id)) {
          seen.add(mapped.stream_id);
          collected.push(mapped);
        }
      }
      if (onBatch && collected.length > 0) {
        await onBatch(collected, collected.length);
      }
      return collected;
    }
  } catch (err: any) {
    if (err?.name === 'AbortError' || signal?.aborted) throw err;
  }

  const handleLivePage = async (pageItems: any[], fallbackCatId?: string) => {
    const batch: StalkerMediaItem[] = [];
    for (const ch of pageItems) {
      const mapped = mapStalkerLiveChannel(ch, collected.length + batch.length, portalUrl, catMap, fallbackCatId);
      if (!seen.has(mapped.stream_id)) {
        seen.add(mapped.stream_id);
        batch.push(mapped);
      }
    }
    if (batch.length > 0) {
      collected.push(...batch);
      if (onBatch) await onBatch(batch, collected.length);
    }
  };

  // 2. Fallback: paginated get_ordered_list matching tv.js (no from_ch_id/fav/hd blockers)
  const wildcardParamVariants: Array<Record<string, string>> = [
    { type: 'itv', action: 'get_ordered_list', genre: '*', force_ch_link_check: '0', sortby: 'number' },
    { type: 'itv', action: 'get_ordered_list', genre: '*' },
    { type: 'itv', action: 'get_ordered_list', category: '*', force_ch_link_check: '0', sortby: 'number' }
  ];

  for (const variant of wildcardParamVariants) {
    if (collected.length > 0) break;
    try {
      await fetchPaginatedStalkerList(
        portalUrl,
        macAddress,
        token,
        variant,
        (pageItems) => handleLivePage(pageItems),
        signal
      );
    } catch (err: any) {
      if (err?.name === 'AbortError' || signal?.aborted) throw err;
    }
  }

  // 3. Fallback: per-genre pagination with concurrency=4 if wildcards returned nothing
  if (collected.length === 0 && categories.length > 0) {
    let useCategoryParam = false;
    await runWithConcurrency(
      categories,
      4,
      async (cat, idx) => {
        try {
          const primaryParam: Record<string, string> = useCategoryParam
            ? { type: 'itv', action: 'get_ordered_list', category: cat.category_id, force_ch_link_check: '0' }
            : { type: 'itv', action: 'get_ordered_list', genre: cat.category_id, force_ch_link_check: '0' };
          const beforeCount = collected.length;
          await fetchPaginatedStalkerList(
            portalUrl,
            macAddress,
            token,
            primaryParam,
            (pageItems) => handleLivePage(pageItems, cat.category_id),
            signal
          );
          if (idx === 0 && collected.length === beforeCount && !useCategoryParam) {
            await fetchPaginatedStalkerList(
              portalUrl,
              macAddress,
              token,
              { type: 'itv', action: 'get_ordered_list', category: cat.category_id, force_ch_link_check: '0' },
              (pageItems) => handleLivePage(pageItems, cat.category_id),
              signal
            );
            if (collected.length > beforeCount) {
              useCategoryParam = true;
            }
          }
        } catch (err: any) {
          if (err?.name === 'AbortError' || signal?.aborted) throw err;
        }
      },
      signal
    );
  }

  return collected;
}

export interface StalkerSectionLivePageStats {
  startedAt: number | null;
  endedAt: number | null;
  completed: boolean;
  completedPages: number;
  remainingPages: number;
  failedPages: number;
  retryingPages: number;
  totalKnownPages: number;
}

export interface StalkerWatchdogDiagnostic {
  detectedAt: number;
  idleMs: number;
  reasonCode:
    | 'connection_issue'
    | 'slow_server'
    | 'db_persistence'
    | 'retry_backoff'
    | 'hanging_request'
    | 'scheduler_stall'
    | 'healthy';
  message: string;
  actionTaken: string;
}

export interface StalkerLiveCatalogTelemetry {
  movie: StalkerSectionLivePageStats;
  series: StalkerSectionLivePageStats;
  watchdog?: StalkerWatchdogDiagnostic | null;
}

export interface StalkerSharedCatalogOptions {
  includeVod?: boolean;
  includeSeries?: boolean;
  vodCategoryIds?: Set<string>;
  resumeState?: StalkerCatalogResumeState;
  retryFailedPagesOnly?: boolean;
  globalConcurrencyLimit?: number;
  categoryConcurrencyLimit?: number;
  perCategoryPageConcurrencyLimit?: number;
  onVodBatch?: (
    moviesBatch: StalkerMediaItem[],
    hybridSeriesBatch: StalkerMediaItem[],
    totalExpected?: number
  ) => Promise<void> | void;
  onSeriesBatch?: (
    seriesBatch: StalkerMediaItem[],
    totalExpected?: number
  ) => Promise<void> | void;
  onSectionComplete?: (
    section: 'movie' | 'series',
    completeness: StalkerCollectionCompleteness
  ) => Promise<void> | void;
  onCheckpoint?: (event: StalkerPageCheckpointEvent) => void;
  onTelemetry?: (telemetry: StalkerLiveCatalogTelemetry) => void;
  onWatchdog?: (diag: StalkerWatchdogDiagnostic) => void;
  getExternalBackpressureCount?: () => number;
  signal?: AbortSignal;
}

export interface StalkerSharedCatalogResult {
  movies: StalkerMediaItem[];
  hybridSeries: StalkerMediaItem[];
  series: StalkerMediaItem[];
  vodCompleteness: StalkerCollectionCompleteness;
  seriesCompleteness: StalkerCollectionCompleteness;
  perfReport?: StalkerExtractionPerfReport;
}

class AdaptiveConcurrencyController {
  readonly baseGlobal: number;
  readonly baseCategory: number;
  readonly basePerCat: number;
  effectiveMaxGlobal: number;
  currentGlobal: number;
  currentCategory: number;
  currentPerCat: number;
  private successStreak = 0;
  private recoveryStreak = 0;
  private rateLimitHits = 0;
  cooldownUntil = 0;

  get rateLimit429Count(): number {
    return this.rateLimitHits;
  }

  constructor(baseGlobal = 16, baseCategory = 6, basePerCat = 4) {
    this.baseGlobal = Math.max(1, Math.min(24, Math.floor(baseGlobal)));
    this.baseCategory = Math.max(1, Math.min(12, Math.floor(baseCategory)));
    this.basePerCat = Math.max(1, Math.min(6, Math.floor(basePerCat)));
    this.effectiveMaxGlobal = this.baseGlobal;
    // Gradual ramp-up: start cleanly at ~75% capacity and ramp up on consecutive successes
    this.currentGlobal = Math.min(this.baseGlobal, Math.max(Math.min(4, this.baseGlobal), Math.floor(this.baseGlobal * 0.75)));
    this.currentCategory = Math.min(this.baseCategory, Math.max(2, Math.ceil(this.currentGlobal / 2)));
    this.currentPerCat = Math.min(this.basePerCat, Math.max(2, Math.ceil(this.currentGlobal / 4)));
  }

  private syncBounds(): void {
    this.currentCategory = Math.max(1, Math.min(this.baseCategory, Math.ceil(this.currentGlobal / 2)));
    this.currentPerCat = Math.max(1, Math.min(this.basePerCat, Math.ceil(this.currentGlobal / 4)));
  }

  onSuccess(): void {
    if (Date.now() < this.cooldownUntil) return;
    this.successStreak++;
    this.recoveryStreak++;
    // Recover effective ceiling gradually after sustained stability following rate limits
    if (this.recoveryStreak >= 14 && this.effectiveMaxGlobal < this.baseGlobal) {
      this.effectiveMaxGlobal = Math.min(this.baseGlobal, this.effectiveMaxGlobal + 1);
      this.recoveryStreak = 0;
    }
    // Gradual ramp-up: increase by 1 worker every 5 consecutive successes
    if (this.successStreak >= 5 && this.currentGlobal < this.effectiveMaxGlobal) {
      this.currentGlobal = Math.min(this.effectiveMaxGlobal, this.currentGlobal + 1);
      this.syncBounds();
      this.successStreak = 0;
    }
  }

  onError(errMsg: string): boolean {
    const raw = String(errMsg || '');
    const lower = raw.toLowerCase();
    const isRateLimit = lower.includes('429') || raw.includes('حد الطلبات');
    const isNetworkOrDns =
      lower.includes('unable to resolve') ||
      lower.includes('unknownhost') ||
      lower.includes('no address') ||
      lower.includes('enotfound') ||
      lower.includes('eai_again') ||
      lower.includes('err_name_not_resolved') ||
      lower.includes('econn') ||
      lower.includes('networkerror') ||
      lower.includes('failed to fetch') ||
      lower.includes('failed to connect') ||
      lower.includes('socket');
    const isTransient =
      isRateLimit ||
      isNetworkOrDns ||
      lower.includes('500') ||
      lower.includes('502') ||
      lower.includes('503') ||
      lower.includes('504') ||
      lower.includes('timeout') ||
      lower.includes('invalid json') ||
      lower.includes('unrecognized');
    this.successStreak = 0;
    this.recoveryStreak = 0;
    if (isRateLimit) {
      this.rateLimitHits++;
      this.currentGlobal = Math.max(Math.min(4, this.baseGlobal), Math.floor(this.currentGlobal * 0.65));
      if (this.rateLimitHits >= 2) {
        this.effectiveMaxGlobal = Math.max(Math.min(6, this.baseGlobal), Math.min(this.effectiveMaxGlobal, this.currentGlobal + 2));
      }
      this.syncBounds();
      this.cooldownUntil = Math.max(this.cooldownUntil, Date.now() + 900);
    } else if (isTransient) {
      if (this.currentGlobal > Math.min(4, this.baseGlobal)) {
        this.currentGlobal = Math.max(Math.min(4, this.baseGlobal), this.currentGlobal - 1);
      }
      this.syncBounds();
      this.cooldownUntil = Math.max(this.cooldownUntil, Date.now() + 120);
    }
    return isRateLimit;
  }

  resetForNextSection(): void {
    this.successStreak = 0;
    this.cooldownUntil = 0;
    this.currentGlobal = Math.min(this.effectiveMaxGlobal, Math.max(Math.min(4, this.baseGlobal), Math.floor(this.effectiveMaxGlobal * 0.75)));
    this.syncBounds();
  }
}

interface SharedPoolPageTask {
  taskKind?: 'fetch_page' | 'probe_cat';
  taskId: string;
  section: 'movie' | 'series';
  categoryKey: string;
  categoryId: string;
  categoryName: string;
  catOrderIdx: number;
  reqType: 'vod' | 'series';
  baseQuery: Record<string, string>;
  logicalPage: number;
  pageOffset: number;
  perPage: number;
  hasReliableTotal: boolean;
  minExpectedPagesFromFirstCount: number;
  expectedPages: number;
  totalReported: number;
  firstPageSignature: string;
  onlySeriesFlag: boolean;
  inVodFallback: boolean;
  attempt: number;
  maxAttempts: number;
  nextAttemptAt: number;
  isWildcard?: boolean;
  useGenreParam?: boolean;
  completedPageSet?: Set<number>;
  wildcardSig?: string;
  retryOnly?: boolean;
}

interface SharedPoolSuccessPayload {
  task: SharedPoolPageTask;
  items: any[];
  totalReported: number;
}

const getTrueStalkerItemId = (item: any, fallback: string): string => {
  const raw = item?.id ?? item?.video_id ?? item?.stream_id;
  if (raw !== undefined && raw !== null && String(raw).trim() !== '') {
    return String(raw).trim();
  }
  return fallback;
};

const buildOrderedCategoryQuery = (
  reqType: 'vod' | 'series',
  catId: string,
  useGenreParam: boolean
): Record<string, string> =>
  useGenreParam
    ? {
        type: reqType,
        action: 'get_ordered_list',
        movie_id: '0',
        season_id: '0',
        episode_id: '0',
        category: '*',
        genre: catId,
        sortby: 'added',
        fav: '0',
        hd: '0',
        not_ended: '0',
        p_num: '100',
        max_page_items: '100'
      }
    : {
        type: reqType,
        action: 'get_ordered_list',
        movie_id: '0',
        season_id: '0',
        episode_id: '0',
        category: catId,
        genre: '*',
        sortby: 'added',
        fav: '0',
        hd: '0',
        not_ended: '0',
        p_num: '100',
        max_page_items: '100'
      };

const pageQuickSignature = (items: any[]): string =>
  items
    .slice(0, 10)
    .map((x: any) => `${x?.id ?? x?.video_id ?? x?.stream_id ?? ''}|${x?.name ?? x?.title ?? ''}`)
    .join('||');

export async function fetchStalkerVodAndSeriesCatalog(
  portalUrl: string,
  macAddress: string,
  token: string,
  vodCategories: StalkerCategoryItem[],
  seriesCategories: StalkerCategoryItem[],
  options: StalkerSharedCatalogOptions = {}
): Promise<StalkerSharedCatalogResult> {
  const includeVod = options.includeVod !== false;
  const includeSeries = options.includeSeries !== false;
  const signal = options.signal;
  const resumeState = options.resumeState;
  const vodCategoryIds = options.vodCategoryIds ?? new Set(vodCategories.map((c) => c.category_id));
  const cleanPortal = normalizeStalkerPortalUrl(portalUrl);
  const cleanMac = normalizeStalkerMac(macAddress);
  const vodCacheKey = `${cleanPortal}|${cleanMac}|vod`;
  const seriesCacheKey = `${cleanPortal}|${cleanMac}|series`;

  const catalogStartPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const perfCollectorKey = `${cleanPortal}|${cleanMac}`;

  let rawVodItemsReceived = 0;
  let duplicateVodItemsSkipped = 0;
  let rawSeriesItemsReceived = 0;
  let duplicateSeriesItemsSkipped = 0;
  let minAdaptiveGlobal = Math.max(1, Math.min(24, options.globalConcurrencyLimit ?? (getStalkerExtractionConcurrency() || 16)));
  let phase1VodRejectReason: string | null = null;
  let phase1VodWastedRequests = 0;
  let phase1VodWastedMs = 0;
  let phase1SeriesRejectReason: string | null = null;
  let phase1SeriesWastedRequests = 0;
  let phase1SeriesWastedMs = 0;
  let vodCompletedAtMs: number | null = null;
  let seriesCompletedAtMs: number | null = null;

  let vodReceivedPages = 0;
  let vodExtractedWithItemsPages = 0;
  let seriesReceivedPages = 0;
  let seriesExtractedWithItemsPages = 0;
  let emptyReturnedPages = 0;
  let unrecognizedEnvelopePages = 0;
  let succeededPagesCount = 0;
  const failedPageKeys = new Set<string>();
  let pendingTaskCount = 0;
  let totalRetriesCount = 0;
  let duplicateRequestsSkipped = 0;
  let lastProcessedPage: { mediaType: 'vod' | 'series'; categoryId: string; page: number } | null = null;
  let activeWorkersCount = 0;
  let peakWorkersCount = 0;
  let stopReason = '';
  let lastBatchEmitError: string | null = null;

  let pZeroFallbackRequestsCount = 0;
  let genreFallbackRequestsCount = 0;

  const sectionStartedAt: { movie: number | null; series: number | null } = {
    movie: null,
    series: null
  };
  const sectionEndedAt: { movie: number | null; series: number | null } = {
    movie: null,
    series: null
  };
  const sectionSucceededPageKeys = {
    movie: new Set<string>(),
    series: new Set<string>()
  };
  const knownPagesByCatKey = new Map<string, number>();
  let latestWatchdogDiag: StalkerWatchdogDiagnostic | null = null;
  let lastProgressEpoch = Date.now();
  let lastTelemetryEmitAt = 0;

  // Pre-seed resumed completed pages so remaining/completed metrics start accurately on resume
  for (const [secKey, secName] of [['vod', 'movie'], ['series', 'series']] as const) {
    const sr = resumeState?.[secKey];
    if (!sr) continue;
    if (Array.isArray(sr.completedPages) || sr.completedPages instanceof Set) {
      for (const p of sr.completedPages) {
        sectionSucceededPageKeys[secName].add(`*:${p}`);
      }
      if (sr.expectedPages) {
        knownPagesByCatKey.set(`${secName}:*`, sr.expectedPages);
      }
    }
    if (sr.categories) {
      for (const [cid, cr] of Object.entries(sr.categories)) {
        if (Array.isArray(cr?.completedPages)) {
          for (const p of cr.completedPages) {
            sectionSucceededPageKeys[secName].add(`${cid}:${p}`);
          }
        }
        if (cr?.expectedPages && cr.expectedPages > 0) {
          knownPagesByCatKey.set(`${secName}:${cid}`, cr.expectedPages);
        }
      }
    }
  }

  const recordRealProgress = (section?: 'movie' | 'series', pageKey?: string) => {
    lastProgressEpoch = Date.now();
    if (section && pageKey) {
      sectionSucceededPageKeys[section].add(pageKey);
    }
  };

  const markPageParsed = (reqType: 'vod' | 'series', parsed: StalkerExtractedListResult | null) => {
    if (!parsed || !parsed.recognizedEnvelope) {
      unrecognizedEnvelopePages++;
      return;
    }
    if (reqType === 'vod') vodReceivedPages++;
    else seriesReceivedPages++;
    if (parsed.items.length > 0) {
      if (reqType === 'vod') vodExtractedWithItemsPages++;
      else seriesExtractedWithItemsPages++;
    } else {
      emptyReturnedPages++;
    }
  };

  let currentPhaseLabel = 'phase1_wildcard';
  const phaseRecords: StalkerPerfPhaseMetric[] = [];
  const runTimedPhase = async <T>(
    phase: string,
    mode: 'parallel' | 'sequential' | 'hybrid',
    fn: () => Promise<T>,
    noteFn?: (res: T) => string | undefined
  ): Promise<T> => {
    const prevPhase = currentPhaseLabel;
    currentPhaseLabel = phase;
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const startSnap = {
      reqCount: perfCollector.totalHttpRequests,
      failCount: perfCollector.failedRequests,
      durLen: perfCollector.durationsMs.length
    };
    try {
      const res = await fn();
      const dt = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0);
      const sliceDurs = perfCollector.durationsMs.slice(startSnap.durLen);
      const avgReq = sliceDurs.length > 0 ? Math.round(sliceDurs.reduce((a, b) => a + b, 0) / sliceDurs.length) : 0;
      const maxReq = sliceDurs.length > 0 ? Math.round(Math.max(...sliceDurs)) : 0;
      phaseRecords.push({
        phase,
        durationMs: dt,
        mode,
        requestsCount: perfCollector.totalHttpRequests - startSnap.reqCount,
        failedRequestsCount: perfCollector.failedRequests - startSnap.failCount,
        avgRequestMs: avgReq,
        maxRequestMs: maxReq,
        note: noteFn ? noteFn(res) : undefined
      });
      return res;
    } finally {
      currentPhaseLabel = prevPhase;
    }
  };

  const perfCollector: ActiveVodSeriesPerfCollector = {
    secrets: { mac: cleanMac, portalUrl: cleanPortal, token },
    startedAtPerf: catalogStartPerf,
    activeHttpCount: 0,
    observedPeakHttpConcurrency: 0,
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
    rateLimit429Count: 0,
    httpStatusCounts: {},
    transportCounts: {},
    durationsMs: [],
    sumAllRequestsMs: 0,
    queryCounts: new Map<string, number>(),
    phaseRequestCounts: new Map(),
    errorCounts: new Map<string, number>(),
    failedSamples: [],
    requestDurations: [],
    slowestRequests: [],
    recordHttp: (sample) => {
      const resolvedPhase = currentPhaseLabel || sample.phase;
      perfCollector.totalHttpRequests++;
      if (sample.ok) perfCollector.succeededRequests++;
      else perfCollector.failedRequests++;
      if (sample.mediaType === 'vod') perfCollector.vodRequests++;
      else perfCollector.seriesRequests++;
      if (sample.isWildcard) perfCollector.wildcardRequests++;
      else perfCollector.categoryRequests++;
      if (sample.retryAttempt > 0) perfCollector.authRetryRequests++;
      if (sample.capFallback) perfCollector.capHttpFallbackCount++;
      if (sample.httpStatus === 429) perfCollector.rateLimit429Count++;

      const stKey = sample.httpStatus !== undefined ? String(sample.httpStatus) : 'ERR';
      perfCollector.httpStatusCounts[stKey] = (perfCollector.httpStatusCounts[stKey] || 0) + 1;
      perfCollector.transportCounts[sample.transport] = (perfCollector.transportCounts[sample.transport] || 0) + 1;

      const roundedMs = Math.round(sample.durationMs);
      perfCollector.durationsMs.push(roundedMs);
      perfCollector.sumAllRequestsMs += sample.durationMs;

      const qSig = `${sample.mediaType}|${sample.categoryId}|g=${sample.usedGenreParam ? 1 : 0}|p=${sample.page}`;
      perfCollector.queryCounts.set(qSig, (perfCollector.queryCounts.get(qSig) || 0) + 1);

      let pBucket = perfCollector.phaseRequestCounts.get(resolvedPhase);
      if (!pBucket) {
        pBucket = { total: 0, failed: 0, durationsMs: [] };
        perfCollector.phaseRequestCounts.set(resolvedPhase, pBucket);
      }
      pBucket.total++;
      if (!sample.ok) pBucket.failed++;
      pBucket.durationsMs.push(roundedMs);

      if (sample.error) {
        const errKey = String(sample.error).slice(0, 140);
        perfCollector.errorCounts.set(errKey, (perfCollector.errorCounts.get(errKey) || 0) + 1);
      }

      const fullEntry: StalkerPerfSlowRequestSample = {
        phase: resolvedPhase,
        mediaType: sample.mediaType,
        categoryId: sample.categoryId,
        usedGenreParam: sample.usedGenreParam,
        page: sample.page,
        durationMs: roundedMs,
        httpStatus: sample.httpStatus,
        ok: sample.ok,
        transport: sample.transport,
        retryAttempt: sample.retryAttempt,
        ...(sample.capFallback ? { capFallback: true } : {}),
        ...(sample.error ? { error: sample.error } : {})
      };

      if (!sample.ok && perfCollector.failedSamples.length < 40) {
        perfCollector.failedSamples.push(fullEntry);
      }

      if (perfCollector.requestDurations.length < 400) {
        perfCollector.requestDurations.push({
          seq: perfCollector.totalHttpRequests,
          phase: resolvedPhase,
          mediaType: sample.mediaType,
          categoryId: sample.categoryId,
          page: sample.page,
          durationMs: roundedMs,
          httpStatus: sample.httpStatus,
          ok: sample.ok,
          ...(sample.error ? { error: sample.error } : {})
        });
      }

      perfCollector.slowestRequests.push(fullEntry);
      if (perfCollector.slowestRequests.length > 24) {
        perfCollector.slowestRequests.sort((a, b) => b.durationMs - a.durationMs);
        perfCollector.slowestRequests.length = 12;
      }
    }
  };

  // Fast memory cache hit when not resuming an interrupted partial extraction
  const hasResumeProgress = Boolean(
    resumeState?.vod?.wildcardCompleted ||
    resumeState?.series?.wildcardCompleted ||
    (resumeState?.vod?.seenIds && (Array.isArray(resumeState.vod.seenIds) ? resumeState.vod.seenIds.length > 0 : resumeState.vod.seenIds.size > 0)) ||
    (resumeState?.series?.seenIds && (Array.isArray(resumeState.series.seenIds) ? resumeState.series.seenIds.length > 0 : resumeState.series.seenIds.size > 0))
  );
  if (!hasResumeProgress) {
    const cachedVod = includeVod ? vodListCache.get(vodCacheKey) : undefined;
    const cachedSer = includeSeries ? seriesListCache.get(seriesCacheKey) : undefined;
    const vodHit = !includeVod || Boolean(cachedVod && cachedVod.expiresAt > Date.now() && cachedVod.completeness.isComplete && (cachedVod.movies.length > 0 || cachedVod.hybridSeries.length > 0));
    const serHit = !includeSeries || Boolean(cachedSer && cachedSer.expiresAt > Date.now() && cachedSer.completeness.isComplete && cachedSer.series.length > 0);
    if (vodHit && serHit && (includeVod || includeSeries)) {
      if (includeVod && cachedVod && options.onVodBatch) {
        await options.onVodBatch(cachedVod.movies, cachedVod.hybridSeries, cachedVod.movies.length + cachedVod.hybridSeries.length);
      }
      if (includeVod && cachedVod && options.onSectionComplete) {
        await options.onSectionComplete('movie', cachedVod.completeness);
      }
      if (includeSeries && cachedSer && options.onSeriesBatch) {
        await options.onSeriesBatch(cachedSer.series, cachedSer.series.length);
      }
      if (includeSeries && cachedSer && options.onSectionComplete) {
        await options.onSectionComplete('series', cachedSer.completeness);
      }
      const emptyCompleteness: StalkerCollectionCompleteness = {
        isComplete: true,
        usedWildcardOnly: false,
        totalReported: 0,
        extractedCount: 0,
        failedCategories: [],
        confirmedEmptyCategories: [],
        populatedCategoriesCount: 0
      };
      const moviesOut = includeVod && cachedVod ? cachedVod.movies : [];
      const hybridOut = includeVod && cachedVod ? cachedVod.hybridSeries : [];
      const seriesOut = includeSeries && cachedSer ? cachedSer.series : [];
      const vodComp = includeVod && cachedVod ? cachedVod.completeness : emptyCompleteness;
      const serComp = includeSeries && cachedSer ? cachedSer.completeness : emptyCompleteness;
      const cacheHitReport: StalkerExtractionPerfReport = {
        reportVersion: 2,
        source: 'cache_hit',
        generatedAt: new Date().toISOString(),
        platform: isNativeApp() ? 'native' : 'web',
        finalStatus: 'completed',
        timings: {
          totalExtractMs: 0,
          authMs: 0,
          categoriesMs: 0,
          liveMs: 0,
          vodSeriesStartDelayMs: 0,
          vodSeriesActiveMs: Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - catalogStartPerf),
          vodTotalMs: includeVod ? 0 : null,
          seriesTotalMs: includeSeries ? 0 : null,
          dbPersistenceWaitMs: 0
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
          moviesExtracted: moviesOut.length,
          hybridSeriesExtracted: hybridOut.length,
          seriesExtracted: seriesOut.length,
          moviesReportedByPortal: vodComp.totalReported,
          seriesReportedByPortal: serComp.totalReported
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
          configuredGlobal: options.globalConcurrencyLimit ?? (getStalkerExtractionConcurrency() || 10),
          categoryLimit: options.categoryConcurrencyLimit ?? 4,
          perCategoryPageLimit: options.perCategoryPageConcurrencyLimit ?? 3,
          observedPeakHttpConcurrency: 0,
          effectiveSpeedupRatio: 1,
          executionPattern: 'parallel_shared_pool',
          minAdaptiveGlobal: options.globalConcurrencyLimit ?? (getStalkerExtractionConcurrency() || 10),
          finalAdaptiveGlobal: options.globalConcurrencyLimit ?? (getStalkerExtractionConcurrency() || 10),
          rateLimit429Count: 0
        },
        duplicationAndWaste: {
          duplicateQueryCount: 0,
          topDuplicateQueries: [],
          rawVodItemsReceived: 0,
          uniqueVodItemsKept: moviesOut.length + hybridOut.length,
          duplicateVodItemsSkipped: 0,
          rawSeriesItemsReceived: 0,
          uniqueSeriesItemsKept: seriesOut.length,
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
          vodCategoriesTotal: vodCategories.length,
          vodComplete: vodComp.isComplete,
          vodFailedCategories: vodComp.failedCategories.length,
          vodEmptyConfirmedCategories: vodComp.confirmedEmptyCategories.length,
          seriesCategoriesTotal: seriesCategories.length,
          seriesComplete: serComp.isComplete,
          seriesFailedCategories: serComp.failedCategories.length,
          seriesEmptyConfirmedCategories: serComp.confirmedEmptyCategories.length
        },
        phases: [],
        errors: [],
        failedRequests: [],
        requestDurations: [],
        bottlenecks: ['Served from in-memory session cache (0 network requests)'],
        slowestRequests: []
      };
      return {
        movies: moviesOut,
        hybridSeries: hybridOut,
        series: seriesOut,
        vodCompleteness: vodComp,
        seriesCompleteness: serComp,
        perfReport: cacheHitReport
      };
    }
  }

  activeVodSeriesPerfCollectors.set(perfCollectorKey, perfCollector);

  let precomputedOrigin = '';
  try {
    precomputedOrigin = new URL(cleanPortal).origin;
  } catch {}
  const precomputedItemMeta = {
    origin: precomputedOrigin,
    isStalkerPortalPath: portalUrl.toLowerCase().includes('stalker_portal'),
    headers: {
      'User-Agent': STALKER_USER_AGENT,
      'X-User-Agent': STALKER_X_USER_AGENT,
      'Referer': `${precomputedOrigin || portalUrl}/c/`
    }
  };

  const configuredGlobal =
    options.globalConcurrencyLimit ?? Math.max(1, Math.min(24, getStalkerExtractionConcurrency() || 16));
  const adaptive = new AdaptiveConcurrencyController(
    configuredGlobal,
    options.categoryConcurrencyLimit ?? 6,
    options.perCategoryPageConcurrencyLimit ?? 4
  );

  const vodCatMap = new Map(vodCategories.map((c) => [c.category_id, c.category_name]));
  const seriesCatMap = new Map(seriesCategories.map((c) => [c.category_id, c.category_name]));

  const existingMovieIds = new Set<string>(resumeState?.vod?.seenIds || []);
  const existingSeriesIds = new Set<string>(resumeState?.series?.seenIds || []);
  const moviesById = new Map<string, StalkerMediaItem>();
  const hybridById = new Map<string, StalkerMediaItem>();
  const seriesById = new Map<string, StalkerMediaItem>();
  const pendingUncatMovies = new Map<string, StalkerMediaItem>();
  const pendingUncatHybrid = new Map<string, StalkerMediaItem>();
  const pendingUncatSeries = new Map<string, StalkerMediaItem>();

  const vodPopulatedCatIds = new Set<string>();
  const seriesPopulatedCatIds = new Set<string>();
  const collectedVodByCat = new Map<string, number>();
  const collectedSeriesByCat = new Map<string, number>();
  const vodAuditMap = new Map<string, StalkerCategoryAudit>();
  const seriesAuditMap = new Map<string, StalkerCategoryAudit>();

  let vodMaxExpected = 0;
  let seriesMaxExpected = 0;
  let wildcardFirstSigVod = '';
  let wildcardFirstSigSeries = '';

  const buildCurrentPerfReport = (
    finalStatus: StalkerExtractionPerfReport['finalStatus']
  ): StalkerExtractionPerfReport => {
    const nowPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const activeMs = Math.max(1, Math.round(nowPerf - catalogStartPerf));
    const lat = computeLatencyPercentiles(perfCollector.durationsMs);
    const speedup = activeMs > 0 && lat.sumAllRequestsMs > 0
      ? Number((lat.sumAllRequestsMs / activeMs).toFixed(2))
      : 1;

    const dupQueries: Array<{ signature: string; count: number }> = [];
    let duplicateQueryCount = 0;
    for (const [sig, cnt] of perfCollector.queryCounts.entries()) {
      if (cnt > 1) {
        duplicateQueryCount += cnt - 1;
        dupQueries.push({ signature: sig, count: cnt });
      }
    }
    dupQueries.sort((a, b) => b.count - a.count);

    const vodAuditsNow = Array.from(vodAuditMap.values());
    const vodFailedNow = vodAuditsNow.filter((a) => a.status === 'failed' || a.status === 'partial');
    const vodEmptyNow = vodAuditsNow.filter((a) => a.status === 'empty_confirmed');
    const seriesAuditsNow = Array.from(seriesAuditMap.values());
    const seriesFailedNow = seriesAuditsNow.filter((a) => a.status === 'failed' || a.status === 'partial');
    const seriesEmptyNow = seriesAuditsNow.filter((a) => a.status === 'empty_confirmed');

    const missingOrFailedCategories = [
      ...vodFailedNow.map((c) => ({
        mediaType: 'movie' as const,
        categoryId: c.category_id,
        categoryName: c.category_name,
        status: c.status,
        itemsCount: c.itemsCount,
        failedPages: c.failedPages
      })),
      ...seriesFailedNow.map((c) => ({
        mediaType: 'series' as const,
        categoryId: c.category_id,
        categoryName: c.category_name,
        status: c.status,
        itemsCount: c.itemsCount,
        failedPages: c.failedPages
      }))
    ];

    const sortedErrors = Array.from(perfCollector.errorCounts.entries())
      .map(([error, count]) => ({ error, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 25);

    const bottlenecks: string[] = [];
    if (perfCollector.totalHttpRequests > 0) {
      if (phase1VodRejectReason) {
        bottlenecks.push(
          `VOD Phase 1 wildcard rejected (${phase1VodRejectReason}): spent ${phase1VodWastedRequests} reqs / ${phase1VodWastedMs}ms before falling back to categories`
        );
      }
      if (phase1SeriesRejectReason) {
        bottlenecks.push(
          `Series Phase 1 wildcard rejected (${phase1SeriesRejectReason}): spent ${phase1SeriesWastedRequests} reqs / ${phase1SeriesWastedMs}ms before falling back to categories`
        );
      }
      if (perfCollector.rateLimit429Count > 0 || minAdaptiveGlobal < configuredGlobal) {
        bottlenecks.push(
          `Portal throttling/errors reduced concurrency from ${configuredGlobal} down to ${minAdaptiveGlobal} (429 count: ${perfCollector.rateLimit429Count})`
        );
      }
      if (lat.p95 >= 1500 || lat.avg >= 600) {
        bottlenecks.push(
          `High portal HTTP latency: avg=${lat.avg}ms, p95=${lat.p95}ms, max=${lat.max}ms across ${perfCollector.totalHttpRequests} requests`
        );
      }
      if (perfCollector.observedPeakHttpConcurrency <= 2 && perfCollector.totalHttpRequests > 10) {
        bottlenecks.push(
          `Effective HTTP concurrency remained low (peak=${perfCollector.observedPeakHttpConcurrency}, speedup=${speedup}x)`
        );
      }
      if (duplicateQueryCount > 0 || duplicateVodItemsSkipped + duplicateSeriesItemsSkipped > 0) {
        bottlenecks.push(
          `Redundant work detected: duplicateQueries=${duplicateQueryCount}, duplicateVodItems=${duplicateVodItemsSkipped}, duplicateSeriesItems=${duplicateSeriesItemsSkipped}`
        );
      }
      if (perfCollector.failedRequests > 0) {
        bottlenecks.push(
          `Failed/retried HTTP calls: ${perfCollector.failedRequests}/${perfCollector.totalHttpRequests} failed, unrecognizedEnvelopes=${unrecognizedEnvelopePages}`
        );
      }
      const slowestPhase = [...phaseRecords].sort((a, b) => b.durationMs - a.durationMs)[0];
      if (slowestPhase) {
        bottlenecks.push(
          `Slowest measured stage: ${slowestPhase.phase} took ${slowestPhase.durationMs}ms (${slowestPhase.requestsCount} reqs, mode=${slowestPhase.mode})`
        );
      }
    }

    const executionPattern: StalkerExtractionPerfReport['concurrency']['executionPattern'] =
      perfCollector.observedPeakHttpConcurrency <= 2
        ? 'sequential_or_low_concurrency'
        : phaseRecords.length > 1
          ? 'mixed_with_sequential_barriers'
          : 'parallel_shared_pool';

    const sortedSlowest = [...perfCollector.slowestRequests]
      .sort((a, b) => b.durationMs - a.durationMs)
      .slice(0, 12);

    return {
      reportVersion: 2,
      source: 'real_extraction',
      generatedAt: new Date().toISOString(),
      platform: isNativeApp() ? 'native' : 'web',
      finalStatus,
      ...(stopReason ? { stopReason } : {}),
      timings: {
        totalExtractMs: activeMs,
        authMs: 0,
        categoriesMs: 0,
        liveMs: 0,
        vodSeriesStartDelayMs: 0,
        vodSeriesActiveMs: activeMs,
        vodTotalMs: vodCompletedAtMs,
        seriesTotalMs: seriesCompletedAtMs,
        dbPersistenceWaitMs: 0
      },
      pages: {
        requested: perfCollector.totalHttpRequests,
        received: vodReceivedPages + seriesReceivedPages,
        extractedWithItems: vodExtractedWithItemsPages + seriesExtractedWithItemsPages,
        emptyReturnedPages,
        failedOrUnrecognizedPages: perfCollector.failedRequests + unrecognizedEnvelopePages,
        succeededPages: succeededPagesCount,
        failedPages: failedPageKeys.size,
        pendingPages: pendingTaskCount,
        retryCount: totalRetriesCount,
        lastProcessedPage,
        vodRequested: perfCollector.vodRequests,
        vodReceived: vodReceivedPages,
        vodExtractedWithItems: vodExtractedWithItemsPages,
        seriesRequested: perfCollector.seriesRequests,
        seriesReceived: seriesReceivedPages,
        seriesExtractedWithItems: seriesExtractedWithItemsPages,
        wildcardRequested: perfCollector.wildcardRequests,
        categoryRequested: perfCollector.categoryRequests,
        missingOrFailedCategories
      },
      counts: {
        moviesExtracted: moviesById.size + pendingUncatMovies.size,
        hybridSeriesExtracted: hybridById.size + pendingUncatHybrid.size,
        seriesExtracted: seriesById.size + pendingUncatSeries.size,
        moviesReportedByPortal: vodMaxExpected,
        seriesReportedByPortal: seriesMaxExpected
      },
      requests: {
        totalHttpRequests: perfCollector.totalHttpRequests,
        succeededRequests: perfCollector.succeededRequests,
        failedRequests: perfCollector.failedRequests,
        duplicateRequestsSkipped,
        retriedRequests: totalRetriesCount,
        vodRequests: perfCollector.vodRequests,
        seriesRequests: perfCollector.seriesRequests,
        wildcardRequests: perfCollector.wildcardRequests,
        categoryRequests: perfCollector.categoryRequests,
        pZeroFallbackRequests: pZeroFallbackRequestsCount,
        genreFallbackRequests: genreFallbackRequestsCount,
        authRetryRequests: perfCollector.authRetryRequests,
        capHttpFallbackCount: perfCollector.capHttpFallbackCount,
        httpStatusCounts: { ...perfCollector.httpStatusCounts },
        transportCounts: { ...perfCollector.transportCounts }
      },
      latencyMs: lat,
      concurrency: {
        configuredGlobal,
        categoryLimit: adaptive.baseCategory,
        perCategoryPageLimit: adaptive.basePerCat,
        observedPeakHttpConcurrency: perfCollector.observedPeakHttpConcurrency,
        activeWorkers: activeWorkersCount,
        peakWorkers: peakWorkersCount,
        effectiveSpeedupRatio: speedup,
        executionPattern,
        minAdaptiveGlobal,
        finalAdaptiveGlobal: adaptive.currentGlobal,
        rateLimit429Count: perfCollector.rateLimit429Count
      },
      duplicationAndWaste: {
        duplicateQueryCount,
        topDuplicateQueries: dupQueries.slice(0, 12),
        rawVodItemsReceived,
        uniqueVodItemsKept: moviesById.size + hybridById.size + pendingUncatMovies.size + pendingUncatHybrid.size,
        duplicateVodItemsSkipped,
        rawSeriesItemsReceived,
        uniqueSeriesItemsKept: seriesById.size + pendingUncatSeries.size,
        duplicateSeriesItemsSkipped,
        phase1WildcardRejectedVod: Boolean(phase1VodRejectReason),
        phase1VodRejectReason,
        phase1VodWastedRequests,
        phase1VodWastedMs,
        phase1WildcardRejectedSeries: Boolean(phase1SeriesRejectReason),
        phase1SeriesRejectReason,
        phase1SeriesWastedRequests,
        phase1SeriesWastedMs
      },
      completeness: {
        vodCategoriesTotal: vodCategories.length,
        vodComplete: includeVod ? (vodFailedNow.length === 0 && failedPageKeys.size === 0) : true,
        vodFailedCategories: vodFailedNow.length,
        vodEmptyConfirmedCategories: vodEmptyNow.length,
        seriesCategoriesTotal: seriesCategories.length,
        seriesComplete: includeSeries ? (seriesFailedNow.length === 0 && failedPageKeys.size === 0) : true,
        seriesFailedCategories: seriesFailedNow.length,
        seriesEmptyConfirmedCategories: seriesEmptyNow.length
      },
      phases: [...phaseRecords],
      errors: sortedErrors,
      failedRequests: [...perfCollector.failedSamples],
      requestDurations: [...perfCollector.requestDurations],
      bottlenecks,
      slowestRequests: sortedSlowest
    };
  };

  // Single Consumer: fast synchronous in-memory dedup/mapping, decoupled async DB emission pipeline!
  // Guarded against Promise rejection poisoning so a transient DB/callback error never freezes remaining workers.
  let batchEmitChain: Promise<void> = Promise.resolve();
  let pendingBatchCallbacks = 0;
  const scheduleBatchEmit = async (fn: () => Promise<void> | void) => {
    pendingBatchCallbacks++;
    batchEmitChain = batchEmitChain
      .catch(() => {})
      .then(async () => {
        try {
          await fn();
        } catch (err: any) {
          if (err?.name === 'AbortError' || signal?.aborted) throw err;
          const msg = String(err?.message || 'Batch emit callback error');
          lastBatchEmitError = msg;
          perfCollector.errorCounts.set(`batchEmit:${msg.slice(0, 100)}`, (perfCollector.errorCounts.get(`batchEmit:${msg.slice(0, 100)}`) || 0) + 1);
          console.warn('[StalkerCatalog] Non-fatal batch emit error:', msg);
        } finally {
          pendingBatchCallbacks = Math.max(0, pendingBatchCallbacks - 1);
        }
      });
    if (pendingBatchCallbacks >= 24) {
      await batchEmitChain.catch(() => {});
    }
  };

  let vodSectionNotified = !includeVod || Boolean(resumeState?.vod?.completed);
  let seriesSectionNotified = !includeSeries || Boolean(resumeState?.series?.completed);
  let sectionCompleteChain: Promise<void> = Promise.resolve();
  const buildSectionCompletenessSnapshot = (section: 'movie' | 'series', isComplete: boolean): StalkerCollectionCompleteness => {
    const audits = Array.from((section === 'movie' ? vodAuditMap : seriesAuditMap).values());
    const failedCats = audits.filter((a) => a.status === 'failed' || a.status === 'partial');
    const emptyCats = audits.filter((a) => a.status === 'empty_confirmed');
    const popCount = audits.filter((a) => a.status === 'complete' && a.itemsCount > 0).length;
    if (section === 'movie') {
      const mTotal = moviesById.size + hybridById.size + pendingUncatMovies.size + pendingUncatHybrid.size;
      return {
        isComplete,
        usedWildcardOnly: Boolean(resumeState?.vod?.wildcardCompleted),
        totalReported: Math.max(vodMaxExpected, mTotal + existingMovieIds.size),
        extractedCount: mTotal,
        failedCategories: failedCats,
        confirmedEmptyCategories: emptyCats,
        populatedCategoriesCount: popCount || vodPopulatedCatIds.size
      };
    }
    const sTotal = seriesById.size + pendingUncatSeries.size;
    return {
      isComplete,
      usedWildcardOnly: Boolean(resumeState?.series?.wildcardCompleted),
      totalReported: Math.max(seriesMaxExpected, sTotal + existingSeriesIds.size),
      extractedCount: sTotal,
      failedCategories: failedCats,
      confirmedEmptyCategories: emptyCats,
      populatedCategoriesCount: popCount || seriesPopulatedCatIds.size
    };
  };

  const notifySectionCompleteIfVerified = (section: 'movie' | 'series', comp: StalkerCollectionCompleteness) => {
    if (!comp.isComplete) return;
    const markCompletedPerf = () => {
      if (sectionEndedAt[section] === null) {
        sectionEndedAt[section] = Date.now();
      }
      const startEpoch = sectionStartedAt[section];
      const elapsed = startEpoch !== null
        ? Math.max(1, Math.round(sectionEndedAt[section]! - startEpoch))
        : Math.max(1, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - catalogStartPerf));
      if (section === 'movie') {
        vodCompletedAtMs = elapsed;
      } else {
        seriesCompletedAtMs = elapsed;
      }
    };
    if (section === 'movie') {
      if (vodSectionNotified) return;
      vodSectionNotified = true;
    } else {
      if (seriesSectionNotified) return;
      seriesSectionNotified = true;
    }
    if (!options.onSectionComplete) {
      markCompletedPerf();
      return;
    }
    sectionCompleteChain = sectionCompleteChain
      .catch(() => {})
      .then(async () => {
        await batchEmitChain.catch(() => {});
        await options.onSectionComplete!(section, comp);
        markCompletedPerf();
      });
  };

  const isKnownVodCat = (cid: string) =>
    vodCategories.length === 0 ? true : (cid !== 'uncategorized' && vodCatMap.has(cid));
  const isKnownSeriesCat = (cid: string) =>
    seriesCategories.length === 0 ? true : (cid !== 'uncategorized' && seriesCatMap.has(cid));

  const consumePageItemsSync = async (
    section: 'movie' | 'series',
    pageItems: any[],
    opts: {
      fallbackCatId?: string;
      catOrderIdx: number;
      logicalPage: number;
      perPage: number;
      totalExpected?: number;
      deferUncatInWildcard?: boolean;
      onlySeriesFlag?: boolean;
      inVodFallback?: boolean;
      recordPageCheckpoint?: boolean;
    }
  ): Promise<number> => {
    const moviesBatch: StalkerMediaItem[] = [];
    const hybridBatch: StalkerMediaItem[] = [];
    const seriesBatch: StalkerMediaItem[] = [];
    let matchedCount = 0;

    if (section === 'movie') {
      rawVodItemsReceived += pageItems.length;
      if (opts.totalExpected && opts.totalExpected > vodMaxExpected) {
        vodMaxExpected = opts.totalExpected;
      }
      for (let i = 0; i < pageItems.length; i++) {
        const item = pageItems[i];
        const deterministicOrder =
          (Math.max(0, opts.catOrderIdx) * 100000) +
          (Math.max(0, opts.logicalPage - 1) * Math.max(1, opts.perPage)) +
          i;
        const isSer =
          item?.is_series === 1 ||
          item?.is_series === '1' ||
          item?.is_series === true ||
          (Array.isArray(item?.series) && item.series.length > 0);

        if (isSer) {
          const mapped = mapStalkerVodOrSeriesItem(item, deterministicOrder, portalUrl, vodCatMap, 'series', opts.fallbackCatId, precomputedItemMeta);
          mapped.stream_id = getTrueStalkerItemId(item, mapped.stream_id);
          mapped.series_id = mapped.stream_id;
          if (mapped.category_id && mapped.category_id !== 'uncategorized') {
            vodPopulatedCatIds.add(mapped.category_id);
          }

          if (existingSeriesIds.has(mapped.stream_id)) {
            duplicateVodItemsSkipped++;
            matchedCount++;
            continue;
          }

          const pending = pendingUncatHybrid.get(mapped.stream_id);
          if (pending && opts.fallbackCatId) {
            pendingUncatHybrid.delete(mapped.stream_id);
            pending.category_id = mapped.category_id;
            pending.category_name = mapped.category_name;
            pending.orderIndex = mapped.orderIndex;
            if (!hybridById.has(pending.stream_id)) {
              hybridById.set(pending.stream_id, pending);
              if (pending.category_id && pending.category_id !== 'uncategorized') {
                collectedVodByCat.set(pending.category_id, (collectedVodByCat.get(pending.category_id) || 0) + 1);
              }
              hybridBatch.push(pending);
              matchedCount++;
            }
            continue;
          }

          const existing = hybridById.get(mapped.stream_id);
          if (!existing) {
            if (opts.deferUncatInWildcard && !isKnownVodCat(mapped.category_id)) {
              if (!pendingUncatHybrid.has(mapped.stream_id)) {
                pendingUncatHybrid.set(mapped.stream_id, mapped);
                matchedCount++;
              } else {
                duplicateVodItemsSkipped++;
              }
            } else {
              hybridById.set(mapped.stream_id, mapped);
              if (mapped.category_id && mapped.category_id !== 'uncategorized') {
                collectedVodByCat.set(mapped.category_id, (collectedVodByCat.get(mapped.category_id) || 0) + 1);
              }
              hybridBatch.push(mapped);
              matchedCount++;
            }
          } else {
            duplicateVodItemsSkipped++;
            if (opts.fallbackCatId && (existing.category_id === 'uncategorized' || !existing.category_id)) {
              existing.category_id = mapped.category_id;
              existing.category_name = mapped.category_name;
            }
            matchedCount++;
          }
        } else {
          const mapped = mapStalkerVodOrSeriesItem(item, deterministicOrder, portalUrl, vodCatMap, 'movie', opts.fallbackCatId, precomputedItemMeta);
          mapped.stream_id = getTrueStalkerItemId(item, mapped.stream_id);
          if (mapped.category_id && mapped.category_id !== 'uncategorized') {
            vodPopulatedCatIds.add(mapped.category_id);
          }

          if (existingMovieIds.has(mapped.stream_id)) {
            duplicateVodItemsSkipped++;
            matchedCount++;
            continue;
          }

          const pending = pendingUncatMovies.get(mapped.stream_id);
          if (pending && opts.fallbackCatId) {
            pendingUncatMovies.delete(mapped.stream_id);
            pending.category_id = mapped.category_id;
            pending.category_name = mapped.category_name;
            pending.orderIndex = mapped.orderIndex;
            if (!moviesById.has(pending.stream_id)) {
              moviesById.set(pending.stream_id, pending);
              if (pending.category_id && pending.category_id !== 'uncategorized') {
                collectedVodByCat.set(pending.category_id, (collectedVodByCat.get(pending.category_id) || 0) + 1);
              }
              moviesBatch.push(pending);
              matchedCount++;
            }
            continue;
          }

          const existing = moviesById.get(mapped.stream_id);
          if (!existing) {
            if (opts.deferUncatInWildcard && !isKnownVodCat(mapped.category_id)) {
              if (!pendingUncatMovies.has(mapped.stream_id)) {
                pendingUncatMovies.set(mapped.stream_id, mapped);
                matchedCount++;
              } else {
                duplicateVodItemsSkipped++;
              }
            } else {
              moviesById.set(mapped.stream_id, mapped);
              if (mapped.category_id && mapped.category_id !== 'uncategorized') {
                collectedVodByCat.set(mapped.category_id, (collectedVodByCat.get(mapped.category_id) || 0) + 1);
              }
              moviesBatch.push(mapped);
              matchedCount++;
            }
          } else {
            duplicateVodItemsSkipped++;
            if (opts.fallbackCatId && (existing.category_id === 'uncategorized' || !existing.category_id)) {
              existing.category_id = mapped.category_id;
              existing.category_name = mapped.category_name;
            }
            matchedCount++;
          }
        }
      }

      if (options.onVodBatch && (moviesBatch.length > 0 || hybridBatch.length > 0)) {
        const expSnapshot = vodMaxExpected || undefined;
        await scheduleBatchEmit(() => options.onVodBatch!(moviesBatch, hybridBatch, expSnapshot));
      }
    } else {
      rawSeriesItemsReceived += pageItems.length;
      if (opts.totalExpected && opts.totalExpected > seriesMaxExpected) {
        seriesMaxExpected = opts.totalExpected;
      }
      for (let i = 0; i < pageItems.length; i++) {
        const item = pageItems[i];
        const isSer =
          item?.is_series === 1 ||
          item?.is_series === '1' ||
          item?.is_series === true ||
          (Array.isArray(item?.series) && item.series.length > 0);
        if (opts.onlySeriesFlag && !isSer) continue;
        if (opts.inVodFallback && !isSer && vodCategoryIds && opts.fallbackCatId) {
          const itemCatId = item?.category_id !== undefined && item?.category_id !== null ? String(item.category_id).trim() : '';
          if (itemCatId && vodCategoryIds.has(itemCatId) && itemCatId !== opts.fallbackCatId) {
            continue;
          }
        }

        const deterministicOrder =
          (Math.max(0, opts.catOrderIdx) * 100000) +
          (Math.max(0, opts.logicalPage - 1) * Math.max(1, opts.perPage)) +
          i;
        const mapped = mapStalkerVodOrSeriesItem(item, deterministicOrder, portalUrl, seriesCatMap, 'series', opts.fallbackCatId, precomputedItemMeta);
        mapped.stream_id = getTrueStalkerItemId(item, mapped.stream_id);
        mapped.series_id = mapped.stream_id;
        if (mapped.category_id && mapped.category_id !== 'uncategorized') {
          seriesPopulatedCatIds.add(mapped.category_id);
        }

        if (existingSeriesIds.has(mapped.stream_id)) {
          duplicateSeriesItemsSkipped++;
          matchedCount++;
          continue;
        }

        const pending = pendingUncatSeries.get(mapped.stream_id);
        if (pending && opts.fallbackCatId) {
          pendingUncatSeries.delete(mapped.stream_id);
          pending.category_id = mapped.category_id;
          pending.category_name = mapped.category_name;
          pending.orderIndex = mapped.orderIndex;
          if (!seriesById.has(pending.stream_id)) {
            seriesById.set(pending.stream_id, pending);
            if (pending.category_id && pending.category_id !== 'uncategorized') {
              collectedSeriesByCat.set(pending.category_id, (collectedSeriesByCat.get(pending.category_id) || 0) + 1);
            }
            seriesBatch.push(pending);
            matchedCount++;
          }
          continue;
        }

        const existing = seriesById.get(mapped.stream_id);
        if (!existing) {
          if (opts.deferUncatInWildcard && !isKnownSeriesCat(mapped.category_id)) {
            if (!pendingUncatSeries.has(mapped.stream_id)) {
              pendingUncatSeries.set(mapped.stream_id, mapped);
              matchedCount++;
            } else {
              duplicateSeriesItemsSkipped++;
            }
          } else {
            seriesById.set(mapped.stream_id, mapped);
            if (mapped.category_id && mapped.category_id !== 'uncategorized') {
              collectedSeriesByCat.set(mapped.category_id, (collectedSeriesByCat.get(mapped.category_id) || 0) + 1);
            }
            seriesBatch.push(mapped);
            matchedCount++;
          }
        } else {
          duplicateSeriesItemsSkipped++;
          if (opts.fallbackCatId && (existing.category_id === 'uncategorized' || !existing.category_id)) {
            existing.category_id = mapped.category_id;
            existing.category_name = mapped.category_name;
          }
          matchedCount++;
        }
      }

      if (options.onSeriesBatch && seriesBatch.length > 0) {
        const expSnapshot = seriesMaxExpected || undefined;
        await scheduleBatchEmit(() => options.onSeriesBatch!(seriesBatch, expSnapshot));
      }
    }

    if (opts.recordPageCheckpoint && opts.fallbackCatId && options.onCheckpoint) {
      options.onCheckpoint({
        mediaType: section,
        categoryId: opts.fallbackCatId,
        page: opts.logicalPage,
        totalReported: opts.totalExpected,
        perPage: opts.perPage
      });
    }

    return matchedCount;
  };

  const getFreshToken = () => getLatestCachedStalkerToken(cleanPortal, cleanMac) || token;

  // Track exact in-session page completion & failure per categoryKey (`section:catId` or `section:*`)
  const completedCountByCatKey = new Map<string, number>();
  const failedPagesByCatKey = new Map<string, Set<number>>();
  const abortedCats = new Set<string>();
  const expectedCountsByCatKey = new Map<string, number>();
  const trailingEmptyCounts = new Map<string, number>();
  const duplicateFirstCounts = new Map<string, number>();
  const dispatchedQueryKeys = new Set<string>();
  const dispatchedProbeKeys = new Set<string>();

  type FirstPageProbeResult = {
    ok: boolean;
    envelopeValid: boolean;
    items: any[];
    preFetchedLogicalPage2: any[] | null;
    totalReported: number;
    hasReliableTotal: boolean;
    perPage: number;
    expectedPages: number;
    minExpectedPagesFromFirstCount: number;
    actualStartPage: number;
    pageOffset: number;
    failedByAbort?: boolean;
  };

  // Helper: fetch Page 1 (detecting 0-index vs 1-index automatically) for either Bulk Probe or Category Probe
  const probeFirstPage = async (
    reqType: 'vod' | 'series',
    baseQuery: Record<string, string>,
    probeSignalFactory?: (pageNum: number) => { reqSignal: AbortSignal; cleanup: () => void }
  ): Promise<FirstPageProbeResult> => {
    const indexKey = `${cleanPortal}|${reqType}`;
    const startPageNum = zeroIndexedTypes.has(indexKey) ? 0 : 1;

    let firstRes: any = null;
    for (let att = 0; att < 4; att++) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      await waitWhileStalkerPaused(signal);
      const cdRem = adaptive.cooldownUntil - Date.now();
      if (cdRem > 0) {
        await new Promise((r) => setTimeout(r, Math.min(cdRem, 1800)));
      }
      const reqGuard = probeSignalFactory ? probeSignalFactory(startPageNum) : null;
      try {
        firstRes = await stalkerRequest(
          portalUrl,
          macAddress,
          { ...baseQuery, p: String(startPageNum) },
          getFreshToken(),
          reqGuard ? reqGuard.reqSignal : signal
        );
        reqGuard?.cleanup();
        adaptive.onSuccess();
        break;
      } catch (err: any) {
        reqGuard?.cleanup();
        if (signal?.aborted) throw err;
        const isTimeoutAbort = err?.name === 'AbortError' && Boolean(reqGuard?.reqSignal?.aborted);
        if (err?.name === 'AbortError' && !isTimeoutAbort) throw err;
        const errText = isTimeoutAbort ? 'Request timeout after 25000ms' : String(err?.message || '');
        const isRateLimit = adaptive.onError(errText);
        if (adaptive.currentGlobal < minAdaptiveGlobal) {
          minAdaptiveGlobal = adaptive.currentGlobal;
        }
        if (att === 3) {
          return {
            ok: false,
            envelopeValid: false,
            items: [],
            preFetchedLogicalPage2: null,
            totalReported: 0,
            hasReliableTotal: false,
            perPage: 14,
            expectedPages: 0,
            minExpectedPagesFromFirstCount: 0,
            actualStartPage: startPageNum,
            pageOffset: startPageNum === 0 ? -1 : 0
          };
        }
        totalRetriesCount++;
        const isNetOrDns = /unable to resolve|unknownhost|no address|failed to fetch|failed to connect|network|econn|enotfound|eai_again|timeout|500|502|503|504/i.test(errText);
        const baseBackoff = isRateLimit ? 1200 : isNetOrDns ? 900 : 350;
        const delayMs = Math.min(8000, Math.max(adaptive.cooldownUntil - Date.now(), baseBackoff * Math.pow(2, att)));
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }

    let firstParsed = extractStalkerList(firstRes);
    markPageParsed(reqType, firstParsed);
    let actualStartPage = startPageNum;
    let preFetchedLogicalPage2: any[] | null = null;

    const shouldProbeZero =
      startPageNum === 1 &&
      (firstParsed.items.length === 0
        ? (firstParsed.rawTotalItems > 0 || !zeroIndexProbedTypes.has(indexKey) || !firstParsed.recognizedEnvelope)
        : (!zeroIndexProbedTypes.has(indexKey) && (firstParsed.rawTotalItems > firstParsed.items.length || !firstParsed.hasTotalItems)));

    if (shouldProbeZero) {
      zeroIndexProbedTypes.add(indexKey);
      pZeroFallbackRequestsCount++;
      await waitWhileStalkerPaused(signal);
      const zeroGuard = probeSignalFactory ? probeSignalFactory(0) : null;
      const zeroRes = await stalkerRequest(
        portalUrl,
        macAddress,
        { ...baseQuery, p: '0' },
        getFreshToken(),
        zeroGuard ? zeroGuard.reqSignal : signal
      )
        .catch((err: any) => {
          if (signal?.aborted || (err?.name === 'AbortError' && !zeroGuard?.reqSignal?.aborted)) throw err;
          return null;
        })
        .finally(() => {
          zeroGuard?.cleanup();
        });
      const zeroParsed = zeroRes ? extractStalkerList(zeroRes) : null;
      markPageParsed(reqType, zeroParsed);
      if (zeroParsed && zeroParsed.items.length > 0) {
        if (firstParsed.items.length === 0 || pageQuickSignature(zeroParsed.items) !== pageQuickSignature(firstParsed.items)) {
          if (firstParsed.items.length > 0) {
            preFetchedLogicalPage2 = firstParsed.items;
          }
          zeroIndexedTypes.add(indexKey);
          firstParsed = zeroParsed;
          actualStartPage = 0;
        }
      } else if (firstParsed.items.length === 0 && !firstParsed.recognizedEnvelope && zeroParsed && zeroParsed.recognizedEnvelope) {
        firstParsed = zeroParsed;
      }
    }

    if (!firstParsed.recognizedEnvelope) {
      return {
        ok: false,
        envelopeValid: false,
        items: [],
        preFetchedLogicalPage2: null,
        totalReported: 0,
        hasReliableTotal: false,
        perPage: 14,
        expectedPages: 0,
        minExpectedPagesFromFirstCount: 0,
        actualStartPage,
        pageOffset: actualStartPage === 0 ? -1 : 0
      };
    }

    if (firstParsed.items.length === 0 && firstParsed.rawTotalItems > 0) {
      await new Promise((r) => setTimeout(r, 250));
      const retryGuard = probeSignalFactory ? probeSignalFactory(actualStartPage) : null;
      const retryRes = await stalkerRequest(
        portalUrl,
        macAddress,
        { ...baseQuery, p: String(actualStartPage) },
        getFreshToken(),
        retryGuard ? retryGuard.reqSignal : signal
      )
        .catch((err: any) => {
          if (signal?.aborted || (err?.name === 'AbortError' && !retryGuard?.reqSignal?.aborted)) throw err;
          return null;
        })
        .finally(() => {
          retryGuard?.cleanup();
        });
      const retryParsed = retryRes ? extractStalkerList(retryRes) : null;
      markPageParsed(reqType, retryParsed);
      if (retryParsed && retryParsed.items.length > 0) {
        firstParsed = retryParsed;
      } else {
        return {
          ok: false,
          envelopeValid: true,
          items: [],
          preFetchedLogicalPage2: null,
          totalReported: firstParsed.rawTotalItems,
          hasReliableTotal: true,
          perPage: firstParsed.maxPageItems || 14,
          expectedPages: 1,
          minExpectedPagesFromFirstCount: 1,
          actualStartPage,
          pageOffset: actualStartPage === 0 ? -1 : 0
        };
      }
    }

    const firstCount = firstParsed.items.length;
    const explicitMaxPage = firstParsed.hasMaxPageItems ? firstParsed.maxPageItems : 0;
    const hasReliableTotal = firstParsed.hasTotalItems && firstParsed.rawTotalItems > 0;
    const totalReported = hasReliableTotal ? firstParsed.rawTotalItems : firstCount;
    const perPage =
      explicitMaxPage > 0 && firstCount > 0
        ? Math.min(firstCount, explicitMaxPage)
        : Math.max(1, firstCount || explicitMaxPage || 14);
    const expectedPages = hasReliableTotal ? Math.max(1, Math.ceil(totalReported / perPage)) : 1;
    const minExpectedPagesFromFirstCount =
      hasReliableTotal && firstCount > 0 ? Math.max(1, Math.ceil(totalReported / firstCount)) : expectedPages;

    return {
      ok: true,
      envelopeValid: true,
      items: firstParsed.items,
      preFetchedLogicalPage2,
      totalReported,
      hasReliableTotal,
      perPage,
      expectedPages,
      minExpectedPagesFromFirstCount,
      actualStartPage,
      pageOffset: actualStartPage === 0 ? -1 : 0
    };
  };

  // Per-section genre param discovery shared safely across concurrent category probes
  const sectionGenreDiscovery = {
    movie: {
      useGenreParam: Boolean(resumeState?.vod?.useGenreParam),
      categoryFilterConfirmed: Boolean(resumeState?.vod?.useGenreParam),
      genreProbeCount: 0
    },
    series: {
      useGenreParam: Boolean(resumeState?.series?.useGenreParam),
      categoryFilterConfirmed: Boolean(resumeState?.series?.useGenreParam),
      genreProbeCount: 0
    }
  };

  // Unified Dynamic Shared Worker Pool:
  // Supports dynamic task injection (`probe_cat` & `fetch_page`), fair-share balancing between Movies & Series,
  // zero blocking cooldowns while holding worker slots, deduplicated dispatch keys, and abort-safe wakeup.
  const runDynamicSharedPool = async (
    seedFn: (api: {
      enqueueTasks: (tasks: SharedPoolPageTask[], front?: boolean) => void;
      clearQueryKey: (task: SharedPoolPageTask) => void;
      hasSectionWork: (sec: 'movie' | 'series') => boolean;
      emitTelemetryNow: () => void;
      createTaskSignal: (section: 'movie' | 'series', categoryId: string, page: number, hardTimeoutMs?: number) => { reqSignal: AbortSignal; cleanup: () => void };
    }) => Promise<void>
  ) => {
    const readyQueue: SharedPoolPageTask[] = [];
    const delayedQueue: SharedPoolPageTask[] = [];
    const activeCatCounts = new Map<string, number>();
    const activeSectionCounts = { movie: 0, series: 0 };
    let activeGlobalCount = 0;
    let activeDistinctCategories = 0;
    let openProducers = 1; // initial seedFn counts as 1 producer until it resolves

    const waiters = new Set<() => void>();
    const activeInFlightReqs = new Map<
      string,
      { startedAt: number; section: 'movie' | 'series'; categoryId: string; page: number; controller: AbortController }
    >();
    let lastWatchdogActionAt = 0;

    const createTaskSignal = (
      section: 'movie' | 'series',
      categoryId: string,
      page: number,
      hardTimeoutMs = 25000
    ): { reqSignal: AbortSignal; cleanup: () => void } => {
      const ctrl = new AbortController();
      const key = `${section}:${categoryId}:${page}:${Math.random().toString(36).slice(2, 7)}`;
      const onOuterAbort = () => ctrl.abort();
      if (signal?.aborted) ctrl.abort();
      else signal?.addEventListener('abort', onOuterAbort, { once: true });
      const timer = setTimeout(() => {
        if (!signal?.aborted) ctrl.abort();
      }, hardTimeoutMs);
      activeInFlightReqs.set(key, { startedAt: Date.now(), section, categoryId, page, controller: ctrl });
      return {
        reqSignal: ctrl.signal,
        cleanup: () => {
          clearTimeout(timer);
          signal?.removeEventListener('abort', onOuterAbort);
          activeInFlightReqs.delete(key);
        }
      };
    };

    const computeSectionSnapshot = (sec: 'movie' | 'series'): StalkerSectionLivePageStats => {
      const prefix = sec === 'movie' ? 'vod:' : 'series:';
      let failed = 0;
      for (const fk of failedPageKeys) {
        if (fk.startsWith(prefix)) failed++;
      }
      let retrying = 0;
      for (const dt of delayedQueue) {
        if (dt.section === sec) retrying++;
      }
      let queuedOrActive = activeSectionCounts[sec];
      for (const rt of readyQueue) {
        if (rt.section === sec) queuedOrActive++;
      }
      let knownTotal = 0;
      const catPrefix = `${sec}:`;
      for (const [k, v] of knownPagesByCatKey.entries()) {
        if (k.startsWith(catPrefix)) knownTotal += v;
      }
      const completed = sectionSucceededPageKeys[sec].size;
      const isDone = sec === 'movie' ? vodComplete : seriesComplete;
      const effectiveTotal = Math.max(knownTotal, completed + failed + retrying + queuedOrActive);
      const remaining = isDone
        ? 0
        : Math.max(queuedOrActive, Math.max(0, effectiveTotal - completed - failed - retrying));
      return {
        startedAt: sectionStartedAt[sec],
        endedAt: sectionEndedAt[sec],
        completed: isDone,
        completedPages: completed,
        remainingPages: remaining,
        failedPages: failed,
        retryingPages: retrying,
        totalKnownPages: effectiveTotal
      };
    };

    const emitTelemetrySnapshot = (force = false) => {
      if (!options.onTelemetry) return;
      const now = Date.now();
      if (!force && now - lastTelemetryEmitAt < 350) return;
      lastTelemetryEmitAt = now;
      try {
        options.onTelemetry({
          movie: computeSectionSnapshot('movie'),
          series: computeSectionSnapshot('series'),
          watchdog: latestWatchdogDiag
        });
      } catch {}
    };

    const updatePendingMetric = () => {
      pendingTaskCount = readyQueue.length + delayedQueue.length;
    };

    const notifyScheduler = () => {
      updatePendingMetric();
      emitTelemetrySnapshot(false);
      if (waiters.size === 0) return;
      const list = Array.from(waiters);
      waiters.clear();
      for (const fn of list) {
        try { fn(); } catch {}
      }
    };

    const makeFetchQueryKey = (task: SharedPoolPageTask): string => {
      const apiPage = task.logicalPage + task.pageOffset;
      return `${task.reqType}|${task.categoryId}|g=${task.useGenreParam ? 1 : 0}|fb=${task.inVodFallback ? 1 : 0}|p=${apiPage}`;
    };

    const makeProbeKey = (task: SharedPoolPageTask): string =>
      `probe|${task.section}|${task.reqType}|${task.categoryId}|fb=${task.inVodFallback ? 1 : 0}`;

    const clearQueryKey = (task: SharedPoolPageTask) => {
      if (task.taskKind === 'probe_cat') {
        dispatchedProbeKeys.delete(makeProbeKey(task));
      } else {
        dispatchedQueryKeys.delete(makeFetchQueryKey(task));
      }
    };

    const enqueueTasks = (tasks: SharedPoolPageTask[], front = false) => {
      if (!tasks || tasks.length === 0) return;
      let added = 0;
      for (const t of tasks) {
        if (abortedCats.has(t.categoryKey)) continue;
        if (t.taskKind === 'probe_cat') {
          const pKey = makeProbeKey(t);
          if (t.attempt === 0 && dispatchedProbeKeys.has(pKey)) {
            duplicateRequestsSkipped++;
            continue;
          }
          dispatchedProbeKeys.add(pKey);
        } else {
          const qKey = makeFetchQueryKey(t);
          if (t.attempt === 0 && dispatchedQueryKeys.has(qKey)) {
            duplicateRequestsSkipped++;
            continue;
          }
          dispatchedQueryKeys.add(qKey);
        }
        if (front) readyQueue.unshift(t);
        else readyQueue.push(t);
        added++;
      }
      if (added > 0) notifyScheduler();
    };

    const purgeAbortedQueues = () => {
      for (let i = readyQueue.length - 1; i >= 0; i--) {
        if (abortedCats.has(readyQueue[i].categoryKey)) {
          readyQueue.splice(i, 1);
        }
      }
      for (let i = delayedQueue.length - 1; i >= 0; i--) {
        if (abortedCats.has(delayedQueue[i].categoryKey)) {
          delayedQueue.splice(i, 1);
        }
      }
    };

    const promoteDelayed = () => {
      const now = Date.now();
      for (let i = delayedQueue.length - 1; i >= 0; i--) {
        if (delayedQueue[i].nextAttemptAt <= now) {
          const [t] = delayedQueue.splice(i, 1);
          if (!abortedCats.has(t.categoryKey)) {
            readyQueue.push(t);
          }
        }
      }
    };

    const pickEligibleTask = (): SharedPoolPageTask | null => {
      promoteDelayed();
      purgeAbortedQueues();
      updatePendingMetric();

      if (readyQueue.length === 0) return null;
      // Check cooldown & global cap BEFORE acquiring any worker or category slot
      if (Date.now() < adaptive.cooldownUntil) return null;
      if (activeGlobalCount >= adaptive.currentGlobal) return null;

      // Fair-share worker scheduling between Movies and Series:
      const movieActive = activeSectionCounts.movie || 0;
      const seriesActive = activeSectionCounts.series || 0;
      let hasMovie = false;
      let hasSeries = false;
      for (let i = 0; i < readyQueue.length; i++) {
        if (readyQueue[i].section === 'movie') hasMovie = true;
        else hasSeries = true;
        if (hasMovie && hasSeries) break;
      }

      const preferredSection: 'movie' | 'series' | null =
        hasMovie && hasSeries
          ? movieActive <= seriesActive ? 'movie' : 'series'
          : hasMovie ? 'movie' : hasSeries ? 'series' : null;

      const tryPickForSection = (targetSec: 'movie' | 'series' | null): SharedPoolPageTask | null => {
        for (let i = 0; i < readyQueue.length; i++) {
          const cand = readyQueue[i];
          if (targetSec && cand.section !== targetSec) continue;

          if (cand.isWildcard) {
            readyQueue.splice(i, 1);
            return cand;
          }
          if (cand.taskKind === 'probe_cat') {
            // Allow category probes to feed pagination smoothly without starving page fetches
            const secPageCount = readyQueue.reduce((acc, q) => acc + (q.section === cand.section && q.taskKind !== 'probe_cat' ? 1 : 0), 0);
            if (activeDistinctCategories < adaptive.currentCategory + 2 || secPageCount < 6) {
              readyQueue.splice(i, 1);
              return cand;
            }
            continue;
          }
          const catActive = activeCatCounts.get(cand.categoryKey) || 0;
          const perCatOk = catActive < adaptive.currentPerCat;
          const catCapOk = catActive > 0 || activeDistinctCategories < adaptive.currentCategory;
          if (perCatOk && catCapOk) {
            readyQueue.splice(i, 1);
            return cand;
          }
        }
        return null;
      };

      if (preferredSection) {
        const picked = tryPickForSection(preferredSection);
        if (picked) return picked;
      }
      const fallback = tryPickForSection(null);
      if (fallback) return fallback;

      // Deadlock-breaker: if activeGlobalCount === 0 but readyQueue has tasks blocked only by strict category heuristic, pop index 0!
      if (activeGlobalCount === 0 && readyQueue.length > 0) {
        return readyQueue.shift() || null;
      }
      return null;
    };

    const releaseSlots = (catKey: string, sec: 'movie' | 'series') => {
      activeGlobalCount = Math.max(0, activeGlobalCount - 1);
      activeSectionCounts[sec] = Math.max(0, activeSectionCounts[sec] - 1);
      const prev = activeCatCounts.get(catKey) || 0;
      const next = Math.max(0, prev - 1);
      if (next === 0) {
        activeCatCounts.delete(catKey);
        if (prev > 0) activeDistinctCategories = Math.max(0, activeDistinctCategories - 1);
      } else {
        activeCatCounts.set(catKey, next);
      }
    };

    const waitForSlotOrTimer = async () => {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      let earliestWake = 150;
      const now = Date.now();
      if (adaptive.cooldownUntil > now) {
        const cdRem = Math.max(15, adaptive.cooldownUntil - now);
        if (cdRem < earliestWake) earliestWake = cdRem;
      }
      for (const dt of delayedQueue) {
        const rem = Math.max(10, dt.nextAttemptAt - now);
        if (rem < earliestWake) earliestWake = rem;
      }
      await new Promise<void>((resolve, reject) => {
        let settled = false;
        let timerId: ReturnType<typeof setTimeout> | null = null;
        const cleanup = () => {
          waiters.delete(onWake);
          if (timerId) {
            clearTimeout(timerId);
            timerId = null;
          }
          if (signal) {
            signal.removeEventListener('abort', onAbort);
          }
        };
        const onWake = () => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve();
        };
        const onAbort = () => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(new DOMException('Aborted', 'AbortError'));
        };
        waiters.add(onWake);
        if (signal) {
          signal.addEventListener('abort', onAbort, { once: true });
        }
        timerId = setTimeout(onWake, earliestWake);
      });
    };

    const executeProbeCatTask = async (task: SharedPoolPageTask) => {
      const sec = task.section;
      const reqType = task.reqType;
      const auditMap = sec === 'movie' ? vodAuditMap : seriesAuditMap;
      const genreState = sectionGenreDiscovery[sec];
      const effectiveUseGenre = !task.inVodFallback && (task.useGenreParam ?? genreState.useGenreParam);
      let baseQuery = buildOrderedCategoryQuery(reqType, task.categoryId, effectiveUseGenre);

      const probeGuardFactory = (pageNum: number) => createTaskSignal(sec, task.categoryId, pageNum, 25000);
      let first = await probeFirstPage(reqType, baseQuery, probeGuardFactory);

      if (!task.inVodFallback && !effectiveUseGenre && first.ok && first.envelopeValid && first.items.length > 0) {
        genreState.categoryFilterConfirmed = true;
      }

      if (
        !task.inVodFallback &&
        first.ok &&
        first.envelopeValid &&
        first.items.length === 0 &&
        !genreState.useGenreParam &&
        !genreState.categoryFilterConfirmed &&
        genreState.genreProbeCount < 2
      ) {
        genreState.genreProbeCount++;
        genreFallbackRequestsCount++;
        const altQuery = buildOrderedCategoryQuery(reqType, task.categoryId, true);
        const altFirst = await probeFirstPage(reqType, altQuery, probeGuardFactory);
        const altSig = altFirst.items.length > 0 ? pageQuickSignature(altFirst.items) : '';
        const looksUnfiltered = Boolean(task.wildcardSig) && altSig === task.wildcardSig;
        if (altFirst.ok && altFirst.items.length > 0 && !looksUnfiltered) {
          first = altFirst;
          baseQuery = altQuery;
          genreState.useGenreParam = true;
          options.onCheckpoint?.({
            mediaType: sec,
            categoryId: task.categoryId,
            useGenreParam: true
          });
        } else if (!altFirst.ok || !altFirst.envelopeValid) {
          first = altFirst;
        }
      }

      if (!first.ok || !first.envelopeValid) {
        const prevStatus = auditMap.get(task.categoryId)?.status;
        if (task.inVodFallback && prevStatus === 'empty_confirmed' && seriesById.size > 0) {
          return;
        }
        const savedCount = completedCountByCatKey.get(task.categoryKey) || 0;
        auditMap.set(task.categoryId, {
          category_id: task.categoryId,
          category_name: task.categoryName,
          status: savedCount > 0 ? 'partial' : 'failed',
          itemsCount: savedCount,
          failedPages: [first.actualStartPage]
        });
        let fSet = failedPagesByCatKey.get(task.categoryKey);
        if (!fSet) {
          fSet = new Set<number>();
          failedPagesByCatKey.set(task.categoryKey, fSet);
        }
        fSet.add(first.actualStartPage);
        failedPageKeys.add(`${reqType}:${task.categoryId}:${first.actualStartPage}`);
        options.onCheckpoint?.({
          mediaType: sec,
          categoryId: task.categoryId,
          page: first.actualStartPage,
          pageFailed: true,
          failedPage: first.actualStartPage,
          useGenreParam: effectiveUseGenre
        });
        return;
      }

      if (first.items.length === 0) {
        auditMap.set(task.categoryId, {
          category_id: task.categoryId,
          category_name: task.categoryName,
          status: 'empty_confirmed',
          itemsCount: 0,
          failedPages: []
        });
        options.onCheckpoint?.({
          mediaType: sec,
          categoryId: task.categoryId,
          totalReported: 0,
          perPage: first.perPage,
          startPage: first.actualStartPage,
          pageOffset: first.pageOffset,
          expectedPages: 1,
          categoryCompleted: true,
          emptyConfirmed: true,
          pageSaved: true
        });
        return;
      }

      const completedPageSet = task.completedPageSet || new Set<number>();
      let catMatched = 0;

      // Mark page 1 & optional prefetched page 2 in dispatchedQueryKeys so workers never duplicate them
      dispatchedQueryKeys.add(`${reqType}|${task.categoryId}|g=${effectiveUseGenre || genreState.useGenreParam ? 1 : 0}|fb=${task.inVodFallback ? 1 : 0}|p=${1 + first.pageOffset}`);
      if (first.preFetchedLogicalPage2) {
        dispatchedQueryKeys.add(`${reqType}|${task.categoryId}|g=${effectiveUseGenre || genreState.useGenreParam ? 1 : 0}|fb=${task.inVodFallback ? 1 : 0}|p=${2 + first.pageOffset}`);
      }

      const firstSig = pageQuickSignature(first.items);

      if (!completedPageSet.has(1)) {
        catMatched += await consumePageItemsSync(sec, first.items, {
          fallbackCatId: task.categoryId,
          catOrderIdx: task.catOrderIdx,
          logicalPage: 1,
          perPage: first.perPage,
          totalExpected: first.totalReported,
          onlySeriesFlag: task.onlySeriesFlag,
          inVodFallback: task.inVodFallback,
          recordPageCheckpoint: false
        });
        succeededPagesCount++;
        recordRealProgress(sec, `${task.categoryId}:1`);
        failedPageKeys.delete(`${reqType}:${task.categoryId}:1`);
        lastProcessedPage = { mediaType: reqType, categoryId: task.categoryId, page: 1 };
        options.onCheckpoint?.({
          mediaType: sec,
          categoryId: task.categoryId,
          page: 1,
          totalReported: first.totalReported,
          perPage: first.perPage,
          startPage: first.actualStartPage,
          expectedPages: first.expectedPages,
          pageOffset: first.pageOffset,
          firstPageSignature: firstSig,
          useGenreParam: effectiveUseGenre || genreState.useGenreParam,
          pageSaved: true
        });
      }

      knownPagesByCatKey.set(
        task.categoryKey,
        Math.max(knownPagesByCatKey.get(task.categoryKey) || 1, first.hasReliableTotal ? first.expectedPages : 1)
      );

      if (first.preFetchedLogicalPage2 && !completedPageSet.has(2)) {
        catMatched += await consumePageItemsSync(sec, first.preFetchedLogicalPage2, {
          fallbackCatId: task.categoryId,
          catOrderIdx: task.catOrderIdx,
          logicalPage: 2,
          perPage: first.perPage,
          totalExpected: first.totalReported,
          onlySeriesFlag: task.onlySeriesFlag,
          inVodFallback: task.inVodFallback,
          recordPageCheckpoint: false
        });
        succeededPagesCount++;
        recordRealProgress(sec, `${task.categoryId}:2`);
        failedPageKeys.delete(`${reqType}:${task.categoryId}:2`);
        lastProcessedPage = { mediaType: reqType, categoryId: task.categoryId, page: 2 };
        options.onCheckpoint?.({
          mediaType: sec,
          categoryId: task.categoryId,
          page: 2,
          totalReported: first.totalReported,
          perPage: first.perPage,
          expectedPages: first.expectedPages,
          pageOffset: first.pageOffset,
          pageSaved: true
        });
      }

      completedCountByCatKey.set(
        task.categoryKey,
        (completedCountByCatKey.get(task.categoryKey) || 0) + catMatched
      );
      expectedCountsByCatKey.set(task.categoryKey, Math.max(first.totalReported, catMatched));

      const startFrom = first.preFetchedLogicalPage2 ? 3 : 2;
      const followUpTasks: SharedPoolPageTask[] = [];
      const usedGenreFinal = effectiveUseGenre || genreState.useGenreParam;

      if (first.hasReliableTotal && first.expectedPages > 1) {
        for (let p = startFrom; p <= first.expectedPages; p++) {
          if (completedPageSet.has(p)) continue;
          followUpTasks.push({
            taskKind: 'fetch_page',
            taskId: `${task.categoryKey}:${p}`,
            section: sec,
            categoryKey: task.categoryKey,
            categoryId: task.categoryId,
            categoryName: task.categoryName,
            catOrderIdx: task.catOrderIdx,
            reqType,
            baseQuery,
            logicalPage: p,
            pageOffset: first.pageOffset,
            perPage: first.perPage,
            hasReliableTotal: true,
            minExpectedPagesFromFirstCount: first.minExpectedPagesFromFirstCount,
            expectedPages: first.expectedPages,
            totalReported: first.totalReported,
            firstPageSignature: firstSig,
            onlySeriesFlag: task.onlySeriesFlag,
            inVodFallback: task.inVodFallback,
            useGenreParam: usedGenreFinal,
            attempt: 0,
            maxAttempts: 6,
            nextAttemptAt: 0
          });
        }
      } else if (!first.hasReliableTotal && first.items.length >= Math.max(10, Math.floor(first.perPage * 0.8))) {
        // Portal omitted `total_items`, yet returned a full page: probe next page iteratively!
        let nextP = startFrom;
        while (completedPageSet.has(nextP) && nextP < 500) nextP++;
        if (nextP <= 500) {
          followUpTasks.push({
            taskKind: 'fetch_page',
            taskId: `${task.categoryKey}:${nextP}`,
            section: sec,
            categoryKey: task.categoryKey,
            categoryId: task.categoryId,
            categoryName: task.categoryName,
            catOrderIdx: task.catOrderIdx,
            reqType,
            baseQuery,
            logicalPage: nextP,
            pageOffset: first.pageOffset,
            perPage: first.perPage,
            hasReliableTotal: false,
            minExpectedPagesFromFirstCount: 1,
            expectedPages: nextP,
            totalReported: first.totalReported,
            firstPageSignature: firstSig,
            onlySeriesFlag: task.onlySeriesFlag,
            inVodFallback: task.inVodFallback,
            useGenreParam: usedGenreFinal,
            attempt: 0,
            maxAttempts: 5,
            nextAttemptAt: 0
          });
        }
      }

      if (followUpTasks.length > 0) {
        auditMap.set(task.categoryId, {
          category_id: task.categoryId,
          category_name: task.categoryName,
          status: 'partial',
          itemsCount: Math.max(catMatched, completedCountByCatKey.get(task.categoryKey) || 0),
          failedPages: []
        });
        enqueueTasks(followUpTasks);
      } else {
        const finalCount = Math.max(first.totalReported, completedCountByCatKey.get(task.categoryKey) || 0);
        auditMap.set(task.categoryId, {
          category_id: task.categoryId,
          category_name: task.categoryName,
          status: 'complete',
          itemsCount: finalCount,
          failedPages: []
        });
        options.onCheckpoint?.({
          mediaType: sec,
          categoryId: task.categoryId,
          totalReported: first.totalReported,
          perPage: first.perPage,
          startPage: first.actualStartPage,
          pageOffset: first.pageOffset,
          expectedPages: first.expectedPages,
          categoryCompleted: true
        });
      }
    };

    const workerCount = adaptive.baseGlobal;
    const workers = Array.from({ length: workerCount }, async () => {
      while (true) {
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        await waitWhileStalkerPaused(signal);

        const task = pickEligibleTask();
        if (!task) {
          const allEmpty =
            readyQueue.length === 0 &&
            delayedQueue.length === 0 &&
            activeGlobalCount === 0 &&
            openProducers === 0;
          if (allEmpty) break;
          await waitForSlotOrTimer();
          continue;
        }

        activeGlobalCount++;
        activeSectionCounts[task.section]++;
        activeWorkersCount = activeGlobalCount;
        if (activeWorkersCount > peakWorkersCount) peakWorkersCount = activeWorkersCount;
        const prevCatActive = activeCatCounts.get(task.categoryKey) || 0;
        activeCatCounts.set(task.categoryKey, prevCatActive + 1);
        if (prevCatActive === 0) activeDistinctCategories++;

        try {
          if (task.taskKind === 'probe_cat') {
            try {
              await executeProbeCatTask(task);
              releaseSlots(task.categoryKey, task.section);
              activeWorkersCount = activeGlobalCount;
            } catch (err: any) {
              releaseSlots(task.categoryKey, task.section);
              activeWorkersCount = activeGlobalCount;
              if (err?.name === 'AbortError' || signal?.aborted) {
                notifyScheduler();
                throw err;
              }
            }
            notifyScheduler();
            continue;
          }

          let requestItems: any[] = [];
          let requestTotal = task.totalReported;
          let succeeded = false;
          let errorMsg = '';

          const reqGuard = createTaskSignal(task.section, task.categoryId, task.logicalPage, 25000);
          try {
            if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
            const apiPage = String(task.logicalPage + task.pageOffset);
            const rawRes = await stalkerRequest(
              portalUrl,
              macAddress,
              { ...task.baseQuery, p: apiPage },
              getFreshToken(),
              reqGuard.reqSignal
            );
            const parsed = extractStalkerList(rawRes);
            markPageParsed(task.reqType, parsed);
            if (!parsed.recognizedEnvelope) {
              throw new Error('Unrecognized Stalker list response envelope');
            }
            if (
              parsed.items.length === 0 &&
              task.hasReliableTotal &&
              task.logicalPage < task.minExpectedPagesFromFirstCount
            ) {
              throw new Error('Transient empty page inside reported range');
            }
            requestItems = parsed.items;
            if (parsed.hasTotalItems && parsed.rawTotalItems > requestTotal) {
              requestTotal = parsed.rawTotalItems;
            }
            succeeded = true;
          } catch (err: any) {
            if (signal?.aborted) {
              reqGuard.cleanup();
              releaseSlots(task.categoryKey, task.section);
              activeWorkersCount = activeGlobalCount;
              notifyScheduler();
              throw err;
            }
            if (err?.name === 'AbortError') {
              errorMsg = 'Request timeout after 25000ms';
            } else {
              errorMsg = String(err?.message || 'Request failed');
            }
          } finally {
            reqGuard.cleanup();
          }

          // Release global & category slots IMMEDIATELY before backoff scheduling or downstream queue ops
          releaseSlots(task.categoryKey, task.section);
          activeWorkersCount = activeGlobalCount;

          if (succeeded) {
            adaptive.onSuccess();
            succeededPagesCount++;
            recordRealProgress(task.section, `${task.categoryId}:${task.logicalPage}`);
            failedPageKeys.delete(`${task.reqType}:${task.categoryId}:${task.logicalPage}`);
            lastProcessedPage = { mediaType: task.reqType, categoryId: task.categoryId, page: task.logicalPage };

            if (
              requestItems.length === 0 &&
              (!task.hasReliableTotal || task.logicalPage > task.minExpectedPagesFromFirstCount)
            ) {
              const emptyCnt = (trailingEmptyCounts.get(task.categoryKey) || 0) + 1;
              trailingEmptyCounts.set(task.categoryKey, emptyCnt);
              if (!task.hasReliableTotal || emptyCnt >= 2) {
                abortedCats.add(task.categoryKey);
              }
              options.onCheckpoint?.({
                mediaType: task.section,
                categoryId: task.categoryId,
                page: task.logicalPage,
                totalReported: requestTotal,
                perPage: task.perPage,
                expectedPages: task.expectedPages,
                pageSaved: true
              });
              notifyScheduler();
              continue;
            }

            if (
              requestItems.length > 0 &&
              task.logicalPage <= 4 &&
              task.firstPageSignature &&
              pageQuickSignature(requestItems) === task.firstPageSignature
            ) {
              const dupCnt = (duplicateFirstCounts.get(task.categoryKey) || 0) + 1;
              duplicateFirstCounts.set(task.categoryKey, dupCnt);
              if (dupCnt >= 3) {
                abortedCats.add(task.categoryKey);
              }
              notifyScheduler();
              continue;
            }

            trailingEmptyCounts.delete(task.categoryKey);
            if (requestItems.length > 0) {
              const matched = await consumePageItemsSync(task.section, requestItems, {
                fallbackCatId: task.isWildcard ? undefined : task.categoryId,
                catOrderIdx: task.catOrderIdx,
                logicalPage: task.logicalPage,
                perPage: task.perPage,
                totalExpected: requestTotal,
                deferUncatInWildcard: Boolean(task.isWildcard && (task.section === 'movie' ? vodCategories.length > 0 : seriesCategories.length > 0)),
                onlySeriesFlag: task.onlySeriesFlag,
                inVodFallback: task.inVodFallback,
                recordPageCheckpoint: false
              });
              completedCountByCatKey.set(
                task.categoryKey,
                (completedCountByCatKey.get(task.categoryKey) || 0) + matched
              );

              // Iterative next-page enqueue when portal omits total_items
              if (
                !task.hasReliableTotal &&
                !task.retryOnly &&
                !abortedCats.has(task.categoryKey) &&
                requestItems.length >= Math.max(10, Math.floor(task.perPage * 0.8)) &&
                task.logicalPage < 500
              ) {
                knownPagesByCatKey.set(task.categoryKey, Math.max(knownPagesByCatKey.get(task.categoryKey) || 1, task.logicalPage + 1));
                enqueueTasks([{
                  ...task,
                  taskKind: 'fetch_page',
                  taskId: `${task.categoryKey}:${task.logicalPage + 1}`,
                  logicalPage: task.logicalPage + 1,
                  expectedPages: Math.max(task.expectedPages, task.logicalPage + 1),
                  attempt: 0,
                  nextAttemptAt: 0
                }]);
              }
            }

            options.onCheckpoint?.({
              mediaType: task.section,
              categoryId: task.categoryId,
              page: task.logicalPage,
              totalReported: requestTotal,
              perPage: task.perPage,
              expectedPages: task.expectedPages,
              pageOffset: task.pageOffset,
              pageSaved: true
            });
          } else {
            const isRateLimit = adaptive.onError(errorMsg);
            const isNetworkOrDns = /unable to resolve|unknownhost|no address|failed to fetch|failed to connect|network|econn|enotfound|eai_again|err_name_not_resolved|timeout|500|502|503|504/i.test(errorMsg);
            if (adaptive.currentGlobal < minAdaptiveGlobal) {
              minAdaptiveGlobal = adaptive.currentGlobal;
            }
            if (task.attempt + 1 < task.maxAttempts && !abortedCats.has(task.categoryKey)) {
              totalRetriesCount++;
              const baseDelay = isRateLimit ? 1400 : isNetworkOrDns ? 1000 : 350;
              const delayMs = Math.min(
                14000,
                baseDelay * Math.pow(2, Math.min(task.attempt, 4)) + Math.floor(Math.random() * 250)
              );
              task.attempt += 1;
              task.nextAttemptAt = Date.now() + delayMs;
              delayedQueue.push(task);
            } else {
              let fSet = failedPagesByCatKey.get(task.categoryKey);
              if (!fSet) {
                fSet = new Set<number>();
                failedPagesByCatKey.set(task.categoryKey, fSet);
              }
              fSet.add(task.logicalPage);
              failedPageKeys.add(`${task.reqType}:${task.categoryId}:${task.logicalPage}`);
              lastProcessedPage = { mediaType: task.reqType, categoryId: task.categoryId, page: task.logicalPage };
              options.onCheckpoint?.({
                mediaType: task.section,
                categoryId: task.categoryId,
                page: task.logicalPage,
                pageFailed: true,
                failedPage: task.logicalPage,
                totalReported: requestTotal,
                perPage: task.perPage,
                expectedPages: task.expectedPages,
                pageOffset: task.pageOffset
              });
            }
          }

          notifyScheduler();
        } catch (unexpectedWorkerErr: any) {
          if (unexpectedWorkerErr?.name === 'AbortError' || signal?.aborted) {
            throw unexpectedWorkerErr;
          }
          // Defensive: never leave a worker slot leaked or crash remaining workers
          if (activeGlobalCount > 0) {
            releaseSlots(task.categoryKey, task.section);
            activeWorkersCount = activeGlobalCount;
          }
          notifyScheduler();
        }
      }
    });

    // 60-Second Internal Stall Watchdog: diagnoses true cause before taking surgical non-destructive action
    const watchdogTimer = setInterval(() => {
      if (signal?.aborted) return;
      const now = Date.now();
      const idleMs = now - lastProgressEpoch;
      emitTelemetrySnapshot(false);
      if (idleMs < 60000 || now - lastWatchdogActionAt < 30000) return;

      lastWatchdogActionAt = now;
      const externalDbPending = options.getExternalBackpressureCount?.() || 0;
      let oldestReqAge = 0;
      const stuckReqs: AbortController[] = [];
      for (const req of activeInFlightReqs.values()) {
        const age = now - req.startedAt;
        if (age > oldestReqAge) oldestReqAge = age;
        if (age >= 24000) stuckReqs.push(req.controller);
      }

      let diag: StalkerWatchdogDiagnostic;
      if (stuckReqs.length > 0) {
        for (const c of stuckReqs) {
          try { c.abort(); } catch {}
        }
        diag = {
          detectedAt: now,
          idleMs,
          reasonCode: 'hanging_request',
          message: `تم رصد ${stuckReqs.length} طلب معلق تجاوز المهلة، تمت إعادة جدولته دون إيقاف البقية`,
          actionTaken: 'aborted_stuck_requests_for_retry'
        };
      } else if (externalDbPending > 0 || pendingBatchCallbacks > 0) {
        diag = {
          detectedAt: now,
          idleMs,
          reasonCode: 'db_persistence',
          message: `بطء في حفظ البيانات محلياً (${externalDbPending} عمليات انتظار)`,
          actionTaken: 'monitoring_idb_flush_nonblocking'
        };
      } else if (activeInFlightReqs.size > 0 && oldestReqAge < 24000) {
        // Slow server response alone is NOT treated as stall; keep requests running safely
        diag = {
          detectedAt: now,
          idleMs,
          reasonCode: 'slow_server',
          message: 'استجابة الخادم بطيئة حالياً ولكن الطلبات ما زالت نشطة',
          actionTaken: 'kept_active_requests_running'
        };
      } else if (delayedQueue.length > 0 && readyQueue.length === 0) {
        for (const dt of delayedQueue) {
          if (dt.nextAttemptAt > now + 2000) dt.nextAttemptAt = now + 500;
        }
        if (adaptive.cooldownUntil > now + 1500) adaptive.cooldownUntil = now + 200;
        notifyScheduler();
        diag = {
          detectedAt: now,
          idleMs,
          reasonCode: 'retry_backoff',
          message: `${delayedQueue.length} صفحات تنتظر إعادة المحاولة — تم تسريع الجدولة`,
          actionTaken: 'accelerated_retry_queue_and_woke_workers'
        };
      } else if (adaptive.rateLimit429Count > 0 || perfCollector.errorCounts.size > 0) {
        adaptive.currentGlobal = Math.max(2, Math.floor(adaptive.currentGlobal * 0.5));
        if (adaptive.cooldownUntil <= now) adaptive.cooldownUntil = 0;
        notifyScheduler();
        diag = {
          detectedAt: now,
          idleMs,
          reasonCode: 'connection_issue',
          message: 'تباطؤ بسبب أخطاء الشبكة أو 429 — تم خفض التوازي مؤقتاً',
          actionTaken: 'reduced_concurrency_and_woke_workers'
        };
      } else {
        adaptive.cooldownUntil = 0;
        notifyScheduler();
        diag = {
          detectedAt: now,
          idleMs,
          reasonCode: 'scheduler_stall',
          message: 'تم رصد توقف مؤقت في الطابور وتم إيقاظ العمال تلقائياً',
          actionTaken: 'reset_cooldown_and_woke_scheduler'
        };
      }

      latestWatchdogDiag = diag;
      try { options.onWatchdog?.(diag); } catch {}
      emitTelemetrySnapshot(true);
    }, 5000);

    const hasSectionWork = (sec: 'movie' | 'series'): boolean => {
      if (activeSectionCounts[sec] > 0) return true;
      for (const rt of readyQueue) {
        if (rt.section === sec) return true;
      }
      for (const dt of delayedQueue) {
        if (dt.section === sec) return true;
      }
      return false;
    };

    const seedPromise = (async () => {
      try {
        await seedFn({
          enqueueTasks,
          clearQueryKey,
          hasSectionWork,
          emitTelemetryNow: () => emitTelemetrySnapshot(true),
          createTaskSignal
        });
      } finally {
        openProducers = Math.max(0, openProducers - 1);
        notifyScheduler();
      }
    })();

    try {
      await Promise.all([seedPromise, ...workers]);
    } finally {
      clearInterval(watchdogTimer);
      activeWorkersCount = 0;
      updatePendingMetric();
      emitTelemetrySnapshot(true);
    }
  };

  const finalizeAudits = (
    section: 'movie' | 'series',
    categories: StalkerCategoryItem[],
    auditMap: Map<string, StalkerCategoryAudit>
  ) => {
    for (const cat of categories) {
      const key = `${section}:${cat.category_id}`;
      const prevAudit = auditMap.get(cat.category_id);
      if (!prevAudit || prevAudit.status === 'complete' || prevAudit.status === 'empty_confirmed') continue;
      const fSet = failedPagesByCatKey.get(key);
      const addedCount = completedCountByCatKey.get(key) || 0;
      const totalCount = Math.max(prevAudit.itemsCount, addedCount);
      const failedArr = fSet ? Array.from(fSet).sort((a, b) => a - b) : prevAudit.failedPages;
      const isCatComplete = failedArr.length === 0 && !abortedCats.has(key);
      auditMap.set(cat.category_id, {
        category_id: cat.category_id,
        category_name: cat.category_name,
        status: isCatComplete ? (totalCount > 0 ? 'complete' : 'empty_confirmed') : (totalCount > 0 ? 'partial' : 'failed'),
        itemsCount: totalCount,
        failedPages: failedArr
      });
      if (isCatComplete) {
        options.onCheckpoint?.({
          mediaType: section,
          categoryId: cat.category_id,
          categoryCompleted: true,
          emptyConfirmed: totalCount === 0
        });
      }
    }
  };

  const buildCategoryResumeOrProbeTasks = (
    section: 'movie' | 'series',
    reqType: 'vod' | 'series',
    categories: StalkerCategoryItem[],
    auditMap: Map<string, StalkerCategoryAudit>,
    wildcardSig: string,
    sectionResume?: StalkerCatalogResumeState['vod'] | StalkerCatalogResumeState['series'],
    forceVodSeriesCheck = false
  ): SharedPoolPageTask[] => {
    const out: SharedPoolPageTask[] = [];
    for (let catOrderIdx = 0; catOrderIdx < categories.length; catOrderIdx++) {
      const cat = categories[catOrderIdx];
      const catResume = !forceVodSeriesCheck ? sectionResume?.categories?.[cat.category_id] : undefined;
      const savedCount = !forceVodSeriesCheck
        ? (sectionResume?.savedCountByCategory?.[cat.category_id] ?? catResume?.savedCount ?? 0)
        : 0;
      const catFailedList = Array.isArray(catResume?.failedPages) ? catResume!.failedPages : [];

      // Skip already verified completed categories (`0` HTTP calls)
      if (
        catResume?.completed &&
        catFailedList.length === 0 &&
        (catResume.emptyConfirmed || (savedCount > 0 && (!catResume.totalReported || savedCount >= catResume.totalReported)))
      ) {
        auditMap.set(cat.category_id, {
          category_id: cat.category_id,
          category_name: cat.category_name,
          status: catResume.emptyConfirmed ? 'empty_confirmed' : 'complete',
          itemsCount: savedCount,
          failedPages: []
        });
        continue;
      }

      const catKey = `${section}:${cat.category_id}`;
      const completedPageSet = new Set<number>(catResume?.completedPages || []);
      const onlySeriesFlag = forceVodSeriesCheck && vodCategoryIds.has(cat.category_id);

      // Fast direct-page resume when Page 1 metadata was already checkpointed: skip probing Page 1!
      if (
        catResume &&
        catResume.expectedPages &&
        catResume.expectedPages > 0 &&
        catResume.perPage &&
        catResume.perPage > 0 &&
        typeof catResume.pageOffset === 'number' &&
        (completedPageSet.size > 0 || catFailedList.length > 0)
      ) {
        const useGenre = Boolean(catResume.useGenreParam ?? sectionResume?.useGenreParam);
        const baseQuery = buildOrderedCategoryQuery(reqType, cat.category_id, useGenre);
        const targetPages = new Set<number>(catFailedList);
        if (!options.retryFailedPagesOnly || targetPages.size === 0) {
          for (let p = 1; p <= catResume.expectedPages; p++) {
            if (!completedPageSet.has(p)) targetPages.add(p);
          }
        }
        const sortedPages = Array.from(targetPages).sort((a, b) => a - b);
        if (sortedPages.length === 0) {
          auditMap.set(cat.category_id, {
            category_id: cat.category_id,
            category_name: cat.category_name,
            status: savedCount > 0 ? 'complete' : 'empty_confirmed',
            itemsCount: savedCount,
            failedPages: []
          });
          options.onCheckpoint?.({
            mediaType: section,
            categoryId: cat.category_id,
            categoryCompleted: true,
            emptyConfirmed: savedCount === 0
          });
          continue;
        }
        auditMap.set(cat.category_id, {
          category_id: cat.category_id,
          category_name: cat.category_name,
          status: 'partial',
          itemsCount: savedCount,
          failedPages: []
        });
        for (const p of sortedPages) {
          out.push({
            taskKind: 'fetch_page',
            taskId: `${catKey}:${p}`,
            section,
            categoryKey: catKey,
            categoryId: cat.category_id,
            categoryName: cat.category_name,
            catOrderIdx,
            reqType,
            baseQuery,
            logicalPage: p,
            pageOffset: catResume.pageOffset,
            perPage: catResume.perPage,
            hasReliableTotal: true,
            minExpectedPagesFromFirstCount: catResume.expectedPages,
            expectedPages: catResume.expectedPages,
            totalReported: catResume.totalReported || savedCount,
            firstPageSignature: catResume.firstPageSignature || '',
            onlySeriesFlag,
            inVodFallback: forceVodSeriesCheck,
            useGenreParam: useGenre,
            attempt: 0,
            maxAttempts: 6,
            nextAttemptAt: 0,
            retryOnly: Boolean(options.retryFailedPagesOnly)
          });
        }
        continue;
      }

      // Otherwise queue a concurrent probe_cat task right inside the unified pool
      out.push({
        taskKind: 'probe_cat',
        taskId: `probe:${catKey}`,
        section,
        categoryKey: catKey,
        categoryId: cat.category_id,
        categoryName: cat.category_name,
        catOrderIdx,
        reqType,
        baseQuery: buildOrderedCategoryQuery(reqType, cat.category_id, Boolean(catResume?.useGenreParam ?? sectionResume?.useGenreParam)),
        logicalPage: 1,
        pageOffset: 0,
        perPage: 14,
        hasReliableTotal: false,
        minExpectedPagesFromFirstCount: 1,
        expectedPages: 1,
        totalReported: 0,
        firstPageSignature: '',
        onlySeriesFlag,
        inVodFallback: forceVodSeriesCheck,
        useGenreParam: Boolean(catResume?.useGenreParam ?? sectionResume?.useGenreParam),
        completedPageSet,
        wildcardSig,
        attempt: 0,
        maxAttempts: 4,
        nextAttemptAt: 0,
        retryOnly: Boolean(options.retryFailedPagesOnly)
      });
    }
    return out;
  };

  let vodComplete = !includeVod || Boolean(resumeState?.vod?.completed);
  let seriesComplete = !includeSeries || Boolean(resumeState?.series?.completed);
  let vodUsedBulkMode = false;
  let seriesUsedBulkMode = false;
  let vodWildcardFailedCount = 0;
  let seriesWildcardFailedCount = 0;

  try {
    const vodHasCategoryResume = Boolean(
      resumeState?.vod?.categories && Object.keys(resumeState.vod.categories).length > 0
    );
    const seriesHasCategoryResume = Boolean(
      resumeState?.series?.categories && Object.keys(resumeState.series.categories).length > 0
    );

    await runTimedPhase('unified_parallel_catalog', 'parallel', async () => {
      const firstProbeRefs: { vod: FirstPageProbeResult | null; series: FirstPageProbeResult | null } = {
        vod: null,
        series: null
      };

      let earlyTimer: ReturnType<typeof setInterval> | null = null;
      await runDynamicSharedPool(async (pool) => {
        const prepareSectionSeed = async (
          section: 'movie' | 'series',
          reqType: 'vod' | 'series',
          categories: StalkerCategoryItem[],
          auditMap: Map<string, StalkerCategoryAudit>,
          sectionResume: StalkerCatalogResumeState['vod'] | StalkerCatalogResumeState['series'] | undefined,
          hasCatResume: boolean
        ) => {
          if (sectionStartedAt[section] === null) {
            sectionStartedAt[section] = Date.now();
          }
          const completedPagesSet = new Set<number>(
            sectionResume?.completedPages ? Array.from(sectionResume.completedPages) : []
          );
          const failedPagesArr = sectionResume?.failedPages ? Array.from(sectionResume.failedPages) : [];

          // Direct wildcard resume if metadata already saved and no category fallback was used
          if (
            !hasCatResume &&
            sectionResume &&
            !sectionResume.wildcardCompleted &&
            sectionResume.expectedPages &&
            sectionResume.expectedPages > 1 &&
            typeof sectionResume.pageOffset === 'number' &&
            sectionResume.perPage &&
            (completedPagesSet.size > 0 || failedPagesArr.length > 0)
          ) {
            if (section === 'movie') vodUsedBulkMode = true;
            else seriesUsedBulkMode = true;
            knownPagesByCatKey.set(`${section}:*`, sectionResume.expectedPages);

            const baseQuery = buildOrderedCategoryQuery(reqType, '*', false);
            const targetPages = new Set<number>(failedPagesArr);
            if (!options.retryFailedPagesOnly || targetPages.size === 0) {
              for (let p = 1; p <= sectionResume.expectedPages; p++) {
                if (!completedPagesSet.has(p)) targetPages.add(p);
              }
            }
            const tasks: SharedPoolPageTask[] = Array.from(targetPages)
              .sort((a, b) => a - b)
              .map((p) => ({
                taskKind: 'fetch_page',
                taskId: `wc:${section}:${p}`,
                section,
                categoryKey: `${section}:*`,
                categoryId: '*',
                categoryName: '*',
                catOrderIdx: 0,
                reqType,
                baseQuery,
                logicalPage: p,
                pageOffset: sectionResume.pageOffset!,
                perPage: sectionResume.perPage!,
                hasReliableTotal: true,
                minExpectedPagesFromFirstCount: sectionResume.expectedPages!,
                expectedPages: sectionResume.expectedPages!,
                totalReported: sectionResume.totalReported || 0,
                firstPageSignature: sectionResume.firstPageSignature || '',
                onlySeriesFlag: false,
                inVodFallback: false,
                attempt: 0,
                maxAttempts: 6,
                nextAttemptAt: 0,
                isWildcard: true,
                retryOnly: Boolean(options.retryFailedPagesOnly)
              }));
            pool.enqueueTasks(tasks, true);
            return;
          }

          if (!hasCatResume) {
            const baseQuery = buildOrderedCategoryQuery(reqType, '*', false);
            const tProbeStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
            const first = await probeFirstPage(
              reqType,
              baseQuery,
              (p) => pool.createTaskSignal(section, '*', p, 25000)
            );
            const firstSig = first.items.length > 0 ? pageQuickSignature(first.items) : '';
            if (section === 'movie') {
              wildcardFirstSigVod = firstSig;
              firstProbeRefs.vod = first;
            } else {
              wildcardFirstSigSeries = firstSig;
              firstProbeRefs.series = first;
            }

            let rejectReason: string | null = null;
            if (!first.ok || !first.envelopeValid || first.items.length === 0) {
              rejectReason = !first.ok || !first.envelopeValid ? 'page1_failed_or_invalid_envelope' : 'page1_empty';
            } else if (categories.length > 0) {
              const catMapRef = section === 'movie' ? vodCatMap : seriesCatMap;
              let missingCatCount = 0;
              for (const it of first.items) {
                const cid = String(it?.category_id ?? it?.cat_genre_id_1 ?? it?.genre_id_1 ?? it?.genre_id ?? '').trim();
                if (!cid || cid === '*' || (cid === '0' && !catMapRef.has('0')) || !catMapRef.has(cid)) {
                  missingCatCount++;
                }
              }
              if (missingCatCount > first.items.length * 0.35 && first.expectedPages > 1) {
                rejectReason = `missing_category_id_on_page1(${missingCatCount}/${first.items.length})`;
                await consumePageItemsSync(section, first.items, {
                  catOrderIdx: 0,
                  logicalPage: 1,
                  perPage: first.perPage,
                  totalExpected: first.totalReported,
                  deferUncatInWildcard: true,
                  recordPageCheckpoint: false
                });
              }
            }

            if (rejectReason) {
              const wastedMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - tProbeStart);
              if (section === 'movie') {
                phase1VodRejectReason = rejectReason;
                phase1VodWastedRequests = 1;
                phase1VodWastedMs = wastedMs;
              } else {
                phase1SeriesRejectReason = rejectReason;
                phase1SeriesWastedRequests = 1;
                phase1SeriesWastedMs = wastedMs;
              }
              for (const c of categories) {
                if (!knownPagesByCatKey.has(`${section}:${c.category_id}`)) {
                  knownPagesByCatKey.set(`${section}:${c.category_id}`, 1);
                }
              }
              const catTasks = buildCategoryResumeOrProbeTasks(section, reqType, categories, auditMap, firstSig, sectionResume, false);
              pool.enqueueTasks(catTasks);
              return;
            }

            // Bulk wildcard accepted! Feed wildcard pages immediately into live pool
            if (section === 'movie') vodUsedBulkMode = true;
            else seriesUsedBulkMode = true;
            knownPagesByCatKey.set(`${section}:*`, Math.max(1, first.expectedPages));

            dispatchedQueryKeys.add(`${reqType}|*|g=0|fb=0|p=${1 + first.pageOffset}`);
            if (first.preFetchedLogicalPage2) {
              dispatchedQueryKeys.add(`${reqType}|*|g=0|fb=0|p=${2 + first.pageOffset}`);
            }

            if (!completedPagesSet.has(1)) {
              await consumePageItemsSync(section, first.items, {
                catOrderIdx: 0,
                logicalPage: 1,
                perPage: first.perPage,
                totalExpected: first.totalReported,
                deferUncatInWildcard: categories.length > 0,
                recordPageCheckpoint: false
              });
              succeededPagesCount++;
              recordRealProgress(section, '*:1');
              lastProcessedPage = { mediaType: reqType, categoryId: '*', page: 1 };
              options.onCheckpoint?.({
                mediaType: section,
                categoryId: '*',
                page: 1,
                perPage: first.perPage,
                totalReported: first.totalReported,
                expectedPages: first.expectedPages,
                pageOffset: first.pageOffset,
                firstPageSignature: firstSig,
                pageSaved: true
              });
            }

            if (first.preFetchedLogicalPage2 && !completedPagesSet.has(2)) {
              await consumePageItemsSync(section, first.preFetchedLogicalPage2, {
                catOrderIdx: 0,
                logicalPage: 2,
                perPage: first.perPage,
                totalExpected: first.totalReported,
                deferUncatInWildcard: categories.length > 0,
                recordPageCheckpoint: false
              });
              succeededPagesCount++;
              recordRealProgress(section, '*:2');
              lastProcessedPage = { mediaType: reqType, categoryId: '*', page: 2 };
              options.onCheckpoint?.({
                mediaType: section,
                categoryId: '*',
                page: 2,
                perPage: first.perPage,
                totalReported: first.totalReported,
                expectedPages: first.expectedPages,
                pageOffset: first.pageOffset,
                pageSaved: true
              });
            }

            const wcTasks: SharedPoolPageTask[] = [];
            const startFrom = first.preFetchedLogicalPage2 ? 3 : 2;
            if (first.expectedPages > 1) {
              for (let p = startFrom; p <= first.expectedPages; p++) {
                if (completedPagesSet.has(p)) continue;
                wcTasks.push({
                  taskKind: 'fetch_page',
                  taskId: `wc:${section}:${p}`,
                  section,
                  categoryKey: `${section}:*`,
                  categoryId: '*',
                  categoryName: '*',
                  catOrderIdx: 0,
                  reqType,
                  baseQuery,
                  logicalPage: p,
                  pageOffset: first.pageOffset,
                  perPage: first.perPage,
                  hasReliableTotal: first.hasReliableTotal,
                  minExpectedPagesFromFirstCount: first.minExpectedPagesFromFirstCount,
                  expectedPages: first.expectedPages,
                  totalReported: first.totalReported,
                  firstPageSignature: firstSig,
                  onlySeriesFlag: false,
                  inVodFallback: false,
                  attempt: 0,
                  maxAttempts: 6,
                  nextAttemptAt: 0,
                  isWildcard: true
                });
              }
            } else if (!first.hasReliableTotal && first.items.length >= Math.max(10, Math.floor(first.perPage * 0.8))) {
              wcTasks.push({
                taskKind: 'fetch_page',
                taskId: `wc:${section}:${startFrom}`,
                section,
                categoryKey: `${section}:*`,
                categoryId: '*',
                categoryName: '*',
                catOrderIdx: 0,
                reqType,
                baseQuery,
                logicalPage: startFrom,
                pageOffset: first.pageOffset,
                perPage: first.perPage,
                hasReliableTotal: false,
                minExpectedPagesFromFirstCount: 1,
                expectedPages: startFrom,
                totalReported: first.totalReported,
                firstPageSignature: firstSig,
                onlySeriesFlag: false,
                inVodFallback: false,
                attempt: 0,
                maxAttempts: 5,
                nextAttemptAt: 0,
                isWildcard: true
              });
            }
            pool.enqueueTasks(wcTasks);
          } else {
            for (const c of categories) {
              if (!knownPagesByCatKey.has(`${section}:${c.category_id}`)) {
                knownPagesByCatKey.set(`${section}:${c.category_id}`, 1);
              }
            }
            const catTasks = buildCategoryResumeOrProbeTasks(
              section,
              reqType,
              categories,
              auditMap,
              section === 'movie' ? wildcardFirstSigVod : wildcardFirstSigSeries,
              sectionResume,
              false
            );
            pool.enqueueTasks(catTasks);
          }
        };

        // Start BOTH Movies & Series producers concurrently — workers execute immediately as tasks arrive!
        const checkSectionEarlyFinish = (sec: 'movie' | 'series') => {
          const already = sec === 'movie' ? vodComplete : seriesComplete;
          if (already) return;
          const prefix = sec === 'movie' ? 'vod:' : 'series:';
          for (const fk of failedPageKeys) {
            if (fk.startsWith(prefix)) return;
          }
          const cats = sec === 'movie' ? vodCategories : seriesCategories;
          const auditMap = sec === 'movie' ? vodAuditMap : seriesAuditMap;
          const usedBulk = sec === 'movie' ? vodUsedBulkMode : seriesUsedBulkMode;
          const popIds = sec === 'movie' ? vodPopulatedCatIds : seriesPopulatedCatIds;
          const readyToFreeze =
            usedBulk
              ? (cats.length === 0 || cats.every((c) => popIds.has(c.category_id)))
              : (cats.length === 0 || auditMap.size >= cats.length);
          if (!readyToFreeze) return;

          if (!usedBulk) finalizeAudits(sec, cats, auditMap);
          const failedNow = Array.from(auditMap.values()).filter((a) => a.status === 'failed' || a.status === 'partial');
          if (failedNow.length > 0) return;

          if (sec === 'movie') vodComplete = true;
          else seriesComplete = true;
          if (sectionEndedAt[sec] === null) sectionEndedAt[sec] = Date.now();
          notifySectionCompleteIfVerified(sec, buildSectionCompletenessSnapshot(sec, true));
        };

        const seedSectionFlags = {
          movie: !includeVod || vodComplete,
          series: !includeSeries || seriesComplete
        };
        earlyTimer = setInterval(() => {
          for (const sec of ['movie', 'series'] as const) {
            if (!seedSectionFlags[sec]) continue;
            if ((sec === 'movie' && vodComplete) || (sec === 'series' && seriesComplete)) continue;
            if (pool.hasSectionWork(sec)) continue;
            checkSectionEarlyFinish(sec);
            if ((sec === 'movie' && vodComplete) || (sec === 'series' && seriesComplete)) {
              pool.emitTelemetryNow();
            }
          }
        }, 150);

        await Promise.all([
          includeVod && !vodComplete
            ? prepareSectionSeed('movie', 'vod', vodCategories, vodAuditMap, resumeState?.vod, vodHasCategoryResume)
                .finally(() => { seedSectionFlags.movie = true; })
            : Promise.resolve(),
          includeSeries && !seriesComplete
            ? prepareSectionSeed('series', 'series', seriesCategories, seriesAuditMap, resumeState?.series, seriesHasCategoryResume)
                .finally(() => { seedSectionFlags.series = true; })
            : Promise.resolve()
        ]);
      }).finally(() => {
        if (earlyTimer) {
          clearInterval(earlyTimer);
          earlyTimer = null;
        }
      });

      // Post-drain pass 1: retry any exhausted failed wildcard/category pages ONCE & check unpopulated categories concurrently in one follow-up pool
      const followUpTasks: SharedPoolPageTask[] = [];
      let needsSecondPoolPass = false;

      if (includeVod && !vodComplete) {
        if (vodUsedBulkMode) {
          const wcFailed = failedPagesByCatKey.get('movie:*');
          if (wcFailed && wcFailed.size > 0) {
            const baseQ = buildOrderedCategoryQuery('vod', '*', false);
            const firstRef = firstProbeRefs.vod;
            const offset = firstRef?.pageOffset ?? resumeState?.vod?.pageOffset ?? 0;
            const perP = firstRef?.perPage ?? resumeState?.vod?.perPage ?? 14;
            const expP = firstRef?.expectedPages ?? resumeState?.vod?.expectedPages ?? 1;
            const totR = firstRef?.totalReported ?? resumeState?.vod?.totalReported ?? 0;
            for (const p of Array.from(wcFailed)) {
              wcFailed.delete(p);
              const t: SharedPoolPageTask = {
                taskKind: 'fetch_page',
                taskId: `retry:movie:${p}`,
                section: 'movie',
                categoryKey: 'movie:*',
                categoryId: '*',
                categoryName: '*',
                catOrderIdx: 0,
                reqType: 'vod',
                baseQuery: baseQ,
                logicalPage: p,
                pageOffset: offset,
                perPage: perP,
                hasReliableTotal: true,
                minExpectedPagesFromFirstCount: expP,
                expectedPages: expP,
                totalReported: totR,
                firstPageSignature: '',
                onlySeriesFlag: false,
                inVodFallback: false,
                attempt: 1,
                maxAttempts: 4,
                nextAttemptAt: Date.now() + 400,
                isWildcard: true
              };
              dispatchedQueryKeys.delete(`vod|*|g=0|fb=0|p=${p + offset}`);
              followUpTasks.push(t);
            }
            needsSecondPoolPass = true;
          }
          // Check categories that had zero items delivered via wildcard
          const unpopVod = vodCategories.filter((c) => !vodPopulatedCatIds.has(c.category_id));
          if (unpopVod.length === 0) {
            for (const c of vodCategories) {
              vodAuditMap.set(c.category_id, {
                category_id: c.category_id,
                category_name: c.category_name,
                status: 'complete',
                itemsCount: Math.max(1, collectedVodByCat.get(c.category_id) || 1),
                failedPages: []
              });
            }
          } else {
            for (const c of vodCategories) {
              if (vodPopulatedCatIds.has(c.category_id)) {
                vodAuditMap.set(c.category_id, {
                  category_id: c.category_id,
                  category_name: c.category_name,
                  status: 'complete',
                  itemsCount: collectedVodByCat.get(c.category_id) || 1,
                  failedPages: []
                });
              }
            }
            followUpTasks.push(...buildCategoryResumeOrProbeTasks('movie', 'vod', unpopVod, vodAuditMap, wildcardFirstSigVod, undefined, false));
            needsSecondPoolPass = true;
          }
        } else {
          finalizeAudits('movie', vodCategories, vodAuditMap);
          const failedVodCats = vodCategories.filter((c) => vodAuditMap.get(c.category_id)?.status === 'failed');
          if (failedVodCats.length > 0) {
            for (const c of failedVodCats) {
              dispatchedProbeKeys.delete(`probe|movie|vod|${c.category_id}|fb=0`);
              failedPagesByCatKey.delete(`movie:${c.category_id}`);
            }
            followUpTasks.push(...buildCategoryResumeOrProbeTasks('movie', 'vod', failedVodCats, vodAuditMap, wildcardFirstSigVod, resumeState?.vod, false));
            needsSecondPoolPass = true;
          }
        }
      }

      if (includeSeries && !seriesComplete) {
        if (seriesUsedBulkMode) {
          const wcFailed = failedPagesByCatKey.get('series:*');
          if (wcFailed && wcFailed.size > 0) {
            const baseQ = buildOrderedCategoryQuery('series', '*', false);
            const firstRef = firstProbeRefs.series;
            const offset = firstRef?.pageOffset ?? resumeState?.series?.pageOffset ?? 0;
            const perP = firstRef?.perPage ?? resumeState?.series?.perPage ?? 14;
            const expP = firstRef?.expectedPages ?? resumeState?.series?.expectedPages ?? 1;
            const totR = firstRef?.totalReported ?? resumeState?.series?.totalReported ?? 0;
            for (const p of Array.from(wcFailed)) {
              wcFailed.delete(p);
              const t: SharedPoolPageTask = {
                taskKind: 'fetch_page',
                taskId: `retry:series:${p}`,
                section: 'series',
                categoryKey: 'series:*',
                categoryId: '*',
                categoryName: '*',
                catOrderIdx: 0,
                reqType: 'series',
                baseQuery: baseQ,
                logicalPage: p,
                pageOffset: offset,
                perPage: perP,
                hasReliableTotal: true,
                minExpectedPagesFromFirstCount: expP,
                expectedPages: expP,
                totalReported: totR,
                firstPageSignature: '',
                onlySeriesFlag: false,
                inVodFallback: false,
                attempt: 1,
                maxAttempts: 4,
                nextAttemptAt: Date.now() + 400,
                isWildcard: true
              };
              dispatchedQueryKeys.delete(`series|*|g=0|fb=0|p=${p + offset}`);
              followUpTasks.push(t);
            }
            needsSecondPoolPass = true;
          }
          const unpopSer = seriesCategories.filter((c) => !seriesPopulatedCatIds.has(c.category_id));
          if (unpopSer.length === 0) {
            for (const c of seriesCategories) {
              seriesAuditMap.set(c.category_id, {
                category_id: c.category_id,
                category_name: c.category_name,
                status: 'complete',
                itemsCount: Math.max(1, collectedSeriesByCat.get(c.category_id) || 1),
                failedPages: []
              });
            }
          } else {
            for (const c of seriesCategories) {
              if (seriesPopulatedCatIds.has(c.category_id)) {
                seriesAuditMap.set(c.category_id, {
                  category_id: c.category_id,
                  category_name: c.category_name,
                  status: 'complete',
                  itemsCount: collectedSeriesByCat.get(c.category_id) || 1,
                  failedPages: []
                });
              }
            }
            followUpTasks.push(...buildCategoryResumeOrProbeTasks('series', 'series', unpopSer, seriesAuditMap, wildcardFirstSigSeries, undefined, false));
            needsSecondPoolPass = true;
          }
        } else {
          finalizeAudits('series', seriesCategories, seriesAuditMap);
          const failedSerCats = seriesCategories.filter((c) => seriesAuditMap.get(c.category_id)?.status === 'failed');
          if (failedSerCats.length > 0) {
            for (const c of failedSerCats) {
              dispatchedProbeKeys.delete(`probe|series|series|${c.category_id}|fb=0`);
              failedPagesByCatKey.delete(`series:${c.category_id}`);
            }
            followUpTasks.push(...buildCategoryResumeOrProbeTasks('series', 'series', failedSerCats, seriesAuditMap, wildcardFirstSigSeries, resumeState?.series, false));
            needsSecondPoolPass = true;
          }
        }
      }

      if (needsSecondPoolPass && followUpTasks.length > 0) {
        await runDynamicSharedPool(async (pool) => {
          pool.enqueueTasks(followUpTasks);
        });
        if (includeVod && !vodComplete) finalizeAudits('movie', vodCategories, vodAuditMap);
        if (includeSeries && !seriesComplete) finalizeAudits('series', seriesCategories, seriesAuditMap);
      }

      // Hybrid VOD-series check for portals whose Series live inside type=vod
      if (
        includeSeries &&
        !seriesComplete &&
        !options.retryFailedPagesOnly &&
        seriesCategories.length > 0 &&
        seriesById.size === 0 &&
        existingSeriesIds.size === 0
      ) {
        const vodProbeCats = seriesCategories.filter((c) => !vodCategoryIds.has(c.category_id));
        if (vodProbeCats.length > 0) {
          await runDynamicSharedPool(async (pool) => {
            pool.enqueueTasks(
              buildCategoryResumeOrProbeTasks('series', 'vod', vodProbeCats, seriesAuditMap, wildcardFirstSigSeries, resumeState?.series, true)
            );
          });
          finalizeAudits('series', vodProbeCats, seriesAuditMap);
        }
      }
    });

    // Check residual wildcard failures so we NEVER mark a section completed while failed pages exist
    vodWildcardFailedCount = failedPagesByCatKey.get('movie:*')?.size || 0;
    seriesWildcardFailedCount = failedPagesByCatKey.get('series:*')?.size || 0;

    // Flush uncategorized leftovers & evaluate exact completeness for Movies
    if (includeVod && !vodComplete) {
      if (pendingUncatMovies.size > 0 || pendingUncatHybrid.size > 0) {
        const remMovies: StalkerMediaItem[] = [];
        const remHybrid: StalkerMediaItem[] = [];
        for (const m of pendingUncatMovies.values()) {
          if (!moviesById.has(m.stream_id) && !existingMovieIds.has(m.stream_id)) {
            moviesById.set(m.stream_id, m);
            remMovies.push(m);
          }
        }
        for (const h of pendingUncatHybrid.values()) {
          if (!hybridById.has(h.stream_id) && !existingSeriesIds.has(h.stream_id)) {
            hybridById.set(h.stream_id, h);
            remHybrid.push(h);
          }
        }
        pendingUncatMovies.clear();
        pendingUncatHybrid.clear();
        if (options.onVodBatch && (remMovies.length > 0 || remHybrid.length > 0)) {
          await scheduleBatchEmit(() => options.onVodBatch!(remMovies, remHybrid, vodMaxExpected || undefined));
        }
      }

      const vodFailedNow = Array.from(vodAuditMap.values()).filter((a) => a.status === 'failed' || a.status === 'partial');
      const vodTrulyComplete =
        vodWildcardFailedCount === 0 &&
        vodFailedNow.length === 0 &&
        (vodCategories.length === 0 || vodAuditMap.size >= vodCategories.length || vodUsedBulkMode);
      vodComplete = vodTrulyComplete;
      if (vodTrulyComplete && sectionEndedAt.movie === null) sectionEndedAt.movie = Date.now();
      const vodCompSnap = buildSectionCompletenessSnapshot('movie', vodTrulyComplete);
      if (vodTrulyComplete) {
        notifySectionCompleteIfVerified('movie', vodCompSnap);
        options.onCheckpoint?.({
          mediaType: 'movie',
          categoryId: '*',
          wildcardCompleted: vodUsedBulkMode
        });
        if (!hasResumeProgress && (moviesById.size > 0 || hybridById.size > 0)) {
          vodListCache.set(vodCacheKey, {
            movies: Array.from(moviesById.values()),
            hybridSeries: Array.from(hybridById.values()),
            completeness: vodCompSnap,
            expiresAt: Date.now() + 60 * 60 * 1000
          });
        }
      }
    }

    // Flush uncategorized leftovers & evaluate exact completeness for Series
    if (includeSeries && !seriesComplete) {
      if (pendingUncatSeries.size > 0) {
        const remSeries: StalkerMediaItem[] = [];
        for (const s of pendingUncatSeries.values()) {
          if (!seriesById.has(s.stream_id) && !existingSeriesIds.has(s.stream_id)) {
            seriesById.set(s.stream_id, s);
            remSeries.push(s);
          }
        }
        pendingUncatSeries.clear();
        if (options.onSeriesBatch && remSeries.length > 0) {
          await scheduleBatchEmit(() => options.onSeriesBatch!(remSeries, seriesMaxExpected || undefined));
        }
      }

      const seriesFailedNow = Array.from(seriesAuditMap.values()).filter((a) => a.status === 'failed' || a.status === 'partial');
      const seriesTrulyComplete =
        seriesWildcardFailedCount === 0 &&
        seriesFailedNow.length === 0 &&
        (seriesCategories.length === 0 || seriesAuditMap.size >= seriesCategories.length || seriesUsedBulkMode);
      seriesComplete = seriesTrulyComplete;
      if (seriesTrulyComplete && sectionEndedAt.series === null) sectionEndedAt.series = Date.now();
      const serCompSnap = buildSectionCompletenessSnapshot('series', seriesTrulyComplete);
      if (seriesTrulyComplete) {
        notifySectionCompleteIfVerified('series', serCompSnap);
        options.onCheckpoint?.({
          mediaType: 'series',
          categoryId: '*',
          wildcardCompleted: seriesUsedBulkMode
        });
        if (!hasResumeProgress && seriesById.size > 0) {
          seriesListCache.set(seriesCacheKey, {
            series: Array.from(seriesById.values()),
            completeness: serCompSnap,
            expiresAt: Date.now() + 60 * 60 * 1000
          });
        }
      }
    }

    // Emit final telemetry snapshot so outer callers see verified completion & frozen endedAt
    if (sectionStartedAt.movie !== null && sectionEndedAt.movie === null) {
      sectionEndedAt.movie = Date.now();
    }
    if (sectionStartedAt.series !== null && sectionEndedAt.series === null) {
      sectionEndedAt.series = Date.now();
    }
    if (options.onTelemetry) {
      const buildEndStats = (sec: 'movie' | 'series'): StalkerSectionLivePageStats => {
        const prefix = sec === 'movie' ? 'vod:' : 'series:';
        const catPrefix = `${sec}:`;
        let failed = 0;
        for (const fk of failedPageKeys) {
          if (fk.startsWith(prefix)) failed++;
        }
        let knownTotal = 0;
        for (const [k, v] of knownPagesByCatKey.entries()) {
          if (k.startsWith(catPrefix)) knownTotal += v;
        }
        const completed = sectionSucceededPageKeys[sec].size;
        const isDone = sec === 'movie' ? vodComplete : seriesComplete;
        const effectiveTotal = Math.max(knownTotal, completed + failed);
        return {
          startedAt: sectionStartedAt[sec],
          endedAt: sectionEndedAt[sec],
          completed: isDone,
          completedPages: completed,
          remainingPages: isDone ? 0 : Math.max(0, effectiveTotal - completed - failed),
          failedPages: failed,
          retryingPages: 0,
          totalKnownPages: effectiveTotal
        };
      };
      try {
        options.onTelemetry({
          movie: buildEndStats('movie'),
          series: buildEndStats('series'),
          watchdog: latestWatchdogDiag
        });
      } catch {}
    }

    await batchEmitChain.catch(() => {});
    await sectionCompleteChain.catch(() => {});

    const vodAudits = Array.from(vodAuditMap.values());
    const vodFailedCategories = vodAudits.filter((a) => a.status === 'failed' || a.status === 'partial');
    const vodEmptyCategories = vodAudits.filter((a) => a.status === 'empty_confirmed');
    const vodPopulatedCount = vodAudits.filter((a) => a.status === 'complete' && a.itemsCount > 0).length;
    const vodIsComplete =
      !includeVod
        ? true
        : (vodWildcardFailedCount === 0 &&
          vodFailedCategories.length === 0 &&
          (vodCategories.length === 0 ? vodComplete : (vodComplete || vodAuditMap.size >= vodCategories.length)));

    const seriesAudits = Array.from(seriesAuditMap.values());
    const seriesFailedCategories = seriesAudits.filter((a) => a.status === 'failed' || a.status === 'partial');
    const seriesEmptyCategories = seriesAudits.filter((a) => a.status === 'empty_confirmed');
    const seriesPopulatedCount = seriesAudits.filter((a) => a.status === 'complete' && a.itemsCount > 0).length;
    const seriesIsComplete =
      !includeSeries
        ? true
        : (seriesWildcardFailedCount === 0 &&
          seriesFailedCategories.length === 0 &&
          (seriesCategories.length === 0 ? seriesComplete : (seriesComplete || seriesAuditMap.size >= seriesCategories.length)));

    const movies = Array.from(moviesById.values());
    const hybridSeries = Array.from(hybridById.values());
    const series = Array.from(seriesById.values());

    const vodCompleteness: StalkerCollectionCompleteness = {
      isComplete: vodIsComplete,
      usedWildcardOnly: Boolean(resumeState?.vod?.wildcardCompleted) || (vodIsComplete && vodUsedBulkMode && vodFailedCategories.length === 0),
      totalReported: Math.max(vodMaxExpected, movies.length + hybridSeries.length + existingMovieIds.size),
      extractedCount: movies.length + hybridSeries.length,
      failedCategories: vodFailedCategories,
      confirmedEmptyCategories: vodEmptyCategories,
      populatedCategoriesCount: vodPopulatedCount || vodPopulatedCatIds.size
    };

    const seriesCompleteness: StalkerCollectionCompleteness = {
      isComplete: seriesIsComplete,
      usedWildcardOnly: Boolean(resumeState?.series?.wildcardCompleted) || (seriesIsComplete && seriesUsedBulkMode && seriesFailedCategories.length === 0),
      totalReported: Math.max(seriesMaxExpected, series.length + existingSeriesIds.size),
      extractedCount: series.length,
      failedCategories: seriesFailedCategories,
      confirmedEmptyCategories: seriesEmptyCategories,
      populatedCategoriesCount: seriesPopulatedCount || seriesPopulatedCatIds.size
    };

    await sectionCompleteChain.catch(() => {});

    const allDone = vodIsComplete && seriesIsComplete && failedPageKeys.size === 0;
    const finalStatusSnapshot: StalkerExtractionPerfReport['finalStatus'] = allDone ? 'completed' : 'paused';
    stopReason = allDone
      ? 'completed_all_pages'
      : `partial_failed_pages(vodWcFailed=${vodWildcardFailedCount},seriesWcFailed=${seriesWildcardFailedCount},failedCats=${vodFailedCategories.length + seriesFailedCategories.length},failedPageKeys=${failedPageKeys.size}${lastBatchEmitError ? `,dbErr=${lastBatchEmitError}` : ''})`;

    const perfReport = buildCurrentPerfReport(finalStatusSnapshot);
    saveStalkerExtractionPerfReport(perfReport);
    try {
      console.info('[StalkerPerf]', JSON.stringify({
        finalStatus: perfReport.finalStatus,
        stopReason: perfReport.stopReason,
        activeMs: perfReport.timings.vodSeriesActiveMs,
        vodMs: perfReport.timings.vodTotalMs,
        seriesMs: perfReport.timings.seriesTotalMs,
        succeededPages: perfReport.pages.succeededPages,
        failedPages: perfReport.pages.failedPages,
        pendingPages: perfReport.pages.pendingPages,
        retryCount: perfReport.pages.retryCount,
        lastProcessedPage: perfReport.pages.lastProcessedPage,
        requests: perfReport.requests.totalHttpRequests,
        duplicatesSkipped: perfReport.requests.duplicateRequestsSkipped,
        peakWorkers: perfReport.concurrency.peakWorkers,
        peakHttp: perfReport.concurrency.observedPeakHttpConcurrency,
        movies: movies.length,
        series: series.length
      }));
    } catch {}

    return {
      movies,
      hybridSeries,
      series,
      vodCompleteness,
      seriesCompleteness,
      perfReport
    };
  } catch (err: any) {
    const failStatus: StalkerExtractionPerfReport['finalStatus'] =
      err?.name === 'AbortError' || signal?.aborted ? 'aborted' : 'error';
    stopReason = failStatus === 'aborted'
      ? 'aborted_by_signal'
      : `error:${String(err?.message || err).slice(0, 140)}`;
    const failReport = buildCurrentPerfReport(failStatus);
    if (err?.message && failStatus === 'error') {
      failReport.errors.unshift({
        error: scrubSensitiveText(err.message, { mac: cleanMac, token, portalUrl: cleanPortal }),
        count: 1
      });
    }
    saveStalkerExtractionPerfReport(failReport);
    try {
      console.warn('[StalkerPerf]', JSON.stringify({
        finalStatus: failStatus,
        stopReason,
        succeededPages: failReport.pages.succeededPages,
        failedPages: failReport.pages.failedPages,
        pendingPages: failReport.pages.pendingPages,
        lastProcessedPage: failReport.pages.lastProcessedPage
      }));
    } catch {}
    throw err;
  } finally {
    if (activeVodSeriesPerfCollectors.get(perfCollectorKey) === perfCollector) {
      activeVodSeriesPerfCollectors.delete(perfCollectorKey);
    }
  }
}

export async function fetchAllStalkerVod(
  portalUrl: string,
  macAddress: string,
  token: string,
  categories: StalkerCategoryItem[],
  onBatch?: (moviesBatch: StalkerMediaItem[], hybridSeriesBatch: StalkerMediaItem[], totalExpected?: number) => Promise<void> | void,
  signal?: AbortSignal,
  concurrencyLimit?: number
): Promise<{ movies: StalkerMediaItem[]; hybridSeries: StalkerMediaItem[]; completeness: StalkerCollectionCompleteness }> {
  const cleanPortal = normalizeStalkerPortalUrl(portalUrl);
  const cleanMac = normalizeStalkerMac(macAddress);
  const cacheKey = `${cleanPortal}|${cleanMac}|vod`;
  const cached = vodListCache.get(cacheKey);
  if (
    cached &&
    cached.expiresAt > Date.now() &&
    cached.completeness.isComplete &&
    (cached.movies.length > 0 || cached.hybridSeries.length > 0)
  ) {
    if (onBatch) {
      await onBatch(cached.movies, cached.hybridSeries, cached.movies.length + cached.hybridSeries.length);
    }
    return { movies: cached.movies, hybridSeries: cached.hybridSeries, completeness: cached.completeness };
  }

  const res = await fetchStalkerVodAndSeriesCatalog(
    portalUrl,
    macAddress,
    token,
    categories,
    [],
    {
      includeVod: true,
      includeSeries: false,
      globalConcurrencyLimit: concurrencyLimit ?? 10,
      categoryConcurrencyLimit: 4,
      perCategoryPageConcurrencyLimit: 3,
      onVodBatch: onBatch,
      signal
    }
  );

  if (res.vodCompleteness.isComplete && (res.movies.length > 0 || res.hybridSeries.length > 0)) {
    vodListCache.set(cacheKey, {
      movies: res.movies,
      hybridSeries: res.hybridSeries,
      completeness: res.vodCompleteness,
      expiresAt: Date.now() + 60 * 60 * 1000
    });
  }
  return {
    movies: res.movies,
    hybridSeries: res.hybridSeries,
    completeness: res.vodCompleteness
  };
}

export async function fetchAllStalkerSeriesDetailed(
  portalUrl: string,
  macAddress: string,
  token: string,
  categories: StalkerCategoryItem[],
  onBatch?: (batch: StalkerMediaItem[], totalExpected?: number) => Promise<void> | void,
  signal?: AbortSignal,
  vodCategoryIds?: Set<string>,
  concurrencyLimit?: number
): Promise<{ series: StalkerMediaItem[]; completeness: StalkerCollectionCompleteness }> {
  const cleanPortal = normalizeStalkerPortalUrl(portalUrl);
  const cleanMac = normalizeStalkerMac(macAddress);
  const cacheKey = `${cleanPortal}|${cleanMac}|series`;
  const cached = seriesListCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() && cached.completeness.isComplete && cached.series.length > 0) {
    if (onBatch) {
      await onBatch(cached.series, cached.series.length);
    }
    return { series: cached.series, completeness: cached.completeness };
  }

  const res = await fetchStalkerVodAndSeriesCatalog(
    portalUrl,
    macAddress,
    token,
    [],
    categories,
    {
      includeVod: false,
      includeSeries: true,
      vodCategoryIds,
      globalConcurrencyLimit: concurrencyLimit ?? 10,
      categoryConcurrencyLimit: 4,
      perCategoryPageConcurrencyLimit: 3,
      onSeriesBatch: onBatch,
      signal
    }
  );

  if (res.seriesCompleteness.isComplete && res.series.length > 0) {
    seriesListCache.set(cacheKey, {
      series: res.series,
      completeness: res.seriesCompleteness,
      expiresAt: Date.now() + 60 * 60 * 1000
    });
  }
  return {
    series: res.series,
    completeness: res.seriesCompleteness
  };
}

export async function fetchAllStalkerSeries(
  portalUrl: string,
  macAddress: string,
  token: string,
  categories: StalkerCategoryItem[],
  onBatch?: (batch: StalkerMediaItem[], totalExpected?: number) => Promise<void> | void,
  signal?: AbortSignal,
  vodCategoryIds?: Set<string>,
  concurrencyLimit?: number
): Promise<StalkerMediaItem[]> {
  const res = await fetchAllStalkerSeriesDetailed(
    portalUrl,
    macAddress,
    token,
    categories,
    onBatch,
    signal,
    vodCategoryIds,
    concurrencyLimit
  );
  return res.series;
}

export async function fetchStalkerSeriesDetails(
  portalUrl: string,
  macAddress: string,
  seriesId: string,
  seriesMeta?: any,
  signal?: AbortSignal
): Promise<{ info: any; seasons: any[]; episodes: Record<string, any[]> } | null> {
  const token = await ensureStalkerToken(portalUrl, macAddress, signal);

  let rawSeasons = await fetchPaginatedStalkerList(
    portalUrl,
    macAddress,
    token,
    { type: 'series', action: 'get_ordered_list', movie_id: seriesId, season_id: '0', sortby: 'added' },
    undefined,
    signal
  ).catch(() => []);

  let resolvedStalkerKind: 'series' | 'vod' = 'series';
  if (rawSeasons.length === 0) {
    rawSeasons = await fetchPaginatedStalkerList(
      portalUrl,
      macAddress,
      token,
      { type: 'vod', action: 'get_ordered_list', movie_id: seriesId, sortby: 'added' },
      undefined,
      signal
    ).catch(() => []);
    if (rawSeasons.length > 0) resolvedStalkerKind = 'vod';
  }

  if (rawSeasons.length === 0) return null;

  const episodesBySeason: Record<string, any[]> = {};
  const normalizedSeasons: any[] = [];
  const flatCandidateEpisodes: any[] = [];
  let sawTrueSeasonContainer = false;

  for (let sIdx = 0; sIdx < rawSeasons.length; sIdx++) {
    const seasonObj = rawSeasons[sIdx];
    const sNumMatch = String(seasonObj.season_number ?? seasonObj.name ?? '').match(/\d+/);
    const sNum = sNumMatch ? parseInt(sNumMatch[0], 10) : (sIdx + 1);
    const sKey = String(sNum);

    // Hybrid Stalker VOD-series: season contains `series: [1, 2, 3...]` array of episode numbers sharing seasonObj.cmd
    if (Array.isArray(seasonObj.series) && seasonObj.series.length > 0) {
      sawTrueSeasonContainer = true;
      normalizedSeasons.push({
        season_number: sNum,
        name: String(seasonObj.name || `Season ${sNum}`)
      });
      episodesBySeason[sKey] = seasonObj.series.map((epNumRaw: any, eIdx: number) => {
        const epNum = Number(epNumRaw) || (eIdx + 1);
        const epId = `${seriesId}_s${sNum}_e${epNum}`;
        const epCmd = String(seasonObj.cmd || '');
        return {
          id: epId,
          stream_id: epId,
          xtream_id: epId,
          season: sNum,
          season_num: sNum,
          episode_num: epNum,
          title: `Episode ${epNum}`,
          name: `Episode ${epNum}`,
          container_extension: 'mp4',
          direct_source: encodeStalkerCmd('vod', epCmd, seasonObj.id || seriesId, epNum),
          url: encodeStalkerCmd('vod', epCmd, seasonObj.id || seriesId, epNum),
          info: {
            duration: seasonObj.time || seriesMeta?.duration,
            cover_big: resolveStalkerLogo(seasonObj.screenshot_uri, portalUrl) || seriesMeta?.stream_icon
          }
        };
      });
      continue;
    }

    // Standard Stalker Series: fetch episode entries by season_id
    const seasonIdStr = String(seasonObj.id || '');
    const isExplicitEpisode =
      (seasonObj.is_episode === 1 || seasonObj.is_episode === '1' || seasonObj.is_episode === true) &&
      seasonObj.is_season !== 1 &&
      seasonObj.is_season !== '1';

    const rawEpisodes = seasonIdStr && !isExplicitEpisode
      ? await fetchPaginatedStalkerList(
          portalUrl,
          macAddress,
          token,
          {
            type: resolvedStalkerKind,
            action: 'get_ordered_list',
            movie_id: seriesId,
            season_id: seasonIdStr,
            sortby: 'added'
          },
          undefined,
          signal
        ).catch(() => [])
      : [];

    if (rawEpisodes.length > 0) {
      sawTrueSeasonContainer = true;
      normalizedSeasons.push({
        season_number: sNum,
        name: String(seasonObj.name || `Season ${sNum}`)
      });
      episodesBySeason[sKey] = rawEpisodes.map((ep: any, eIdx: number) => {
        const epNum = parseInt(String(ep.episode_number ?? ep.series_number ?? (eIdx + 1)), 10) || (eIdx + 1);
        const epId = String(ep.id ?? `${seriesId}_s${sNum}_e${epNum}`);
        const epCmd = String(ep.cmd || '');
        const encoded = encodeStalkerCmd(resolvedStalkerKind, epCmd, epId, ep.series_number || '');
        return {
          id: epId,
          stream_id: epId,
          xtream_id: epId,
          season: sNum,
          season_num: sNum,
          episode_num: epNum,
          title: String(ep.name || ep.o_name || `Episode ${epNum}`).trim(),
          name: String(ep.name || ep.o_name || `Episode ${epNum}`).trim(),
          container_extension: 'mp4',
          direct_source: encoded,
          url: encoded,
          info: {
            duration: ep.time || seriesMeta?.duration,
            cover_big: resolveStalkerLogo(ep.screenshot_uri, portalUrl) || seriesMeta?.stream_icon
          }
        };
      });
    } else if (seasonObj.cmd) {
      flatCandidateEpisodes.push({ seasonObj, sIdx, sNum, sKey });
    }
  }

  if (flatCandidateEpisodes.length > 0) {
    if (!sawTrueSeasonContainer && flatCandidateEpisodes.length > 1) {
      // Portal returned a flat list of episodes directly under season_id=0
      const groupedByRealSeason = new Map<number, any[]>();
      flatCandidateEpisodes.forEach(({ seasonObj, sIdx }) => {
        const realSeasonNum = parseInt(String(seasonObj.season_number || '1'), 10) || 1;
        const epNum = parseInt(String(seasonObj.episode_number ?? seasonObj.series_number ?? (sIdx + 1)), 10) || (sIdx + 1);
        const epId = String(seasonObj.id || `${seriesId}_s${realSeasonNum}_e${epNum}`);
        const encoded = encodeStalkerCmd(resolvedStalkerKind, String(seasonObj.cmd), epId, seasonObj.series_number || '');
        const arr = groupedByRealSeason.get(realSeasonNum) || [];
        arr.push({
          id: epId,
          stream_id: epId,
          xtream_id: epId,
          season: realSeasonNum,
          season_num: realSeasonNum,
          episode_num: epNum,
          title: String(seasonObj.name || seasonObj.o_name || `Episode ${epNum}`).trim(),
          name: String(seasonObj.name || seasonObj.o_name || `Episode ${epNum}`).trim(),
          container_extension: 'mp4',
          direct_source: encoded,
          url: encoded,
          info: {
            duration: seasonObj.time || seriesMeta?.duration,
            cover_big: resolveStalkerLogo(seasonObj.screenshot_uri, portalUrl) || seriesMeta?.stream_icon
          }
        });
        groupedByRealSeason.set(realSeasonNum, arr);
      });
      for (const [sn, eps] of groupedByRealSeason.entries()) {
        normalizedSeasons.push({ season_number: sn, name: `Season ${sn}` });
        episodesBySeason[String(sn)] = eps;
      }
    } else {
      for (const { seasonObj, sNum, sKey } of flatCandidateEpisodes) {
        normalizedSeasons.push({
          season_number: sNum,
          name: String(seasonObj.name || `Season ${sNum}`)
        });
        const epId = String(seasonObj.id || `${seriesId}_s${sNum}_e1`);
        const encoded = encodeStalkerCmd(resolvedStalkerKind, String(seasonObj.cmd), epId);
        episodesBySeason[sKey] = [
          {
            id: epId,
            stream_id: epId,
            xtream_id: epId,
            season: sNum,
            season_num: sNum,
            episode_num: 1,
            title: String(seasonObj.name || 'Episode 1'),
            name: String(seasonObj.name || 'Episode 1'),
            container_extension: 'mp4',
            direct_source: encoded,
            url: encoded
          }
        ];
      }
    }
  }

  return {
    info: {
      plot: seriesMeta?.plot || '',
      cast: seriesMeta?.cast || '',
      director: seriesMeta?.director || '',
      genre: seriesMeta?.genre || '',
      rating: seriesMeta?.rating || '',
      releaseDate: seriesMeta?.releaseDate || '',
      duration: seriesMeta?.duration || '',
      cover_big: seriesMeta?.stream_icon || seriesMeta?.cover || ''
    },
    seasons: normalizedSeasons,
    episodes: episodesBySeason
  };
}

export async function fetchStalkerVodFileCmd(
  portalUrl: string,
  macAddress: string,
  vodId: string,
  signal?: AbortSignal
): Promise<string> {
  const token = await ensureStalkerToken(portalUrl, macAddress, signal);
  for (const reqType of ['vod', 'series'] as const) {
    const res = await stalkerRequest(
      portalUrl,
      macAddress,
      { type: reqType, action: 'get_ordered_list', movie_id: vodId, season_id: '0', episode_id: '0' },
      token,
      signal
    ).catch(() => null);
    const { items } = extractStalkerList(res);
    const firstFile = items.find((f: any) => f && (f.cmd || f.id));
    if (firstFile?.cmd) return String(firstFile.cmd);
    if (firstFile?.id) return `/media/file_${firstFile.id}.mpg`;
  }
  return '';
}

export interface ResolvedStalkerPlayback {
  url: string;
  headers: Record<string, string>;
  userAgent: string;
  referer: string;
  cookie: string;
  stalkerMac: string;
  stalkerPortal: string;
}

export async function resolveStalkerPlayback(
  rawRef: string,
  playlist: Playlist,
  mediaHint: 'live' | 'movie' | 'series' = 'live',
  signal?: AbortSignal
): Promise<ResolvedStalkerPlayback> {
  const rawStr = String(rawRef || '').trim();
  const portalUrl = playlist.url || playlist.portal || '';
  const macAddress = playlist.macAddress || '';
  const playbackHdr = portalUrl && macAddress
    ? getStalkerPlaybackHeaders(portalUrl, macAddress)
    : {
        headers: { 'User-Agent': STALKER_USER_AGENT, 'X-User-Agent': STALKER_X_USER_AGENT },
        userAgent: STALKER_USER_AGENT,
        referer: '',
        cookie: '',
        xUserAgent: STALKER_X_USER_AGENT
      };

  const wrapResult = (resolvedUrl: string): ResolvedStalkerPlayback => ({
    url: resolvedUrl,
    headers: playbackHdr.headers,
    userAgent: playbackHdr.userAgent,
    referer: playbackHdr.referer,
    cookie: playbackHdr.cookie,
    stalkerMac: macAddress ? normalizeStalkerMac(macAddress) : '',
    stalkerPortal: portalUrl ? normalizeStalkerPortalUrl(portalUrl) : ''
  });

  if (!rawStr) return wrapResult('');

  if (!portalUrl || !macAddress) {
    return wrapResult(stripStalkerCmdPrefix(rawStr));
  }

  // Direct http(s)/rtsp(s)/rtmp(s) URL that wasn't wrapped in stalker://
  if (/^(?:https?|rtsps?|rtmps?):\/\//i.test(rawStr) && !rawStr.includes('/api/proxy/stalker')) {
    return wrapResult(rawStr);
  }

  let portalOrigin = '';
  try {
    portalOrigin = new URL(normalizeStalkerPortalUrl(portalUrl)).origin;
  } catch {}

  const normalizeResolvedStreamUrl = (rawCmd: string): string => {
    const stripped = stripStalkerCmdPrefix(rawCmd);
    if (!stripped) return '';
    if (/^(?:https?|rtsps?|rtmps?):\/\//i.test(stripped)) return stripped;
    if (stripped.startsWith('/') && portalOrigin) return `${portalOrigin}${stripped}`;
    return '';
  };

  const decoded = decodeStalkerCmd(rawStr);
  const stalkerType: 'itv' | 'vod' | 'series' = decoded
    ? decoded.t
    : mediaHint === 'movie'
      ? 'vod'
      : mediaHint === 'series'
        ? 'series'
        : 'itv';
  let cmd = decoded ? decoded.c : rawStr;
  const itemId = decoded?.i || '';
  const seriesEp = decoded?.s || '';
  // Stalker Live: play an already-resolved URL directly.
if (stalkerType === 'itv' && !seriesEp) {
  const directCmd = stripStalkerCmdPrefix(cmd);

  try {
    const directUrl = new URL(directCmd);
    const isHttp = ['http:', 'https:'].includes(directUrl.protocol);
    const isPlaceholder =
      ['localhost', '127.0.0.1'].includes(directUrl.hostname.toLowerCase());
    const looksPlayable =
      directUrl.search.length > 0 || /\./.test(directUrl.pathname);

    if (isHttp && !isPlaceholder && looksPlayable) {
      return wrapResult(directUrl.toString());
    }
  } catch {}
}

  const inflightKey = `${normalizeStalkerPortalUrl(portalUrl)}|${normalizeStalkerMac(macAddress)}|${stalkerType}|${itemId}|${cmd}|${seriesEp}`;
  const existingInflight = inflightCreateLinkCache.get(inflightKey);
  if (existingInflight) {
    const sharedUrl = await existingInflight;
    const latestHdr = getStalkerPlaybackHeaders(portalUrl, macAddress);
    return {
      url: sharedUrl,
      headers: latestHdr.headers,
      userAgent: latestHdr.userAgent,
      referer: latestHdr.referer,
      cookie: latestHdr.cookie,
      stalkerMac: normalizeStalkerMac(macAddress),
      stalkerPortal: normalizeStalkerPortalUrl(portalUrl)
    };
  }

  const extractResCmd = (res: any): string => {
    if (!res) return '';
    const js = res.js !== undefined ? res.js : res;
    if (typeof js === 'string') return js;
    if (js && typeof js === 'object') {
      return String(
        js.cmd ||
        js.url ||
        js.file ||
        js.stream_url ||
        js.stream ||
        js.link ||
        (typeof js.js === 'string' ? js.js : '') ||
        ''
      );
    }
    return String(res.cmd || res.url || res.file || '');
  };

  const attemptCreateLink = async (token: string): Promise<string> => {
    if ((stalkerType === 'vod' || stalkerType === 'series') && !cmd && itemId) {
      cmd = await fetchStalkerVodFileCmd(portalUrl, macAddress, itemId, signal);
    }

    const queryType = stalkerType === 'itv' ? 'itv' : 'vod';
    const variations: Array<Record<string, string>> = [];
    if (cmd) {
      // Stalker live channel create_link payload
      variations.push({
        type: queryType,
        action: 'create_link',
        cmd,
        series: '',
        forced_storage: '0',
        disable_ad: '0',
        download: '0',
        force_ch_link_check: '0'
      });

      if (itemId) {
        variations.push({
          type: queryType,
          action: 'create_link',
          cmd,
          ch_id: itemId,
          series: '',
          forced_storage: '0',
          disable_ad: '0',
          download: '0',
          force_ch_link_check: '0'
        });
      }
    }
    

    if (itemId && itemId !== cmd) {
      variations.push({
        type: queryType,
        action: 'create_link',
        cmd: itemId,
        ch_id: itemId,
        forced_storage: '0',
        disable_ad: '0',
        download: '0',
        force_ch_link_check: '0'
      });
    }

    if (itemId) {
      variations.push({
        type: queryType,
        action: 'create_link',
        cmd: `ch_${itemId}`,
        ch_id: itemId
      });
    }

    if (stalkerType === 'series' && cmd) {
      variations.push({
        type: 'series',
        action: 'create_link',
        cmd,
        forced_storage: '0',
        disable_ad: '0',
        download: '0'
      });
    }

    if (seriesEp) {
      variations.forEach(v => { v.series = seriesEp; });
    }

    for (const params of variations) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      const res = await stalkerRequest(portalUrl, macAddress, params, token, signal).catch(() => null);
      const createdCmd = extractResCmd(res);
      const finalStreamUrl = normalizeResolvedStreamUrl(createdCmd);
      if (finalStreamUrl) {
        return finalStreamUrl;
      }
    }

    if ((stalkerType === 'vod' || stalkerType === 'series') && itemId) {
      const altCmd = await fetchStalkerVodFileCmd(portalUrl, macAddress, itemId, signal).catch(() => '');
      if (altCmd && altCmd !== cmd) {
        const res2 = await stalkerRequest(
          portalUrl,
          macAddress,
          {
            type: queryType,
            action: 'create_link',
            cmd: altCmd,
            ch_id: itemId,
            forced_storage: '0',
            ...(seriesEp ? { series: seriesEp } : {})
          },
          token,
          signal
        ).catch(() => null);
        const createdCmd2 = extractResCmd(res2);
        const final2 = normalizeResolvedStreamUrl(createdCmd2);
        if (final2) return final2;
      }
    }

    return '';
  };

  const runResolve = (async (): Promise<string> => {
    const releaseLinkPause = acquireStalkerBackgroundPause('stalker_create_link');
    try {
      let token = await ensureStalkerToken(portalUrl, macAddress, signal);
      let url = await attemptCreateLink(token);

      // Retry once with forced fresh handshake if token or session expired
      if (!url) {
        const freshAuth = await authenticateStalkerPortal(portalUrl, macAddress, true, signal);
        if (freshAuth.ok && freshAuth.token) {
          token = freshAuth.token;
          url = await attemptCreateLink(token);
        }
      }

      if (url) {
        return url;
      }
    } catch (err: any) {
      if (err?.name === 'AbortError' || signal?.aborted) throw err;
    } finally {
      releaseLinkPause();
    }

    return normalizeResolvedStreamUrl(cmd);
  })();

  inflightCreateLinkCache.set(inflightKey, runResolve);
  try {
    const finalUrl = await runResolve;
    const latestHdr = getStalkerPlaybackHeaders(portalUrl, macAddress);
    return {
      url: finalUrl,
      headers: latestHdr.headers,
      userAgent: latestHdr.userAgent,
      referer: latestHdr.referer,
      cookie: latestHdr.cookie,
      stalkerMac: normalizeStalkerMac(macAddress),
      stalkerPortal: normalizeStalkerPortalUrl(portalUrl)
    };
  } finally {
    if (inflightCreateLinkCache.get(inflightKey) === runResolve) {
      inflightCreateLinkCache.delete(inflightKey);
    }
  }
}

export async function resolveStalkerPlayableUrl(
  rawRef: string,
  playlist: Playlist,
  mediaHint: 'live' | 'movie' | 'series' = 'live',
  signal?: AbortSignal
): Promise<string> {
  const res = await resolveStalkerPlayback(rawRef, playlist, mediaHint, signal);
  return res.url;
}
