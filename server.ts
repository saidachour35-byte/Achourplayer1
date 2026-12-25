import express from 'express';
import cors from 'cors';
import { GoogleGenAI } from "@google/genai";
import axios from 'axios';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

import http from 'http';
import https from 'https';
import dns from 'dns';
import net from 'net';
import crypto from 'crypto';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = 3000;

// Configure global agents for IPTV streaming (bypass self-signed/expired certs on IPTV servers)
const insecureHttpsAgent = new https.Agent({
  rejectUnauthorized: false,
  keepAlive: true,
  maxSockets: 128,
  maxFreeSockets: 32,
  checkServerIdentity: () => undefined
});
const defaultHttpAgent = new http.Agent({
  keepAlive: true,
  maxSockets: 128,
  maxFreeSockets: 32
});

axios.defaults.httpsAgent = insecureHttpsAgent;
axios.defaults.httpAgent = defaultHttpAgent;

// Gemini Initialization
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || '',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    }
  }
});

app.use(cors());
app.use(express.json({ limit: '50mb' }));

const IPTV_USER_AGENTS = [
  'TiviMate/4.7.0 (Linux; Android 11; SHIELD Android TV Build/RQ1A.210105.003)',
  'IPTVSmartersPro/3.1.5 (Linux; Android 12)',
  'ExoPlayerLib/2.18.7',
  'Android/Media3/1.1.1',
  'VLC/3.0.20 LibVLC/3.0.20',
  'Lavf/60.3.100',
  'Mozilla/5.0 (QtEmbedded; U; Linux; C) AppleWebKit/533.3 MAG200/2.0.2',
  'Mozilla/5.0 (SMART-TV; LINUX; Tizen 6.0) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/4.0 Chrome/76.0.3809.146 TV Safari/537.36',
  'AppleCoreMedia/1.0.0.19G69 (Apple TV; U; CPU OS 15_6 like Mac OS X)',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
];

function getSafeHttpStatus(status?: number, defaultStatus = 502): number {
  if (typeof status === 'number' && status >= 200 && status <= 599) {
    return status;
  }
  return defaultStatus;
}

const stalkerResolvedEndpointCache = new Map<string, string>();
const stalkerSessionCookies = new Map<string, Map<string, string>>();

function isPrivateOrReservedIp(ip: string): boolean {
  const clean = String(ip || '').trim().toLowerCase();
  if (!clean) return true;
  if (clean.startsWith('::ffff:')) {
    return isPrivateOrReservedIp(clean.slice(7));
  }
  if (net.isIPv4(clean)) {
    const parts = clean.split('.').map(Number);
    if (parts.length !== 4 || parts.some(n => Number.isNaN(n) || n < 0 || n > 255)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && b === 0 && (parts[2] === 0 || parts[2] === 2)) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(clean)) {
    if (clean === '::' || clean === '::1') return true;
    if (clean.startsWith('fc') || clean.startsWith('fd')) return true;
    if (clean.startsWith('fe80:') || clean.startsWith('fe8') || clean.startsWith('fe9') || clean.startsWith('fea') || clean.startsWith('feb')) return true;
    if (clean.startsWith('ff')) return true;
    return false;
  }
  return true;
}

const safePortalHostCache = new Map<string, { expiresAt: number }>();
const SAFE_DNS_CACHE_TTL_MS = 60_000;

async function assertSafeExternalPortalUrl(rawInput: string): Promise<URL> {
  let sanitized = String(rawInput || '').trim();
  if (!sanitized) throw new Error('Missing portal URL');
  if (!/^https?:\/\//i.test(sanitized)) {
    sanitized = 'http://' + sanitized;
  }
  const urlObj = new URL(sanitized);
  if (urlObj.protocol !== 'http:' && urlObj.protocol !== 'https:') {
    throw new Error('Only http and https URLs are permitted');
  }
  const hostname = urlObj.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('Local or internal hostnames are not allowed');
  }
  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error('Private or loopback IP addresses are not allowed');
    }
    return urlObj;
  }
  const cachedDns = safePortalHostCache.get(hostname);
  if (cachedDns && cachedDns.expiresAt > Date.now()) {
    return urlObj;
  }
  const resolved = await dns.promises.lookup(hostname, { all: true });
  if (!resolved || resolved.length === 0) {
    throw new Error('Unable to resolve portal host');
  }
  for (const addr of resolved) {
    if (isPrivateOrReservedIp(addr.address)) {
      safePortalHostCache.delete(hostname);
      throw new Error('Resolved IP address is private or loopback');
    }
  }
  safePortalHostCache.set(hostname, { expiresAt: Date.now() + SAFE_DNS_CACHE_TTL_MS });
  return urlObj;
}

function sanitizeStalkerMac(rawMac: string): string {
  const cleaned = String(rawMac || '').trim().toUpperCase().replace(/[^0-9A-F:-]/g, '');
  const hexOnly = cleaned.replace(/[:-]/g, '');
  if (/^[0-9A-F]{12}$/.test(hexOnly)) {
    return hexOnly.match(/.{2}/g)!.join(':');
  }
  return cleaned.replace(/[^0-9A-F:]/g, '') || '00:1A:79:00:00:01';
}

function deriveStalkerSerial(mac: string): { sn: string; deviceId: string; deviceId2: string } {
  const md5 = crypto.createHash('md5').update(mac).digest('hex').toUpperCase();
  const sha = crypto.createHash('sha256').update(mac).digest('hex').toUpperCase();
  return {
    sn: md5.slice(0, 13),
    deviceId: sha,
    deviceId2: sha
  };
}

