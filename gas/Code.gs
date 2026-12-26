// 管理用スプレッドシートに紐づけた Apps Script で使用します。
// シートの共有範囲は所有者のみにしてください。設定手順は gas/README.md。
const COURSES = ['はじめて（幼児）','小学1年生','小学2年生','小学3年生','小学4年生',
  '小学5年生','小学6年生','中学1年生','中学2年生','中学3年生','高校1年生','高校2年生','高校3年生'];

function setup() {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = book.getSheetByName('生徒');
  if (!sheet || sheet.getRange('J3').getValue() !== '同期データ' ||
      book.getSheetByName('教材一覧').getRange('H3').getValue() !== '教材ID') {
    throw new Error('漢字トレーニングの管理用シートから実行してください。');
  }
  PropertiesService.getScriptProperties().setProperty('bookId', book.getId());
  book.setSpreadsheetTimeZone('Asia/Tokyo');
  sheet.hideColumns(9, 2);
  onOpen();
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('漢字管理')
    .addItem('生徒の登録・コード再発行', 'issueCode')
    .addItem('利用停止', 'disableStudent').addToUi();
}

function issueCode() { manageStudent_(true); }
function disableStudent() { manageStudent_(false); }

function locked_(action) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const id = PropertiesService.getScriptProperties().getProperty('bookId');
    if (!id) throw new Error('先に setup を実行してください。');
    const book = SpreadsheetApp.openById(id);
    return action(book.getSheetByName('生徒'), book);
  } finally {
    try { SpreadsheetApp.flush(); } finally { lock.releaseLock(); }
  }
}

function studentRow_(sheet, id) {
  const count = sheet.getLastRow() - 3;
  if (count <= 0) return 0;
  const ids = sheet.getRange(4,1,count,1).getDisplayValues();
  const index = ids.findIndex(row => row[0] === id);
  return index < 0 ? 0 : index+4;
}

function manageStudent_(enable) {
  const ui = SpreadsheetApp.getUi();
  const input = ui.prompt(enable?'生徒の登録・コード再発行':'利用停止',
    '生徒番号を半角数字5桁で入力してください。', ui.ButtonSet.OK_CANCEL);
  if (input.getSelectedButton() !== ui.Button.OK) return;
  const id = input.getResponseText().trim();
  if (!/^\d{5}$/.test(id)) return ui.alert('生徒番号は5桁の数字です。');
  const action = enable ? 'に新しいコードを発行します。前のコードは使えなくなります。' : 'の利用を停止します。';
  if (ui.alert(id + action, ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  const message = locked_(sheet => {
    let row = studentRow_(sheet, id);
    const props = PropertiesService.getScriptProperties();
    if (!enable) {
      if (!row) return '登録されていません。';
      props.deleteProperty('student.' + id);
      sheet.getRange(row,2).setValue('停止中');
      return '利用を停止しました。学習記録は残ります。';
    }
    if (!row) {
      row = sheet.getLastRow() + 1;
      if (row > sheet.getMaxRows()) sheet.insertRowAfter(row-1);
      sheet.getRange(row,1).setNumberFormat('@').setValue(id);
      sheet.getRange(row,4,1,2).setValues([[0,0]]);
      sheet.getRange(row,9).setValue(0);
    }
    // 人が選ぶ短いパスワードは使わず、UUIDのランダムな部分からコードを発行。
    const code = Utilities.getUuid().replace(/-/g,'').slice(0,24);
    props.setProperty('student.'+id, digest_(id+'|'+code));
    CacheService.getScriptCache().remove('tries.'+id);
    sheet.getRange(row,2).setValue('有効');
    return '生徒番号　' + id + '\nログインコード　' + code +
      '\n\nこの画面でのみ確認できます。本人だけに渡してください。';
  });
  ui.alert(message);
}

function digest_(text) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8));
}

function login_(req) {
  const denied = {error:'login'};
  if (typeof req.id !== 'string' || !/^\d{5}$/.test(req.id) ||
      typeof req.code !== 'string' || !/^[0-9a-f]{24}$/.test(req.code)) return denied;
  const cache = CacheService.getScriptCache();
  const key = 'tries.'+req.id;
  const failures = Number(cache.get(key) || 0);
  if (failures >= 6) return denied;
  const saved = PropertiesService.getScriptProperties().getProperty('student.'+req.id);
  if (!saved || digest_(req.id+'|'+req.code) !== saved) {
    cache.put(key, String(failures+1), 300);
    return denied;
  }
  return locked_(sheet => {
    const row = studentRow_(sheet,req.id);
    if (!row || sheet.getRange(row,2).getValue() !== '有効' ||
        saved !== PropertiesService.getScriptProperties().getProperty('student.'+req.id)) return denied;
    const state = readState_(sheet, row);
    const token = Utilities.getUuid() + Utilities.getUuid();
    cache.remove(key);
    cache.put('session.'+digest_(token), JSON.stringify({id:req.id, saved}), 3600);
    return {token, state};
  });
}

