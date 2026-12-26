'use strict';

const $ = id => document.getElementById(id);
const avatars = ['🐰 うさぎ', '🐱 ねこ', '🐻 くま', '🐼 パンダ', '🐶 いぬ', '🐧 ペンギン'];
const prefix = 'kanji-training.v1.';
const gradeOptions = courses.map((course, i) =>
  `<option value="${i}">${course.label}</option>`).join('') + '<option value="-1">全コース</option>';
$('course').innerHTML = $('scope').innerHTML = gradeOptions;
let user = 0;
let record;
let questions = [], logs = [], timer, deadline;
let stage = 'home', listMode;

function escapeText(value) {
  const node = document.createElement('span');
  node.textContent = value;
  return node.innerHTML;
}

function readRecord(index) {
  try {
    const loaded=JSON.parse(localStorage.getItem(prefix + index)) || newRecord();
    for (const [key,entry] of Object.entries(loaded.progress)) {
      if(!Array.isArray(entry))continue;
      const [attempts,right,missed,method]=entry;
      loaded.progress[key]={attempts,right,missed,method};
    }
    return loaded;
  } catch {
    $('notice').hidden = false;
    return null;
  }
}

const records = avatars.map((_, i) => readRecord(i) || newRecord());
try {
  const last = Number(localStorage.getItem(prefix + 'current'));
  if (avatars[last]) user = last;
} catch { $('notice').hidden = false; }

function save() {
  if (classroom) return;
  try {
    // 6人分の記録を保存できるよう、項目数の多い成績だけ配列に圧縮する。
    const progress=Object.fromEntries(Object.entries(record.progress).map(([key,p])=>
      [key,[p.attempts,p.right,p.missed,p.method]]));
    localStorage.setItem(prefix + user, JSON.stringify({...record,progress}));
    localStorage.setItem(prefix + 'current', String(user));
  } catch { $('notice').hidden = false; }
}

function show(id) {
  clearInterval(timer);
  for (const section of document.querySelectorAll('main > section')) {
    section.hidden = section.id !== id;
  }
  window.scrollTo(0, 0);
  stage = id;
}

const rate = (right, total) => total ? Math.round(100 * right / total) + '%' : '—';
function stats(id, values) {
  $(id).innerHTML = values.map(([label, value]) =>
    `<div class="stat">${label}<strong>${value}</strong></div>`).join('');
}

function openHome() {
  show('home');
  $('name').textContent = classroom ? '生徒 ' + classroom.id : avatars[user] + ' さん';
  $('course').value = record.grade;
  updateHome();
}

function selectUser(index) {
  user = index;
  record = records[user];
  setDefaults();
  save();
  openHome();
}

function setDefaults() {
  const little = record.grade === 0;
  $('format').value = little ? 'word' : 'example';
  $('method').value = 'choice';
  $('skill').value = 'read';
  $('limit').value = 0;
  const pool = currentCourse();
  const letters = pool.filter(r=>r.target);
  $('schoolPanel').hidden = !letters.length || record.grade===-1;
  $('unit').replaceChildren(new Option('すべて（'+pool.length+'問）','all'));
  if (!$('schoolPanel').hidden) {
    for(let i=0; i<letters.length; i+=10) {
      const group=letters.slice(i,i+10);
      $('unit').add(new Option(`${i+1}〜${i+group.length}字　${group.map(r=>r.target).join('')}`,String(i)));
    }
  }
  updateCount();
}
const currentCourse = () => record.grade === -1 ? items : courses[record.grade].items;
function currentPool() {
  const pool = currentCourse();
  if ($('unit').value==='all') return pool;
  const from=Number($('unit').value);
  return pool.filter(r=>r.target).slice(from,from+10);
}
function updateCount(){
  const little=record.grade===0;
  const poolSize=currentPool().length;
  const counts = [3,5,10,15,20,30].filter(n => n <= poolSize);
  if (poolSize && poolSize < 30 && !counts.includes(poolSize)) counts.push(poolSize);
  $('count').innerHTML = counts.map(n => `<option value="${n}">${n}問</option>`).join('');
  $('count').value = counts.includes(little ? 3 : 10) ? (little ? 3 : 10) : counts.at(-1);
  $('start').disabled = !poolSize;
}

