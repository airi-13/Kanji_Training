'use strict';

const isCheck=skill=>Mastery.keys.includes(skill);
function checkLabel(item,skill) {
  const {label,compound}=Mastery.info(item,skill);
  return label+(compound?' ・ '+compound.word:'');
}
function checkHome() {
  const school=items.filter(r=>r.target);
  $('masterLink').hidden=!school.length;
  const done=school.filter(r=>Mastery.assess(record.progress,r).done).length;
  $('masterCount').textContent=`習得 ${done} / ${school.length}字`;
}

let checkPage=0;
const pageSizeChecks=20;
const boardPool=()=>items.filter(r=>r.target && (!$('checkCourse').value || r.grade===Number($('checkCourse').value)));
function boardRange() {
  const pool=boardPool(), n=$('checkUnit').value;
  return n==='all'?pool:pool.slice(Number(n),Number(n)+10);
}
function reloadUnits(selected='all') {
  const pool=boardPool();
  $('checkUnit').replaceChildren(new Option('すべて（'+pool.length+'字）','all'));
  if($('checkCourse').value) {
    for(let i=0;i<pool.length;i+=10) {
      const chars=pool.slice(i,i+10).map(r=>r.target).join('');
      $('checkUnit').add(new Option(`${i+1}〜${i+chars.length}　${chars}`,String(i)));
    }
  }
  $('checkUnit').value=selected;
  if(!$('checkUnit').value)$('checkUnit').value='all';
  checkPage=0;
}
function openBoard(reset=false) {
  show('assessment');
  $('level').textContent='習得チェック';
  if(reset){
    $('checkCourse').replaceChildren(new Option('小学校全体',''));
    for(let i=1;i<=6;i++) $('checkCourse').add(new Option(courses[i].label,i));
    const grade=record.grade;
    $('checkCourse').value=grade>=1&&grade<=6?String(grade):'';
    $('checkGroup').value='-1';
    $('checkMode').value='pending';
    $('checkFilter').value='all';
    $('checkSearch').value='';
    $('checkMethod').value='input';
    reloadUnits($('unit').value);
  }
  renderBoard();
}
function getCheckBatch() {
  const mode=$('checkMode').value;
  const group=Number($('checkGroup').value);
  const rows=boardRange();
  const draw=$('checkMethod').value==='draw';
  if(mode!=='pending') return shuffled(Mastery.questions(rows,record.progress,group,mode,Infinity,draw)).slice(0,10);
  // 近い範囲の字で4項目を順に確認。未回答を先に出し、誤答を同じ回に重ねない。
  const batch=[],retry=[];
  const order=['mWrite1','mRead2','mWrite3','mRadical','mWrite2','mRead1','mOrder','mRead3'];
  for(let i=0;i<rows.length && batch.length<10;i+=5){
    const groupRows=rows.slice(i,i+5);
    const remaining=Mastery.questions(groupRows,record.progress,group,mode,40,draw);
    if(group===-1){
      // 5字の出題をずらし、同じ熟語の読みと書きが連続しないようにする。
      const rank=q=>{
        const column=groupRows.indexOf(q.item);
        return (order.indexOf(q.skill)+8-column)%8*5+column;
      };
      remaining.sort((a,b)=>rank(a)-rank(b));
    }
    const tried=q=>!!record.progress[keyFor(q.item,q.skill)];
    const untried=remaining.filter(q=>!tried(q));
    batch.push(...untried);
    retry.push(...remaining.filter(tried));
  }
  return [...batch,...retry].slice(0,10);
}
function renderBoard() {
  const rows=boardRange().map(r=>Mastery.assess(record.progress,r));
  $('checkSummary').innerHTML=Mastery.summaryHTML(rows);
  const batch=getCheckBatch();
  $('beginCheck').disabled=!batch.length;
  $('beginCheck').textContent=batch.length?'確認を始める（'+batch.length+'問）':'対象の問題はありません';
  const filter=$('checkFilter').value, query=normalized($('checkSearch').value);
  const filtered=rows.filter(r=>(filter==='all'||Mastery.status(r)===filter) &&
    (!query || r.item.target===query || Mastery.bank.get(r.item.target).words.some(w=>w.word.includes(query)||w.readings.some(k=>k.includes(query)))));
  const pages=Math.ceil(filtered.length/pageSizeChecks);
  checkPage=Math.min(checkPage,Math.max(0,pages-1));
  const from=checkPage*pageSizeChecks;
  $('checkRows').innerHTML=Mastery.tableHTML(filtered.slice(from,from+pageSizeChecks),true);
  $('checkPager').hidden=pages<=1;
  $('checkPage').textContent=(checkPage+1)+' / '+pages;
  $('checkPrev').disabled=!checkPage;
  $('checkNext').disabled=checkPage+1>=pages;
}
function setupBoard() {
  $('masterLink').onclick=()=>openBoard(true);
  $('checkCourse').onchange=()=>{reloadUnits(); renderBoard();};
  for(const name of ['checkUnit','checkGroup','checkMode','checkFilter','checkSearch']) $(name).oninput=()=>{checkPage=0;renderBoard();};
  $('beginCheck').onclick=$('continueCheck').onclick=()=>start(getCheckBatch());
  $('toBoard').onclick=()=>openBoard();
  $('checkPrev').onclick=()=>{checkPage--;renderBoard();$('checkRows').scrollIntoView();};
  $('checkNext').onclick=()=>{checkPage++;renderBoard();$('checkRows').scrollIntoView();};
  $('checkRows').onclick=e=>{
    const button=e.target.closest('button[data-group]');
    if(!button)return;
    const item=boardRange().find(r=>r.target===button.parentElement.dataset.char);
    const group=Number(button.dataset.group);
    const batch=mode=>Mastery.questions([item],record.progress,group,mode,8,$('checkMethod').value==='draw');
    const pending=batch('pending');
    start(pending.length?pending:batch('all'));
  };
}
let loadingPaths;
function loadStrokes() {
  if(globalThis.strokeData)return Promise.resolve();
  if(!loadingPaths) loadingPaths=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='curriculum/strokes.js';
    script.onload=resolve;
    script.onerror=()=>{loadingPaths=null;reject(new Error('筆順データの読み込みに失敗しました。'));};
    document.head.append(script);
  });
  return loadingPaths;
}
function radicalTitle(entry) {return entry.radical+'（'+entry.name+'）';}
function radicalOptions(entry) {
  const options=[entry];
  // 同じ部首の字形違いを、同時に選択肢にしない。
  const family=radical=>['人亻','言訁','水氵','刀刂','肉月','心忄','手扌','玉王','火灬','示礻','乙乚','犬犭','衣衤','阜阝','日曰','口囗','老耂','夊夂'].find(s=>s.includes(radical))||radical;
  for(const other of shuffled([...Mastery.bank.values()])){
    if(options.some(r=>family(r.radical)===family(other.radical) || r.name===other.name))continue;
    options.push(other);
    if(options.length===4)break;
  }
  return shuffled(options).map(radicalTitle);
}
// 読みと空欄だけでは同音の熟語を区別しづらい場合は意味も示す。
const writingHints={
  火事:'建物などがもえること',家事:'そうじや料理などの仕事',公演:'人前で劇や音楽を見せること',公園:'遊具や広場がある場所',
  科学:'自然のしくみなどを調べる学問',化学:'物質の性質や変化を調べる学問',協力:'力を合わせること',強力:'力がとても強いこと',
  兄弟:'男のきょうだい',姉弟:'姉と弟',兄妹:'兄と妹',工作:'紙や木などでものを作ること',耕作:'田畑で作物を育てること',
  高山:'高い山',鉱山:'鉱石をほり出す山',競争:'勝ち負けをきそうこと',競走:'走る速さをきそうこと',
  故里:'ふるさと。「さとやま」の最初の字を使う',故郷:'生まれ育った場所',
  指名:'名前をあげて選ぶこと',氏名:'名字と名前',賞品:'入賞した人におくる品物',商品:'店で売る品物',
  等分:'同じ大きさに分けること',糖分:'食べ物などにふくまれる甘い成分',保険:'病気や事故にお金で備える仕組み',保健:'健康を守ること',
  鉱物:'岩石をつくる物質',好物:'好きな食べ物',照明:'部屋などを明るくするもの',証明:'正しいと示すこと',
  一票:'投票で一人が投じる分',一俵:'米などを入れるわらの袋一つ分',移動:'場所を変えること',異動:'勤め先で役目や部署が変わること',
  飼料:'家畜のえさ',史料:'歴史を調べる手がかりとなるもの',資料:'発表や研究に使うデータなど',保障:'安全や権利を守ること',保証:'確かだと約束すること',
  伝染:'病気がうつること',回答:'質問に返事をすること',解答:'問題を解いて答えること',機械:'動力で動く装置など',器械:'運動や実験に使う道具など',
  私立:'個人や学校法人などが設立すること',共同:'いっしょに行うこと',追究:'深く調べて明らかにすること',日光:'太陽の光',天気:'空の様子',
  性格:'その人らしい考え方やふるまい',正確:'まちがいがないこと',児童:'小学生くらいの子ども',旗手:'旗を持つ人',
  週間:'七日間をひとまとまりとする期間',週刊:'毎週一回発行すること',人口:'住んでいる人の数',人間:'人のこと',校長:'学校の責任者',
  会社:'人が集まって事業をする組織',意志:'何かをやろうとする気持ち',医院:'医師が診察する所',委員:'選ばれて役目を引き受けた人',
  予防:'病気などを前もって防ぐこと',日誌:'日ごとの出来事を記したもの',辞典:'言葉の意味などを調べる本',講演:'人前で話をすること',
  生物:'生きているもの',首都:'国の政治の中心となる都市',反映:'影響がはっきりと現れること',計算:'数を足したり引いたりすること',
  交代:'人や役目が入れかわること',朝日:'朝にのぼる太陽',検討:'よく調べて考えること',童話:'子どものために書かれた物語'
};
function askCheck(q) {
  const {item,skill}=q, letter=item.target;
  const {group,entry,compound,label,index}=Mastery.info(item,skill);
  $('task').textContent=['熟語の読みを答えよう','□ に入る漢字を1字書こう','書き順どおりになぞろう','部首を選ぼう'][group];
  $('time').textContent='習得チェック ・ '+label+(compound?' '+(index+1)+'/3':'');
  $('bar').style.width=(logs.length+1)/questions.length*100+'%';
  const prompt=$('prompt'),host=$('response');
  prompt.replaceChildren();
  host.replaceChildren();
  const word=document.createElement('div');
  word.className='target-word solo';
  if(group===0)word.textContent=compound.word;
  if(group===1){
    word.textContent=compound.word.replace(letter,'□');
    const kana=document.createElement('div');
    kana.className='clue';
    kana.textContent=compound.readings[0];
    prompt.append(kana);
  }
  if(group===3)word.textContent=letter;
  if(group!==2)prompt.append(word);
  if(group===1 && writingHints[compound.word]){
    const hint=document.createElement('div');
    hint.className='clue';
    hint.textContent=writingHints[compound.word];
    prompt.append(hint);
  }
  const skip=document.createElement('button');
  skip.className='skip';
  skip.textContent='わからない・答えを見る';
  skip.onclick=()=>grade(false,'skip');
  if(group===2){
    prompt.classList.add('compact');
    prompt.textContent=letter+'　指やペンで一画ずつ書いてください。';
    const load=()=>{
      host.textContent='書き順を読み込んでいます…';
      loadStrokes().then(()=>{
        if(stage!=='quiz'||questions[logs.length]!==q)return;
        host.replaceChildren();
        StrokeOrder.show(host,letter,wrong=>{
          grade(wrong<0,'answer',wrong<0?'':(wrong+1)+'画目から確認しよう');
        });
        host.append(skip);
      }).catch(()=>{
        if(stage!=='quiz'||questions[logs.length]!==q)return;
        host.innerHTML='<p class="error">書き順を表示できませんでした。</p><button>もう一度読み込む</button>';
        host.querySelector('button').onclick=load;
      });
    };
    load();
    return;
  }
  if(group===3){
    const grid=document.createElement('div');
    grid.className='grid radicals';
    for(const option of radicalOptions(entry)){
      const btn=document.createElement('button');
      btn.textContent=option;
      btn.onclick=()=>grade(option===radicalTitle(entry),'answer',option);
      grid.append(btn);
    }
    host.append(grid);
  }else if(q.method==='draw')drawPads(q);
  else {
    host.innerHTML=`<form id="answerForm"><label>${group?'漢字を入力':'ひらがなで入力'}<input id="answer" required autocomplete="off" maxlength="32"></label><button class="primary">回答する</button></form>`;
    $('answerForm').onsubmit=e=>{
      e.preventDefault();
      const text=$('answer').value.trim();
      if(!text)return;
      const ok=group?[letter,compound.word].includes(normalized(text)):compound.readings.includes(normalized(text));
      grade(ok,'answer',text);
    };
    $('answer').focus({preventScroll:true});
  }
  host.append(skip);
}
function feedbackCheck(q,verdict,ok,value,cause) {
  const {item,skill}=q;
  const {group,entry,compound,label}=Mastery.info(item,skill);
  const board=Mastery.assess(record.progress,item), box=$('feedback');
  const answer=compound?compound.word+'（'+compound.readings[0]+'）':group===3?radicalTitle(entry):item.target+'　'+entry.count+'画';
  const other=ok&&group===0&&normalized(value)!==compound.readings[0];
  $('time').textContent=label;
  box.innerHTML=`<b class="${ok?'correct':'wrong'}">${verdict}${cause==='self'?'（自己採点）':''}</b>
    ${value&&!ok?'<p>'+(group===2?'':'あなたの答え　')+escapeText(value)+'</p>':''}
    <p class="checkAnswer">${answer}</p>
    ${other?'<p>「'+escapeText(value)+'」も正解です。</p>':''}
    <div id="strokeDemo"></div>
    <p class="muted">${item.target}　${Mastery.status(board)}　正解 ${board.cells.reduce((n,c)=>n+c.n,0)} / 8問</p>
    <button class="primary" id="next">${logs.length===questions.length?'結果を見る':'次へ'}</button>`;
  if(group===2){
    $('prompt').replaceChildren();
    StrokeOrder.model($('strokeDemo'),item.target,value?parseInt(value,10)-1:-1);
  }
  $('next').onclick=ask;
  $('next').focus({preventScroll:true});
  $('next').scrollIntoView({block:'nearest'});
}
function checkResults(){
  const checked=[...new Set(questions.map(q=>q.item))].map(item=>Mastery.assess(record.progress,item));
  $('resultProgress').innerHTML=Mastery.tableHTML(checked,false);
  $('breakdown').textContent=Mastery.groups.map(g=>{
    const entries=logs.filter(l=>g.keys.includes(l.skill));
    return entries.length?g.title+' '+entries.filter(l=>l.ok).length+'/'+entries.length:'';
  }).filter(Boolean).join('　');
  $('continueCheck').hidden=!getCheckBatch().length;
}
