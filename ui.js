// 共用元件與小工具
import { html, createContext, useContext, useState, useRef, useEffect } from './vendor/htm-preact.js';
import { api, isDemo, todayLocal, stateVersion } from './api.js';

export const C = window.TentCore;
export const GROUPS = C.GROUPS;
export const today = todayLocal;
export const money = C.money;

export const AppCtx = createContext(null);
export const useApp = () => useContext(AppCtx);

export const GROUP_COLOR = {
  太陽: '#c25e22', 豆豆: '#5b7f3c', 宗洋: '#2e7d8c', 阿淵: '#5b5ea6',
  屎豐: '#8a6d2f', Gary: '#1c4633', 廣平: '#a34a6e', Charles: '#44546a',
};
export const STATUS_STYLE = {
  reserved: { bg: '#e2ecdd', fg: '#1c4633', dot: '#2f7a4d' },
  picked_up: { bg: '#e0eff2', fg: '#1f5a66', dot: '#2e7d8c' },
  in_use: { bg: '#dcebf7', fg: '#24507e', dot: '#3570b8' },
  pending_dry: { bg: '#fbeadd', fg: '#8f4413', dot: '#c25e22' },
  pending_repair: { bg: '#f9e4e0', fg: '#8c2b20', dot: '#b23a2e' },
  returned: { bg: '#e8e4d8', fg: '#5f6d62', dot: '#8a948a' },
  cancelled: { bg: '#e8e4d8', fg: '#7c857c', dot: '#a8aea8' },
};

// ---------- 格式 ----------

export function fmtDate(iso) {
  if (!iso) return '—';
  const [y = '', m = '', d = ''] = iso.split('-');
  return `${y}/${Number(m)}/${Number(d)}`;
}
export function fmtRange(a, b) { return a === b ? fmtDate(a) : `${fmtDate(a)} – ${fmtDate(b)}`; }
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

