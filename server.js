/**
 * 羊毛监控看板 — server.js
 *
 * 轻量代理 + 静态托管。后端把请求转发到 Cloudflare Worker
 * 羊毛监控 API，避免浏览器直连跨域问题。
 *
 * 环境变量：
 *   WORKER_URL            Worker 地址，默认 https://wool-monitor.jrcrah5h.workers.dev
 *   PORT                  监听端口（orkestr 要求设 PORT=3000），默认 3000
 *   DASHBOARD_PASSWORD    设了则全部路由走 HTTP Basic Auth（用户名 admin）；
 *                         没设则 GET 开放、POST 管理操作返回 401
 *   TELEGRAM_BOT_TOKEN    可选，仅用于 /api/telegram-webhook 查询 webhook 状态，
 *                         绝不回传 token 本身
 */
const express = require('express');
const path = require('path');

const WORKER_URL = (process.env.WORKER_URL || 'https://wool-monitor.jrcrah5h.workers.dev').replace(/\/$/, '');
const PORT = parseInt(process.env.PORT || '3000', 10);
const DASHBOARD_PASSWORD = process.env.DASHBOARD_PASSWORD || '';
const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';

const app = express();
app.use(express.json({ limit: '64kb' }));

// ---------- 简单鉴权 ----------
function basicAuth(req, res, next) {
  if (!DASHBOARD_PASSWORD) return next();
  const header = req.headers.authorization || '';
  const expected = 'Basic ' + Buffer.from('admin:' + DASHBOARD_PASSWORD).toString('base64');
  if (header === expected) return next();
  res.set('WWW-Authenticate', 'Basic realm="wool-dashboard"');
  return res.status(401).json({ ok: false, error: '需要登录（用户名 admin）' });
}

// 未设密码时：GET 开放，POST 必须设密码才放行
function writeGuard(req, res, next) {
  if (DASHBOARD_PASSWORD) return basicAuth(req, res, next);
  return res.status(401).json({
    ok: false,
    error: '未设置 DASHBOARD_PASSWORD，管理操作已禁用。请在 orkestr 环境变量里设置后再试。',
  });
}
app.use((req, res, next) => (req.method === 'GET' ? basicAuth(req, res, next) : next()));

// ---------- 代理 Worker ----------
async function forward(req, res, workerPath, method = 'GET') {
  try {
    const r = await fetch(WORKER_URL + workerPath, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: method === 'GET' ? undefined : JSON.stringify(req.body || {}),
      signal: AbortSignal.timeout(20000),
    });
    const text = await r.text();
    res.status(r.status);
    try {
      res.json(JSON.parse(text));
    } catch {
      res.type('text/plain').send(text);
    }
  } catch (e) {
    res.status(502).json({ ok: false, error: 'Worker 不可达：' + e.message });
  }
}

app.get('/api/status', (req, res) => forward(req, res, '/status'));
app.get('/api/list', (req, res) => forward(req, res, '/list'));
app.post('/api/check', writeGuard, (req, res) => forward(req, res, '/check', 'POST'));
app.post('/api/test', writeGuard, (req, res) => forward(req, res, '/test', 'POST'));
app.post('/api/source/add', writeGuard, (req, res) => forward(req, res, '/source/add', 'POST'));
app.post('/api/source/remove', writeGuard, (req, res) => forward(req, res, '/source/remove', 'POST'));
app.post('/api/keyword/add', writeGuard, (req, res) => forward(req, res, '/keyword/add', 'POST'));
app.post('/api/keyword/remove', writeGuard, (req, res) => forward(req, res, '/keyword/remove', 'POST'));

// ---------- Telegram webhook 状态（可选，需 token；绝不返回 token） ----------
app.get('/api/telegram-webhook', async (req, res) => {
  if (!TELEGRAM_BOT_TOKEN) {
    return res.json({ configured: false });
  }
  try {
    const r = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getWebhookInfo`, {
      signal: AbortSignal.timeout(15000),
    });
    const j = await r.json();
    if (!j.ok) return res.status(502).json({ configured: true, ok: false, error: j.description || 'Telegram API 错误' });
    return res.json({
      configured: true,
      ok: true,
      url: j.result.url || '',
      pending_update_count: j.result.pending_update_count ?? 0,
      last_error_message: j.result.last_error_message || '',
    });
  } catch (e) {
    return res.status(502).json({ configured: true, ok: false, error: e.message });
  }
});

// ---------- 健康检查 + 静态页面 ----------
app.get('/health', (req, res) => res.json({ ok: true, worker: WORKER_URL }));
app.use(express.static(path.join(__dirname, 'public')));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

app.listen(PORT, () => {
  console.log(`wool-dashboard listening on :${PORT} (worker: ${WORKER_URL})`);
});
