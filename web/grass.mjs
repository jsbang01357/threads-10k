// Public, 100% browser-local Threads Activity Grass generator.
// Parses Meta Threads export (.zip / .html / .json) or Threads 10k backup (.json) with zero server uploads.

const DAY = 86400;
const KST = 9 * 3600;
const MIN_TS = 1672531200; // 2023-01-01T00:00:00Z
const MAX_TS = 4102444800; // 2100-01-01T00:00:00Z
const GRASS_URL = 'https://threads.jisong.dev/grass';

const dayIndex = s => Math.floor((s + KST) / DAY);
const dateStr = d => new Date(d * DAY * 1000).toISOString().slice(0, 10);
const yearOf = s => new Date((s + KST) * 1000).getUTCFullYear();
const fmtNum = (x, en = true) => Number(x).toLocaleString(en ? 'en-US' : 'ko-KR');

/** 10 curated light & dark themes (first 3 preserve numeric index 0/1/2 compatibility). */
export const THEMES = [
  { id: 'cobalt', ko: '코발트', en: 'Cobalt', bg: '#f9fbff', text: '#142649', muted: '#526585', empty: '#e9eef5', border: '#dbe4f3', grades: ['#d2e2ff', '#98b9ff', '#5486fa', '#214bd1'] },
  { id: 'github', ko: '깃허브', en: 'GitHub', bg: '#ffffff', text: '#1f2328', muted: '#656d76', empty: '#ebedf0', border: '#d0d7de', grades: ['#9be9a8', '#40c463', '#30a14e', '#216e39'] },
  { id: 'purple', ko: '퍼플', en: 'Purple', bg: '#fbf9ff', text: '#2e1065', muted: '#6b4c9a', empty: '#ede9fe', border: '#ddd6fe', grades: ['#d8b4fe', '#c084fc', '#9333ea', '#6b21a8'] },
  { id: 'pink', ko: '사쿠라', en: 'Sakura', bg: '#fff8fb', text: '#500724', muted: '#9d4d6d', empty: '#f8e7ef', border: '#fbcfe8', grades: ['#fbcfe8', '#f472b6', '#db2777', '#9d174d'] },
  { id: 'halloween', ko: '할로윈', en: 'Halloween', bg: '#ffffff', text: '#1f2328', muted: '#656d76', empty: '#ebedf0', border: '#d0d7de', grades: ['#ffee4a', '#ffc501', '#fe9600', '#03001c'] },
  { id: 'solarizedLight', ko: '솔라 라이트', en: 'Solarized Light', bg: '#fdf6e3', text: '#073642', muted: '#657b83', empty: '#eee8d5', border: '#e2dac2', grades: ['#93a1a1', '#2aa198', '#268bd2', '#073642'] },
  { id: 'githubDark', ko: '깃허브 다크', en: 'GitHub Dark', bg: '#0d1117', text: '#e6edf3', muted: '#8b949e', empty: '#161b22', border: '#30363d', grades: ['#0e4429', '#006d32', '#26a641', '#39d353'] },
  { id: 'threadsDark', ko: '쓰레드 다크', en: 'Threads Dark', bg: '#101010', text: '#f3f5f7', muted: '#9ca3af', empty: '#1e1e1e', border: '#2e2e2e', grades: ['#253c78', '#3b6cf0', '#7da8ff', '#dbeafe'] },
  { id: 'dracula', ko: '드라큘라', en: 'Dracula', bg: '#282a36', text: '#f8f8f2', muted: '#9aa2c6', empty: '#44475a', border: '#44475a', grades: ['#6272a4', '#bd93f9', '#ff79c6', '#50fa7b'] },
  { id: 'solarizedDark', ko: '솔라 다크', en: 'Solarized Dark', bg: '#002b36', text: '#eee8d5', muted: '#839496', empty: '#073642', border: '#144452', grades: ['#268bd2', '#2aa198', '#859900', '#b58900'] },
];

function resolveTheme(theme) {
  if (typeof theme === 'number') return THEMES[theme] ?? THEMES[0];
  return THEMES.find(t => t.id === theme) ?? THEMES[0];
}

const IGNORE_FILE = /(?:^|[_/.-])(liked|saved|followers|following|blocked|viewed|drafts?|personal_information|search|login|profile|notifications?|messages?|inbox|settings|ads?|advertis\w*)(?:[_/.-]|$)/i;
const KEEP_FILE = /(threads_and_replies|threads?_?posts?|text_post_app|posts?(_\d+)?|replies?(_\d+)?|threads(_\d+)?)\.json$/i;
const KEEP_HTML = /(?:^|\/)threads_and_replies(?:_\d+)?\.html?$/i;

function shouldReadZipEntry(name) {
  const lower = name.toLowerCase();
  if (lower.includes('__macosx/') || lower.includes('/messages/') || lower.startsWith('messages/')) return false;
  if (KEEP_HTML.test(lower)) return true;
  if (!lower.endsWith('.json')) return false;
  if (IGNORE_FILE.test(lower)) return false;
  const base = lower.split('/').pop() || lower;
  return KEEP_FILE.test(base) || /(threads|repl|post)/i.test(lower);
}

/**
 * Pure-JS ZIP extractor for browser & Node 22+ (zero dependencies).
 * Reads sizes from the Central Directory so streaming ZIPs with data descriptors work.
 * Extracts both Meta default HTML (threads_and_replies*.html) and JSON files, or whatever `wanted` picks.
 */
