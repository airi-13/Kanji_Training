'use strict';

const skills = {read:'読み', write:'書き', meaning:'意味', cloze:'例文穴埋め'};
const items = courses.flatMap(course => course.items);
const byId = new Map(items.map(item => [item.id, item]));
const keyFor = (item, skill) => skill + ':' + item.id;
const choiceOnly = skill => skill === 'meaning' || skill === 'cloze';
function correctAnswer({item,skill}) {
  if (skill === 'write' || skill.startsWith('mWrite')) return item.target || item.word;
  return item[{read:'kana',meaning:'meaning',cloze:'word'}[skill]];
}
// 例文の文脈で成り立つ別の読み。教材を変更した際に誤適用しないよう表記と読みを照合する。
const extraKana = new Map([
  ['家-いえ','うち'], ['魚-さかな','うお'], ['工場-こうじょう','こうば'],
  ['行く-いく','ゆく'], ['昨日-きのう','さくじつ'], ['故郷-こきょう','ふるさと'],
  ['私-わたし','わたくし'], ['他-ほか','た'], ['得る-える','うる']
]);
function alternate(item) {
  return item.target && extraKana.get(item.word+'-'+item.kana);
}
function accepts(q,text) {
  const answer = normalized(text);
  return answer === normalized(correctAnswer(q)) ||
    (q.skill === 'read' && q.method === 'input' && answer === alternate(q.item)) ||
    (q.skill === 'write' && q.method === 'input' && answer === normalized(q.item.word));
}
function writingPrompt(item) {
  return item.target ? item.word.replace(item.target,'□') : item.kana;
}

function normalized(value) {
  return value.normalize('NFKC').trim()
    .replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 96));
}

function shuffled(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const n = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[n]] = [copy[n], copy[i]];
  }
  return copy;
}

function makeSession(settings) {
  const pool = settings.pool ?? (settings.grade === -1 ? items : courses[settings.grade].items);
  const directions = shuffled(Object.keys(skills));
  return shuffled(pool).slice(0, settings.count).map((item, index) => {
    const skill = settings.skill === 'mix' ? directions[index % directions.length] : settings.skill;
    // 同音の語が区別できるよう、書き取りには必ず文脈を添える。
    const sentence = skill === 'cloze' || skill === 'write' || settings.format === 'example' ||
      (settings.format === 'mix' && Math.random() < 0.5);
    const method = choiceOnly(skill) ? 'choice' : settings.method;
    return {item, skill, sentence, method, limit: settings.limit};
  });
}

function choices(q) {
  const {item, skill} = q;
  const size = item.grade === 0 ? 2 : item.grade < 3 ? 3 : 4;
  const option = item => correctAnswer({item,skill});
  const otherReading = alternate(item);
  const eligible = other =>
    other.id !== item.id && other.kana !== item.kana && other.kana !== otherReading && other.word !== item.word && option(other) !== option(item) && other.meaning !== item.meaning &&
    !(item.target && skill==='write' && item.word.includes(option(other))) &&
    !(choiceOnly(skill) && (item.word.includes(other.word) || other.word.includes(item.word)));
  const wrong = courses[item.grade].items.filter(eligible);
  if (wrong.length < size - 1) {
    wrong.push(...items.filter(other=>other.grade!==item.grade && eligible(other))
      .sort((a,b)=>Math.abs(a.grade-item.grade)-Math.abs(b.grade-item.grade)).slice(0,size));
  }
  const options = new Set([correctAnswer(q)]);
  // 文字数だけで正解を推測しにくくする。距離が同じ候補はランダム順。
  const gap = other => Math.abs(option(other).length - option(item).length);
  for (const other of shuffled(wrong).sort((a,b) => gap(a)-gap(b))) {
    options.add(option(other));
    if (options.size === size) break;
  }
  return shuffled([...options]);
}

function newRecord() {
  return {grade:1, total:0, right:0, progress:{}, history:[]};
}

function recordAnswer(record, q, ok, cause, now = Date.now()) {
  const {item, skill, method} = q;
  const key = keyFor(item, skill);
  const entry = record.progress[key] ??= {attempts:0, right:0};
  entry.attempts++;
  entry.right += Number(ok);
  entry.missed = !ok;
  entry.method = method;
  record.total++;
  record.right += Number(ok);
  // 回答の自由入力や筆跡は保存しない。
  const log = {id:item.id, skill, method, ok, cause, now};
  record.history.unshift(log);
  record.history.length = Math.min(200, record.history.length);
  return log;
}

function reviewSession(record, grade) {
  const pending = [];
  for (const item of items) {
    if (grade !== -1 && item.grade !== grade) continue;
    for (const skill of Object.keys(skills)) {
      const progress = record.progress[keyFor(item, skill)];
      if (progress?.missed) {
        pending.push({item, skill, method:progress.method, sentence:true, limit:0});
      }
    }
  }
  return shuffled(pending);
}
