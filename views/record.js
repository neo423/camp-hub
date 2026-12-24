// 預約登記（表A）、紀錄詳情、領取／歸還交接（表B）
import { html, useState, useMemo } from '../vendor/htm-preact.js';
import { api, uploadPhotos } from '../api.js';
import {
  C, GROUPS, useApp, useAction, today, fmtDate, fmtRange, go,
  Icon, Avatar, StatusPill, Field, PageHead, StepHead, GroupChips, GroupSelect, ConfirmBar, PhotoGrid, PhotoPicker,
} from '../ui.js';
import { IncidentCard } from './incident.js';

// ---------- 預約表單 ----------

export function RecordForm({ record, presetDate, presetCampsite }) {
  const { state, actor } = useApp();
  const action = useAction();
  const [form, setForm] = useState(() => (record ? {
    groupName: record.groupName, companions: record.companions, recordType: record.recordType,
    startDate: record.startDate, endDate: record.endDate, campsite: record.campsite,
    pickupDate: record.pickupDate, returnDate: record.returnDate, depositPaid: record.depositPaid, note: record.note,
  } : {
    groupName: actor || GROUPS[0], companions: [], recordType: 'single',
    startDate: presetDate || '', endDate: presetDate || '', campsite: presetCampsite || '', pickupDate: '', returnDate: '', depositPaid: false, note: '',
  }));
  const [confirm, setConfirm] = useState([]);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const excludeId = record ? record.id : null;
  const campNames = (state.campsites || []).map((c) => c.name).sort((a, b) => a.localeCompare(b, 'zh-Hant'));
  const overlaps = useMemo(() => {
    if (!form.startDate || !form.endDate || form.endDate < form.startDate) return [];
    return state.records.filter((r) => r.id !== excludeId && r.status !== 'cancelled' && r.status !== 'returned'
      && form.startDate <= r.endDate && r.startDate <= form.endDate);
  }, [state.records, form.startDate, form.endDate, excludeId]);

  const submit = async (allowConflict) => {
    if (!form.startDate || !form.endDate) return action.setError('請填使用起訖日期');
    if (form.endDate < form.startDate) return action.setError('使用結束日期不能早於開始日期');
    if (form.recordType === 'multi' && form.companions.length === 0) {
      return action.setError('多組共用請至少勾選一組同行組別（2 組以上共同持有人同行）');
    }
    const result = await action.run(async (actorGroup) => {
      const args = { ...form, actorGroup, allowConflict };
      return record ? api.updateRecord({ ...args, id: record.id }) : api.createRecord(args);
    });
    if (!result) return undefined;
    if (!result.ok) return setConfirm(result.conflicts);
    go(`/r/${record ? record.id : result.id}`);
    return undefined;
  };
  const setType = (t) => {
    if (t === 'all') set({ recordType: t, companions: GROUPS.filter((g) => g !== form.groupName) });
    else if (t === 'single') set({ recordType: t, companions: [] });
    else set({ recordType: t });
  };
  const setStart = (v) => set({ startDate: v, endDate: !form.endDate || form.endDate < v ? v : form.endDate });

  return html`<div class="stack">
    <${PageHead} icon="calendar" title=${record ? `編輯登記 ${record.code}` : '使用預約登記'}
      desc=${record ? '修改後會留下修改紀錄，日期重疊一樣會警告。' : '表A・先登記日期，領取與歸還時再拍照清點交接。'} />
    <section class="card">
      <${StepHead} n="1" title="誰要使用" desc="登記組別負責領取、清潔與歸還；多組共用指 2 組以上共同持有人同行。" />
      <div class="stack">
        <div class="field"><span class="label">登記組別</span>
          <${GroupChips} single selected=${form.groupName}
            onToggle=${(g) => set({ groupName: g, companions: form.recordType === 'all' ? GROUPS.filter((x) => x !== g) : form.companions.filter((x) => x !== g) })} /></div>
        <div class="field"><span class="label">使用類型</span>
          <div class="seg" role="radiogroup" aria-label="使用類型">
            ${Object.keys(C.TYPE_LABEL).map((t) => html`<button type="button" key=${t} role="radio" aria-checked=${String(form.recordType === t)} onClick=${() => setType(t)}>${C.TYPE_LABEL[t]}</button>`)}
          </div></div>
        ${form.recordType !== 'single' ? html`<div class="field"><span class="label">同行組別</span>
          <${GroupChips} selected=${form.companions} exclude=${form.groupName}
            onToggle=${(g) => set({ companions: form.companions.includes(g) ? form.companions.filter((x) => x !== g) : [...form.companions, g] })} />
          <span class="hint">多組共用指 2 組（含）以上共同持有人同行</span></div>` : null}
      </div>
    </section>
    <section class="card">
      <${StepHead} n="2" title="日期與營地" desc="日期重疊會即時警告；距出發 14 天內或已付訂金者檔期鎖定。" />
      <div class="stack">
        <div class="grid2 always">
          <${Field} label="使用開始日"><input type="date" class="input" value=${form.startDate} onChange=${(e) => setStart(e.target.value)} /><//>
          <${Field} label="使用結束日"><input type="date" class="input" value=${form.endDate} min=${form.startDate || undefined} onChange=${(e) => set({ endDate: e.target.value })} /><//>
        </div>
        ${overlaps.length ? html`<div class="alert" role="alert">
          <b><${Icon} name="alert" cls="sm" />日期與既有預約重疊</b>
          <ul>${overlaps.map((r) => html`<li key=${r.id}>${r.code}・${r.groupName}（${C.TYPE_LABEL[r.recordType]}）${fmtRange(r.startDate, r.endDate)}${r.depositPaid ? '・已付營位訂金（檔期鎖定）' : ''}</li>`)}</ul>
          <p class="small" style="margin-top:6px">依管理辦法：距出發 14 天內或已付訂金者檔期鎖定，高優先順位不得插隊。請先在群組協調。</p>
        </div>` : null}
        <${Field} label="營地" hint=${campNames.length ? html`可以從口袋名單選，也可以直接打。<a href="#/camps" style="text-decoration:underline">看營地名單</a>` : undefined}>
          <input class="input" maxlength="120" list="camp-names" autocomplete="off" placeholder="例：苗栗泰安 ○○營區" value=${form.campsite} onInput=${(e) => set({ campsite: e.target.value })} />
          <datalist id="camp-names">${campNames.map((n) => html`<option key=${n} value=${n}></option>`)}</datalist><//>
        <div class="grid2 always">
          <${Field} label="預計領取日" hint="領取請提前 3 天約交接"><input type="date" class="input" value=${form.pickupDate} onChange=${(e) => set({ pickupDate: e.target.value })} /><//>
          <${Field} label="預計歸還日"><input type="date" class="input" value=${form.returnDate} onChange=${(e) => set({ returnDate: e.target.value })} /><//>
        </div>
        <label class="toggle-row">
          <input type="checkbox" class="check" checked=${form.depositPaid} onChange=${(e) => set({ depositPaid: e.target.checked })} />
          <span><b>已付營位訂金</b><span class="dim small">勾選後檔期鎖定，其他組別不得插隊取消</span></span>
        </label>
      </div>
    </section>
    <section class="card">
      <${StepHead} n="3" title="備註" desc="交接時間、地點或其他要讓大家知道的事。" />
      <${Field} label="備註"><textarea class="input" rows="2" maxlength="1000" value=${form.note} onInput=${(e) => set({ note: e.target.value })}></textarea><//>
    </section>
    ${confirm.length ? html`<${ConfirmBar} busy=${action.busy} confirmLabel="仍要登記"
      message=${`與 ${confirm.map((c) => `${c.code}（${c.groupName}）`).join('、')} 日期重疊，確定仍要登記嗎？`}
      onConfirm=${() => { setConfirm([]); submit(true); }} onCancel=${() => setConfirm([])} />` : null}
    ${action.error ? html`<p class="error" role="alert">${action.error}</p>` : null}
    <div class="form-actions">
      <button type="button" class="btn primary lg" disabled=${action.busy} onClick=${() => submit(false)}>${action.busy ? '儲存中…' : record ? '儲存修改' : '送出登記'}</button>
      <button type="button" class="btn lg" onClick=${() => go(record ? `/r/${record.id}` : '/')}>取消</button>
    </div>
  </div>`;
}

