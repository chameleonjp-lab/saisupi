import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const files=Object.fromEntries(await Promise.all(['start-backup.mjs','start-handoff.mjs','start-capture.js'].map(async f=>['/'+f,await readFile(new URL('../js/'+f,import.meta.url),'utf8')])));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
const origin='https://chameleonjp-lab.github.io',id='12345678-1234-4123-8123-123456789abc',at=Date.parse('2026-12-07T14:59:59Z');
try{
 const c=await browser.newContext({serviceWorkers:'block'});
 const unexpected=[];
 await c.routeWebSocket('**/*',ws=>ws.close());
 let available=false, legacyLoads=0;
 await c.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.origin!==origin){unexpected.push(u.pathname);return r.abort();}
  if(u.pathname==='/chameleonjp_lab/play-start.js') {
   legacyLoads++;
   if(!available)return r.abort();
   return r.fulfill({contentType:'text/javascript',body:`
    export const recordPlayStart=Object.assign(()=>{throw Error('expected durable');},{
      batchOnlyProtocol:1,
      durable: async (slug,row) => { (window.calls??=[]).push({slug,...row});return true; }
    });
   `});
  }
  if(u.pathname==='/test'||u.pathname==='/saisupi/')return r.fulfill({contentType:'text/html',body:'<html></html>'});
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
 // Use the actual game adapter with the staged flag OFF, not just the helper.
 const normal=await c.newPage();
 await normal.clock.install({time:at});
 await normal.goto(origin+'/saisupi/');
 await normal.evaluate(async()=>{
  const {createSaisupiStartCapture}=await import('/start-capture.js');
  const {createStartBackup}=await import('/start-backup.mjs');
  window.backup=createStartBackup(window,'saisupi');
  Object.defineProperty(window,'localStorage',{get(){throw new DOMException('denied','SecurityError');}});
  const capture=createSaisupiStartCapture({preserveLegacy:true});
  assertActive(capture);
  capture.recordStart();
  function assertActive(value){if(!value.enabled)throw Error('legacy capture must be active with staged flag OFF');}
 });
 const legacyPrefix='chameleonjp-lab:pre-client-start:v1:saisupi:';
 await normal.waitForFunction(async prefix=>(await backup.list(prefix)).length===1,legacyPrefix);
 const [stored]=await normal.evaluate(prefix=>backup.list(prefix),legacyPrefix);
 await normal.close();
 available=true;
 const restoredNormal=await c.newPage();
 await restoredNormal.goto(origin+'/saisupi/');
 await restoredNormal.evaluate(async()=>{
  const {createSaisupiStartCapture}=await import('/start-capture.js');
  const {createStartBackup}=await import('/start-backup.mjs');
  window.backup=createStartBackup(window,'saisupi');
  window.capture=createSaisupiStartCapture({preserveLegacy:true});
 });
 await restoredNormal.waitForFunction(()=>window.calls?.length===1);
 assert.deepEqual(await restoredNormal.evaluate(()=>window.calls),[{
  slug:'saisupi',id:JSON.parse(stored.raw).id,startedAt:JSON.parse(stored.raw).startedAt,legacyOwned:true,
 }]);
 assert.equal(new Date(JSON.parse(stored.raw).startedAt+9*3600_000).toISOString().slice(0,10),'2026-12-07');
 await restoredNormal.waitForFunction(async prefix=>(await backup.list(prefix)).length===0,legacyPrefix);
 await restoredNormal.evaluate(async()=>{
  window.dispatchEvent(new Event('online'));
  window.dispatchEvent(new Event('pageshow'));
  await backup.list('chameleonjp-lab:pre-client-start:v1:saisupi:');
 });
 assert.equal(await restoredNormal.evaluate(()=>window.calls.length),1);
 assert.deepEqual(unexpected,[]);
 await restoredNormal.close();
 // Same open page, no focus or online event, crossing JST midnight during retry.
 available=false;
 const live=await c.newPage();
 await live.clock.install({time:at});
 await live.goto(origin+'/saisupi/');
 const before=legacyLoads;
 await live.evaluate(async()=>{
  const {createSaisupiStartCapture}=await import('/start-capture.js');
  window.capture=createSaisupiStartCapture({preserveLegacy:true});
  window.capture.recordStart();
 });
 for(let n=0;n<40&&legacyLoads===before;n++)await new Promise(r=>setTimeout(r,25));
 assert.equal(legacyLoads,before+1,'initial load is attempted once');
 await live.clock.runFor(14000);
 assert.equal(legacyLoads,before+1,'no tight-loop retry');
 await live.clock.runFor(2500);
 for(let n=0;n<40&&legacyLoads<before+2;n++)await new Promise(r=>setTimeout(r,25));
 assert.equal(legacyLoads,before+2,'same tab retries after the first delay');
 available=true;
 await live.clock.runFor(25000);
 assert.equal(legacyLoads,before+2,'second retry uses a longer delay');
 await live.clock.runFor(10000);
 await live.waitForFunction(()=>window.calls?.length===1);
 assert.deepEqual(await live.evaluate(()=>window.calls.map(x=>[x.legacyOwned,new Date(x.startedAt+9*3600_000).toISOString().slice(0,10)])),[[true,'2026-12-07']]);
 await live.clock.runFor(80000);
 assert.equal(legacyLoads,before+3,'acknowledged receipt does not schedule another load');
 assert.equal(await live.evaluate(()=>window.calls.length),1,'acknowledged receipt is never sent again');
 await live.close();
 console.log('PASS same-open-page retry waits 15s then 30s and stops after one legacy handoff');
 console.log('PASS live legacy route retains a start under denied storage and import failure, transfers original ID/day once after reopening');
 console.log('PASS real IndexedDB retains the staged start through denied storage and an old receiver, drains the exact row after OFF reopen');
}finally{await browser.close();}
