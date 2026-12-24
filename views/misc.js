// 修改紀錄、管理辦法、設定
import { html, useState, useEffect, useMemo } from '../vendor/htm-preact.js';
import { api, isDemo, resetDemo } from '../api.js';
import {
  C, GROUPS, useApp, useAction, today, fmtTime, money,
  Icon, TentArt, Contour, Avatar, Field, PageHead, GroupSelect, Empty,
} from '../ui.js';

// ---------- 修改紀錄 ----------

const ACTION_STYLE = {
  record_create: ['#e2ecdd', '#1c4633'], record_update: ['#fbeadd', '#8f4413'], record_delete: ['#f9e4e0', '#8c2b20'],
  record_status: ['#dcebf7', '#24507e'], handover_pickup: ['#e0eff2', '#1f5a66'], handover_return: ['#e2ecdd', '#1c4633'],
  photo_upload: ['#ece4f5', '#53397e'], photo_delete: ['#f9e4e0', '#8c2b20'], incident_create: ['#fbeadd', '#8f4413'],
  incident_update: ['#fdf3d8', '#7a5b14'], incident_delete: ['#f9e4e0', '#8c2b20'], settings_update: ['#e8e4d8', '#5f6d62'],
  campsite_create: ['#e0eff2', '#1f5a66'], campsite_update: ['#fdf3d8', '#7a5b14'], campsite_delete: ['#f9e4e0', '#8c2b20'],
};

export function Audit() {
  const { version } = useApp();
  const [who, setWho] = useState('');
  const [kind, setKind] = useState('');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(30);
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    const timer = setTimeout(() => {
      api.listAuditLogs({ actorGroup: who, action: kind, query, limit, offset: 0 })
        .then((d) => { if (alive) { setData(d); setError(false); } })
        .catch(() => { if (alive) setError(true); })
        .finally(() => { if (alive) setLoading(false); });
    }, query ? 300 : 0);
    return () => { alive = false; clearTimeout(timer); };
  }, [who, kind, query, limit, retry, version]);
  const filtered = who !== '' || kind !== '' || query.trim() !== '';
  const clear = () => { setWho(''); setKind(''); setQuery(''); setLimit(30); };
  const logs = data ? data.logs : [];
  const total = data ? data.total : 0;
  return html`<div class="stack">
    <${PageHead} icon="history" title="修改紀錄"
      desc="每一次新增、修改、刪除、交接、照片與設定變更都會自動留痕，紀錄只能查看、不能修改或刪除。操作組別為使用者自行選擇。" />
    <div class="filters">
      <div class="grid2 always">
        <select class="input" aria-label="依操作組別篩選修改紀錄" value=${who} onChange=${(e) => { setWho(e.target.value); setLimit(30); }}>
          <option value="">全部操作組別</option>${GROUPS.map((g) => html`<option key=${g} value=${g}>${g}</option>`)}</select>
        <select class="input" aria-label="依動作類型篩選修改紀錄" value=${kind} onChange=${(e) => { setKind(e.target.value); setLimit(30); }}>
          <option value="">全部動作類型</option>${Object.entries(C.ACTION_LABEL).map(([k, v]) => html`<option key=${k} value=${k}>${v}</option>`)}</select>
      </div>
      <label class="search"><span class="sr">搜尋修改紀錄關鍵字</span><${Icon} name="search" cls="sm" />
        <input type="search" class="input" maxlength="100" placeholder="搜尋關鍵字（登記編號、營地、金額…）" value=${query}
          onInput=${(e) => { setQuery(e.target.value); setLimit(30); }} /></label>
    </div>
    ${!data && loading ? html`<div class="stack tight" aria-label="載入修改紀錄中">${[0, 1, 2].map((i) => html`<div key=${i} class="skeleton" style="height:76px"></div>`)}</div>`
      : error && !data ? html`<div class="empty"><b>載入修改紀錄失敗</b><p class="small">請檢查網路後再試一次。</p>
        <button type="button" class="btn sm" onClick=${() => setRetry((n) => n + 1)}>重新載入</button></div>`
      : logs.length === 0 ? html`<${Empty} title=${filtered ? '這個篩選條件下沒有紀錄' : '目前還沒有修改紀錄'}
        desc=${filtered ? '換個組別、動作類型或關鍵字再試試。' : '之後每一次新增、修改或刪除都會出現在這裡。'}
        actionLabel=${filtered ? '清除篩選' : undefined} onAction=${clear} />`
      : html`
        <p class="dim small">共 ${total} 筆，顯示最新 ${logs.length} 筆（時間為台北時間）</p>
        <ol class="timeline">
          ${logs.map((l) => {
            const [bg, fg] = ACTION_STYLE[l.action] || ['#e8e4d8', '#5f6d62'];
            return html`<li class="log" key=${l.id}>
              <${Avatar} group=${l.actorGroup} />
              <article>
                <div class="meta">
                  <span class="pill" style=${{ backgroundColor: bg, color: fg }}>${C.ACTION_LABEL[l.action] || l.action}</span>
                  <b>${l.actorGroup}</b>
                  <time><${Icon} name="clock" cls="sm" />${fmtTime(l.createdAt)}</time>
                </div>
                ${l.target ? html`<p><b>${l.target}</b></p>` : null}
                ${l.summary ? html`<p class="summary">${String(l.summary).split('→').map((part, i, all) => html`<span key=${i}>${part}${i < all.length - 1 ? html`<span class="arrow">→</span>` : null}</span>`)}</p>` : null}
              </article>
            </li>`;
          })}
        </ol>
        ${logs.length < total ? html`<button type="button" class="btn block" disabled=${loading} onClick=${() => setLimit((n) => n + 30)}>
          ${loading ? '載入中…' : `載入更多（還有 ${total - logs.length} 筆）`}</button>` : null}`}
  </div>`;
}