function updateHome() {
  const little = record.grade === 0;
  checkHome();
  $('level').textContent = record.grade === -1 ? '全コース' : courses[record.grade].label;
  $('title').textContent = little ? 'かんじの れんしゅう' : '学習を始める';
  $('start').textContent = little ? 'はじめる' : '学習スタート';
  $('book').textContent = little ? 'かんじずかん' : '漢字図鑑';
  $('history').textContent = little ? 'きろく' : '学習記録';
  $('reviewNote').textContent = '復習は1回につき最大30問です。';
  const {total, right} = record;
  stats('stats', [[little?'こたえた':'累計回答数', total + '問'],
    [little?'せいかい':'累計正解数', right + '問'], [little?'せいかいりつ':'正答率', rate(right,total)]]);
  const pending = reviewSession(record, record.grade).length;
  $('review').textContent = (little ? 'もういちど' : '苦手を復習') + `（${pending}問）`;
  $('review').disabled = !pending;
  $('reviewNote').hidden = pending <= 30;
  $('switchUser').textContent = little ? 'ひとをかえる' : '生徒の切り替え';
  $('quit').textContent = little ? 'やめる' : '中断';
  updateMethods();
}

$('unit').onchange=()=>{updateCount();updateMethods();};

function updateMethods() {
  const skill = $('skill').value;
  const method = $('method');
  method.querySelector('[value=draw]').disabled = skill !== 'write';
  if (choiceOnly(skill) || (method.value === 'draw' && skill !== 'write')) method.value = 'choice';
  method.disabled = choiceOnly(skill);
  $('format').disabled = skill === 'write' || skill === 'cloze';
  if (!$('schoolPanel').hidden) {
    const pool=currentPool().filter(r=>r.target);
    const hasTried=r=>(skill==='mix'?Object.keys(skills):[skill]).some(k=>record.progress[keyFor(r,k)]);
    $('unitInfo').textContent=`${skill==='mix'?'いずれかの問題':skills[skill]}を練習済み　${pool.filter(hasTried).length} / ${pool.length}字`;
  }
  if ($('format').disabled) $('format').value = 'example';
  const tips = [];
  if ($('start').disabled) tips.push('このコースに出題中の教材がありません。ほかのコースを選んでください。');
  if (skill === 'meaning') tips.push('意味は選択式です。');
  if (skill === 'cloze') tips.push('文と意味を手がかりに、空欄に入る言葉を選びます。');
  if (skill === 'mix') tips.push('読み・書き・意味・例文穴埋めを出題します。意味と穴埋めは選択式です。');
  if (skill === 'write') tips.push('書きは例文を見て漢字で答えます。');
  if (method.value === 'draw') tips.push('指やペンで書いて、お手本と見比べましょう。');
  if (record.grade === 0) tips.push('はじめは おとなと いっしょに やってみよう。');
  $('hint').textContent = tips.join(' ');
  $('hint').hidden = !tips.length;
}

$('course').onchange = () => {
  record.grade = Number($('course').value);
  setDefaults();
  save();
  updateHome();
};
$('skill').onchange = $('method').onchange = updateMethods;
document.querySelectorAll('[data-home]').forEach(button => button.onclick = openHome);