// ---------- 交接 ----------

const OK_LABEL = { ok: '正常', abnormal: '異常' };

function Handover({ record, kind, existing, photos }) {
  const { state, actor, askActor } = useApp();
  const action = useAction();
  const title = kind === 'pickup' ? '領取交接' : '歸還交接';
  const blank = () => ({
    handoverDate: existing ? existing.handoverDate : today(),
    fromGroup: existing ? existing.fromGroup : (kind === 'pickup' ? state.settings.custodian : record.groupName),
    toGroup: existing ? existing.toGroup : (kind === 'pickup' ? record.groupName : state.settings.custodian),
    items: existing && existing.items.length ? existing.items.map((i) => ({ ...i }))
      : state.settings.accessories.map((a) => ({ name: a.name, qty: a.qty, checked: false })),
    fabricStatus: existing ? existing.fabricStatus : '', zipperOk: existing ? existing.zipperOk : '',
    frameOk: existing ? existing.frameOk : '', dried: existing ? existing.dried : '', anomalyNote: existing ? existing.anomalyNote : '',
  });
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState(blank);
  const [pending, setPending] = useState([]);
  const [progress, setProgress] = useState('');
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setItem = (idx, patch) => set({ items: form.items.map((it, i) => (i === idx ? { ...it, ...patch } : it)) });
  const open = () => { setForm(blank()); setPending([]); action.setError(''); setEditing(true); };
  const save = async () => {
    const ok = await action.run(async (actorGroup) => {
      setProgress('儲存交接中…');
      const { id } = await api.saveHandover({ actorGroup, recordId: record.id, kind, ...form });
      await uploadPhotos(actorGroup, 'handover', id, pending, (n, total) => setProgress(`上傳照片 ${n}/${total}…`));
    }, `${title}已儲存`);
    setProgress('');
    if (ok) { setEditing(false); setPending([]); }
  };
  const removePhoto = (p) => {
    if (!actor) return askActor();
    return action.run((actorGroup) => api.deletePhoto({ actorGroup, id: p.id }), '照片已刪除');
  };
  const allChecked = form.items.length > 0 && form.items.every((i) => i.checked);
  const select = (label, key, options) => html`<${Field} label=${label}>
    <select class="input" value=${form[key]} onChange=${(e) => set({ [key]: e.target.value })}>
      <option value="">未填</option>${options.map(([v, t]) => html`<option key=${v} value=${v}>${t}</option>`)}
    </select><//>`;

  return html`<section class="card stack" id=${`handover-${kind}`}>
    <div class="hand-head">
      <h3 class="card-title"><span class=${`hand-ic ${kind === 'return' ? 'ret' : ''}`}><${Icon} name=${kind === 'pickup' ? 'upload' : 'download'} /></span>
        ${title}${existing ? html`<span class="tag ok">${fmtDate(existing.handoverDate)}</span>` : html`<span class="tag">尚未填寫</span>`}</h3>
      ${!editing ? html`<button type="button" class=${`btn sm ${existing ? '' : 'primary'}`} onClick=${open}>${existing ? '編輯' : '填寫交接'}</button>` : null}
    </div>

    ${!editing && existing ? html`<div class="stack tight">
      <p class="small"><b>${existing.fromGroup || '—'} → ${existing.toGroup || '—'}</b>
        ${existing.fabricStatus ? `・布面：${C.FABRIC_LABEL[existing.fabricStatus]}` : ''}${existing.dried ? `・${existing.dried === 'yes' ? '已乾燥' : '未乾燥'}` : ''}</p>
      <div class="item-tags">${existing.items.map((it, i) => html`<span key=${i} class=${it.checked ? '' : 'no'}>${it.checked ? '✓' : '✗'} ${it.name}${it.qty ? ` ×${it.qty}` : ''}</span>`)}</div>
      ${existing.zipperOk === 'abnormal' || existing.frameOk === 'abnormal' ? html`<p class="error">${existing.zipperOk === 'abnormal' ? '拉鍊異常 ' : ''}${existing.frameOk === 'abnormal' ? '骨架／氣柱異常' : ''}</p>` : null}
      ${existing.anomalyNote ? html`<p class="small">異常說明：${existing.anomalyNote}</p>` : null}
      <${PhotoGrid} photos=${photos} onDelete=${removePhoto} />
      ${photos.length === 0 ? html`<p class="dim small">尚無照片，請編輯補上交接照片。</p>` : null}
    </div>` : null}
    ${!editing && !existing ? html`<p class="dim small">${kind === 'pickup' ? '領取時清點配件並拍照，之後有爭議才能對照。' : '歸還前確認清潔、乾燥與配件完整，拍照後才算交接完成。'}</p>` : null}

    ${editing ? html`<div class="stack">
      <div class="grid3">
        <${Field} label="交接日期"><input type="date" class="input" value=${form.handoverDate} onChange=${(e) => set({ handoverDate: e.target.value })} /><//>
        <${Field} label="交出組"><${GroupSelect} label="交出組" blank="未填" value=${form.fromGroup} onChange=${(v) => set({ fromGroup: v })} /><//>
        <${Field} label="接收組"><${GroupSelect} label="接收組" blank="未填" value=${form.toGroup} onChange=${(v) => set({ toGroup: v })} /><//>
      </div>
      <div class="stack tight">
        <div class="row between"><b>配件逐項清點</b>
          <button type="button" class="btn sm" onClick=${() => set({ items: form.items.map((i) => ({ ...i, checked: !allChecked })) })}>
            <${Icon} name="check" cls="sm" />${allChecked ? '全部取消' : '全部到齊'}</button></div>
        <div class="items">
          ${form.items.map((it, i) => html`<div class=${`item ${it.checked ? 'on' : ''}`} key=${i}>
            <label><input type="checkbox" class="check" checked=${it.checked} onChange=${(e) => setItem(i, { checked: e.target.checked })} />
              <span class="truncate">${it.name}</span></label>
            <input class="input qty" aria-label=${`${it.name}數量`} placeholder="數量" inputmode="numeric" value=${it.qty} onInput=${(e) => setItem(i, { qty: e.target.value })} />
          </div>`)}
        </div>
        ${form.items.length === 0 ? html`<p class="dim small">還沒有配件清單，可先到「設定」填上原始配件。</p>` : null}
      </div>
      <div class="grid4">
        ${select('布面狀態', 'fabricStatus', Object.entries(C.FABRIC_LABEL))}
        ${select('是否已乾燥', 'dried', [['yes', '已乾燥'], ['no', '未乾燥（濕收）']])}
        ${select('拉鍊', 'zipperOk', Object.entries(OK_LABEL))}
        ${select('骨架／氣柱', 'frameOk', Object.entries(OK_LABEL))}
      </div>
      ${kind === 'return' && (form.dried === 'no' || form.fabricStatus === 'wet') ? html`<p class="alert">濕收提醒：返家後 5 日內完成乾燥並通知保管人；連續降雨可送專業洗帳烘乾，費用由當次使用者負擔。此筆會標記為「待乾燥」。</p>` : null}
      <${Field} label="異常說明"><textarea class="input" rows="2" maxlength="1000" placeholder="沒有異常可留空；有缺損請當下寫明"
        value=${form.anomalyNote} onInput=${(e) => set({ anomalyNote: e.target.value })}></textarea><//>
      <div class="stack tight">
        <b class="row"><${Icon} name="camera" cls="sm" />交接照片（必拍 3 類）</b>
        <p class="dim small">①收納袋與整體外觀 ②配件攤開清點 ③已知損傷特寫（沒有損傷也要拍布面近照）。領取與歸還拍同角度，方便對照。</p>
        <${PhotoGrid} photos=${photos} onDelete=${removePhoto} />
        <${PhotoPicker} pending=${pending} setPending=${setPending} categories=${['overall', 'items', 'damage']} required />
      </div>
      ${action.error ? html`<p class="error" role="alert">${action.error}</p>` : null}
      <div class="form-actions">
        <button type="button" class="btn primary" disabled=${action.busy} onClick=${save}>${action.busy ? progress || '儲存中…' : `儲存${title}`}</button>
        <button type="button" class="btn" disabled=${action.busy} onClick=${() => setEditing(false)}>取消</button>
      </div>
    </div>` : null}
  </section>`;
}

