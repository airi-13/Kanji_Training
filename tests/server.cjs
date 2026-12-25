// Googleのシート・キャッシュをメモリ上で代替して、外部データを使わず動作を検証。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const rows = [[],[],[],['00001','有効'],['00002','有効']];
const cache = new Map();
const props = new Map();
const allowed = new Set(['山-やま','川-かわ']);
const students = {
  getLastRow:()=>rows.length,
  getRange:(r,c,h=1,w=1)=>({
    getDisplayValues:()=>rows.slice(r-1,r-1+h).map(row=>row.slice(c-1,c-1+w)),
    getValue:()=>rows[r-1][c-1],
    setNumberFormat:()=>{},
    setValues:([data])=>data.forEach((value,i)=>rows[r-1][c-1+i]=value)
  })
};
const bank = {getLastRow:()=>5,getRange:()=>({getValues:()=>[...allowed].map(id=>[id])})};
const google = {
  LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},
  SpreadsheetApp:{flush(){},openById:()=>({getSheetByName:name=>name==='生徒'?students:bank})},
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k)})},
  CacheService:{getScriptCache:()=>({get:k=>cache.get(k),put:(k,v)=>cache.set(k,v),remove:k=>cache.delete(k)})},
  Utilities:{getUuid:crypto.randomUUID,Charset:{},DigestAlgorithm:{},
    computeDigest:(_,s)=>crypto.createHash('sha256').update(s).digest(),
    base64EncodeWebSafe:x=>x.toString('base64url')}
};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../gas/Code.gs'),'utf8'),google);
const api = google.handle_;
const id = '00001';
const code = crypto.randomBytes(12).toString('hex');
props.set('bookId','test');
props.set('student.'+id,google.digest_(id+'|'+code));
const login=()=>api({action:'login',id,code});
assert.equal(api({action:'login',id,code:''}).error,'login');
const token = login().token;
assert.equal(token.length,72);
const req = {action:'sync',token,id:'00002',grade:0,batch:crypto.randomUUID(),
  answers:[['山-やま','read','choice',true,'answer'],['山-やま','write','draw',false,'self']]};
assert.equal(api(req).ok,true);
assert.equal(api(req).ok,true);
assert.equal(rows[3][3],2);
assert.equal(rows[3][4],1);
assert.equal(rows[3][6],1);
assert.equal(rows[4].length,2);
assert.equal(login().state.h.length,2);
assert.equal(api({...req,batch:crypto.randomUUID(),answers:[['未登録','read','choice',true,'answer']]}).error,'invalid');
assert.equal(api({...req,batch:crypto.randomUUID(),answers:[['山-やま','write','draw',true,'self']]}).ok,true);
assert.equal(rows[3][6],0);
assert.equal(rows[3][3],3);
assert.equal(api({action:'logout',token}).ok,true);
assert.equal(api(req).error,'expired');
req.token = login().token;
props.set('student.'+id,'reissued');
assert.equal(api(req).error,'expired');
assert.equal(login().error,'login');
console.log('OK: login, student isolation, duplicate sync, review, logout, revocation');
