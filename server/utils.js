export function normalizeKey(value) {
  return String(value || '')
    .trim()
    .replace(/[\s_]+/g, '_')
    .toLowerCase();
}

export function ensureTrailingNewline(text) {
  const value = String(text ?? '');
  return value.endsWith('\n') ? value : `${value}\n`;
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
  if (!slug || typeof slug !== 'string') return false;
  if (slug.length > 80) return false;
  if (slug === '.' || slug === '..') return false;
  if (slug.startsWith('.') || slug.startsWith(' ')) return false;
  if (/[\\/:*?"<>|#%{}[\]]/.test(slug)) return false;
  if (/[\u0000-\u001f\u007f]/.test(slug)) return false;
  return true;
}

export function isTalkPage(page) {
  return Boolean(
    page &&
      (page.namespace === 'talk' ||
        page.slug?.startsWith('Talk_') ||
        page.title?.startsWith('讨论:')),
  );
}

export function getTalkSubjectSlug(page) {
  if (!page) return '';
  if (page.subjectSlug) return page.subjectSlug;
  if (page.slug?.startsWith('Talk_')) return page.slug.slice(5);
  return '';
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

export function summarizeContent(content) {
  const plain = stripMarkdown(content);
  return plain.length > 80 ? `${plain.slice(0, 80)}…` : plain || '暂无摘要';
}
