import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function loadLocalEnvFile() {
  const candidates = [
    process.env.PRTC_ENV_FILE,
    path.resolve(process.cwd(), '.env'),
    path.resolve(__dirname, '..', '.env'),
  ].filter(Boolean);
  for (const file of candidates) {
    let text;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq === -1) continue;
      const key = line.slice(0, eq).trim();
      let value = line.slice(eq + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (key && process.env[key] === undefined) process.env[key] = value;
    }
    return;
  }
}

export function loadConfig() {
  loadLocalEnvFile();

  const port = Number(process.env.PORT) || 8000;
  const host = '0.0.0.0';
  const owner = process.env.GITHUB_OWNER || 'Chengxidaxia';
  const repo = process.env.GITHUB_REPO || 'traewiki-data';
  const branch = process.env.GITHUB_BRANCH || 'main';
  const dataPath = process.env.GITHUB_DATA_PATH || 'data';
  const token = process.env.GITHUB_TOKEN || '';
  const clientId = process.env.GITHUB_CLIENT_ID || '';
  const clientSecret = process.env.GITHUB_CLIENT_SECRET || '';
  const sessionSecret = process.env.SESSION_SECRET || '';
  const appBaseUrl = (process.env.APP_BASE_URL || `http://localhost:${port}`).replace(/\/+$/, '');
  const authDelegateBase = (process.env.AUTH_DELEGATE_BASE || '').replace(/\/+$/, '');
  const allowedLogins = (process.env.ALLOWED_GITHUB_LOGINS || owner)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  const oauthReturnOrigins = (process.env.OAUTH_RETURN_ORIGINS || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  const required = {
    GITHUB_TOKEN: token,
    SESSION_SECRET: sessionSecret,
  };
  if (!authDelegateBase) {
    required.GITHUB_CLIENT_ID = clientId;
    required.GITHUB_CLIENT_SECRET = clientSecret;
  }
  const missing = Object.entries(required)
    .filter(([, value]) => !value)
    .map(([key]) => key);
  if (missing.length) {
    const error = new Error(`缺少必要的环境变量: ${missing.join(', ')}`);
    error.code = 'MISSING_ENV';
    throw error;
  }

  return {
    port,
    host,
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
  };
}
