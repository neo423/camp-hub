// 異常／遺失通報（表C）
import { html, useState } from '../vendor/htm-preact.js';
import { api, uploadPhotos } from '../api.js';
import {
  C, GROUPS, useApp, useAction, today, fmtDate, fmtRange, money, go,
  Icon, Field, PageHead, StepHead, GroupChips, GroupSelect, ConfirmBar, PhotoGrid, PhotoPicker, Empty,
} from '../ui.js';

function splitNote(cost, method, groups) {
  if (cost == null || !method) return null;
  if (method === 'responsible') return `責任組應付 ${money(cost)}`;
  if (!groups.length) return '請勾選參與分攤組別以計算每組金額';
  return `${groups.length} 組均分，每組 ${money(cost / groups.length)}${cost % groups.length ? '（尾數請自行協調）' : ''}`;
}

export function IncidentForm({ incident, presetRecord }) {
  const { state, actor, askActor } = useApp();
  const action = useAction();
  const photos = incident ? state.photos.filter((p) => p.ownerType === 'incident' && p.ownerId === incident.id) : [];
  const [pending, setPending] = useState([]);
  const [progress, setProgress] = useState('');
  const [form, setForm] = useState(() => (incident ? {
    recordId: incident.recordId, foundDate: incident.foundDate, reporterGroup: incident.reporterGroup,
    incidentType: incident.incidentType, context: incident.context, cause: incident.cause, handling: incident.handling,
    cost: incident.cost != null ? String(incident.cost) : '', splitMethod: incident.splitMethod, splitGroups: incident.splitGroups,
    completedDate: incident.completedDate, confirmer: incident.confirmer, closed: incident.closed,
  } : {
    recordId: presetRecord ? presetRecord.id : null, foundDate: today(),
    reporterGroup: actor || (presetRecord ? presetRecord.groupName : GROUPS[0]),
    incidentType: 'damage', context: presetRecord ? presetRecord.recordType : '', cause: '', handling: '',
    cost: '', splitMethod: '', splitGroups: [], completedDate: '', confirmer: '', closed: false,
  }));
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const linked = state.records.find((r) => r.id === form.recordId);
  const costNumber = form.cost.trim() === '' || !Number.isFinite(Number(form.cost)) ? null : Number(form.cost);
  const note = splitNote(costNumber, form.splitMethod, form.splitGroups);
  const setSplit = (method) => {
    if (method === 'all8') set({ splitMethod: method, splitGroups: [...GROUPS] });
    else if (method === 'participants' && linked) set({ splitMethod: method, splitGroups: [linked.groupName, ...linked.companions] });
    else if (method === 'responsible') set({ splitMethod: method, splitGroups: [form.reporterGroup] });
    else set({ splitMethod: method });
  };
  const done = () => go(form.recordId ? `/r/${form.recordId}` : '/incidents');
  const save = async () => {
    const ok = await action.run(async (actorGroup) => {
      setProgress('儲存通報中…');
      const args = { ...form, actorGroup, cost: costNumber != null ? Math.round(costNumber) : null };
      const id = incident ? (await api.updateIncident({ ...args, id: incident.id })).id : (await api.createIncident(args)).id;
      await uploadPhotos(actorGroup, 'incident', id, pending, (n, total) => setProgress(`上傳照片 ${n}/${total}…`));
    }, incident ? '通報已更新' : '通報已送出');
    setProgress('');
    if (ok) done();
  };
  const removePhoto = (p) => {
    if (!actor) return askActor();
    return action.run((actorGroup) => api.deletePhoto({ actorGroup, id: p.id }), '照片已刪除');
  };
  const options = (table) => Object.entries(table).map(([v, t]) => html`<option key=${v} value=${v}>${t}</option>`);

  return html`<div class="stack">
    <${PageHead} icon="alert" title=${incident ? '編輯通報' : '異常／遺失通報'}
      desc=${incident ? '補上處理方式、費用與照片，修復或補購完成後勾選結案。' : '表C・發現損壞、發霉或遺失，先拍照通報不要等歸還。'} />
    <section class="card">
      <${StepHead} n="1" title="發生什麼事" desc="發現當下先拍照通報，不要等歸還才說。" />
      <div class="stack">
        <${Field} label="關聯使用紀錄（可不選，獨立通報）">
          <select class="input" value=${form.recordId == null ? '' : String(form.recordId)} onChange=${(e) => set({ recordId: e.target.value ? Number(e.target.value) : null })}>
            <option value="">不關聯（獨立通報）</option>
            ${state.records.map((r) => html`<option key=${r.id} value=${String(r.id)}>${r.code}・${r.groupName} ${fmtRange(r.startDate, r.endDate)}</option>`)}
          </select><//>
        <div class="grid4">
          <${Field} label="發現日期"><input type="date" class="input" value=${form.foundDate} onChange=${(e) => set({ foundDate: e.target.value })} /><//>
          <${Field} label="通報組"><${GroupSelect} label="通報組" value=${form.reporterGroup} onChange=${(v) => set({ reporterGroup: v })} /><//>
          <${Field} label="類型"><select class="input" value=${form.incidentType} onChange=${(e) => set({ incidentType: e.target.value })}>${options(C.INCIDENT_LABEL)}</select><//>
          <${Field} label="發生情境"><select class="input" value=${form.context} onChange=${(e) => set({ context: e.target.value })}>
            <option value="">未填</option>${options(C.CONTEXT_LABEL)}</select><//>
        </div>
        ${form.incidentType === 'tent_lost' && form.context !== 'single' && form.context !== '' ? html`<p class="alert">公用時遺失：先通報並保留 7 日尋回期；逾期未尋回，由當次參與組別均分補購同規格（全員團露即 8 組均分），升級差額另行協議。</p>` : null}
        <${Field} label="初步判斷原因"><textarea class="input" rows="2" maxlength="1000" placeholder="例：收帳時發現頂布被營火火星燙出小洞"
          value=${form.cause} onInput=${(e) => set({ cause: e.target.value })}></textarea><//>
      </div>
    </section>
    <section class="card">
      <${StepHead} n="2" title="處理與分攤" desc="費用與分攤方式未定可以先留空，之後再補。" />
      <div class="stack">
        <div class="grid2">
          <${Field} label="處理方式"><select class="input" value=${form.handling} onChange=${(e) => set({ handling: e.target.value })}>
            <option value="">未定</option>${options(C.HANDLING_LABEL)}</select><//>
          <${Field} label="費用金額（NT$）"><input type="number" inputmode="numeric" min="0" class="input" placeholder="未定可留空"
            value=${form.cost} onInput=${(e) => set({ cost: e.target.value })} /><//>
        </div>
        <${Field} label="分攤方式"><select class="input" value=${form.splitMethod} onChange=${(e) => setSplit(e.target.value)}>
          <option value="">未定</option>${options(C.SPLIT_LABEL)}</select><//>
        ${form.splitMethod ? html`<div class="field"><span class="label">參與分攤組別</span>
          <${GroupChips} selected=${form.splitGroups}
            onToggle=${(g) => set({ splitGroups: form.splitGroups.includes(g) ? form.splitGroups.filter((x) => x !== g) : [...form.splitGroups, g] })} /></div>` : null}
        ${note ? html`<p class="alert info"><b>${note}</b></p>` : null}
      </div>
    </section>
    <section class="card">
      <${StepHead} n="3" title="照片與結案" desc="補購完成後把新配件照片補上，再勾選結案。" />
      <div class="stack">
        <${PhotoGrid} photos=${photos} onDelete=${removePhoto} />
        <${PhotoPicker} pending=${pending} setPending=${setPending} categories=${['damage', 'replacement', 'other']} />
        <div class="grid2">
          <${Field} label="完成日期"><input type="date" class="input" value=${form.completedDate} onChange=${(e) => set({ completedDate: e.target.value })} /><//>
          <${Field} label="確認人"><input class="input" maxlength="40" placeholder="確認修復／補購完成的人" value=${form.confirmer} onInput=${(e) => set({ confirmer: e.target.value })} /><//>
        </div>
        <label class="toggle-row">
          <input type="checkbox" class="check" checked=${form.closed} onChange=${(e) => set({ closed: e.target.checked })} />
          <span><b>已結案</b><span class="dim small">修復／補購完成並拍照確認</span></span>
        </label>
      </div>
    </section>
    ${action.error ? html`<p class="error" role="alert">${action.error}</p>` : null}
    <div class="form-actions">
      <button type="button" class="btn warn lg" disabled=${action.busy} onClick=${save}>${action.busy ? progress || '儲存中…' : incident ? '儲存修改' : '送出通報'}</button>
      <button type="button" class="btn lg" disabled=${action.busy} onClick=${done}>取消</button>
    </div>
  </div>`;
}

