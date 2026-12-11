import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
const engine=process.env.PW_BROWSER==='webkit'?webkit:chromium;
const origin='https://chameleonjp-lab.github.io';
const initial=Date.parse('2026-12-11T14:59:59Z');
const id='10000000-0000-4000-8000-000000000071';
const legacy='chameleonjp-lab:pre-client-start:v1:saisupi:'+id;
const dbName='chameleonjp-lab:pre-client-start-backup:v1:saisupi';

async function routeFixtures(context){
 const modules=new Map(await Promise.all(['start-handoff.mjs','start-backup.mjs'].map(async name=>['/'+name,await readFile(new URL('../js/'+name,import.meta.url),'utf8')])));
 const unexpected=[];
 await context.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.origin===origin&&modules.has(u.pathname))return r.fulfill({contentType:'text/javascript',body:modules.get(u.pathname)});
  if(u.origin===origin&&u.pathname==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html>'});
  if(u.origin===origin&&u.pathname==='/favicon.ico')return r.fulfill({status:204});
  unexpected.push(u.href);return r.abort();
 });
 return unexpected;
}
const browser=await engine.launch(engine===chromium?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}:undefined);
try{
 {
 const context=await browser.newContext({serviceWorkers:'block'});
 const page=await context.newPage();
 const unexpected=await routeFixtures(context);
 await page.goto(origin);
 await page.evaluate(async({legacy,id,initial})=>{
  const {createStartBackup}=await import('/start-backup.mjs');
  const row=JSON.stringify({id,slug:'saisupi',startedAt:initial});
  await createStartBackup(window,'saisupi').put(legacy,row);
 },{legacy,id,initial});
 await page.reload();
 const result=await page.evaluate(async({legacy,id,initial})=>{
  const {createStartBackup}=await import('/start-backup.mjs');
  const {makeStartHandoff}=await import('/start-handoff.mjs');
  window.hanaTime=initial+1000;
  window.hanaBlocked=true;
  window.hanaTimers=[];window.hanaCalls=[];window.hanaImports=0;
  const host={location,navigator,IDBKeyRange,get indexedDB(){
    if(hanaBlocked)throw new DOMException('fixture denies factory','SecurityError');
    return window.indexedDB;
  },setTimeout(fn,delay){window.hanaWake=fn;hanaTimers.push(delay);return hanaTimers.length;},clearTimeout(){}};
  window.hanaClient=makeStartHandoff({slug:'saisupi',host,storage:localStorage,backup:createStartBackup(host,'saisupi'),enabled:true,retryPending:true,now:()=>hanaTime,newId:()=>id,
    load:async()=>{hanaImports++;return {recordPlayStart:Object.assign(()=>false,{batchOnlyProtocol:1,durable:async(slug,row)=>{hanaCalls.push({slug,...row});return true;}})}}
  });
  await hanaClient.resume();
  return {calls:hanaCalls,imports:hanaImports,timers:hanaTimers};
 },{legacy,id,initial});
 assert.deepEqual(result,{calls:[],imports:0,timers:[15000]});
 await page.evaluate(async()=>{
  window.hanaTime+=14999;await hanaClient.resume();
  if(hanaImports!==0||hanaTimers.length!==1)throw Error('early lifecycle moved the timer or called the receiver');
  window.hanaBlocked=false;window.hanaTime++;
  window.hanaWake();await hanaClient.resume();
 });
 assert.deepEqual(await page.evaluate(()=>hanaCalls),[{slug:'saisupi',id,startedAt:initial,legacyOwned:true}]);
 assert.equal(await page.evaluate(async key=>(await (await import('/start-backup.mjs')).createStartBackup(window,'saisupi').list(key)).length,legacy),0);
 assert.deepEqual(unexpected,[]);
 await context.close();
 }
 {
 const context=await browser.newContext({serviceWorkers:'block'});
 const page=await context.newPage();
 const unexpected=await routeFixtures(context);
 await page.goto(origin);
 assert.deepEqual(await page.evaluate(async dbName=>{
  const {createStartBackup}=await import('/start-backup.mjs');
  const {makeStartHandoff}=await import('/start-handoff.mjs');
  let loads=0;
  const client=makeStartHandoff({slug:'saisupi',host:window,storage:localStorage,backup:createStartBackup(window,'saisupi'),enabled:true,retryPending:true,
    now:Date.now,newId:()=>crypto.randomUUID(),load:async()=>{loads++;throw Error('unexpected load');}
  });
  await client.resume();
  client.dispose();
  const exists=typeof indexedDB.databases==='function'?(await indexedDB.databases()).some(db=>db.name===dbName):await new Promise((resolve,reject)=>{
   const req=indexedDB.open(dbName,1);let absent=false;
   req.onupgradeneeded=()=>{absent=true;req.transaction.abort();};
   req.onerror=()=>absent?resolve(false):reject(req.error);
   req.onsuccess=()=>{req.result.close();resolve(true);};
  });
  return {loads,exists};
 },dbName),{loads:0,exists:false});
 assert.deepEqual(unexpected,[]);
 await context.close();
 }
 {
 const context=await browser.newContext({serviceWorkers:'block'});
 const page=await context.newPage();
 const unexpected=await routeFixtures(context);
 await page.goto(origin);
 const safe='10000000-0000-4000-8000-000000000072';
 const result=await page.evaluate(async({id,initial,legacy,safe})=>{
  const {createStartBackup}=await import('/start-backup.mjs');
  const {makeStartHandoff}=await import('/start-handoff.mjs');
  const backup=createStartBackup(window,'saisupi');
  const row=JSON.stringify({id,slug:'saisupi',startedAt:initial});
  await backup.put(legacy,row);
  const rival='chameleonjp-lab:pre-client-start:v2:saisupi:'+id;
  const local='chameleonjp-lab:pre-client-start:v1:saisupi:'+safe;
  localStorage.setItem(rival,JSON.stringify({id,slug:'saisupi',startedAt:initial+1,mode:'default'}));
  localStorage.setItem(local,JSON.stringify({id:safe,slug:'saisupi',startedAt:initial+2}));
  const submitted=[];
  const client=makeStartHandoff({slug:'saisupi',host:window,storage:localStorage,backup,enabled:true,retryPending:true,now:Date.now,newId:()=>safe,
    load:async()=>({recordPlayStart:Object.assign(()=>false,{batchOnlyProtocol:1,durable:async(slug,data)=>{submitted.push({slug,...data});return true;}})})
  });
  await client.resume();
  client.dispose();
  return {submitted,old:(await backup.list(legacy)).length,rival:JSON.parse(localStorage.getItem(rival)),safe:localStorage.getItem(local)};
 },{id,initial,legacy,safe});
 assert.deepEqual(result,{submitted:[{slug:'saisupi',id:safe,startedAt:initial+2,legacyOwned:true}],old:1,rival:{id,slug:'saisupi',startedAt:initial+1,mode:'default'},safe:null});
 assert.deepEqual(unexpected,[]);
 await context.close();
 }
 console.log(engine.name()+': cold IndexedDB denial retries the original start; read-only home does not create an empty database.');
}finally{await browser.close();}