function buildStalkerCandidateEndpoints(sanitizedUrl: string): string[] {
  const noTrailing = sanitizedUrl.replace(/\/+$/, '').split('?')[0];
  const cached = stalkerResolvedEndpointCache.get(noTrailing);
  const candidates: string[] = [];
  const pushUnique = (u: string) => {
    if (u && !candidates.includes(u)) candidates.push(u);
  };
  if (cached) pushUnique(cached);

  if (/\/(load|portal)\.php$/i.test(noTrailing)) {
    pushUnique(noTrailing);
  }

  let origin = '';
  try {
    origin = new URL(noTrailing).origin;
  } catch {}

  const hadTrailingC = /\/c$/i.test(noTrailing);
  const withoutC = noTrailing.replace(/\/c$/i, '');
  if (/\/stalker_portal$/i.test(withoutC)) {
    pushUnique(`${withoutC}/server/load.php`);
    pushUnique(`${withoutC}/portal.php`);
  } else if (hadTrailingC) {
    // Classic /c portal roots (e.g. XUI.ONE / XtreamUI / Stalker) most commonly route to /portal.php or /server/load.php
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
}

function parseStalkerPayload(rawData: any): { authFailed?: boolean; parsed: any } {
  if (rawData === null || rawData === undefined) return { parsed: null };
  if (typeof rawData === 'object') return { parsed: rawData };
  if (typeof rawData !== 'string') return { parsed: null };
  const trimmed = rawData.replace(/^\uFEFF/, '').trim();
  if (!trimmed) return { parsed: null };
  if (trimmed === 'Authorization failed.' || trimmed === 'Access denied.' || /^authorization failed\.?$/i.test(trimmed)) {
    return { authFailed: true, parsed: null };
  }
  try {
    return { parsed: JSON.parse(trimmed) };
  } catch {
    // Some PHP Stalker portals emit PHP Notices/Warnings before JSON (e.g. "<b>Warning</b>...{"js":...}")
    if (/<!DOCTYPE|<html[\s>]|<title>/i.test(trimmed) && !/"js"\s*:/.test(trimmed)) {
      return { parsed: null };
    }
    const jsIdx = trimmed.indexOf('{"js"');
    const objStart = jsIdx >= 0 ? jsIdx : trimmed.indexOf('{');
    const arrStart = trimmed.indexOf('[');
    const startIdx = objStart >= 0 && (arrStart < 0 || objStart < arrStart) ? objStart : arrStart;
    if (startIdx >= 0) {
      const endChar = trimmed[startIdx] === '[' ? ']' : '}';
      const endIdx = trimmed.lastIndexOf(endChar);
      if (endIdx > startIdx) {
        try {
          return { parsed: JSON.parse(trimmed.slice(startIdx, endIdx + 1)) };
        } catch {}
      }
    }
    return { parsed: null };
  }
}

async function performStalkerRequest(
  portalUrlObj: URL,
  mac: string,
  queryParams: Record<string, string>,
  token?: string,
  outerSignal?: AbortSignal
): Promise<{ status: number; data: any; endpoint: string; errorDetail?: string }> {
  const cleanMac = sanitizeStalkerMac(mac);
  const { sn } = deriveStalkerSerial(cleanMac);
  const baseKey = portalUrlObj.toString().replace(/\/+$/, '').split('?')[0];
  const cachedEndpoint = stalkerResolvedEndpointCache.get(baseKey);
  const allCandidates = buildStalkerCandidateEndpoints(baseKey);
  const isPagingListAction = queryParams.action === 'get_ordered_list';
  const candidates = cachedEndpoint && isPagingListAction ? [cachedEndpoint] : allCandidates;

  const sessionKey = `${portalUrlObj.origin}|${cleanMac}`;
  const existingCookies = stalkerSessionCookies.get(sessionKey);
  const cookieParts = [
    `mac=${encodeURIComponent(cleanMac)}`,
    'stb_lang=en',
    'timezone=GMT'
  ];
  if (existingCookies) {
    for (const [ck, cv] of existingCookies.entries()) {
      cookieParts.push(`${ck}=${cv}`);
    }
  }

  const headers: Record<string, string> = {
    'User-Agent': 'Mozilla/5.0 (QtEmbedded; U; Linux; C) AppleWebKit/533.3 (KHTML, like Gecko) MAG200 stbapp ver: 2 rev: 250 Mobile Safari/533.3',
    'X-User-Agent': 'Model: MAG250; Link: WiFi',
    'SN': sn,
    'Cookie': `${cookieParts.join('; ')};`,
    'Referer': `${portalUrlObj.origin}/c/`,
    'Accept': 'application/json, text/javascript, */*; q=0.01',
    'Accept-Encoding': 'gzip, deflate',
    'Connection': 'keep-alive'
  };
  const cleanToken = String(token || '').replace(/[\r\n]/g, '').trim();
  if (cleanToken) {
    headers['Authorization'] = `Bearer ${cleanToken}`;
  }

  const getStatusPriority = (s: number) => {
    if (s === 429) return 5;
    if (s === 512 || s === 403 || s === 401) return 4;
    if (s === 504 || s === 408) return 4;
    if (s >= 500 && s !== 502) return 3;
    if (s > 0 && s !== 404 && s !== 502) return 2;
    if (s === 404) return 1;
    return 0;
  };

  let lastStatus = 502;
  let lastData: any = null;
  let lastEndpoint = candidates[0] || baseKey;
  let lastErrDetail: string | undefined;
  const reqTimeout = queryParams.action === 'get_all_channels' ? 44000 : 14000;
  const overallDeadlineAt = Date.now() + (queryParams.action === 'get_all_channels' ? 46000 : 16500);

  for (const endpoint of candidates) {
    if (outerSignal?.aborted) {
      return { status: 499, data: null, endpoint: lastEndpoint, errorDetail: 'client_aborted' };
    }
    const remainingBudgetMs = overallDeadlineAt - Date.now();
    if (remainingBudgetMs <= 250) {
      lastStatus = 504;
      lastErrDetail = 'overall_proxy_timeout';
      break;
    }

    const search = new URLSearchParams();
    Object.entries(queryParams).forEach(([k, v]) => {
      if (v !== undefined && v !== null) {
        search.set(k, String(v));
      }
    });
    if (!search.has('JsHttpRequest')) {
      search.set('JsHttpRequest', '1-xml');
    }
    const targetUrl = `${endpoint}?${search.toString()}`;

    const attemptTimeoutMs = Math.min(reqTimeout, remainingBudgetMs);
    const attemptAbort = new AbortController();
    let timedOut = false;
    const onOuterAbort = () => attemptAbort.abort();
    outerSignal?.addEventListener('abort', onOuterAbort, { once: true });
    const attemptTimer = setTimeout(() => {
      timedOut = true;
      attemptAbort.abort();
    }, attemptTimeoutMs);

    try {
      const response = await axios.get(targetUrl, {
        timeout: attemptTimeoutMs,
        signal: attemptAbort.signal,
        headers,
        maxRedirects: 5,
        httpsAgent: insecureHttpsAgent,
        httpAgent: defaultHttpAgent,
        responseType: 'text',
        transformResponse: [(d) => d],
        validateStatus: () => true
      });
      const setCookies = response.headers?.['set-cookie'];
      if (Array.isArray(setCookies) && setCookies.length > 0) {
        let jar = stalkerSessionCookies.get(sessionKey);
        if (!jar) {
          jar = new Map<string, string>();
          stalkerSessionCookies.set(sessionKey, jar);
        }
        for (const sc of setCookies) {
          const kv = String(sc).split(';')[0];
          const eqIdx = kv.indexOf('=');
          if (eqIdx > 0) {
            const cName = kv.slice(0, eqIdx).trim();
            const cVal = kv.slice(eqIdx + 1).trim();
            if (cName && cName !== 'mac' && cName !== 'stb_lang' && cName !== 'timezone' && cVal && cVal !== 'deleted') {
              jar.set(cName, cVal);
            }
          }
        }
      }
      const { authFailed, parsed } = parseStalkerPayload(response.data);
      if (authFailed) {
        stalkerResolvedEndpointCache.set(baseKey, endpoint);
        return { status: 401, data: { error: 'Authorization failed.' }, endpoint };
      }
      if (response.status >= 200 && response.status < 300 && parsed !== null) {
        stalkerResolvedEndpointCache.set(baseKey, endpoint);
        return { status: response.status, data: parsed, endpoint };
      }
      if (getStatusPriority(response.status) > getStatusPriority(lastStatus)) {
        lastStatus = response.status;
        lastEndpoint = endpoint;
      }
      if (parsed !== null && response.status !== 404) {
        lastData = parsed;
      }
      if (response.status === 429 || response.status === 401 || response.status === 403 || response.status === 512) {
        break;
      }
      if (cachedEndpoint && endpoint === cachedEndpoint) {
        if (response.status === 404) {
          stalkerResolvedEndpointCache.delete(baseKey);
        } else {
          break;
        }
      }
    } catch (err: any) {
      if (outerSignal?.aborted) {
        return { status: 499, data: null, endpoint: lastEndpoint, errorDetail: 'client_aborted' };
      }
      const isTimeoutErr =
        timedOut ||
        err?.code === 'ECONNABORTED' ||
        err?.code === 'ETIMEDOUT' ||
        /timeout/i.test(String(err?.message || ''));
      const errStatus = isTimeoutErr ? 504 : (err?.response?.status || 502);
      lastErrDetail = err?.message || (isTimeoutErr ? 'Upstream portal request timed out' : undefined);
      if (getStatusPriority(errStatus) > getStatusPriority(lastStatus)) {
        lastStatus = errStatus;
        lastEndpoint = endpoint;
      }
      if (cachedEndpoint && endpoint === cachedEndpoint) {
        if (!isTimeoutErr && errStatus === 404) {
          stalkerResolvedEndpointCache.delete(baseKey);
        }
        break;
      }
    } finally {
      clearTimeout(attemptTimer);
      outerSignal?.removeEventListener('abort', onOuterAbort);
    }
  }

  return { status: lastStatus, data: lastData, endpoint: lastEndpoint, errorDetail: lastErrDetail };
}

// IPTV Proxies
app.get('/api/proxy/m3u', async (req, res) => {
  const rawUrl = (req.query.url || req.query.link) as string | undefined;
  if (!rawUrl) {
    return res.status(400).json({ error: 'Missing m3u url parameter' });
  }

  let sanitizedUrl = rawUrl.trim();
  if (sanitizedUrl.includes('github.com/') && sanitizedUrl.includes('/blob/')) {
    sanitizedUrl = sanitizedUrl.replace('github.com/', 'raw.githubusercontent.com/').replace('/blob/', '/');
  }
  if (!sanitizedUrl.startsWith('http://') && !sanitizedUrl.startsWith('https://')) {
    sanitizedUrl = 'http://' + sanitizedUrl;
  }

  let lastStatus = 500;
  let lastErrMsg = '';

  for (const ua of IPTV_USER_AGENTS) {
    try {
      const response = await axios.get(sanitizedUrl, {
        timeout: 180000,
        responseType: 'stream',
        maxContentLength: 1024 * 1024 * 1024,
        maxBodyLength: 1024 * 1024 * 1024,
        headers: {
          'User-Agent': ua,
          'Accept': '*/*',
          'Accept-Encoding': 'gzip, deflate',
          'Connection': 'keep-alive',
          'Iptv-User-Agent': 'IPTVSmarters'
        },
        maxRedirects: 10,
        validateStatus: () => true
      });

      lastStatus = response.status;
      if (response.status >= 400 && response.status !== 884) {
        try { response.data?.destroy?.(); } catch {}
        lastErrMsg = `Upstream status ${response.status}`;
        continue;
      }

      const stream = response.data as NodeJS.ReadableStream & { destroy?: () => void };
      const streamedOk = await new Promise<boolean>((resolve) => {
        let resolved = false;
        let initialBuf = Buffer.alloc(0);
        const cleanup = () => {
          stream.removeListener('data', onData);
          stream.removeListener('end', onEnd);
          stream.removeListener('error', onErr);
        };
        const finish = (ok: boolean, firstChunk?: Buffer) => {
          if (resolved) return;
          resolved = true;
          cleanup();
          if (ok) {
            res.status(200);
            res.setHeader('Content-Type', 'text/plain; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache');
            if (firstChunk && firstChunk.length > 0) {
              res.write(firstChunk);
            }
            req.on('close', () => {
              try { stream.destroy?.(); } catch {}
            });
            stream.pipe(res);
          } else {
            try { stream.destroy?.(); } catch {}
          }
          resolve(ok);
        };
        const onData = (chunk: Buffer) => {
          initialBuf = Buffer.concat([initialBuf, chunk]);
          const str = initialBuf.toString('utf8', 0, Math.min(initialBuf.length, 512));
          if (str.includes('#EXTM3U') || str.includes('#EXTINF') || (str.includes('http') && initialBuf.length > 20)) {
            finish(true, initialBuf);
          } else if (initialBuf.length > 1024) {
            lastErrMsg = 'Invalid M3U header';
            finish(false);
          }
        };
        const onEnd = () => {
          const str = initialBuf.toString('utf8');
          if (str.includes('#EXTM3U') || str.includes('#EXTINF') || (str.includes('http') && str.length > 20) || (response.status >= 200 && response.status < 300 && str.length > 0)) {
            finish(true, initialBuf);
          } else {
            lastErrMsg = `Upstream status ${response.status}`;
            finish(false);
          }
        };
        const onErr = (e: any) => {
          lastErrMsg = e?.message || 'Stream failed';
          finish(false);
        };
        stream.on('data', onData);
        stream.on('end', onEnd);
        stream.on('error', onErr);
      });

      if (streamedOk) {
        return;
      }
    } catch (err: any) {
      lastErrMsg = err.message || 'Request failed';
      lastStatus = err.response?.status || lastStatus;
    }
  }

  const is884 = lastStatus === 884 || lastErrMsg.includes('884');
  const isConnRefused = lastErrMsg.includes('ECONNREFUSED');
  const isTimeout = lastErrMsg.includes('timeout') || lastErrMsg.includes('ETIMEDOUT');

  console.warn(`[M3U Proxy] ${sanitizedUrl} returned status ${lastStatus} (${lastErrMsg})`);

  const safeStatus = getSafeHttpStatus(lastStatus, 502);
  res.status(safeStatus).json({
    error: is884 
      ? 'Upstream IPTV server connection limit reached or account expired (Code 884)' 
      : isConnRefused
        ? 'IPTV Server refused connection. The server might be down or blocking the IP.'
        : isTimeout
          ? 'IPTV Server timed out. The connection is too slow.'
          : 'Failed to fetch M3U playlist from IPTV provider',
    upstreamStatus: lastStatus,
    message: lastErrMsg
  });
});

app.get('/api/proxy/xtream', async (req, res) => {
  let rawHost = (req.query.url || req.query.portal || req.query.host) as string | undefined;
  let username = req.query.username as string | undefined;
  let password = req.query.password as string | undefined;
  let action = req.query.action as string | undefined;

  if (rawHost) {
    try {
      const uObj = new URL(rawHost.startsWith('http') ? rawHost : 'http://' + rawHost);
      const u = uObj.searchParams.get('username');
      const p = uObj.searchParams.get('password');
      const a = uObj.searchParams.get('action');
      if (u && !username) username = u;
      if (p && !password) password = p;
      if (a && !action) action = a;

      uObj.searchParams.forEach((val, key) => {
        if (key !== 'username' && key !== 'password' && key !== 'action' && key !== 'url' && val) {
          if (!req.query[key]) {
            (req.query as any)[key] = val;
          }
        }
      });
    } catch (e) {}
  }

  if (!rawHost || !username || !password) {
    return res.status(400).json({ 
      error: 'Missing parameters', 
      received: { host: !!rawHost, username: !!username, password: !!password } 
    });
  }

  let sanitizedUrl = rawHost.trim().replace(/\/+$/, '');
  sanitizedUrl = sanitizedUrl.replace(/\/(player_api|get|index)\.php.*$/i, '').replace(/\/c\/?$/i, '').replace(/\?.*$/, '').replace(/\/+$/, '');
  if (!sanitizedUrl.startsWith('http://') && !sanitizedUrl.startsWith('https://')) {
    sanitizedUrl = 'http://' + sanitizedUrl;
  }

  let additionalParams = '';
  if (action && action !== 'auth' && action !== 'login') {
    additionalParams += `&action=${encodeURIComponent(action.trim())}`;
  }

  const reservedParams = new Set(['url', 'portal', 'host', 'username', 'password', 'action']);
  for (const [key, val] of Object.entries(req.query)) {
    if (!reservedParams.has(key) && val !== undefined && val !== '') {
      additionalParams += `&${encodeURIComponent(key)}=${encodeURIComponent(String(val).trim())}`;
    }
  }

  const targetUrls = [
    `${sanitizedUrl}/player_api.php?username=${encodeURIComponent(username.trim())}&password=${encodeURIComponent(password.trim())}${additionalParams}`,
    `${sanitizedUrl}/get.php?username=${encodeURIComponent(username.trim())}&password=${encodeURIComponent(password.trim())}${additionalParams}`,
    `${sanitizedUrl}/index.php?username=${encodeURIComponent(username.trim())}&password=${encodeURIComponent(password.trim())}${additionalParams}`
  ];

  let lastStatus = 500;
  let lastErrMsg = '';

  const primaryUas = [
    'IPTVSmartersPro/3.1.5 (Linux; Android 12)',
    'TiviMate/4.7.0 (Linux; Android 11; SHIELD Android TV)',
    'ExoPlayerLib/2.18.7'
  ];

  const bulkStreamActions = new Set(['get_live_streams', 'get_vod_streams', 'get_series']);
  const isBulkAction = Boolean(action && bulkStreamActions.has(action.trim()));

  for (const targetUrl of targetUrls) {
    for (const ua of primaryUas) {
      try {
        console.log(`[Xtream Proxy] Requesting: ${targetUrl} (Action: ${action || 'auth'})`);
        if (isBulkAction) {
          const response = await axios.get(targetUrl, {
            timeout: 240000,
            responseType: 'stream',
            maxContentLength: 1024 * 1024 * 1024,
            maxBodyLength: 1024 * 1024 * 1024,
            headers: {
              'User-Agent': ua,
              'Accept': 'application/json, text/plain, */*',
              'Accept-Language': 'en-US,en;q=0.9,ar;q=0.8',
              'X-Requested-With': 'com.nathnetwork.iptvsmarters',
              'Accept-Encoding': 'gzip, deflate',
              'Connection': 'keep-alive'
            },
            validateStatus: (status) => (status >= 200 && status < 400) || status === 884
          });

          lastStatus = response.status;
          if (response.status === 401 || response.status === 404) {
            try { response.data?.destroy?.(); } catch {}
            return res.status(response.status).json({
              error: response.status === 401 ? 'Unauthorized: Invalid username, password, or expired subscription (401)' : 'Not Found: Invalid portal URL or endpoint (404)',
              upstreamStatus: response.status
            });
          }

          const stream = response.data as NodeJS.ReadableStream & { destroy?: () => void };
          const isValidJsonStart = await new Promise<boolean>((resolve) => {
            let resolved = false;
            let initialBuf = Buffer.alloc(0);
            const cleanup = () => {
              stream.removeListener('data', onData);
              stream.removeListener('end', onEnd);
              stream.removeListener('error', onErr);
            };
            const finish = (ok: boolean, firstChunk?: Buffer) => {
              if (resolved) return;
              resolved = true;
              cleanup();
              if (ok) {
                res.status(200);
                res.setHeader('Content-Type', 'application/json; charset=utf-8');
                res.setHeader('Cache-Control', 'no-cache');
                if (firstChunk && firstChunk.length > 0) {
                  res.write(firstChunk);
                }
                req.on('close', () => {
                  try { stream.destroy?.(); } catch {}
                });
                stream.pipe(res);
              } else {
                try { stream.destroy?.(); } catch {}
              }
              resolve(ok);
            };
            const onData = (chunk: Buffer) => {
              initialBuf = Buffer.concat([initialBuf, chunk]);
              const str = initialBuf.toString('utf8', 0, Math.min(initialBuf.length, 256)).replace(/^\uFEFF/, '').trimStart();
              if (str.length === 0) return;
              if (str.startsWith('<')) {
                lastErrMsg = 'Upstream server returned HTML instead of JSON';
                finish(false);
              } else if (str.startsWith('[') || str.startsWith('{')) {
                finish(true, initialBuf);
              } else if (initialBuf.length > 256) {
                lastErrMsg = 'Invalid data format';
                finish(false);
              }
            };
            const onEnd = () => {
              const str = initialBuf.toString('utf8').replace(/^\uFEFF/, '').trim();
              if (str.startsWith('[') || str.startsWith('{')) {
                finish(true, initialBuf);
              } else {
                lastErrMsg = 'Empty or invalid stream response';
                finish(false);
              }
            };
            const onErr = (e: any) => {
              lastErrMsg = e?.message || 'Stream error';
              finish(false);
            };
            stream.on('data', onData);
            stream.on('end', onEnd);
            stream.on('error', onErr);
          });

          if (isValidJsonStart) {
            return;
          }
          continue;
        }

        const response = await axios.get(targetUrl, { 
          timeout: 60000,
          maxContentLength: 500 * 1024 * 1024,
          maxBodyLength: 500 * 1024 * 1024,
          headers: { 
            'User-Agent': ua,
            'Accept': 'application/json, text/plain, */*',
            'Accept-Language': 'en-US,en;q=0.9,ar;q=0.8',
            'X-Requested-With': 'com.nathnetwork.iptvsmarters',
            'Accept-Encoding': 'gzip, deflate',
            'Connection': 'keep-alive'
          },
          validateStatus: (status) => (status >= 200 && status < 400) || status === 884
        });

        lastStatus = response.status;
        if (response.status === 401 || response.status === 404) {
          console.warn(`[Xtream Proxy] Upstream returned status ${response.status} for ${targetUrl}`);
          return res.status(response.status).json({
            error: response.status === 401 ? 'Unauthorized: Invalid username, password, or expired subscription (401)' : 'Not Found: Invalid portal URL or endpoint (404)',
            upstreamStatus: response.status
          });
        }
        
        let rawData = response.data;
        if (typeof rawData === 'string') {
          const trimmed = rawData.replace(/^\uFEFF/, '').trim();
          if (trimmed.startsWith('<')) {
            console.warn(`[Xtream Proxy] Upstream returned HTML (status ${response.status}) instead of JSON for action ${action}`);
            if (response.status === 403) {
              lastErrMsg = 'Forbidden: Server blocked access or IP/User-Agent (403)';
            } else if (response.status === 429) {
              lastErrMsg = 'Too Many Requests: Rate limited (429)';
            } else {
              lastErrMsg = 'Upstream server returned HTML block or error page';
            }
            continue;
          }
          try { rawData = JSON.parse(trimmed); } catch(e) {}
        }

        if (rawData && typeof rawData === 'object') {
          return res.json(rawData);
        }
        
        lastErrMsg = `Invalid data format`;
      } catch (error: any) {
        lastStatus = error.response?.status || 500;
        lastErrMsg = error.message;

        if (lastStatus === 401 || lastStatus === 404) {
          console.warn(`[Xtream Proxy] Upstream returned status ${lastStatus} for target URL`);
          return res.status(lastStatus).json({
            error: lastStatus === 401 ? 'Unauthorized: Invalid username, password, or expired subscription (401)' : 'Not Found: Invalid portal URL or endpoint (404)',
            upstreamStatus: lastStatus,
            message: lastErrMsg
          });
        }

        if (lastStatus === 429 || lastStatus === 403) {
          console.warn(`[Xtream Proxy] Status ${lastStatus} encountered. Delaying before retry...`);
          await new Promise(resolve => setTimeout(resolve, 2500));
          continue;
        }
        
        console.error(`[Xtream Proxy Error] Action: ${action}, Status: ${lastStatus}, Msg: ${lastErrMsg}`);
      }
    }
  }

  const is884 = lastStatus === 884 || lastErrMsg.includes('884');
  const isConnRefused = lastErrMsg.includes('ECONNREFUSED');
  const isTimeout = lastErrMsg.includes('timeout') || lastErrMsg.includes('ETIMEDOUT');

  console.warn(`[Xtream Proxy] ${sanitizedUrl} returned status ${lastStatus} (${lastErrMsg})`);

  const safeStatus = getSafeHttpStatus(lastStatus, 502);
  res.status(safeStatus).json({ 
    error: is884 
      ? 'Xtream provider rejected connection (Status 884: Max connections reached or expired)' 
      : isConnRefused
        ? 'Xtream Server refused connection. The server might be down or blocking the IP.'
        : isTimeout
          ? 'Xtream Server timed out. The connection is too slow.'
          : 'Failed to fetch from Xtream provider', 
    upstreamStatus: lastStatus, 
    message: lastErrMsg 
  });
});

app.get('/api/proxy/stalker', async (req, res) => {
  const rawHost = (req.query.url || req.query.portal) as string | undefined;
  const mac = (req.query.mac || req.query.macAddress || '00:1A:79:00:00:01') as string;
  const headerAuth = typeof req.headers.authorization === 'string' && req.headers.authorization.startsWith('Bearer ')
    ? req.headers.authorization.slice(7).trim()
    : '';
  const token = String(req.query.token || headerAuth || '').trim();

  if (!rawHost) {
    return res.status(400).json({ error: 'Missing portal url' });
  }

  let portalUrlObj: URL;
  try {
    portalUrlObj = await assertSafeExternalPortalUrl(rawHost);
  } catch (ssrfErr: any) {
    return res.status(403).json({ error: ssrfErr?.message || 'Portal URL rejected by security policy' });
  }

  const forwardedParams: Record<string, string> = {};
  const excludedKeys = new Set(['url', 'portal', 'mac', 'macAddress', 'token']);
  Object.entries(req.query).forEach(([k, v]) => {
    if (excludedKeys.has(k) || v === undefined || v === null) return;
    forwardedParams[k] = Array.isArray(v) ? String(v[0] ?? '') : String(v);
  });

  if (!forwardedParams.action) forwardedParams.action = 'handshake';
  if (!forwardedParams.type) {
    forwardedParams.type = (forwardedParams.action === 'handshake' || forwardedParams.action === 'get_profile') ? 'stb' : 'itv';
  }

  const reqAbort = new AbortController();
  const onReqClose = () => {
    reqAbort.abort();
  };
  req.on('close', onReqClose);

  try {
    const result = await performStalkerRequest(portalUrlObj, mac, forwardedParams, token, reqAbort.signal);
    if (reqAbort.signal.aborted || res.headersSent || res.writableEnded) {
      return;
    }
    if (result.status >= 200 && result.status < 300 && result.data !== null) {
      return res.json(result.data);
    }
    if (result.data !== null) {
      return res.status(getSafeHttpStatus(result.status, 502)).json(result.data);
    }

    const safeStatus = getSafeHttpStatus(result.status, 502);
    const errDetail =
      result.status === 512 || result.status === 403
        ? `البوابة رفضت الاتصال من خادم المعاينة السحابي (كود ${result.status}) — قد تحظر البوابة عناوين السيرفرات السحابية أو عنوان MAC غير مُفعّل؛ على تطبيق Android/Fire TV يتم الاتصال مباشرةً من جهازك.`
        : result.status === 429
        ? `تم تجاوز حد الطلبات المؤقت من البوابة (كود 429) — انتظر لحظة ثم أعد المحاولة.`
        : result.status === 504
        ? `Stalker portal request timeout (HTTP 504)${result.errorDetail ? `: ${result.errorDetail}` : ''}`
        : `Stalker portal returned non-JSON or error status (HTTP ${result.status})`;
    return res.status(safeStatus).json({
      error: errDetail,
      upstreamStatus: result.status
    });
  } catch (error: any) {
    if (reqAbort.signal.aborted || res.headersSent || res.writableEnded) {
      return;
    }
    const lastStatus = error?.response?.status || 502;
    console.warn(`[Stalker Proxy] ${portalUrlObj.origin} error: ${error?.message}`);
    return res.status(getSafeHttpStatus(lastStatus, 502)).json({
      error: 'Failed to fetch from Stalker Portal',
      message: error?.message,
      upstreamStatus: lastStatus
    });
  } finally {
    req.off('close', onReqClose);
  }
});

// Playlist Validator Endpoint
app.post('/api/validate/playlist', async (req, res) => {
  const { type, url, host, username, password, macAddress } = req.body;
  
  try {
    if (type === 'xtream') {
      const serverHost = url || host;
      if (!serverHost || !username || !password) {
        return res.status(400).json({ valid: false, message: 'Missing Xtream credentials' });
      }

      let sanitizedUrl = serverHost.trim().replace(/\/+$/, '');
      sanitizedUrl = sanitizedUrl.replace(/\/(player_api|get|index)\.php.*$/i, '').replace(/\/c\/?$/i, '').replace(/\?.*$/, '').replace(/\/+$/, '');
      if (!sanitizedUrl.startsWith('http://') && !sanitizedUrl.startsWith('https://')) {
        sanitizedUrl = 'http://' + sanitizedUrl;
      }

      const testUrl = `${sanitizedUrl}/player_api.php?username=${encodeURIComponent(username.trim())}&password=${encodeURIComponent(password.trim())}`;
      const response = await axios.get(testUrl, {
        timeout: 20000,
        headers: { 
          'User-Agent': 'IPTVSmartersPro/2.2.1 (Linux; Android 11)',
          'Accept': 'application/json, text/plain, */*'
        },
        maxRedirects: 10,
        httpsAgent: insecureHttpsAgent,
        httpAgent: defaultHttpAgent,
        validateStatus: (status) => (status >= 200 && status < 400) || status === 884
      });

      if (response.status === 884) {
        return res.json({
          valid: false,
          upstreamStatus: 884,
          message: 'السيرفر رفض الاتصال (كود 884: تجاوز الحد الأقصى للأجهزة المتصلة أو انتهاء الاشتراك) / Server rejected connection (Status 884: Concurrent connections limit reached or account expired)'
        });
      }

      let data = response.data;
      if (typeof data === 'string') {
        const trimmed = data.trim();
        if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
          try {
            data = JSON.parse(trimmed);
          } catch (e) {}
        }
      }

      if (data && data.user_info) {
        const isAuth = data.user_info.auth === 1 || data.user_info.status === 'Active';
        return res.json({
          valid: isAuth,
          userInfo: data.user_info,
          serverInfo: data.server_info,
          message: isAuth ? 'Authentication successful' : (data.user_info.message || 'Account expired or invalid')
        });
      }
      return res.json({ valid: response.status >= 200 && response.status < 300, data });
    } else if (type === 'm3u') {
      if (!url) return res.status(400).json({ valid: false, message: 'Missing M3U URL' });
      let sanitizedUrl = url.trim();
      if (!sanitizedUrl.startsWith('http://') && !sanitizedUrl.startsWith('https://')) {
        sanitizedUrl = 'http://' + sanitizedUrl;
      }
      const response = await axios.get(sanitizedUrl, {
        timeout: 20000,
        headers: { 'User-Agent': 'IPTVSmartersPro/2.2.1 (Linux; Android 11)' },
        validateStatus: () => true
      });

      if (response.status === 884) {
        return res.json({
          valid: false,
          upstreamStatus: 884,
          message: 'السيرفر رفض الرابط (كود 884: تجاوز الحد الأقصى للمشاهدة المتزامنة أو انتهاء الرابط) / Stream limit exceeded or link expired (Code 884)'
        });
      }

      const text = typeof response.data === 'string' ? response.data : JSON.stringify(response.data);
      const isM3U = text.includes('#EXTM3U') || text.includes('#EXTINF') || text.includes('http');
      const channelCount = (text.match(/#EXTINF:/g) || []).length;
      return res.json({ valid: isM3U, channelCount, message: isM3U ? `Found ${channelCount} channels` : 'Invalid M3U format' });
    } else if (type === 'stalker') {
      const portal = url || host;
      if (!portal || !macAddress) {
        return res.status(400).json({ valid: false, message: 'Missing Portal URL or MAC Address' });
      }
      const cleanMac = sanitizeStalkerMac(macAddress);
      if (!/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(cleanMac)) {
        return res.status(400).json({ valid: false, message: 'Invalid MAC address format (expected AA:BB:CC:DD:EE:FF)' });
      }
      let portalUrlObj: URL;
      try {
        portalUrlObj = await assertSafeExternalPortalUrl(portal);
      } catch (ssrfErr: any) {
        return res.status(403).json({ valid: false, message: ssrfErr?.message || 'Portal URL rejected by security policy' });
      }

      const handshakeRes = await performStalkerRequest(portalUrlObj, cleanMac, {
        type: 'stb',
        action: 'handshake',
        token: '',
        prehash: '0'
      });
      const token = handshakeRes.data?.js?.token ? String(handshakeRes.data.js.token).trim() : '';
      if (!token) {
        const msg =
          handshakeRes.status === 512 || handshakeRes.status === 403
            ? `البوابة رفضت الاتصال من خادم المعاينة (كود ${handshakeRes.status}) — قد تحظر عناوين السيرفرات السحابية أو عنوان MAC مرفوض`
            : handshakeRes.status === 429
            ? 'تم تجاوز حد الطلبات من البوابة (429) — أعد المحاولة بعد قليل'
            : 'Portal handshake failed or MAC address rejected';
        return res.json({
          valid: false,
          upstreamStatus: handshakeRes.status,
          message: msg
        });
      }

      const { sn, deviceId, deviceId2 } = deriveStalkerSerial(cleanMac);
      const randomVal = handshakeRes.data?.js?.random ? String(handshakeRes.data.js.random) : '';
      const metricsStr = JSON.stringify({
        mac: cleanMac,
        sn,
        model: 'MAG250',
        type: 'STB',
        uid: deviceId,
        random: randomVal
      });
      const profileRes = await performStalkerRequest(
        portalUrlObj,
        cleanMac,
        {
          type: 'stb',
          action: 'get_profile',
          hd: '1',
          sn,
          stb_type: 'MAG250',
          client_type: 'STB',
          device_id: deviceId,
          device_id2: deviceId2,
          auth_second_step: '0',
          hw_version: '1.7-BD-00',
          not_valid_token: '0',
          metrics: metricsStr,
          timestamp: String(Math.floor(Date.now() / 1000))
        },
        token
      );
      const profileJs = profileRes.data?.js;
      const blocked =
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
      if (blocked) {
        return res.json({
          valid: false,
          message: profileJs?.block_msg || 'Stalker account blocked or unauthorized'
        });
      }

      let expDate: string | null =
        (profileJs && typeof profileJs === 'object' ? (profileJs.expire_billing_date || profileJs.end_date) : null) || null;
      try {
        const accRes = await performStalkerRequest(
          portalUrlObj,
          cleanMac,
          { type: 'account_info', action: 'get_main_info' },
          token
        );
        const accDate = accRes.data?.js?.end_date || accRes.data?.js?.expire_billing_date || accRes.data?.js?.phone;
        if (accDate && !expDate) expDate = String(accDate);
      } catch {}

      return res.json({
        valid: true,
        token,
        resolvedEndpoint: handshakeRes.endpoint,
        profile: profileJs || null,
        expDate,
        message: 'Stalker Portal authenticated successfully'
      });
    }
    res.status(400).json({ valid: false, message: 'Unsupported playlist type' });
  } catch (err: any) {
    res.status(500).json({ valid: false, message: err.message || 'Validation failed' });
  }
});

app.get('/api/proxy/stream', async (req, res) => {
  const { url } = req.query;
  if (!url) return res.status(400).send('Missing url');

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');

  let sanitizedUrl = (url as string).trim();
  if (!sanitizedUrl.startsWith('http://') && !sanitizedUrl.startsWith('https://')) {
    sanitizedUrl = 'http://' + sanitizedUrl;
  }

  let urlObj: URL;
  try {
    urlObj = new URL(sanitizedUrl);
  } catch (e) {
    return res.status(400).send('Invalid URL format');
  }

  const hostname = urlObj.hostname.toLowerCase();

  const abortController = new AbortController();
  let activeUpstreamStream: (NodeJS.ReadableStream & { destroy?: () => void }) | null = null;
  let clientDisconnected = false;
  res.on('close', () => {
    if (res.writableEnded) return;
    clientDisconnected = true;
    abortController.abort();
    if (activeUpstreamStream) {
      try { activeUpstreamStream.destroy?.(); } catch {}
      activeUpstreamStream = null;
    }
  });

  const isManifest = sanitizedUrl.includes('.m3u8') || sanitizedUrl.includes('.smil') || (req.query.manifest === 'true');
  const timeoutMs = isManifest ? 4500 : 12000;

  const customUa = typeof req.query.ua === 'string' ? req.query.ua.trim() : '';
  const customXua = typeof req.query.xua === 'string' ? req.query.xua.trim() : '';
  const customCookie = typeof req.query.cookie === 'string' ? req.query.cookie.trim() : '';
  const stalkerMac = typeof req.query.stalker_mac === 'string' ? sanitizeStalkerMac(req.query.stalker_mac) : '';
  const stalkerPortal = typeof req.query.stalker_portal === 'string' ? req.query.stalker_portal.trim() : '';

  const buildStalkerCookieHeader = (): string => {
    const parts: string[] = [];
    const seenKeys = new Set<string>();
    const addPair = (k: string, v: string) => {
      if (!k || !v || seenKeys.has(k)) return;
      seenKeys.add(k);
      parts.push(`${k}=${v}`);
    };
    if (customCookie) {
      for (const seg of customCookie.split(';')) {
        const idx = seg.indexOf('=');
        if (idx > 0) {
          addPair(seg.slice(0, idx).trim(), seg.slice(idx + 1).trim());
        }
      }
    }
    if (stalkerMac && stalkerPortal) {
      try {
        const portalOrigin = new URL(stalkerPortal).origin;
        const jar = stalkerSessionCookies.get(`${portalOrigin}|${stalkerMac}`);
        if (jar) {
          for (const [ck, cv] of jar.entries()) {
            addPair(ck, cv);
          }
        }
      } catch {}
      addPair('mac', encodeURIComponent(stalkerMac));
      addPair('stb_lang', 'en');
      addPair('timezone', 'GMT');
    }
    return parts.length > 0 ? `${parts.join('; ')};` : '';
  };

  const mergedStalkerCookie = buildStalkerCookieHeader();

  const forwardedParams = new URLSearchParams();
  if (customUa) forwardedParams.set('ua', customUa);
  if (customXua) forwardedParams.set('xua', customXua);
  if (typeof req.query.referer === 'string' && req.query.referer.trim()) {
    forwardedParams.set('referer', req.query.referer.trim());
  }
  if (customCookie) forwardedParams.set('cookie', customCookie);
  if (stalkerMac) forwardedParams.set('stalker_mac', stalkerMac);
  if (stalkerPortal) forwardedParams.set('stalker_portal', stalkerPortal);
  const forwardedSuffix = forwardedParams.toString() ? `&${forwardedParams.toString()}` : '';

  const toProxiedUrl = (rawRef: string, finalManifestUrl: string): string => {
    let absSegmentUrl = rawRef;
    if (!absSegmentUrl.startsWith('http://') && !absSegmentUrl.startsWith('https://')) {
      try {
        const base = new URL(finalManifestUrl);
        const segmentUrlObj = new URL(rawRef, base.href);
        if (base.search && !segmentUrlObj.search) {
          segmentUrlObj.search = base.search;
        }
        absSegmentUrl = segmentUrlObj.toString();
      } catch {
        const lastSlash = finalManifestUrl.lastIndexOf('/');
        const cleanBase = lastSlash !== -1 ? finalManifestUrl.substring(0, lastSlash + 1) : finalManifestUrl + '/';
        absSegmentUrl = `${cleanBase}${rawRef.replace(/^\/+/, '')}`;
      }
    }
    return `/api/proxy/stream?url=${encodeURIComponent(absSegmentUrl)}${forwardedSuffix}`;
  };

  const rewriteManifestLines = (manifestText: string, finalManifestUrl: string): string => {
    return manifestText
      .split(/\r?\n/)
      .map(line => {
        const trimmed = line.trim();
        if (!trimmed) return line;
        if (trimmed.startsWith('#')) {
          // Rewrite URI="..." inside HLS tags (#EXT-X-MEDIA, #EXT-X-KEY, #EXT-X-MAP, etc.)
          if (trimmed.includes('URI="')) {
            return line.replace(/URI="([^"]+)"/g, (match, uriVal: string) => {
              const cleaned = uriVal.trim();
              if (!cleaned || cleaned.startsWith('data:') || cleaned.includes('/api/proxy/stream')) {
                return match;
              }
              return `URI="${toProxiedUrl(cleaned, finalManifestUrl)}"`;
            });
          }
          return line;
        }
        return toProxiedUrl(trimmed, finalManifestUrl);
      })
      .join('\n');
  };

  // Cache winning User-Agent per hostname so live channel switching avoids retry round-trips
  const cachedUa = customUa ? '' : (globalThis as any).__achourStreamUaCache?.get(hostname);
  const baseUserAgents = [
    'TiviMate/4.7.0 (Linux; Android 11; SHIELD Android TV)',
    'IPTVSmartersPro/3.1.5 (Linux; Android 12)'
  ];
  const userAgentsToTry = customUa
    ? [customUa, ...baseUserAgents.filter(u => u !== customUa)]
    : cachedUa
      ? [cachedUa, ...baseUserAgents.filter(u => u !== cachedUa)]
      : baseUserAgents;

  let lastError: any = null;
  let lastStatus = 500;

  for (const ua of userAgentsToTry) {
    if (clientDisconnected || abortController.signal.aborted) return;
    // Per-attempt wall-clock abort controller (axios `timeout` alone does not reliably bound DNS/TLS stalls)
    const attemptAbort = new AbortController();
    let timedOut = false;
    const onParentAbort = () => attemptAbort.abort();
    abortController.signal.addEventListener('abort', onParentAbort, { once: true });
    const attemptTimer = setTimeout(() => {
      timedOut = true;
      attemptAbort.abort();
    }, timeoutMs);

    try {
      const headers: Record<string, string> = {
        'User-Agent': ua,
        'Accept': '*/*',
        'Accept-Language': 'en-US,en;q=0.9,ar;q=0.8',
        'Connection': 'keep-alive'
      };

      if (customXua) {
        headers['X-User-Agent'] = customXua;
      }

      if (mergedStalkerCookie) {
        headers['Cookie'] = mergedStalkerCookie;
      }

      if (hostname.includes('getaj.net') || hostname.includes('aljazeera.net')) {
        headers['Referer'] = 'https://www.aljazeera.net/';
        headers['Origin'] = 'https://www.aljazeera.net';
      } else if (req.query.referer) {
        headers['Referer'] = req.query.referer as string;
      }

      if (req.headers.range) {
        headers['Range'] = req.headers.range as string;
      }

      // Manifest rewrite logic
      if (isManifest) {
        const textRes = await axios.get(sanitizedUrl, {
          timeout: timeoutMs,
          responseType: 'text',
          headers,
          maxRedirects: 10,
          signal: attemptAbort.signal,
          validateStatus: (s) => (s >= 200 && s < 400) || s === 884
        });

        clearTimeout(attemptTimer);
        abortController.signal.removeEventListener('abort', onParentAbort);

        if (textRes.status === 404) {
          return res.status(404).send('Stream not found');
        }
        if (textRes.status === 884) {
          throw { response: textRes, message: 'Concurrent limit reached (884)' };
        }

        const manifestText = typeof textRes.data === 'string' ? textRes.data : JSON.stringify(textRes.data);
        const finalManifestUrl = (textRes.request as any)?.res?.responseUrl || sanitizedUrl;
        const rewrittenManifest = rewriteManifestLines(manifestText, finalManifestUrl);

        if (!customUa) {
          if (!(globalThis as any).__achourStreamUaCache) {
            (globalThis as any).__achourStreamUaCache = new Map<string, string>();
          }
          (globalThis as any).__achourStreamUaCache.set(hostname, ua);
        }

        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        return res.status(200).send(rewrittenManifest);
      }

      // Media segment / direct stream piping
      const response = await axios({
        method: 'get',
        url: sanitizedUrl,
        responseType: 'stream',
        timeout: timeoutMs,
        headers,
        maxRedirects: 10,
        signal: attemptAbort.signal,
        validateStatus: (s) => s >= 200 && s < 400
      });

      clearTimeout(attemptTimer);
      abortController.signal.removeEventListener('abort', onParentAbort);

      if (!customUa) {
        if (!(globalThis as any).__achourStreamUaCache) {
          (globalThis as any).__achourStreamUaCache = new Map<string, string>();
        }
        (globalThis as any).__achourStreamUaCache.set(hostname, ua);
      }

      activeUpstreamStream = response.data;
      if (clientDisconnected || abortController.signal.aborted) {
        try { activeUpstreamStream?.destroy?.(); } catch {}
        activeUpstreamStream = null;
        return;
      }

      const respContentType = String(response.headers['content-type'] || '').toLowerCase();
      if (respContentType.includes('mpegurl')) {
        const chunks: Buffer[] = [];
        let totalBytes = 0;
        const manifestText = await new Promise<string>((resolve, reject) => {
          response.data.on('data', (chunk: Buffer) => {
            totalBytes += chunk.length;
            if (totalBytes <= 2 * 1024 * 1024) {
              chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
            }
          });
          response.data.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
          response.data.on('error', reject);
        });
        const finalManifestUrl = (response.request as any)?.res?.responseUrl || sanitizedUrl;
        const rewrittenManifest = rewriteManifestLines(manifestText, finalManifestUrl);
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        return res.status(200).send(rewrittenManifest);
      }

      const resHeaders = ['content-type', 'content-length', 'content-range', 'accept-ranges'];
      resHeaders.forEach(h => {
        if (response.headers[h]) res.setHeader(h, String(response.headers[h]));
      });

      res.status(response.status);
      if (typeof (res as any).flushHeaders === 'function') {
        (res as any).flushHeaders();
      }
      response.data.on('error', () => {});
      return response.data.pipe(res);
    } catch (err: any) {
      clearTimeout(attemptTimer);
      abortController.signal.removeEventListener('abort', onParentAbort);
      if (clientDisconnected || abortController.signal.aborted) {
        return; // Client cancelled / switched channel
      }
      lastError = err;
      const errCode = String(err?.code || '').toUpperCase();
      if (timedOut || errCode === 'ECONNABORTED' || errCode === 'ETIMEDOUT') {
        lastStatus = 504;
        break; // Wall-clock timeout reached — do not double-wait with a second UA
      }
      if (errCode === 'ENOTFOUND' || errCode === 'EAI_AGAIN' || errCode === 'ECONNREFUSED' || errCode === 'ERR_INVALID_URL') {
        lastStatus = 502;
        break; // DNS / refused — retrying UA cannot fix this
      }
      lastStatus = err.response?.status || 502;
      // Only retry alternate User-Agent on statuses that may be UA-filtered
      const isUaRetryable = lastStatus === 401 || lastStatus === 403 || lastStatus === 406 || lastStatus === 429 || lastStatus === 884;
      if (!isUaRetryable) break;
    }
  }

  if (res.headersSent || clientDisconnected || abortController.signal.aborted) return;

  const is404 = lastStatus === 404 || (lastError?.message && lastError.message.includes('404'));
  const is884 = lastStatus === 884 || (lastError?.message && lastError.message.includes('884'));
  const safeStatus = getSafeHttpStatus(lastStatus, 502);
  res.status(safeStatus).json({
    error: is404 
      ? 'Stream link not found or expired (Status 404)'
      : is884 
        ? 'Stream rejected by provider (Status 884: Concurrent stream limit reached or account expired)' 
        : 'Failed to proxy stream from IPTV provider',
    upstreamStatus: lastStatus,
    message: lastError?.message || 'Stream connection failed'
  });
});

