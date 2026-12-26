const API_ROOT = 'https://api.github.com';
const TIMEOUT_MS = 15000;
const META_TTL_MS = 20000;
const PAGE_TTL_MS = 60000;

export class GitHubError extends Error {
  constructor(message, status = 502, code = 'GITHUB_ERROR') {
    super(message);
    this.name = 'GitHubError';
    this.status = status;
    this.code = code;
  }
}

function encodePath(path) {
  return String(path)
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function mapCommit(item) {
  return {
    sha: item.sha,
    message: item.commit?.message || '',
    authorName: item.commit?.author?.name || item.author?.login || '未知用户',
    authorLogin: item.author?.login || '',
    avatarUrl: item.author?.avatar_url || '',
    date: item.commit?.author?.date || item.commit?.committer?.date || '',
    htmlUrl: item.html_url || '',
  };
}

export function createGitHubClient({ token, owner, repo, branch, dataPath }) {
  const repoBase = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const refPath = branch.split('/').map(encodeURIComponent).join('/');
  const metaCache = { site: null, manifest: null, fetchedAt: 0 };
  const pageCache = new Map();

  async function request(path, { method = 'GET', body, accept, raw = false } = {}) {
    let response;
    try {
      response = await fetch(`${API_ROOT}${path}`, {
        method,
        headers: {
          Accept: accept || 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          'User-Agent': 'PrtCWiki',
          Authorization: `Bearer ${token}`,
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
        throw new GitHubError('连接 GitHub API 超时，请稍后重试。', 504, 'GITHUB_TIMEOUT');
      }
      throw new GitHubError('无法连接 GitHub API，请稍后重试。', 502, 'GITHUB_NETWORK');
    }

    if (response.status === 204) return null;

    if (!response.ok) {
      let message = `GitHub API 返回 ${response.status}`;
      try {
        const payload = await response.json();
        if (payload?.message) message = payload.message;
      } catch {
        // 响应体不是 JSON，沿用默认信息
      }
      let code = 'GITHUB_API_ERROR';
      if (response.status === 401) code = 'GITHUB_UNAUTHORIZED';
      else if (response.status === 403) code = 'GITHUB_FORBIDDEN';
      else if (response.status === 404) code = 'GITHUB_NOT_FOUND';
      else if (response.status === 409 || response.status === 422) code = 'GITHUB_CONFLICT';
      throw new GitHubError(message, response.status, code);
    }

    if (raw) return response.text();
    return response.json();
  }

  function readRaw(path, ref = branch) {
    const endpoint = `${repoBase}/contents/${encodePath(path)}?ref=${encodeURIComponent(ref)}`;
    return request(endpoint, { accept: 'application/vnd.github.raw+json', raw: true });
  }

  async function loadMeta({ fresh = false } = {}) {
    const now = Date.now();
    if (!fresh && metaCache.site && metaCache.manifest && now - metaCache.fetchedAt < META_TTL_MS) {
      return { site: metaCache.site, manifest: metaCache.manifest };
    }
    const [siteText, manifestText] = await Promise.all([
      readRaw(`${dataPath}/site.json`),
      readRaw(`${dataPath}/pages.json`),
    ]);
    let site;
    let manifest;
    try {
      site = JSON.parse(siteText);
    } catch {
      throw new GitHubError('远端 site.json 不是有效的 JSON。', 502, 'INVALID_SITE');
    }
    try {
      manifest = JSON.parse(manifestText);
    } catch {
      throw new GitHubError('远端 pages.json 不是有效的 JSON。', 502, 'INVALID_MANIFEST');
    }
    if (!manifest || !Array.isArray(manifest.pages)) {
      throw new GitHubError('远端 pages.json 缺少 pages 数组。', 502, 'INVALID_MANIFEST');
    }
    metaCache.site = site;
    metaCache.manifest = manifest;
    metaCache.fetchedAt = now;
    return { site, manifest };
  }

  async function getPageContent(file, { fresh = false } = {}) {
    const now = Date.now();
    const cached = pageCache.get(file);
    if (!fresh && cached && now - cached.fetchedAt < PAGE_TTL_MS) {
      return cached.text;
    }
    const text = await readRaw(`${dataPath}/pages/${file}`);
    pageCache.set(file, { text, fetchedAt: now });
    return text;
  }

  function getRevisionContent(file, sha) {
    return readRaw(`${dataPath}/pages/${file}`, sha);
  }

  async function listCommits({ path = '', limit = 20 } = {}) {
    const params = new URLSearchParams({ sha: branch, per_page: String(limit) });
    if (path) params.set('path', path);
    const items = await request(`${repoBase}/commits?${params.toString()}`);
    return Array.isArray(items) ? items.map(mapCommit) : [];
  }

  async function getCommit(sha) {
    const item = await request(`${repoBase}/commits/${encodeURIComponent(sha)}`);
    return mapCommit(item);
  }

  async function commitFiles(files, message, author) {
    const refData = await request(`${repoBase}/git/ref/heads/${refPath}`);
    const parentSha = refData?.object?.sha;
    if (!parentSha) {
      throw new GitHubError('无法读取最新提交。', 502, 'INVALID_REF');
    }
    const parentCommit = await request(`${repoBase}/git/commits/${parentSha}`);
    const baseTreeSha = parentCommit?.tree?.sha;

    const treeEntries = [];
    for (const file of files) {
      const blob = await request(`${repoBase}/git/blobs`, {
        method: 'POST',
        body: { content: file.content, encoding: 'utf-8' },
      });
      treeEntries.push({ path: file.path, mode: '100644', type: 'blob', sha: blob.sha });
    }

    const newTree = await request(`${repoBase}/git/trees`, {
      method: 'POST',
      body: { base_tree: baseTreeSha, tree: treeEntries },
    });

    const commitBody = {
      message,
      tree: newTree.sha,
      parents: [parentSha],
    };
    if (author?.name && author?.email) {
      commitBody.author = { name: author.name, email: author.email };
      commitBody.committer = { name: author.name, email: author.email };
    }

    const newCommit = await request(`${repoBase}/git/commits`, {
      method: 'POST',
      body: commitBody,
    });

    try {
      await request(`${repoBase}/git/refs/heads/${refPath}`, {
        method: 'PATCH',
        body: { sha: newCommit.sha, force: false },
      });
    } catch (error) {
      if (error instanceof GitHubError && (error.status === 409 || error.status === 422)) {
        throw new GitHubError('远端分支在保存期间出现了新的提交，请重试保存。', 409, 'CONFLICT');
      }
      throw error;
    }

    metaCache.fetchedAt = 0;
    return {
      sha: newCommit.sha,
      htmlUrl: newCommit.html_url || `https://github.com/${owner}/${repo}/commit/${newCommit.sha}`,
    };
  }

  function storeMeta({ site, manifest }) {
    if (site) metaCache.site = site;
    if (manifest) metaCache.manifest = manifest;
    metaCache.fetchedAt = Date.now();
  }

  function storePage(file, text) {
    pageCache.set(file, { text, fetchedAt: Date.now() });
  }

  function clearCaches() {
    metaCache.site = null;
    metaCache.manifest = null;
    metaCache.fetchedAt = 0;
    pageCache.clear();
  }

  return {
    loadMeta,
    getPageContent,
    getRevisionContent,
    listCommits,
    getCommit,
    commitFiles,
    storeMeta,
    storePage,
    clearCaches,
  };
}
