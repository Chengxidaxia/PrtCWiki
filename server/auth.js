import crypto from 'node:crypto';

const SESSION_COOKIE = 'prtc_session';
const STATE_COOKIE = 'prtc_oauth_state';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const STATE_TTL_MS = 10 * 60 * 1000;
const HANDOFF_TTL_MS = 90 * 1000;

function base64UrlEncode(input) {
  return Buffer.from(input, 'utf8').toString('base64url');
}

function base64UrlDecode(input) {
  return Buffer.from(String(input), 'base64url').toString('utf8');
}

export function parseCookies(header) {
  const result = {};
  String(header || '')
    .split(';')
    .forEach((part) => {
      const eq = part.indexOf('=');
      if (eq === -1) return;
      const key = part.slice(0, eq).trim();
      if (!key) return;
      try {
        result[key] = decodeURIComponent(part.slice(eq + 1).trim());
      } catch {
        result[key] = part.slice(eq + 1).trim();
      }
    });
  return result;
}

function serializeCookie(name, value, { maxAge, path = '/', httpOnly = true, sameSite = 'Lax', secure = false } = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${path}`, `SameSite=${sameSite}`];
  if (httpOnly) parts.push('HttpOnly');
  if (secure) parts.push('Secure');
  if (typeof maxAge === 'number') parts.push(`Max-Age=${Math.floor(maxAge)}`);
  return parts.join('; ');
}

function withQuery(target, key, value) {
  const hashIndex = target.indexOf('#');
  const base = hashIndex === -1 ? target : target.slice(0, hashIndex);
  const hash = hashIndex === -1 ? '' : target.slice(hashIndex);
  const sep = base.includes('?') ? '&' : '?';
  return `${base}${sep}${encodeURIComponent(key)}=${encodeURIComponent(value)}${hash}`;
}

export function createAuth({
  clientId,
  clientSecret,
  sessionSecret,
  appBaseUrl,
  allowedLogins,
  oauthReturnOrigins = [],
}) {
  const secureCookies = appBaseUrl.startsWith('https://');
  const callbackUrl = `${appBaseUrl}/api/auth/github/callback`;
  const allowlist = new Set((allowedLogins || []).map((login) => login.toLowerCase()));
  const allowedReturnOrigins = new Set(
    (oauthReturnOrigins || [])
      .map((origin) => {
        try {
          return new URL(origin).origin;
        } catch {
          return '';
        }
      })
      .filter(Boolean),
  );

  function normalizeReturnTo(input) {
    const value = String(input || '/');
    if (value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\')) return value;
    try {
      const parsed = new URL(value);
      if ((parsed.protocol === 'https:' || parsed.protocol === 'http:') && allowedReturnOrigins.has(parsed.origin)) {
        return parsed.toString();
      }
    } catch {
      // 非法 URL，回退到首页
    }
    return '/';
  }

  function sign(payload) {
    const body = base64UrlEncode(JSON.stringify(payload));
    const signature = crypto.createHmac('sha256', sessionSecret).update(body).digest('base64url');
    return `${body}.${signature}`;
  }

  function verify(token) {
    if (!token || typeof token !== 'string') return null;
    const dot = token.lastIndexOf('.');
    if (dot <= 0) return null;
    const body = token.slice(0, dot);
    const signature = token.slice(dot + 1);
    const expected = crypto.createHmac('sha256', sessionSecret).update(body).digest('base64url');
    const sigBuffer = Buffer.from(signature);
    const expBuffer = Buffer.from(expected);
    if (sigBuffer.length !== expBuffer.length) return null;
    if (!crypto.timingSafeEqual(sigBuffer, expBuffer)) return null;
    try {
      return JSON.parse(base64UrlDecode(body));
    } catch {
      return null;
    }
  }

  function getSession(req) {
    const cookies = parseCookies(req.headers.cookie);
    const payload = verify(cookies[SESSION_COOKIE]);
    if (!payload) return null;
    if (payload.typ) return null;
    if (!payload.exp || payload.exp < Date.now()) return null;
    if (!payload.login) return null;
    return {
      id: payload.uid,
      login: payload.login,
      name: payload.name || payload.login,
      avatarUrl: payload.avatarUrl || '',
    };
  }

  function clearSessionCookie() {
    return serializeCookie(SESSION_COOKIE, '', { maxAge: 0, secure: secureCookies });
  }

  function clearStateCookie() {
    return serializeCookie(STATE_COOKIE, '', { maxAge: 0, path: '/api/auth', secure: secureCookies });
  }

  function beginOAuth(req, res, returnToRaw) {
    const returnTo = normalizeReturnTo(returnToRaw);
    const nonce = crypto.randomBytes(24).toString('hex');
    const state = sign({ nonce, returnTo, ts: Date.now() });
    const authorizeUrl = new URL('https://github.com/login/oauth/authorize');
    authorizeUrl.searchParams.set('client_id', clientId);
    authorizeUrl.searchParams.set('redirect_uri', callbackUrl);
    authorizeUrl.searchParams.set('scope', 'read:user');
    authorizeUrl.searchParams.set('state', state);

    res.writeHead(302, {
      Location: authorizeUrl.toString(),
      'Set-Cookie': serializeCookie(STATE_COOKIE, nonce, {
        maxAge: STATE_TTL_MS / 1000,
        path: '/api/auth',
        secure: secureCookies,
      }),
      'Cache-Control': 'no-store',
    });
    res.end();
  }

  async function handleCallback(req, res, requestUrl) {
    const params = requestUrl.searchParams;
    const stateToken = params.get('state') || '';
    const code = params.get('code') || '';
    const payload = verify(stateToken);
    const cookies = parseCookies(req.headers.cookie);
    const expectedNonce = cookies[STATE_COOKIE] || '';

    const redirectError = (reason) => {
      const target = payload?.returnTo ? normalizeReturnTo(payload.returnTo) : '/';
      res.writeHead(302, {
        Location: withQuery(target, 'auth_error', reason),
        'Set-Cookie': clearStateCookie(),
        'Cache-Control': 'no-store',
      });
      res.end();
    };

    if (!payload || !payload.nonce || !payload.ts || Date.now() - payload.ts > STATE_TTL_MS) {
      return redirectError('state_mismatch');
    }
    if (!expectedNonce || expectedNonce !== payload.nonce) {
      return redirectError('state_mismatch');
    }
    if (params.get('error') || !code) {
      return redirectError(params.get('error') || 'missing_code');
    }

    let profile = null;
    try {
      const tokenResponse = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'User-Agent': 'PrtCWiki',
        },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          redirect_uri: callbackUrl,
        }),
        signal: AbortSignal.timeout(15000),
      });
      const tokenPayload = await tokenResponse.json();
      const accessToken = tokenPayload?.access_token;
      if (!accessToken) {
        return redirectError('token_exchange_failed');
      }

      const userResponse = await fetch('https://api.github.com/user', {
        headers: {
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          'User-Agent': 'PrtCWiki',
          Authorization: `Bearer ${accessToken}`,
        },
        signal: AbortSignal.timeout(15000),
      });
      if (!userResponse.ok) {
        return redirectError('user_fetch_failed');
      }
      const userPayload = await userResponse.json();
      if (!userPayload?.login || !userPayload?.id) {
        return redirectError('user_fetch_failed');
      }
      profile = {
        id: userPayload.id,
        login: userPayload.login,
        name: userPayload.name || userPayload.login,
        avatarUrl: userPayload.avatar_url || '',
      };
      // OAuth access token 仅用于读取用户资料，不落盘、不写入会话、不返回前端
    } catch {
      return redirectError('oauth_request_failed');
    }

    if (allowlist.size > 0 && !allowlist.has(profile.login.toLowerCase())) {
      return redirectError('not_allowed');
    }

    const target = normalizeReturnTo(payload.returnTo || '/');

    // 跨站登录交接：把短期有效的一次性凭证交给受信任的兄弟站点，由对方换取自己的会话 Cookie
    if (/^https?:\/\//i.test(target)) {
      const handoff = sign({
        typ: 'handoff',
        uid: profile.id,
        login: profile.login,
        name: profile.name,
        avatarUrl: profile.avatarUrl,
        exp: Date.now() + HANDOFF_TTL_MS,
      });
      res.writeHead(302, {
        Location: withQuery(target, 'auth_handoff', handoff),
        'Set-Cookie': clearStateCookie(),
        'Cache-Control': 'no-store',
      });
      res.end();
      return;
    }

    const session = sign({
      uid: profile.id,
      login: profile.login,
      name: profile.name,
      avatarUrl: profile.avatarUrl,
      exp: Date.now() + SESSION_TTL_MS,
    });
    res.writeHead(302, {
      Location: target,
      'Set-Cookie': [clearStateCookie(), serializeCookie(SESSION_COOKIE, session, {
        maxAge: SESSION_TTL_MS / 1000,
        secure: secureCookies,
      })],
      'Cache-Control': 'no-store',
    });
    res.end();
  }

  function handleHandoff(req, res, requestUrl) {
    const token = requestUrl.searchParams.get('auth_handoff') || '';
    const payload = verify(token);
    const valid = payload && payload.typ === 'handoff' && payload.exp && payload.exp > Date.now() && payload.login;
    if (!valid) {
      res.writeHead(302, {
        Location: withQuery('/', 'auth_error', 'handoff_invalid'),
        'Cache-Control': 'no-store',
      });
      res.end();
      return;
    }

    const session = sign({
      uid: payload.uid,
      login: payload.login,
      name: payload.name,
      avatarUrl: payload.avatarUrl,
      exp: Date.now() + SESSION_TTL_MS,
    });
    res.writeHead(302, {
      Location: '/',
      'Set-Cookie': serializeCookie(SESSION_COOKIE, session, {
        maxAge: SESSION_TTL_MS / 1000,
        secure: secureCookies,
      }),
      'Cache-Control': 'no-store',
    });
    res.end();
  }

  function logout(res) {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Set-Cookie': clearSessionCookie(),
      'Cache-Control': 'no-store',
    });
    res.end(JSON.stringify({ ok: true }));
  }

  return { getSession, beginOAuth, handleCallback, handleHandoff, logout };
}