app.get('/api/proxy/get', async (req, res) => {
  const { url } = req.query;
  if (!url) return res.status(400).json({ error: 'Missing url' });

  let sanitizedUrl = (url as string).trim();
  if (!sanitizedUrl.startsWith('http://') && !sanitizedUrl.startsWith('https://')) {
    sanitizedUrl = 'http://' + sanitizedUrl;
  }

  let lastStatus = 500;
  let lastErrMsg = '';
  let lastErrCode = '';

  for (const ua of IPTV_USER_AGENTS) {
    try {
      const response = await axios.get(sanitizedUrl, { 
        timeout: 20000,
        responseType: 'arraybuffer',
        headers: {
          'User-Agent': ua,
          'Accept': '*/*',
          'Accept-Encoding': 'gzip, deflate',
          'Connection': 'keep-alive'
        },
        maxRedirects: 10,
        validateStatus: () => true
      });

      lastStatus = response.status;
      const buffer = Buffer.from(response.data);
      const contentType = (response.headers['content-type'] as string) || '';

      if (response.status >= 200 && response.status < 300) {
        if (contentType) {
          res.setHeader('Content-Type', contentType);
        }
        res.setHeader('Cache-Control', 'public, max-age=86400');
        return res.status(200).send(buffer);
      }
      lastErrMsg = `Status ${response.status}`;
    } catch (error: any) {
      lastErrMsg = error.message;
      lastErrCode = error.code || '';
      lastStatus = error.response?.status || 500;
    }
  }

  const is884 = lastStatus === 884 || lastErrMsg.includes('884');
  console.warn(`[General Proxy] ${sanitizedUrl} returned status ${lastStatus} (${lastErrMsg})`);

  const safeStatus = getSafeHttpStatus(lastStatus, 502);
  res.status(safeStatus).json({ 
    error: is884 
      ? 'IPTV provider connection limit reached or account expired (Status 884)' 
      : lastErrCode === 'ECONNREFUSED'
        ? 'IPTV Server refused connection. It may be offline or blocking the proxy.'
        : 'Failed to fetch content from IPTV provider',
    upstreamStatus: lastStatus, 
    message: lastErrMsg 
  });
});