function switchPanel(admin) {
  show('users');
  $('studentTab').classList.toggle('active', !admin);
  $('adminTab').classList.toggle('active', admin);
  const body = $('userBody');
  if (!admin) {
    body.innerHTML = '<p>使うマークを選んでください。</p><div class="grid">' +
      avatars.map((name,i) => `<button class="${i===user?'selected':''}">${name}</button>`).join('') + '</div>';
    body.querySelectorAll('button').forEach((button, i) => button.onclick = () => selectUser(i));
    return;
  }
  body.innerHTML = records.map((r,i) =>
    `<div class="answer-row"><div class="detail">${avatars[i]}<small>${r.total}問 ・ 正答率 ${rate(r.right,r.total)}</small></div>
    <button data-record="${i}">記録</button><button data-clear="${i}" ${r.total?'':'disabled'}>消去</button></div>`).join('');
  body.querySelectorAll('[data-record]').forEach(btn => btn.onclick = () => {
    selectUser(Number(btn.dataset.record));
    openList('history', -1);
  });
  body.querySelectorAll('[data-clear]').forEach(btn => btn.onclick = () => {
    const i = Number(btn.dataset.clear);
    if (!confirm(avatars[i] + ' さんの全コースの学習記録を消去しますか？ 元に戻せません。')) return;
    try { localStorage.removeItem(prefix + i); }
    catch { $('notice').hidden = false; }
    records[i] = newRecord();
    if (i === user) {record = records[i]; setDefaults();}
    switchPanel(true);
  });
}

$('switchUser').onclick = $('studentTab').onclick = () => switchPanel(false);
$('adminTab').onclick = () => switchPanel(true);

$('start').onclick = () => start(makeSession({
  grade:record.grade, pool:currentPool(), skill:$('skill').value, format:$('format').value,
  method:$('method').value, count:Number($('count').value), limit:Number($('limit').value)
}));
$('review').onclick = () => start(reviewSession(record, record.grade).slice(0, 30));
$('again').onclick = () => start(shuffled(questions));
$('retry').onclick = () => start(questions.filter((_, i) => !logs[i].ok).map(q => ({...q, limit:0})));
$('quit').onclick = () => {
  const check=isCheck(questions[0].skill);
  if(confirm((check?'習得一覧':'ホーム')+'に戻りますか？ 採点済みの記録は残ります。')) {
    if(check)openBoard();else openHome();
  }
};

function start(batch) {
  if (!batch.length) return;
  questions = batch;
  logs = [];
  ask();
}

function ask() {
  if (logs.length === questions.length) return results();
  show('quiz');
  const q = questions[logs.length];
  const {item, skill, method, sentence, limit} = q;
  const little = item.grade === 0;
  $('level').textContent = courses[item.grade].label;
  $('counter').textContent = `${logs.length+1} / ${questions.length}`;
  $('feedback').replaceChildren();
  $('prompt').classList.remove('compact');
  if(isCheck(skill))return askCheck(q);
  $('task').textContent = {
    read: little ? 'なんて よむかな？' : '読みをひらがなで答えよう',
    write: little ? 'かんじに しよう' : item.target ? '□ に入る漢字を1字答えよう' : '下線の部分を漢字で答えよう',
    cloze: little ? 'あう ことばを えらぼう' : '文に合う言葉を選ぼう',
    meaning: little ? 'どんな いみかな？' : '意味を選ぼう'
  }[skill];
  const value = skill === 'write' ? writingPrompt(item) : skill==='cloze' ? '（　）' : item.word;
  const target = `<span class="target-word${sentence?'':' solo'}">${escapeText(value)}</span>`;
  const picture = little && skill !== 'meaning' ? `<span class="picture" aria-hidden="true">${escapeText(item.picture)}</span>` : '';
  $('prompt').innerHTML = picture + '<div>' + (sentence ? escapeText(item.example).replace('_', () => target) : target) + '</div>';
  const clue = skill==='cloze' ? 'ヒント　'+item.meaning :
    skill==='write' && item.target ? '読み　'+item.kana :
    !sentence && item.target ? item.example.replace('_',item.word) : '';
  if (clue) {
    const hint = document.createElement('div');
    hint.className = 'clue';
    hint.textContent = clue;
    $('prompt').append(hint);
  }
  const response = $('response');
  response.replaceChildren();
  if (method === 'choice') {
    const grid = document.createElement('div');
    grid.className = 'grid choices' + (skill==='meaning'?' definitions':'');
    for (const option of choices(q)) {
      const button = document.createElement('button');
      button.textContent = option;
      button.onclick = () => submit(option);
      grid.append(button);
    }
    response.append(grid);
  } else if (method === 'input') {
    response.innerHTML = `<form id="answerForm"><label>${skill==='write'?'漢字':'ひらがな'}で入力
      <input id="answer" required autocomplete="off" maxlength="50"></label><button class="primary">回答する</button></form>`;
    $('answerForm').onsubmit = event => {
      event.preventDefault();
      if ($('answer').value.trim()) submit($('answer').value);
    };
    $('answer').focus({preventScroll:true});
  } else drawPads(q);
  const skip = document.createElement('button');
  skip.className = 'skip';
  skip.textContent = little ? 'わからない' : 'わからない・答えを見る';
  skip.onclick = () => grade(false, 'skip');
  response.append(skip);
  $('bar').style.width = limit ? '100%' : (logs.length + 1) / questions.length * 100 + '%';
  $('time').textContent = limit ? limit + '秒' : little ? 'じかんは じゆう' : skills[skill] + ' ・ 時間制限なし';
  if (limit) {
    deadline = Date.now() + limit * 1000;
    timer = setInterval(() => {
      const ms = Math.max(0, deadline - Date.now());
      $('bar').style.width = ms / (limit * 10) + '%';
      $('time').textContent = Math.ceil(ms / 1000) + '秒';
      if (!ms) grade(false, 'timeout');
    }, 100);
  }
}

