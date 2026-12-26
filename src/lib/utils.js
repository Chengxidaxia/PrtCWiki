export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function normalizeKey(value) {
  return String(value || '')
    .trim()
    .replace(/[\s_]+/g, '_')
    .toLowerCase();
}

export function isTalkPage(page) {
  return Boolean(
    page &&
      (page.namespace === 'talk' ||
        page.slug?.startsWith('Talk_') ||
        page.title?.startsWith('讨论:')),
  );
}

export function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function slugifyTitle(title) {
  const slug = String(title || '')
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[\\/:*?"<>|#%{}[\]]/g, '')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  return slug || `Page_${Date.now()}`;
}

export function isValidSlug(slug) {
  if (!slug) return false;
  if (slug === '.' || slug === '..') return false;
  if (/[\\/:*?"<>|#%{}[\]]/.test(slug)) return false;
  return true;
}

export function parseCategories(input) {
  const seen = new Set();
  const result = [];
  String(input || '')
    .split(/[,，、]/)
    .map((item) => item.trim())
    .filter(Boolean)
    .forEach((item) => {
      if (!seen.has(item)) {
        seen.add(item);
        result.push(item);
      }
    });
  return result;
}

export function formatDate(value, { time = true, weekday = true } = {}) {
  if (!value) return '未知时间';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      ...(weekday ? { weekday: 'long' } : {}),
      ...(time ? { hour: '2-digit', minute: '2-digit', hour12: false } : {}),
      timeZone: 'Asia/Shanghai',
    }).format(date);
  } catch {
    return date.toLocaleString('zh-CN');
  }
}

export function formatShortDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Shanghai',
    }).format(date);
  } catch {
    return date.toLocaleString('zh-CN');
  }
}

export function relativeTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const diff = Date.now() - date.getTime();
  if (diff < 0) return formatShortDate(value);
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return '刚刚';
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} 天前`;
  return formatShortDate(value).split(' ')[0];
}

export function stripMarkdown(markdown) {
  return String(markdown || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/<ol class="references">[\s\S]*?<\/ol>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/^\s*\|?[\s:|-]+\|?\s*$/gm, ' ')
    .replace(/\|/g, ' ')
    .replace(/(\*\*|__|~~|\*|_)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function findSearchSnippet(text, query, radius = 70) {
  const source = String(text || '');
  if (!source) return { before: '', match: '', after: '' };
  const terms = String(query || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const lower = source.toLowerCase();
  let index = -1;
  let matched = '';
  for (const term of terms) {
    const pos = lower.indexOf(term.toLowerCase());
    if (pos !== -1 && (index === -1 || pos < index)) {
      index = pos;
      matched = source.slice(pos, pos + term.length);
    }
  }
  if (index === -1) {
    return { before: source.slice(0, radius * 2), match: '', after: source.length > radius * 2 ? '…' : '' };
  }
  const start = Math.max(0, index - radius);
  const end = Math.min(source.length, index + matched.length + radius);
  return {
    before: (start > 0 ? '…' : '') + source.slice(start, index),
    match: matched,
    after: source.slice(index + matched.length, end) + (end < source.length ? '…' : ''),
  };
}

export function pagePath(page) {
  return `${page.file}`;
}

export function getTalkSubjectSlug(page) {
  if (!page) return '';
  if (page.subjectSlug) return page.subjectSlug;
  if (page.slug?.startsWith('Talk_')) return page.slug.slice(5);
  return '';
}

export function getTalkSubjectTitle(page) {
  if (!page) return '';
  if (page.title?.startsWith('讨论:')) return page.title.slice(3);
  return getTalkSubjectSlug(page);
}

export function getErrorMessage(error) {
  if (!error) return '发生未知错误';
  return error.message || String(error);
}
