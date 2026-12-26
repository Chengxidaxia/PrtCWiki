import { createApiHandler } from '../server/app.js';
import { loadConfig } from '../server/config.js';

let handlerPromise = null;

function getHandler() {
  if (!handlerPromise) {
    handlerPromise = Promise.resolve().then(() => createApiHandler(loadConfig()));
  }
  return handlerPromise;
}

function getPathname(req) {
  try {
    return new URL(req.url || '/', 'http://localhost').pathname;
  } catch {
    return '';
  }
}

export default async function handler(req, res) {
  // 平台 rewrite 后若原始路径丢失，尝试从代理头还原
  if (!getPathname(req).startsWith('/api/')) {
    const original =
      req.headers['x-forwarded-uri'] || req.headers['x-original-url'] || req.headers['x-vercel-original-path'];
    if (typeof original === 'string' && original.startsWith('/api/')) {
      req.url = original;
    }
  }

  let apiHandler;
  try {
    apiHandler = await getHandler();
  } catch (error) {
    console.error('[PrtCWiki] 初始化失败:', error?.message || error);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(
      JSON.stringify({
        error: {
          code: 'SERVER_CONFIG_ERROR',
          message: '服务端环境变量配置不完整，请检查部署平台的环境变量设置。',
        },
      }),
    );
    return;
  }

  await apiHandler(req, res);
}