export async function extractZipEntries(buffer, wanted = shouldReadZipEntry) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 22) throw new Error('Invalid ZIP file.');

  let eocd = -1;
  const minOffset = Math.max(0, bytes.byteLength - 65557);
  for (let i = bytes.byteLength - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) throw new Error('Could not find ZIP directory.');

  const totalEntries = view.getUint16(eocd + 10, true);
  let cdOffset = view.getUint32(eocd + 16, true);
  const decoder = new TextDecoder('utf-8');
  const results = [];

  for (let i = 0; i < totalEntries; i++) {
    if (cdOffset + 46 > bytes.byteLength || view.getUint32(cdOffset, true) !== 0x02014b50) {
      throw new Error('Corrupted ZIP central directory.');
    }
    const flags = view.getUint16(cdOffset + 8, true);
    const method = view.getUint16(cdOffset + 10, true);
    const compSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localOffset = view.getUint32(cdOffset + 42, true);
    const name = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    cdOffset += 46 + nameLen + extraLen + commentLen;

    if (!wanted(name) || name.endsWith('/')) continue;
    if (flags & 1) throw new Error(`Encrypted ZIP entry is not supported: ${name}`);
    if (localOffset + 30 > bytes.byteLength || view.getUint32(localOffset, true) !== 0x04034b50) {
      throw new Error(`Corrupted ZIP entry header: ${name}`);
    }
    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    if (dataStart + compSize > bytes.byteLength) throw new Error(`Truncated ZIP entry: ${name}`);
    const payload = bytes.subarray(dataStart, dataStart + compSize);

    let raw;
    if (method === 0) {
      raw = payload;
    } else if (method === 8) {
      if (typeof DecompressionStream !== 'function') {
        throw new Error('This browser does not support deflate decompression.');
      }
      const stream = new Blob([payload]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      raw = new Uint8Array(await new Response(stream).arrayBuffer());
    } else {
      continue;
    }

    const text = decoder.decode(raw);
    if (/\.html?$/i.test(name)) {
      results.push({ name, kind: 'html', data: text });
    } else {
      try {
        results.push({ name, kind: 'json', data: JSON.parse(text) });
      } catch {
        // Skip non-JSON or malformed entries inside otherwise valid archives
      }
    }
  }
  return results;
}

/** Backward-compatible JSON-only ZIP extractor. */
export async function extractZipJson(buffer) {
  return (await extractZipEntries(buffer)).filter(e => e.kind === 'json');
}

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const META_PST_OFFSET = 8 * 3600; // Meta HTML exports format timestamps in fixed UTC-8 (PST) year-round.

/** Parse Meta HTML export timestamps (English or Korean locale) into UTC epoch seconds. */
export function parseMetaHtmlDate(str) {
  if (typeof str !== 'string') return null;
  const s = str.trim().replace(/\s+/g, ' ');
  let year, month, day, hour, minute, ampm;

  let m = s.match(/^([A-Za-z]{3})\s+(\d{1,2}),\s+(\d{4})\s+(\d{1,2}):(\d{2})\s*(am|pm)$/i);
  if (m) {
    month = MONTHS[m[1].toLowerCase()];
    if (month == null) return null;
    day = Number(m[2]);
    year = Number(m[3]);
    hour = Number(m[4]);
    minute = Number(m[5]);
    ampm = m[6].toLowerCase();
  } else {
    m = s.match(/^(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일\s*(오전|오후)\s*(\d{1,2}):(\d{2})$/);
    if (m) {
      year = Number(m[1]);
      month = Number(m[2]) - 1;
      day = Number(m[3]);
      ampm = m[4] === '오후' ? 'pm' : 'am';
      hour = Number(m[5]);
      minute = Number(m[6]);
    } else {
      m = s.match(/^(\d{1,2})월\s*(\d{1,2}),\s*(\d{4})\s+(\d{1,2}):(\d{2})\s*(오전|오후)$/);
      if (!m) return null;
      month = Number(m[1]) - 1;
      day = Number(m[2]);
      year = Number(m[3]);
      hour = Number(m[4]);
      minute = Number(m[5]);
      ampm = m[6] === '오후' ? 'pm' : 'am';
    }
  }

  let h24 = hour % 12;
  if (ampm === 'pm') h24 += 12;
  const utcSec = Math.floor(Date.UTC(year, month, day, h24, minute) / 1000) + META_PST_OFFSET;
  return utcSec >= MIN_TS && utcSec <= MAX_TS ? utcSec : null;
}

/**
 * Parse Meta's default Threads HTML export (`threads/threads_and_replies.html`).
 * Extracts only timestamps and post-vs-reply flags — never retains text or usernames.
 */
export function parseHtmlExport(html, filename = '') {
  if (typeof html !== 'string' || !html.trim()) throw new Error('Empty HTML file.');
  const marker = '<div class="pam _3-95 _2ph- _a6-g uiBoxWhite noborder">';
  let cards = html.split(marker).slice(1);
  if (!cards.length) cards = html.split('uiBoxWhite noborder">').slice(1);

  const posts = [];
  const replies = [];
  const postIds = [];
  const replyIds = [];
  const prefix = filename ? filename.replace(/[^\w.-]+/g, '_') + ':' : 'h:';

  for (let i = 0; i < cards.length; i++) {
    const card = cards[i];
    const dm = card.match(/<div class="_3-94 _a6-o">([^<]+)<\/div>/);
    if (!dm) continue;
    const ts = parseMetaHtmlDate(dm[1]);
    if (ts == null) continue;
    const isReply =
      /<div class="_a6-q">(?:Is reply|답글 여부)<\/div><div><div class="_a6-q">true<\/div>/i.test(card) ||
      /<div class="_a6-q">(?:In reply to|답글 대상)<\/div>/i.test(card);
    const id = `${prefix}${i}`;
    if (isReply) {
      replies.push(ts);
      replyIds.push(id);
    } else {
      posts.push(ts);
      postIds.push(id);
    }
  }

  if (!posts.length && !replies.length) {
    throw new Error('No Threads posts or replies found in this HTML file.');
  }
  return { posts, replies, postIds, replyIds, splitKnown: true, source: 'meta-html' };
}

function normalizeTs(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const sec = value > 1e12 ? Math.floor(value / 1000) : Math.floor(value);
    return sec >= MIN_TS && sec <= MAX_TS ? sec : null;
  }
  if (typeof value === 'string' && value.trim()) {
    const asNum = Number(value);
    if (Number.isFinite(asNum)) return normalizeTs(asNum);
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return normalizeTs(parsed);
  }
  return null;
}

