// 找營地：搜尋觀光署的官方營地名冊，一鍵加入口袋名單
import { html, useState, useEffect, useMemo, useRef } from '../vendor/htm-preact.js';
import { api } from '../api.js';
import { C, useApp, useAction, fmtDate, Icon, PageHead, Empty } from '../ui.js';
import { campList, CampTabs, ExtLink } from './camps.js';
import { loadRoster } from './pick.js';
import { TaiwanMap, ISLANDS } from './map.js';
import { searchRoster, findListed, toCampsite, rosterMapUrl, reviewsUrl, isBooking, ALTITUDES } from '../roster.js';

const PAGE = 30;
const NO_FILTER = { query: '', county: 'all', altitude: 'all', legalOnly: false, limit: PAGE };

// 每次進來都從乾淨的地圖開始；只有從卡片點進口袋名單再返回時，才還原剛才的條件
let lastFilter = NO_FILTER;
let keepFilter = false;

function RosterItem({ camp, updated, onSpot, active }) {
  const { state } = useApp();
  const action = useAction();
  const list = campList(state);
  const listed = findListed(list, camp);
  const add = () => action.run((actorGroup) => api.createCampsite({ ...toCampsite(camp, list, updated), actorGroup }), '已加入口袋名單');
  // 整張卡片都能點，但卡片裡的按鈕和連結照自己的功能走
  const tap = (e) => { if (onSpot && !e.target.closest('a, .row button')) onSpot(camp, e.currentTarget); };
  return html`<article class=${`roster-item ${onSpot ? 'tap' : ''} ${active ? 'active' : ''}`} onClick=${tap}>
    <div class="stack tight">
      <h3>${onSpot ? html`<button type="button" class="spot" aria-label=${`在台灣地圖上看${camp.name}`}>${camp.name}<${Icon} name="pin" cls="sm" /></button>` : camp.name}</h3>
      <div class="row wrap">
        <span class=${`tag ${camp.legal ? 'ok' : 'warn'}`}>${camp.legal ? '符合法規' : '違反法規'}</span>
        <span class="dim small">${camp.county}${camp.town}${camp.alt != null ? `・海拔約 ${camp.alt.toLocaleString('zh-TW')} 公尺` : ''}</span>
        ${camp.status ? html`<span class="tag">${camp.status}</span>` : null}
      </div>
      ${camp.address ? html`<p class="dim small addr">${camp.address}</p>` : null}
    </div>
    <div class="row wrap">
      ${listed
        ? html`<a class="btn sm" href=${`#/camp/${listed.id}`} onClick=${() => { keepFilter = true; }}><${Icon} name="check" cls="sm" />已在口袋名單</a>`
        : html`<button type="button" class="btn primary sm" disabled=${action.busy} onClick=${add}><${Icon} name="plus" cls="sm" />${action.busy ? '加入中…' : '加入口袋名單'}</button>`}
      <${ExtLink} href=${reviewsUrl(camp.name, camp.county + camp.town)} icon="camera">評價和照片<//>
      <${ExtLink} href=${rosterMapUrl(camp)} icon="share">Google 地圖<//>
      ${camp.url ? html`<${ExtLink} href=${camp.url} icon="share">${isBooking(camp.url) ? '訂位頁' : '網站'}<//>` : null}
      ${(camp.phones || []).map((p) => html`<a class="btn sm" key=${p} href=${`tel:${p}`}><${Icon} name="phone" cls="sm" />${p}</a>`)}
    </div>
    ${action.error ? html`<p class="error" role="alert">${action.error}</p>` : null}
  </article>`;
}

export function FindCamps() {
  const [roster, setRoster] = useState(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilterState] = useState(() => { if (!keepFilter) lastFilter = NO_FILTER; keepFilter = false; return lastFilter; });
  const [spot, setSpot] = useState(null);
  const [noMap, setNoMap] = useState(false);
  const card = useRef(null);
  const mapBox = useRef(null);
  const setFilter = (patch) => {
    setSpot(null);
    lastFilter = { ...filter, limit: PAGE, ...patch };
    setFilterState(lastFilter);
  };
  const load = () => {
    setFailed(false);
    loadRoster().then(setRoster).catch(() => setFailed(true));
  };
  useEffect(load, []);

  const camps = roster ? roster.camps : [];
  const { query, county, altitude, legalOnly, limit } = filter;
  const results = useRef(null);
  const asked = Boolean(query.trim()) || county !== 'all' || altitude !== 'all';
  const counties = useMemo(() => C.COUNTIES.filter((x) => x === county || camps.some((c) => c.county === x)), [roster, county]);
  const anywhere = useMemo(() => searchRoster(camps, { query, altitude, legalOnly }, C.COUNTIES), [roster, query, altitude, legalOnly]);
  const found = useMemo(() => (county === 'all' ? anywhere : anywhere.filter((c) => c.county === county)), [anywhere, county]);
  const scrollTo = (el, block) => el && el.scrollIntoView({ block, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  const showSpot = (camp, el) => { card.current = el; setSpot(camp); scrollTo(mapBox.current, 'start'); };
  const showList = () => (spot ? scrollTo(card.current, 'center') : scrollTo(results.current, 'start'));

  let body;
  if (failed) {
    body = html`<div class="empty"><b>名冊載入失敗</b><p class="small">請檢查網路後再試。</p>
      <button type="button" class="btn primary sm" onClick=${load}>重新載入</button></div>`;
  } else if (!roster) {
    body = html`<div class="stack" aria-label="載入名冊中"><div class="skeleton" style="height:120px"></div><div class="skeleton" style="height:120px"></div></div>`;
  } else {
    body = html`
      <div ref=${mapBox} class="map-box"><${TaiwanMap} camps=${anywhere} county=${county} spot=${spot} onPick=${(x) => setFilter({ county: x })}
        onList=${showList} onClose=${() => setSpot(null)} onFail=${() => setNoMap(true)} /></div>
      <div class="filters" ref=${results}>
        <div class="find-filter">
          <label class="search"><span class="sr">搜尋官方名冊</span><${Icon} name="search" cls="sm" />
            <input type="search" class="input" placeholder="搜尋名稱、鄉鎮或地址" value=${query} onInput=${(e) => setFilter({ query: e.target.value })} /></label>
          <select class="input" aria-label="依縣市篩選" value=${county} onChange=${(e) => setFilter({ county: e.target.value })}>
            <option value="all">全部縣市</option>${counties.map((x) => html`<option key=${x} value=${x}>${x}</option>`)}
          </select>
          <select class="input" aria-label="依海拔篩選" value=${altitude} onChange=${(e) => setFilter({ altitude: e.target.value })}>
            <option value="all">全部海拔</option>${ALTITUDES.map(([v, t]) => html`<option key=${v} value=${v}>${t}</option>`)}
          </select>
        </div>
        <div class="row wrap between">
          <button type="button" class="chip plain" aria-pressed=${String(legalOnly)} onClick=${() => setFilter({ legalOnly: !legalOnly })}>
            <${Icon} name="shield" cls="sm" />只看合法營地</button>
          <span class="dim small" role="status">${asked ? '找到' : '全台'} ${found.length.toLocaleString('zh-TW')} 個營地</span>
        </div>
      </div>
      ${!asked ? html`<p class="dim find-start">點地圖上的縣市、搜尋名稱，或選海拔，就會列出營地。</p>` : found.length === 0 ? html`<${Empty} title="名冊裡找不到"
          desc="官方名冊不一定收錄每個營地。換個關鍵字，或到口袋名單自己新增。" />
        <button type="button" class="btn" onClick=${() => setFilter(NO_FILTER)}>清除搜尋條件</button>`
        : html`<div class="list">${found.slice(0, limit).map((c) => html`<${RosterItem} key=${c.county + c.name} camp=${c} updated=${roster.updated} active=${spot === c}
            onSpot=${noMap || ISLANDS.includes(c.county) ? null : showSpot} />`)}</div>`}
      ${asked && found.length > limit ? html`<button type="button" class="btn" onClick=${() => setFilter({ limit: limit + PAGE })}>再顯示 ${Math.min(PAGE, found.length - limit)} 個</button>` : null}
      <p class="dim tiny">資料來源：<a href=${roster.sourceUrl} target="_blank" rel="noopener noreferrer" style="text-decoration:underline">${roster.source}</a>（${fmtDate(roster.updated)}）。海拔是用座標查地形資料估算的，可能差幾十公尺${altitude !== 'all' ? '；少數沒有座標的營地不會列出來' : ''}。是否合法、是否營業請以主管機關和營地公告為準。</p>`;
  }

  return html`<div class="stack">
    <${PageHead} title="營地" desc="點地圖或搜尋，看中的加進口袋名單。" />
    <${CampTabs} current="find" />
    ${body}
  </div>`;
}
