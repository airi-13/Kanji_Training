'use strict';

const $ = id=>document.getElementById(id);
const {remote,read,save,request,validate} = KanjiCatalog;
const pageSize=15;
let rows=[],revision=0,page=0,editing=null,busy=false;
const newId=()=>crypto.randomUUID();
const toHira = text=>text.normalize('NFKC').replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96));
function node(tag,text,style) {
  const element = document.createElement(tag);
  element.textContent = text;
  if(style) element.className=style;
  return element;
}
function action(text,fn) {
  const button=node('button',text);
  button.onclick=()=>run(fn);
  return button;
}
function notify(text,err=false) {
  $('message').textContent=text;
  $('message').className=err?'error':'correct';
}
async function run(fn) {
  if(busy) return;
  busy=true;
  notify('');
  try {await fn();}
  catch(e) {
    notify(e.message,true);
    if($('editor').open) $('editError').textContent=e.message;
    else $('message').scrollIntoView({block:'nearest'});
  } finally {busy=false;}
}
for (const [index,course] of courses.entries()) {
  for(const name of ['gradeFilter','grade']) $(name).add(new Option(course.label,index));
}

function render() {
  const live=rows.filter(r=>r.active).length;
  $('totals').textContent=`全${rows.length}件　出題中 ${live}件`;
  const grade=$('gradeFilter').value, state=$('statusFilter').value,term=toHira($('filter').value.trim());
  const matched=rows.filter(r=>(!grade||r.grade===Number(grade))&&(!state||Number(r.active)===Number(state))&&
    [r.word,r.kana,r.meaning].some(text=>text.includes(term)));
  const pages=Math.max(1,Math.ceil(matched.length/pageSize));
  page=Math.max(0,Math.min(pages-1,page));
  $('matched').textContent=matched.length+'件を表示';
  $('page').textContent=`${page+1} / ${pages}`;
  $('prev').disabled=page===0;
  $('nextPage').disabled=page===pages-1;
  $('entries').replaceChildren();
  if(!matched.length) $('entries').append(node('p','条件に合う教材がありません。','muted'));
  for (const entry of matched.slice(page*pageSize,(page+1)*pageSize)) {
    const line=node('div','','answer-row');
    const detail=node('div','','detail');
    if(entry.target) detail.append(node('span',entry.target,'focusChar'));
    detail.append(node('strong',entry.word+'　'+entry.kana),node('small',courses[entry.grade].label+' ・ '+entry.example.replace('_',entry.word)));
    if(entry.target){
      const data=Mastery.bank.get(entry.target);
      detail.append(node('small','習得チェック　'+data.words.map(w=>w.word).join('・')+'　'+data.count+'画　'+data.radical+'（'+data.name+'）'));
    }
    const toggle=action(entry.active?'非公開にする':'出題を再開',async ()=>{
      if(entry.active && !confirm(entry.word+' を出題対象から外しますか？')) return;
      await persist(rows.map(r=>r.id===entry.id?{...r,active:!r.active}:r),entry.word+' の出題状態を更新しました。');
    });
    line.append(detail,node('span',entry.active?'出題中':'非公開',entry.active?'correct':'muted'),action('編集',()=>edit(entry)),toggle);
    $('entries').append(line);
  }
}
async function persist(updated,message) {
  const result=await save(updated,revision);
  rows=updated.map(r=>({...r,target:globalThis.kanjiTargets.get(r.id)||''}));
  revision=result.revision;
  render();
  notify(message+' 学習画面を再読み込みすると反映されます。');
}
function resetPage(){page=0;render();}
$('gradeFilter').onchange=$('statusFilter').onchange=$('filter').oninput=resetPage;
$('prev').onclick=()=>{page--;render();$('bank').scrollIntoView();};
$('nextPage').onclick=()=>{page++;render();$('bank').scrollIntoView();};