// EPG Proxy
app.get('/api/proxy/epg', async (req, res) => {
  const { url } = req.query;
  if (!url) return res.status(400).json({ error: 'Missing epg url' });

  let sanitizedUrl = (url as string).trim();
  if (!sanitizedUrl.startsWith('http://') && !sanitizedUrl.startsWith('https://')) {
    sanitizedUrl = 'http://' + sanitizedUrl;
  }

  try {
    const response = await axios({
      method: 'get',
      url: sanitizedUrl,
      timeout: 90000,
      responseType: 'stream',
      maxContentLength: 250 * 1024 * 1024,
      headers: {
        'User-Agent': 'TiviMate/4.7.0',
        'Accept': '*/*',
        'Accept-Encoding': 'gzip, deflate'
      },
      validateStatus: () => true
    });

    if (response.status >= 400) {
      try { response.data?.destroy?.(); } catch {}
      return res.status(getSafeHttpStatus(response.status, 502)).json({
        error: `EPG upstream returned status ${response.status}`,
        upstreamStatus: response.status
      });
    }

    // Do NOT copy content-encoding / content-length because axios auto-decompresses gzip/deflate streams
    if (response.headers['content-type']) {
      res.setHeader('Content-Type', String(response.headers['content-type']));
    } else if (sanitizedUrl.endsWith('.gz')) {
      res.setHeader('Content-Type', 'application/gzip');
    } else {
      res.setHeader('Content-Type', 'text/xml; charset=utf-8');
    }

    req.on('close', () => {
      try { response.data?.destroy?.(); } catch {}
    });
    response.data.pipe(res);
  } catch (err: any) {
    console.error(`[EPG Proxy] Error fetching ${sanitizedUrl}:`, err.message);
    res.status(500).json({ error: 'Failed to fetch EPG data', message: err.message });
  }
});