function extractItemMeta(item) {
  if (!item || typeof item !== 'object') return null;
  const firstMedia = Array.isArray(item.media) && item.media[0] && typeof item.media[0] === 'object' ? item.media[0] : null;
  const mapTime = item.string_map_data?.Time?.timestamp ?? item.string_map_data?.['Creation Timestamp']?.timestamp;
  const listTime = Array.isArray(item.string_list_data) ? item.string_list_data[0]?.timestamp : null;

  const ts = normalizeTs(
    item.creation_timestamp ??
    firstMedia?.creation_timestamp ??
    item.timestamp ??
    mapTime ??
    listTime
  );
  if (ts == null) return null;

  const rawId = item.id ?? firstMedia?.id ?? item.pk ?? firstMedia?.pk ?? null;
  const id = rawId != null && String(rawId) ? String(rawId) : null;

  const checkReply = obj => {
    if (!obj || typeof obj !== 'object') return false;
    if (obj.is_reply === true) return true;
    if (obj.reply_to != null || obj.replied_to != null || obj.parent_post_id != null || obj.root_post_id != null) return true;
    if (obj.text_post_app_reply_info != null || obj.reply_control === 'reply') return true;
    const meta = obj.media_metadata?.text_post_app_info ?? obj.text_post_app_info;
    if (meta && (meta.is_reply === true || meta.reply_to_author != null || meta.root_post_id != null || meta.parent_post_id != null)) return true;
    return false;
  };
  const isReply = checkReply(item) || checkReply(firstMedia);
  return { ts, id, isReply };
}

/** Parse a Threads 10k backup JSON or a Meta Threads JSON export. */
export function parseExport(raw, filename = '') {
  if (!raw || typeof raw !== 'object') throw new Error('JSON must be an object or array.');
  const now = Math.floor(Date.now() / 1000);

  if (Array.isArray(raw.posts) && Array.isArray(raw.outgoing)) {
    const lost = new Set((Array.isArray(raw.lost) ? raw.lost : []).map(r => String(r?.id ?? '')));
    const take = (list, isPost) => {
      const seen = new Set();
      const tsList = [];
      const ids = [];
      for (const r of list) {
        if (!r || typeof r !== 'object') continue;
        const id = r.id != null ? String(r.id) : '';
        if (id && seen.has(id)) continue;
        if (id) seen.add(id);
        if (r.hidden || r.gone || r.lost || (!isPost && id && lost.has(id))) continue;
        const ts = normalizeTs(r.ts);
        if (ts == null || ts > now + DAY) continue;
        tsList.push(ts);
        ids.push(id || String(ts));
      }
      return { tsList, ids };
    };
    const p = take(raw.posts, true);
    const o = take(raw.outgoing, false);
    return { posts: p.tsList, replies: o.tsList, postIds: p.ids, replyIds: o.ids, splitKnown: true, source: 'threads-10k' };
  }

  const posts = [];
  const replies = [];
  const postIds = [];
  const replyIds = [];
  let sawExplicitSplit = false;
  const fileIsReply = /repl/i.test(filename);

  const pushItems = (list, forceReply, sawFromKey) => {
    if (!Array.isArray(list)) return;
    if (sawFromKey) sawExplicitSplit = true;
    for (const item of list) {
      const meta = extractItemMeta(item);
      if (!meta || meta.ts > now + DAY) continue;
      const key = meta.id || String(meta.ts);
      if (forceReply || meta.isReply) {
        if (meta.isReply) sawExplicitSplit = true;
        replies.push(meta.ts);
        replyIds.push(key);
      } else {
        posts.push(meta.ts);
        postIds.push(key);
      }
    }
  };

  if (Array.isArray(raw)) {
    pushItems(raw, fileIsReply, fileIsReply);
  } else {
    let matchedKey = false;
    if (Array.isArray(raw.text_post_app_text_posts)) {
      pushItems(raw.text_post_app_text_posts, false, false);
      matchedKey = true;
    }
    if (Array.isArray(raw.text_post_app_replies)) {
      pushItems(raw.text_post_app_replies, true, true);
      matchedKey = true;
    }
    if (!matchedKey && Array.isArray(raw.threads_and_replies)) {
      pushItems(raw.threads_and_replies, false, false);
      matchedKey = true;
    }
    if (!matchedKey) {
      for (const [k, v] of Object.entries(raw)) {
        if (!Array.isArray(v) || IGNORE_FILE.test(k)) continue;
        if (/(post|thread|repl)/i.test(k)) {
          const isRepKey = /repl/i.test(k);
          pushItems(v, isRepKey, isRepKey);
          matchedKey = true;
        }
      }
    }
    if (!matchedKey) throw new Error('No Threads posts or replies found in this JSON.');
  }

  return {
    posts,
    replies,
    postIds,
    replyIds,
    splitKnown: sawExplicitSplit || (replies.length > 0),
    source: 'meta',
  };
}

/** Merge multiple parsed exports while deduplicating by (kind, id/ts). */
export function mergeExports(parsedList) {
  const seenPosts = new Set();
  const seenReplies = new Set();
  const posts = [];
  const replies = [];
  let splitKnown = false;
  let source = 'meta';

  for (const p of parsedList) {
    if (!p) continue;
    if (p.splitKnown) splitKnown = true;
    if (p.source === 'threads-10k') source = 'threads-10k';
    else if (p.source === 'meta-html' && source !== 'threads-10k') source = 'meta-html';
    p.posts.forEach((ts, i) => {
      const key = p.postIds?.[i] ?? `${ts}`;
      if (seenPosts.has(key)) return;
      seenPosts.add(key);
      posts.push(ts);
    });
    p.replies.forEach((ts, i) => {
      const key = p.replyIds?.[i] ?? `${ts}`;
      if (seenReplies.has(key)) return;
      seenReplies.add(key);
      replies.push(ts);
    });
  }
  return { posts, replies, splitKnown, source };
}

/** Returns sorted descending KST years present in posts/replies. */
export function availableYears(posts = [], replies = []) {
  const years = new Set();
  for (const ts of posts) years.add(yearOf(ts));
  for (const ts of replies) years.add(yearOf(ts));
  return [...years].sort((a, b) => b - a);
}

