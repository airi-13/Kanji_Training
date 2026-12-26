const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const context=vm.createContext({console,assert});
const code=['lessons.js','practice.js','curriculum/checks.js','curriculum/strokes.js',
  'mastery-core.js','mastery.js','cloud.js'].map(file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8')).join('\n');
vm.runInContext("const KanjiCatalog = {remote:false};\n"+code+'\n('+checks.toString()+')()',context);
function checks(){
  const targets=items.filter(item=>item.target),rec=newRecord();
  assert.equal(targets.length,1026);
  assert.equal([...Mastery.bank.keys()].join(''),targets.map(r=>r.target).join(''));
  assert.equal(Object.keys(strokeData).length,1026);
  const prompts=new Map(), all={};
  for(const item of targets) {
    const c=item.target, entry=Mastery.bank.get(c);
    assert(entry.radical && entry.name);
    const options=radicalOptions(entry);
    assert.equal(new Set(options).size,4);
    assert(options.includes(radicalTitle(entry)));
    assert.equal(strokeData[c].length,entry.count);
    assert(strokeData[c].length && strokeData[c].every(path=>/^[Mm]/.test(path)));
    assert.equal(new Set(entry.words.map(r=>r.word)).size,3,c);
    for(const {word,readings} of entry.words) {
      assert(/^[一-龯]{2,}$/.test(word),word);
      assert.equal(word.split(c).length,2,word);
      assert(readings.length>0 && readings.every(k=>/^[ぁ-んー]+$/.test(k)),word);
      const prompt=word.replace(c,'□')+readings[0]+(writingHints[word]||'');
      if(prompts.has(prompt))assert.equal(prompts.get(prompt),c,prompt);
      prompts.set(prompt,c);
    }
    // 以前の通常学習を全問正解しても習得チェックは未確認。
    for(const skill of Object.keys(skills))recordAnswer(rec,{item,skill,method:'choice'},true,'answer');
    assert.equal(Mastery.assess(rec.progress,item).tried,false);
    const batch=Mastery.questions([item],rec.progress);
    assert.equal(batch.length,8);
    assert.equal(new Set(batch.map(q=>q.skill)).size,8);
    for(const q of batch){
      assert(!Mastery.assess(rec.progress,item).done);
      recordAnswer(rec,q,true,'answer');
      all[keyFor(item,q.skill)]=[1,1,false,q.method];
      if(q.skill.startsWith('mWrite'))assert.equal(correctAnswer(q),item.target);
    }
    assert(Mastery.assess(rec.progress,item).done);
    assert.equal(Mastery.questions([item],rec.progress).length,0);
  }
  assert.equal(Object.keys(all).length,8208);
  const restored=restoreClassroom({grade:1,p:all,h:[]});
  assert.equal(restored.total,8208);
  const summary=Mastery.summary(targets.map(item=>Mastery.assess(restored.progress,item)));
  assert.equal(summary.done,1026);
  assert(summary.counts.every(n=>n===1026));
  for(const skill of Mastery.keys){
    const q={item:targets[0],skill,method:'choice'};
    recordAnswer(rec,q,false,'skip');
    assert(!Mastery.assess(rec.progress,q.item).done);
    assert.equal(Mastery.questions(targets,rec.progress,-1,'missed')[0].skill,skill);
    recordAnswer(rec,q,true,'answer');
    assert(Mastery.assess(rec.progress,q.item).done);
  }
  console.log('OK: 1026 characters × (3 readings + 3 writings + stroke order + radical), 8208 checks');
}