// AI OCR Route
app.post('/api/gemini/ocr', async (req, res) => {
  const { image } = req.body; // Base64 image
  if (!image) return res.status(400).json({ error: 'No image provided' });

  try {
    const imagePart = {
      inlineData: {
        mimeType: "image/jpeg",
        data: image.split(',')[1] || image
      }
    };
    const textPart = {
      text: `Analyze this IPTV screenshot.
        If it's a list of channels, return a comma-separated list of channel names.
        If it's a login screen or contains credentials, extract the following fields in JSON format:
        {
          "host": "server url or host",
          "username": "username",
          "password": "password",
          "type": "xtream"
        }
        Only return the JSON or the comma-separated list, no other text.`
    };

    const response = await ai.models.generateContent({
      model: "gemini-3.8-flash",
      contents: [{ parts: [imagePart, textPart] }]
    });

    const resultText = response.text || '';
    res.json({ result: resultText });
  } catch (error: any) {
    console.error('Gemini OCR Error:', error.message);
    res.status(500).json({ error: 'AI analysis failed' });
  }
});

// Direct ZIP download & inspection routes
app.get(['/download-zip', '/achour-player.zip', '/achour-player_dee0e32e.zip', '/Achourtv-main_aa06058d.zip'], (req, res) => {
  const possiblePaths = [
    path.join(__dirname, 'public', 'achour-player.zip'),
    path.join(__dirname, 'public', 'assets', 'aistudio', 'Achourtv-main_aa06058d.zip'),
    path.join(__dirname, 'public', 'assets', 'aistudio', 'achour-player_dee0e32e.zip'),
  ];
  const zipPath = possiblePaths.find(p => fs.existsSync(p));
  if (!zipPath) {
    return res.status(404).send('ZIP file not found');
  }
  res.download(zipPath, path.basename(zipPath), (err) => {
    if (err && !res.headersSent) {
      res.status(404).send('ZIP file download failed');
    }
  });
});

