// Unified persistent diagnostic service for Achour Player
// Merges Android Native (MainActivity, Bridge, OkHttp, Media3) + HTML Pre-Splash + Capacitor + React events.
// Strictly read-only with respect to playback logic and aggressively redacts all sensitive credentials.

export interface DiagSplashEvent {
  wallMs: number;
  elapsedMs: number;
  deltaMs: number;
  source: string;
  stage: string;
  repeatCount?: number;
  detail?: string;
  error?: string;
}

export interface DiagSplashSession {
  launchSeq: number;
  startedAtWallMs: number;
  deviceModel?: string;
  sdkInt?: number;
  isTv?: boolean;
  isFireTv?: boolean;
  lastEventElapsedMs?: number;
  hasError?: boolean;
  duplicates?: string[];
  events: DiagSplashEvent[];
}

export interface DiagChannelEvent {
  wallMs: number;
  tMs?: number;
  gen?: number;
  url?: string;
  source: string;
  event: string;
  detail?: string;
}

export interface DiagChannelAttempt {
  attemptId: number;
  attemptNumber: number;
  channelKey: string;
  title: string;
  isPublicM3u: boolean;
  playbackGeneration: number;
  requestId?: string;
  originalUrl: string;
  finalUrl: string;
  startedAtWallMs: number;
  endedAtWallMs?: number;
  durationMs: number;
  durationToReadyMs: number;
  urlDetectedKind: string;
  rememberedKindAtStart: string;
  resolvedKind: string;
  activeStreamKind: string;
  compatTsMode: boolean;
  httpStatus: number;
  httpProtocol: string;
  contentType: string;
  responseConnectionHeader: string;
  redirectCount: number;
  redirects: string[];
  canceled: boolean;
  retried: boolean;
  retryCount: number;
  containerSwitched: boolean;
  outcome: string;
  errorCodeName: string;
  errorMessage: string;
  errorCauseChain: string;
  events: DiagChannelEvent[];
}

export interface DiagDeviceInfo {
  manufacturer?: string;
  model?: string;
  androidVersion?: string;
  sdkInt?: number;
  isTv?: boolean;
  isFireTv?: boolean;
  userAgent?: string;
  exportedAtWallMs?: number;
  platform?: 'android_native' | 'web';
}

export interface ChannelAttemptComparison {
  channelKey: string;
  title: string;
  isPublicM3u: boolean;
  firstAttempt: DiagChannelAttempt;
  secondAttempt: DiagChannelAttempt;
  differences: Array<{ field: string; firstValue: string; secondValue: string }>;
}

export interface UnifiedDiagnosticSnapshot {
  device: DiagDeviceInfo;
  splashSessions: DiagSplashSession[];
  channelAttempts: DiagChannelAttempt[];
  channelEvents: DiagChannelEvent[];
  comparisons: ChannelAttemptComparison[];
  nativeBridgeAvailable: boolean;
}

const WEB_SPLASH_STORAGE_KEY = 'achour_diag_web_splash_v1';
const MAX_WEB_SESSIONS = 4;
const MAX_WEB_EVENTS_PER_SESSION = 80;

