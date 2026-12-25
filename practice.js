'use strict';

const skills = {read:'読み', write:'書き', meaning:'意味'};
const items = courses.flatMap(course => course.items);
const byId = new Map(items.map(item => [item.id, item]));
const keyFor = (item, skill) => skill + ':' + item.id;
const fieldFor = skill => ({read:'kana', write:'word', meaning:'meaning'})[skill];
const correctAnswer = q => q.item[fieldFor(q.skill)];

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
  const pool = settings.grade === -1 ? items : courses[settings.grade].items;
  const directions = shuffled(Object.keys(skills));
  return shuffled(pool).slice(0, settings.count).map((item, index) => {
    const skill = settings.skill === 'mix' ? directions[index % directions.length] : settings.skill;
    // 同音の語が区別できるよう、書き取りには必ず文脈を添える。
    const sentence = skill === 'write' || settings.format === 'example' ||
      (settings.format === 'mix' && Math.random() < 0.5);
    const method = skill === 'meaning' ? 'choice' : settings.method;
    return {item, skill, sentence, method, limit: settings.limit};
  });
}

function choices(q) {
  const {item, skill} = q;
  const size = item.grade === 0 ? 2 : item.grade < 3 ? 3 : 4;
  const field = fieldFor(skill);
  const eligible = other =>
    other.id !== item.id && other.kana !== item.kana && other.word !== item.word && other[field] !== item[field];
  const wrong = courses[item.grade].items.filter(eligible);
  if (wrong.length < size - 1) {
    wrong.push(...items.filter(other=>other.grade!==item.grade && eligible(other))
      .sort((a,b)=>Math.abs(a.grade-item.grade)-Math.abs(b.grade-item.grade)).slice(0,size));
  }
  const options = new Set([correctAnswer(q)]);
  // 文字数だけで正解を推測しにくくする。距離が同じ候補はランダム順。
  const gap = other => Math.abs(other[field].length - item[field].length);
  for (const other of shuffled(wrong).sort((a,b) => gap(a)-gap(b))) {
    options.add(other[field]);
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