/** Compute streak and peak stats from a contiguous daily counts array. */
export function computeStats(counts, startDay) {
  let total = 0;
  let activeDays = 0;
  let longestStreak = 0;
  let currentStreak = 0;
  let bestCount = 0;
  let bestDay = null;

  for (let i = 0; i < counts.length; i++) {
    const n = counts[i];
    total += n;
    if (n > 0) {
      activeDays++;
      currentStreak++;
      if (currentStreak > longestStreak) longestStreak = currentStreak;
      if (n > bestCount) {
        bestCount = n;
        bestDay = startDay + i;
      }
    } else {
      currentStreak = 0;
    }
  }
  return {
    total,
    activeDays,
    longestStreak,
    bestCount,
    bestDate: bestDay != null ? dateStr(bestDay) : null,
  };
}

/** Sanitize an optional user-typed Threads handle for safe SVG text. */
export function sanitizeHandle(raw = '') {
  const clean = String(raw || '').replace(/[^a-zA-Z0-9._]/g, '').slice(0, 30);
  return clean ? `@${clean}` : '';
}

function yearBounds(y, nowDay) {
  const jan1 = Math.floor(Date.UTC(y, 0, 1) / 1000 / DAY);
  const dec31 = Math.floor(Date.UTC(y, 11, 31) / 1000 / DAY);
  const start = jan1 - ((jan1 + 4) % 7);
  let end = Math.min(dec31, nowDay);
  if (end < start) end = dec31;
  return { start, end };
}

function renderGridBlock(counts, start, yOffset, colors, mutedColor, geom = { cell: 12, step: 15, rx: 3, x0: 54, maxLabelX: 831 }) {
  const { cell, step, rx, x0, maxLabelX } = geom;
  const text = (x, y, t, size = 11, fill = mutedColor, bold = 500) =>
    `<text x="${x}" y="${y}" font-size="${size}" font-weight="${bold}" fill="${fill}" style="fill:${fill};font-size:${size}px;font-weight:${bold}">${t}</text>`;
  const box = (x, y, c, title = '') =>
    `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="${rx}" fill="${colors[c]}">${title ? `<title>${title}</title>` : ''}</rect>`;

  let out = '';
  for (let i = 0; i < counts.length; i++) {
    const x = x0 + step * Math.floor(i / 7);
    const y = yOffset + (i % 7) * step;
    const n = counts[i];
    const d = new Date((start + i) * DAY * 1000);
    if (i % 7 === 0 && d.getUTCDate() <= 7 && x < maxLabelX) {
      out += text(x, yOffset - 10, d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }), 12, mutedColor);
    }
    const level = n >= 10 ? 4 : n >= 5 ? 3 : n >= 2 ? 2 : n > 0 ? 1 : 0;
    out += box(x, y, level, `${dateStr(start + i)} · ${n}`);
  }
  const dayOffset = Math.round(cell * 0.85);
  ['Mon', 'Wed', 'Fri'].forEach((v, i) => {
    out += text(16, yOffset + step * (1 + i * 2) + dayOffset, v, 11, mutedColor);
  });
  return out;
}

/**
 * Build the Threads activity graph SVG (no raw post text or extracted usernames ever).
 * Supports 3-month, 6-month, 1-year (52w), single calendar year, or multi-year stacked poster (`allYears: true`).
 */