// ---------- 管理辦法 ----------

export function Rules() {
  const { state } = useApp();
  const custodian = state.settings.custodian || '＿＿（待設定）';
  const rules = [
    ['保管', `本帳由 8 組（${GROUPS.join('、')}）共同出資，每組所有權與使用權相同。平時固定保管於 ${custodian} 處，領取請提前 3 天約交接。保管人僅負責存放，不負自然耗損之責。發票、保固與原始配件清單建檔釘選於群組。`],
    ['登記', '使用前須在本空間填寫使用預約登記（表A）；未登記者不得領取。'],
    ['優先順序', '8 組團露 ＞ 多組共用（指 2 組以上共同持有人同行）＞ 個別使用；同級以登記先後為準。距出發 14 天內、或已付營位訂金並貼出證明者，檔期鎖定，高優先順位不得插隊取消。三天以上連假採輪流制，前一次連假使用者順位排後。'],
    ['外借', '共同持有人使用不收費。本人未到場，不得交給非持有人使用或出租；本人攜親友同行可以，但責任全由登記組承擔。'],
    ['交接', '領取與歸還都須填寫交接表（表B）並上傳照片清點配件。未回報而於下次使用才發現缺損，原則上由前一組釐清處理。'],
    ['使用紅線', '須落釘、拉營繩做好防風；帳內可明火烹煮，須保持通風、遠離帳布與易燃物並有人看顧，留意火星、蚊香、油煙與寵物抓咬；帳內禁止吸菸。'],
    ['清潔與濕收', '歸還前須清沙、擦拭、完全乾燥。濕收須於返家後 5 日內完成乾燥並通知保管人；連續降雨可送專業洗帳烘乾，費用由當次使用者負擔。兩次預約間建議預留至少 3 日緩衝。'],
    ['正常耗損與天災', '自然老化耗損由 8 組均分，營釘、營繩、修補貼片等小額耗材亦同，費用當次結清。已依規定固定仍因突發強風暴雨損壞，視為共同意外，均分修復費。'],
    ['人為損壞與遺失', '因保管或使用不當造成損壞、發霉、配件遺失，由責任組於 14 日內修復或補購同規格品，並拍照結案。無法修復需整頂重購時，依折舊現值賠償：現值＝購入價 ×（1 − 使用月數／60），最低殘值為購入價 20%；責任組只負擔其餘 7/8，不重複負擔自己那份。'],
    ['公用時遺失', '團露或多組共用期間遺失、且無法確認責任人時，先通報並保留 7 日尋回期；逾期未尋回，由當次參與組別均分補購同規格（全員團露即 8 組均分）。若想升級規格，差額另行協議。個別使用期間遺失則由該組全額補回，不適用本條。'],
    ['退出與決議', '退出者不得要求其餘成員退款買回；其他成員有優先承接權，無人承接時，經 6 組以上同意可轉讓外部友人，價格依第 9 條折舊現值議定，承接者須同意本辦法。一般事項 5 組以上同意即可決議；修改辦法、變賣、報廢等重大事項須 6 組以上同意。'],
  ];
  return html`<div class="stack">
    <section class="hero">
      <${Contour} />
      <div class="hero-in"><div class="hero-top">
        <div class="grow">
          <p class="eyebrow"><${Icon} name="book" cls="sm" />8 組共同遵守</p>
          <h1 style="font-size:clamp(22px,6vw,30px)">春山軒轅帳共同使用管理辦法</h1>
          <p class="sub">以公平使用、共同維護、責任分明及維持成員間良好情誼為原則，讓公共裝備能夠長久使用。</p>
          <div class="row wrap" style="margin-top:12px">${['公平使用', '共同維護', '責任分明'].map((t) => html`<span key=${t} class="hero-link" style="margin:0">${t}</span>`)}</div>
        </div>
        <${TentArt} />
      </div></div>
    </section>
    <ol class="rules">
      ${rules.map(([title, body], i) => html`<li class="rule" key=${title}><span class="n">${i + 1}</span><div><h3>${title}</h3><p>${body}</p></div></li>`)}
    </ol>
  </div>`;
}