// ---------- 紀錄詳情 ----------

const FLOW = ['reserved', 'picked_up', 'in_use', 'pending_dry', 'returned'];
const FLOW_LABEL = { reserved: '預約中', picked_up: '已領取', in_use: '使用中', pending_dry: '乾燥維修', returned: '已歸還' };

function NextStep({ record, pickup, giveBack, setStatus, busy }) {
  const jump = (id) => () => { const el = document.getElementById(id); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  let step = null;
  if (record.status === 'reserved') {
    step = { title: '下一步：領取時填寫領取交接', desc: '清點配件並拍照，儲存後會自動標記為「已領取」。', label: '去填領取交接', onClick: jump('handover-pickup') };
  } else if (record.status === 'picked_up') {
    step = { title: '已領取，出發露營去', desc: '開始使用時標記一下，大家就知道帳篷在外面。', label: '標記為使用中', onClick: () => setStatus('in_use') };
  } else if (record.status === 'in_use') {
    step = { title: '下一步：歸還時填寫歸還交接', desc: '確認清潔、乾燥與配件完整，拍照後才算交接完成。', label: '去填歸還交接', onClick: jump('handover-return') };
  } else if (record.status === 'pending_dry') {
    step = { warn: true, title: '待乾燥：返家後 5 日內完成', desc: '乾燥完成並通知保管人後，標記為已歸還確認。', label: '已乾燥，完成歸還', onClick: () => setStatus('returned') };
  } else if (record.status === 'pending_repair') {
    step = { warn: true, title: '待維修：修復完成後拍照確認', desc: '相關的異常通報結案後，標記為已歸還確認。', label: '已修復，完成歸還', onClick: () => setStatus('returned') };
  }
  if (!step) return null;
  if (record.status === 'reserved' && pickup) step = { ...step, title: '已填領取交接', desc: '如果已經領走，可以直接標記。', label: '標記為已領取', onClick: () => setStatus('picked_up') };
  if (record.status === 'in_use' && giveBack) step = null;
  if (!step) return null;
  return html`<div class=${`nextstep ${step.warn ? 'warn' : ''}`}>
    <div class="txt"><b>${step.title}</b><small>${step.desc}</small></div>
    <button type="button" class=${`btn ${step.warn ? 'warn' : 'primary'}`} disabled=${busy} onClick=${step.onClick}>${step.label}</button>
  </div>`;
}

export function RecordDetail({ record }) {
  const { state, toast } = useApp();
  const action = useAction();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const pickup = state.handovers.find((h) => h.recordId === record.id && h.kind === 'pickup');
  const giveBack = state.handovers.find((h) => h.recordId === record.id && h.kind === 'return');
  const photosOf = (h) => (h ? state.photos.filter((p) => p.ownerType === 'handover' && p.ownerId === h.id) : []);
  const incidents = state.incidents.filter((i) => i.recordId === record.id);
  const flowIndex = FLOW.indexOf(record.status === 'pending_repair' ? 'pending_dry' : record.status);
  const warn = record.status === 'pending_dry' || record.status === 'pending_repair';
  const setStatus = (status) => action.run((actorGroup) => api.setRecordStatus({ actorGroup, id: record.id, status }), `已標記為${C.STATUS_LABEL[status]}`);
  const remove = async () => {
    const ok = await action.run((actorGroup) => api.deleteRecord({ actorGroup, id: record.id }), '紀錄已刪除');
    if (ok) go('/');
  };
  const share = async () => {
    const text = [
      `【春山軒轅帳】${record.groupName}・${C.TYPE_LABEL[record.recordType]}`,
      `日期：${fmtRange(record.startDate, record.endDate)}`,
      record.campsite ? `營地：${record.campsite}` : '',
      record.companions.length ? `同行：${record.companions.join('、')}` : '',
      record.pickupDate ? `預計領取：${fmtDate(record.pickupDate)}` : '',
      record.returnDate ? `預計歸還：${fmtDate(record.returnDate)}` : '',
      record.depositPaid ? '已付營位訂金（檔期鎖定）' : '',
      record.note ? `備註：${record.note}` : '',
      `編號：${record.code}`,
    ].filter(Boolean).join('\n');
    try {
      if (navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); toast('已複製，可以貼到群組'); }
    } catch { /* 使用者取消分享 */ }
  };

  return html`<div class="stack">
    <a class="back" href="#/"><${Icon} name="chevron" cls="sm" />回紀錄列表</a>
    <section class="card pad-lg stack">
      <div class="row between" style="align-items:flex-start">
        <div class="row grow"><${Avatar} group=${record.groupName} size="lg" />
          <div class="grow"><p class="mono dim">${record.code}</p>
            <h2 style="font-size:21px;line-height:1.35">${record.groupName}・${C.TYPE_LABEL[record.recordType]}</h2></div></div>
        <${StatusPill} status=${record.status} />
      </div>
      ${record.status !== 'cancelled' ? html`<ol class=${`flow ${warn ? 'warn' : ''}`} aria-label="使用狀態流程">
        ${FLOW.map((s, i) => html`<li key=${s} class=${`${i <= flowIndex ? 'done' : ''} ${i === flowIndex ? 'now' : ''}`}>
          <i></i>${FLOW_LABEL[s]}</li>`)}
      </ol>` : null}
      <${NextStep} record=${record} pickup=${pickup} giveBack=${giveBack} setStatus=${setStatus} busy=${action.busy} />
      <dl class="facts">
        <div><dt>使用日期</dt><dd>${fmtRange(record.startDate, record.endDate)}</dd></div>
        <div><dt>營地</dt><dd>${record.campsite || '—'}</dd></div>
        <div><dt>同行組別</dt><dd>${record.companions.length ? record.companions.join('、') : '—'}</dd></div>
        <div><dt>營位訂金</dt><dd>${record.depositPaid ? '已付（檔期鎖定）' : '未付／未填'}</dd></div>
        <div><dt>預計領取</dt><dd>${fmtDate(record.pickupDate)}</dd></div>
        <div><dt>預計歸還</dt><dd>${fmtDate(record.returnDate)}</dd></div>
      </dl>
      ${record.note ? html`<p class="alert info">備註：${record.note}</p>` : null}
      <div class="row wrap">
        <a class="btn sm" href=${`#/r/${record.id}/edit`}>編輯登記</a>
        <a class="btn sm" href=${`#/incident/new?r=${record.id}`}><${Icon} name="alert" cls="sm" />異常通報</a>
        <button type="button" class="btn sm" onClick=${share}><${Icon} name="share" cls="sm" />分享到群組</button>
        <button type="button" class="btn sm danger" onClick=${() => setConfirmDelete(true)}>刪除紀錄</button>
      </div>
      ${confirmDelete ? html`<${ConfirmBar} danger busy=${action.busy} confirmLabel="確定刪除"
        message="確定刪除這筆紀錄？交接與照片會一併刪除，異常通報會保留但解除綁定。"
        onConfirm=${remove} onCancel=${() => setConfirmDelete(false)} />` : null}
      ${action.error ? html`<p class="error" role="alert">${action.error}</p>` : null}
      <details>
        <summary class="dim small" style="cursor:pointer;font-weight:600">手動調整狀態</summary>
        <div class="chips" style="margin-top:10px">
          ${Object.keys(C.STATUS_LABEL).filter((s) => s !== record.status).map((s) => html`<button type="button" key=${s} class="chip plain" disabled=${action.busy} onClick=${() => setStatus(s)}>標記為${C.STATUS_LABEL[s]}</button>`)}
        </div>
      </details>
    </section>

    <${Handover} key=${`p${record.id}`} record=${record} kind="pickup" existing=${pickup} photos=${photosOf(pickup)} />
    <${Handover} key=${`g${record.id}`} record=${record} kind="return" existing=${giveBack} photos=${photosOf(giveBack)} />

    ${photosOf(pickup).length && photosOf(giveBack).length ? html`<section class="card stack">
      <h3 class="card-title"><${Icon} name="camera" />領取 vs 歸還照片對照</h3>
      <div class="compare">
        <div class="stack tight"><b class="small dim">領取時</b><${PhotoGrid} photos=${photosOf(pickup)} /></div>
        <div class="stack tight"><b class="small dim">歸還時</b><${PhotoGrid} photos=${photosOf(giveBack)} /></div>
      </div>
    </section>` : null}

    ${incidents.length ? html`<section class="stack tight">
      <h3 class="section-title">這筆的異常通報</h3>
      ${incidents.map((i) => html`<${IncidentCard} key=${i.id} incident=${i} record=${record} />`)}
    </section>` : null}
  </div>`;
}
