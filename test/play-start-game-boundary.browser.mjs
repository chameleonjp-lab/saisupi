import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {extname,resolve,sep} from 'node:path';
import {chromium,webkit} from 'playwright';

const engine=process.env.PW_BROWSER==='webkit'?webkit:chromium;
const root=resolve(new URL('..',import.meta.url).pathname);
const origin='https://chameleonjp.com',path='/saisupi/';
const three='https://cdn.jsdelivr.net/npm/three@0.185.1/';
const browser=await engine.launch(engine===chromium?{args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']}:{});
try {
 const c=await browser.newContext({viewport:{width:402,height:700},serviceWorkers:'block'});
 let blockRenderer=true;
 const named=[],unexpected=[];
 await c.routeWebSocket('**/*',s=>s.close());
 await c.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.href.startsWith(three)){
   const library=resolve(root,'node_modules/three'),file=resolve(library,url.href.slice(three.length).split('?')[0]);
   if(!file.startsWith(library+sep))return route.abort();
   return route.fulfill({body:await readFile(file),contentType:'text/javascript',headers:{'access-control-allow-origin':'*'}});
  }
  if(url.origin===origin&&url.pathname==='/chameleonjp_lab/play-start.js'){
   return route.fulfill({contentType:'text/javascript',body:`
   export const recordPlayStart=Object.assign(()=>{throw Error('durable receipt required');},{
    batchOnlyProtocol:1,
    durable:async(slug,row)=>{(window.counts??=[]).push({slug,...row});return true;}
   });`});
  }
  if(url.hostname.endsWith('.supabase.co')){
   const headers={'access-control-allow-origin':origin,'access-control-allow-methods':'GET, POST, OPTIONS',
    'access-control-allow-headers':'apikey, authorization, content-type'};
   if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
   if(url.pathname==='/rest/v1/games')return route.fulfill({json:[{game_slug:'saisupi',is_active:true,score_order:'asc'}],headers});
   if(url.pathname==='/rest/v1/rpc/record_game_play'&&req.method()==='POST'){
    const body=req.postDataJSON();named.push(body);
    return route.fulfill({json:{accepted:true,game_slug:body.p_game_slug,display_name:body.p_display_name,result_type:'play'},headers});
   }
   if(req.method()==='GET'||url.pathname==='/rest/v1/rpc/get_best_score_ranking')return route.fulfill({json:[],headers});
   unexpected.push(url.pathname);return route.abort();
  }
  if(url.origin===origin&&url.pathname==='/favicon.ico')return route.fulfill({status:204});
  if(url.origin!==origin||!url.pathname.startsWith(path))return route.abort();
  if(blockRenderer&&url.pathname.endsWith('/webgl-game.js'))return route.fulfill({status:503});
  const file=resolve(root,url.pathname.slice(path.length)||'index.html');
  if(!file.startsWith(root+sep))return route.abort();
  try {
   const body=await readFile(file),types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg'};
   return route.fulfill({body,contentType:types[extname(file)]||'application/octet-stream'});
  }catch{return route.fulfill({status:404});}
 });
 const open=async()=>{const p=await c.newPage();await p.goto(origin+path);return p;};
 const count=page=>page.evaluate(()=>window.counts??[]);
 const bad=await open();
 assert.deepEqual(await count(bad),[]);
 await bad.locator('#start-button').click();
 await bad.locator('#home-error').waitFor({state:'visible'});
 assert.deepEqual(await count(bad),[],'failed initial renderer must not count');
 assert.deepEqual(named,[]);
 await bad.close();
 blockRenderer=false;
 // Hold only the game's RAF callback. Keep Playwright and the browser clock live.
 const holdFirstFrame=async p=>p.evaluate(async()=>{
   const {WebGLSaisupi}=await import('./js/webgl-game.js');
   const animate=WebGLSaisupi.prototype.animate;
   WebGLSaisupi.prototype.animate=function(){
     if(window.holdFrame){window.heldGame=this;return;}
     return animate.call(this);
   };
   window.holdFrame=true;
 });
 const failed=await open();
 await holdFirstFrame(failed);
 await failed.locator('#player-name-input').fill('No Draw');
 await failed.locator('#start-button').click();
 await failed.waitForFunction(()=>!!window.heldGame);
 await failed.evaluate(()=>{
   window.heldGame.renderer.render=()=>{throw Error('fixture first render failure');};
   window.holdFrame=false;
   window.heldGame.requestFrame();
 });
 await failed.locator('#webgl-error-panel').waitFor({state:'visible'});
 assert.equal(await failed.locator('#retire-button').isDisabled(),true);
 assert.deepEqual(await count(failed),[]);
 assert.deepEqual(named,[]);
 await failed.close();
 const page=await open();
 await holdFirstFrame(page);
 // Same context: the failed draw saved the preference, not a play.
 const player=page.locator('#player-name-input');
 assert.equal(await player.inputValue(),'No Draw');
 await player.fill('');
 assert.equal(await player.inputValue(),'');
 assert.deepEqual(named,[]);
 assert.deepEqual(await count(page),[]);
 await page.locator('#start-button').click();
 await page.waitForFunction(()=>!!window.heldGame);
 assert.equal(await page.locator('#retire-button').isDisabled(),true);
 await page.locator('[data-direction=up]').click();
 assert.equal(await page.evaluate(()=>window.heldGame.session.busy),false);
 assert.deepEqual(await count(page),[]);
 await page.evaluate(()=>{
   document.querySelector('#game-canvas').style.display='none';
   window.holdFrame=false;
   window.heldGame.requestFrame();
 });
 await page.waitForFunction(()=>window.heldGame.renderer.info.render.frame>=2);
 assert.equal(await page.locator('#retire-button').isDisabled(),true);
 assert.deepEqual(await count(page),[]);
 await page.evaluate(()=>document.querySelector('#game-canvas').style.removeProperty('display'));
 await page.waitForFunction(()=>(window.counts??[]).length===1);
 const [one]=await count(page);
 assert.equal(one.slug,'saisupi');assert.equal(one.legacyOwned,true);
 await page.locator('[data-direction=up]').click();
 await page.locator('#retire-button').click();
 await page.locator('#result-replay-button').waitFor({state:'visible'});
 assert.equal((await count(page)).length,1,'move and retire are not new plays');
 assert.deepEqual(named,[],'an unnamed play must not start a named ranking record');
 await page.evaluate(()=>{window.holdFrame=true;window.heldGame=null;});
 await page.locator('#result-replay-button').click();
 await page.waitForFunction(()=>!!window.heldGame);
 assert.equal(await page.locator('#retire-button').isDisabled(),true);
 assert.equal((await count(page)).length,1);
 await page.evaluate(()=>{window.holdFrame=false;window.heldGame.requestFrame();});
 await page.waitForFunction(()=>(window.counts??[]).length===2);
 const second=(await count(page))[1];
 assert.notEqual(one.id,second.id,'replay is a new actual start');
 assert.deepEqual(named,[],'an anonymous replay must not submit a named start');
 await page.locator('#retire-button').click();
 await page.locator('#result-home-button').click();
 await page.locator('#player-name-input').fill('Fixture Runner');
 // Cached import still yields. Invalidate before that continuation runs;
 // pageshow while hidden must not revive this request or the prior game.
 const interrupt=async replace=>page.locator('#start-button').evaluate((button,replace)=>{
   button.click();
   Object.defineProperty(document,'hidden',{configurable:true,value:true});
   document.dispatchEvent(new Event('visibilitychange'));
   window.dispatchEvent(new Event('pagehide'));
   window.dispatchEvent(new Event('pageshow'));
   delete document.hidden;
   document.dispatchEvent(new Event('visibilitychange'));
   if(replace){
     button.click();
     Object.defineProperty(document,'hidden',{configurable:true,value:true});
     document.dispatchEvent(new Event('visibilitychange'));
   }
 },replace);
 await interrupt(false);
 assert.equal(await page.locator('#start-button').isVisible(),true);
 assert.equal((await count(page)).length,2);
 assert.deepEqual(named,[]);
 await interrupt(true);
 await page.locator('#loading').waitFor({state:'hidden'});
 assert.equal(await page.locator('#game-screen').isVisible(),true);
 assert.equal(await page.locator('#retire-button').isDisabled(),true,'not playable yet');
 assert.equal((await count(page)).length,2);
 assert.deepEqual(named,[]);
 await page.evaluate(()=>{
   delete document.hidden;
   document.dispatchEvent(new Event('visibilitychange'));
   document.dispatchEvent(new Event('visibilitychange'));
 });
 await page.waitForFunction(()=>(window.counts??[]).length===3);
 assert.equal(await page.locator('#retire-button').isEnabled(),true);
 await page.evaluate(()=>{
   Object.defineProperty(document,'hidden',{configurable:true,value:true});
   document.dispatchEvent(new Event('visibilitychange'));
   delete document.hidden;
   document.dispatchEvent(new Event('visibilitychange'));
 });
 assert.equal((await count(page)).length,3,'the existing game is not a new start');
 for(let i=0;i<100&&named.length===0;i++)await new Promise(resolve=>setTimeout(resolve,30));
 assert.equal(named.length,1,'the named ranking path remains separate and is requested once');
 assert.equal(named[0].p_display_name,'Fixture Runner');
 assert.equal(named[0].p_result_type,'play');
 assert.equal(new Set((await count(page)).map(x=>x.id)).size,3);
 assert.deepEqual(unexpected,[]);
 console.log(engine.name()+': actual Saisupi screen counts home/renderer failure 0, guest and replay 1 each, and preserves one named ranking request.');
}finally {await browser.close();}
