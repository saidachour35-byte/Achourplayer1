import { TimeFormat } from '../types';

/**
 * Formats a Date/timestamp for the UI clock & EPG schedules.
 * Guarantees 24-hour mode always uses `00:MM`–`23:MM` (`h23`) and never `24:MM`,
 * including on Fire TV / older Android WebViews where `hour12: false` defaults to `h24`.
 */
export function formatAppTime(
  dateInput: Date | string | number,
  timeFormat: TimeFormat | string = '24h',
  language?: string
): string {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (isNaN(d.getTime())) return '';

  const is12h = timeFormat === '12h';
  const loc = language === 'ar' ? 'ar-EG' : language || undefined;

  if (!is12h) {
    try {
      const opts: Intl.DateTimeFormatOptions = {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        hourCycle: 'h23',
      };

      if (typeof Intl !== 'undefined' && typeof Intl.DateTimeFormat === 'function') {
        const dtf = new Intl.DateTimeFormat(loc, opts);
        if (typeof dtf.formatToParts === 'function') {
          const parts = dtf.formatToParts(d);
          let hasHourPart = false;
          const normalized = parts
            .map((part) => {
              if (part.type !== 'hour') return part.value;
              hasHourPart = true;
              if (d.getHours() === 0 && (part.value === '24' || part.value === '٢٤')) {
                return part.value === '٢٤' ? '٠٠' : '00';
              }
              return part.value;
            })
            .join('');
          if (hasHourPart && normalized) return normalized;
        }
      }

      const formatted = d.toLocaleTimeString(loc, opts);
      if (d.getHours() === 0) {
        return formatted
          .replace(/24(?=\s*[:.])/, '00')
          .replace(/٢٤(?=\s*[:.])/, '٠٠');
      }
      return formatted;
    } catch {
      return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }
  }

  try {
    return d.toLocaleTimeString(loc, {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    const h24 = d.getHours();
    const h12 = h24 % 12 || 12;
    const m = String(d.getMinutes()).padStart(2, '0');
    return `${String(h12).padStart(2, '0')}:${m} ${h24 >= 12 ? 'PM' : 'AM'}`;
  }
}
