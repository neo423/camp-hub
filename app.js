// 主程式：資料載入、路由、外框
import { html, render, useState, useEffect, useRef, useCallback } from './vendor/htm-preact.js';
import { api, isDemo, onState, stateVersion } from './api.js';
import { AppCtx, GROUPS, Icon, TentArt, Avatar } from './ui.js';
import { Home, activeRecord } from './views/home.js';
import { RecordForm, RecordDetail } from './views/record.js';
import { IncidentForm, Incidents } from './views/incident.js';
import { Audit, Rules, Settings, More } from './views/misc.js';
import { Camps, CampDetail, CampForm, campList } from './views/camps.js';
import { FindCamps } from './views/find.js';

const ACTOR_KEY = 'tent-actor-group';
const CACHE_KEY = 'tent-state-cache-v1';

function parseRoute() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, qs = ''] = raw.split('?');
  const seg = path.split('/').filter(Boolean);
  const q = Object.fromEntries(new URLSearchParams(qs));
  if (seg[0] === 'new') return { name: 'recordNew', date: /^\d{4}-\d{2}-\d{2}$/.test(q.d || '') ? q.d : '', camp: (q.c || '').slice(0, 120) };
  if (seg[0] === 'camp' && seg[1] === 'new') return { name: 'campNew' };
  if (seg[0] === 'camp' && seg[1]) return { name: seg[2] === 'edit' ? 'campEdit' : 'camp', id: Number(seg[1]) };
  if (seg[0] === 'r' && seg[1]) return { name: seg[2] === 'edit' ? 'recordEdit' : 'record', id: Number(seg[1]) };
  if (seg[0] === 'incident' && seg[1] === 'new') return { name: 'incidentNew', recordId: q.r ? Number(q.r) : null };
  if (seg[0] === 'incident' && seg[1]) return { name: 'incidentEdit', id: Number(seg[1]) };
  if (seg[0] === 'camps' && seg[1] === 'find') return { name: 'campFind' };
  if (['camps', 'incidents', 'more', 'audit', 'rules', 'settings'].includes(seg[0])) return { name: seg[0] };
  return { name: 'home' };
}

const TABS = [
  { key: 'home', href: '#/', label: '帳篷', icon: 'tent', also: ['record'] },
  { key: 'camps', href: '#/camps', label: '營地', icon: 'pin', also: ['camp', 'campNew', 'campEdit', 'campFind'] },
  { key: 'incidents', href: '#/incidents', label: '通報', icon: 'alert', also: ['incidentNew', 'incidentEdit'] },
  { key: 'more', href: '#/more', label: '更多', icon: 'more', also: ['audit', 'rules', 'settings'] },
];
// 填表單時收起分頁列，把底部留給「儲存」
const FORMS = ['recordNew', 'recordEdit', 'incidentNew', 'incidentEdit', 'campNew', 'campEdit'];

function readCache() {
  if (isDemo) return null;
  try { return JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); } catch { return null; }
}

// 開到手邊資料裡沒有的紀錄（例如別人剛新增、連結剛分享過來）時，先跟伺服器再要一次最新資料
function Missing({ title, hint, href, label, refresh }) {
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    let alive = true;
    refresh().catch(() => {}).then(() => { if (alive) setChecked(true); });
    return () => { alive = false; };
  }, []);
  if (!checked) return html`<div class="stack" aria-label="載入登記資料中"><div class="skeleton" style="height:230px"></div></div>`;
  return html`<div class="empty"><b>${title}</b><p class="small">${hint}</p><a class="btn sm" href=${href}>${label}</a></div>`;
}

function GroupSheet({ actor, onPick, onClose, first }) {
  return html`<div class="backdrop" onClick=${(e) => { if (e.target === e.currentTarget && !first) onClose(); }}>
    <div class="sheet" role="dialog" aria-modal="true" aria-label="選擇操作組別">
      <span class="grab"></span>
      <div>
        <h2>${first ? '你是哪一組？' : '換一組操作'}</h2>
        <p class="dim">這台裝置會記住你的選擇。之後的新增、修改和刪除，都會用這一組的名字留下紀錄。</p>
      </div>
      <div class="who-grid">
        ${GROUPS.map((g) => html`<button type="button" key=${g} class="who" aria-pressed=${String(actor === g)} onClick=${() => onPick(g)}>
          <${Avatar} group=${g} size="xl" />${g}</button>`)}
      </div>
      ${first
        ? html`<button type="button" class="btn ghost" onClick=${onClose}>先逛逛</button>`
        : html`<button type="button" class="btn" onClick=${onClose}>關閉</button>`}
    </div>
  </div>`;
}

