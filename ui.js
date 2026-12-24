// 共用元件與小工具
import { html, createContext, useContext, useState, useRef, useEffect } from './vendor/htm-preact.js';
import { api, isDemo, todayLocal, stateVersion } from './api.js';
import { ICONS } from './icons.js';

export const C = window.TentCore;
export const GROUPS = C.GROUPS;
export const today = todayLocal;
export const money = C.money;

export const AppCtx = createContext(null);
export const useApp = () => useContext(AppCtx);

// 八組的識別色：放白字都有足夠對比，月曆上相鄰也分得開
export const GROUP_COLOR = {
  太陽: '#b4562c', 豆豆: '#5f7a34', 宗洋: '#2c7889', 阿淵: '#6a62b4',
  屎豐: '#8a6a2a', Gary: '#2d7a5c', 廣平: '#a84a77', Charles: '#58738f',
};

// ---------- 格式 ----------

export function fmtDate(iso) {
  if (!iso) return '—';
  const [y = '', m = '', d = ''] = iso.split('-');
  return `${y}/${Number(m)}/${Number(d)}`;
}
// 今年的日期省略年份；結束日跟開始日同年也不重複寫，手機上才放得進一行
export function fmtRange(a, b) {
  const y = (iso) => iso.slice(0, 4);
  const short = (iso) => fmtDate(iso).slice(5);
  const from = y(a) === y(today()) ? short(a) : fmtDate(a);
  return a === b ? from : `${from} – ${y(b) === y(a) ? short(b) : fmtDate(b)}`;
}
export function weekday(iso) { return '日一二三四五六'[new Date(`${iso}T00:00:00`).getDay()] || ''; }
export function fmtTime(iso) {
  return new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei', year: 'numeric', month: 'numeric', day: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(iso));
}
export function daysUntil(iso) {
  return Math.round((new Date(`${iso}T00:00:00`) - new Date(`${today()}T00:00:00`)) / 86400000);
}
export function go(path) { location.hash = path; }
export function back(fallback) {
  if (history.length > 1) history.back(); else go(fallback || '/');
}

// ---------- 圖示 ----------

export function Icon({ name, cls = '', fill }) {
  const [line, solid] = ICONS[name];
  return html`<svg class=${`icon ${cls}`} viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d=${fill && solid ? solid : line} /></svg>`;
}

// ---------- 小元件 ----------

export function Avatar({ group, size = '' }) {
  return html`<span class=${`avatar ${size}`} style=${{ backgroundColor: GROUP_COLOR[group] || '#5f6d62' }} aria-hidden="true">
    ${((group || '?').trim()[0] || '?').toUpperCase()}</span>`;
}
export function StatusPill({ status }) {
  return html`<span class=${`pill st-${status}`}><span class="dot"></span>${C.STATUS_LABEL[status]}</span>`;
}
export function Field({ label, hint, children }) {
  return html`<label class="field"><span class="label">${label}</span>${children}${hint ? html`<span class="hint">${hint}</span>` : null}</label>`;
}
export function PageHead({ title, desc, children }) {
  return html`<div class="page-head">
    <div class="grow"><h1>${title}</h1>${desc ? html`<p class="dim">${desc}</p>` : null}</div>
    ${children}
  </div>`;
}
export function StepHead({ title, desc }) {
  return html`<div class="step-head"><h2>${title}</h2>${desc ? html`<p class="dim small">${desc}</p>` : null}</div>`;
}
export const TentArt = () => html`<span class="art"><${Icon} name="tent" /></span>`;
export function Empty({ title, desc, actionLabel, onAction }) {
  return html`<div class="empty"><${TentArt} /><b>${title}</b><p>${desc}</p>
    ${actionLabel ? html`<button type="button" class="btn primary sm" onClick=${onAction}><${Icon} name="plus" cls="sm" />${actionLabel}</button>` : null}
  </div>`;
}
export function GroupChips({ selected, onToggle, exclude, single }) {
  return html`<div class="chips" role=${single ? 'radiogroup' : 'group'}>
    ${GROUPS.filter((g) => g !== exclude).map((g) => {
      const on = single ? selected === g : selected.includes(g);
      return html`<button type="button" key=${g} class="chip" role=${single ? 'radio' : undefined}
        aria-checked=${single ? String(on) : undefined} aria-pressed=${single ? undefined : String(on)} onClick=${() => onToggle(g)}>
        <${Avatar} group=${g} size="sm" />${g}${on && !single ? html`<${Icon} name="check" cls="sm" />` : null}
      </button>`;
    })}
  </div>`;
}
export function GroupSelect({ label, value, onChange, blank }) {
  return html`<select class="input" aria-label=${label} value=${value} onChange=${(e) => onChange(e.target.value)}>
    ${blank != null ? html`<option value="">${blank}</option>` : null}
    ${GROUPS.map((g) => html`<option key=${g} value=${g}>${g}</option>`)}
  </select>`;
}
export function ConfirmBar({ message, confirmLabel, onConfirm, onCancel, busy, danger }) {
  return html`<div class=${`alert ${danger ? 'danger' : ''}`} role="alert">
    <b><${Icon} name="alert" cls="sm" />${message}</b>
    <div class="row wrap" style="margin-top:10px">
      <button type="button" class=${`btn sm ${danger ? 'danger solid' : 'warn'}`} disabled=${busy} onClick=${onConfirm}>${busy ? '處理中…' : confirmLabel}</button>
      <button type="button" class="btn sm" disabled=${busy} onClick=${onCancel}>先不要</button>
    </div>
  </div>`;
}

