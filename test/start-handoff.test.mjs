import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeStartHandoff} from '../js/start-handoff.mjs';
const time=Date.parse('2026-12-06T14:59:59Z');
const ID='12345678-1234-4123-8123-123456789abc';
const host={location:{origin:'https://chameleonjp-lab.github.io'},navigator:{onLine:true}};
class Storage extends Map {
  get length(){return this.size} key(index){return [...this.keys()][index] ?? null}
  getItem(k){return this.get(k) ?? null} setItem(k,v){this.set(k,v)} removeItem(k){this.delete(k)}
}
const mock = (handed, ack=true, protocol=1) => ({recordPlayStart:Object.assign((slug,opts)=>{handed.push({slug,...opts});return ack},{batchOnlyProtocol:protocol})});
for (const slug of ['saisupi']) {
  test(slug + ': first import fails, only empty/home recovery, original UUID and day',async()=>{
    const storage=new Storage(), handed=[];
    let imports=0;
    const make = load=>makeStartHandoff({slug,host,storage,newId:()=>ID,now:()=>time,load,enabled:true});
    const initial=make(()=>{imports++;throw Error('503')});
    await initial.resume(); assert.equal(imports,0);
    assert.equal(initial.recordStart(),ID); await initial.resume(); assert.equal(imports,1);
    assert.equal(storage.size,1);
    const restored=make(()=>{imports++;return mock(handed)});
    await restored.resume(); await restored.resume();
    assert.equal(imports,2); assert.equal(storage.size,0);
    assert.deepEqual(handed,[{slug,id:ID,startedAt:time,legacyOwned:true}]);
  });
}
test('default OFF, stale receiver and negative acknowledgements never lose the original',async()=>{
  const slug='saisupi', storage=new Storage(), handed=[];
  const make=(load,enabled)=>makeStartHandoff({slug,host,storage,newId:()=>ID,now:()=>time,load,enabled});
  const off=make(()=>{throw Error('unexpected import')},false);
  assert.equal(off.recordStart(),null); await off.resume(); assert.equal(storage.size,0);
  // Explicit old receiver without advertised stable-ID capability.
  const stale=make(()=>({recordPlayStart(){throw Error('stale receiver must not be called')}}),true);
  assert.equal(stale.recordStart(),ID); await stale.resume();
  assert.equal(storage.size,1); assert.equal(handed.length,0);
  await make(()=>mock(handed,false),true).resume();
  assert.equal(storage.size,1); assert.equal(handed.length,1);
  await make(()=>mock(handed,true),true).resume();
  assert.equal(storage.size,0); assert.deepEqual(handed[0],handed[1]);
});

test('same-tab recovery escapes repeated cached import failures', async()=>{
 const storage=new Storage(), handed=[], seen=new Set();
 const client=makeStartHandoff({slug:'saisupi',host,storage,newId:()=>ID,now:()=>time,enabled:true,load(attempt){
   if(seen.has(attempt)) throw Error('cached failure');
   seen.add(attempt);
   if(seen.size===1)return {recordPlayStart(){throw Error('obsolete receiver must not be called');}};
   if(seen.size<=7)throw Error('temporary outage');
   return mock(handed);
 }});
 assert.equal(client.recordStart(),ID);
 for(let i=0;i<8;i++)await client.resume();
 assert.equal(seen.size,8);
 await Promise.all([client.resume(),client.resume(),client.resume()]);
 assert.equal(seen.size,8);
 assert.equal(storage.size,0);
 assert.deepEqual(handed,[{slug:'saisupi',id:ID,startedAt:time,legacyOwned:true}]);
});


test('staged receipt never falls back to V1, including a reopened OFF page',async()=>{
 const storage=new Storage(), sent=[], slug='saisupi';
 const legacy='chameleonjp-lab:pre-client-start:v1:'+slug+':';
 const batch='chameleonjp-lab:pre-client-start:v2:'+slug+':';
 const prior='12345678-1234-4123-8123-123456789abd';
 storage.setItem(legacy+prior,JSON.stringify({slug,id:prior,startedAt:time-1000}));
 storage.setItem('sibling-save','preserved');
 const params={slug,host,storage,newId:()=>ID,now:()=>time,enabled:true};
 const older=mock(sent);
 const initial=makeStartHandoff({...params,batchMode:'default',load:()=>older});
 initial.recordStart(); await initial.resume();
 await makeStartHandoff({...params,load:()=>older}).resume();
 assert.equal(storage.getItem(batch+ID)!==null,true);
 assert.equal(storage.getItem(legacy+ID),null);
 assert.deepEqual(sent,[{slug,id:prior,startedAt:time-1000,legacyOwned:true}]);
 const modern=Object.assign(()=>assert.fail('batch cannot use synchronous handoff'),{
  batchOnlyProtocol:1,durable:async(g,options)=>{sent.push({slug:g,...options});return true;}
 });
 await makeStartHandoff({...params,load:()=>({recordPlayStart:modern})}).resume();
 assert.deepEqual(sent[1],{slug,id:ID,startedAt:time,mode:'default',requireBatch:true});
 assert.equal(storage.getItem(batch+ID),null);
 assert.equal(storage.getItem('sibling-save'),'preserved');
});

