import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const files=Object.fromEntries(await Promise.all(['start-backup.mjs','start-handoff.mjs'].map(async f=>['/'+f,await readFile(new URL('../js/'+f,import.meta.url),'utf8')])));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
const origin='https://chameleonjp-lab.github.io',id='12345678-1234-4123-8123-123456789abc',at=Date.parse('2026-12-07T14:59:59Z');
try{
 const c=await browser.newContext({serviceWorkers:'block'});
 const unexpected=[];
 await c.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.origin!==origin){unexpected.push(u.pathname);return r.abort();}
  if(u.pathname==='/test')return r.fulfill({contentType:'text/html',body:'<html></html>'});
  if(files[u.pathname])return r.fulfill({contentType:'text/javascript',body:files[u.pathname]});
  return r.abort();
 });
 const build=async(pilot,style)=>{
  const p=await c.newPage();await p.goto(origin+'/test');
  await p.evaluate(async ({pilot,style,id,at})=>{
   const {makeStartHandoff}=await import('/start-handoff.mjs');
   const {createStartBackup}=await import('/start-backup.mjs');
   window.calls=[];
   window.backup=createStartBackup(window,'saisupi');
   const storage={get length(){return localStorage.length},key:i=>localStorage.key(i),getItem:k=>localStorage.getItem(k),setItem(k,v){if(pilot)throw new DOMException('full','QuotaExceededError');localStorage.setItem(k,v);},removeItem:k=>localStorage.removeItem(k)};
   const old=Object.assign(()=>{throw Error('unexpected sync route');},{batchOnlyProtocol:1});
   if(style==='accept')old.durable=async(slug,data)=>{window.calls.push({slug,...data});return true;};
   window.client=makeStartHandoff({slug:'saisupi',host:window,storage,backup:window.backup,newId:()=>id,now:()=>at,enabled:true,batchMode:pilot?'default':undefined,load:async()=>{
    if(style==='fail')throw Error('transient fixture load failure');
    return {recordPlayStart:old};
   }});
  },{pilot,style,id,at});
  return p;
 };
 const prefix='chameleonjp-lab:pre-client-start:v2:saisupi:';
 const rows=p=>p.evaluate(prefix=>backup.list(prefix),prefix);
 const a=await build(true,'fail');
 await a.evaluate(async()=>{localStorage.setItem('sibling-save','original');client.recordStart();await client.resume();});
 assert.equal((await rows(a)).length,1);await a.close();
 const b=await build(false,'old');await b.evaluate(()=>client.resume());assert.equal((await rows(b)).length,1);await b.close();
 const d=await build(false,'accept');await d.evaluate(()=>client.resume());await d.evaluate(()=>client.resume());
 assert.deepEqual(await d.evaluate(()=>calls),[{slug:'saisupi',id,startedAt:at,mode:'default',requireBatch:true}]);
 assert.deepEqual(await rows(d),[]);assert.equal(await d.evaluate(()=>localStorage.getItem('sibling-save')),'original');assert.deepEqual(unexpected,[]);
 console.log('PASS real IndexedDB retains the staged start through denied storage and an old receiver, drains the exact row after OFF reopen');
}finally{await browser.close();}
