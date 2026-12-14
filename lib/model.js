const PALETTE = ['#007AFF', '#34C759', '#FF9500', '#FF2D55', '#AF52DE', '#5AC8FA', '#5856D6', '#32ADE6'];

export function sameTag(a, b) {
  return a.localeCompare(b, 'zh', { sensitivity: 'accent' }) === 0;
}

export function normalizeTag(input) {
  const tag = String(input ?? '')
    .trim()
    .replace(/^#+/, '')
    .replace(/\s+/g, ' ')
    .slice(0, 16);
  return tag;
}

function isUsableHost(host) {
  const name = host.split(':')[0];
  if (!name || name === '.') return false;
  if (name === 'localhost') return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(name)) return true;
  return name.includes('.');
}

export function normalizeHost(input) {
  const value = String(input ?? '').trim();
  if (!value) return '';

  let url;
  try {
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) {
      url = new URL(value);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    } else {
      url = new URL(`http://${value}`);
    }
  } catch {
    return '';
  }

  let host = url.hostname.toLowerCase();
  if (host.startsWith('www.')) host = host.slice(4);
  if (url.port) host = `${host}:${url.port}`;
  return isUsableHost(host) ? host : '';
}

export function hostFromUrl(url) {
  return normalizeHost(url);
}

export function hasContent(note) {
  return Boolean(note.title.trim() || note.body.trim() || note.tags.length || note.pinned);
}

export function createNote({ host = '', now = Date.now(), id } = {}) {
  return {
    id: id || (globalThis.crypto?.randomUUID?.() ?? `note-${now}-${Math.random().toString(16).slice(2)}`),
    title: '',
    body: '',
    host: normalizeHost(host),
    tags: [],
    pinned: false,
    createdAt: now,
    updatedAt: now,
  };
}

function clipTitle(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
}

export function noteFromSelection(text, pageUrl, now = Date.now(), pageTitle = '') {
  const body = String(text ?? '').replace(/\u00a0/g, ' ').replace(/\r\n?/g, '\n').trim().slice(0, 100000);
  const host = hostFromUrl(pageUrl);
  if (!body || !host) return null;
  const note = createNote({ host, now });
  note.body = body;
  note.title = clipTitle(pageTitle) || clipTitle(body.split('\n').find((line) => line.trim()));
  return note;
}

export function sanitizeNote(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.id !== 'string' || !raw.id) return null;
  const tags = [];
  for (const tag of Array.isArray(raw.tags) ? raw.tags : []) {
    const clean = normalizeTag(tag);
    if (!clean || tags.some((item) => sameTag(item, clean))) continue;
    tags.push(clean);
    if (tags.length >= 12) break;
  }
  const createdAt = Number(raw.createdAt) || Date.now();
  const updatedAt = Number(raw.updatedAt) || createdAt;
  return {
    id: raw.id,
    title: String(raw.title ?? '').slice(0, 200),
    body: String(raw.body ?? '').slice(0, 100000),
    host: normalizeHost(raw.host || ''),
    tags,
    pinned: Boolean(raw.pinned),
    createdAt,
    updatedAt,
  };
}

export function sanitizeNotes(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const notes = [];
  for (const raw of list) {
    const note = sanitizeNote(raw);
    if (!note || seen.has(note.id)) continue;
    seen.add(note.id);
    notes.push(note);
  }
  return notes;
}

export function notesPayload(notes, now = Date.now()) {
  return {
    app: '备忘录',
    version: 1,
    exportedAt: now,
    notes: sanitizeNotes(notes),
  };
}

export function notesFromPayload(raw) {
  let data = raw;
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!data || typeof data !== 'object') return null;
  const list = Array.isArray(data) ? data : data.notes;
  if (!Array.isArray(list)) return null;
  return sanitizeNotes(list);
}

export function mergeNotes(current, incoming) {
  const notes = sanitizeNotes(current);
  const index = new Map(notes.map((note, at) => [note.id, at]));
  let added = 0;
  let updated = 0;
  for (const note of sanitizeNotes(incoming)) {
    const at = index.get(note.id);
    if (at == null) {
      notes.push(note);
      index.set(note.id, notes.length - 1);
      added += 1;
      continue;
    }
    if (note.updatedAt > notes[at].updatedAt) {
      notes[at] = note;
      updated += 1;
    }
  }
  return { notes, added, updated };
}

export function displayTitle(note, untitled = '无标题') {
  const title = note.title.trim();
  if (title) return title;
  const line = note.body.split('\n').map((item) => item.trim()).find(Boolean);
  return line || untitled;
}

export function previewText(note) {
  const body = note.body.trim();
  if (!body) return '';
  const lines = body.split('\n').map((item) => item.trim()).filter(Boolean);
  const rest = note.title.trim() ? lines : lines.slice(1);
  return rest.join(' ').replace(/\s+/g, ' ').trim();
}

export function compareNotes(a, b) {
  if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
  return b.updatedAt - a.updatedAt;
}

