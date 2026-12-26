import { createAuth } from './auth.js';
import { createGitHubClient, GitHubError } from './github.js';
import { ApiError, createWikiService } from './wiki.js';

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function parseJsonText(raw) {
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new ApiError('请求内容不是有效的 JSON。', 400, 'INVALID_JSON');
  }
}

function readJsonBody(req, limit = 1024 * 1024) {
  // 部分平台（如 Vercel）会在调用处理函数前预先读取并解析请求体
  if (req.body !== undefined && req.readableEnded) {
    let raw = req.body;
    if (Buffer.isBuffer(raw)) raw = raw.toString('utf8');
    if (typeof raw === 'string') return Promise.resolve(parseJsonText(raw));
    return Promise.resolve(raw && typeof raw === 'object' ? raw : {});
  }

  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    req.on('data', (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > limit) {
        settled = true;
        reject(new ApiError('请求内容过大。', 413, 'BODY_TOO_LARGE'));
        req.resume();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      if (!chunks.length) {
        resolve({});
        return;
      }
      try {
        resolve(parseJsonText(Buffer.concat(chunks).toString('utf8')));
      } catch (error) {
        reject(error);
      }
    });
    req.on('error', () => {
      if (settled) return;
      settled = true;
      reject(new ApiError('读取请求内容失败。', 400, 'BAD_REQUEST'));
    });
  });
}

function decodeParam(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    throw new ApiError('请求路径编码不正确。', 400, 'INVALID_PATH');
  }
}

function mapGitHubError(error) {
  const code = error.code || '';
  if (code === 'GITHUB_NOT_FOUND') {
    return new ApiError('找不到 GitHub 仓库或其中的文件（404）。请确认数据仓库存在且令牌有访问权限。', 404, code);
  }
  if (code === 'GITHUB_UNAUTHORIZED') {
    return new ApiError('后端配置的 GitHub 令牌无效或已过期（401）。', 502, code);
  }
  if (code === 'GITHUB_FORBIDDEN') {
    return new ApiError('后端 GitHub 令牌权限不足或触发了频率限制（403）。', 502, code);
  }
  if (code === 'CONFLICT') {
    return new ApiError(error.message || '远端分支刚刚更新，请重试保存。', 409, code);
  }
  return new ApiError(error.message || '访问 GitHub API 失败。', 502, code || 'GITHUB_ERROR');
}

