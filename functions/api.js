// 後端中繼站：網頁只會看到 /api，真正的後端網址放在 Cloudflare 的加密變數 BACKEND_URL。
const ACTIONS = new Set([
  'getState', 'listAuditLogs', 'getPhoto',
  'createRecord', 'updateRecord', 'deleteRecord', 'setRecordStatus', 'saveHandover',
  'uploadPhoto', 'deletePhoto', 'createIncident', 'updateIncident', 'deleteIncident',
  'createCampsite', 'updateCampsite', 'deleteCampsite', 'saveSettings',
]);
const MAX_BYTES = 10 * 1024 * 1024; // 後端的照片上限是 9 MB，留一點餘裕

const reply = (status, body) => new Response(typeof body === 'string' ? body : JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json;charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
});

export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return reply(405, { error: '不支援的連線方式' });
  // 只收從這個網站送出的請求，別的網站不能拿來用
  if (request.headers.get('Origin') !== new URL(request.url).origin) return reply(403, { error: '不允許的來源' });
  if (!env.BACKEND_URL) return reply(503, { error: '後端還沒設定完成，請通知管理者' });
  if (Number(request.headers.get('Content-Length')) > MAX_BYTES) return reply(413, { error: '照片太大，請先縮小後再上傳' });

  const text = await request.text();
  if (text.length > MAX_BYTES) return reply(413, { error: '照片太大，請先縮小後再上傳' });
  let body;
  try { body = JSON.parse(text); } catch { return reply(400, { error: '資料格式不正確' }); }
  if (!body || !ACTIONS.has(body.action)) return reply(400, { error: '未知的動作' });

  try {
    const res = await fetch(env.BACKEND_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: body.action, args: body.args || {} }),
    });
    const out = await res.text();
    if (!res.ok) return reply(502, { error: '伺服器忙線中，請稍後再試' });
    JSON.parse(out); // Google 出錯時會回一整頁 HTML，不要原樣轉出去
    return reply(200, out);
  } catch {
    return reply(502, { error: '伺服器忙線中，請稍後再試' });
  }
}