export function buildGrassSvg({
  posts = [],
  replies = [],
  mode = 0,
  theme = 'cobalt',
  now = Math.floor(Date.now() / 1000),
  year = null,
  months = null,
  allYears = false,
  handle = '',
  sample = false,
}) {
  const safeMode = [0, 1, 2].includes(mode) ? mode : 0;
  const pal = resolveTheme(theme);
  const colors = [pal.empty, ...pal.grades];
  const label = ['Posts + replies', 'Posts', 'Replies'][safeMode];
  const cleanHandle = sanitizeHandle(handle);
  const titlePrefix = cleanHandle ? `${cleanHandle}  ·  ` : '';
  const items = safeMode === 1 ? posts : safeMode === 2 ? replies : [...posts, ...replies];
  const nowDay = dayIndex(now);
  const years = availableYears(posts, replies);

  const text = (x, y, t, size = 12, bold = 500, fill = pal.text, extra = '') =>
    `<text x="${x}" y="${y}" font-size="${size}" font-weight="${bold}" fill="${fill}" style="fill:${fill};font-size:${size}px;font-weight:${bold}"${extra}>${t}</text>`;
  const box = (x, y, c) => `<rect x="${x}" y="${y}" width="12" height="12" rx="3" fill="${colors[c]}"/>`;
  const renderLegend = (width, y) => {
    const moreX = width - 24;
    const boxesStart = width - 142;
    const lessX = boxesStart - 8;
    return (
      text(lessX, y, 'Less', 12, 500, pal.muted, ' text-anchor="end"') +
      colors.map((_, i) => box(boxesStart + i * 16, y - 11, i)).join('') +
      text(moreX, y, 'More', 12, 500, pal.muted, ' text-anchor="end"')
    );
  };

  if (allYears && years.length >= 2) {
    const width = 870;
    const dayMap = new Map();
    for (const ts of items) {
      const d = dayIndex(ts);
      dayMap.set(d, (dayMap.get(d) || 0) + 1);
    }
    const blocks = years.map(y => {
      const { start, end } = yearBounds(y, nowDay);
      const counts = Array(end - start + 1).fill(0);
      for (let d = start; d <= end; d++) counts[d - start] = dayMap.get(d) || 0;
      return { year: y, start, end, counts, stats: computeStats(counts, start) };
    });
    const minStart = blocks.at(-1).start;
    const maxEnd = blocks[0].end;
    const fullCounts = Array(maxEnd - minStart + 1).fill(0);
    for (let d = minStart; d <= maxEnd; d++) fullCounts[d - minStart] = dayMap.get(d) || 0;
    const stats = computeStats(fullCounts, minStart);

    const rowHeight = 148;
    const height = 68 + blocks.length * rowHeight + 36;
    const headerRight = `${fmtNum(stats.total)}${stats.total === 1 ? ' action' : ' actions'}    ·    ${fmtNum(stats.activeDays)}${stats.activeDays === 1 ? ' active day' : ' active days'}`;

    let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="Threads activity"><rect width="${width}" height="${height}" rx="14" fill="${pal.bg}"/><g font-family="system-ui,-apple-system,sans-serif">`;
    svg += text(23, 32, `${titlePrefix}Threads  /  ${label}${sample ? '   ·   SAMPLE' : ''}`, 18, 750, pal.text);
    svg += text(width - 24, 31, headerRight, 15, 650, pal.text, ' text-anchor="end"');

    blocks.forEach((b, idx) => {
      const top = 66 + idx * rowHeight;
      svg += text(23, top, `${b.year}`, 14, 700, pal.text);
      svg += text(width - 24, top, `${fmtNum(b.stats.total)} actions · ${fmtNum(b.stats.activeDays)} days`, 12, 600, pal.muted, ' text-anchor="end"');
      svg += renderGridBlock(b.counts, b.start, top + 24, colors, pal.muted);
    });

    const footerY = height - 18;
    svg += text(23, footerY, `${dateStr(minStart)}  —  ${dateStr(maxEnd)}  KST     /     Threads 10k`, 12, 500, pal.muted);
    svg += renderLegend(width, footerY);
    svg += '</g></svg>';
    return { svg, width, height, bg: pal.bg, stats, startDate: dateStr(minStart), endDate: dateStr(maxEnd) };
  }

  let start;
  let end;
  let geom;
  let yOffset;
  let width;
  let height;

  if (year != null && Number.isInteger(year)) {
    ({ start, end } = yearBounds(year, nowDay));
    geom = { cell: 12, step: 15, rx: 3, x0: 54, maxLabelX: 831 };
    yOffset = 70;
    width = 870;
    height = 228;
  } else if (months === 3) {
    end = nowDay;
    start = end - ((end + 4) % 7) - 13 * 7;
    const cols = Math.ceil((end - start + 1) / 7);
    geom = { cell: 30, step: 37, rx: 6, x0: 58, maxLabelX: 560 };
    yOffset = 74;
    width = Math.max(602, geom.x0 + cols * geom.step + 26);
    geom.maxLabelX = width - 42;
    height = yOffset + 7 * geom.step + 48;
  } else if (months === 6) {
    end = nowDay;
    start = end - ((end + 4) % 7) - 26 * 7;
    const cols = Math.ceil((end - start + 1) / 7);
    geom = { cell: 18, step: 22, rx: 4, x0: 54, maxLabelX: 630 };
    yOffset = 70;
    width = Math.max(640, geom.x0 + cols * geom.step + 24);
    geom.maxLabelX = width - 42;
    height = yOffset + 7 * geom.step + 46;
  } else {
    end = nowDay;
    start = end - ((end + 4) % 7) - 364;
    geom = { cell: 12, step: 15, rx: 3, x0: 54, maxLabelX: 831 };
    yOffset = 70;
    width = 870;
    height = 228;
  }

  const counts = Array(end - start + 1).fill(0);
  for (const ts of items) {
    const d = dayIndex(ts);
    if (d >= start && d <= end) counts[d - start]++;
  }

  const stats = computeStats(counts, start);
  const headerRight = `${fmtNum(stats.total)}${stats.total === 1 ? ' action' : ' actions'}    ·    ${fmtNum(stats.activeDays)}${stats.activeDays === 1 ? ' active day' : ' active days'}`;
  const footerY = height - 21;

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="Threads activity"><rect width="${width}" height="${height}" rx="14" fill="${pal.bg}"/><g font-family="system-ui,-apple-system,sans-serif">`;
  svg += text(23, 32, `${titlePrefix}Threads  /  ${label}${sample ? '   ·   SAMPLE' : ''}`, 18, 750, pal.text);
  svg += text(width - 24, 31, headerRight, 15, 650, pal.text, ' text-anchor="end"');
  svg += renderGridBlock(counts, start, yOffset, colors, pal.muted, geom);
  svg += text(23, footerY, `${dateStr(start)}  —  ${dateStr(end)}  KST     /     Threads 10k`, 12, 500, pal.muted);
  svg += renderLegend(width, footerY);
  svg += '</g></svg>';

  return { svg, width, height, bg: pal.bg, stats, startDate: dateStr(start), endDate: dateStr(end) };
}

/** Build natural share copy for Threads (no personal text, just stats + link). */
export function buildShareText({ stats, handle = '', en = false, sample = false }) {
  const url = en ? `${GRASS_URL}?lang=en` : GRASS_URL;
  const tag = sanitizeHandle(handle);
  if (en) {
    const head = sample ? 'Trying out the Threads activity grass generator:' : (tag ? `${tag} on Threads:` : 'My Threads activity grass:');
    const streak = stats.longestStreak > 1 ? ` (${fmtNum(stats.longestStreak, true)}-day streak)` : '';
    return `${head}\n\n${fmtNum(stats.total, true)} actions across ${fmtNum(stats.activeDays, true)} active days${streak}.\n\nGenerate yours locally in your browser (no sign-in):\n${url}`;
  }
  const head = sample ? '쓰레드 잔디 생성기 써봄.' : (tag ? `${tag} 쓰레드 잔디 심어봄.` : '내 쓰레드 잔디 심어봄.');
  const streak = stats.longestStreak > 1 ? ` (최장 ${fmtNum(stats.longestStreak, false)}일 연속)` : '';
  return `${head}\n\n${fmtNum(stats.activeDays, false)}일 동안 ${fmtNum(stats.total, false)}번 활동${streak}\n\n로그인 없이 브라우저에서 바로 만들기:\n${url}`;
}

/** Official Threads web composer intent URL. */
export function buildThreadsIntentUrl(text) {
  return 'https://www.threads.net/intent/post?text=' + encodeURIComponent(String(text || ''));
}

/** Deterministic synthetic sample so visitors see how the graph looks immediately. */
export function sampleData(now = Math.floor(Date.now() / 1000)) {
  let seed = 718;
  const random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32);
  const posts = [];
  const replies = [];
  for (let i = 0; i < 360; i++) {
    if (random() < 0.35) continue;
    const ts = now - i * DAY - 3600;
    const replyCount = Math.floor(random() * (i < 130 ? 13 : 7));
    for (let n = 0; n < replyCount; n++) replies.push(ts + n * 60);
    if (random() >= 0.48) posts.push(ts);
  }
  return { posts, replies, splitKnown: true, source: 'sample' };
}

