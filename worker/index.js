import '../lessons.js';
import '../catalog.js';

const checkSkills = new Set(['mRead1','mRead2','mRead3','mWrite1','mWrite2','mWrite3','mOrder','mRadical']);
const seed = globalThis.KanjiCatalog.initial();
const cookieName = '__Host-kanjiAdmin';
let initialized;
async function setup(db) {
  await db.batch([
    'CREATE TABLE IF NOT EXISTS materials (id INTEGER PRIMARY KEY, revision INTEGER, data TEXT)',
    'CREATE TABLE IF NOT EXISTS students (id TEXT PRIMARY KEY, digest TEXT, enabled INTEGER, revision INTEGER DEFAULT 0, data TEXT, total INTEGER DEFAULT 0, correct INTEGER DEFAULT 0, updated INTEGER)',
    'CREATE TABLE IF NOT EXISTS sessions (digest TEXT PRIMARY KEY, uid TEXT, expires INTEGER, version TEXT)',
    'CREATE INDEX IF NOT EXISTS expires_idx ON sessions(expires)'
  ].map(sql=>db.prepare(sql)));
}
function response(value,status=200,headers={}) {
  return Response.json(value,{status,headers:{'cache-control':'no-store','X-Content-Type-Options':'nosniff',...headers}});
}
function error(text,status=400) {return response({error:text},status);}
async function hash(value) {
  const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
}
function random() {
  return crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
}
async function catalog(db) {
  const existing = await db.prepare('SELECT revision,data FROM materials WHERE id=1').first();
  return existing ? {revision:existing.revision,rows:JSON.parse(existing.data)} : {revision:0,rows:seed};
}
async function save(db,{revision,rows}) {
  if (!Number.isSafeInteger(revision) || revision<0) return error('更新番号を確認してください。');
  try {globalThis.KanjiCatalog.validate(rows);}
  catch(e) {return error(e.message);}
  const data = JSON.stringify(rows.map(({id,word,kana,meaning,example,picture='',grade,active})=>
    ({id,word,kana,meaning,example,picture,grade,active,target:globalThis.kanjiTargets.get(id)||''})));
  if (new TextEncoder().encode(data).length > 1500000) return error('教材の保存容量を超えました。');
  const result = revision === 0 ?
    await db.prepare('INSERT OR IGNORE INTO materials (id,revision,data) VALUES(1,1,?)').bind(data).run() :
    await db.prepare('UPDATE materials SET data=?,revision=revision+1 WHERE id=1 AND revision=?').bind(data,revision).run();
  if (!result.meta.changes) return error('別の画面で教材が更新されました。再読み込みしてから編集してください。',409);
  return response({revision:revision+1});
}
async function createSession(db,uid,version) {
  const token = random();
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE expires<=?').bind(Date.now()),
    db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').bind(await hash(token),uid,Date.now()+3600000,version)
  ]);
  return token;
}
async function admin(path,request,env,body) {
  const db = env.DB;
  if (!env.ADMIN_KEY || env.ADMIN_KEY.length < 24)
    return error('Cloudflareで管理者用の ADMIN_KEY を設定してください。',503);
  const version = await hash(env.ADMIN_KEY);
  const cookie = token => ({'Set-Cookie':cookieName+'='+token+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+(token?3600:0)});
  if (path === 'login') {
    if (typeof body.code !=='string' || await hash(body.code)!==version) return error('管理者コードを確認してください。',401);
    return response({ok:true},200,cookie(await createSession(db,'admin',version)));
  }
  const token = (request.headers.get('cookie')||'').split('; ').find(v=>v.startsWith(cookieName+'='))?.split('=')[1];
  if (!token) return error('ログインしてください。',401);
  const digest = await hash(token);
  const admin = await db.prepare("SELECT uid FROM sessions WHERE digest=? AND uid='admin' AND expires>? AND version=?")
    .bind(digest,Date.now(),version).first();
  if (!admin) return error('管理者の有効期限が切れました。再ログインしてください。',401);
  if (path === 'logout') {
    await db.prepare('DELETE FROM sessions WHERE digest=?').bind(digest).run();
    return response({ok:true},200,cookie(''));
  }
  if (path === 'list') return response(await catalog(db));
  if (path === 'save') return save(db,body);
  if (path === 'students') {
    const list = await db.prepare('SELECT id,enabled,total,correct,updated FROM students ORDER BY id').all();
    return response({rows:list.results});
  }
  const {id} = body;
  if (typeof id !=='string' || !/^\d{5}$/.test(id)) return error('生徒番号は数字5桁です。');
  if (path === 'mastery') {
    const student = await db.prepare('SELECT data FROM students WHERE id=?').bind(id).first();
    if (!student) return error('生徒が見つかりません。',404);
    const progress = student.data ? JSON.parse(student.data).p : {};
    const marks = Object.entries(progress).filter(([key])=>checkSkills.has(key.split(':')[0]))
      .map(([key,entry])=>[key,entry[2]]);
    return response({marks});
  }
  if (path === 'disable') {
    await db.prepare('UPDATE students SET enabled=0,digest=NULL WHERE id=?').bind(id).run();
    return response({ok:true});
  }
  if (path === 'issue') {
    const code = random().slice(0,24);
    const digest = await hash(id+'|'+code);
    if (body.replace === true) {
      await db.prepare('UPDATE students SET digest=?,enabled=1 WHERE id=?').bind(digest,id).run();
    } else {
      const result = await db.prepare('INSERT OR IGNORE INTO students(id,digest,enabled) VALUES(?,?,1)').bind(id,digest).run();
      if (!result.meta.changes) return error('登録済みの生徒です。必要に応じて再発行してください。',409);
    }
    return response({code});
  }
  return error('未対応の操作です。');
}

