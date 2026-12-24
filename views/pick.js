// 挑營地的彈出選單：預約和新增營地共用，資料來自口袋名單與觀光署名冊
import { html, useState, useEffect, useMemo, useRef } from '../vendor/htm-preact.js';
import { C, fmtDate, Icon } from '../ui.js';
import { searchRoster, findListed, ALTITUDES } from '../roster.js';

const PAGE = 30;

let rosterPromise = null;
export function loadRoster() {
  if (!rosterPromise) {
    rosterPromise = fetch('./data/roster.json').then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    }).catch((e) => { rosterPromise = null; throw e; }); // 失敗不留著，才能重試
  }
  return rosterPromise;
}

// 預約欄位的寫法，例如「宜蘭-哇芭萊」
export function placeName(c) {
  const short = String(c.county || '').replace(/[縣市]$/, '');
  return !short || c.name.includes(short) ? c.name : `${short}-${c.name}`;
}

const CampRow = ({ camp, tag, tone = '', where, disabled, onPick }) => html`<button type="button" class="line" disabled=${disabled} onClick=${onPick}>
  <span class="grow"><b>${camp.name}</b>${where ? html`<span class="dim small">${where}</span>` : null}</span>
  <span class=${`tag ${tone}`}>${tag}</span></button>`;

// adding：正在新增到口袋名單，已經在名單裡的不能再選
export function CampSheet({ list, adding, onPick, onCustom, onClose }) {
  const [roster, setRoster] = useState(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState('');
  const [county, setCounty] = useState('all');
  const [altitude, setAltitude] = useState('all');
  const [limit, setLimit] = useState(PAGE);
  const sheet = useRef(null);
  const load = () => { setFailed(false); loadRoster().then(setRoster).catch(() => setFailed(true)); };
  useEffect(load, []);
  useEffect(() => {
    const opener = document.activeElement;
    const page = document.documentElement;
    page.style.overflow = 'hidden'; // 選單開著時，後面的頁面不要跟著捲
    sheet.current.focus();
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('keydown', key);
      page.style.overflow = '';
      if (opener && opener.focus) opener.focus({ preventScroll: true });
    };
  }, []);

  const camps = roster ? roster.camps : [];
  const text = query.trim();
  const asked = Boolean(text) || county !== 'all' || altitude !== 'all';
  const pocket = useMemo(() => (adding ? [] : searchRoster(
    list.map((c) => ({ ...c, town: '', legal: true, alt: c.altitude })), { query, county, altitude }, C.COUNTIES)), [list, adding, query, county, altitude]);
  const found = useMemo(() => (asked ? searchRoster(camps, { query, county, altitude }, C.COUNTIES)
    .map((c) => ({ c, listed: Boolean(findListed(list, c)) })).filter((x) => adding || !x.listed) : []), [roster, list, adding, query, county, altitude]);
  const search = (patch) => { setLimit(PAGE); patch(); };

  return html`<div class="backdrop" onClick=${(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div class="sheet pick" role="dialog" aria-modal="true" aria-label="挑營地" tabindex="-1" ref=${sheet}>
      <div class="row between"><h2>挑營地</h2><button type="button" class="btn sm" onClick=${onClose}>關閉</button></div>
      <div class="pick-filter">
        <label class="search"><span class="sr">搜尋營地</span><${Icon} name="search" cls="sm" />
          <input type="search" class="input" placeholder="名稱或鄉鎮" value=${query} onInput=${(e) => search(() => setQuery(e.target.value))} /></label>
        <select class="input" aria-label="依縣市篩選" value=${county} onChange=${(e) => search(() => setCounty(e.target.value))}>
          <option value="all">全部縣市</option>${C.COUNTIES.map((x) => html`<option key=${x} value=${x}>${x}</option>`)}</select>
        <select class="input" aria-label="依海拔篩選" value=${altitude} onChange=${(e) => search(() => setAltitude(e.target.value))}>
          <option value="all">全部海拔</option>${ALTITUDES.map(([v, t]) => html`<option key=${v} value=${v}>${t}</option>`)}</select>
      </div>
      <div class="pick-list">
        ${pocket.length ? html`<h3 class="section-title">口袋名單</h3><div class="lines">
          ${pocket.map((c) => html`<${CampRow} key=${c.id} camp=${c} where=${c.county} tag=${C.VISIT_LABEL[c.visit]} onPick=${() => onPick(c, null)} />`)}</div>` : null}
        ${failed ? html`<div class="empty"><b>名冊載入失敗</b><p class="small">請檢查網路後再試。</p>
            <button type="button" class="btn sm" onClick=${load}>重新載入</button></div>`
          : !roster ? html`<div class="skeleton" style="height:180px" aria-label="載入名冊中"></div>`
          : !asked ? html`<p class="dim">輸入名稱，或先選縣市、海拔，就會列出全台 ${roster.camps.length.toLocaleString('zh-TW')} 個營地。</p>`
          : found.length ? html`<h3 class="section-title">官方名冊 <span class="dim small" role="status">${found.length} 個</span></h3><div class="lines">
              ${found.slice(0, limit).map(({ c, listed }) => html`<${CampRow} key=${c.county + c.town + c.name} camp=${c} where=${`${c.county}${c.town}${c.alt != null ? `・${c.alt.toLocaleString('zh-TW')} m` : ''}`} disabled=${listed}
                tag=${listed ? '已在名單' : c.legal ? '符合法規' : '違反法規'} tone=${listed ? '' : c.legal ? 'ok' : 'warn'} onPick=${() => onPick(c, roster)} />`)}</div>
            ${found.length > limit ? html`<button type="button" class="btn" onClick=${() => setLimit(limit + PAGE)}>再顯示 ${Math.min(PAGE, found.length - limit)} 個</button>` : null}`
          : pocket.length ? null : html`<p class="dim">名冊裡找不到，官方不一定收錄每個營地。</p>`}
        ${text ? html`<button type="button" class="btn" onClick=${() => onCustom(text)}>直接填「${text}」</button>` : null}
        ${roster ? html`<p class="dim tiny">資料來源：${roster.source}（${fmtDate(roster.updated)}）</p>` : null}
      </div>
    </div>
  </div>`;
}