export function createApiHandler(config) {
  const {
    owner,
    repo,
    branch,
    dataPath,
    token,
    clientId,
    clientSecret,
    sessionSecret,
    appBaseUrl,
    authDelegateBase,
    allowedLogins,
    oauthReturnOrigins,
  } = config;

  const github = createGitHubClient({ token, owner, repo, branch, dataPath });
  const wiki = createWikiService(github, { dataPath });
  const auth = createAuth({
    clientId,
    clientSecret,
    sessionSecret,
    appBaseUrl,
    allowedLogins,
    oauthReturnOrigins,
  });

  function isSameOrigin(req) {
    const origin = req.headers.origin;
    if (!origin) return true;
    try {
      const originHost = new URL(origin).host;
      const requestHost = req.headers['x-forwarded-host'] || req.headers.host || '';
      if (originHost === requestHost) return true;
      return originHost === new URL(appBaseUrl).host;
    } catch {
      return false;
    }
  }

  async function handleApi(req, res, url) {
    const method = req.method || 'GET';
    const pathname = url.pathname;
    const sessionUser = auth.getSession(req);

    if (pathname === '/api/health' && method === 'GET') {
      sendJson(res, 200, { ok: true, name: 'PrtCWiki', time: new Date().toISOString() });
      return;
    }

    if (pathname === '/api/wiki/bootstrap' && method === 'GET') {
      const { site, manifest } = await wiki.getBootstrap();
      sendJson(res, 200, {
        site,
        manifest,
        user: sessionUser,
        repo: {
          owner,
          repo,
          branch,
          dataPath,
          fullName: `${owner}/${repo}`,
          url: `https://github.com/${owner}/${repo}`,
        },
      });
      return;
    }

    if (pathname === '/api/auth/session' && method === 'GET') {
      sendJson(res, 200, { user: sessionUser });
      return;
    }

    if (pathname === '/api/auth/github' && method === 'GET') {
      if (authDelegateBase) {
        // 委托主站完成 GitHub OAuth，授权成功后由主站回调本站 /api/auth/handoff 换取会话
        const handoffUrl = `${appBaseUrl}/api/auth/handoff`;
        res.writeHead(302, {
          Location: `${authDelegateBase}/api/auth/github?returnTo=${encodeURIComponent(handoffUrl)}`,
          'Cache-Control': 'no-store',
        });
        res.end();
        return;
      }
      auth.beginOAuth(req, res, url.searchParams.get('returnTo') || '/');
      return;
    }

    if (pathname === '/api/auth/handoff' && method === 'GET') {
      auth.handleHandoff(req, res, url);
      return;
    }

    if (pathname === '/api/auth/github/callback' && method === 'GET') {
      await auth.handleCallback(req, res, url);
      return;
    }

    if (pathname === '/api/auth/logout' && method === 'POST') {
      auth.logout(res);
      return;
    }

    if (pathname === '/api/recent-changes' && method === 'GET') {
      const limit = Number(url.searchParams.get('limit')) || 20;
      const { items } = await wiki.getRecentChanges(limit);
      sendJson(res, 200, { items });
      return;
    }

    if (pathname === '/api/search' && method === 'GET') {
      const result = await wiki.search(url.searchParams.get('q') || '');
      sendJson(res, 200, result);
      return;
    }

    if (pathname === '/api/pages' && method === 'POST') {
      if (!isSameOrigin(req)) throw new ApiError('请求来源不受信任。', 403, 'BAD_ORIGIN');
      if (!sessionUser) throw new ApiError('请先使用 GitHub 登录后再保存。', 401, 'UNAUTHENTICATED');
      const body = await readJsonBody(req);
      const result = await wiki.savePage({ ...body, mode: 'new' }, sessionUser);
      sendJson(res, 201, result);
      return;
    }

    const historyMatch = /^\/api\/pages\/([^/]+)\/history$/.exec(pathname);
    if (historyMatch && method === 'GET') {
      const slug = decodeParam(historyMatch[1]);
      const limit = Number(url.searchParams.get('limit')) || 50;
      const result = await wiki.getPageHistory(slug, limit);
      sendJson(res, 200, result);
      return;
    }

    const revisionMatch = /^\/api\/pages\/([^/]+)\/revisions\/([^/]+)$/.exec(pathname);
    if (revisionMatch && method === 'GET') {
      const slug = decodeParam(revisionMatch[1]);
      const sha = decodeParam(revisionMatch[2]);
      const result = await wiki.getRevision(slug, sha);
      sendJson(res, 200, result);
      return;
    }

    const pageMatch = /^\/api\/pages\/([^/]+)$/.exec(pathname);
    if (pageMatch) {
      const slug = decodeParam(pageMatch[1]);
      if (method === 'GET') {
        const result = await wiki.getPage(slug);
        sendJson(res, 200, result);
        return;
      }
      if (method === 'PUT') {
        if (!isSameOrigin(req)) throw new ApiError('请求来源不受信任。', 403, 'BAD_ORIGIN');
        if (!sessionUser) throw new ApiError('请先使用 GitHub 登录后再保存。', 401, 'UNAUTHENTICATED');
        const body = await readJsonBody(req);
        const result = await wiki.savePage({ ...body, mode: 'edit', slug }, sessionUser);
        sendJson(res, 200, result);
        return;
      }
    }

    throw new ApiError('接口不存在。', 404, 'NOT_FOUND');
  }

  return async function handleApiRequest(req, res) {
    let url;
    try {
      url = new URL(req.url || '/', 'http://localhost');
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }

    try {
      await handleApi(req, res, url);
    } catch (error) {
      if (res.headersSent) {
        res.end();
        return;
      }
      let failure = error;
      if (error instanceof GitHubError) failure = mapGitHubError(error);
      if (!(failure instanceof ApiError)) {
        console.error('[PrtCWiki] 未预期的错误:', error?.message || error);
        failure = new ApiError('服务器内部错误，请稍后重试。', 500, 'INTERNAL_ERROR');
      }
      sendJson(res, failure.status || 500, {
        error: { code: failure.code || 'ERROR', message: failure.message },
      });
    }
  };
}