const ICONS = {
  tent: html`<path d="M12 4 21.5 20h-19Z" /><path d="M12 11.5 16 20H8Z" />`,
  home: html`<path d="m3.5 11 8.5-7.5L20.5 11" /><path d="M5.5 9.5V20h13V9.5" /><path d="M10 20v-5h4v5" />`,
  alert: html`<path d="M12 3.5 22 20H2Z" /><path d="M12 10v4.5" /><path d="M12 17.8h.01" />`,
  history: html`<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.2" /><path d="M3.5 4v5h5" /><path d="M12 8v4.2l3 1.8" />`,
  book: html`<path d="M5 3.5h13.5v17H5Z" /><path d="M9 3.5v17" /><path d="M12.5 8h3.5M12.5 12h3.5" />`,
  sliders: html`<path d="M4 7h9M17.5 7H20M4 17h3.5M12 17h8" /><circle cx="15" cy="7" r="2.2" /><circle cx="9.5" cy="17" r="2.2" />`,
  plus: html`<path d="M12 5v14M5 12h14" />`,
  calendar: html`<rect x="3.5" y="5" width="17" height="16" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" />`,
  camera: html`<path d="M4 8h3l2-2.5h6L17 8h3v11H4Z" /><circle cx="12" cy="13.5" r="3.2" />`,
  check: html`<path d="m4.5 12.5 5 5 10-11" />`,
  chevron: html`<path d="m9 5 7 7-7 7" />`,
  search: html`<circle cx="11" cy="11" r="7" /><path d="m20.5 20.5-4.6-4.6" />`,
  clock: html`<circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" />`,
  users: html`<circle cx="9" cy="8.5" r="3.5" /><path d="M3 20c.8-3.2 3-5 6-5s5.2 1.8 6 5" /><path d="M16 5.6a3.5 3.5 0 0 1 0 5.9M18.5 15.4c1.4.7 2.3 2.2 2.7 4.6" />`,
  pin: html`<path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11Z" /><circle cx="12" cy="10" r="2.6" />`,
  box: html`<path d="m12 3 8.5 4.5v9L12 21l-8.5-4.5v-9Z" /><path d="M3.5 7.5 12 12l8.5-4.5M12 12v9" />`,
  shield: html`<path d="M12 3 5 5.5v5.7c0 4.6 3 7.7 7 9.3 4-1.6 7-4.7 7-9.3V5.5Z" /><path d="m9 11.8 2.2 2.2L15.5 9.5" />`,
  upload: html`<path d="M12 16V4.5M7.5 9 12 4.5 16.5 9" /><path d="M4 20h16" />`,
  download: html`<path d="M12 4.5V16M7.5 11.5 12 16l4.5-4.5" /><path d="M4 20h16" />`,
  wrench: html`<path d="M14.5 6.5a4.2 4.2 0 0 1 5.6-4L17.5 5l1.6 2.8 3-.6a4.2 4.2 0 0 1-5.4 4.6L8 20.5a2.1 2.1 0 0 1-3-3l8.7-8.7a4.2 4.2 0 0 1 .8-2.3Z" />`,
  droplet: html`<path d="M12 3.5s6.5 7 6.5 11.5a6.5 6.5 0 1 1-13 0C5.5 10.5 12 3.5 12 3.5Z" />`,
  refresh: html`<path d="M20 12a8 8 0 1 1-2.6-5.9" /><path d="M20.5 4v5h-5" />`,
  share: html`<path d="M12 15V3.5M8 7.5l4-4 4 4" /><path d="M6 11.5H5v9h14v-9h-1" />`,
  phone: html`<rect x="6.5" y="2.5" width="11" height="19" rx="2.6" /><path d="M10.5 18.5h3" />`,
};
export function Icon({ name, cls = '' }) {
  return html`<svg class=${`icon ${cls}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
}
export function TentArt({ cls = 'art' }) {
  return html`<svg class=${cls} viewBox="0 0 160 110" fill="none" stroke="currentColor" stroke-width="2.4"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <circle cx="128" cy="24" r="11" /><path d="M6 92 44 44l18 24 14-16 30 40" opacity="0.55" />
    <path d="M52 92 88 34l36 58Z" /><path d="M88 58l14 34H74Z" /><path d="M88 34v-8M20 92h128" />
    <path d="M30 92v-16M24 84l6-8 6 8M140 92V78M134.5 84.5 140 77l5.5 7.5" opacity="0.7" /></svg>`;
}
export function Contour() {
  return html`<svg class="contour" preserveAspectRatio="none" viewBox="0 0 600 260" aria-hidden="true">
    <g fill="none" stroke="currentColor" stroke-width="1.4">
      <path d="M-20 210C90 150 150 235 260 180S470 90 620 150" /><path d="M-20 175C90 115 160 200 270 145S470 55 620 115" />
      <path d="M-20 140C100 80 170 165 285 110S470 20 620 80" /><path d="M-20 245C90 190 150 265 260 215S470 130 620 185" />
      <path d="M-20 105C110 45 180 130 300 75S480 -15 620 45" />
      <circle cx="505" cy="58" r="26" /><circle cx="505" cy="58" r="48" /><circle cx="505" cy="58" r="72" />
    </g></svg>`;
}

// ---------- 小元件 ----------

export function Avatar({ group, size = '' }) {
  return html`<span class=${`avatar ${size}`} style=${{ backgroundColor: GROUP_COLOR[group] || '#5f6d62' }} aria-hidden="true">
    ${((group || '?').trim()[0] || '?').toUpperCase()}</span>`;
}
export function StatusPill({ status }) {
  const s = STATUS_STYLE[status] || STATUS_STYLE.returned;
  return html`<span class="pill" style=${{ backgroundColor: s.bg, color: s.fg }}>
    <span class="dot" style=${{ backgroundColor: s.dot }}></span>${C.STATUS_LABEL[status]}</span>`;
}
export function Field({ label, hint, children }) {
  return html`<label class="field"><span class="label">${label}</span>${children}${hint ? html`<span class="hint">${hint}</span>` : null}</label>`;
}
export function PageHead({ icon, title, desc, children }) {
  return html`<div class="page-head">
    <span class="ph-icon"><${Icon} name=${icon} cls="lg" /></span>
    <div class="grow"><h2>${title}</h2>${desc ? html`<p class="dim small">${desc}</p>` : null}</div>
    ${children}
  </div>`;
}
export function StepHead({ n, title, desc }) {
  return html`<div class="step-head"><span class="step-n">${n}</span>
    <div><h3>${title}</h3>${desc ? html`<p class="dim small">${desc}</p>` : null}</div></div>`;
}
export function Empty({ title, desc, actionLabel, onAction }) {
  return html`<div class="empty"><${TentArt} /><b>${title}</b><p class="small">${desc}</p>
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
      <button type="button" class="btn sm" onClick=${onCancel}>取消</button>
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