/* ---------- Browser UI ---------- */

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function svgToPngBlob(svg, width, height, bg) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = width * 2;
        canvas.height = height * 2;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = bg || '#f9fbff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(blob => {
          if (blob) resolve(blob);
          else reject(new Error('PNG blob failed.'));
        }, 'image/png');
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => reject(new Error('Could not render PNG.'));
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}

function mount() {
  const $ = id => document.getElementById(id);
  const asked = new URLSearchParams(location.search).get('lang');
  let en = asked ? asked === 'en' : !navigator.language.startsWith('ko');
  const t = (ko, english) => (en ? english : ko);

  let state = sampleData();
  let isSample = true;
  let mode = 0;
  let themeId = 'cobalt';
  let period = ''; // '' = rolling 52w, 'all' = stacked multi-year, or '2026'
  let handle = '';
  let rendered = null;
  let shareText = '';
  let loadSeq = 0;

  const setStatus = (msg, isError = false) => {
    const el = $('status');
    el.textContent = msg;
    el.className = isError ? 'status-err' : 'muted';
  };

  let toastTimer = null;
  const flashShare = (msg, isError = false) => {
    const el = $('share-status');
    el.textContent = msg;
    el.className = isError ? 'status-err' : 'share-ok';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.textContent = ''; }, 3500);
  };

  function buildThemeGrid() {
    const grid = $('theme-grid');
    grid.replaceChildren(...THEMES.map(th => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'theme-card' + (th.id === themeId ? ' is-active' : '');
      btn.setAttribute('aria-pressed', String(th.id === themeId));
      btn.style.background = th.bg;
      btn.style.color = th.text;
      btn.style.borderColor = th.id === themeId ? '#2454cd' : th.border;

      const dots = document.createElement('span');
      dots.className = 'theme-dots';
      for (const c of [th.empty, ...th.grades]) {
        const sq = document.createElement('i');
        sq.style.background = c;
        dots.append(sq);
      }
      const name = document.createElement('span');
      name.className = 'theme-name';
      name.textContent = en ? th.en : th.ko;

      btn.append(dots, name);
      btn.onclick = () => {
        themeId = th.id;
        buildThemeGrid();
        render();
      };
      return btn;
    }));
  }

  function buildModePills() {
    const wrap = $('mode-pills');
    const labels = [
      t('글 + 댓글', 'Posts + replies'),
      t('내 글만', 'Posts only'),
      t('댓글만', 'Replies only'),
    ];
    if (!state.splitKnown && mode !== 0) mode = 0;
    wrap.replaceChildren(...labels.map((label, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pill' + (mode === idx ? ' is-active' : '');
      btn.textContent = label;
      btn.disabled = !state.splitKnown && idx > 0;
      btn.setAttribute('aria-pressed', String(mode === idx));
      btn.onclick = () => {
        mode = idx;
        buildModePills();
        render();
      };
      return btn;
    }));
  }

  function buildPeriodPills() {
    const wrap = $('period-pills');
    const years = availableYears(state.posts, state.replies);
    const options = [
      { val: '3m', label: t('최근 3개월', '3 months') },
      { val: '6m', label: t('최근 6개월', '6 months') },
      { val: '', label: t('최근 1년', '1 year') },
    ];
    if (years.length >= 2) options.push({ val: 'all', label: t('전체 연도', 'All years') });
    for (const y of years) options.push({ val: String(y), label: en ? String(y) : `${y}년` });
    if (!options.some(o => o.val === period)) period = '';

    wrap.replaceChildren(...options.map(opt => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pill' + (period === opt.val ? ' is-active' : '');
      btn.textContent = opt.label;
      btn.setAttribute('aria-pressed', String(period === opt.val));
      btn.onclick = () => {
        period = opt.val;
        buildPeriodPills();
        render();
      };
      return btn;
    }));
  }

  function syncLang() {
    document.documentElement.lang = en ? 'en' : 'ko';
    document.title = t('쓰레드 활동 잔디 만들기 · Threads 10k', 'Threads Activity Grass · Threads 10k');
    $('lang').textContent = en ? '한국어' : 'English';
    $('hero-title').textContent = t('쓰레드에도 잔디를 심어 볼까?', 'Generate your Threads activity grass');
    $('hero-sub').textContent = t(
      '로그인도, 서버 전송도 없습니다. Meta에서 기본값으로 내려받은 Threads .zip 파일(또는 threads_and_replies.html / .json)을 이 브라우저 안에서만 읽어 KST 잔디 이미지로 만듭니다.',
      'No sign-in, no uploads. Drop your default Meta Threads .zip export (or threads_and_replies.html / .json) to generate a KST activity graph right inside your browser.'
    );
    $('drop-title').textContent = t('여기에 Meta .zip 파일을 그대로 끌어다 놓으세요', 'Drop your Meta .zip export here');
    $('drop-sub').textContent = t('압축을 풀지 않아도 됩니다. threads_and_replies.html 또는 .json 파일도 바로 올릴 수 있어요.', 'No need to unzip — default HTML and JSON exports both work. You can also drop threads_and_replies.html or .json directly.');
    $('pick-btn').textContent = t('파일 선택', 'Choose file');
    $('reset-btn').textContent = t('예제로 돌아가기', 'Reset sample');
    $('label-theme').textContent = t('테마 (10종)', 'Theme (10)');
    $('label-mode').textContent = t('활동', 'Activity');
    $('label-period').textContent = t('기간', 'Period');
    $('label-handle').textContent = t('표시할 아이디 (선택)', 'Display handle (optional)');
    $('handle').placeholder = t('@아이디 — 입력한 경우에만 이미지에 표시', '@username — shown on chart only if typed');
    $('save-png').textContent = t('PNG 저장', 'Save PNG');
    $('copy-png').textContent = t('이미지 복사', 'Copy PNG');
    $('share-threads').textContent = t('쓰레드에 공유하기 ↗', 'Share on Threads ↗');
    $('save-svg').textContent = t('SVG 저장', 'Save SVG');
    $('copy-text').textContent = t('공유 문구 복사', 'Copy text');
    $('native-share').textContent = t('이미지로 공유', 'Share image');
    $('share-hint').textContent = t(
      '팁: [이미지 복사] 후 [쓰레드에 공유하기]를 누르면 쓰레드 글쓰기 창에 바로 붙여넣기(Cmd+V / 길게 눌러 붙여넣기)할 수 있습니다.',
      'Tip: Click Copy PNG, then Share on Threads — just paste the image straight into the opened Threads composer.'
    );

    $('guide-title').textContent = t('Meta에서 내 쓰레드 .zip 받는 법 (약 2분 · 기본값 그대로)', 'How to download your Threads .zip from Meta (~2 min · default settings)');
    $('guide-steps').replaceChildren(
      ...t([
        '쓰레드 앱 또는 웹 → 설정 → 계정 → 내 정보 다운로드 (Meta 계정 센터로 이동)',
        '정보 내보내기 → 기기로 내보내기 → Threads 계정 선택',
        '정보 맞춤 설정에서 Threads만 체크 (형식은 기본값 HTML 그대로 두셔도 됩니다. JSON도 지원해요)',
        '준비 알림이 오면 내려받은 .zip 파일을 압축 풀지 말고 위 칸에 그대로 올려주세요. (이미 압축을 푸셨다면 threads/threads_and_replies.html만 올리셔도 됩니다)',
      ], [
        'Threads app or web → Settings → Account → Download your information (opens Meta Accounts Center)',
        'Export your information → Export to device → select your Threads profile',
        'Customize information → select Threads only (default HTML format works out of the box; JSON is also supported)',
        'Once ready, drop the downloaded .zip straight into the box above without unzipping (or drop threads/threads_and_replies.html if already unzipped).',
      ]).map(line => {
        const li = document.createElement('li');
        li.textContent = line;
        return li;
      })
    );
    $('privacy-note').textContent = t(
      '이 페이지는 네트워크 요청을 원천 차단(connect-src none)하고 있습니다. 파일과 본문은 어디에도 전송되지 않으며, 결과 이미지에도 직접 입력한 아이디 외에는 글 내용이나 계정 이름이 들어가지 않습니다.',
      'This page blocks all network requests (connect-src none). Your file never leaves your device, and the image contains only daily counts (plus an optional handle if you type one).'
    );
    $('footer-title').textContent = t('내 계정 기록을 자동으로 모으고 싶다면', 'Want automatic tracking & AI reply mining?');
    $('footer-sub').textContent = t(
      '오픈소스 Threads 10k를 내 Cloudflare 무료 계정에 설치하면 10분마다 자동 수집, GitHub 자동 갱신 잔디, ChatGPT·Claude 연결까지 무료로 쓸 수 있습니다.',
      'Self-host Threads 10k on Cloudflare Workers Free Tier ($0/mo) for 10-minute auto-sync, live GitHub README graphs, and 18 MCP tools for Claude & ChatGPT.'
    );
    $('grass-demo-link').href = en ? '/demo?lang=en' : '/demo';
    $('grass-demo-link').textContent = t('체험판 보기', 'Live demo');
    $('grass-explore-link').href = en ? '/explore?lang=en' : '/explore';
    $('grass-explore-link').textContent = t('무료 글쓰기', 'Writing editor');

    buildThemeGrid();
    buildModePills();
    buildPeriodPills();
    render();
  }

  function render() {
    $('split-note').hidden = state.splitKnown;
    $('split-note').textContent = t(
      '올리신 Meta JSON 파일은 글과 댓글을 한 목록으로 묶어 두어 합계(글 + 댓글)만 표시합니다.',
      'Your Meta JSON export groups posts and replies together, so only total activity is shown.'
    );

    const allYears = period === 'all';
    const months = period === '3m' ? 3 : period === '6m' ? 6 : null;
    const year = period && !['all', '3m', '6m'].includes(period) ? Number(period) : null;
    const now = Math.floor(Date.now() / 1000);
    rendered = buildGrassSvg({
      posts: state.posts,
      replies: state.replies,
      mode,
      theme: themeId,
      now,
      year,
      months,
      allYears,
      handle,
      sample: isSample,
    });
    const previewEl = $('preview');
    previewEl.classList.toggle('is-wide', rendered.width >= 800);
    previewEl.innerHTML = rendered.svg;

    const { stats, startDate, endDate } = rendered;
    const cards = [
      [t('전체 활동', 'Total actions'), fmtNum(stats.total, en)],
      [t('활동한 날', 'Active days'), t(`${fmtNum(stats.activeDays, en)}일`, `${fmtNum(stats.activeDays, en)} days`)],
      [t('최장 연속', 'Longest streak'), t(`${fmtNum(stats.longestStreak, en)}일`, `${fmtNum(stats.longestStreak, en)} days`)],
      [t('가장 많이 한 날', 'Peak day'), stats.bestDate ? `${fmtNum(stats.bestCount, en)} (${stats.bestDate.slice(5)})` : '—'],
    ];
    $('stats').replaceChildren(...cards.map(([label, val]) => {
      const box = document.createElement('div');
      box.className = 'stat-box';
      const k = document.createElement('span');
      k.className = 'muted';
      k.textContent = label;
      const v = document.createElement('strong');
      v.textContent = val;
      box.append(k, v);
      return box;
    }));

    shareText = buildShareText({ stats, handle, en, sample: isSample });
    $('share-threads').href = buildThreadsIntentUrl(shareText);

    if (isSample) {
      setStatus(t('가상 데이터 미리보기입니다. 내 파일을 올리면 바로 바뀝니다.', 'Showing sample data. Drop your export to see your real graph.'));
    } else {
      const label = state.source === 'threads-10k' ? 'Threads 10k backup' : state.source === 'meta-html' ? 'Meta HTML (KST)' : 'Meta JSON (KST)';
      setStatus(t(
        `${label} 불러옴 · ${startDate} ~ ${endDate} (글 ${fmtNum(state.posts.length, en)} / 댓글 ${fmtNum(state.replies.length, en)})`,
        `Loaded ${label} · ${startDate} – ${endDate} (${fmtNum(state.posts.length, en)} posts / ${fmtNum(state.replies.length, en)} replies)`
      ));
    }
  }

  async function handleFiles(fileList) {
    const files = [...(fileList || [])];
    if (!files.length) return;
    const seq = ++loadSeq;
    setStatus(t('파일을 읽는 중입니다…', 'Reading your file locally…'));
    try {
      const parsed = [];
      for (const file of files) {
        if (/\.zip$/i.test(file.name)) {
          const entries = await extractZipEntries(await file.arrayBuffer());
          for (const entry of entries) {
            try {
              parsed.push(entry.kind === 'html' ? parseHtmlExport(entry.data, entry.name) : parseExport(entry.data, entry.name));
            } catch {
              // Skip unrelated files in archive
            }
          }
        } else if (/\.html?$/i.test(file.name)) {
          parsed.push(parseHtmlExport(await file.text(), file.name));
        } else {
          const json = JSON.parse(await file.text());
          parsed.push(parseExport(json, file.name));
        }
      }
      if (seq !== loadSeq) return;
      const merged = mergeExports(parsed);
      if (!merged.posts.length && !merged.replies.length) {
        throw new Error(t(
          '글이나 댓글 기록을 찾지 못했습니다. Meta에서 받은 Threads .zip 또는 threads_and_replies.html / .json 파일인지 확인해 주세요.',
          'No Threads posts or replies found. Make sure you dropped your Meta Threads .zip or threads_and_replies.html / .json file.'
        ));
      }
      state = merged;
      isSample = false;
      mode = 0;
      period = '';
      buildModePills();
      buildPeriodPills();
      render();
    } catch (err) {
      if (seq !== loadSeq) return;
      setStatus(
        err?.message || t('파일을 읽지 못했습니다. Meta Threads .zip 또는 .html / .json 파일을 확인해 주세요.', 'Could not read file. Please check your Meta Threads .zip, .html, or .json export.'),
        true
      );
    }
  }

  $('lang').onclick = () => {
    en = !en;
    history.replaceState(null, '', '?lang=' + (en ? 'en' : 'ko'));
    syncLang();
  };
  $('pick-btn').onclick = () => $('file').click();
  $('file').onchange = () => handleFiles($('file').files);
  $('reset-btn').onclick = () => {
    loadSeq++;
    $('file').value = '';
    state = sampleData();
    isSample = true;
    mode = 0;
    period = '';
    buildModePills();
    buildPeriodPills();
    render();
  };
  $('handle').oninput = () => {
    handle = $('handle').value;
    render();
  };

  $('save-png').onclick = async () => {
    if (!rendered) return;
    try {
      const blob = await svgToPngBlob(rendered.svg, rendered.width, rendered.height, rendered.bg);
      downloadBlob(blob, 'threads-activity.png');
      flashShare(t('PNG 이미지를 저장했습니다.', 'Saved threads-activity.png'));
    } catch {
      flashShare(t('PNG 변환에 실패했습니다. SVG 저장을 이용해 주세요.', 'Could not export PNG. Please use Save SVG instead.'), true);
    }
  };

  $('copy-png').onclick = async () => {
    if (!rendered) return;
    try {
      if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
        throw new Error('unsupported');
      }
      const blob = await svgToPngBlob(rendered.svg, rendered.width, rendered.height, rendered.bg);
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      flashShare(t('이미지를 복사했습니다! 쓰레드 글쓰기 창에 바로 붙여넣으세요.', 'PNG copied! Paste it straight into Threads.'));
    } catch {
      flashShare(t('이 브라우저에서는 이미지 복사를 지원하지 않습니다. PNG 저장을 이용해 주세요.', 'Image clipboard copy is not supported here — use Save PNG instead.'), true);
    }
  };

  $('save-svg').onclick = () => {
    if (!rendered) return;
    downloadBlob(new Blob([rendered.svg], { type: 'image/svg+xml;charset=utf-8' }), 'threads-activity.svg');
    flashShare(t('SVG 파일을 저장했습니다.', 'Saved threads-activity.svg'));
  };

  $('copy-text').onclick = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      flashShare(t('공유 문구를 복사했습니다.', 'Copied share text to clipboard.'));
    } catch {
      flashShare(t('문구 복사에 실패했습니다.', 'Could not copy text.'), true);
    }
  };

  // Show native Web Share button when device supports sharing PNG files (iOS Safari / Android Chrome)
  const canFileShare = typeof navigator.canShare === 'function' && typeof File === 'function' &&
    navigator.canShare({ files: [new File([''], 't.png', { type: 'image/png' })] });
  $('native-share').hidden = !canFileShare;
  $('native-share').onclick = async () => {
    if (!rendered) return;
    try {
      const blob = await svgToPngBlob(rendered.svg, rendered.width, rendered.height, rendered.bg);
      const file = new File([blob], 'threads-activity.png', { type: 'image/png' });
      await navigator.share({ files: [file], text: shareText });
    } catch (err) {
      if (err?.name !== 'AbortError') flashShare(t('공유를 완료하지 못했습니다.', 'Could not share image.'), true);
    }
  };

  const zone = $('dropzone');
  ['dragenter', 'dragover'].forEach(ev => zone.addEventListener(ev, e => {
    e.preventDefault();
    zone.classList.add('is-over');
  }));
  ['dragleave', 'drop'].forEach(ev => zone.addEventListener(ev, e => {
    e.preventDefault();
    zone.classList.remove('is-over');
  }));
  zone.addEventListener('drop', e => handleFiles(e.dataTransfer?.files));

  syncLang();
}

if (globalThis.document?.getElementById('dropzone')) mount();  // 앱은 zip을 읽는 함수만 가져다 쓴다