function preview(){
  const target=$('word').value||'漢字';
  const parts=$('example').value.split('_');
  $('sample').replaceChildren(node('span',parts[0]),node('span',target,'target-word'),node('span',parts.slice(1).join('_')));
}
function edit(entry){
  editing=entry;
  $('editTitle').textContent=entry?(entry.target?'教材を編集　学習する字「'+entry.target+'」':'教材を編集'):'教材を追加';
  for(const field of ['word','kana','meaning','example','picture']) $(field).value=entry?.[field]||'';
  $('grade').value=entry?.grade??($('gradeFilter').value||1);
  $('active').value=entry?.active===false?'0':'1';
  $('editError').textContent='';
  preview();
  $('editor').showModal();
}
$('cancel').onclick=()=>$('editor').close();
$('add').onclick=()=>edit(null);
$('editForm').oninput=preview;
$('editForm').onsubmit=e=>{
  e.preventDefault();
  run(async()=>{
    const entry={id:editing?.id||newId(),grade:Number($('grade').value),active:$('active').value==='1'};
    for(const field of ['word','kana','meaning','example','picture']) entry[field]=$(field).value.trim();
    entry.kana=toHira(entry.kana);
    const updated=editing?rows.map(r=>r.id===editing.id?entry:r):[entry,...rows];
    $('commit').disabled=true;
    try {
      await persist(updated,entry.word+' を保存しました。');
      $('editor').close();
      if(!editing) {
        $('filter').value=$('gradeFilter').value=$('statusFilter').value='';
        resetPage();
      }
    } finally {$('commit').disabled=false;}
  });
};

