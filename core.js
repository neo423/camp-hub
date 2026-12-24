/*
 * 一起露營（春山軒轅帳共用登記）— 核心邏輯
 *
 * 這份檔案同時用在兩個地方，內容必須一模一樣：
 *   1. 網頁示範模式（web/core.js，資料存在瀏覽器裡）
 *   2. Google Apps Script 後端（backend/Core.gs，資料存在試算表與雲端硬碟）
 * 改完 web/core.js 之後，請把它整份複製成 backend/Core.gs 再重新部署。
 *
 * 為了讓 Apps Script 也能執行，這裡不使用 import / export、?. 與 ??。
 */
var TentCore = (function () {
  'use strict';

  var GROUPS = ['太陽', '豆豆', '宗洋', '阿淵', '屎豐', 'Gary', '廣平', 'Charles'];

  var STATUS_LABEL = {
    reserved: '預約中', picked_up: '已領取', in_use: '使用中', pending_dry: '待乾燥',
    pending_repair: '待維修', returned: '已歸還確認', cancelled: '已取消'
  };
  var TYPE_LABEL = { all: '8 組團露', multi: '多組共用', single: '個別使用' };
  var INCIDENT_LABEL = { damage: '損壞', mold: '發霉', accessory_lost: '配件遺失', tent_lost: '整頂遺失' };
  var CONTEXT_LABEL = { single: '個別使用', multi: '多組共用', all: '團露' };
  var HANDLING_LABEL = { self_repair: '自行修補', send_repair: '送修', repurchase: '補購同規格' };
  var SPLIT_LABEL = { responsible: '責任組全額', participants: '當次參與組別均分', all8: '8 組均分' };
  var PHOTO_LABEL = {
    overall: '收納袋與整體外觀', items: '配件攤開清點', damage: '已知損傷特寫',
    replacement: '補購新配件', other: '其他'
  };
  var FABRIC_LABEL = { normal: '正常', wet: '濕', dirty: '髒污', damaged: '破損' };
  var ACTION_LABEL = {
    record_create: '新增預約', record_update: '修改預約', record_delete: '刪除預約',
    record_status: '狀態變更', handover_pickup: '領取交接', handover_return: '歸還交接',
    photo_upload: '上傳照片', photo_delete: '刪除照片', incident_create: '新增通報',
    incident_update: '修改通報', incident_delete: '刪除通報', settings_update: '修改設定',
    campsite_create: '新增營地', campsite_update: '修改營地', campsite_delete: '刪除營地'
  };
  var VISIT_LABEL = { want: '想去', visited: '去過' };
  var FIT_LABEL = { yes: '放得下', tight: '勉強可以', no: '放不下' };
  var COUNTIES = [
    '基隆市', '台北市', '新北市', '桃園市', '新竹市', '新竹縣', '苗栗縣', '台中市', '彰化縣', '南投縣', '雲林縣',
    '嘉義市', '嘉義縣', '台南市', '高雄市', '屏東縣', '宜蘭縣', '花蓮縣', '台東縣', '澎湖縣', '金門縣', '連江縣'
  ];
  var DEFAULT_ACCESSORIES = ['帳體', '骨架／氣柱', '頂布', '營釘', '營繩', '收納袋', '其他'];
  var PHOTO_MIME = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  var MAX_PHOTO_BASE64 = 9 * 1024 * 1024; // 約 6.7 MB 的原始檔

  // ---------- 小工具 ----------

  function fail(msg) { throw new Error(msg); }
  function has(obj, key) { return Object.prototype.hasOwnProperty.call(obj, key); }
  function str(v, max) {
    v = v == null ? '' : String(v).trim();
    return max && v.length > max ? v.slice(0, max) : v;
  }
  function date(v) {
    v = str(v);
    return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
  }
  function group(v) {
    v = str(v);
    return GROUPS.indexOf(v) >= 0 ? v : '';
  }
  function oneOf(v, table) {
    v = str(v);
    return has(table, v) ? v : '';
  }
  function groupList(list, exclude) {
    list = Array.isArray(list) ? list : [];
    return GROUPS.filter(function (x) { return x !== exclude && list.indexOf(x) >= 0; });
  }
  function actor(args) {
    var a = group(args.actorGroup);
    if (!a) fail('請先在上方選擇操作組別，才能送出');
    return a;
  }
  function find(list, id) {
    id = Number(id);
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function removeWhere(list, test) {
    var removed = [];
    for (var i = list.length - 1; i >= 0; i--) if (test(list[i])) removed.push(list.splice(i, 1)[0]);
    return removed;
  }
  function touch(db, table) {
    if (!db._dirty) db._dirty = {};
    db._dirty[table] = true;
  }
  function nextId(db, key) {
    db.seq[key] = (db.seq[key] || 0) + 1;
    touch(db, 'meta');
    return db.seq[key];
  }
  function money(n) {
    var t = String(Math.round(Number(n) || 0));
    return 'NT$' + t.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function orBlank(v) { return v === '' || v == null ? '（空）' : String(v); }
  function audit(db, ctx, who, action, target, summary) {
    ctx.appendAudit({
      id: nextId(db, 'audit'), actorGroup: who, action: action,
      target: target, summary: summary, createdAt: ctx.now()
    });
  }

  function emptyDb() {
    return {
      settings: {
        custodian: '', purchasePrice: null, purchaseDate: null,
        accessories: DEFAULT_ACCESSORIES.map(function (n) { return { name: n, qty: '' }; })
      },
      records: [], handovers: [], incidents: [], photos: [], campsites: [],
      seq: { record: 0, handover: 0, incident: 0, photo: 0, audit: 0, campsite: 0 }
    };
  }

  // ---------- 預約紀錄 ----------

  function readRecord(args) {
    var r = {
      groupName: group(args.groupName),
      recordType: oneOf(args.recordType, TYPE_LABEL) || 'single',
      companions: [],
      startDate: date(args.startDate), endDate: date(args.endDate),
      campsite: str(args.campsite, 120),
      pickupDate: date(args.pickupDate), returnDate: date(args.returnDate),
      depositPaid: !!args.depositPaid,
      note: str(args.note, 1000)
    };
    if (!r.groupName) fail('請選擇登記組別');
    if (!r.startDate || !r.endDate) fail('請填使用起訖日期');
    if (r.endDate < r.startDate) fail('使用結束日期不能早於開始日期');
    if (r.recordType === 'all') r.companions = groupList(GROUPS, r.groupName);
    else if (r.recordType === 'multi') r.companions = groupList(args.companions, r.groupName);
    if (r.recordType === 'multi' && !r.companions.length) {
      fail('多組共用請至少勾選一組同行組別（2 組以上共同持有人同行）');
    }
    return r;
  }
  function findConflicts(db, r, excludeId) {
    return db.records.filter(function (x) {
      return x.id !== excludeId && x.status !== 'cancelled' && x.status !== 'returned' &&
        r.startDate <= x.endDate && x.startDate <= r.endDate;
    }).map(function (x) {
      return {
        id: x.id, code: x.code, groupName: x.groupName, recordType: x.recordType,
        startDate: x.startDate, endDate: x.endDate, depositPaid: x.depositPaid
      };
    });
  }
  function makeCode(db, r) {
    var prefix = r.startDate.replace(/-/g, '') + '-' + r.groupName + '-';
    var max = 0;
    db.records.forEach(function (x) {
      if (x.code && x.code.indexOf(prefix) === 0) max = Math.max(max, Number(x.code.slice(prefix.length)) || 0);
    });
    var n = max + 1;
    return prefix + (n < 10 ? '0' + n : String(n));
  }
  function recordSummary(r) {
    var parts = [r.groupName + '・' + TYPE_LABEL[r.recordType], r.startDate + ' 至 ' + r.endDate];
    if (r.companions.length) parts.push('同行 ' + r.companions.join('、'));
    if (r.campsite) parts.push('營地 ' + r.campsite);
    if (r.depositPaid) parts.push('已付營位訂金');
    return parts.join('；');
  }
  function recordDiff(a, b) {
    var out = [];
    function add(label, x, y) { if (x !== y) out.push(label + '：' + orBlank(x) + ' → ' + orBlank(y)); }
    add('登記組別', a.groupName, b.groupName);
    add('使用類型', TYPE_LABEL[a.recordType], TYPE_LABEL[b.recordType]);
    add('使用日期', a.startDate + ' 至 ' + a.endDate, b.startDate + ' 至 ' + b.endDate);
    add('同行組別', a.companions.join('、'), b.companions.join('、'));
    add('營地', a.campsite, b.campsite);
    add('預計領取', a.pickupDate, b.pickupDate);
    add('預計歸還', a.returnDate, b.returnDate);
    add('營位訂金', a.depositPaid ? '已付' : '未付', b.depositPaid ? '已付' : '未付');
    add('備註', a.note, b.note);
    return out;
  }

  function createRecord(args, db, ctx) {
    var who = actor(args);
    var r = readRecord(args);
    var conflicts = findConflicts(db, r, null);
    if (conflicts.length && !args.allowConflict) return { ok: false, conflicts: conflicts };
    r.id = nextId(db, 'record');
    r.code = makeCode(db, r);
    r.status = 'reserved';
    r.createdAt = r.updatedAt = ctx.now();
    db.records.push(r);
    touch(db, 'records');
    audit(db, ctx, who, 'record_create', r.code, '新增預約：' + recordSummary(r) +
      (conflicts.length ? '；與 ' + conflicts.map(function (c) { return c.code; }).join('、') + ' 日期重疊仍登記' : ''));
    return { ok: true, id: r.id, code: r.code, conflicts: [] };
  }

  function updateRecord(args, db, ctx) {
    var who = actor(args);
    var old = find(db.records, args.id) || fail('找不到這筆紀錄，可能已被刪除');
    var r = readRecord(args);
    var conflicts = findConflicts(db, r, old.id);
    if (conflicts.length && !args.allowConflict) return { ok: false, conflicts: conflicts };
    var diff = recordDiff(old, r);
    for (var k in r) if (has(r, k)) old[k] = r[k];
    old.updatedAt = ctx.now();
    touch(db, 'records');
    audit(db, ctx, who, 'record_update', old.code, diff.length ? diff.join('；') : '內容未變更');
    return { ok: true, id: old.id, conflicts: [] };
  }

  function setRecordStatus(args, db, ctx) {
    var who = actor(args);
    var r = find(db.records, args.id) || fail('找不到這筆紀錄，可能已被刪除');
    var status = oneOf(args.status, STATUS_LABEL) || fail('狀態不正確');
    if (status === r.status) return { ok: true };
    var before = r.status;
    r.status = status;
    r.updatedAt = ctx.now();
    touch(db, 'records');
    audit(db, ctx, who, 'record_status', r.code, '狀態：' + STATUS_LABEL[before] + ' → ' + STATUS_LABEL[status]);
    return { ok: true };
  }

  function deleteRecord(args, db, ctx) {
    var who = actor(args);
    var r = find(db.records, args.id) || fail('找不到這筆紀錄，可能已被刪除');
    var handovers = removeWhere(db.handovers, function (h) { return h.recordId === r.id; });
    var ids = handovers.map(function (h) { return h.id; });
    var photos = removeWhere(db.photos, function (p) { return p.ownerType === 'handover' && ids.indexOf(p.ownerId) >= 0; });
    photos.forEach(function (p) { ctx.deletePhoto(p); });
    db.incidents.forEach(function (i) { if (i.recordId === r.id) { i.recordId = null; touch(db, 'incidents'); } });
    removeWhere(db.records, function (x) { return x.id === r.id; });
    touch(db, 'records'); touch(db, 'handovers'); touch(db, 'photos');
    audit(db, ctx, who, 'record_delete', r.code, '刪除使用紀錄：' + recordSummary(r) + '；狀態 ' + STATUS_LABEL[r.status] +
      '；連同交接紀錄 ' + handovers.length + ' 筆與其照片 ' + photos.length + ' 張一併刪除');
    return { ok: true };
  }

  // ---------- 交接 ----------

  function okValue(v) { v = str(v); return v === 'ok' || v === 'abnormal' ? v : ''; }
  function returnTarget(h) {
    if (h.dried === 'no' || h.fabricStatus === 'wet') return 'pending_dry';
    if (h.fabricStatus === 'damaged' || h.zipperOk === 'abnormal' || h.frameOk === 'abnormal') return 'pending_repair';
    return 'returned';
  }

  function saveHandover(args, db, ctx) {
    var who = actor(args);
    var rec = find(db.records, args.recordId) || fail('找不到這筆紀錄，可能已被刪除');
    var kind = args.kind === 'return' ? 'return' : 'pickup';
    var items = (Array.isArray(args.items) ? args.items : []).slice(0, 60).map(function (it) {
      it = it || {};
      return { name: str(it.name, 60), qty: str(it.qty, 20), checked: !!it.checked };
    }).filter(function (it) { return it.name; });
    var dried = str(args.dried);
    var data = {
      recordId: rec.id, kind: kind,
      handoverDate: date(args.handoverDate) || ctx.today(),
      fromGroup: group(args.fromGroup), toGroup: group(args.toGroup),
      items: items,
      fabricStatus: oneOf(args.fabricStatus, FABRIC_LABEL),
      zipperOk: okValue(args.zipperOk), frameOk: okValue(args.frameOk),
      dried: dried === 'yes' || dried === 'no' ? dried : '',
      anomalyNote: str(args.anomalyNote, 1000)
    };
    var existing = null;
    db.handovers.forEach(function (h) { if (h.recordId === rec.id && h.kind === kind) existing = h; });
    var previousTarget = existing && kind === 'return' ? returnTarget(existing) : null;
    var h;
    if (existing) {
      h = existing;
      for (var k in data) if (has(data, k)) h[k] = data[k];
      h.updatedAt = ctx.now();
    } else {
      h = data;
      h.id = nextId(db, 'handover');
      h.createdAt = h.updatedAt = ctx.now();
      db.handovers.push(h);
    }
    touch(db, 'handovers');

    // 交接完成後自動推進狀態
    var newStatus = null;
    if (rec.status !== 'cancelled') {
      if (kind === 'pickup') {
        if (rec.status === 'reserved') newStatus = 'picked_up';
      } else {
        var target = returnTarget(h);
        if (!existing || target !== previousTarget) newStatus = target;
      }
    }
    var checked = items.filter(function (it) { return it.checked; }).length;
    var parts = [(h.fromGroup || '—') + ' → ' + (h.toGroup || '—'), h.handoverDate, '清點 ' + checked + '/' + items.length + ' 項'];
    if (h.fabricStatus) parts.push('布面 ' + FABRIC_LABEL[h.fabricStatus]);
    if (h.dried) parts.push(h.dried === 'yes' ? '已乾燥' : '未乾燥');
    if (h.zipperOk === 'abnormal') parts.push('拉鍊異常');
    if (h.frameOk === 'abnormal') parts.push('骨架／氣柱異常');
    if (h.anomalyNote) parts.push('異常說明：' + h.anomalyNote);
    if (newStatus && newStatus !== rec.status) {
      parts.push('狀態：' + STATUS_LABEL[rec.status] + ' → ' + STATUS_LABEL[newStatus]);
      rec.status = newStatus;
      rec.updatedAt = ctx.now();
      touch(db, 'records');
    }
    audit(db, ctx, who, kind === 'pickup' ? 'handover_pickup' : 'handover_return', rec.code,
      (existing ? '修改' : '填寫') + (kind === 'pickup' ? '領取交接' : '歸還交接') + '：' + parts.join('；'));
    return { id: h.id };
  }

  // ---------- 照片 ----------

  function incidentTitle(i) { return '異常通報：' + INCIDENT_LABEL[i.incidentType] + '（' + i.reporterGroup + ' 通報）'; }
  function ownerLabel(db, ownerType, ownerId) {
    if (ownerType === 'handover') {
      var h = find(db.handovers, ownerId);
      var rec = h ? find(db.records, h.recordId) : null;
      return (rec ? rec.code : '交接') + '・' + (h && h.kind === 'return' ? '歸還交接' : '領取交接');
    }
    var inc = find(db.incidents, ownerId);
    return inc ? incidentTitle(inc) : '異常通報';
  }

  function uploadPhoto(args, db, ctx) {
    var who = actor(args);
    var ownerType = args.ownerType === 'incident' ? 'incident' : 'handover';
    var ownerId = Number(args.ownerId);
    var owner = find(ownerType === 'incident' ? db.incidents : db.handovers, ownerId);
    if (!owner) fail('找不到要掛照片的紀錄，可能已被刪除');
    var category = oneOf(args.category, PHOTO_LABEL) || 'other';
    var mimeType = str(args.mimeType);
    if (PHOTO_MIME.indexOf(mimeType) < 0) fail('照片格式無法上傳，請改用 JPG 或 PNG');
    var base64 = str(args.dataBase64);
    if (!base64) fail('照片內容是空的，請重新選擇');
    if (base64.length > MAX_PHOTO_BASE64) fail('照片太大，請先縮小後再上傳');
    var id = nextId(db, 'photo');
    var ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : mimeType === 'image/gif' ? 'gif' : 'jpg';
    var label = ownerLabel(db, ownerType, ownerId);
    var saved = ctx.savePhoto({
      id: id, base64: base64, mimeType: mimeType,
      name: label.replace(/[\\/:*?"<>|]/g, '-') + '-' + PHOTO_LABEL[category] + '-' + id + '.' + ext
    });
    var photo = {
      id: id, ownerType: ownerType, ownerId: ownerId, category: category,
      fileId: saved.fileId || '', url: saved.url, mimeType: mimeType,
      uploadedBy: who, createdAt: ctx.now()
    };
    db.photos.push(photo);
    touch(db, 'photos');
    audit(db, ctx, who, 'photo_upload', label, '上傳照片：' + PHOTO_LABEL[category]);
    return { id: id, url: photo.url };
  }

  function deletePhoto(args, db, ctx) {
    var who = actor(args);
    var p = find(db.photos, args.id) || fail('找不到這張照片，可能已被刪除');
    var label = ownerLabel(db, p.ownerType, p.ownerId);
    removeWhere(db.photos, function (x) { return x.id === p.id; });
    ctx.deletePhoto(p);
    touch(db, 'photos');
    audit(db, ctx, who, 'photo_delete', label, '刪除照片：' + PHOTO_LABEL[p.category]);
    return { ok: true };
  }

  function getPhoto(args, db, ctx) {
    var p = find(db.photos, args.id) || fail('找不到這張照片');
    return ctx.readPhoto(p);
  }

  // ---------- 異常通報 ----------

  function readIncident(args, db) {
    var recordId = args.recordId == null || args.recordId === '' ? null : Number(args.recordId);
    if (recordId != null && !find(db.records, recordId)) recordId = null;
    var cost = args.cost == null || args.cost === '' ? null : Math.round(Number(args.cost));
    if (cost != null && (!isFinite(cost) || cost < 0)) fail('費用金額請填 0 以上的數字');
    var i = {
      recordId: recordId,
      foundDate: date(args.foundDate),
      reporterGroup: group(args.reporterGroup),
      incidentType: oneOf(args.incidentType, INCIDENT_LABEL) || 'damage',
      context: oneOf(args.context, CONTEXT_LABEL),
      cause: str(args.cause, 1000),
      handling: oneOf(args.handling, HANDLING_LABEL),
      cost: cost,
      splitMethod: oneOf(args.splitMethod, SPLIT_LABEL),
      splitGroups: groupList(args.splitGroups, null),
      completedDate: date(args.completedDate),
      confirmer: str(args.confirmer, 40),
      closed: !!args.closed
    };
    if (!i.foundDate) fail('請填發現日期');
    if (!i.reporterGroup) fail('請選擇通報組');
    return i;
  }
  function incidentSummary(i) {
    var parts = [INCIDENT_LABEL[i.incidentType] + '（' + i.reporterGroup + ' 通報，' + i.foundDate + '）'];
    if (i.cause) parts.push('原因：' + i.cause);
    if (i.handling) parts.push('處理 ' + HANDLING_LABEL[i.handling]);
    if (i.cost != null) parts.push('費用 ' + money(i.cost) + (i.splitMethod ? '（' + SPLIT_LABEL[i.splitMethod] + '）' : ''));
    parts.push(i.closed ? '已結案' : '未結案');
    return parts.join('；');
  }
  function incidentDiff(a, b, db) {
    var out = [];
    function add(label, x, y) { if (x !== y) out.push(label + '：' + orBlank(x) + ' → ' + orBlank(y)); }
    function code(id) { var r = id == null ? null : find(db.records, id); return r ? r.code : ''; }
    add('關聯紀錄', code(a.recordId), code(b.recordId));
    add('發現日期', a.foundDate, b.foundDate);
    add('通報組', a.reporterGroup, b.reporterGroup);
    add('類型', INCIDENT_LABEL[a.incidentType], INCIDENT_LABEL[b.incidentType]);
    add('發生情境', CONTEXT_LABEL[a.context] || '', CONTEXT_LABEL[b.context] || '');
    add('原因', a.cause, b.cause);
    add('處理方式', HANDLING_LABEL[a.handling] || '', HANDLING_LABEL[b.handling] || '');
    add('費用', a.cost == null ? '' : money(a.cost), b.cost == null ? '' : money(b.cost));
    add('分攤方式', SPLIT_LABEL[a.splitMethod] || '', SPLIT_LABEL[b.splitMethod] || '');
    add('分攤組別', a.splitGroups.join('、'), b.splitGroups.join('、'));
    add('完成日期', a.completedDate, b.completedDate);
    add('確認人', a.confirmer, b.confirmer);
    add('結案', a.closed ? '已結案' : '未結案', b.closed ? '已結案' : '未結案');
    return out;
  }

  function createIncident(args, db, ctx) {
    var who = actor(args);
    var i = readIncident(args, db);
    i.id = nextId(db, 'incident');
    i.createdAt = i.updatedAt = ctx.now();
    db.incidents.push(i);
    touch(db, 'incidents');
    audit(db, ctx, who, 'incident_create', incidentTitle(i), '新增通報：' + incidentSummary(i));
    return { id: i.id };
  }

  function updateIncident(args, db, ctx) {
    var who = actor(args);
    var old = find(db.incidents, args.id) || fail('找不到這筆通報，可能已被刪除');
    var i = readIncident(args, db);
    var diff = incidentDiff(old, i, db);
    for (var k in i) if (has(i, k)) old[k] = i[k];
    old.updatedAt = ctx.now();
    touch(db, 'incidents');
    audit(db, ctx, who, 'incident_update', incidentTitle(old), diff.length ? diff.join('；') : '內容未變更');
    return { id: old.id };
  }

  function deleteIncident(args, db, ctx) {
    var who = actor(args);
    var i = find(db.incidents, args.id) || fail('找不到這筆通報，可能已被刪除');
    var photos = removeWhere(db.photos, function (p) { return p.ownerType === 'incident' && p.ownerId === i.id; });
    photos.forEach(function (p) { ctx.deletePhoto(p); });
    removeWhere(db.incidents, function (x) { return x.id === i.id; });
    touch(db, 'incidents'); touch(db, 'photos');
    audit(db, ctx, who, 'incident_delete', incidentTitle(i), '刪除通報：' + incidentSummary(i) +
      '；連同照片 ' + photos.length + ' 張一併刪除');
    return { ok: true };
  }

  // ---------- 營地口袋名單 ----------

  // 舊資料（這個功能上線前存下來的）沒有營地清單，用到時補一個空的
  function camps(db) {
    if (!Array.isArray(db.campsites)) db.campsites = [];
    return db.campsites;
  }
  // 連結只收 http / https，避免有人貼進會執行程式的網址
  function link(v) {
    v = str(v, 500);
    if (!v) return '';
    if (!/^https?:\/\//i.test(v)) {
      if (v.indexOf(':') >= 0) fail('連結請貼上 http 或 https 開頭的完整網址');
      v = 'https://' + v;
    }
    if (/[\s<>"'`]/.test(v)) fail('連結格式不正確，請貼上完整網址');
    return v;
  }
  function readCampsite(args) {
    var alt = args.altitude == null || args.altitude === '' ? null : Math.round(Number(args.altitude));
    if (alt != null && (!isFinite(alt) || alt < 0 || alt > 4000)) fail('海拔請填 0 到 4000 之間的數字（公尺）');
    var visit = oneOf(args.visit, VISIT_LABEL) || 'want';
    var rating = Math.round(Number(args.rating) || 0);
    var county = str(args.county);
    var c = {
      name: str(args.name, 80),
      county: COUNTIES.indexOf(county) >= 0 ? county : '',
      address: str(args.address, 200), phone: str(args.phone, 40),
      altitude: alt,
      visit: visit,
      rating: visit !== 'visited' || rating < 0 ? 0 : rating > 5 ? 5 : rating,
      tentFit: oneOf(args.tentFit, FIT_LABEL),
      pitchSize: str(args.pitchSize, 80), capacity: str(args.capacity, 40),
      mapUrl: link(args.mapUrl), bookingUrl: link(args.bookingUrl), website: link(args.website),
      note: str(args.note, 1000)
    };
    if (!c.name) fail('請填營地名稱');
    return c;
  }
  function sameCampsite(db, name, excludeId) {
    var key = name.toLowerCase();
    return camps(db).filter(function (x) { return x.id !== excludeId && String(x.name).toLowerCase() === key; })[0] || null;
  }
  function ratingText(n) { return n ? n + ' 分' : ''; }
  function campsiteSummary(c) {
    var parts = [c.name + (c.county ? '（' + c.county + '）' : ''), VISIT_LABEL[c.visit]];
    if (c.rating) parts.push('評分 ' + ratingText(c.rating));
    if (c.tentFit) parts.push('軒轅帳' + FIT_LABEL[c.tentFit]);
    if (c.pitchSize) parts.push('營位 ' + c.pitchSize);
    if (c.altitude != null) parts.push('海拔 ' + c.altitude + ' 公尺');
    return parts.join('；');
  }
  function campsiteDiff(a, b) {
    var out = [];
    function add(label, x, y) { if (x !== y) out.push(label + '：' + orBlank(x) + ' → ' + orBlank(y)); }
    add('名稱', a.name, b.name);
    add('縣市', a.county, b.county);
    add('狀態', VISIT_LABEL[a.visit], VISIT_LABEL[b.visit]);
    add('評分', ratingText(a.rating), ratingText(b.rating));
    add('軒轅帳', FIT_LABEL[a.tentFit] || '', FIT_LABEL[b.tentFit] || '');
    add('營位大小', a.pitchSize, b.pitchSize);
    add('適合組數', a.capacity, b.capacity);
    add('海拔', a.altitude == null ? '' : a.altitude + ' 公尺', b.altitude == null ? '' : b.altitude + ' 公尺');
    add('地址', a.address, b.address);
    add('電話', a.phone, b.phone);
    add('地圖連結', a.mapUrl, b.mapUrl);
    add('訂位連結', a.bookingUrl, b.bookingUrl);
    add('官網', a.website, b.website);
    add('備註', a.note, b.note);
    return out;
  }

  function createCampsite(args, db, ctx) {
    var who = actor(args);
    var c = readCampsite(args);
    if (sameCampsite(db, c.name, null)) fail('名單裡已經有「' + c.name + '」，請直接編輯那一筆');
    c.id = nextId(db, 'campsite');
    c.addedBy = who;
    c.createdAt = c.updatedAt = ctx.now();
    camps(db).push(c);
    touch(db, 'campsites');
    audit(db, ctx, who, 'campsite_create', c.name, '新增營地：' + campsiteSummary(c));
    return { id: c.id };
  }

  function updateCampsite(args, db, ctx) {
    var who = actor(args);
    var old = find(camps(db), args.id) || fail('找不到這個營地，可能已被刪除');
    var c = readCampsite(args);
    if (sameCampsite(db, c.name, old.id)) fail('名單裡已經有「' + c.name + '」，請換一個名稱');
    var diff = campsiteDiff(old, c);
    for (var k in c) if (has(c, k)) old[k] = c[k];
    old.updatedAt = ctx.now();
    touch(db, 'campsites');
    audit(db, ctx, who, 'campsite_update', old.name, diff.length ? diff.join('；') : '內容未變更');
    return { id: old.id };
  }

  function deleteCampsite(args, db, ctx) {
    var who = actor(args);
    var c = find(camps(db), args.id) || fail('找不到這個營地，可能已被刪除');
    removeWhere(camps(db), function (x) { return x.id === c.id; });
    touch(db, 'campsites');
    audit(db, ctx, who, 'campsite_delete', c.name, '刪除營地：' + campsiteSummary(c));
    return { ok: true };
  }

  // ---------- 設定 ----------

  function accessoryText(list) {
    return list.map(function (a) { return a.name + (a.qty ? '×' + a.qty : ''); }).join('、');
  }

  function saveSettings(args, db, ctx) {
    var who = actor(args);
    var price = args.purchasePrice == null || args.purchasePrice === '' ? null : Math.round(Number(args.purchasePrice));
    if (price != null && (!isFinite(price) || price < 0)) fail('購入價請填 0 以上的數字');
    var next = {
      custodian: group(args.custodian),
      purchasePrice: price,
      purchaseDate: date(args.purchaseDate) || null,
      accessories: (Array.isArray(args.accessories) ? args.accessories : []).slice(0, 60).map(function (a) {
        a = a || {};
        return { name: str(a.name, 60), qty: str(a.qty, 20) };
      }).filter(function (a) { return a.name; })
    };
    var old = db.settings;
    var out = [];
    function add(label, x, y) { if (x !== y) out.push(label + '：' + orBlank(x) + ' → ' + orBlank(y)); }
    add('保管人', old.custodian, next.custodian);
    add('購入價', old.purchasePrice == null ? '' : money(old.purchasePrice), next.purchasePrice == null ? '' : money(next.purchasePrice));
    add('購入日期', old.purchaseDate || '', next.purchaseDate || '');
    add('原始配件清單', accessoryText(old.accessories), accessoryText(next.accessories));
    db.settings = next;
    touch(db, 'meta');
    audit(db, ctx, who, 'settings_update', '設定', out.length ? out.join('；') : '內容未變更');
    return { ok: true };
  }

  // ---------- 讀取 ----------

  function getState(args, db, ctx) {
    return {
      settings: db.settings, records: db.records, handovers: db.handovers,
      incidents: db.incidents, photos: db.photos, campsites: camps(db), serverTime: ctx.now()
    };
  }

  function listAuditLogs(args, db, ctx) {
    var who = group(args.actorGroup);
    var action = oneOf(args.action, ACTION_LABEL);
    var query = str(args.query, 100).toLowerCase();
    var limit = Math.min(200, Math.max(1, Number(args.limit) || 30));
    var offset = Math.max(0, Number(args.offset) || 0);
    var logs = ctx.readAudit().filter(function (l) {
      if (who && l.actorGroup !== who) return false;
      if (action && l.action !== action) return false;
      if (query && (String(l.target || '') + ' ' + String(l.summary || '') + ' ' + l.actorGroup).toLowerCase().indexOf(query) < 0) return false;
      return true;
    });
    logs.sort(function (a, b) { return b.id - a.id; });
    return { logs: logs.slice(offset, offset + limit), total: logs.length };
  }

  var ACTIONS = {
    getState: getState, listAuditLogs: listAuditLogs, getPhoto: getPhoto,
    createRecord: createRecord, updateRecord: updateRecord, deleteRecord: deleteRecord,
    setRecordStatus: setRecordStatus, saveHandover: saveHandover,
    uploadPhoto: uploadPhoto, deletePhoto: deletePhoto,
    createIncident: createIncident, updateIncident: updateIncident, deleteIncident: deleteIncident,
    createCampsite: createCampsite, updateCampsite: updateCampsite, deleteCampsite: deleteCampsite,
    saveSettings: saveSettings
  };
  var READ_ONLY = { getState: true, listAuditLogs: true, getPhoto: true };

  function handle(action, args, db, ctx) {
    if (!has(ACTIONS, action)) fail('未知的動作：' + action);
    return ACTIONS[action](args || {}, db, ctx);
  }

  return {
    GROUPS: GROUPS, STATUS_LABEL: STATUS_LABEL, TYPE_LABEL: TYPE_LABEL, INCIDENT_LABEL: INCIDENT_LABEL,
    CONTEXT_LABEL: CONTEXT_LABEL, HANDLING_LABEL: HANDLING_LABEL, SPLIT_LABEL: SPLIT_LABEL,
    PHOTO_LABEL: PHOTO_LABEL, FABRIC_LABEL: FABRIC_LABEL, ACTION_LABEL: ACTION_LABEL,
    VISIT_LABEL: VISIT_LABEL, FIT_LABEL: FIT_LABEL, COUNTIES: COUNTIES,
    READ_ONLY: READ_ONLY, emptyDb: emptyDb, handle: handle, money: money
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = TentCore;
