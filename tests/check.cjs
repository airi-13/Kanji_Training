// 実行: node tests/check.cjs（外部パッケージ不要）
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const src = ['lessons.js','catalog.js', 'practice.js'].map(name =>
  fs.readFileSync(path.join(__dirname, '..', name), 'utf8')).join('\n');
const grades = fs.readFileSync(path.join(__dirname,'../curriculum/grades.txt'),'utf8').trim().split('\n');
const context = {assert, console, grades};
vm.runInNewContext(src + '\n(' + check.toString() + ')()', context);
function check() {
  assert.equal(courses.length, 13);
  KanjiCatalog.validate(KanjiCatalog.initial());
  assert.equal(new Set(grades.join('')).size,1026);
  const assigned = new Map();
  grades.forEach((letters,i)=>{
    assert.equal(letters.length,[80,160,200,202,193,191][i]);
    for(const c of letters) assigned.set(c,i+1);
    assert.equal(courses[i+1].items.map(r=>r.target).join(''),letters);
  });
  let schoolCount=0;
  assert.equal(byId.size, items.length);
  for (const [grade, course] of courses.entries()) {
    assert(course.items.length >= 10);
    for (const item of course.items) {
      assert(/^[ぁ-んー]+$/u.test(item.kana));
      assert.equal(item.example.split('_').length, 2);
      assert(item.meaning && item.word && item.kana);
      if (!grade) assert(item.picture);
      if (grade>=1 && grade<=6) {
        schoolCount++;
        const {target,word,kana,example,meaning}=item;
        assert(word.includes(target) && !example.includes(target), target);
        assert.equal(writingPrompt(item).split('□').length,2);
        assert(!meaning.includes(word),word);
        assert.equal(correctAnswer({item,skill:'write'}),target);
        assert.equal(correctAnswer({item,skill:'cloze'}),word);
        if (alternate(item)) assert(accepts({item,skill:'read',method:'input'},alternate(item)));
        assert(accepts({item,skill:'write',method:'input'},word));
        for (const c of word+example+meaning) {
          if (/\p{Script=Han}/u.test(c) && c!=='々') assert(assigned.get(c)<=grade, target+' / '+c);
        }
      }
      for (const skill of Object.keys(skills)) {
        const q = {item, skill};
        const options = choices(q);
        assert.equal(options.length, grade === 0 ? 2 : grade < 3 ? 3 : 4);
        assert.equal(options.filter(x => accepts(q,x)).length, 1);
        if (skill==='read' && alternate(item)) assert(!options.includes(alternate(item)));
      }
    }
    for (const skill of [...Object.keys(skills), 'mix']) {
      const batch = makeSession({grade, count:10, skill, format:'word', method:'input', limit:10});
      assert.equal(new Set(batch.map(q=>q.item.id)).size, 10);
      assert(batch.every(q => q.item.grade === grade && q.limit === 10));
      assert(batch.every(q => q.skill !== 'write' || q.sentence));
      assert(batch.every(q => !choiceOnly(q.skill) || q.method === 'choice'));
      assert(batch.every(q => q.skill !== 'cloze' || q.sentence));
      if (skill === 'mix') assert.equal(new Set(batch.map(q=>q.skill)).size, 4);
    }
  }
  assert.equal(schoolCount,1026);
  const record = newRecord();
  const item = items[0];
  const write = {item, skill:'write', method:'draw'};
  recordAnswer(record,write,false,'self');
  recordAnswer(record,{item,skill:'read',method:'input'},true,'answer');
  assert.equal(reviewSession(record,-1).length, 1);
  assert.equal(reviewSession(record,0)[0].skill, 'write');
  assert.equal(reviewSession(record,1).length, 0);
  recordAnswer(record,write,true,'self');
  assert.equal(reviewSession(record,0).length,0);
  assert.equal(record.right,2);
  for (let i=0; i<200; i++) recordAnswer(record,write,true,'self');
  assert.equal(record.total,203);
  assert.equal(record.history.length,200);
  assert.equal(normalized(' ドリョク '),'どりょく');
  console.log('OK:', courses.length, 'courses,', items.length, 'entries,', schoolCount*4,'school exercises');
}
