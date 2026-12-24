// 首頁：帳篷在哪、哪幾天空著、接下來是誰
import { html, useState } from '../vendor/htm-preact.js';
import {
  C, GROUPS, useApp, today, fmtDate, fmtRange, weekday, daysUntil, addDays,
  Icon, Avatar, StatusPill, Empty, MonthGrid,
} from '../ui.js';

const ACTIVE = ['picked_up', 'in_use', 'pending_dry', 'pending_repair'];
const PENDING = ['pending_dry', 'pending_repair'];
const RECENT = 3; // 過去的紀錄先顯示幾筆
const byStart = (a, b) => a.startDate.localeCompare(b.startDate);
const shortDate = (iso) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8))}（${weekday(iso)}）`;

function whereIsIt(state, active) {
  const at = state.settings.custodian;
  if (!active) return at ? `帳篷在${at}家` : '還沒設定帳篷放哪裡';
  return {
    picked_up: `${active.groupName}領走帳篷了`, in_use: `${active.groupName}正在用帳篷`,
    pending_dry: `帳篷在${active.groupName}那裡晾乾`, pending_repair: '帳篷等待維修',
  }[active.status];
}

function whenIsItFree(active, next) {
  if (active) {
    return {
      picked_up: active.campsite ? `準備去${active.campsite}` : '準備出發',
      in_use: `${shortDate(active.endDate)}回來`,
      pending_dry: `${shortDate(addDays(active.endDate, 5))}前晾乾，並通知保管人`,
      pending_repair: '修好並拍照確認後，才能再借出',
    }[active.status];
  }
  if (!next) return '接下來都空著，想去就訂。';
  const d = daysUntil(next.startDate);
  if (d <= 0) return `今天輪到${next.groupName}，帳篷還沒領走`;
  if (d === 1) return `明天${next.groupName}要出發`;
  return `到 ${shortDate(addDays(next.startDate, -1))}都空著`;
}

// 帳篷現在在誰手上：在外面的優先，同時有好幾筆就看最近出發的
export function activeRecord(state) {
  return state.records.filter((r) => ACTIVE.includes(r.status)).sort((a, b) => byStart(b, a))[0];
}

function HeroCard({ r, active }) {
  const d = daysUntil(r.startDate);
  return html`<a class="hero-card" href=${`#/r/${r.id}`}>
    <${Avatar} group=${r.groupName} size="lg" />
    <span class="grow"><span class="dim small">${active ? '這一趟' : '下一組'}</span>
      <b>${r.groupName}，${fmtRange(r.startDate, r.endDate)}</b>
      ${r.campsite ? html`<span class="dim small truncate">${r.campsite}</span>` : null}</span>
    ${!active && d > 0 ? html`<span class="count small"><strong>${d}</strong>天後</span>` : html`<${Icon} name="chevron" cls="sm" />`}
  </a>`;
}

function Hero({ state }) {
  const active = activeRecord(state);
  const next = state.records.filter((r) => r.status === 'reserved' && r.endDate >= today()).sort(byStart)[0];
  const shown = active || next;
  return html`<section class="hero" aria-label="帳篷現在的狀態">
    <div><h1>${whereIsIt(state, active)}</h1><p class="when">${whenIsItFree(active, next)}</p></div>
    ${shown ? html`<${HeroCard} r=${shown} active=${Boolean(active)} />` : null}
    ${!state.settings.custodian ? html`<a class="hero-card" href="#/settings"><b class="grow">設定帳篷放在誰家</b><${Icon} name="chevron" cls="sm" /></a>` : null}
  </section>`;
}

function Todo({ state }) {
  // 首圖已經寫了目前這一筆要做什麼，這裡只列其他的
  const hero = activeRecord(state);
  const records = state.records.filter((r) => PENDING.includes(r.status) && r !== hero);
  const open = state.incidents.filter((i) => !i.closed);
  if (!records.length && !open.length) return null;
  return html`<section class="stack tight todo-area" aria-label="要處理的事">
    <h2 class="section-title">要處理的事</h2>
    <div class="lines warn">
      ${records.map((r) => html`<a class="line" key=${`r${r.id}`} href=${`#/r/${r.id}`}>
        <${Icon} name=${r.status === 'pending_dry' ? 'droplet' : 'wrench'} cls="lg" />
        <span class="grow"><b>${r.status === 'pending_dry' ? `${r.groupName}要把帳篷晾乾` : `${r.groupName}要修好帳篷`}</b>
          <span class="dim small">${r.status === 'pending_dry' ? `${shortDate(addDays(r.endDate, 5))}前完成，並通知保管人` : '修好後拍照確認'}</span></span>
        <${Icon} name="chevron" cls="sm" /></a>`)}
      ${open.map((i) => html`<a class="line" key=${`i${i.id}`} href=${`#/incident/${i.id}`}>
        <${Icon} name="alert" cls="lg" />
        <span class="grow"><b>${C.INCIDENT_LABEL[i.incidentType]}還沒結案</b>
          <span class="dim small truncate">${i.cause || `${i.reporterGroup}在 ${fmtDate(i.foundDate)} 通報`}</span></span>
        <${Icon} name="chevron" cls="sm" /></a>`)}
    </div>
  </section>`;
}

function Calendar({ records }) {
  const now = today();
  const [picked, setPicked] = useState(now);
  const on = records.filter((r) => r.status !== 'cancelled' && r.startDate <= picked && picked <= r.endDate);
  return html`<section class="block cal-block" aria-label="預約月曆">
    <${MonthGrid} records=${records} start=${picked} onPick=${setPicked} />
    <div class="cal-detail">
      ${on.map((r) => html`<a class="cal-item" key=${r.id} href=${`#/r/${r.id}`}>
        <${Avatar} group=${r.groupName} />
        <span class="grow"><b>${r.groupName}</b><span class="dim small truncate">${fmtRange(r.startDate, r.endDate)}${r.campsite ? `，${r.campsite}` : ''}</span></span>
        <${StatusPill} status=${r.status} /></a>`)}
      ${!on.length ? html`<div class="row between"><p><b>${shortDate(picked)}</b> ${picked < now ? '沒有人用' : '空著'}</p>
        ${picked >= now ? html`<a class="btn go sm" href=${`#/new?d=${picked}`}>從這天預約</a>` : null}</div>` : null}
    </div>
  </section>`;
}

function Trip({ r }) {
  return html`<a class="line trip" href=${`#/r/${r.id}`}>
    <${Avatar} group=${r.groupName} />
    <span class="grow"><b>${fmtRange(r.startDate, r.endDate)}</b>
      <span class="dim small truncate">${r.groupName}${r.recordType === 'all' ? '等 8 組' : r.companions.length ? `和${r.companions.join('、')}` : ''}${r.campsite ? `，${r.campsite}` : ''}</span></span>
    ${r.status === 'reserved' && r.depositPaid ? html`<span class="tag">訂金已付</span>` : html`<${StatusPill} status=${r.status} />`}
  </a>`;
}

function Trips({ state }) {
  const now = today();
  const [grp, setGrp] = useState('');
  const [query, setQuery] = useState('');
  const [all, setAll] = useState(false);
  const q = query.trim().toLowerCase();
  const match = (r) => (!grp || r.groupName === grp || r.companions.includes(grp))
    && (!q || [r.code, r.groupName, r.campsite, ...r.companions].join(' ').toLowerCase().includes(q));
  const upcoming = state.records.filter((r) => ACTIVE.includes(r.status) || (r.status === 'reserved' && r.endDate >= now)).sort(byStart);
  const past = state.records.filter((r) => !upcoming.includes(r)).sort((a, b) => byStart(b, a));
  const pastShown = all ? past.filter(match) : past.slice(0, RECENT);
  if (!state.records.length) {
    return html`<${Empty} title="還沒有人預約" desc="在月曆上點一天，就能登記第一次露營。" />`;
  }
  return html`
    ${upcoming.length ? html`<section class="stack tight"><h2 class="section-title">接下來</h2>
      <div class="lines">${upcoming.map((r) => html`<${Trip} key=${r.id} r=${r} />`)}</div></section>` : null}
    ${past.length ? html`<section class="stack tight">
      <div class="row between"><h2 class="section-title">之前的紀錄</h2>
        ${past.length > RECENT || all ? html`<button type="button" class="link" aria-expanded=${String(all)} onClick=${() => { setAll(!all); setGrp(''); setQuery(''); }}>${all ? '收起來' : `看全部 ${past.length} 筆`}</button>` : null}</div>
      ${all ? html`<div class="grid2 always">
        <label class="search"><span class="sr">搜尋紀錄</span><${Icon} name="search" cls="sm" />
          <input type="search" class="input" placeholder="營地或編號" value=${query} onInput=${(e) => setQuery(e.target.value)} /></label>
        <select class="input" aria-label="依組別篩選" value=${grp} onChange=${(e) => setGrp(e.target.value)}>
          <option value="">全部組別</option>${GROUPS.map((g) => html`<option key=${g} value=${g}>${g}</option>`)}</select></div>` : null}
      ${pastShown.length ? html`<div class="lines">${pastShown.map((r) => html`<${Trip} key=${r.id} r=${r} />`)}</div>`
        : html`<p class="dim">找不到符合的紀錄，換個關鍵字試試。</p>`}
    </section>` : null}`;
}

export function Home() {
  const { state } = useApp();
  return html`<div class="home">
    <${Hero} state=${state} />
    <${Todo} state=${state} />
    <${Calendar} records=${state.records} />
    <div class="stack loose trips"><${Trips} state=${state} /></div>
  </div>`;
}