app.get('/api/zip/status', (_req, res) => {
  const possiblePaths = [
    path.join(__dirname, 'public', 'assets', 'aistudio', 'Achourtv-main_aa06058d.zip'),
    path.join(__dirname, 'public', 'assets', 'aistudio', 'achour-player_dee0e32e.zip'),
    path.join(__dirname, 'public', 'achour-player.zip'),
  ];
  const foundPath = possiblePaths.find(p => fs.existsSync(p));
  res.json({
    status: 'unzipped_and_active',
    archiveName: foundPath ? path.basename(foundPath) : 'Achourtv-main_aa06058d.zip',
    extracted: true,
    livePreviewUrl: '/',
    archiveExists: !!foundPath,
    sizeBytes: foundPath ? fs.statSync(foundPath).size : 0,
    timestamp: new Date().toISOString()
  });
});


// Direct download routes for full project package
app.get(['/AchourPlayer-Complete.zip', '/download/project-zip'], (req, res) => {
  const zipPath = path.join(__dirname, 'public', 'AchourPlayer-Complete.zip');
  if (fs.existsSync(zipPath)) {
    res.setHeader('Content-Disposition', 'attachment; filename="AchourPlayer-Complete.zip"');
    res.setHeader('Content-Type', 'application/zip');
    res.sendFile(zipPath);
  } else {
    res.status(404).send('ZIP file not found');
  }
});

// Serve static files / Vite middlewares
if (process.env.NODE_ENV === 'production') {
  app.use(express.static(path.join(__dirname, 'dist')));
  app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'dist', 'index.html'));
  });
} else {
  // In development, mount Vite's middleware
  const { createServer: createViteServer } = await import('vite');
  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: 'spa',
  });
  app.use(vite.middlewares);
  console.log('Vite middleware mounted in development');
}

app.listen(port, '0.0.0.0', () => {
  console.log(`Server listening on port ${port} (0.0.0.0)`);
});