// ---------- 設定 ----------

function Depreciation({ settings }) {
  const [price, setPrice] = useState(settings.purchasePrice != null ? String(settings.purchasePrice) : '');
  const [bought, setBought] = useState(settings.purchaseDate || '');
  const [base, setBase] = useState(today());
  const [group, setGroup] = useState(GROUPS[0]);
  const result = useMemo(() => {
    const p = Number(price);
    if (!price || !Number.isFinite(p) || p <= 0 || !bought || !base) return null;
    const a = new Date(`${bought}T00:00:00`), b = new Date(`${base}T00:00:00`);
    if (b < a) return null;
    const months = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth()) + (b.getDate() >= a.getDate() ? 0 : -1);
    const ratio = Math.max(0.2, 1 - months / 60);
    return { months, ratio, value: p * ratio, share: (p * ratio * 7) / 8 };
  }, [price, bought, base]);
  return html`<section class="card stack">
    <h3 class="card-title"><${Icon} name="sliders" />折舊試算（管理辦法第 9 條）</h3>
    <p class="dim small">現值＝購入價 ×（1 − 使用月數／60），最低殘值為購入價 20%；責任組只負擔其餘 7/8。</p>
    <div class="grid2">
      <${Field} label="購入價（NT$）"><input type="number" inputmode="numeric" min="0" class="input" value=${price} onInput=${(e) => setPrice(e.target.value)} /><//>
      <${Field} label="購入日期"><input type="date" class="input" value=${bought} onChange=${(e) => setBought(e.target.value)} /><//>
      <${Field} label="計算基準日"><input type="date" class="input" value=${base} onChange=${(e) => setBase(e.target.value)} /><//>
      <${Field} label="責任組"><${GroupSelect} label="責任組" value=${group} onChange=${setGroup} /><//>
    </div>
    ${result ? html`
      <p class="small">已使用 ${result.months} 個月，折舊後現值比例 ${(result.ratio * 100).toFixed(1)}%</p>
      <div class="calc">
        <div><span class="small dim">折舊現值</span><b>${money(result.value)}</b></div>
        <div><span class="small dim">${group} 應負擔（7/8）</span><b>${money(result.share)}</b></div>
      </div>` : html`<p class="dim small">填入購入價與購入日期後自動試算。</p>`}
  </section>`;
}

function InstallCard() {
  const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (standalone) return null;
  return html`<section class="card stack tight">
    <h3 class="card-title"><${Icon} name="phone" />裝到主畫面，像 App 一樣開</h3>
    <p class="small"><b>iPhone / iPad：</b>用 Safari 開這個網址 → 點下方「分享」按鈕 → 選「加入主畫面」。</p>
    <p class="small"><b>Mac：</b>用 Safari 開這個網址 → 選單列「檔案」→「加入 Dock」。Chrome 則是網址列右側的安裝圖示。</p>
    <p class="small"><b>Android：</b>用 Chrome 開這個網址 → 右上選單 →「加到主畫面」。</p>
  </section>`;
}

