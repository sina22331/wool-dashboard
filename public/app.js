// 羊毛监控看板前端：只调本站 /api/*，不直连 Worker
const $ = (s) => document.querySelector(s);
let WORKER_URL = '';

function toast(msg, isErr) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast' + (isErr ? ' err' : '');
  setTimeout(() => { t.textContent = ''; }, 4000);
}

// 从 /status 的 data 字符串里解析数字，如 "监控源: 8 个"、"关键词: 24 正/31 反"、"历史: 13479 条"、"今日推送: 16 条"
function parseStatusText(text) {
  const pick = (re) => { const m = text.match(re); return m ? parseInt(m[1], 10) : null; };
  const kw = text.match(/关键词:\s*(\d+)\s*正\/(\d+)\s*反/);
  return {
    sources: pick(/监控源:\s*(\d+)/),
    kwPos: kw ? parseInt(kw[1], 10) : null,
    kwNeg: kw ? parseInt(kw[2], 10) : null,
    history: pick(/历史:\s*(\d+)/),
    today: pick(/今日推送:\s*(\d+)/),
  };
}

async function loadStatus() {
  try {
    const r = await fetch('/api/status');
    const j = await r.json();
    const p = parseStatusText(j.data || '');
    $('#cSources').textContent = p.sources ?? '—';
    $('#cKwPos').textContent = p.kwPos ?? '—';
    $('#cKwNeg').textContent = p.kwNeg ?? '—';
    $('#cHistory').textContent = p.history ?? '—';
    $('#cToday').textContent = p.today ?? '—';
    $('#updated').textContent = '更新于 ' + new Date().toLocaleString('zh-CN');
  } catch (e) {
    toast('状态加载失败：' + e.message, true);
  }
}

async function loadList() {
  try {
    const r = await fetch('/api/list');
    const j = await r.json();
    const sources = j.sources || [];
    const keywords = j.keywords || [];

    $('#sourceList').innerHTML = sources.length
      ? sources.map((s) => `<li><span><span class="name"></span><br><span class="url"></span></span><button class="danger" data-del-source="${encodeURIComponent(s.url)}">删除</button></li>`).join('')
      : '<li class="muted">暂无监控源</li>';
    // 用 textContent 填充，避免 URL/名称里的 HTML 被执行
    document.querySelectorAll('#sourceList li').forEach((li, i) => {
      if (!sources[i]) return;
      li.querySelector('.name').textContent = sources[i].name;
      li.querySelector('.url').textContent = sources[i].url;
    });
    // 数量兜底：/status 解析失败时用 /list 数组长度
    if ($('#cSources').textContent === '—') $('#cSources').textContent = sources.length;

    const pos = keywords.filter((k) => k.is_positive === 1).length;
    const neg = keywords.filter((k) => k.is_positive !== 1).length;
    $('#kwList').innerHTML = keywords.length
      ? keywords.map((k) => `<li><span><span class="kw"></span> <span class="tag ${k.is_positive === 1 ? 'pos' : 'neg'}">${k.is_positive === 1 ? '正向' : '反向'}</span></span><button class="danger" data-del-kw="${k.id}">删除</button></li>`).join('')
      : '<li class="muted">暂无关键词</li>';
    document.querySelectorAll('#kwList .kw').forEach((el, i) => { el.textContent = keywords[i].keyword; });
    if ($('#cKwPos').textContent === '—') $('#cKwPos').textContent = pos;
    if ($('#cKwNeg').textContent === '—') $('#cKwNeg').textContent = neg;
  } catch (e) {
    toast('列表加载失败：' + e.message, true);
  }
}

async function postApi(path, body, btn) {
  if (btn) btn.disabled = true;
  try {
    const r = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {}),
    });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) { toast('未授权：' + (j.error || '请先设置 DASHBOARD_PASSWORD'), true); return false; }
    if (!r.ok) { toast('失败：' + (j.error || j.message || r.status), true); return false; }
    toast('操作成功');
    return true;
  } catch (e) {
    toast('请求失败：' + e.message, true);
    return false;
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function loadTelegram() {
  try {
    const r = await fetch('/api/telegram-webhook');
    const j = await r.json();
    if (!j.configured) { $('#tgBox').hidden = true; return; }
    $('#tgBox').hidden = false;
    $('#tgInfo').textContent = j.ok
      ? `Webhook：${j.url || '（未设置）'}，待处理更新 ${j.pending_update_count} 条` + (j.last_error_message ? `，最近错误：${j.last_error_message}` : '')
      : '查询失败：' + (j.error || '未知错误');
  } catch { $('#tgBox').hidden = true; }
}

async function refreshAll() {
  await loadStatus();
  await loadList();
  await loadTelegram();
}

// 事件绑定
document.addEventListener('click', async (e) => {
  const delS = e.target.closest('[data-del-source]');
  if (delS) {
    if (!confirm('确定删除这个监控源？')) return;
    if (await postApi('/api/source/remove', { url: decodeURIComponent(delS.dataset.delSource) }, delS)) refreshAll();
    return;
  }
  const delK = e.target.closest('[data-del-kw]');
  if (delK) {
    if (!confirm('确定删除这个关键词？')) return;
    if (await postApi('/api/keyword/remove', { id: parseInt(delK.dataset.delKw, 10) }, delK)) refreshAll();
  }
});

$('#btnCheck').addEventListener('click', async (e) => {
  if (await postApi('/api/check', {}, e.currentTarget)) setTimeout(refreshAll, 3000);
});
$('#btnTest').addEventListener('click', async (e) => { await postApi('/api/test', {}, e.currentTarget); });
$('#btnRefresh').addEventListener('click', refreshAll);

$('#formSource').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const ok = await postApi('/api/source/add', { name: fd.get('name').trim(), url: fd.get('url').trim() }, e.target.querySelector('button'));
  if (ok) { e.target.reset(); refreshAll(); }
});
$('#formKw').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const ok = await postApi('/api/keyword/add', { keyword: fd.get('keyword').trim(), positive: fd.get('positive') === 'true' }, e.target.querySelector('button'));
  if (ok) { e.target.reset(); refreshAll(); }
});

// 启动 + 每 60 秒自动刷新
fetch('/health').then((r) => r.json()).then((j) => { WORKER_URL = j.worker || ''; $('#workerUrl').textContent = WORKER_URL; }).catch(() => {});
refreshAll();
setInterval(refreshAll, 60000);