// ---------- 月曆（首頁與預約表單共用） ----------

const isoOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const addDays = (iso, n) => { const d = new Date(`${iso}T00:00:00`); d.setDate(d.getDate() + n); return isoOf(d); };

// 同一筆預約跨日畫成一條連續的色條；重疊的預約往下排，最多顯示兩條
function assignLanes(records) {
  const ends = [];
  const lanes = new Map();
  [...records].sort((a, b) => a.startDate.localeCompare(b.startDate) || a.id - b.id).forEach((r) => {
    let lane = ends.findIndex((end) => end < r.startDate);
    if (lane < 0) lane = ends.length;
    ends[lane] = r.endDate;
    lanes.set(r.id, lane);
  });
  return lanes;
}

export function MonthGrid({ records, start, end, onPick, initial }) {
  const now = today();
  const [ym, setYm] = useState((initial || now).slice(0, 7));
  const [year, month] = ym.split('-').map(Number);
  const live = records.filter((r) => r.status !== 'cancelled');
  const lanes = assignLanes(live);
  const lead = new Date(year, month - 1, 1).getDay();
  const weeks = Math.ceil((lead + new Date(year, month, 0).getDate()) / 7);
  const cells = Array.from({ length: weeks * 7 }, (_, i) => {
    const d = new Date(year, month - 1, 1 - lead + i);
    return { iso: isoOf(d), day: d.getDate(), dow: i % 7, out: d.getMonth() !== month - 1 };
  });
  const shift = (n) => setYm(isoOf(new Date(year, month - 1 + n, 1)).slice(0, 7));
  return html`<div class="cal">
    <div class="cal-head">
      <h2 aria-live="polite">${year} 年 ${month} 月</h2>
      <div class="cal-nav">
        ${ym !== now.slice(0, 7) ? html`<button type="button" class="today" onClick=${() => setYm(now.slice(0, 7))}>回本月</button>` : null}
        <button type="button" class="prev" aria-label="上個月" onClick=${() => shift(-1)}><${Icon} name="chevron" /></button>
        <button type="button" aria-label="下個月" onClick=${() => shift(1)}><${Icon} name="chevron" /></button>
      </div>
    </div>
    <div class="cal-grid">
      ${'日一二三四五六'.split('').map((w) => html`<span class="cal-dow" key=${w} aria-hidden="true">${w}</span>`)}
      ${cells.map((c) => {
        const recs = live.filter((r) => r.startDate <= c.iso && c.iso <= r.endDate);
        const inRange = start && c.iso >= start && c.iso <= (end || start);
        const cls = ['cal-day', c.out && 'out', c.iso === now && 'today', c.iso < now && 'past', inRange && 'in',
          c.iso === start && 'from', c.iso === (end || start) && 'to'].filter(Boolean).join(' ');
        return html`<button type="button" key=${c.iso} class=${cls} aria-pressed=${String(Boolean(inRange))}
          aria-label=${`${fmtDate(c.iso)} 週${weekday(c.iso)}，${recs.length ? `${recs.map((r) => r.groupName).join('、')} 已預約` : '沒有人預約'}`}
          onClick=${() => onPick(c.iso)}>
          <span class="num">${c.day}</span>
          <span class="lanes">${recs.filter((r) => lanes.get(r.id) < 2).map((r) => {
            const first = r.startDate === c.iso || c.dow === 0;
            return html`<i key=${r.id} class=${`${r.startDate === c.iso ? 'a' : ''} ${r.endDate === c.iso ? 'z' : ''}`}
              style=${{ backgroundColor: GROUP_COLOR[r.groupName], gridRow: lanes.get(r.id) + 1 }}>${first ? r.groupName[0] : ''}</i>`;
          })}</span>
        </button>`;
      })}
    </div>
  </div>`;
}