export function Settings() {
  const { state, toast, refresh } = useApp();
  const action = useAction();
  const s = state.settings;
  const [form, setForm] = useState({
    custodian: s.custodian, purchasePrice: s.purchasePrice != null ? String(s.purchasePrice) : '',
    purchaseDate: s.purchaseDate || '', accessories: s.accessories.map((a) => ({ ...a })),
  });
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setAcc = (idx, patch) => set({ accessories: form.accessories.map((a, i) => (i === idx ? { ...a, ...patch } : a)) });
  const save = () => action.run((actorGroup) => api.saveSettings({
    actorGroup, custodian: form.custodian,
    purchasePrice: form.purchasePrice.trim() === '' ? null : Math.round(Number(form.purchasePrice)),
    purchaseDate: form.purchaseDate || null,
    accessories: form.accessories.filter((a) => a.name.trim() !== ''),
  }), '設定已儲存');
  const reset = async () => { await resetDemo(); await refresh(); toast('示範資料已還原'); };
  return html`<div class="stack">
    <${PageHead} icon="sliders" title="設定" desc="保管人、購入資訊與原始配件清單，填好後首頁與交接表會自動帶入。" />
    <section class="card stack">
      <h3 class="card-title"><${Icon} name="tent" />保管與購入資訊</h3>
      <div class="grid3">
        <${Field} label="保管人（平時存放處）"><${GroupSelect} label="保管人" blank="尚未決定" value=${form.custodian} onChange=${(v) => set({ custodian: v })} /><//>
        <${Field} label="購入價（NT$）" hint="供折舊試算，未填不影響登記"><input type="number" inputmode="numeric" min="0" class="input"
          value=${form.purchasePrice} onInput=${(e) => set({ purchasePrice: e.target.value })} /><//>
        <${Field} label="購入日期"><input type="date" class="input" value=${form.purchaseDate} onChange=${(e) => set({ purchaseDate: e.target.value })} /><//>
      </div>
      <div class="stack tight">
        <b class="row"><${Icon} name="box" cls="sm" />原始配件清單與數量</b>
        <p class="dim small">依開箱清單填數量，之後每次交接會自動帶入清點。</p>
        ${form.accessories.map((a, i) => html`<div class="acc-row" key=${i}>
          <input class="input" aria-label=${`配件名稱 ${i + 1}`} maxlength="60" value=${a.name} onInput=${(e) => setAcc(i, { name: e.target.value })} />
          <input class="input" aria-label=${`${a.name || '配件'}原始數量`} placeholder="數量" inputmode="numeric" style="text-align:center"
            value=${a.qty} onInput=${(e) => setAcc(i, { qty: e.target.value })} />
          <button type="button" class="x" aria-label=${`移除配件 ${a.name}`} onClick=${() => set({ accessories: form.accessories.filter((_, j) => j !== i) })}>×</button>
        </div>`)}
        <button type="button" class="btn sm" style="justify-self:start" onClick=${() => set({ accessories: [...form.accessories, { name: '', qty: '' }] })}>
          <${Icon} name="plus" cls="sm" />新增配件</button>
      </div>
      ${action.error ? html`<p class="error" role="alert">${action.error}</p>` : null}
      <button type="button" class="btn primary" disabled=${action.busy} onClick=${save}>${action.busy ? '儲存中…' : '儲存設定'}</button>
    </section>
    <${Depreciation} settings=${s} />
    <a class="todo plain" href="#/rules">
      <span class="ic"><${Icon} name="book" /></span>
      <span class="grow"><b>共用管理辦法</b><span class="dim small">保管、登記、優先順序、損壞分攤的完整規則</span></span>
      <${Icon} name="chevron" cls="sm" />
    </a>
    <${InstallCard} />
    ${isDemo ? html`<section class="card stack tight">
      <h3 class="card-title"><${Icon} name="refresh" />示範模式</h3>
      <p class="dim small">目前還沒接上 Google 試算表，資料只存在這台裝置的瀏覽器裡，別人看不到。</p>
      <button type="button" class="btn sm" style="justify-self:start" onClick=${reset}>還原示範資料</button>
    </section>` : null}
  </div>`;
}
