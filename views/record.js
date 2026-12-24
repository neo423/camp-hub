// 預約登記（表A）、紀錄詳情、領取／歸還交接（表B）
import { html, useState, useMemo } from '../vendor/htm-preact.js';
import { api, uploadPhotos } from '../api.js';
import {
  C, GROUPS, useApp, useAction, today, fmtDate, fmtRange, weekday, go, MonthGrid,
  Icon, Avatar, StatusPill, Field, PageHead, StepHead, GroupChips, GroupSelect, ConfirmBar, PhotoGrid, PhotoPicker,
} from '../ui.js';
import { IncidentCard } from './incident.js';
import { CampSheet, placeName } from './pick.js';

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
  const [picking, setPicking] = useState(false);
  const setCamp = (campsite) => { set({ campsite }); setPicking(false); };
  const overlaps = useMemo(() => {
    if (!form.startDate || !form.endDate || form.endDate < form.startDate) return [];
    return state.records.filter((r) => r.id !== excludeId && r.status !== 'cancelled' && r.status !== 'returned'
      && form.startDate <= r.endDate && r.startDate <= form.endDate);
  }, [state.records, form.startDate, form.endDate, excludeId]);

  const submit = async (allowConflict) => {
    if (!form.startDate || !form.endDate) return action.setError(form.startDate ? '還沒選結束的日子' : '還沒選日期，請在月曆上點開始和結束的日子');
    if (form.endDate < form.startDate) return action.setError('結束的日子不能比開始早');
    if (form.recordType === 'multi' && form.companions.length === 0) {
      return action.setError('多組共用要再選至少一組');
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
  // 第一下選開始日，第二下選結束日；選好之後再點就重新開始
  const pick = (iso) => {
    if (!form.startDate || form.endDate || iso < form.startDate) set({ startDate: iso, endDate: '' });
    else set({ endDate: iso });
  };
  const nights = form.startDate && form.endDate ? Math.round((new Date(form.endDate) - new Date(form.startDate)) / 86400000) : 0;
  const day = (iso) => `${fmtDate(iso)}（${weekday(iso)}）`;
  const hasExtra = Boolean(form.pickupDate || form.returnDate || form.note);

  return html`<div class="stack loose">
    <${PageHead} title=${record ? '修改預約' : '預約帳篷'} desc=${record ? record.code : ''} />
    <section class="block">
      <${StepHead} title="哪幾天？" desc="有顏色的日子已經有人預約。" />
      <${MonthGrid} records=${state.records.filter((r) => r.id !== excludeId)} start=${form.startDate} end=${form.endDate} initial=${form.startDate} onPick=${pick} />
      <p class="picked" role="status">${!form.startDate ? '點一下開始的日子'
        : !form.endDate ? html`<b>${day(form.startDate)}</b> 開始，再點結束的日子。<button type="button" class="link" onClick=${() => set({ endDate: form.startDate })}>只用這一天</button>`
        : html`<b>${form.startDate === form.endDate ? day(form.startDate) : `${day(form.startDate)} 到 ${day(form.endDate)}`}</b><span>${nights ? `${nights + 1} 天 ${nights} 夜` : '當天來回'}</span>`}</p>
      ${overlaps.length ? html`<div class="alert" role="alert">
        <b><${Icon} name="alert" cls="sm" />這幾天已經有人預約</b>
        <ul>${overlaps.map((r) => html`<li key=${r.id}>${r.groupName}，${fmtRange(r.startDate, r.endDate)}${r.depositPaid ? '，已付訂金（檔期鎖定）' : ''}</li>`)}</ul>
        <p class="small">出發前 14 天內或已付訂金的檔期不能插隊，請先在群組協調。</p>
      </div>` : null}
    </section>
    <section class="block">
      <${StepHead} title="誰要去？" desc="登記的那一組負責領取、清潔和歸還。" />
      <div class="stack">
        <div class="field"><span class="label">登記組別</span>
          <${GroupChips} single selected=${form.groupName}
            onToggle=${(g) => set({ groupName: g, companions: form.recordType === 'all' ? GROUPS.filter((x) => x !== g) : form.companions.filter((x) => x !== g) })} /></div>
        <div class="field"><span class="label">怎麼用</span>
          <div class="seg" role="radiogroup" aria-label="怎麼用">
            ${['single', 'multi', 'all'].map((t) => html`<button type="button" key=${t} role="radio" aria-checked=${String(form.recordType === t)} onClick=${() => setType(t)}>${C.TYPE_LABEL[t]}</button>`)}
          </div></div>
        ${form.recordType === 'multi' ? html`<div class="field"><span class="label">還有哪幾組一起去</span>
          <${GroupChips} selected=${form.companions} exclude=${form.groupName}
            onToggle=${(g) => set({ companions: form.companions.includes(g) ? form.companions.filter((x) => x !== g) : [...form.companions, g] })} /></div>` : null}
      </div>
    </section>
    <section class="block">
      <${StepHead} title="去哪裡？" />
      <div class="stack">
        <${Field} label="營地"><input class="input" maxlength="120" autocomplete="off" placeholder="例：宜蘭-哇芭萊" value=${form.campsite} onInput=${(e) => set({ campsite: e.target.value })} /><//>
        <button type="button" class="btn" onClick=${() => setPicking(true)}><${Icon} name="search" cls="sm" />從名單挑營地</button>
        <label class="toggle-row">
          <input type="checkbox" class="check" checked=${form.depositPaid} onChange=${(e) => set({ depositPaid: e.target.checked })} />
          <span><b>已付營位訂金</b><span class="dim small">檔期會鎖定，其他組不能插隊</span></span>
        </label>
      </div>
    </section>
    <details class="block fold" open=${hasExtra}>
      <summary><span><b>領取、歸還日和備註</b><span class="dim small">還沒約好可以之後再補</span></span><${Icon} name="chevron" /></summary>
      <div class="stack">
        <div class="grid2 always">
          <${Field} label="預計領取日" hint="請提前 3 天約交接"><input type="date" class="input" value=${form.pickupDate} onChange=${(e) => set({ pickupDate: e.target.value })} /><//>
          <${Field} label="預計歸還日"><input type="date" class="input" value=${form.returnDate} onChange=${(e) => set({ returnDate: e.target.value })} /><//>
        </div>
        <${Field} label="備註"><textarea class="input" rows="2" maxlength="1000" placeholder="例：週五晚上 8 點去太陽家拿" value=${form.note} onInput=${(e) => set({ note: e.target.value })}></textarea><//>
      </div>
    </details>
    <div class="form-actions">
      ${confirm.length ? html`<${ConfirmBar} busy=${action.busy} confirmLabel="仍要預約"
        message=${`跟${confirm.map((c) => c.groupName).join('、')}的預約撞期，還是要預約嗎？`}
        onConfirm=${() => { setConfirm([]); submit(true); }} onCancel=${() => setConfirm([])} />` : null}
      ${action.error ? html`<p class="error" role="alert">${action.error}</p>` : null}
      <button type="button" class="btn lg" disabled=${action.busy} onClick=${() => go(record ? `/r/${record.id}` : '/')}>取消</button>
      <button type="button" class="btn go lg" disabled=${action.busy} onClick=${() => submit(false)}>${action.busy ? '儲存中…' : record ? '儲存修改' : '預約'}</button>
    </div>
    ${picking ? html`<${CampSheet} list=${state.campsites || []} onPick=${(c) => setCamp(placeName(c))} onCustom=${setCamp} onClose=${() => setPicking(false)} />` : null}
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
  const [missing, setMissing] = useState([]);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setItem = (idx, patch) => set({ items: form.items.map((it, i) => (i === idx ? { ...it, ...patch } : it)) });
  const open = () => { setForm(blank()); setPending([]); setMissing([]); action.setError(''); setEditing(true); };
  const save = async (allowMissing) => {
    setMissing([]);
    // 布面與乾燥決定歸還後的狀態，空著會被直接當成「已歸還確認」
    if (kind === 'return' && (!form.fabricStatus || !form.dried)) return action.setError('請選布面狀態和是否已乾燥，才知道能不能收起來');
    const lacking = ['overall', 'items', 'damage'].filter((c) => !photos.some((p) => p.category === c) && !pending.some((p) => p.category === c));
    const unchecked = form.items.filter((i) => !i.checked).map((i) => i.name);
    const issues = [lacking.length ? `還缺照片：${lacking.map((c) => C.PHOTO_LABEL[c]).join('、')}` : '', unchecked.length ? `沒勾到的配件：${unchecked.join('、')}` : ''].filter(Boolean);
    if (issues.length && !allowMissing) return setMissing(issues);
    const ok = await action.run(async (actorGroup) => {
      setProgress('儲存交接中…');
      const { id } = await api.saveHandover({ actorGroup, recordId: record.id, kind, ...form });
      await uploadPhotos(actorGroup, 'handover', id, pending, (n, total) => setProgress(`上傳照片 ${n}/${total}…`),
        (item) => setPending((list) => list.filter((x) => x.key !== item.key)));
    }, `${title}已儲存`);
    setProgress('');
    if (ok) { setEditing(false); setPending([]); }
    return undefined;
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

  return html`<section class="block stack" id=${`handover-${kind}`}>
    <div class="hand-head">
      <h2 class="card-title"><${Icon} name=${kind === 'pickup' ? 'upload' : 'download'} />${title}${existing ? html`<span class="tag ok">${fmtDate(existing.handoverDate)}</span>` : html`<span class="tag">還沒填</span>`}</h2>
      ${!editing ? html`<button type="button" class=${`btn sm ${existing ? '' : 'primary'}`} onClick=${open}>${existing ? '編輯' : '填寫交接'}</button>` : null}
    </div>

    ${!editing && existing ? html`<div class="stack tight">
      <p class="small"><b>${existing.fromGroup || '—'} → ${existing.toGroup || '—'}</b>
        ${existing.fabricStatus ? `・布面：${C.FABRIC_LABEL[existing.fabricStatus]}` : ''}${existing.dried ? `・${existing.dried === 'yes' ? '已乾燥' : '未乾燥'}` : ''}</p>
      <div class="item-tags">${existing.items.map((it, i) => html`<span key=${i} class=${it.checked ? '' : 'no'}>${it.checked ? '✓' : '✗'} ${it.name}${it.qty ? ` ×${it.qty}` : ''}</span>`)}</div>
      ${existing.zipperOk === 'abnormal' || existing.frameOk === 'abnormal' ? html`<p class="error">${existing.zipperOk === 'abnormal' ? '拉鍊異常 ' : ''}${existing.frameOk === 'abnormal' ? '骨架／氣柱異常' : ''}</p>` : null}
      ${existing.anomalyNote ? html`<p class="small">異常說明：${existing.anomalyNote}</p>` : null}
      <${PhotoGrid} photos=${photos} onDelete=${removePhoto} />
      ${photos.length === 0 ? html`<p class="dim small">還沒有照片，按「編輯」補上。</p>` : null}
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
        <b class="row"><${Icon} name="camera" cls="sm" />拍三種照片</b>
        <p class="dim small">領取和歸還拍同一個角度，之後才好對照。沒有損傷也請拍一張布面近照。</p>
        <${PhotoGrid} photos=${photos} onDelete=${removePhoto} />
        <${PhotoPicker} pending=${pending} setPending=${setPending} categories=${['overall', 'items', 'damage']} required />
      </div>
      ${missing.length ? html`<${ConfirmBar} busy=${action.busy} confirmLabel="就這樣儲存" message=${`${missing.join('；')}。確定要儲存嗎？`}
        onConfirm=${() => save(true)} onCancel=${() => setMissing([])} />` : null}
      ${action.error ? html`<p class="error" role="alert">${action.error}</p>` : null}
      <div class="inline-actions">
        <button type="button" class="btn primary" disabled=${action.busy} onClick=${() => save(false)}>${action.busy ? progress || '儲存中…' : `儲存${title}`}</button>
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
    step = { title: '拿到帳篷了嗎？', desc: '清點配件、拍照，存好就會變成「已領取」。', label: '填領取交接', onClick: jump('handover-pickup') };
  } else if (record.status === 'picked_up') {
    step = { title: '出發了嗎？', desc: '標記一下，大家就知道帳篷在外面。', label: '開始使用', onClick: () => setStatus('in_use') };
  } else if (record.status === 'in_use') {
    step = { title: '準備歸還了嗎？', desc: '確認乾淨、乾燥、配件齊全，再拍照交接。', label: '填歸還交接', onClick: jump('handover-return') };
  } else if (record.status === 'pending_dry') {
    step = { warn: true, title: '帳篷還沒乾', desc: '回家後 5 天內要晾乾，並通知保管人。', label: '晾乾了，完成歸還', onClick: () => setStatus('returned') };
  } else if (record.status === 'pending_repair') {
    step = { warn: true, title: '帳篷等待維修', desc: '修好、拍照，並把相關通報結案。', label: '修好了，完成歸還', onClick: () => setStatus('returned') };
  }
  if (!step) return null;
  if (record.status === 'reserved' && pickup) step = { ...step, title: '已填領取交接', desc: '如果已經領走，可以直接標記。', label: '標記為已領取', onClick: () => setStatus('picked_up') };
  if (record.status === 'in_use' && giveBack) step = null;
  if (!step) return null;
  return html`<div class=${`nextstep ${step.warn ? 'warn' : ''}`}>
    <div class="txt"><b>${step.title}</b><small>${step.desc}</small></div>
    <button type="button" class="btn go" disabled=${busy} onClick=${step.onClick}>${step.label}</button>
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
    const ok = await action.run((actorGroup) => api.deleteRecord({ actorGroup, id: record.id }), '預約已刪除');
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

  return html`<div class="stack loose">
    <a class="back" href="#/"><${Icon} name="chevron" cls="sm" />帳篷</a>
    <header class="rec-head">
      <${Avatar} group=${record.groupName} size="lg" />
      <div class="grow"><h1>${fmtRange(record.startDate, record.endDate)}</h1>
        <p>${record.groupName}，${C.TYPE_LABEL[record.recordType]}</p></div>
      <${StatusPill} status=${record.status} />
    </header>
    ${record.status !== 'cancelled' ? html`<ol class=${`flow ${warn ? 'warn' : ''}`} aria-label="目前進度">
      ${FLOW.map((s, i) => html`<li key=${s} class=${`${i <= flowIndex ? 'done' : ''} ${i === flowIndex ? 'now' : ''}`} aria-current=${i === flowIndex ? 'step' : undefined}>
        <i></i>${FLOW_LABEL[s]}</li>`)}
    </ol>` : null}
    <${NextStep} record=${record} pickup=${pickup} giveBack=${giveBack} setStatus=${setStatus} busy=${action.busy} />
    ${action.error ? html`<p class="error" role="alert">${action.error}</p>` : null}
    <section class="block stack">
      <dl class="facts">
        <div class="full"><dt>營地</dt><dd>${record.campsite || '還沒決定'}</dd></div>
        ${record.companions.length ? html`<div class="full"><dt>一起去</dt><dd>${record.companions.join('、')}</dd></div>` : null}
        <div><dt>預計領取</dt><dd>${record.pickupDate ? fmtDate(record.pickupDate) : '還沒約'}</dd></div>
        <div><dt>預計歸還</dt><dd>${record.returnDate ? fmtDate(record.returnDate) : '還沒約'}</dd></div>
        <div><dt>營位訂金</dt><dd>${record.depositPaid ? '已付，檔期鎖定' : '還沒付'}</dd></div>
        <div class="full"><dt>編號</dt><dd class="mono">${record.code}</dd></div>
        ${record.note ? html`<div class="full"><dt>備註</dt><dd class="pre">${record.note}</dd></div>` : null}
      </dl>
      <div class="row wrap">
        <button type="button" class="btn sm" onClick=${share}><${Icon} name="share" cls="sm" />分享到群組</button>
        <a class="btn sm" href=${`#/r/${record.id}/edit`}>修改預約</a>
        <a class="btn sm" href=${`#/incident/new?r=${record.id}`}><${Icon} name="alert" cls="sm" />通報問題</a>
      </div>
    </section>

    <${Handover} key=${`p${record.id}`} record=${record} kind="pickup" existing=${pickup} photos=${photosOf(pickup)} />
    <${Handover} key=${`g${record.id}`} record=${record} kind="return" existing=${giveBack} photos=${photosOf(giveBack)} />

    ${photosOf(pickup).length && photosOf(giveBack).length ? html`<section class="block stack">
      <h2 class="card-title"><${Icon} name="camera" />領取和歸還的照片對照</h2>
      <div class="compare">
        <div class="stack tight"><b class="small dim">領取時</b><${PhotoGrid} photos=${photosOf(pickup)} /></div>
        <div class="stack tight"><b class="small dim">歸還時</b><${PhotoGrid} photos=${photosOf(giveBack)} /></div>
      </div>
    </section>` : null}

    ${incidents.length ? html`<section class="stack tight">
      <h3 class="section-title">這筆的異常通報</h3>
      ${incidents.map((i) => html`<${IncidentCard} key=${i.id} incident=${i} record=${record} />`)}
    </section>` : null}
    <details class="block fold">
      <summary><b>更改狀態或刪除</b><${Icon} name="chevron" /></summary>
      <div class="stack">
        <div class="chips">
          ${Object.keys(C.STATUS_LABEL).filter((s) => s !== record.status).map((s) => html`<button type="button" key=${s} class="chip plain" disabled=${action.busy} onClick=${() => setStatus(s)}>改成${C.STATUS_LABEL[s]}</button>`)}
        </div>
        ${confirmDelete ? html`<${ConfirmBar} danger busy=${action.busy} confirmLabel="刪除預約"
          message="刪除後，交接紀錄和照片會一起刪掉，網站上無法復原。只是不去了的話，改成「已取消」就好。"
          onConfirm=${remove} onCancel=${() => setConfirmDelete(false)} />`
          : html`<button type="button" class="btn sm danger" style="justify-self:start" onClick=${() => setConfirmDelete(true)}>刪除預約</button>`}
      </div>
    </details>
  </div>`;
}