// ---------- 照片 ----------

function PhotoImg({ photo, alt }) {
  const [src, setSrc] = useState(photo.url);
  const tried = useRef(false);
  useEffect(() => { setSrc(photo.url); tried.current = false; }, [photo.url]);
  // 雲端硬碟的縮圖網址偶爾載不到，這時改由後端直接讀檔
  const onError = () => {
    if (tried.current || isDemo) return;
    tried.current = true;
    api.getPhoto({ id: photo.id }).then((r) => setSrc(`data:${r.mimeType};base64,${r.dataBase64}`)).catch(() => {});
  };
  return html`<img src=${src} alt=${alt} loading="lazy" referrerpolicy="no-referrer" onError=${onError} />`;
}

export function PhotoGrid({ photos, onDelete }) {
  const [open, setOpen] = useState(null);
  if (!photos.length) return null;
  const label = (p) => C.PHOTO_LABEL[p.category] || p.category;
  return html`
    <div class="photos">
      ${photos.map((p) => html`<div class="photo" key=${p.id}>
        <button type="button" class="open" aria-label=${`放大查看照片：${label(p)}`} onClick=${() => setOpen(p)}>
          <${PhotoImg} photo=${p} alt=${label(p)} /></button>
        <span class="cap">${label(p)}</span>
        ${onDelete ? html`<button type="button" class="x" aria-label="刪除這張照片" onClick=${() => onDelete(p)}>×</button>` : null}
      </div>`)}
    </div>
    ${open ? html`<div class="lightbox" role="dialog" aria-label="照片放大檢視" onClick=${() => setOpen(null)}>
      <div class="bar"><span>${label(open)}</span><button type="button" aria-label="關閉照片檢視">×</button></div>
      <${PhotoImg} photo=${open} alt=${label(open)} />
    </div>` : null}`;
}

export function PhotoPicker({ pending, setPending, categories, required }) {
  const inputs = useRef({});
  const add = (category) => (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setPending([...pending, ...files.map((file) => ({
      key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, file, category, previewUrl: URL.createObjectURL(file),
    }))]);
    e.target.value = '';
  };
  return html`<div class="stack tight">
    ${categories.map((cat) => {
      const mine = pending.filter((p) => p.category === cat);
      return html`<div class="picker" key=${cat}>
        <div class="picker-head">
          <span class="name"><${Icon} name="camera" cls="sm" />${C.PHOTO_LABEL[cat]}
            ${mine.length ? html`<span class="tag ok">已選 ${mine.length} 張</span>`
              : required ? html`<span class="tag warn">必拍</span>` : null}</span>
          <button type="button" class="btn sm" onClick=${() => inputs.current[cat] && inputs.current[cat].click()}>
            <${Icon} name="plus" cls="sm" />加照片</button>
          <input type="file" accept="image/*" multiple class="sr" aria-label=${`上傳照片：${C.PHOTO_LABEL[cat]}`}
            ref=${(el) => { inputs.current[cat] = el; }} onChange=${add(cat)} />
        </div>
        ${mine.length ? html`<div class="photos">
          ${mine.map((p) => html`<div class="photo pending" key=${p.key}>
            <img src=${p.previewUrl} alt="待上傳照片預覽" />
            <button type="button" class="x" aria-label="移除這張待上傳照片" onClick=${() => setPending(pending.filter((x) => x.key !== p.key))}>×</button>
          </div>`)}
        </div>` : null}
      </div>`;
    })}
  </div>`;
}

// 送出動作的共用包裝：處理忙碌狀態、錯誤訊息與「還沒選組別」
export function useAction() {
  const app = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (fn, okMessage) => {
    setError('');
    if (!app.actor) { app.askActor(); setError('請先選擇你是哪一組，才能送出'); return false; }
    setBusy(true);
    try {
      const before = stateVersion();
      const result = await fn(app.actor);
      // 伺服器已經把最新資料跟著回應送回來的話，就不用再等一次重新載入
      if (stateVersion() === before) await app.refresh();
      if (okMessage) app.toast(okMessage);
      return result === undefined ? true : result;
    } catch (e) {
      setError(e instanceof Error ? e.message : '儲存失敗，請再試一次');
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
}