function submit(value) {
  const q = questions[logs.length];
  grade(accepts(q,value), 'answer', value);
}

function drawPads(q) {
  $('response').innerHTML = `<p class="muted">${q.item.target?'□ に入る1文字を書こう。':'左から1文字ずつ書こう。'}書き直すときは「消す」を押してください。</p>
    <div class="pad" id="pads"></div><div class="actions" id="tools"><button id="clear">消す</button>
    <button id="check" class="secondary" disabled>お手本を見る</button></div>`;
  for (let i=0; i<[...correctAnswer(q)].length; i++) {
    const pad = document.createElement('canvas');
    pad.width = pad.height = 480;
    pad.setAttribute('aria-label', `${$('pads').childElementCount+1}文字目の手書き欄`);
    const pen = pad.getContext('2d');
    pen.lineWidth = 12;
    pen.lineCap = pen.lineJoin = 'round';
    pen.strokeStyle = '#242832';
    let drawing = null;
    function point(event) {
      const box = pad.getBoundingClientRect();
      return [(event.clientX-box.left)*480/box.width, (event.clientY-box.top)*480/box.height];
    }
    pad.onpointerdown = e => {
      if (stage !== 'quiz' || drawing !== null) return;
      drawing = e.pointerId;
      pad.setPointerCapture(drawing);
      pen.beginPath();
      pen.moveTo(...point(e));
      pen.lineTo(...point(e));
      pen.stroke();
      pad.dataset.done = 'yes';
      $('check').disabled = !!$('pads').querySelector('canvas:not([data-done])');
    };
    pad.onpointermove = e => {
      if (stage !== 'quiz' || drawing !== e.pointerId) return;
      pen.lineTo(...point(e));
      pen.stroke();
    };
    pad.onlostpointercapture = () => drawing = null;
    $('pads').append(pad);
  }
  $('clear').onclick = () => {
    for (const pad of $('pads').children) {
      pad.getContext('2d').clearRect(0,0,480,480);
      delete pad.dataset.done;
    }
    $('check').disabled = true;
  };
  $('check').onclick = () => {
    if (q.limit && Date.now() >= deadline) return grade(false, 'timeout');
    clearInterval(timer);
    stage = 'compare';
    $('time').textContent = '自己採点';
    $('tools').remove();
    $('response').querySelector('.skip').remove();
    $('response').querySelector('p').textContent = '自分の字と下のお手本を見比べてみよう。';
    $('pads').querySelectorAll('canvas').forEach(canvas => canvas.style.touchAction = 'auto');
    $('response').insertAdjacentHTML('beforeend', `<div class="pad">${[...correctAnswer(q)].map(char =>
      '<span class="sample">'+char+'</span>').join('')}</div><div class="actions">
      <button id="miss">もう少し</button><button class="secondary" id="pass">書けた</button></div>`);
    $('miss').onclick = () => grade(false,'self');
    $('pass').onclick = () => grade(true,'self');
    $('pass').scrollIntoView({block:'nearest'});
  };
}