const csvHeader=['ID','コース番号','表記','読み','例文','意味','絵文字','出題状態'];
function quote(text){
  let s=String(text);
  if (/^[=+@\-\t\r]/.test(s)) s="'"+s;
  return '"'+s.replaceAll('"','""')+'"';
}
$('csv').onclick=()=>{
  const data=[csvHeader,...rows.map(r=>[r.id,r.grade,r.word,r.kana,r.example,r.meaning,r.picture,r.active?'出題中':'非公開'])];
  const blob=new Blob(['\uFEFF'+data.map(line=>line.map(quote).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
  const link=document.createElement('a');
  link.href=URL.createObjectURL(blob);
  link.download='kanji.csv';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
};
function parseCSV(text){
  const lines=text.replace(/^\uFEFF/,'').split(/\r\n|\n|\r/).filter(s=>s.trim());
  return lines.map((line,i)=>{
    let inside=false,field='',fields=[];
    for(let j=0;j<line.length;j++){
      const c=line[j];
      if(c==='"'&&inside&&line[j+1]==='"'){field+='"';j++;}
      else if(c==='"') inside=!inside;
      else if(c===','&&!inside){fields.push(field);field='';}
      else field+=c;
    }
    fields.push(field);
    if(inside||fields.length!==8) throw Error(`${i+1}行目の引用符か列数を確認してください。`);
    return fields.map(f=>f.trim().replace(/^'(?=[=+@-])/,''));
  });
}
$('loadCsv').onclick=()=>$('csvInput').click();
$('csvInput').onchange=e=>{
  const file=e.target.files[0];
  e.target.value='';
  if(!file) return;
  run(async()=>{
    if(file.size>1800000) throw Error('CSVは1.8MBまでです。');
    const [head,...data]=parseCSV(await file.text());
    if(head?.join()!==csvHeader.join()||!data.length) throw Error('CSV出力と同じ見出しと、1件以上の教材が必要です。');
    let adds=0,changes=0;
    const map=new Map(rows.map(r=>[r.id,r])),used=new Set();
    for(const [i,[id,g,word,kana,example,meaning,picture,state]] of data.entries()){
      if((id&&(!map.has(id)||used.has(id)))||!/^(?:[0-9]|1[0-2])$/.test(g)||!['出題中','非公開'].includes(state))
        throw Error(`${i+2}行目のID、コース番号、出題状態を確認してください。`);
      if(id) used.add(id);
      const entry={id:id||newId(),grade:Number(g),word,kana:toHira(kana),example,meaning,picture,active:state==='出題中'};
      if(!id) adds++;
      else if(Object.keys(entry).some(k=>map.get(id)[k]!==entry[k])) changes++;
      map.set(entry.id,entry);
    }
    const updated=validate([...map.values()]);
    if(!adds&&!changes) return notify('教材に変更はありません。');
    if(confirm(`新規 ${adds}件、更新 ${changes}件です。取り込みますか？`)) await persist(updated,'CSVを取り込みました。');
  });
};

async function students() {
  $('roster').replaceChildren();
  const data=await request('admin/students');
  if(!data.rows.length) $('roster').append(node('p','生徒を登録すると学習状況を確認できます。','muted'));
  for(const r of data.rows){
    const line=node('div','','answer-row');
    const detail=node('div',r.id+(r.enabled?'':'（停止中）'),'detail');
    const rate=r.total?Math.round(100*r.correct/r.total)+'%':'—';
    detail.append(node('small',`正解 ${r.correct} / ${r.total}問　正答率 ${rate}`));
    if (r.updated) detail.append(node('small','最終学習　'+new Date(r.updated).toLocaleString('ja-JP')));
    line.append(detail,action('習得状況',()=>showReport(r.id)),action('再発行',async()=>{
      if(confirm(r.id+' のコードを再発行し、以前のコードを無効にしますか？')) await issue(r.id,true);
    }));
    if(r.enabled) line.append(action('利用停止',async()=>{
      if(!confirm(r.id+' の利用を停止しますか？')) return;
      await request('admin/disable',{id:r.id});
      await students();
    }));
    $('roster').append(line);
  }
}
async function issue(id,replace){
  const {code}=await request('admin/issue',{id,replace});
  $('owner').textContent='生徒番号　'+id;
  $('issuedCode').textContent=code;
  $('issued').showModal();
  $('number').value='';
  await students();
}
$('dismiss').onclick=()=>$('issued').close();
$('issued').onclose=()=>$('issuedCode').textContent='';
$('register').onsubmit=e=>{e.preventDefault();run(()=>issue($('number').value,false));};
function tab(roster){
  $('heading').textContent=roster?'生徒管理':'教材管理';
  $('bank').hidden=roster;
  $('students').hidden=!roster;
  $('showStudents').classList.toggle('active',roster);
  $('showBank').classList.toggle('active',!roster);
  notify('');
  if(roster) run(students);
}
$('showStudents').onclick=()=>tab(true);
$('showBank').onclick=()=>tab(false);

async function openBank(){
  const data=await read(true);
  rows=data.rows;
  revision=data.revision;
  $('sign').hidden=true;
  $('workspace').hidden=false;
  $('sections').hidden=$('exit').hidden=!remote;
  $('localNotice').hidden=$('resetDemo').hidden=remote;
  render();
}
$('auth').onsubmit=async e=>{
  e.preventDefault();
  const code=$('secret').value;
  $('secret').value='';
  try{
    await request('admin/login',{code});
    await openBank();
  }catch(err){$('authError').textContent=err.message;}
};
$('exit').onclick=()=>run(async()=>{await request('admin/logout');location.replace('./');});
$('resetDemo').onclick=()=>run(async()=>{
  if(!remote&&confirm('このブラウザで追加・編集した教材をすべて初期状態に戻しますか？')){
    await persist(KanjiCatalog.initial(),'初期教材に戻しました。');
  }
});
openBank().catch(err=>{
  $('sign').hidden=!remote;
  if(!remote) {
    $('workspace').hidden=false;
    notify(err.message,true);
  }else if(err.message!=='ログインしてください。') $('authError').textContent=err.message;
});

async function showReport(id) {
  const {marks}=await request('admin/mastery',{id});
  const progress=Object.fromEntries(marks.map(([key,missed])=>[key,{missed}]));
  const school=rows.filter(r=>r.active&&r.target);
  const grade=$('reportGrade'),filter=$('reportStatus');
  grade.replaceChildren(new Option('小学校全体',''));
  for(let i=1;i<=6;i++)grade.add(new Option(courses[i].label,i));
  filter.value='all';
  const draw=()=>{
    const assessed=school.filter(r=>!grade.value||r.grade===Number(grade.value)).map(r=>Mastery.assess(progress,r));
    $('reportSummary').innerHTML=Mastery.summaryHTML(assessed);
    $('reportRows').innerHTML=Mastery.tableHTML(assessed.filter(r=>filter.value==='all'||Mastery.status(r)===filter.value),false);
  };
  grade.onchange=filter.onchange=draw;
  $('reportTitle').textContent='生徒 '+id+' の習得状況';
  draw();
  $('report').showModal();
  $('report').scrollTop=0;
}
$('closeReport').onclick=()=>$('report').close();
$('report').onclose=()=>{
  $('reportGrade').onchange=$('reportStatus').onchange=null;
  for(const id of ['reportTitle','reportSummary','reportRows']) $(id).replaceChildren();
};
