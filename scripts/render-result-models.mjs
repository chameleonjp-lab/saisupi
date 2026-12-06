// Regenerates the share art from the game's actual Three.js meshes.
// No production URLs reached. The import-map URLs are served by local installed dependencies.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createServer} from 'node:http';
import {resolve,extname} from 'node:path';
import {isolateBrowserNetwork} from './browser-network-safety.mjs';

const root=resolve(new URL('..',import.meta.url).pathname);
const evidence=resolve(root,'test-artifacts/result-models');
await mkdir(evidence,{recursive:true});
const server=createServer(async(req,res)=>{
  const requested=new URL(req.url,'http://localhost').pathname;
  const file=resolve(root,'.'+(requested==='/'?'/index.html':requested));
  if(!file.startsWith(root+'/')){res.writeHead(403).end();return;}
  try {
    res.setHeader('content-type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png'})[extname(file)]||'application/octet-stream');
    res.end(await readFile(file));
  } catch {res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),
 args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  const context=await browser.newContext({viewport:{width:402,height:700},isMobile:true,hasTouch:true,locale:'ja-JP',serviceWorkers:'block',reducedMotion:'reduce'});
  await isolateBrowserNetwork(context,origin);
  await context.route('https://cdn.jsdelivr.net/npm/three@0.185.1/**',async route=>{
    const path=new URL(route.request().url()).pathname.split('/three@0.185.1/')[1];
    await route.fulfill({contentType:'text/javascript',body:await readFile(resolve(process.env.CAPTURE_THREE_DIR||resolve(root,'node_modules/three'),path))});
  });
  await context.route('**/js/main.js*',async route=>{
    const source=await readFile(resolve(root,'js/main.js'),'utf8');
    await route.fulfill({contentType:'text/javascript',
      body:source.replace('game = instance;', 'game = instance; window.sourceGame = instance;')});
  });
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin);
  await page.click('#start-button');
  await page.waitForFunction(()=>window.sourceGame?.getSnapshot()&&document.querySelector('#loading').hidden);
  await page.click('[data-direction=up]');
  await page.waitForFunction(()=>window.sourceGame.getSnapshot().phase==='RUNNING');
  await page.screenshot({path:resolve(evidence,'game-source-models-portrait.png')});
  const art=await page.evaluate(async()=>{
    const THREE=await import('three');
    const source=window.sourceGame;
    const dieObject=source.dice.get(source.activeKey)??[...source.dice.values()][0];
    if(!dieObject?.mesh||!source.player)throw Error('No gameplay models');
    // Clones retain exact model geometries/materials; only presentation transform and camera differ.
    const die=dieObject.mesh.clone(true);
    const player=source.player.clone(true);
    die.position.set(0.46,0.50,0);die.rotation.set(0,-0.20,0);
    player.position.set(-0.56,0.05,0.28);player.scale.multiplyScalar(1.28);player.rotation.set(0,0.18,0);
    const scene=new THREE.Scene();
    scene.add(die,player);
    for(const light of source.scene.children.filter(item=>item.isLight)){
      const copy=light.clone();copy.castShadow=false;scene.add(copy);
    }
    const camera=new THREE.OrthographicCamera(-1.12,1.12,0.66,-0.66,0.1,10);
    camera.position.set(2.1,1.8,4.7);
    camera.lookAt(0.03,0.49,0);
    const canvas=document.createElement('canvas');
    const renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:true,preserveDrawingBuffer:true});
    renderer.setSize(672,396,false);
    renderer.setClearColor(0x000000,0);
    renderer.outputColorSpace=source.renderer.outputColorSpace;
    renderer.toneMapping=source.renderer.toneMapping;
    renderer.toneMappingExposure=source.renderer.toneMappingExposure;
    renderer.render(scene,camera);
    const data=canvas.toDataURL('image/png').split(',')[1];
    const descendants=object=>{
      const counts={mesh:0,line:0,vertices:0};
      object.traverse(o=>{if(o.isMesh)counts.mesh++;if(o.isLineSegments)counts.line++;if(o.isMesh||o.isLineSegments)counts.vertices+=o.geometry.getAttribute('position').count;});
      return counts;
    };
    const provenance={threeRevision:THREE.REVISION,sourcePhase:source.getSnapshot().phase,
      source: {die:descendants(dieObject.mesh),player:descendants(source.player)},
      composed:{die:descendants(die),player:descendants(player)},
      code:'js/webgl-game.js::WebGLSaisupi.addDie/createDieMesh/createPlayer'};
    renderer.dispose();renderer.forceContextLoss();
    return {data,provenance};
  });
  assert.deepEqual(art.provenance.source,art.provenance.composed);
  assert.equal(art.provenance.source.die.mesh,22);
  assert.equal(art.provenance.source.player.mesh,11);
  assert.deepEqual(errors,[]);
  await writeFile(resolve(root,'assets/result-share-models.png'),Buffer.from(art.data,'base64'));
  await writeFile(resolve(evidence,'provenance.json'),JSON.stringify(art.provenance,null,2));
  await page.click('#retire-button');
  await page.waitForSelector('#result-screen:not([hidden])');
  const text=await page.locator('#result-score').textContent();
  await page.screenshot({path:resolve(evidence,'same-real-run-retired.png')});
  const save=page.locator('#result-image-save');
  await save.waitFor({state:'visible'});
  const data=await save.evaluate(async e=>Array.from(new Uint8Array(await(await fetch(e.href)).arrayBuffer())));
  await writeFile(resolve(evidence,'same-real-run-retired-share.png'),Buffer.from(data));
  await writeFile(resolve(evidence,'same-real-run-retired.json'),JSON.stringify({result:text,achievement:await page.locator('#result-cleared').textContent(),device:'Isolated Chromium'},null,2));
  console.log(art.provenance);
}finally{await browser.close();server.close();}
