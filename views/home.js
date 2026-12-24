// 首頁：帳篷現況、月曆、待處理事項、使用紀錄
import { html, useState, useMemo } from '../vendor/htm-preact.js';
import {
  C, GROUPS, GROUP_COLOR, STATUS_STYLE, useApp, today, fmtDate, fmtRange, weekday, daysUntil,
  Icon, TentArt, Contour, Avatar, StatusPill, Empty,
} from '../ui.js';

const ACTIVE = ['picked_up', 'in_use', 'pending_dry', 'pending_repair'];
const PENDING = ['pending_dry', 'pending_repair'];

function Hero({ state }) {
  const now = today();
  const active = state.records.find((r) => ACTIVE.includes(r.status));
  const upcoming = state.records.filter((r) => r.status === 'reserved' && r.endDate >= now)
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  const next = upcoming[0];
  const pendingRecords = state.records.filter((r) => PENDING.includes(r.status));
  const open = state.incidents.filter((i) => !i.closed);
  const custodian = state.settings.custodian;
  const jump = (id) => () => { const el = document.getElementById(id); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const stats = [
    { label: '待處理', value: pendingRecords.length + open.length, icon: 'clock', onClick: jump('pending-section') },
    { label: '未結案', value: open.length, icon: 'alert', href: '#/incidents' },
    { label: '即將預約', value: upcoming.length, icon: 'calendar', onClick: jump('records-section') },
  ];
  let nextNote = '';
  if (next) {
    const d = daysUntil(next.startDate);
    nextNote = d <= 0 ? '進行中' : d === 1 ? '明天出發' : `${d} 天後`;
  }
  return html`<section class="hero" aria-label="帳篷目前狀態">
    <${Contour} />
    <div class="hero-in">
      <p class="eyebrow"><${Icon} name="tent" cls="sm" />春山軒轅客廳帳・現在在哪</p>
      <div class="hero-top">
        <div class="grow">
          ${active ? html`
            <h1>${active.groupName} ${C.STATUS_LABEL[active.status]}</h1>
            <p class="sub">${C.TYPE_LABEL[active.recordType]}・${fmtRange(active.startDate, active.endDate)}${active.campsite ? `・${active.campsite}` : ''}</p>
            <a class="hero-link" href=${`#/r/${active.id}`}>查看這筆交接<${Icon} name="chevron" cls="sm" /></a>
          ` : html`
            <h1>${custodian ? `保管於 ${custodian} 處` : '保管人尚未設定'}</h1>
            <p class="sub">${custodian
              ? '目前沒有人使用中。領取請提前 3 天約交接，領取與歸還都要拍照清點。'
              : '到「設定」填上固定保管人，大家才知道去哪領帳。'}</p>
            ${!custodian ? html`<a class="hero-link" href="#/settings">去設定填保管人<${Icon} name="chevron" cls="sm" /></a>` : null}
          `}
        </div>
        <${TentArt} />
      </div>
      <div class="stats">
        ${stats.map((s) => {
          const body = html`<span><${Icon} name=${s.icon} cls="sm" />${s.label}</span><b>${s.value}</b>`;
          return s.href
            ? html`<a class="stat" key=${s.label} href=${s.href} aria-label=${`${s.label} ${s.value} 件，點按查看`}>${body}</a>`
            : html`<button type="button" class="stat" key=${s.label} onClick=${s.onClick} aria-label=${`${s.label} ${s.value} 件，點按查看`}>${body}</button>`;
        })}
      </div>
      ${next ? html`<a class="next" href=${`#/r/${next.id}`}>
        <${Avatar} group=${next.groupName} size="sm" />
        <span class="grow next-txt">
          <small>下一筆預約・${nextNote}</small>
          <b>${fmtRange(next.startDate, next.endDate)}</b>
          <span class="truncate">${next.groupName}${next.campsite ? `・${next.campsite}` : ''}${next.depositPaid ? '・已付訂金' : ''}</span>
        </span>
        <${Icon} name="chevron" cls="sm" />
      </a>` : html`<div class="next"><${Icon} name="calendar" cls="sm" />目前沒有即將到來的預約，想用帳先登記日期。</div>`}
    </div>
  </section>`;
}

function Calendar({ records }) {
  const now = today();
  const [ym, setYm] = useState(now.slice(0, 7));
  const [picked, setPicked] = useState(now);
  const live = useMemo(() => records.filter((r) => r.status !== 'cancelled'), [records]);
  const [year, month] = ym.split('-').map(Number);
  const first = new Date(year, month - 1, 1);
  const cells = [];
  const start = new Date(year, month - 1, 1 - first.getDay());
  for (let i = 0; i < 42; i += 1) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    cells.push({ iso, day: d.getDate(), out: d.getMonth() !== month - 1 });
  }
  if (cells.slice(35).every((c) => c.out)) cells.length = 35; // 第六列整列都是下個月就不顯示
  const shift = (n) => {
    const d = new Date(year, month - 1 + n, 1);
    setYm(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };
  const on = (iso) => live.filter((r) => r.startDate <= iso && iso <= r.endDate);
  const pickedRecords = on(picked);
  return html`<section class="card" aria-label="預約月曆">
    <div class="cal-head">
      <b>${year} 年 ${month} 月</b>
      <div class="cal-nav">
        <button type="button" class="today" onClick=${() => { setYm(now.slice(0, 7)); setPicked(now); }}>今天</button>
        <button type="button" class="prev" aria-label="上個月" onClick=${() => shift(-1)}><${Icon} name="chevron" cls="sm" /></button>
        <button type="button" aria-label="下個月" onClick=${() => shift(1)}><${Icon} name="chevron" cls="sm" /></button>
      </div>
    </div>
    <div class="cal-grid">
      ${'日一二三四五六'.split('').map((w) => html`<span class="cal-dow" key=${w}>${w}</span>`)}
      ${cells.map((c) => {
        const recs = on(c.iso);
        return html`<button type="button" key=${c.iso} aria-pressed=${String(picked === c.iso)}
          aria-label=${`${fmtDate(c.iso)}${recs.length ? `，${recs.map((r) => r.groupName).join('、')} 已預約` : '，沒有預約'}`}
          class=${`cal-day ${c.out ? 'out' : ''} ${c.iso === now ? 'today' : ''} ${recs.length ? 'has' : ''}`}
          onClick=${() => setPicked(c.iso)}>
          <span class="num">${c.day}</span>
          <span class="cal-bars">${recs.slice(0, 3).map((r) => html`<i key=${r.id} style=${{ backgroundColor: GROUP_COLOR[r.groupName] }}></i>`)}</span>
        </button>`;
      })}
    </div>
    <div class="cal-detail">
      <div class="row between">
        <b>${fmtDate(picked)}（週${weekday(picked)}）</b>
        ${picked >= now ? html`<a class="btn sm primary" href=${`#/new?d=${picked}`}><${Icon} name="plus" cls="sm" />預約這天</a>` : null}
      </div>
      ${pickedRecords.length ? pickedRecords.map((r) => html`<a class="cal-item" key=${r.id} href=${`#/r/${r.id}`}>
        <${Avatar} group=${r.groupName} size="sm" />
        <span class="grow truncate"><b>${r.groupName}</b>・${fmtRange(r.startDate, r.endDate)}${r.campsite ? `・${r.campsite}` : ''}</span>
        <${StatusPill} status=${r.status} />
      </a>`) : html`<p class="dim small">這天沒有人預約。</p>`}
    </div>
  </section>`;
}

function Pending({ state }) {
  const records = state.records.filter((r) => PENDING.includes(r.status));
  const open = state.incidents.filter((i) => !i.closed);
  const total = records.length + open.length;
  return html`<section class="stack tight" id="pending-section" aria-label="待處理事項">
    <h2 class="section-title">待處理事項${total ? html`<span class="tag warn">${total} 件</span>` : null}</h2>
    ${total === 0 ? html`<div class="allclear">
      <span class="ic"><${Icon} name="shield" /></span>
      <div><b>目前沒有待處理事項</b><p class="small">沒有待乾燥、待維修或未結案通報，帳篷狀態一切正常。</p></div>
    </div>` : html`<div class="list">
      ${records.map((r) => html`<a class="todo" key=${`r${r.id}`} href=${`#/r/${r.id}`}>
        <span class="ic"><${Icon} name=${r.status === 'pending_dry' ? 'droplet' : 'wrench'} /></span>
        <span class="grow"><b>${r.groupName}・${C.STATUS_LABEL[r.status]}</b>
          <span class="dim small">${r.code}・${fmtRange(r.startDate, r.endDate)}${r.status === 'pending_dry' ? '・濕收須於返家後 5 日內乾燥' : '・修復完成後拍照確認'}</span></span>
        <${Icon} name="chevron" cls="sm" />
      </a>`)}
      ${open.map((i) => html`<a class="todo" key=${`i${i.id}`} href=${`#/incident/${i.id}`}>
        <span class="ic"><${Icon} name="alert" /></span>
        <span class="grow"><b>${C.INCIDENT_LABEL[i.incidentType]}未結案</b>
          <span class="dim small">${i.reporterGroup} 通報・${fmtDate(i.foundDate)}${i.cause ? `・${i.cause}` : ''}</span></span>
        <${Icon} name="chevron" cls="sm" />
      </a>`)}
    </div>`}
  </section>`;
}

const STEP_INDEX = { reserved: 0, picked_up: 1, in_use: 2, pending_dry: 2, pending_repair: 2, returned: 3, cancelled: -1 };

function RecordRow({ r }) {
  const [, m = '1', d = '1'] = r.startDate.split('-');
  const step = STEP_INDEX[r.status];
  const warn = PENDING.includes(r.status);
  const past = r.status === 'returned' || r.status === 'cancelled';
  return html`<a class=${`rec ${past ? 'past' : ''}`} href=${`#/r/${r.id}`}
    aria-label=${`${r.groupName} ${C.TYPE_LABEL[r.recordType]} ${fmtRange(r.startDate, r.endDate)} ${C.STATUS_LABEL[r.status]}`}>
    <span class="rec-date"><small>${Number(m)} 月</small><b>${Number(d)}</b><small>週${weekday(r.startDate)}</small></span>
    <span class="rec-body">
      <span class="row between">
        <span class="row grow"><${Avatar} group=${r.groupName} />
          <span class="grow"><b class="truncate" style="display:block">${r.groupName}</b>
            <span class="dim tiny truncate" style="display:block">${C.TYPE_LABEL[r.recordType]}${r.depositPaid ? '・已付訂金' : ''}</span></span></span>
        <${StatusPill} status=${r.status} />
      </span>
      <span class="rec-meta">
        <span><${Icon} name="calendar" cls="sm" />${fmtRange(r.startDate, r.endDate)}</span>
        ${r.campsite ? html`<span><${Icon} name="pin" cls="sm" /><span class="truncate">${r.campsite}</span></span>` : null}
      </span>
      ${r.companions.length ? html`<span class="row">
        <span class="avatars">${r.companions.slice(0, 5).map((g) => html`<${Avatar} key=${g} group=${g} size="sm" />`)}</span>
        <span class="dim tiny truncate">同行 ${r.companions.join('、')}</span>
      </span>` : null}
      <span class="progress" aria-hidden="true">
        ${['預約', '領取', '使用', '歸還'].map((label, i) => html`<span key=${label} class=${step >= i ? 'on' : ''}>
          <i style=${{ backgroundColor: step >= i ? (warn ? 'var(--warn)' : 'var(--accent)') : undefined }}></i>${label}</span>`)}
      </span>
      <span class="mono dim">${r.code}</span>
    </span>
  </a>`;
}

function Records({ state }) {
  const [status, setStatus] = useState('all');
  const [grp, setGrp] = useState('all');
  const [query, setQuery] = useState('');
  const now = today();
  const q = query.trim().toLowerCase();
  const rank = (r) => (ACTIVE.includes(r.status) ? 0 : r.status === 'reserved' && r.endDate >= now ? 1 : 2);
  const sorted = useMemo(() => [...state.records].sort((a, b) => {
    const ra = rank(a), rb = rank(b);
    if (ra !== rb) return ra - rb;
    return ra === 2 ? b.startDate.localeCompare(a.startDate) : a.startDate.localeCompare(b.startDate);
  }), [state.records]);
  const shown = sorted.filter((r) => (status === 'all' || r.status === status)
    && (grp === 'all' || r.groupName === grp || r.companions.includes(grp))
    && (q === '' || [r.code, r.groupName, r.campsite, ...r.companions].join(' ').toLowerCase().includes(q)));
  const filtered = status !== 'all' || grp !== 'all' || q !== '';
  const clear = () => { setStatus('all'); setGrp('all'); setQuery(''); };
  return html`<section class="stack tight" id="records-section" aria-label="使用紀錄">
    <div class="row between"><h2 class="section-title">使用紀錄</h2><span class="dim small">共 ${state.records.length} 筆</span></div>
    ${state.records.length === 0 ? html`<${Empty} title="還沒有任何使用紀錄"
      desc="第一次使用前先登記日期；領取與歸還時再拍照清點交接，之後有爭議才能對照。"
      actionLabel="新增第一筆預約登記" onAction=${() => { location.hash = '/new'; }} />` : html`
      <div class="filters">
        <div class="grid2">
          <label class="search"><span class="sr">搜尋紀錄</span><${Icon} name="search" cls="sm" />
            <input type="search" class="input" placeholder="搜尋編號、組別或營地" value=${query} onInput=${(e) => setQuery(e.target.value)} /></label>
          <select class="input" aria-label="依組別篩選" value=${grp} onChange=${(e) => setGrp(e.target.value)}>
            <option value="all">全部組別</option>${GROUPS.map((g) => html`<option key=${g} value=${g}>${g}</option>`)}
          </select>
        </div>
        <div class="hscroll" role="group" aria-label="依狀態篩選">
          ${['all', ...Object.keys(C.STATUS_LABEL)].map((s) => {
            const count = s === 'all' ? state.records.length : state.records.filter((r) => r.status === s).length;
            if (s !== 'all' && count === 0 && status !== s) return null;
            return html`<button type="button" key=${s} class="chip plain" aria-pressed=${String(status === s)} onClick=${() => setStatus(s)}>
              ${s !== 'all' ? html`<span class="dot" style=${{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: STATUS_STYLE[s].dot }}></span>` : null}
              ${s === 'all' ? '全部狀態' : C.STATUS_LABEL[s]}<span class="count">${count}</span>
            </button>`;
          })}
        </div>
      </div>
      ${shown.length === 0 ? html`<${Empty} title="這個篩選條件下沒有紀錄" desc="換個狀態、組別或搜尋關鍵字再試試。"
        actionLabel=${filtered ? '清除篩選' : undefined} onAction=${clear} />`
        : html`<div class="list">${shown.map((r) => html`<${RecordRow} key=${r.id} r=${r} />`)}</div>`}
    `}
  </section>`;
}

export function Home() {
  const { state } = useApp();
  return html`<div class="home">
    <div class="home-main">
      <${Hero} state=${state} />
      <section class="quick" aria-label="快速操作">
        <a class="main" href="#/new"><${Icon} name="plus" cls="lg" />新增預約</a>
        <a href="#/incident/new"><${Icon} name="alert" cls="lg" />異常通報</a>
        <a href="#/rules"><${Icon} name="book" cls="lg" />管理辦法</a>
      </section>
      <${Pending} state=${state} />
      <${Records} state=${state} />
    </div>
    <div class="home-side">
      <${Calendar} records=${state.records} />
    </div>
  </div>`;
}
