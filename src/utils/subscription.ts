// Playlist Subscription & Expiry Utility for Achour Player
import { Language, Playlist } from '../types';
import { getPlatformUrl } from './platform';
import { authenticateStalkerPortal } from './stalker';

export interface ParsedExpiryInfo {
  hasDate: boolean;
  formattedDate: string;
  isExpired: boolean;
  daysRemaining?: number;
}

const INVALID_EXPIRY_TOKENS = new Set([
  '0',
  'null',
  'undefined',
  'none',
  'n/a',
  'na',
  'unlimited',
  'infinite',
  'infinity',
  'lifetime',
  'forever',
  'true',
  'false',
  '-'
]);

export const parseExpiryDate = (
  expDate: string | number | null | undefined,
  language: Language | boolean = 'en'
): ParsedExpiryInfo => {
  if (expDate === null || expDate === undefined) {
    return { hasDate: false, formattedDate: '', isExpired: false };
  }

  const raw = String(expDate).trim();
  const lower = raw.toLowerCase();
  if (!raw || INVALID_EXPIRY_TOKENS.has(lower)) {
    return { hasDate: false, formattedDate: '', isExpired: false };
  }

  let dateObj: Date | null = null;
  if (/^\d+$/.test(raw)) {
    // Valid UNIX timestamps between 2000 and 2100 have 10 digits (sec) or 13 digits (ms).
    // Short numbers or 9-digit phone-like strings are rejected cleanly.
    const num = Number(raw);
    if (Number.isFinite(num) && (raw.length === 10 || raw.length === 13)) {
      const ms = raw.length === 10 ? num * 1000 : num;
      const d = new Date(ms);
      if (!Number.isNaN(d.getTime())) {
        dateObj = d;
      }
    }
  } else {
    // Match DD.MM.YYYY / DD/MM/YYYY / DD-MM-YYYY (with optional HH:mm[:ss])
    const dmy = raw.match(
      /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/
    );
    // Match YYYY-MM-DD / YYYY/MM/DD / YYYY.MM.DD (with optional HH:mm[:ss])
    const ymd = raw.match(
      /^(\d{4})[./-](\d{1,2})[./-](\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/
    );

    if (ymd) {
      const y = Number(ymd[1]);
      const mo = Number(ymd[2]);
      const day = Number(ymd[3]);
      const hh = Number(ymd[4] ?? 23);
      const mm = Number(ymd[5] ?? 59);
      const ss = Number(ymd[6] ?? 59);
      if (mo >= 1 && mo <= 12 && day >= 1 && day <= 31) {
        const d = new Date(y, mo - 1, day, hh, mm, ss);
        if (d.getFullYear() === y && d.getMonth() === mo - 1 && d.getDate() === day) {
          dateObj = d;
        }
      }
    } else if (dmy) {
      let day = Number(dmy[1]);
      let mo = Number(dmy[2]);
      const y = Number(dmy[3]);
      // Support MM/DD/YYYY gracefully if first number <= 12 and second > 12
      if (mo > 12 && day <= 12) {
        const tmp = day;
        day = mo;
        mo = tmp;
      }
      const hh = Number(dmy[4] ?? 23);
      const mm = Number(dmy[5] ?? 59);
      const ss = Number(dmy[6] ?? 59);
      if (mo >= 1 && mo <= 12 && day >= 1 && day <= 31) {
        const d = new Date(y, mo - 1, day, hh, mm, ss);
        if (d.getFullYear() === y && d.getMonth() === mo - 1 && d.getDate() === day) {
          dateObj = d;
        }
      }
    } else if (!/^[+\d\s()-]+$/.test(raw)) {
      const normalizedIso = /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(raw)
        ? raw.replace(/\s+/, 'T')
        : raw;
      const parsed = Date.parse(normalizedIso);
      if (!Number.isNaN(parsed)) {
        dateObj = new Date(parsed);
      }
    }
  }

  if (!dateObj || Number.isNaN(dateObj.getTime())) {
    return { hasDate: false, formattedDate: '', isExpired: false };
  }

  const yr = dateObj.getFullYear();
  if (yr < 2000 || yr > 2100) {
    return { hasDate: false, formattedDate: '', isExpired: false };
  }

  const now = Date.now();
  const diffMs = dateObj.getTime() - now;
  const daysRemaining = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  const resolvedLang = language === true ? 'ar' : language === false ? 'en' : language;
  const locale =
    resolvedLang === 'ar'
      ? 'ar-EG'
      : resolvedLang === 'fr'
        ? 'fr-FR'
        : resolvedLang === 'de'
          ? 'de-DE'
          : 'en-GB';
  let formattedDate = '';
  try {
    formattedDate = dateObj.toLocaleDateString(locale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  } catch {
    formattedDate = dateObj.toISOString().slice(0, 10);
  }

  return {
    hasDate: true,
    formattedDate,
    isExpired: diffMs < 0,
    daysRemaining
  };
};

export const fetchLiveSubscriptionExpiry = async (
  playlist: Playlist,
  forceRefresh = false
): Promise<string | number | null> => {
  if (!playlist) return null;

  if (playlist.type === 'stalker' && (playlist.url || playlist.portal) && playlist.macAddress) {
    try {
      const portal = playlist.url || playlist.portal || '';
      const auth = await authenticateStalkerPortal(portal, playlist.macAddress, forceRefresh);
      if (auth.expDate) return auth.expDate;
      // If cached/inflight auth succeeded earlier without expDate and caller did not already force refresh,
      // give one fresh account_info/handshake check if auth didn't carry expDate.
      if (!forceRefresh) {
        const freshAuth = await authenticateStalkerPortal(portal, playlist.macAddress, true);
        return freshAuth.expDate || null;
      }
      return null;
    } catch {
      return null;
    }
  }

  if (playlist.type !== 'xtream' || !playlist.url || !playlist.username || !playlist.password) {
    return null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const fetchUrl = getPlatformUrl('xtream', playlist.url, {
      username: playlist.username,
      password: playlist.password,
      action: 'auth'
    });
    const res = await fetch(fetchUrl, { signal: controller.signal });
    if (!res.ok) return null;
    const data = await res.json();
    const exp = data?.user_info?.exp_date;
    return exp !== undefined && exp !== null && String(exp).trim() !== '' ? exp : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
};
