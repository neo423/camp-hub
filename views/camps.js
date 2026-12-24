// 營地口袋名單：大家去過或想去的營地，以及軒轅帳放不放得下
import { html, useState, useMemo } from '../vendor/htm-preact.js';
import { api } from '../api.js';
import {
  C, useApp, useAction, fmtRange, fmtTime, go,
  Icon, Avatar, StatusPill, Field, PageHead, StepHead, ConfirmBar, Empty,
} from '../ui.js';
import { toCampsite, reviewsUrl } from '../roster.js';
import { CampSheet } from './pick.js';

// 這個功能上線前快取下來的資料沒有營地清單，一律當成空的
export const campList = (state) => (state && Array.isArray(state.campsites) ? state.campsites : []);

const norm = (s) => String(s || '').trim().toLowerCase();

// 預約的營地欄位是自由輸入，只要包含名單上的名稱就算同一個營地（例如「宜蘭-哇芭萊」對上「哇芭萊」）
export function recordsAt(state, camp) {
  const name = norm(camp.name);
  if (name.length < 2) return [];
  return state.records.filter((r) => r.status !== 'cancelled' && norm(r.campsite).includes(name))
    .sort((a, b) => b.startDate.localeCompare(a.startDate));
}

function mapHref(c) {
  if (c.mapUrl) return c.mapUrl;
  const query = [c.name, c.address || c.county, '露營'].filter(Boolean).join(' ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

const FIT_TAG = { yes: 'ok', tight: 'warn', no: 'danger' };

function Stars({ value }) {
  if (!value) return null;
  return html`<span class="stars" role="img" aria-label=${`評分 ${value} 分，滿分 5 分`}>${'★'.repeat(value)}<i>${'★'.repeat(5 - value)}</i></span>`;
}
function Tags({ camp, visits }) {
  return html`<span class="camp-tags">
    <span class=${`tag ${camp.visit === 'visited' ? 'ok' : ''}`}>${C.VISIT_LABEL[camp.visit]}</span>
    <${Stars} value=${camp.rating} />
    ${camp.tentFit ? html`<span class=${`tag ${FIT_TAG[camp.tentFit]}`}>軒轅帳${C.FIT_LABEL[camp.tentFit]}</span>` : null}
    ${visits ? html`<span class="tag">預約過 ${visits} 次</span>` : null}
  </span>`;
}
export function ExtLink({ href, icon, children, cls = '' }) {
  return html`<a class=${`btn sm ${cls}`} href=${href} target="_blank" rel="noopener noreferrer"><${Icon} name=${icon} cls="sm" />${children}</a>`;
}

// 營地頁的兩個子頁：大家的口袋名單、官方名冊搜尋
export function CampTabs({ current }) {
  return html`<nav class="seg" aria-label="營地分類">
    <a href="#/camps" aria-current=${current === 'camps' ? 'page' : undefined}>口袋名單</a>
    <a href="#/camps/find" aria-current=${current === 'find' ? 'page' : undefined}>找營地</a>
  </nav>`;
}

// ---------- 列表 ----------

export function Camps() {
  const { state } = useApp();
  const all = campList(state);
  const [visit, setVisit] = useState('all');
  const [county, setCounty] = useState('all');
  const [fitOnly, setFitOnly] = useState(false);
  const [query, setQuery] = useState('');
  const q = norm(query);
  const counties = C.COUNTIES.filter((x) => all.some((c) => c.county === x));
  const visitsOf = useMemo(() => new Map(all.map((c) => [c.id, recordsAt(state, c).length])), [all, state.records]);
  const shown = all.filter((c) => (visit === 'all' || c.visit === visit)
    && (county === 'all' || c.county === county)
    && (!fitOnly || c.tentFit === 'yes')
    && (q === '' || norm([c.name, c.county, c.address, c.note].join(' ')).includes(q)))
    .sort((a, b) => (b.rating || 0) - (a.rating || 0) || a.name.localeCompare(b.name, 'zh-Hant'));
  const filtered = visit !== 'all' || county !== 'all' || fitOnly || q !== '';
  const clear = () => { setVisit('all'); setCounty('all'); setFitOnly(false); setQuery(''); };
  const count = (v) => (v === 'all' ? all.length : all.filter((c) => c.visit === v).length);

  return html`<div class="stack">
    <${PageHead} title="營地" desc="大家去過和想去的地方，軒轅帳放不放得下一看就知道。">
      <a class="btn primary sm" href="#/camp/new"><${Icon} name="plus" cls="sm" />新增營地</a>
    <//>
    <${CampTabs} current="camps" />
    ${all.length === 0 ? html`<${Empty} title="名單還是空的"
      desc="把去過、覺得不錯，或一直想去的營地加進來，順手記下營位大小。也可以到「找營地」從官方名冊挑。"
      actionLabel="新增第一個營地" onAction=${() => go('/camp/new')} />` : html`
      <div class="filters">
        <div class="grid2">
          <label class="search"><span class="sr">搜尋營地</span><${Icon} name="search" cls="sm" />
            <input type="search" class="input" placeholder="搜尋名稱、縣市或備註" value=${query} onInput=${(e) => setQuery(e.target.value)} /></label>
          <select class="input" aria-label="依縣市篩選" value=${county} onChange=${(e) => setCounty(e.target.value)}>
            <option value="all">全部縣市</option>${counties.map((x) => html`<option key=${x} value=${x}>${x}</option>`)}
          </select>
        </div>
        <div class="hscroll" role="group" aria-label="篩選營地">
          ${['all', 'visited', 'want'].map((v) => html`<button type="button" key=${v} class="chip plain" aria-pressed=${String(visit === v)} onClick=${() => setVisit(v)}>
            ${v === 'all' ? '全部' : C.VISIT_LABEL[v]}<span class="count">${count(v)}</span></button>`)}
          <button type="button" class="chip plain" aria-pressed=${String(fitOnly)} onClick=${() => setFitOnly(!fitOnly)}>
            <${Icon} name="tent" cls="sm" />軒轅帳放得下</button>
        </div>
      </div>
      ${shown.length === 0 ? html`<${Empty} title="這個篩選條件下沒有營地" desc="換個縣市、狀態或關鍵字再試試。"
        actionLabel=${filtered ? '清除篩選' : undefined} onAction=${clear} />`
        : html`<div class="lines">${shown.map((c) => html`<a class="camp" key=${c.id} href=${`#/camp/${c.id}`}>
          <${Icon} name="pin" cls="lg" />
          <span class="camp-body">
            <b class="truncate">${c.name}</b>
            <span class="dim small truncate">${[c.county, c.altitude != null ? `海拔 ${c.altitude} 公尺` : '', c.pitchSize ? `營位 ${c.pitchSize}` : ''].filter(Boolean).join('・') || '尚未填寫細節'}</span>
            <${Tags} camp=${c} visits=${visitsOf.get(c.id)} />
          </span>
          <${Icon} name="chevron" cls="sm" />
        </a>`)}</div>`}
    `}
  </div>`;
}

// ---------- 詳情 ----------

export function CampDetail({ camp }) {
  const { state } = useApp();
  const action = useAction();
  const [confirm, setConfirm] = useState(false);
  const records = recordsAt(state, camp);
  const facts = [
    ['縣市', camp.county],
    ['海拔', camp.altitude != null ? `${camp.altitude} 公尺` : ''],
    ['營位大小', camp.pitchSize],
    ['適合組數', camp.capacity],
    ['地址', camp.address],
  ].filter(([, v]) => v);
  const remove = async () => {
    const ok = await action.run((actorGroup) => api.deleteCampsite({ actorGroup, id: camp.id }), '營地已從名單移除');
    if (ok) go('/camps');
  };
  return html`<div class="stack">
    <a class="back" href="#/camps"><${Icon} name="chevron" cls="sm" />營地名單</a>
    <section class="block stack">
      <div class="row between" style="align-items:flex-start">
        <h1>${camp.name}</h1>
        <a class="btn sm" href=${`#/camp/${camp.id}/edit`}>編輯</a>
      </div>
      <${Tags} camp=${camp} visits=${records.length} />
      ${facts.length || camp.phone ? html`<dl class="facts">
        ${facts.map(([k, v]) => html`<div key=${k}><dt>${k}</dt><dd>${v}</dd></div>`)}
        ${camp.phone ? html`<div><dt>電話</dt><dd><a href=${`tel:${camp.phone.replace(/[^\d+#*]/g, '')}`} style="text-decoration:underline">${camp.phone}</a></dd></div>` : null}
      </dl>` : html`<p class="dim small">還沒有填細節。去過的人可以按「編輯」補上營位大小和軒轅帳放不放得下。</p>`}
      ${camp.note ? html`<p class="camp-note">${camp.note}</p>` : null}
      <div class="row wrap">
        <${ExtLink} href=${reviewsUrl(camp.name, camp.address || camp.county)} icon="camera">Google 評價和照片<//>
        <${ExtLink} href=${mapHref(camp)} icon="pin">Google 地圖<//>
        ${camp.bookingUrl ? html`<${ExtLink} href=${camp.bookingUrl} icon="calendar">訂位頁<//>` : null}
        ${camp.website ? html`<${ExtLink} href=${camp.website} icon="share">官網<//>` : null}
      </div>
      <a class="btn go" href=${`#/new?c=${encodeURIComponent(camp.name)}`}><${Icon} name="plus" cls="sm" />用這個營地預約帳篷</a>
    </section>
    <section class="block stack tight">
      <h3 class="card-title"><${Icon} name="history" />這個營地的預約紀錄</h3>
      ${records.length ? records.map((r) => html`<a class="cal-item" key=${r.id} href=${`#/r/${r.id}`}>
        <${Avatar} group=${r.groupName} size="sm" />
        <span class="grow truncate"><b>${r.groupName}</b>・${fmtRange(r.startDate, r.endDate)}</span>
        <${StatusPill} status=${r.status} />
      </a>`) : html`<p class="dim small">還沒有預約登記用過這個營地。預約時營地欄位選這個名稱，就會自動列在這裡。</p>`}
    </section>
    <p class="dim tiny">${camp.addedBy ? `${camp.addedBy} 新增・` : ''}最後更新 ${fmtTime(camp.updatedAt)}</p>
    ${confirm ? html`<${ConfirmBar} danger busy=${action.busy} confirmLabel="確定移除"
      message=${`確定把「${camp.name}」從名單移除？預約紀錄不會受影響。`} onConfirm=${remove} onCancel=${() => setConfirm(false)} />`
      : html`<button type="button" class="btn sm danger" style="justify-self:start" onClick=${() => setConfirm(true)}>從名單移除</button>`}
    ${action.error ? html`<p class="error" role="alert">${action.error}</p>` : null}
  </div>`;
}

// ---------- 新增／編輯 ----------

export function CampForm({ camp }) {
  const { state } = useApp();
  const action = useAction();
  const [picking, setPicking] = useState(false);
  const [form, setForm] = useState(() => (camp ? {
    name: camp.name, county: camp.county, address: camp.address, phone: camp.phone,
    altitude: camp.altitude != null ? String(camp.altitude) : '', visit: camp.visit, rating: camp.rating || 0,
    tentFit: camp.tentFit, pitchSize: camp.pitchSize, capacity: camp.capacity || '',
    mapUrl: camp.mapUrl, bookingUrl: camp.bookingUrl, website: camp.website, note: camp.note,
  } : {
    name: '', county: '', address: '', phone: '', altitude: '', visit: 'want', rating: 0,
    tentFit: '', pitchSize: '', capacity: '', mapUrl: '', bookingUrl: '', website: '', note: '',
  }));
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const text = (key, max) => ({ class: 'input', maxlength: max, value: form[key], onInput: (e) => set({ [key]: e.target.value }) });
  const done = (id) => go(id ? `/camp/${id}` : '/camps');
  // 名冊有的欄位才帶入，自己填的評分、營位大小和備註都留著
  const fill = (c, roster) => {
    const { name, county, address, phone, altitude, mapUrl, bookingUrl, website, note } = toCampsite(c, campList(state), roster.updated);
    set({ name, county, address, phone, altitude: String(altitude), mapUrl, bookingUrl, website, note: form.note.trim() && !form.note.startsWith('觀光署名冊') ? form.note : note });
    setPicking(false);
  };
  const save = async () => {
    if (!form.name.trim()) return action.setError('請填營地名稱');
    const result = await action.run(async (actorGroup) => {
      const args = { ...form, actorGroup };
      return camp ? api.updateCampsite({ ...args, id: camp.id }) : api.createCampsite(args);
    }, camp ? '營地已更新' : '已加入口袋名單');
    if (result) done(result.id);
    return undefined;
  };

  return html`<div class="stack">
    <${PageHead} title=${camp ? `編輯營地` : '新增營地'}
      desc=${camp ? '修改後會留下修改紀錄。' : '只有名稱必填，其他想到再補。'} />
    <section class="block">
      <${StepHead} n="1" title="哪個營地" desc="名稱請用大家平常叫的名字，預約時才對得起來。" />
      <div class="stack">
        ${camp ? null : html`<button type="button" class="btn" onClick=${() => setPicking(true)}><${Icon} name="search" cls="sm" />從全台名冊挑，自動帶入資料</button>`}
        <${Field} label="營地名稱"><input ...${text('name', 80)} placeholder="例：哇芭萊露營區" /><//>
        <div class="grid2 always">
          <${Field} label="縣市"><select class="input" value=${form.county} onChange=${(e) => set({ county: e.target.value })}>
            <option value="">未填</option>${C.COUNTIES.map((x) => html`<option key=${x} value=${x}>${x}</option>`)}</select><//>
          <${Field} label="海拔（公尺）"><input type="number" inputmode="numeric" min="0" max="4000" class="input" placeholder="未知可留空"
            value=${form.altitude} onInput=${(e) => set({ altitude: e.target.value })} /><//>
        </div>
        <${Field} label="地址或位置"><input ...${text('address', 200)} placeholder="例：宜蘭縣大同鄉○○路 1 號" /><//>
        <${Field} label="電話"><input type="tel" ...${text('phone', 40)} /><//>
      </div>
    </section>
    <section class="block">
      <${StepHead} n="2" title="適不適合我們" desc="軒轅帳很大，營位夠不夠是選營地的關鍵。" />
      <div class="stack">
        <div class="field"><span class="label">去過了嗎</span>
          <div class="seg" role="radiogroup" aria-label="去過了嗎">
            ${Object.keys(C.VISIT_LABEL).map((v) => html`<button type="button" key=${v} role="radio" aria-checked=${String(form.visit === v)} onClick=${() => set({ visit: v })}>${C.VISIT_LABEL[v]}</button>`)}
          </div></div>
        ${form.visit === 'visited' ? html`<div class="field"><span class="label">評分</span>
          <div class="rate" role="radiogroup" aria-label="評分">
            ${[1, 2, 3, 4, 5].map((n) => html`<button type="button" key=${n} role="radio" aria-checked=${String(form.rating === n)}
              aria-label=${`${n} 分`} class=${form.rating >= n ? 'on' : ''} onClick=${() => set({ rating: form.rating === n ? 0 : n })}>★</button>`)}
            <span class="dim small">${form.rating ? `${form.rating} 分` : '還沒評分'}</span>
          </div></div>` : null}
        <div class="field"><span class="label">軒轅帳放得下嗎</span>
          <div class="seg" role="radiogroup" aria-label="軒轅帳放得下嗎">
            <button type="button" role="radio" aria-checked=${String(form.tentFit === '')} onClick=${() => set({ tentFit: '' })}>不確定</button>
            ${Object.keys(C.FIT_LABEL).map((v) => html`<button type="button" key=${v} role="radio" aria-checked=${String(form.tentFit === v)} onClick=${() => set({ tentFit: v })}>${C.FIT_LABEL[v]}</button>`)}
          </div></div>
        <div class="grid2 always">
          <${Field} label="營位大小"><input ...${text('pitchSize', 80)} placeholder="例：6×8 公尺 碎石" /><//>
          <${Field} label="適合組數"><input ...${text('capacity', 40)} placeholder="例：3–4 組" /><//>
        </div>
        <${Field} label="備註"><textarea class="input" rows="3" maxlength="1000" placeholder="例：C 區最平，有雨棚；衛浴乾淨；最後 2 公里路窄"
          value=${form.note} onInput=${(e) => set({ note: e.target.value })}></textarea><//>
      </div>
    </section>
    <section class="block">
      <${StepHead} n="3" title="連結" desc="都可以留空。沒貼地圖連結時，會自動用名稱去 Google 地圖搜尋。" />
      <div class="stack">
        <${Field} label="Google 地圖連結"><input type="url" inputmode="url" ...${text('mapUrl', 500)} placeholder="https://maps.app.goo.gl/…" /><//>
        <${Field} label="訂位頁連結"><input type="url" inputmode="url" ...${text('bookingUrl', 500)} placeholder="https://…" /><//>
        <${Field} label="官網或粉專"><input type="url" inputmode="url" ...${text('website', 500)} placeholder="https://…" /><//>
      </div>
    </section>
    <div class="form-actions">
      ${action.error ? html`<p class="error" role="alert">${action.error}</p>` : null}
      <button type="button" class="btn lg" disabled=${action.busy} onClick=${() => done(camp && camp.id)}>取消</button>
      <button type="button" class="btn go lg" disabled=${action.busy} onClick=${save}>${action.busy ? '儲存中…' : camp ? '儲存修改' : '加入名單'}</button>
    </div>
    ${picking ? html`<${CampSheet} adding list=${campList(state)} onPick=${fill}
      onCustom=${(name) => { set({ name }); setPicking(false); }} onClose=${() => setPicking(false)} />` : null}
  </div>`;
}