export function IncidentCard({ incident, record }) {
  const { state } = useApp();
  const action = useAction();
  const [confirm, setConfirm] = useState(false);
  const photos = state.photos.filter((p) => p.ownerType === 'incident' && p.ownerId === incident.id);
  const note = splitNote(incident.cost, incident.splitMethod, incident.splitGroups);
  const remove = () => action.run((actorGroup) => api.deleteIncident({ actorGroup, id: incident.id }), '通報已刪除');
  return html`<article class=${`card incident stack tight ${incident.closed ? 'closed' : ''}`}>
    <div class="row between" style="align-items:flex-start">
      <h3 class="row grow"><span class="ic"><${Icon} name=${incident.closed ? 'check' : 'alert'} /></span>
        <span><b>${C.INCIDENT_LABEL[incident.incidentType]}</b><span class="dim small" style="display:block">${incident.reporterGroup} 通報・${fmtDate(incident.foundDate)}</span></span></h3>
      <span class=${`tag ${incident.closed ? 'ok' : 'warn'}`}>${incident.closed ? '已結案' : '未結案'}</span>
    </div>
    <div class="kv">
      ${record ? html`<p class="dim">關聯紀錄：<a href=${`#/r/${record.id}`} style="text-decoration:underline">${record.code}</a>（${record.groupName} ${fmtRange(record.startDate, record.endDate)}）</p>` : null}
      ${incident.context ? html`<p>發生情境：${C.CONTEXT_LABEL[incident.context]}</p>` : null}
      ${incident.cause ? html`<p>原因：${incident.cause}</p>` : null}
      ${incident.handling ? html`<p>處理方式：${C.HANDLING_LABEL[incident.handling]}</p>` : null}
      ${incident.cost != null ? html`<p>費用：<b>${money(incident.cost)}</b>${incident.splitMethod ? `・${C.SPLIT_LABEL[incident.splitMethod]}` : ''}${note ? `（${note}）` : ''}</p>` : null}
      ${incident.splitGroups.length ? html`<p class="dim">分攤組別：${incident.splitGroups.join('、')}</p>` : null}
      ${incident.completedDate || incident.confirmer ? html`<p class="dim">${incident.completedDate ? `完成日 ${fmtDate(incident.completedDate)}` : ''}${incident.confirmer ? `・確認人 ${incident.confirmer}` : ''}</p>` : null}
    </div>
    <${PhotoGrid} photos=${photos} />
    <div class="row wrap">
      <a class="btn sm" href=${`#/incident/${incident.id}`}>編輯／補照片結案</a>
      <button type="button" class="btn sm danger" onClick=${() => setConfirm(true)}>刪除</button>
    </div>
    ${confirm ? html`<${ConfirmBar} danger busy=${action.busy} confirmLabel="確定刪除" message="確定刪除這筆通報？照片也會一併刪除。"
      onConfirm=${remove} onCancel=${() => setConfirm(false)} />` : null}
    ${action.error ? html`<p class="error" role="alert">${action.error}</p>` : null}
  </article>`;
}

export function Incidents() {
  const { state } = useApp();
  const sorted = [...state.incidents].sort((a, b) => Number(a.closed) - Number(b.closed) || b.foundDate.localeCompare(a.foundDate));
  return html`<div class="stack">
    <${PageHead} icon="alert" title="異常／遺失通報" desc="未結案的通報會出現在首頁待處理事項，處理完記得拍照結案。">
      <a class="btn warn sm" href="#/incident/new"><${Icon} name="plus" cls="sm" />新增通報</a>
    <//>
    ${sorted.length === 0 ? html`<${Empty} title="目前沒有異常通報" desc="發現損壞、發霉或配件遺失時，拍照通報，不要等歸還才說。"
      actionLabel="新增通報" onAction=${() => go('/incident/new')} />`
      : html`<div class="list">${sorted.map((i) => html`<${IncidentCard} key=${i.id} incident=${i} record=${state.records.find((r) => r.id === i.recordId)} />`)}</div>`}
  </div>`;
}
