import {
  ensureTrailingNewline,
  getTalkSubjectSlug,
  isTalkPage,
  isValidSlug,
  normalizeKey,
  slugifyTitle,
  stripMarkdown,
  summarizeContent,
} from './utils.js';

export class ApiError extends Error {
  constructor(message, status = 400, code = 'BAD_REQUEST') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

function cleanText(value, maxLength) {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .slice(0, maxLength);
}

function cleanCategories(input) {
  if (input == null) return [];
  if (!Array.isArray(input)) {
    throw new ApiError('分类必须是字符串数组。', 400, 'INVALID_CATEGORIES');
  }
  const seen = new Set();
  const result = [];
  for (const raw of input) {
    if (typeof raw !== 'string') {
      throw new ApiError('分类必须是字符串数组。', 400, 'INVALID_CATEGORIES');
    }
    const item = cleanText(raw, 60).trim();
    if (!item || seen.has(item)) continue;
    seen.add(item);
    result.push(item);
    if (result.length >= 30) break;
  }
  return result;
}

export function createWikiService(github, { dataPath }) {
  function findPage(manifest, slug) {
    const key = normalizeKey(slug);
    if (!key) return null;
    return (
      manifest.pages.find((page) => normalizeKey(page.slug) === key) ||
      manifest.pages.find((page) => normalizeKey(page.title) === key) ||
      null
    );
  }

  async function getBootstrap() {
    const { site, manifest } = await github.loadMeta();
    return { site, manifest };
  }

  async function getPage(slug) {
    const { manifest } = await github.loadMeta();
    const page = findPage(manifest, slug);
    if (!page) throw new ApiError('页面不存在。', 404, 'PAGE_NOT_FOUND');
    const content = await github.getPageContent(page.file);
    return { page, content };
  }

  async function getPageHistory(slug, limit = 50) {
    const { manifest } = await github.loadMeta();
    const page = findPage(manifest, slug);
    if (!page) throw new ApiError('页面不存在。', 404, 'PAGE_NOT_FOUND');
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
    const items = await github.listCommits({ path: `${dataPath}/pages/${page.file}`, limit: safeLimit });
    return { page, items };
  }

  async function getRevision(slug, sha) {
    const { manifest } = await github.loadMeta();
    const page = findPage(manifest, slug);
    if (!page) throw new ApiError('页面不存在。', 404, 'PAGE_NOT_FOUND');
    if (!/^[0-9a-f]{7,40}$/i.test(sha)) {
      throw new ApiError('提交标识格式不正确。', 400, 'INVALID_SHA');
    }
    const [content, commit] = await Promise.all([
      github.getRevisionContent(page.file, sha),
      github.getCommit(sha).catch(() => null),
    ]);
    return { page, content, commit };
  }

  async function getRecentChanges(limit = 20) {
    const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
    const items = await github.listCommits({ path: `${dataPath}/pages`, limit: safeLimit });
    return { items };
  }

  async function search(rawQuery) {
    const query = String(rawQuery || '').trim().slice(0, 200);
    if (!query) return { query: '', items: [] };
    const { manifest } = await github.loadMeta();
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);

    const rows = await Promise.all(
      manifest.pages.map(async (page) => {
        let text = '';
        try {
          text = await github.getPageContent(page.file);
        } catch {
          text = '';
        }
        const plain = stripMarkdown(text);
        const titleLower = String(page.title || '').toLowerCase();
        const summaryLower = String(page.summary || '').toLowerCase();
        const plainLower = plain.toLowerCase();
        const categoriesLower = (page.categories || []).join(' ').toLowerCase();
        const haystack = `${titleLower} ${summaryLower} ${categoriesLower} ${plainLower}`;
        if (!terms.every((term) => haystack.includes(term))) return null;
        let score = 0;
        terms.forEach((term) => {
          if (titleLower === term) score += 24;
          else if (titleLower.includes(term)) score += 10;
          if (summaryLower.includes(term)) score += 4;
          if (plainLower.includes(term)) score += 1;
        });
        return { page, plain, score };
      }),
    );

    const items = rows
      .filter(Boolean)
      .sort((a, b) => b.score - a.score || String(a.page.title).localeCompare(String(b.page.title), 'zh-CN'))
      .slice(0, 50);
    return { query, items };
  }

