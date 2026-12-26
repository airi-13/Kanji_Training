// 各熟語の読み・書きは別の記録。通常練習と区別し、最新の回答で判定する。
(function (global) {
  'use strict';
  const bank = new Map(global.checkData.trim().split('\n').map(line=>{
    const [target,radical,name,count,...words] = line.split(' ');
    return [target, {radical,name,count:Number(count), words:words.map(s=>{
      const [word,kana]=s.split('=');
      return {word, readings:kana.split(',')};
    })}];
  }));
  const groups = [
    {title:'読み',keys:['mRead1','mRead2','mRead3']},
    {title:'書き',keys:['mWrite1','mWrite2','mWrite3']},
    {title:'書き順',keys:['mOrder']},
    {title:'部首',keys:['mRadical']}
  ];
  const keys = groups.flatMap(g=>g.keys);
  const category = skill=>groups.findIndex(g=>g.keys.includes(skill));
  function info(item,skill) {
    const entry=bank.get(item.target);
    const group=category(skill);
    const index=groups[group].keys.indexOf(skill);
    return {entry,group,index,label:groups[group].title,compound:group<2?entry.words[index]:null};
  }
  function assess(progress,item) {
    const cells=groups.map(g=>{
      const marks=g.keys.map(k=>progress[k+':'+item.id]);
      const n=marks.filter(mark=>mark && !mark.missed).length;
      return {n,complete:n===marks.length,tried:marks.some(Boolean),missed:marks.some(mark=>mark?.missed)};
    });
    return {item,cells,done:cells.every(s=>s.complete),tried:cells.some(s=>s.tried),missed:cells.some(s=>s.missed)};
  }
  function summary(results) {
    return {done:results.filter(s=>s.done).length,total:results.length,
      counts:groups.map((_,i)=>results.filter(s=>s.cells[i].complete).length)};
  }
  function label(cell,i) {
    if(i<=1) return cell.n+'/3';
    return cell.complete?'○':cell.missed?'×':'—';
  }
  const markClass = cell=>cell.complete?'passed':cell.missed?'missed':cell.tried?'begun':'';
  const status = r=>r.done?'習得済み':r.missed?'要復習':r.tried?'確認中':'未確認';
  // 書き取りを先に出し、答えが次の問題でそのまま見えないように字を分散させる。
  function questions(rows,progress,group=-1,mode='pending',limit=10,draw=false) {
    const batch=[];
    const apply=group<0?[1,0,2,3]:[group];
    for(const i of apply) {
      for(const skill of groups[i].keys) {
        for (const item of rows) {
          const last=progress[skill+':'+item.id];
          if(mode==='missed' && !last?.missed) continue;
          if(mode==='pending' && last && !last.missed) continue;
          batch.push({item,skill,method:i===3?'choice':i===2||i===1&&draw?'draw':'input',limit:0});
          if(batch.length>=limit) return batch;
        }
      }
    }
    return batch;
  }
  global.Mastery = {bank,keys,groups,info,assess,summary,label,markClass,status,questions};
})(globalThis);

Object.assign(Mastery,{
  summaryHTML(rows) {
    const {total,done,counts}=this.summary(rows);
    return `<div class="meterHeader"><b>習得済み　${done} / ${total} 字</b><span>${total?Math.floor(100*done/total):0}%</span></div>
      <progress value="${done}" max="${total||1}"></progress>
      <div class="masterCounts">${this.groups.map(({title},i)=>`<div>${title}<strong>${counts[i]}字</strong></div>`).join('')}</div>`;
  },
  tableHTML(rows,interactive) {
    if(!rows.length)return '<p class="muted">該当する漢字はありません。</p>';
    const tag=interactive?'button':'span';
    return `<div class="masterLine tableTitle"><span>漢字</span><span>読み</span><span>書き</span><span>書き順</span><span>部首</span></div>`+
      rows.map(r=>`<div class="masterLine" data-char="${r.item.target}">
        <${tag} data-group="-1" class="charKey" aria-label="${r.item.target} ${this.status(r)}">${r.item.target}<small>${this.status(r)}</small></${tag}>
        ${r.cells.map((cell,i)=>`<${tag} data-group="${i}" class="${this.markClass(cell)}" aria-label="${r.item.target} ${this.groups[i].title} ${this.label(cell,i)}">${this.label(cell,i)}</${tag}>`).join('')}
      </div>`).join('');
  }
});