function emptyState() { return {grade:1,p:{},h:[],recent:[]}; }

async function student(db,body) {
  if (body.action==='login') {
    const {id,code} = body;
    if (typeof id!=='string' || !/^\d{5}$/.test(id) || typeof code!=='string' || !/^[a-f0-9]{24}$/.test(code)) return error('login',401);
    const version = await hash(id+'|'+code);
    const row = await db.prepare('SELECT data FROM students WHERE id=? AND digest=? AND enabled=1').bind(id,version).first();
    if (!row) return error('login',401);
    const token = await createSession(db,id,version);
    return response({token,state:row.data?JSON.parse(row.data):emptyState()});
  }
  if (typeof body.token!=='string') return error('expired',401);
  const digest = await hash(body.token);
  if (body.action==='logout') {
    await db.prepare("DELETE FROM sessions WHERE digest=? AND uid!='admin'").bind(digest).run();
    return response({ok:true});
  }
  if (body.action!=='sync') return error('invalid');
  const {grade,answers,batch} = body;
  if (!Array.isArray(answers) || !answers.length || answers.length>30 ||
      !Number.isInteger(grade) || grade < -1 || grade > 12 ||
      typeof batch!=='string' || !/^[0-9a-f-]{36}$/.test(batch)) return error('invalid');
  for (let attempt=0;attempt<3;attempt++) {
    const row = await db.prepare(`SELECT s.* FROM students s JOIN sessions a ON s.id=a.uid
      WHERE a.digest=? AND a.expires>? AND a.version=s.digest AND s.enabled=1`).bind(digest,Date.now()).first();
    if (!row) return error('expired',401);
    const state = row.data ? JSON.parse(row.data) : emptyState();
    if (state.recent.includes(batch)) return response({ok:true});
    const allowed = new Set((await catalog(db)).rows.map(r=>r.id));
    let right = 0;
    const now = Date.now();
    for (const answer of answers) {
      if (!Array.isArray(answer) || answer.length!==5) return error('invalid');
      const [id,skill,method,ok,cause] = answer;
      if (!allowed.has(id) || (!['read','write','meaning','cloze'].includes(skill) && !(checkSkills.has(skill)&&globalThis.kanjiTargets.has(id))) ||
          !['choice','input','draw'].includes(method) || typeof ok!=='boolean' ||
          !['answer','timeout','skip','self'].includes(cause)) return error('invalid');
      const key = skill+':'+id;
      const [n,c] = state.p[key]||[0,0];
      state.p[key] = [n+1,c+Number(ok),!ok,method];
      state.h.unshift([...answer,now]);
      right += Number(ok);
    }
    state.grade = grade;
    state.h.length = Math.min(200,state.h.length);
    state.recent = [batch,...state.recent.slice(0,39)];
    const result = await db.prepare(`UPDATE students SET data=?,total=total+?,correct=correct+?,
      revision=revision+1,updated=? WHERE id=? AND digest=? AND enabled=1 AND revision=?`)
      .bind(JSON.stringify(state),answers.length,right,now,row.id,row.digest,row.revision).run();
    if (result.meta.changes) return response({ok:true});
  }
  return error('busy',409);
}

export default {
  async fetch(request,env) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (!path.startsWith('/api/')) return env.ASSETS.fetch(request);
    try {
      initialized ??= setup(env.DB).catch(err=>{initialized=null;throw err;});
      await initialized;
      if (path==='/api/catalog' && request.method==='GET') {
        const state = await catalog(env.DB);
        return response({...state,rows:state.rows.filter(row=>row.active)});
      }
      if (request.method!=='POST' || request.headers.get('Origin')!==url.origin ||
          request.headers.get('Content-Type')?.split(';')[0]!=='application/json') return error('不正なリクエストです。',403);
      if (Number(request.headers.get('Content-Length')) > (path==='/api/admin/save'?1800000:16000)) return error('invalid',413);
      const body = await request.json();
      if (path==='/api/student') return await student(env.DB,body);
      if (path.startsWith('/api/admin/')) return await admin(path.slice(11),request,env,body);
      return error('not found',404);
    } catch {
      return error('接続に失敗しました。時間をおいて再試行してください。',503);
    }
  }
};