const SENSITIVE_KV_RE = /(password|passwd|pwd|pass|username|user|token|access_token|auth|authorization|apikey|api_key|secret|signature|sig|cookie|set-cookie|jwt|session|mac|device_key)\s*([=:])\s*([^&;\s,"']+)/gi;
const XTREAM_PATH_RE = /(\/(?:live|movie|series)\/)([^/]+)\/([^/]+)(\/.*)?/gi;

let webBootInitialized = false;
let webSessionStartWallMs = Date.now();
let webLastEventWallMs = Date.now();
let activeWebSession: DiagSplashSession | null = null;
const activeWebStageCounts: Record<string, number> = {};

function sanitizeText(raw?: string | null): string {
  if (!raw) return '';
  let out = String(raw);
  out = out.replace(SENSITIVE_KV_RE, '$1$2***');
  out = out.replace(XTREAM_PATH_RE, '$1***/***$4');
  if (out.length > 480) out = out.slice(0, 480) + '...';
  return out;
}

function getNativeBridge(): any | null {
  try {
    const w = window as any;
    return w?.AchourNative || null;
  } catch {
    return null;
  }
}

function loadWebSplashSessions(): DiagSplashSession[] {
  try {
    const raw = localStorage.getItem(WEB_SPLASH_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveWebSplashSessions(sessions: DiagSplashSession[]): void {
  try {
    const trimmed = sessions.slice(-MAX_WEB_SESSIONS);
    localStorage.setItem(WEB_SPLASH_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Storage full or unavailable
  }
}

function ensureWebSession(): DiagSplashSession {
  if (activeWebSession) return activeWebSession;
  const existing = loadWebSplashSessions();
  const nextSeq = existing.length > 0 ? (existing[existing.length - 1].launchSeq || 0) + 1 : 1;
  webSessionStartWallMs = Date.now();
  webLastEventWallMs = webSessionStartWallMs;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  activeWebSession = {
    launchSeq: nextSeq,
    startedAtWallMs: webSessionStartWallMs,
    deviceModel: ua.slice(0, 80),
    isTv: /aft|fire\s?tv|android tv|smarttv|bravia/i.test(ua),
    isFireTv: /aft|silk|fire\s?tv/i.test(ua),
    duplicates: [],
    hasError: false,
    events: [],
  };
  existing.push(activeWebSession);
  saveWebSplashSessions(existing);
  return activeWebSession;
}

const DUPLICATE_TRACKED_STAGES = new Set([
  'HTML_PRE_SPLASH_SHOWN',
  'REACT_MAIN_ENTRY',
  'REACT_APP_MOUNT',
  'REACT_SPLASH_MOUNT',
  'REACT_DASHBOARD_MOUNT',
  'REACT_CLEAR_LAUNCH_BG_CALL',
]);

export function recordStartupDiag(
  source: 'html_pre_splash' | 'capacitor' | 'react_app' | 'react_splash' | 'react_dashboard' | 'android_native',
  stage: string,
  detail?: string,
  error?: string,
  explicitWallMs?: number
): void {
  const wallMs = explicitWallMs && explicitWallMs > 0 ? Math.round(explicitWallMs) : Date.now();
  const safeDetail = sanitizeText(detail);
  const safeError = sanitizeText(error);

  try {
    const session = ensureWebSession();
    const elapsedMs = Math.max(0, wallMs - webSessionStartWallMs);
    const deltaMs = Math.max(0, wallMs - webLastEventWallMs);
    webLastEventWallMs = Math.max(webLastEventWallMs, wallMs);

    const nextCount = (activeWebStageCounts[stage] || 0) + 1;
    activeWebStageCounts[stage] = nextCount;

    if (session.events.length < MAX_WEB_EVENTS_PER_SESSION) {
      const ev: DiagSplashEvent = {
        wallMs,
        elapsedMs,
        deltaMs,
        source,
        stage,
        repeatCount: nextCount,
        ...(safeDetail ? { detail: safeDetail } : {}),
        ...(safeError ? { error: safeError } : {}),
      };
      session.events.push(ev);
    }
    if (safeError) {
      session.hasError = true;
    }
    if (nextCount > 1 && DUPLICATE_TRACKED_STAGES.has(stage)) {
      session.duplicates = session.duplicates || [];
      session.duplicates.push(`${stage} (x${nextCount} @ +${elapsedMs}ms, source=${source})`);
    }
    session.lastEventElapsedMs = elapsedMs;

    const all = loadWebSplashSessions();
    const idx = all.findIndex((s) => s.launchSeq === session.launchSeq);
    if (idx >= 0) {
      all[idx] = session;
    } else {
      all.push(session);
    }
    saveWebSplashSessions(all);
  } catch {
    // Never break app startup for diagnostics
  }

  try {
    const native = getNativeBridge();
    if (native && typeof native.recordDiagnosticSplashEvent === 'function') {
      native.recordDiagnosticSplashEvent(source, stage, safeDetail, safeError, wallMs);
    }
  } catch {
    // Ignore native bridge error during early boot
  }
}

export function initBootDiagnostics(): void {
  if (webBootInitialized) return;
  webBootInitialized = true;

  ensureWebSession();

  try {
    const w = window as any;
    const earlyTrace: Array<{ source: string; stage: string; detail?: string; error?: string; wallMs?: number }> =
      Array.isArray(w.__ACHOUR_BOOT_TRACE__) ? w.__ACHOUR_BOOT_TRACE__ : [];
    if (earlyTrace.length > 0) {
      const firstWall = earlyTrace[0]?.wallMs;
      if (firstWall && firstWall > 0 && activeWebSession) {
        webSessionStartWallMs = firstWall;
        webLastEventWallMs = firstWall;
        activeWebSession.startedAtWallMs = firstWall;
      }
      for (const item of earlyTrace) {
        recordStartupDiag(
          (item.source as any) || 'html_pre_splash',
          item.stage || 'EARLY_EVENT',
          item.detail,
          item.error,
          item.wallMs
        );
      }
      w.__ACHOUR_BOOT_TRACE__ = [];
    }
  } catch {
    // Ignore
  }

  recordStartupDiag('react_app', 'REACT_MAIN_ENTRY', 'src/main.tsx executing');

  try {
    window.addEventListener('error', (ev) => {
      if (ev?.message) {
        recordStartupDiag('react_app', 'RUNTIME_WINDOW_ERROR', '', ev.message);
      }
    });
    window.addEventListener('unhandledrejection', (ev) => {
      const reason = ev?.reason;
      const msg = reason?.message ? String(reason.message) : String(reason || 'unhandled_rejection');
      recordStartupDiag('react_app', 'RUNTIME_UNHANDLED_REJECTION', '', msg);
    });
  } catch {
    // Ignore
  }
}

function buildChannelComparisons(attempts: DiagChannelAttempt[]): ChannelAttemptComparison[] {
  const byKey = new Map<string, DiagChannelAttempt[]>();
  for (const att of attempts) {
    if (!att.channelKey) continue;
    const list = byKey.get(att.channelKey) || [];
    list.push(att);
    byKey.set(att.channelKey, list);
  }

  const comparisons: ChannelAttemptComparison[] = [];
  for (const [channelKey, list] of byKey.entries()) {
    if (list.length < 2) continue;
    const sorted = [...list].sort((a, b) => a.startedAtWallMs - b.startedAtWallMs);
    // Prefer a failed/canceled/retried attempt followed by a READY attempt; otherwise compare last two.
    let first = sorted[sorted.length - 2];
    let second = sorted[sorted.length - 1];
    for (let i = 0; i < sorted.length - 1; i++) {
      const a = sorted[i];
      const b = sorted[i + 1];
      if (a.outcome !== 'READY' && b.outcome === 'READY') {
        first = a;
        second = b;
      }
    }

    const fields: Array<{ field: string; firstValue: string; secondValue: string }> = [];
    const cmp = (label: string, v1: unknown, v2: unknown) => {
      const s1 = v1 === undefined || v1 === null || v1 === '' ? '—' : String(v1);
      const s2 = v2 === undefined || v2 === null || v2 === '' ? '—' : String(v2);
      if (s1 !== s2) {
        fields.push({ field: label, firstValue: s1, secondValue: s2 });
      }
    };

    cmp('النتيجة (Outcome)', first.outcome, second.outcome);
    cmp('النوع المحفوظ مسبقاً (Remembered)', first.rememberedKindAtStart, second.rememberedKindAtStart);
    cmp('النوع المستخدم مبدئياً (Resolved)', first.resolvedKind, second.resolvedKind);
    cmp('النوع الفعلي (Active Kind)', first.activeStreamKind, second.activeStreamKind);
    cmp('HTTP Status', first.httpStatus || '—', second.httpStatus || '—');
    cmp('HTTP Protocol', first.httpProtocol, second.httpProtocol);
    cmp('Content-Type', first.contentType, second.contentType);
    cmp('Response Connection', first.responseConnectionHeader, second.responseConnectionHeader);
    cmp('عدد التحويلات (Redirects)', first.redirectCount, second.redirectCount);
    cmp('الرابط النهائي (Final URL)', first.finalUrl, second.finalUrl);
    cmp('أُلغي الطلب (Canceled)', first.canceled ? 'نعم' : 'لا', second.canceled ? 'نعم' : 'لا');
    cmp('إعادة محاولة (Retried)', first.retried ? `نعم (${first.retryCount})` : 'لا', second.retried ? `نعم (${second.retryCount})` : 'لا');
    cmp('تبديل الحاوية (Container Switch)', first.containerSwitched ? 'نعم' : 'لا', second.containerSwitched ? 'نعم' : 'لا');
    cmp('زمن الوصول لـ READY (ms)', first.durationToReadyMs >= 0 ? first.durationToReadyMs : '—', second.durationToReadyMs >= 0 ? second.durationToReadyMs : '—');
    cmp('الخطأ (Error Code)', first.errorCodeName, second.errorCodeName);
    cmp('سبب الخطأ (Cause Chain)', first.errorCauseChain, second.errorCauseChain);

    comparisons.push({
      channelKey,
      title: second.title || first.title || second.originalUrl,
      isPublicM3u: Boolean(first.isPublicM3u || second.isPublicM3u),
      firstAttempt: first,
      secondAttempt: second,
      differences: fields,
    });
  }

  return comparisons.sort((a, b) => b.secondAttempt.startedAtWallMs - a.secondAttempt.startedAtWallMs);
}

export function loadUnifiedDiagnostics(): UnifiedDiagnosticSnapshot {
  const native = getNativeBridge();
  let nativeAvailable = false;
  let device: DiagDeviceInfo = {
    platform: 'web',
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
    exportedAtWallMs: Date.now(),
  };
  let nativeSplashSessions: DiagSplashSession[] = [];
  let channelAttempts: DiagChannelAttempt[] = [];
  let channelEvents: DiagChannelEvent[] = [];

  if (native && typeof native.getNativeDiagnosticsJson === 'function') {
    nativeAvailable = true;
    try {
      const raw = native.getNativeDiagnosticsJson();
      const parsed = JSON.parse(raw || '{}');
      if (parsed?.device) {
        device = {
          ...parsed.device,
          platform: 'android_native',
          userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
        };
      }
      if (Array.isArray(parsed?.splashSessions)) {
        nativeSplashSessions = parsed.splashSessions;
      }
      if (Array.isArray(parsed?.channelAttempts)) {
        channelAttempts = parsed.channelAttempts;
      }
      if (Array.isArray(parsed?.channelEvents)) {
        channelEvents = parsed.channelEvents;
      }
    } catch {
      // Fallback to web logs only
    }
  }

  const splashSessions = nativeSplashSessions.length > 0 ? nativeSplashSessions : loadWebSplashSessions();
  // Sort newest attempts first in UI while keeping event order chronological inside each attempt
  const sortedAttempts = [...channelAttempts].sort((a, b) => b.startedAtWallMs - a.startedAtWallMs);
  const comparisons = buildChannelComparisons(channelAttempts);

  return {
    device,
    splashSessions: [...splashSessions].sort((a, b) => (b.startedAtWallMs || 0) - (a.startedAtWallMs || 0)),
    channelAttempts: sortedAttempts,
    channelEvents: [...channelEvents].sort((a, b) => b.wallMs - a.wallMs),
    comparisons,
    nativeBridgeAvailable: nativeAvailable,
  };
}

export function clearDiagnostics(scope: 'channels' | 'splash' | 'all'): void {
  try {
    const native = getNativeBridge();
    if (native && typeof native.clearNativeDiagnostics === 'function') {
      native.clearNativeDiagnostics(scope);
    }
  } catch {
    // Ignore
  }
  if (scope === 'splash' || scope === 'all') {
    try {
      localStorage.removeItem(WEB_SPLASH_STORAGE_KEY);
      activeWebSession = null;
      Object.keys(activeWebStageCounts).forEach((k) => delete activeWebStageCounts[k]);
    } catch {
      // Ignore
    }
  }
}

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

function formatDeviceHeader(snap: UnifiedDiagnosticSnapshot): string {
  const d = snap.device;
  return [
    '=== ACHOUR PLAYER DIAGNOSTIC REPORT ===',
    `Exported: ${new Date().toISOString()}`,
    `Platform: ${snap.nativeBridgeAvailable ? 'Android Native (Capacitor + Media3)' : 'Web Preview (no Android Native bridge)'}`,
    `Device: ${d.manufacturer || ''} ${d.model || ''}`.trim() || 'Device: Unknown',
    `Android: ${d.androidVersion || '—'} (SDK ${d.sdkInt || '—'}) | TV: ${Boolean(d.isTv)} | Fire TV: ${Boolean(d.isFireTv)}`,
    'NOTE: Passwords, tokens, Xtream credentials, cookies, and auth headers are redacted automatically.',
  ].join('\n');
}

export function buildSplashReport(snap: UnifiedDiagnosticSnapshot): string {
  const lines: string[] = [formatDeviceHeader(snap), '', '=== SPLASH SCREEN & APP STARTUP REPORT ==='];
  if (!snap.splashSessions.length) {
    lines.push('No splash/startup sessions recorded yet.');
    return lines.join('\n');
  }
  for (const session of snap.splashSessions) {
    lines.push('');
    lines.push(
      `--- Launch #${session.launchSeq} | Start: ${fmtTime(session.startedAtWallMs)} | Total: ${session.lastEventElapsedMs ?? 0}ms | HasError: ${Boolean(session.hasError)} ---`
    );
    if (session.duplicates && session.duplicates.length > 0) {
      lines.push(`DUPLICATES DETECTED: ${session.duplicates.join(' ; ')}`);
    }
    for (const ev of session.events || []) {
      const base = `[${fmtTime(ev.wallMs)} | +${ev.elapsedMs}ms | Δ+${ev.deltaMs}ms] [${ev.source}] ${ev.stage}${ev.repeatCount && ev.repeatCount > 1 ? ` (x${ev.repeatCount})` : ''}`;
      const extra = [ev.detail ? `detail=${ev.detail}` : '', ev.error ? `ERROR=${ev.error}` : '']
        .filter(Boolean)
        .join(' | ');
      lines.push(extra ? `${base} — ${extra}` : base);
    }
  }
  return lines.join('\n');
}

export function buildChannelsReport(snap: UnifiedDiagnosticSnapshot): string {
  const lines: string[] = [formatDeviceHeader(snap), '', '=== PUBLIC M3U & CHANNELS DIAGNOSTIC REPORT ==='];

  if (snap.comparisons.length > 0) {
    lines.push('');
    lines.push('--- AUTOMATIC COMPARISONS (Attempt 1 vs Attempt 2) ---');
    for (const c of snap.comparisons) {
      lines.push('');
      lines.push(`Channel: ${c.title} (PublicM3U=${c.isPublicM3u})`);
      lines.push(`URL: ${c.firstAttempt.originalUrl}`);
      lines.push(`Compare: Attempt #${c.firstAttempt.attemptNumber} (${c.firstAttempt.outcome}) vs Attempt #${c.secondAttempt.attemptNumber} (${c.secondAttempt.outcome})`);
      if (c.differences.length === 0) {
        lines.push('  No differences detected in tracked fields.');
      } else {
        for (const diff of c.differences) {
          lines.push(`  • ${diff.field}: [${diff.firstValue}]  --->  [${diff.secondValue}]`);
        }
      }
    }
  }

  lines.push('');
  lines.push('--- CHANNEL ATTEMPTS (Newest First) ---');
  if (!snap.channelAttempts.length) {
    lines.push('No live channel attempts recorded yet. Open a Live/Public M3U channel first.');
    return lines.join('\n');
  }
  for (const att of snap.channelAttempts) {
    lines.push('');
    lines.push(
      `[Attempt #${att.attemptNumber} | ID=${att.attemptId} | gen=${att.playbackGeneration}] ${att.title || '(no title)'} | PublicM3U=${att.isPublicM3u} | Outcome=${att.outcome}`
    );
    lines.push(`  Start: ${fmtTime(att.startedAtWallMs)} | Duration: ${att.durationMs}ms | ReadyIn: ${att.durationToReadyMs}ms`);
    lines.push(`  URL: ${att.originalUrl}`);
    if (att.finalUrl && att.finalUrl !== att.originalUrl) {
      lines.push(`  Final URL (after redirects=${att.redirectCount}): ${att.finalUrl}`);
    }
    if (att.redirects && att.redirects.length > 0) {
      lines.push(`  Redirect Chain: ${att.redirects.join(' | ')}`);
    }
    lines.push(
      `  Kinds: url=${att.urlDetectedKind} | remembered=${att.rememberedKindAtStart || 'none'} | resolved=${att.resolvedKind} | active=${att.activeStreamKind} | compatTs=${att.compatTsMode}`
    );
    lines.push(
      `  HTTP: status=${att.httpStatus} | proto=${att.httpProtocol || '—'} | ct=${att.contentType || '—'} | respConn=${att.responseConnectionHeader || '—'}`
    );
    lines.push(
      `  Flags: canceled=${att.canceled} | retried=${att.retried} (count=${att.retryCount}) | containerSwitched=${att.containerSwitched}`
    );
    if (att.errorCodeName || att.errorCauseChain) {
      lines.push(`  Error: ${att.errorCodeName} ${att.errorMessage} | Cause: ${att.errorCauseChain}`);
    }
    if (att.events && att.events.length > 0) {
      lines.push('  Timeline:');
      for (const ev of att.events) {
        lines.push(`    +${ev.tMs ?? 0}ms [${fmtTime(ev.wallMs)}] [${ev.source}] ${ev.event}${ev.detail ? ` — ${ev.detail}` : ''}`);
      }
    }
  }
  return lines.join('\n');
}

export function buildFullReport(snap: UnifiedDiagnosticSnapshot): string {
  return `${buildChannelsReport(snap)}\n\n\n${buildSplashReport(snap)}`;
}

export async function copyDiagnosticText(text: string): Promise<boolean> {
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback for Fire TV / WebView
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.top = '0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function exportDiagnosticTxt(
  filename: string,
  content: string
): { ok: boolean; path?: string; error?: string } {
  const native = getNativeBridge();
  if (native && typeof native.exportDiagnosticsFile === 'function') {
    try {
      const raw = native.exportDiagnosticsFile(filename, content);
      const parsed = JSON.parse(raw || '{}');
      return {
        ok: Boolean(parsed?.ok),
        path: parsed?.path,
        error: parsed?.error,
      };
    } catch (e: any) {
      return { ok: false, error: e?.message || 'Native export failed' };
    }
  }

  try {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { ok: true, path: filename };
  } catch (e: any) {
    return { ok: false, error: e?.message || 'Browser export failed' };
  }
}
