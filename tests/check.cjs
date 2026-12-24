// 実行: node tests/check.cjs（外部パッケージ不要）
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const src = ['lessons.js', 'practice.js'].map(name =>
  fs.readFileSync(path.join(__dirname, '..', name), 'utf8')).join('\n');
const context = {assert, console};
vm.runInNewContext(src + '\n(' + check.toString() + ')()', context);
function check() {
  assert.equal(courses.length, 13);
  assert.equal(byId.size, items.length);
  for (const [grade, course] of courses.entries()) {
    assert(course.items.length >= 10);
    for (const item of course.items) {
      assert(/^[ぁ-んー]+$/u.test(item.kana));
      assert.equal(item.example.split('_').length, 2);
      assert(item.meaning && item.word && item.kana);
      if (!grade) assert(item.picture);
      for (const skill of Object.keys(skills)) {
        const q = {item, skill};
        const options = choices(q);
        assert.equal(options.length, grade === 0 ? 2 : grade < 3 ? 3 : 4);
        assert.equal(options.filter(x => x === correctAnswer(q)).length, 1);
      }
    }
    for (const skill of [...Object.keys(skills), 'mix']) {
      const batch = makeSession({grade, count:10, skill, format:'word', method:'input', limit:10});
      assert.equal(new Set(batch.map(q=>q.item.id)).size, 10);
      assert(batch.every(q => q.item.grade === grade && q.limit === 10));
      assert(batch.every(q => q.skill !== 'write' || q.sentence));
      assert(batch.every(q => q.skill !== 'meaning' || q.method === 'choice'));
      if (skill === 'mix') assert.equal(new Set(batch.map(q=>q.skill)).size, 3);
    }
  }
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
  console.log('OK:', courses.length, 'courses,', items.length, 'entries,', items.length*3, 'exercises');
}