export function filterNotes(notes, { scope = 'all', host = '', tag = null, query = '' } = {}) {
  const q = query.trim().toLowerCase();
  return notes.filter((note) => {
    if (scope === 'site' && (!host || note.host !== host)) return false;
    if (tag && !note.tags.some((item) => sameTag(item, tag))) return false;
    if (!q) return true;
    const hay = [note.title, note.body, note.host, ...note.tags].join('\n').toLowerCase();
    return hay.includes(q);
  });
}

export function allTags(notes) {
  const tags = [];
  const ordered = [...notes].sort((a, b) => b.updatedAt - a.updatedAt);
  for (const note of ordered) {
    for (const tag of note.tags) {
      if (tags.some((item) => sameTag(item, tag))) continue;
      tags.push(tag);
    }
  }
  return tags;
}

export function groupNotes(notes, currentHost = '') {
  const groups = new Map();
  for (const note of notes) {
    const key = note.host || '';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(note);
  }
  for (const list of groups.values()) list.sort(compareNotes);

  const latest = (list) => list.reduce((max, note) => Math.max(max, note.updatedAt), 0);
  const keys = [...groups.keys()];
  keys.sort((a, b) => {
    if (currentHost) {
      if (a === currentHost) return -1;
      if (b === currentHost) return 1;
    }
    if (!a) return 1;
    if (!b) return -1;
    return latest(groups.get(b)) - latest(groups.get(a));
  });

  return keys.map((host) => ({
    host,
    label: host || '',
    notes: groups.get(host),
  }));
}

export function countForHost(notes, host) {
  if (!host) return 0;
  return notes.reduce((count, note) => count + (note.host === host ? 1 : 0), 0);
}

function timePhrases(locale) {
  if (locale === 'en') {
    return {
      justNow: 'Just now',
      minutes: (count) => `${count}m ago`,
      hours: (count) => `${count}h ago`,
      yesterday: 'Yesterday',
      sameYear: (month, day) => `${month}/${day}`,
      full: (year, month, day) => `${year}/${month}/${day}`,
    };
  }
  if (locale === 'ja') {
    return {
      justNow: 'たった今',
      minutes: (count) => `${count}分前`,
      hours: (count) => `${count}時間前`,
      yesterday: '昨日',
      sameYear: (month, day) => `${month}月${day}日`,
      full: (year, month, day) => `${year}年${month}月${day}日`,
    };
  }
  if (locale === 'zh-Hant') {
    return {
      justNow: '剛剛',
      minutes: (count) => `${count} 分鐘前`,
      hours: (count) => `${count} 小時前`,
      yesterday: '昨天',
      sameYear: (month, day) => `${month}月${day}日`,
      full: (year, month, day) => `${year}年${month}月${day}日`,
    };
  }
  return {
    justNow: '刚刚',
    minutes: (count) => `${count} 分钟前`,
    hours: (count) => `${count} 小时前`,
    yesterday: '昨天',
    sameYear: (month, day) => `${month}月${day}日`,
    full: (year, month, day) => `${year}年${month}月${day}日`,
  };
}

export function formatTime(ts, now = Date.now(), locale = 'zh') {
  const phrases = timePhrases(locale);
  const delta = Math.max(0, now - ts);
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (delta < minute) return phrases.justNow;
  if (delta < hour) return phrases.minutes(Math.floor(delta / minute));
  if (delta < day) return phrases.hours(Math.floor(delta / hour));
  const date = new Date(ts);
  const today = new Date(now);
  if (sameDay(date, new Date(now - day))) return phrases.yesterday;
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const dayOfMonth = date.getDate();
  if (year === today.getFullYear()) return phrases.sameYear(month, dayOfMonth);
  return phrases.full(year, month, dayOfMonth);
}

export function formatFullDate(ts, locale = 'zh') {
  const date = new Date(ts);
  return timePhrases(locale).full(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

function sameDay(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function monogram(host) {
  if (!host) return '·';
  const chars = [...host];
  const found = chars.find((ch) => /[a-z0-9\u4e00-\u9fff]/i.test(ch));
  return (found || chars[0] || '·').toUpperCase();
}

export function monogramColor(host) {
  if (!host) return '';
  let hash = 0;
  for (const ch of host) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}

export function splitTags(raw) {
  return String(raw ?? '')
    .split(/[,，]/)
    .map(normalizeTag)
    .filter(Boolean);
}

const URL_PATTERN = /(?:https?:\/\/|www\.)[A-Za-z0-9\-._~:/?#\[\]@!$&'*+,;=%]+/gi;
const TRAILING_URL_PUNCTUATION = /[.,;:!?)]+$/;

export function extractUrls(text) {
  const found = [];
  const seen = new Set();
  for (const match of String(text ?? '').matchAll(URL_PATTERN)) {
    const raw = match[0].replace(TRAILING_URL_PUNCTUATION, '');
    if (!raw || raw === 'http://' || raw === 'https://' || raw === 'www.') continue;
    const href = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    let url;
    try {
      url = new URL(href);
    } catch {
      continue;
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') continue;
    const name = url.hostname;
    if (name !== 'localhost' && !name.includes('.') && !/^\d{1,3}(\.\d{1,3}){3}$/.test(name)) continue;
    if (seen.has(url.href)) continue;
    seen.add(url.href);
    found.push({ href: url.href, label: raw });
    if (found.length >= 20) break;
  }
  return found;
}
