/**
 * MV3 service worker: 处理“发送到 Workbench”的后台请求
 */

const DEFAULT_ENDPOINT = 'http://127.0.0.1:17890';
const DEFAULT_TOKEN = 'temu-workbench-local-token';

function normalizeEndpoint(endpoint) {
  return String(endpoint || DEFAULT_ENDPOINT).replace(/\/$/, '');
}

async function fetchWithTimeout(url, options, timeoutMs) {
  const ms = Number(timeoutMs);
  if (!Number.isFinite(ms) || ms <= 0) {
    return await fetch(url, options);
  }
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
  }
}

async function checkWorkbenchHealth(endpoint) {
  try {
    const resp = await fetchWithTimeout(`${endpoint}/health`, { cache: 'no-store' }, 8000);
    return resp.ok;
  } catch (e) {
    return false;
  }
}

async function importProductToWorkbench({ endpoint, token, payload }) {
  const resp = await fetchWithTimeout(`${endpoint}/api/import/product`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Workbench-Token': token || DEFAULT_TOKEN,
    },
    body: JSON.stringify(payload || {}),
  }, 15000);

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error || `HTTP ${resp.status}`);
  }
  return data || {};
}

async function handleWorkbenchImport(message) {
  const endpoint = normalizeEndpoint(message.endpoint);
  const token = String(message.token || DEFAULT_TOKEN);
  const payload = message.payload || {};

  const ok = await checkWorkbenchHealth(endpoint);
  if (!ok) {
    throw new Error('Workbench 本地服务未启动或端口不可达');
  }

  return await importProductToWorkbench({ endpoint, token, payload });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || message.type !== 'WORKBENCH_IMPORT_PRODUCT') return false;

  (async () => {
    try {
      const data = await handleWorkbenchImport(message);
      sendResponse?.({ ok: true, data });
    } catch (e) {
      const msg = e?.message || String(e);
      console.error('[TemuTools] WORKBENCH_IMPORT_PRODUCT failed:', msg);
      sendResponse?.({ ok: false, error: msg });
    }
  })();

  return true;
});
