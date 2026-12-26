'use strict';

// Google のデプロイ後に管理者が /exec URL を設定する。認証情報は含めない。
const classroomEndpoint = '';
const cloudEnabled = KanjiCatalog.remote || /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(classroomEndpoint);
let classroom = null;

async function sendToClassroom(data) {
  if (!cloudEnabled) throw new Error('unconfigured');
  if (KanjiCatalog.remote) return KanjiCatalog.request('student',data);
  const response = await fetch(classroomEndpoint, {
    method:'POST', credentials:'omit', referrerPolicy:'no-referrer',
    headers:{'Content-Type':'text/plain;charset=UTF-8'},
    body:JSON.stringify(data), signal:AbortSignal.timeout(25000)
  });
  if (!response.ok) throw new Error('network');
  const result = await response.json();
  if (result.error) throw new Error(result.error);
  return result;
}

function restoreClassroom(state) {
  const result = newRecord();
  result.grade = state.grade === -1 || courses[state.grade] ? state.grade : 1;
  for (const [key, [attempts,right,missed,method]] of Object.entries(state.p)) {
    const [skill,id] = key.split(':');
    if (!byId.has(id) || (!Object.hasOwn(skills,skill) && !isCheck(skill))) continue;
    result.progress[key] = {attempts,right,missed,method};
    result.total += attempts;
    result.right += right;
  }
  result.history = state.h.map(([id,skill,method,ok,cause,now]) =>
    ({id,skill,method,ok,cause,now})).filter(entry => byId.has(entry.id));
  return result;
}

function classroomMessage(text, retry = false) {
  $('cloudStatus').hidden = !text;
  $('cloudMessage').textContent = text;
  $('syncAgain').hidden = !retry;
}

function enableClassroom() {
  if (!cloudEnabled) return;
  $('loginButton').hidden = false;
  enableLoginButton();
  $('loginForm').onsubmit = async e => {
    e.preventDefault();
    const id = $('studentNumber').value.trim();
    const code = $('studentCode').value.trim().toLowerCase();
    $('studentCode').value = '';
    $('loginError').textContent = 'ログインしています…';
    $('signIn').disabled = $('cancelLogin').disabled = true;
    try {
      const {state,token} = await sendToClassroom({action:'login',id,code});
      if (!token || !state) throw new Error('server');
      record = restoreClassroom(state);
      classroom = {id,token,waiting:[],saving:false};
      $('loginForm').reset();
      $('switchUser').hidden = true;
      $('loginButton').textContent = 'ログアウト';
      $('privacy').textContent = '採点した問題の記録を送信します。共有端末では学習後にログアウトしてください。';
      setDefaults();
      openHome();
      classroomMessage('ログイン中　生徒番号 '+id);
    } catch (err) {
      $('loginError').textContent = err.message === 'login' ?
        '番号とコードを確認してください。連続で失敗したときは5分後に再試行してください。' :
        '接続できません。通信環境を確認するか、先生にお知らせください。';
    } finally {
      $('signIn').disabled = $('cancelLogin').disabled = false;
    }
  };
  $('cancelLogin').onclick = () => { $('loginForm').reset(); openHome(); };
  $('syncAgain').onclick = flushClassroom;
  window.addEventListener('beforeunload', e => {
    if (classroom?.waiting.length) {
      e.preventDefault();
      e.returnValue = true;
    }
  });
}

// 回答だけを順にまとめて送信。通信結果が不明な場合も同じ送信IDで再試行する。
function queueAnswer(log, grade) {
  const {id,skill,method,ok,cause} = log;
  const session = classroom;
  const last = session.waiting.at(-1);
  if (!last || last.sent || last.grade !== grade || last.answers.length >= 30) {
    session.waiting.push({batch:crypto.randomUUID(), grade, answers:[]});
  }
  session.waiting.at(-1).answers.push([id,skill,method,ok,cause]);
  if (!session.paused) flushClassroom();
}

async function flushClassroom() {
  const session = classroom;
  if (!session || session.saving || !session.waiting.length) return;
  session.saving = true;
  session.paused = false;
  classroomMessage('記録を保存しています…');
  try {
    while (session.waiting.length && session === classroom) {
      const current = session.waiting[0];
      current.sent = true;
      const {batch,grade,answers} = current;
      const result = await sendToClassroom({action:'sync',token:session.token,batch,grade,answers});
      if (!result.ok) throw new Error('server');
      session.waiting.shift();
    }
    if (session === classroom) classroomMessage('記録を保存しました');
  } catch (err) {
    if (session !== classroom) return;
    session.paused = true;
    if (err.message === 'expired') {
      classroomMessage('ログイン期限が切れました。未保存の記録があります。ホームで再認証してください。');
      $('loginButton').textContent = '再認証';
      $('loginButton').onclick = () => reauthenticate(session);
    } else {
      classroomMessage('未保存の記録があります。ページを閉じずに再送してください。',true);
    }
  } finally { session.saving = false; }
}

function reauthenticate(session) {
  const dialog = $('renew');
  $('renewError').textContent = '';
  dialog.showModal();
  $('renewForm').onsubmit = async event => {
    event.preventDefault();
    const code = $('renewCode').value.trim().toLowerCase();
    $('renewCode').value = '';
    $('renewSubmit').disabled = true;
    try {
      const {token} = await sendToClassroom({action:'login', id:session.id, code});
      if (!token || session !== classroom) throw new Error();
      session.token = token;
      dialog.close();
      $('loginButton').textContent = 'ログアウト';
      $('loginButton').onclick = logoutClassroom;
      flushClassroom();
    } catch {
      $('renewError').textContent = 'ログインコードと通信環境を確認してください。';
    } finally { $('renewSubmit').disabled = false; }
  };
  $('renewCancel').onclick = () => dialog.close();
  $('renewLogout').onclick = () => {dialog.close();logoutClassroom();};
  dialog.onclose = () => $('renewForm').reset();
}

async function logoutClassroom() {
  const session = classroom;
  if (session.waiting.length && !confirm('未保存の記録は失われます。ログアウトしますか？')) return;
  classroom = null;
  questions = [];
  logs = [];
  for (const id of ['records','resultRows','response','feedback','prompt','score','breakdown','listTitle','checkRows','checkSummary','resultProgress','checkPage','masterCount']) {
    $(id).replaceChildren();
  }
  $('checkSearch').value='';
  $('switchUser').hidden = false;
  $('loginButton').textContent = '生徒ログイン';
  $('privacy').textContent = '学習記録はこのブラウザだけに保存されます。小学校は学年別漢字配当表に対応しています。';
  classroomMessage('');
  enableLoginButton();
  selectUser(user);
  try { await sendToClassroom({action:'logout',token:session.token}); }
  catch { /* ブラウザ内の認証情報は破棄済み。サーバーのセッションにも有効期限がある。 */ }
}

function enableLoginButton() {
  $('loginButton').onclick = () => {
    if (classroom) return logoutClassroom();
    $('loginError').textContent = '';
    show('login');
    $('studentNumber').focus();
  };
}
