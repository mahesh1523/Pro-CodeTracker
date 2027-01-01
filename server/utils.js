export const MAX_STUDENTS = 67;
export const DEFAULT_TIMEZONE = process.env.TIMEZONE || 'Asia/Kolkata';

/**
 * Format an epoch timestamp (seconds) or Date into YYYY-MM-DD in the given IANA timezone.
 */
export function formatDateInTz(input, timeZone = DEFAULT_TIMEZONE) {
  const date = typeof input === 'number' ? new Date(input * 1000) : input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return null;
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    return `${y}-${m}-${d}`;
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function todayInTz(timeZone = DEFAULT_TIMEZONE) {
  return formatDateInTz(new Date(), timeZone);
}

/**
 * Return an array of YYYY-MM-DD strings ending at endDate (inclusive), length = days.
 */
export function getDateRange(endDateStr, days = 7) {
  const [y, m, d] = endDateStr.split('-').map(Number);
  const end = new Date(Date.UTC(y, m - 1, d));
  const out = [];
  for (let i = days - 1; i >= 0; i--) {
    const dt = new Date(end.getTime() - i * 86400000);
    out.push(dt.toISOString().slice(0, 10));
  }
  return out;
}

export function shiftDate(dateStr, deltaDays) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

/**
 * Normalize a Codolio profile URL or key.
 * When allowMissing=true, returns { codolioKey: null, codolioUrl: null, note } for blank or non-Codolio links.
 */
export function parseCodolioInput(raw, { allowMissing = false } = {}) {
  const value = String(raw || '').trim();
  if (!value) {
    if (allowMissing) {
      return {
        codolioKey: null,
        codolioUrl: null,
        status: 'no_link',
        note: 'There is no Codolio link.',
      };
    }
    throw new Error('Codolio profile URL or username is required.');
  }

  let key = null;
  if (/^https?:\/\//i.test(value) || value.includes('.')) {
    const withProto = /^https?:\/\//i.test(value) ? value : `https://${value}`;
    let parsed;
    try {
      parsed = new URL(withProto);
    } catch {
      if (allowMissing) {
        return {
          codolioKey: null,
          codolioUrl: null,
          status: 'no_link',
          note: 'Invalid URL — there is no Codolio link.',
        };
      }
      throw new Error('Invalid Codolio profile URL.');
    }
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (host !== 'codolio.com') {
      if (allowMissing) {
        return {
          codolioKey: null,
          codolioUrl: null,
          status: 'no_link',
          note: `Not a Codolio link (${value}) — there is no Codolio link.`,
        };
      }
      throw new Error('URL must be a codolio.com profile link.');
    }
    const segments = parsed.pathname.split('/').filter(Boolean);
    const profileIdx = segments.findIndex((s) => s.toLowerCase() === 'profile');
    if (profileIdx !== -1 && segments[profileIdx + 1]) {
      key = segments[profileIdx + 1];
    } else if (segments.length === 1) {
      key = segments[0];
    } else {
      if (allowMissing) {
        return {
          codolioKey: null,
          codolioUrl: null,
          status: 'no_link',
          note: 'Incomplete Codolio link — there is no Codolio link.',
        };
      }
      throw new Error('Expected a link like https://codolio.com/profile/<username>.');
    }
  } else {
    key = value.replace(/^@/, '');
  }

  key = decodeURIComponent(key).trim().replace(/\/+$/, '');
  if (!/^[a-zA-Z0-9 ._-]{2,80}$/.test(key)) {
    if (allowMissing) {
      return {
        codolioKey: null,
        codolioUrl: null,
        status: 'no_link',
        note: 'Invalid Codolio username — there is no Codolio link.',
      };
    }
    throw new Error('Invalid Codolio username format.');
  }

  return {
    codolioKey: key,
    codolioUrl: `https://codolio.com/profile/${encodeURIComponent(key)}`,
    status: 'pending',
    note: null,
  };
}

/**
 * Extract handle from either a full platform URL or a raw handle string.
 */
export function normalizePlatformHandle(raw, platform) {
  const v = String(raw || '').trim();
  if (!v) return null;

  if (v.includes('/') || /^https?:\/\//i.test(v)) {
    try {
      const url = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
      const segs = url.pathname.split('/').filter(Boolean);
      if (platform === 'codeforces') {
        const idx = segs.findIndex((s) => s.toLowerCase() === 'profile');
        return sanitizeHandle(idx !== -1 ? segs[idx + 1] : segs[segs.length - 1]);
      }
      if (platform === 'leetcode') {
        const idx = segs.findIndex((s) => s.toLowerCase() === 'u');
        return sanitizeHandle(idx !== -1 ? segs[idx + 1] : segs[0]);
      }
      if (platform === 'codechef') {
        const idx = segs.findIndex((s) => s.toLowerCase() === 'users');
        return sanitizeHandle(idx !== -1 ? segs[idx + 1] : segs[segs.length - 1]);
      }
    } catch {
      return null;
    }
  }

  return sanitizeHandle(v.replace(/^@/, ''));
}

function sanitizeHandle(h) {
  if (!h) return null;
  const cleaned = decodeURIComponent(String(h)).trim();
  if (!/^[a-zA-Z0-9._-]{1,64}$/.test(cleaned)) return null;
  return cleaned;
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Convert node:sqlite null-prototype rows into plain objects.
 */
export function toPlain(row) {
  return row ? { ...row } : null;
}

export function toPlainList(rows) {
  return Array.isArray(rows) ? rows.map((r) => ({ ...r })) : [];
}

/**
 * Polite fetch wrapper with timeout. Never attempts to bypass anti-bot/CAPTCHA challenges.
 */
export async function fetchWithTimeout(url, options = {}, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'User-Agent': 'CollegeCodingTracker/1.0 (Admin academic tracker)',
        Accept: 'application/json, text/html;q=0.9, */*;q=0.8',
        ...(options.headers || {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

export function formatDurationSeconds(sec) {
  if (sec == null || !Number.isFinite(sec) || sec < 0) return null;
  const total = Math.round(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

export function isValidDateStr(str) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str || '')) return false;
  const d = new Date(`${str}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === str;
}

export function csvEscape(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Compute official CodeChef Division and Star tier from rating (or fallback rankLabel).
 */
export function getCodechefDivAndStars(rating, rankLabel = null) {
  if (typeof rating === 'number' && Number.isFinite(rating) && rating > 0) {
    const stars =
      rating >= 2500 ? '7★' :
      rating >= 2200 ? '6★' :
      rating >= 2000 ? '5★' :
      rating >= 1800 ? '4★' :
      rating >= 1600 ? '3★' :
      rating >= 1400 ? '2★' :
      '1★';
    const division =
      rating >= 2000 ? 'Div 1' :
      rating >= 1600 ? 'Div 2' :
      rating >= 1400 ? 'Div 3' :
      'Div 4';
    return { division, stars };
  }
  const starMatch = String(rankLabel || '').match(/([1-7]★)/);
  if (starMatch) {
    const n = Number(starMatch[1][0]);
    const division = n >= 5 ? 'Div 1' : n >= 3 ? 'Div 2' : n === 2 ? 'Div 3' : 'Div 4';
    return { division, stars: starMatch[1] };
  }
  return { division: null, stars: null };
}