function readState_(sheet,row) {
  const value = sheet.getRange(row,10).getValue();
  return value ? JSON.parse(value) : {grade:1,p:{},h:[],recent:[]};
}

// 端末からは新しく解いた分だけを受け取り、サーバー側で累計を計算する。
function mergeAnswers_(state, req, allowed, now) {
  if (!Number.isInteger(req.grade) || req.grade < -1 || req.grade >= COURSES.length ||
      !Array.isArray(req.answers) || !req.answers.length || req.answers.length > 30 ||
      typeof req.batch !== 'string' || !/^[0-9a-f-]{36}$/.test(req.batch)) return 'invalid';
  if (state.recent.includes(req.batch)) return 'duplicate';
  for (const a of req.answers) {
    if (!Array.isArray(a) || a.length !== 5) return 'invalid';
    const [id,skill,method,ok,cause] = a;
    if (!allowed.has(id) || !['read','write','meaning','cloze','mRead1','mRead2','mRead3','mWrite1','mWrite2','mWrite3','mOrder','mRadical'].includes(skill) ||
        !['choice','input','draw'].includes(method) || typeof ok !== 'boolean' ||
        !['answer','timeout','skip','self'].includes(cause)) return 'invalid';
    const key = skill+':'+id;
    const entry = state.p[key] || [0,0];
    state.p[key] = [entry[0]+1,entry[1]+Number(ok),!ok,method];
    state.h.unshift([id,skill,method,ok,cause,now]);
  }
  state.grade = req.grade;
  state.h = state.h.slice(0,200);
  state.recent = [req.batch].concat(state.recent.slice(0,39));
  return 'ok';
}

function sync_(req,session) {
  return locked_((sheet, book) => {
    // 必ずログイン中の生徒を参照。再発行や停止時は既存のセッションも失効。
    const id = session.id;
    if (PropertiesService.getScriptProperties().getProperty('student.'+id) !== session.saved)
      return {error:'expired'};
    const row = studentRow_(sheet,id);
    if (!row || sheet.getRange(row,2).getValue() !== '有効') return {error:'expired'};
    const state = readState_(sheet,row);
    const bank = book.getSheetByName('教材一覧');
    const allowed = new Set(bank.getRange(4,8,bank.getLastRow()-3,1).getValues().flat());
    const result = mergeAnswers_(state, req, allowed, Date.now());
    if (result === 'invalid') return {error:'invalid'};
    if (result === 'duplicate') return {ok:true};
    const packed = JSON.stringify(state);
    if (packed.length > 49000) return {error:'capacity'};
    let total = 0, right = 0, missed = 0;
    for (const [count,correct,needsReview] of Object.values(state.p)) {
      total += count;
      right += correct;
      missed += Number(needsReview);
    }
    const revision = Number(sheet.getRange(row,9).getValue() || 0) + 1;
    sheet.getRange(row,6).setNumberFormat('0.0%');
    sheet.getRange(row,8).setNumberFormat('yyyy/MM/dd HH:mm:ss');
    sheet.getRange(row,3,1,8).setValues([[
      state.grade === -1 ? '全コース' : COURSES[state.grade],total,right,right/total,missed,
      new Date(),revision,packed
    ]]);
    return {ok:true};
  });
}

function handle_(req) {
  if (req.action === 'login') return login_(req);
  if (typeof req.token !== 'string' || req.token.length !== 72) return {error:'expired'};
  const cache = CacheService.getScriptCache();
  const key = 'session.'+digest_(req.token);
  const session = cache.get(key);
  if (!session) return {error:'expired'};
  if (req.action === 'logout') { cache.remove(key); return {ok:true}; }
  if (req.action === 'sync') return sync_(req, JSON.parse(session));
  return {error:'invalid'};
}

function doPost(e) {
  let result = {error:'invalid'};
  try {
    if (e.postData.contents.length < 16000) result = handle_(JSON.parse(e.postData.contents));
  } catch (err) {
    result = {error:'server'};
  }
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}
