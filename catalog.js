// 同じ教材形式を学習画面、教材管理、Workerで使用する。
(function (global) {
  'use strict';
  const remote = typeof document !== 'undefined' && document.documentElement.dataset.worker === 'yes';
  const key = 'kanji-training.catalog.v1';
  function validate(rows) {
    const words = new Set(), ids = new Set();
    if (!Array.isArray(rows) || !rows.length || rows.length > 5000) throw Error('教材数は1〜5,000件にしてください。');
    for (const [index, row] of rows.entries()) {
      const {id, word, kana, grade, meaning, example, picture = '', active} = row;
      function check(ok, msg) {
        if (!ok) throw Error(`${index + 1}件目　${msg}`);
      }
      check(typeof id === 'string' && /^[\p{L}0-9ー々-]{1,80}$/u.test(id) && !ids.has(id),'教材IDが不正または重複しています。');
      check(Number.isInteger(grade) && grade >= 0 && grade <= 12,'コースを指定してください。');
      check(typeof word === 'string' && /^[\p{Script=Han}々ぁ-んー]{1,12}$/u.test(word),'表記は漢字・ひらがなで12文字以内にしてください。');
      check(typeof kana === 'string' && /^[ぁ-んー]{1,32}$/u.test(kana),'読みはひらがなで32文字以内にしてください。');
      check(!words.has(grade+':'+word+'-'+kana), word+'（'+kana+'）が重複しています。');
      const target = global.kanjiTargets.get(id);
      if (target) check(word.includes(target),'この教材には学習する字「'+target+'」を含めてください。別の字は新規追加してください。');
      check(typeof active === 'boolean','出題状態を選んでください。');
      for (const value of [meaning, example, picture]) {
        check(typeof value === 'string' && !/[<>&\u0000-\u001f]/.test(value),'使用できない記号や改行があります。');
      }
      check(meaning.trim() && meaning.length <= 160,'意味を160文字以内で入力してください。');
      check(example.trim() && example.length <= 160 && example.split('_').length === 2,
        '例文は160文字以内で、出題箇所を半角の _ で1か所示してください。');
      check(picture.length <= 16 && (grade !== 0 || picture.trim()),'幼児コースには絵文字を入れてください。絵は16文字以内です。');
      ids.add(id);
      words.add(grade+':'+word+'-'+kana);
    }
    if (!rows.some(r=>r.active)) throw Error('出題する教材を1件以上残してください。');
    return rows;
  }
  function initial() {
    return global.kanjiSeed.flatMap(c=>c.items.map(r=>({...r,picture:r.picture||'',active:true})));
  }
  async function request(action,data={}) {
    const response = await fetch('/api/'+action,{
      method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',
      body:JSON.stringify(data),signal:AbortSignal.timeout(20000)
    });
    const body = await response.json();
    if (!response.ok || body.error) throw Error(body.error || '通信に失敗しました。');
    return body;
  }
  async function read(admin=false) {
    let data;
    if (remote) data = admin ? await request('admin/list') :
      await fetch('/api/catalog',{cache:'no-store'}).then(async r=>{
        if (!r.ok) throw Error('取得できませんでした。');
        return r.json();
      });
    else {
      try { data = JSON.parse(localStorage.getItem(key)); }
      catch (e) { if (e instanceof SyntaxError) throw e; }
    }
    if (!data || data.rows===null) return {revision:0,rows:initial()};
    // 旧お試し版の追加・編集・非公開の指定を維持し、不足する字だけ補う。
    if (!remote && !data.schoolEdition) {
      const seed = initial();
      const order = new Map(seed.map((r,i)=>[r.id,i]));
      for (const row of data.rows) {
        const source = seed[order.get(row.id)];
        if (!source?.target) continue;
        // 旧版で別の語に置き換えた行は、独立した追加教材として残す。
        if (!row.word.includes(source.target)) row.id = 'custom-'+row.id;
        else if (row.id==='解決-かいけつ' && row.grade===6) row.grade=5;
      }
      const existing = new Set(data.rows.map(r=>r.id));
      const used = new Set(data.rows.map(r=>r.grade+':'+r.word+'-'+r.kana));
      for (const r of seed) {
        if (r.target && !existing.has(r.id) && !used.has(r.grade+':'+r.word+'-'+r.kana)) data.rows.push(r);
      }
      data.rows.sort((a,b)=>(order.get(a.id)??-1)-(order.get(b.id)??-1));
    }
    for(const r of data.rows) r.target = global.kanjiTargets.get(r.id)||'';
    validate(data.rows);
    return data;
  }
  async function save(rows, revision) {
    validate(rows);
    if (remote) return request('admin/save',{revision, rows});
    const current = JSON.parse(localStorage.getItem(key));
    if ((current?.revision || 0)!==revision) throw Error('ほかの画面で教材が変わりました。再読み込みしてください。');
    localStorage.setItem(key,JSON.stringify({revision:revision+1,rows,schoolEdition:1}));
    return {revision:revision+1};
  }
  global.KanjiCatalog = {remote,read,save,validate,initial,request};
})(globalThis);
