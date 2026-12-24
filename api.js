// 資料存取層：有設定 apiUrl 就連 Google Apps Script，沒有就用瀏覽器內的示範資料。
const Core = window.TentCore;
const cfg = window.TENT_CONFIG || {};

export const isDemo = !cfg.apiUrl;

// 寫入動作的回應會附上最新的整份資料；收到就直接交給畫面，省掉再問一次伺服器的時間
let stateListener = null;
let stateSeq = 0;
export function onState(fn) { stateListener = fn; }
export function stateVersion() { return stateSeq; }
function pushState(next) {
  stateSeq += 1;
  if (stateListener) stateListener(next);
}

// ---------- 示範模式（資料只存在這台裝置的瀏覽器） ----------

const IDB_NAME = 'tent-demo';
const IDB_STORE = 'kv';

function openIdb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function idbGet(key) {
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(IDB_STORE).objectStore(IDB_STORE).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function idbSet(key, value) {
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

let demoDb = null;

function seedDemo() {
  const db = Core.emptyDb();
  db.audit = [];
  const seed = window.TENT_DEMO_SEED;
  if (seed) {
    db.settings = seed.settings || db.settings;
    db.records = seed.records || [];
    db.audit = seed.audit || [];
    db.seq.record = Math.max(0, ...db.records.map((r) => r.id));
    db.seq.audit = Math.max(0, ...db.audit.map((a) => a.id));
  }
  return JSON.parse(JSON.stringify(db));
}

async function loadDemo() {
  if (demoDb) return demoDb;
  let saved = null;
  try { saved = await idbGet('db'); } catch { /* 無痕模式等情況下 IndexedDB 可能不可用 */ }
  demoDb = saved || seedDemo();
  return demoDb;
}

async function demoCall(action, args) {
  const db = await loadDemo();
  const ctx = {
    now: () => new Date().toISOString(),
    today: todayLocal,
    appendAudit: (entry) => db.audit.push(entry),
    readAudit: () => db.audit.slice(),
    savePhoto: (p) => ({ fileId: '', url: `data:${p.mimeType};base64,${p.base64}` }),
    deletePhoto: () => {},
    readPhoto: (p) => ({ dataBase64: p.url.split(',')[1] || '', mimeType: p.mimeType }),
  };
  await new Promise((r) => setTimeout(r, 180));
  const result = Core.handle(action, JSON.parse(JSON.stringify(args || {})), db, ctx);
  if (!Core.READ_ONLY[action]) {
    delete db._dirty;
    try { await idbSet('db', db); } catch { /* 存不進去就只留在記憶體 */ }
  }
  if (!Core.READ_ONLY[action]) pushState(JSON.parse(JSON.stringify(Core.handle('getState', {}, db, ctx))));
  return JSON.parse(JSON.stringify(result));
}

export async function resetDemo() {
  demoDb = seedDemo();
  try { await idbSet('db', demoDb); } catch { /* 略 */ }
}

// ---------- 正式模式（Google Apps Script） ----------

async function remoteCall(action, args) {
  let res;
  try {
    // 用 text/plain 送出才不會觸發 Apps Script 不支援的 CORS 預檢請求
    res = await fetch(cfg.apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, args: args || {} }),
    });
  } catch {
    throw new Error('連不上伺服器，請檢查網路後再試');
  }
  if (!res.ok) throw new Error(`伺服器忙線中（${res.status}），請稍後再試`);
  let body;
  try { body = await res.json(); } catch { throw new Error('伺服器回應格式不正確，請確認後端的部署設定'); }
  if (body && body.error) throw new Error(body.error);
  if (body && body.state) pushState(body.state);
  return body.data;
}

export const api = new Proxy({}, {
  get: (_, action) => (args) => (isDemo ? demoCall(action, args) : remoteCall(action, args)),
});

// ---------- 共用工具 ----------

export function todayLocal() {
  const t = new Date();
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

// 上傳前先把照片縮到長邊 1600px 的 JPEG，手機拍的大圖才不會傳很久
export async function fileToUpload(file) {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
    if (!blob) throw new Error('encode failed');
    return { dataBase64: await blobToBase64(blob), mimeType: 'image/jpeg' };
  } catch {
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
      throw new Error(`「${file.name}」格式無法上傳，請改用 JPG 或 PNG 照片`);
    }
    return { dataBase64: await blobToBase64(file), mimeType: file.type };
  }
}

// onDone 在每張傳成功後呼叫，讓畫面把它移出待傳清單；中途失敗再按一次，就只會補傳剩下的
export async function uploadPhotos(actorGroup, ownerType, ownerId, pending, onProgress, onDone) {
  let done = 0;
  for (const item of pending) {
    if (onProgress) onProgress(done + 1, pending.length);
    const { dataBase64, mimeType } = await fileToUpload(item.file);
    await api.uploadPhoto({ actorGroup, ownerType, ownerId, category: item.category, dataBase64, mimeType });
    done += 1;
    if (onDone) onDone(item);
  }
}