function App() {
  const [route, setRoute] = useState(parseRoute);
  const [state, setState] = useState(readCache);
  const [failed, setFailed] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [version, setVersion] = useState(0);
  const [online, setOnline] = useState(navigator.onLine);
  const [toasts, setToasts] = useState([]);
  const [actor, setActorState] = useState(() => {
    try { const v = localStorage.getItem(ACTOR_KEY) || ''; return GROUPS.includes(v) ? v : ''; } catch { return ''; }
  });
  const [sheet, setSheet] = useState(() => (actor ? null : 'first'));
  const inflight = useRef(null);

  const toast = useCallback((text, bad) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, bad }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 2600);
  }, []);

  const applyState = useCallback((next) => {
    setState(next);
    setFailed(false);
    setVersion((v) => v + 1);
    if (!isDemo) { try { localStorage.setItem(CACHE_KEY, JSON.stringify(next)); } catch { /* 空間不足就不快取 */ } }
  }, []);
  useEffect(() => { onState(applyState); return () => onState(null); }, [applyState]);

  const refresh = useCallback(() => {
    if (inflight.current) return inflight.current;
    setSyncing(true);
    const startedAt = stateVersion();
    inflight.current = api.getState({}).then((next) => {
      // 等待期間如果有儲存動作已經帶回更新的資料，這份就是舊的，不要蓋回去
      if (stateVersion() === startedAt) applyState(next);
    }).catch((e) => {
      setFailed(true);
      throw e;
    }).finally(() => { inflight.current = null; setSyncing(false); });
    return inflight.current;
  }, []);

  useEffect(() => {
    refresh().catch(() => {});
    const onHash = () => { setRoute(parseRoute()); window.scrollTo(0, 0); };
    const onVisible = () => { if (document.visibilityState === 'visible') refresh().catch(() => {}); };
    const onNet = () => { setOnline(navigator.onLine); if (navigator.onLine) refresh().catch(() => {}); };
    window.addEventListener('hashchange', onHash);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onNet);
    window.addEventListener('offline', onNet);
    const timer = setInterval(() => { if (document.visibilityState === 'visible') refresh().catch(() => {}); }, 60000);
    return () => {
      window.removeEventListener('hashchange', onHash);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onNet);
      window.removeEventListener('offline', onNet);
      clearInterval(timer);
    };
  }, [refresh]);

  const setActor = (g) => {
    setActorState(g);
    try { if (g) localStorage.setItem(ACTOR_KEY, g); else localStorage.removeItem(ACTOR_KEY); } catch { /* 略 */ }
    setSheet(null);
    toast(`目前以「${g}」操作`);
  };
  const manualRefresh = () => refresh().then(() => toast('已更新到最新')).catch(() => toast('更新失敗，請檢查網路', true));
  const ctx = { state, actor, version, refresh, toast, askActor: () => setSheet('pick') };

  let view;
  if (!state) {
    view = failed ? html`<div class="empty"><${TentArt} /><b>載入失敗</b><p class="small">請檢查網路後再試。</p>
      <button type="button" class="btn primary sm" onClick=${() => refresh().catch(() => {})}>重新載入</button></div>`
      : html`<div class="stack" aria-label="載入登記資料中"><div class="skeleton" style="height:230px"></div>
        <div class="skeleton" style="height:90px"></div><div class="skeleton" style="height:140px"></div></div>`;
  } else if (route.name === 'recordNew') {
    view = html`<${RecordForm} key=${`new${route.date}${route.camp}`} presetDate=${route.date} presetCampsite=${route.camp} />`;
  } else if (route.name === 'record' || route.name === 'recordEdit') {
    const record = state.records.find((r) => r.id === route.id);
    if (!record) view = html`<${Missing} key=${`mr${route.id}`} title="找不到這筆紀錄" hint="可能已經被刪除了。" href="#/" label="回首頁" refresh=${refresh} />`;
    else view = route.name === 'record' ? html`<${RecordDetail} key=${record.id} record=${record} />` : html`<${RecordForm} key=${`e${record.id}`} record=${record} />`;
  } else if (route.name === 'incidentNew') {
    view = html`<${IncidentForm} key=${`inew${route.recordId}`} presetRecord=${state.records.find((r) => r.id === route.recordId)} />`;
  } else if (route.name === 'incidentEdit') {
    const incident = state.incidents.find((i) => i.id === route.id);
    view = incident ? html`<${IncidentForm} key=${`i${incident.id}`} incident=${incident} />`
      : html`<${Missing} key=${`mi${route.id}`} title="找不到這筆通報" hint="可能已經被刪除了。" href="#/incidents" label="回通報列表" refresh=${refresh} />`;
  } else if (route.name === 'campNew') {
    view = html`<${CampForm} key="campnew" />`;
  } else if (route.name === 'camp' || route.name === 'campEdit') {
    const camp = campList(state).find((c) => c.id === route.id);
    if (!camp) view = html`<${Missing} key=${`mc${route.id}`} title="找不到這個營地" hint="可能已經從名單移除了。" href="#/camps" label="回營地名單" refresh=${refresh} />`;
    else view = route.name === 'camp' ? html`<${CampDetail} key=${camp.id} camp=${camp} />` : html`<${CampForm} key=${`ce${camp.id}`} camp=${camp} />`;
  } else if (route.name === 'camps') view = html`<${Camps} />`;
  else if (route.name === 'campFind') view = html`<${FindCamps} />`;
  else if (route.name === 'incidents') view = html`<${Incidents} />`;
  else if (route.name === 'more') view = html`<${More} />`;
  else if (route.name === 'audit') view = html`<${Audit} />`;
  else if (route.name === 'rules') view = html`<${Rules} />`;
  else if (route.name === 'settings') view = html`<${Settings} />`;
  else view = html`<${Home} />`;

  const openCount = state ? state.incidents.filter((i) => !i.closed).length : 0;
  const current = (tab) => (route.name === tab.key || (tab.also || []).includes(route.name) ? 'page' : undefined);

  const tabLink = (t) => html`<a key=${t.key} href=${t.href} aria-current=${current(t)}>
    <span class="tab-ic"><${Icon} name=${t.icon} cls="lg" fill=${Boolean(current(t))} />${t.key === 'incidents' && openCount ? html`<span class="badge" aria-label=${`${openCount} 件未結案`}>${openCount}</span>` : null}</span>${t.label}</a>`;

  // 整個 App 的照片跟著帳篷狀態換；首頁看得到清晰版，其他頁只用霧面版當底
  const active = state && activeRecord(state);
  return html`<${AppCtx.Provider} value=${ctx}>
    <div class=${`shell ${FORMS.includes(route.name) ? 'form-mode' : ''}`} data-scene=${active ? active.status : 'stored'}>
      <div class="backdrop-photo"></div>
      ${route.name === 'home' ? html`<div class="hero-photo" key=${active ? active.status : 'stored'}></div>` : null}
      <header class="topbar"><div class="topbar-in">
        <a class="brand" href="#/" aria-label="回首頁">
          <span class="brand-mark"><${Icon} name="tent" fill /></span>
          <b>一起露營趣</b>
        </a>
        <nav class="nav" aria-label="主要分頁">
          ${TABS.map((t) => html`<a key=${t.key} href=${t.href} aria-current=${current(t)}><${Icon} name=${t.icon} cls="sm" />${t.label}
            ${t.key === 'incidents' && openCount ? html`<span class="badge">${openCount}</span>` : null}</a>`)}
        </nav>
        <div class="topbar-actions">
          <button type="button" class=${`icon-btn ${syncing ? 'spin' : ''}`} aria-label="重新整理資料" onClick=${manualRefresh}><${Icon} name="refresh" /></button>
          <button type="button" class=${`actor-chip ${actor ? '' : 'empty'}`} onClick=${() => setSheet('pick')}
            aria-label=${actor ? `目前以 ${actor} 操作，點按切換` : '選擇操作組別'}>
            ${actor ? html`<${Avatar} group=${actor} /><span class="truncate">${actor}</span>` : html`<${Icon} name="users" cls="sm" />選組別`}
          </button>
          <a class="btn go new-btn" href="#/new"><${Icon} name="plus" cls="sm" />預約帳篷</a>
        </div>
      </div></header>
      ${!online ? html`<div class="banner off"><div><${Icon} name="alert" cls="sm" />目前離線。看到的是上次載入的資料，連上網路後才能儲存。</div></div>` : null}
      ${isDemo ? html`<div class="banner"><div><${Icon} name="shield" cls="sm" />示範模式：資料只存在這台裝置。接上 Google 試算表後，大家才會看到同一份資料。</div></div>` : null}
      <main class=${`page ${route.name === 'home' ? 'wide' : ''}`}>${view}</main>
      <nav class="tabbar" aria-label="主要分頁"><div class="tabbar-in">
        ${TABS.slice(0, 2).map(tabLink)}
        <a class="tab-new" href="#/new"><span><${Icon} name="plus" cls="lg" /></span>預約</a>
        ${TABS.slice(2).map(tabLink)}
      </div></nav>
      ${sheet ? html`<${GroupSheet} actor=${actor} first=${sheet === 'first'} onPick=${setActor} onClose=${() => setSheet(null)} />` : null}
      <div class="toasts" aria-live="polite">${toasts.map((t) => html`<div key=${t.id} class=${`toast ${t.bad ? 'bad' : ''}`}>${t.text}</div>`)}</div>
    </div>
  <//>`;
}

const root = document.getElementById('app');
root.textContent = '';
render(html`<${App} />`, root);

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
}
