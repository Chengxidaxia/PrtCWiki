import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { WIKI_CONFIG } from '../config.js';
import * as backend from '../lib/github.js';
import { createPageResolver } from '../lib/markdown.js';
import {
  getTalkSubjectSlug,
  isTalkPage,
  normalizeKey,
  slugifyTitle,
} from '../lib/utils.js';

const WikiContext = createContext(null);

const AUTH_ERROR_MESSAGES = {
  state_mismatch: '登录请求已过期或校验失败，请重新登录。',
  access_denied: '您取消了 GitHub 授权。',
  not_allowed: '当前 GitHub 账号没有编辑本维基的权限。',
  missing_code: 'GitHub 未返回授权码，请重试。',
  token_exchange_failed: 'GitHub 授权码交换失败，请重试。',
  user_fetch_failed: '读取 GitHub 用户信息失败，请重试。',
  oauth_request_failed: '连接 GitHub 失败，请稍后重试。',
  handoff_invalid: '登录凭证无效或已过期，请重新使用 GitHub 登录。',
};

function consumeAuthErrorFromUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    const authError = params.get('auth_error');
    if (!authError) return '';
    params.delete('auth_error');
    const qs = params.toString();
    const cleanUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`;
    window.history.replaceState(null, '', cleanUrl);
    return AUTH_ERROR_MESSAGES[authError] || 'GitHub 登录失败，请重试。';
  } catch {
    return '';
  }
}

export function WikiProvider({ children }) {
  const [site, setSite] = useState(null);
  const [manifest, setManifest] = useState(null);
  const [repoInfo, setRepoInfo] = useState(null);
  const [status, setStatus] = useState('loading');
  const [loadError, setLoadError] = useState('');
  const [user, setUser] = useState(null);
  const [authNotice, setAuthNotice] = useState(() => consumeAuthErrorFromUrl());
  const [reloadCounter, setReloadCounter] = useState(0);
  const pageCacheRef = useRef(new Map());

  const bootstrap = useCallback(async () => {
    setStatus('loading');
    setLoadError('');
    try {
      const data = await backend.fetchBootstrap();
      if (!data?.site || typeof data.site !== 'object') {
        throw new Error('site.json 数据格式不正确。');
      }
      if (!data?.manifest || !Array.isArray(data.manifest.pages)) {
        throw new Error('pages.json 数据格式不正确：缺少 pages 数组。');
      }
      setSite(data.site);
      setManifest(data.manifest);
      setUser(data.user || null);
      setRepoInfo(data.repo || null);
      setStatus('ready');
    } catch (error) {
      setLoadError(backend.describeApiError(error));
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    bootstrap();
  }, [bootstrap, reloadCounter]);

  const reload = useCallback(() => {
    pageCacheRef.current.clear();
    setReloadCounter((value) => value + 1);
  }, []);

  const signIn = useCallback(() => {
    setAuthNotice('');
    backend.startGitHubLogin();
  }, []);

  const signOut = useCallback(async () => {
    try {
      await backend.logoutGitHub();
    } catch {
      // 即使后端登出请求失败，也清除本地展示状态
    }
    pageCacheRef.current.clear();
    setUser(null);
    setAuthNotice('');
  }, []);

  const pages = useMemo(() => manifest?.pages || [], [manifest]);

  const articles = useMemo(
    () =>
      pages
        .filter((page) => !isTalkPage(page))
        .slice()
        .sort((a, b) => a.title.localeCompare(b.title, 'zh-CN')),
    [pages],
  );

  const talkPages = useMemo(
    () =>
      pages
        .filter((page) => isTalkPage(page))
        .slice()
        .sort((a, b) => a.title.localeCompare(b.title, 'zh-CN')),
    [pages],
  );

  const categoryMap = useMemo(() => {
    const map = new Map();
    pages.forEach((page) => {
      if (isTalkPage(page)) return;
      (page.categories || []).forEach((category) => {
        if (!map.has(category)) map.set(category, []);
        map.get(category).push(page);
      });
    });
    return map;
  }, [pages]);

  const categories = useMemo(
    () => Array.from(categoryMap.keys()).sort((a, b) => a.localeCompare(b, 'zh-CN')),
    [categoryMap],
  );

  const resolver = useMemo(() => createPageResolver(pages), [pages]);

  const findPageBySlug = useCallback(
    (slug) => {
      if (!slug) return null;
      const key = normalizeKey(slug);
      return (
        pages.find((page) => normalizeKey(page.slug) === key) ||
        pages.find((page) => normalizeKey(page.title) === key) ||
        null
      );
    },
    [pages],
  );

  const resolveTitle = useCallback((target) => resolver(target), [resolver]);

  const findTalkPage = useCallback(
    (subjectSlug) => {
      const key = normalizeKey(subjectSlug);
      return (
        pages.find((page) => isTalkPage(page) && normalizeKey(getTalkSubjectSlug(page)) === key) ||
        pages.find((page) => normalizeKey(page.slug) === key && normalizeKey(page.slug).startsWith('talk_')) ||
        null
      );
    },
    [pages],
  );

  const loadPageContent = useCallback(async (page, { fresh = false } = {}) => {
    if (!page) throw new Error('页面不存在。');
    if (!fresh && pageCacheRef.current.has(page.file)) {
      return pageCacheRef.current.get(page.file);
    }
    const data = await backend.fetchPage(page.slug);
    const text = String(data?.content ?? '');
    pageCacheRef.current.set(page.file, text);
    return text;
  }, []);

  const saveArticle = useCallback(
    async ({ mode, slug, title, summary, categories: nextCategories, content, editSummary }) => {
      if (!user) {
        throw new Error('请先使用 GitHub 登录后再保存。');
      }
      const result = await backend.savePageToBackend({
        mode,
        slug,
        title,
        summary,
        categories: nextCategories,
        content,
        editSummary,
      });
      const normalized = String(content ?? '');
      pageCacheRef.current.set(
        result.page.file,
        normalized.endsWith('\n') ? normalized : `${normalized}\n`,
      );
      setManifest(result.manifest);
      return result;
    },
    [user],
  );

  const repo = useMemo(
    () => ({
      ...WIKI_CONFIG,
      ...(repoInfo || {}),
      fullName: repoInfo?.fullName || `${WIKI_CONFIG.owner}/${WIKI_CONFIG.repo}`,
      url: repoInfo?.url || `https://github.com/${WIKI_CONFIG.owner}/${WIKI_CONFIG.repo}`,
    }),
    [repoInfo],
  );

  const value = useMemo(
    () => ({
      site,
      manifest,
      pages,
      articles,
      talkPages,
      categories,
      categoryMap,
      status,
      loadError,
      user,
      signedIn: Boolean(user),
      authNotice,
      reload,
      signIn,
      signOut,
      findPageBySlug,
      resolveTitle,
      findTalkPage,
      loadPageContent,
      saveArticle,
      repo,
    }),
    [
      site,
      manifest,
      pages,
      articles,
      talkPages,
      categories,
      categoryMap,
      status,
      loadError,
      user,
      authNotice,
      reload,
      signIn,
      signOut,
      findPageBySlug,
      resolveTitle,
      findTalkPage,
      loadPageContent,
      saveArticle,
      repo,
    ],
  );

  return <WikiContext.Provider value={value}>{children}</WikiContext.Provider>;
}

export function useWiki() {
  const context = useContext(WikiContext);
  if (!context) throw new Error('useWiki 必须在 WikiProvider 内使用。');
  return context;
}

export { slugifyTitle };