  async function savePage(input, user) {
    if (!user?.login || !user?.id) {
      throw new ApiError('请先使用 GitHub 登录后再保存。', 401, 'UNAUTHENTICATED');
    }
    const body = input && typeof input === 'object' ? input : {};
    const mode = body.mode === 'new' ? 'new' : 'edit';

    const trimmedTitle = cleanText(body.title, 200).trim();
    if (!trimmedTitle) throw new ApiError('条目标题不能为空。', 400, 'INVALID_TITLE');

    const text = String(body.content ?? '');
    if (!text.trim()) throw new ApiError('条目正文不能为空。', 400, 'INVALID_CONTENT');
    if (text.length > 400000) throw new ApiError('条目正文过长。', 413, 'CONTENT_TOO_LARGE');

    const summaryInput = body.summary == null ? '' : cleanText(body.summary, 500).trim();
    const categoriesInput = cleanCategories(body.categories);
    const editSummary = cleanText(body.editSummary, 300).trim();

    const { site, manifest } = await github.loadMeta({ fresh: true });
    const freshManifest = JSON.parse(JSON.stringify(manifest));
    const now = new Date().toISOString();
    let entry;

    if (mode === 'new') {
      const rawSlug = String(body.slug || '').trim() || slugifyTitle(trimmedTitle);
      const nextSlug = slugifyTitle(rawSlug);
      if (!isValidSlug(nextSlug)) {
        throw new ApiError('页面标识包含不支持的字符，请使用字母、数字、下划线或中文。', 400, 'INVALID_SLUG');
      }
      const slugTaken = freshManifest.pages.some(
        (page) => normalizeKey(page.slug) === normalizeKey(nextSlug),
      );
      if (slugTaken) {
        throw new ApiError(`页面标识“${nextSlug}”已被占用，请更换一个。`, 409, 'SLUG_TAKEN');
      }
      const titleTaken = freshManifest.pages.some(
        (page) => normalizeKey(page.title) === normalizeKey(trimmedTitle),
      );
      if (titleTaken) {
        throw new ApiError(`标题“${trimmedTitle}”已存在。如需修改内容，请直接编辑现有条目。`, 409, 'TITLE_TAKEN');
      }
      entry = {
        title: trimmedTitle,
        slug: nextSlug,
        file: `${nextSlug}.md`,
        summary: summaryInput || summarizeContent(text),
        categories: categoriesInput,
        createdAt: now,
        updatedAt: now,
      };
      if (trimmedTitle.startsWith('讨论:')) {
        entry.namespace = 'talk';
        entry.subjectSlug = nextSlug.startsWith('Talk_')
          ? nextSlug.slice(5)
          : slugifyTitle(trimmedTitle.slice(3));
      }
      freshManifest.pages.push(entry);
    } else {
      const existing = findPage(freshManifest, body.slug);
      if (!existing) {
        throw new ApiError('要编辑的条目已不存在，可能已被移动或删除。', 404, 'PAGE_NOT_FOUND');
      }
      entry = {
        ...existing,
        summary: summaryInput || existing.summary || summarizeContent(text),
        categories: Array.isArray(body.categories) ? categoriesInput : existing.categories || [],
        updatedAt: now,
      };
      if (isTalkPage(existing) && !entry.namespace) {
        entry.namespace = 'talk';
        entry.subjectSlug = getTalkSubjectSlug(existing) || entry.slug.replace(/^Talk_/, '');
      }
      freshManifest.pages = freshManifest.pages.map((page) =>
        normalizeKey(page.slug) === normalizeKey(existing.slug) ? entry : page,
      );
    }

    freshManifest.updatedAt = now;
    const nextContent = ensureTrailingNewline(text);
    const pageFilePath = `${dataPath}/pages/${entry.file}`;
    const manifestPath = `${dataPath}/pages.json`;
    const message =
      editSummary || (mode === 'new' ? `创建 ${entry.title}` : `编辑 ${entry.title}`);

    const author = {
      name: cleanText(user.name || user.login, 80).trim() || user.login,
      email: `${user.id}+${user.login}@users.noreply.github.com`,
    };

    const commit = await github.commitFiles(
      [
        { path: pageFilePath, content: nextContent },
        { path: manifestPath, content: `${JSON.stringify(freshManifest, null, 2)}\n` },
      ],
      message,
      author,
    );

    github.storeMeta({ site, manifest: freshManifest });
    github.storePage(entry.file, nextContent);

    return { page: entry, manifest: freshManifest, commit };
  }

  return {
    getBootstrap,
    getPage,
    getPageHistory,
    getRevision,
    getRecentChanges,
    search,
    savePage,
  };
}