function grade(ok, cause, value='') {
  if (stage !== 'quiz' && stage !== 'compare') return;
  const q = questions[logs.length];
  if (stage === 'quiz' && q.limit && Date.now() >= deadline) {
    ok = false;
    cause = 'timeout';
  }
  stage = 'feedback';
  clearInterval(timer);
  const {item} = q;
  const log = recordAnswer(record, q, ok, cause);
  logs.push({...log, value});
  if (classroom) queueAnswer(log, record.grade);
  save();
  $('response').replaceChildren();
  $('time').textContent = skills[q.skill];
  const little = item.grade === 0;
  const alternative = q.skill==='read' && alternate(item);
  const verdict = cause === 'timeout' ? '時間切れ' : little ?
    (ok ? 'せいかい！' : 'おぼえてみよう') : (ok ? '正解！' : '答えを確認しよう');
  if(isCheck(q.skill))return feedbackCheck(q,verdict,ok,value,cause);
  $('feedback').innerHTML = `<b class="${ok?'correct':'wrong'}">${verdict}${cause==='self'?'（自己採点）':''}</b>
    ${value && !ok ? '<p>あなたの答え　'+escapeText(value)+'</p>' : ''}
    ${q.skill==='write'&&item.target?'<p class="answerKanji">'+item.target+'</p>':''}
    <p><b>${item.word}（${item.kana}）</b></p>
    ${alternative?'<p>「'+alternative+'」とも読みます。</p>':''}
    <p>${escapeText(item.meaning)}</p><p class="muted">${escapeText(item.example.replace('_', item.word))}</p>
    <button class="primary" id="next">${logs.length===questions.length ? (little?'けっかをみる':'結果を見る') : (little?'つぎへ':'次へ')}</button>`;
  $('next').onclick = ask;
  $('next').focus({preventScroll:true});
  $('next').scrollIntoView({block:'nearest'});
}

function logRow(log, history) {
  const item = byId.get(log.id);
  const check=isCheck(log.skill);
  const cause = {skip:'スキップ',timeout:'時間切れ',self:'自己採点',answer:''}[log.cause];
  const date = history ? new Date(log.now).toLocaleString('ja-JP') + '　' : '';
  return `<div class="answer-row"><b class="${log.ok?'correct':'wrong'}">${log.ok?'○':'×'}</b>
    <div class="detail">${check?item.target+'　'+checkLabel(item,log.skill):item.word+'（'+item.kana+'）'}
    <small>${date}${check?'習得チェック':skills[log.skill]}　${cause}${log.value && !log.ok ? '回答　'+escapeText(log.value) : ''}</small>
    ${check?'':'<small>'+escapeText(item.meaning)+'</small>'}</div></div>`;
}

function results() {
  show('results');
  $('level').textContent = questions.every(q=>q.item.grade === questions[0].item.grade)
    ? courses[questions[0].item.grade].label : '全コース';
  const right = logs.filter(l => l.ok).length;
  stats('score', [['問題数', logs.length+'問'], ['正解',right+'問'], ['正答率',rate(right,logs.length)]]);
  $('breakdown').textContent = Object.entries(skills).map(([skill,label]) => {
    const group = logs.filter(l => l.skill === skill);
    return group.length ? label+' '+group.filter(l=>l.ok).length+'/'+group.length : '';
  }).filter(Boolean).join('　');
  $('resultRows').innerHTML = logs.map(log => logRow(log,false)).join('');
  $('retry').hidden = right === logs.length;
  $('masterResult').hidden=!isCheck(questions[0].skill);
  if(!$('masterResult').hidden)checkResults();
}