for (const existing of ['v1', 'v2']) {
  test('an existing ' + existing + ' receipt prevents a second local copy on the other route', async () => {
    const current = new Map();
    const uuid = 'abcdef01-1234-4123-8123-123456789abc';
    const slug = 'saisupi';
    const priorTime = 1765056000000;
    const key = 'chameleonjp-lab:pre-client-start:' + existing + ':' + slug + ':' + uuid;
    const raw = JSON.stringify({id:uuid,slug,startedAt:priorTime,...(existing==='v2' ? {mode:'default'} : {})});
    current.set(key, raw);
    const store = {
      get length(){return current.size;}, key:(index=0)=>[...current.keys()][index] ?? null,
      getItem:(k='')=>current.get(k)??null, setItem:(k='',v='')=>{current.set(k,v);}, removeItem:(k='')=>{current.delete(k);},
    };
    const handed = [];
    const receiver=Object.assign(()=>assert.fail('expected durable handoff'),{
      batchOnlyProtocol:1,durable:async (_slug='',payload={})=>{handed.push(payload);return false;},
    });
    const client=makeStartHandoff({slug,host,storage:store,newId:()=>uuid,now:()=>priorTime+3000,
      enabled:true,batchMode:existing==='v1'?'default':undefined,load:()=>({recordPlayStart:receiver})});
    assert.equal(client.recordStart(),null);
    await client.resume();
    assert.deepEqual([...current.entries()],[[key,raw]]);
    const options=existing==='v1'?{legacyOwned:true}:{mode:'default',requireBatch:true};
    assert.deepEqual(handed,[{id:uuid,startedAt:priorTime,...options}]);
  });
}

async function verifyConcurrentRecovery() {
 const slug = "saisupi", startedAt = 1796828399000, id = '33333333-3333-4333-8333-333333333333';
 const key='chameleonjp-lab:pre-client-start:v1:'+slug+':'+id;
 for(const changed of [false,true]){
  const data=new Map([[key,JSON.stringify({id,slug,startedAt})]]),seen=[],checks=[];
  const backup={
   async list(prefix){return [...data].filter(([k])=>k.startsWith(prefix)).map(([key,raw])=>({key,raw}));},
   async removeIfEqual(key,raw){if(data.get(key)===raw)data.delete(key);},
  };
  const denied={get length(){throw Error('fixture denies LocalStorage');},getItem(){throw Error('fixture denies LocalStorage');}};
  const host={location:{origin:'https://chameleonjp-lab.github.io'},navigator:{onLine:true,locks:{
   async request(key,options,run){checks.push(key);return run({name:key});},
  }}};
  let release,atImport;
  const gate=new Promise(resolve=>{release=resolve;});
  const entered=new Promise(resolve=>{atImport=resolve;});
  const sender=who=>({recordPlayStart:Object.assign(()=>false,{batchOnlyProtocol:1,durable:async(slug,record)=>{
    seen.push({who,slug,...record});return true;
  }})});
  const create=load=>makeStartHandoff({slug,host,now:()=>startedAt,storage:denied,backup,enabled:true,legacyOnly:true,load});
  const later=create(async()=>{atImport();await gate;return sender('later');});
  const wait=later.resume();await entered;
  try{
   await create(()=>sender('first')).resume();
   assert.equal(data.has(key),false);
   if(changed)data.set(key,JSON.stringify({id,slug,startedAt:startedAt+1000}));
  }finally{release();}
  await wait;
  assert.deepEqual(checks,[key,key]);
  assert.deepEqual(seen,[{who:'first',slug,id,startedAt,legacyOwned:true}]);
  assert.equal(data.has(key),changed);
  if(changed)assert.equal(JSON.parse(data.get(key)).startedAt,startedAt+1000);
 }
}

test('a stale tab cannot reissue an already acknowledged legacy start',verifyConcurrentRecovery);
