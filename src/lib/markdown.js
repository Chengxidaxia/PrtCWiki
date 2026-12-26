import MarkdownIt from 'markdown-it';
import DOMPurify from 'dompurify';
import { escapeHtml, normalizeKey, slugifyTitle } from './utils.js';

export function createPageResolver(pages) {
  const map = new Map();
  (pages || []).forEach((page) => {
    map.set(normalizeKey(page.title), page);
    map.set(normalizeKey(page.slug), page);
  });
  return (target) => map.get(normalizeKey(target)) || null;
}

export function buildCreateHref(target) {
  const raw = String(target || '').trim();
  let title = raw;
  let slug = slugifyTitle(raw);
  if (raw.startsWith('讨论:')) {
    const subject = raw.slice(3).trim();
    title = `讨论:${subject}`;
    slug = `Talk_${slugifyTitle(subject)}`;
  }
  return `/new?title=${encodeURIComponent(title)}&slug=${encodeURIComponent(slug)}`;
}

function stripHeadingSyntax(text) {
  return String(text || '')
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/[`*_~]/g, '')
    .trim();
}

function createMarkdownEngine({ pages = [] } = {}) {
  const findPage = createPageResolver(pages);
  const headings = [];

  const md = new MarkdownIt({
    html: true,
    linkify: true,
    breaks: false,
    typographer: false,
  });

  md.inline.ruler.before('link', 'wikilink', (state, silent) => {
    const start = state.pos;
    const src = state.src;
    if (src.charCodeAt(start) !== 0x5b || src.charCodeAt(start + 1) !== 0x5b) return false;
    if (src.charCodeAt(start + 2) === 0x5b) return false;
    const end = src.indexOf(']]', start + 2);
    if (end === -1) return false;
    const inner = src.slice(start + 2, end);
    if (!inner || inner.includes('\n') || inner.includes('[') || inner.includes(']')) return false;
    const parts = inner.split('|');
    const target = parts[0].trim();
    const label = (parts.slice(1).join('|').trim() || target).trim();
    if (!target) return false;
    if (!silent) {
      const token = state.push('wikilink', '', 0);
      token.meta = { target, label };
    }
    state.pos = end + 2;
    return true;
  });

  md.renderer.rules.wikilink = (tokens, idx) => {
    const { target, label } = tokens[idx].meta;
    const page = findPage(target);
    if (page) {
      return `<a href="#/wiki/${encodeURIComponent(page.slug)}" class="wiki-link" title="${escapeHtml(page.title)}">${escapeHtml(label)}</a>`;
    }
    return `<a href="#${buildCreateHref(target)}" class="wiki-link new" title="页面不存在：${escapeHtml(target)}（点击创建）">${escapeHtml(label)}</a>`;
  };

  md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    const href = token.attrGet('href') || '';
    if (/^https?:\/\//i.test(href)) {
      token.attrSet('class', 'external');
      token.attrSet('rel', 'noopener noreferrer');
    }
    return self.renderToken(tokens, idx, options);
  };

  md.renderer.rules.heading_open = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    const level = Number(token.tag.slice(1));
    if (level === 2 || level === 3) {
      const inline = tokens[idx + 1];
      const text = inline && inline.type === 'inline' ? stripHeadingSyntax(inline.content) : '';
      const id = `sec-${headings.length + 1}`;
      token.attrSet('id', id);
      headings.push({ id, level, text: text || `第 ${headings.length + 1} 节` });
    }
    return self.renderToken(tokens, idx, options);
  };

  return { md, headings };
}

function sanitize(html) {
  return DOMPurify.sanitize(html, {
    ADD_ATTR: ['id', 'target', 'rel'],
    FORBID_TAGS: ['style', 'script', 'iframe', 'form', 'input', 'button', 'textarea', 'select', 'object', 'embed'],
    FORBID_ATTR: ['style', 'onerror', 'onclick', 'onload'],
  });
}

export function renderMarkdown(markdown, { pages = [] } = {}) {
  const { md, headings } = createMarkdownEngine({ pages });
  let rawHtml = '';
  try {
    rawHtml = md.render(String(markdown || ''));
  } catch (error) {
    rawHtml = `<p>解析条目内容时出错：${escapeHtml(error.message || '未知错误')}</p>`;
  }
  return {
    html: sanitize(rawHtml),
    headings,
  };
}

export function renderInlineMarkdown(text, { pages = [] } = {}) {
  const { md } = createMarkdownEngine({ pages });
  try {
    return sanitize(md.renderInline(String(text || '')));
  } catch {
    return escapeHtml(String(text || ''));
  }
}

export function splitAtFirstSection(html) {
  const match = /<h[23][\s>]/.exec(html || '');
  if (!match) return { lead: html || '', rest: '' };
  return {
    lead: html.slice(0, match.index),
    rest: html.slice(match.index),
  };
}