function openList(mode, scope=record.grade) {
  listMode = mode;
  $('listTitle').textContent = mode === 'book' ? '漢字図鑑' : classroom ? '生徒 '+classroom.id+' の記録' : avatars[user]+' さんの記録';
  $('scope').value = scope;
  $('search').value = '';
  show('list');
  listEntries();
}
$('history').onclick = () => openList('history');
$('book').onclick = () => openList('book');
$('scope').onchange = $('search').oninput = listEntries;

function listEntries() {
  const grade = Number($('scope').value);
  const term = normalized($('search').value);
  const match = item => item && (grade===-1 || item.grade===grade) &&
    (item.word.includes(term) || item.kana.includes(term) || alternate(item)?.includes(term));
  const container = $('records');
  if (listMode === 'history') {
    const history = record.history.filter(log => match(byId.get(log.id)));
    container.innerHTML = '<p class="muted">全コースの直近200問から '+history.length+'問を表示</p>' +
      history.map(log => logRow(log,true)).join('');
    return;
  }
  const found = items.filter(match);
  if (term.length===1) found.sort((a,b)=>Number(b.target===term)-Number(a.target===term));
  container.innerHTML = '<p class="muted">'+found.length+'件 ・ 開くと例文と練習記録が見られます。</p>' +
    found.map((item,i) => {
      const progress = Object.entries(skills).map(([key,label]) => {
        const p = record.progress[keyFor(item,key)];
        return label+' '+(p ? p.right+'/'+p.attempts : '未学習');
      }).join('　');
      const review=item.target?Mastery.bank.get(item.target):null;
      const mark=key=>{
        const p=record.progress[keyFor(item,key)];
        return p?(p.missed?'×':'○'):'—';
      };
      const school=review?`<p>部首　${radicalTitle(review)}　${review.count}画</p>
        <p>習得チェック　${Mastery.status(Mastery.assess(record.progress,item))}</p>
        <p class="muted">${review.words.map((w,j)=>w.word+'（'+w.readings[0]+'）　読み '+mark('mRead'+(j+1))+'　書き '+mark('mWrite'+(j+1))).join('<br>')}<br>書き順 ${mark('mOrder')}　部首 ${mark('mRadical')}</p>`:'';
      return `<details class="entry"><summary>${item.target?'<span class="focusChar">'+item.target+'</span>':escapeText(item.picture || '')} ${item.word}<small>${item.kana}</small></summary>
        <p>${escapeText(item.meaning)}</p><p>${escapeText(item.example).replace('_','<b>'+item.word+'</b>')}</p>
        <p class="muted">${courses[item.grade].label} ・ ${progress}</p>
        ${school}<button class="secondary" data-index="${i}">${item.target?'この字を書いてみる':'この語を書いてみる'}</button></details>`;
    }).join('');
  container.querySelectorAll('button').forEach(button => button.onclick = () =>
    start([{item:found[Number(button.dataset.index)],skill:'write',sentence:true,method:'draw',limit:0}]));
}

async function initialize() {
  $('loading').hidden=false;
  if (KanjiCatalog.remote) $('teacherLink').textContent='管理者ログイン';
  try {
    const data=await KanjiCatalog.read();
    const active=data.rows.filter(r=>r.active);
    items.splice(0,items.length,...active);
    byId.clear();
    for(const item of items) byId.set(item.id,item);
    courses.forEach((course,i)=>{course.items=items.filter(item=>item.grade===i);});
  } catch {
    $('notice').hidden=false;
    $('notice').textContent='教材を読み込めませんでした。再読み込みしてください。';
    return;
  } finally {
    $('loading').hidden=true;
  }
  setupBoard();
  selectUser(user);
  enableClassroom();
}
initialize();
