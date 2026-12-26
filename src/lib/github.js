import { API_BASE } from '../config.js';

const REQUEST_TIMEOUT = 30000;

export class ApiError extends Error {
  constructor(message, status = 0, code = '') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function apiRequest(path, { method = 'GET', body } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
      cache: 'no-store',
      signal: controller.signal,
    });
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw new ApiError('请求超时，请检查网络后重试。', 0, 'TIMEOUT');
    }
    throw new ApiError('无法连接维基后端服务，请稍后重试。', 0, 'NETWORK');
  } finally {
    clearTimeout(timer);
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const message = payload?.error?.message || `后端服务返回 ${response.status}`;
    const code = payload?.error?.code || (response.status === 401 ? 'UNAUTHENTICATED' : 'API_ERROR');
    throw new ApiError(message, response.status, code);
  }

  return payload;
}

export function describeApiError(error) {
  if (error instanceof ApiError) {
    if (error.status === 401 || error.code === 'UNAUTHENTICATED') {
      return error.message || '登录状态已失效，请重新使用 GitHub 登录。';
    }
    return error.message || '操作失败，请稍后重试。';
  }
  return error?.message || '操作失败，请稍后重试。';
}

export function getGitHubLoginUrl() {
  const returnTo = `/${window.location.hash || ''}`;
  return `${API_BASE}/auth/github?returnTo=${encodeURIComponent(returnTo)}`;
}

export function startGitHubLogin() {
  window.location.assign(getGitHubLoginUrl());
}

export function fetchBootstrap() {
  return apiRequest('/wiki/bootstrap');
}

export function fetchSession() {
  return apiRequest('/auth/session');
}

export function logoutGitHub() {
  return apiRequest('/auth/logout', { method: 'POST', body: {} });
}

export function fetchPage(slug) {
  return apiRequest(`/pages/${encodeURIComponent(slug)}`);
}

export function fetchPageHistory(slug, limit = 50) {
  return apiRequest(`/pages/${encodeURIComponent(slug)}/history?limit=${limit}`);
}

export function fetchRevision(slug, sha) {
  return apiRequest(`/pages/${encodeURIComponent(slug)}/revisions/${encodeURIComponent(sha)}`);
}

export function fetchRecentChanges(limit = 20) {
  return apiRequest(`/recent-changes?limit=${limit}`);
}

export function searchPages(query) {
  return apiRequest(`/search?q=${encodeURIComponent(query)}`);
}

export function savePageToBackend({ mode, slug, title, summary, categories, content, editSummary }) {
  const payload = { title, summary, categories, content, editSummary };
  if (mode === 'new') {
    return apiRequest('/pages', { method: 'POST', body: { ...payload, slug } });
  }
  return apiRequest(`/pages/${encodeURIComponent(slug)}`, { method: 'PUT', body: payload });
}
