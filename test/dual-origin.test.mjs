import test from 'node:test';
import assert from 'node:assert/strict';
import {createSaisupiStartCapture} from '../js/start-capture.js';
import {makeStartHandoff} from '../js/start-handoff.mjs';

for (const [origin,allowed] of [
  ['https://chameleonjp-lab.github.io',true], ['https://chameleonjp.com',true],
  ['https://chameleonjp.com.invalid',false], ['http://chameleonjp.com',false],
  ['https://www.chameleonjp.com',false], ['null',false]
]) test('start receipts and details at '+origin, async () => {
  const host = {location:{origin,pathname:'/saisupi/'}, crypto:globalThis.crypto,
    localStorage:{length:0}, navigator:{onLine:true},addEventListener(){},removeEventListener(){}};
  const capture = createSaisupiStartCapture({host,preserveLegacy:true});
  assert.equal(capture.enabled, allowed);
  capture.dispose();
  assert.equal(createSaisupiStartCapture({host:{...host, location:{origin,pathname:'/other/'}},preserveLegacy:true}).enabled,false);
  const saved = new Map(), seen = [];
  const storage = {get length(){return saved.size},key:i=>[...saved.keys()][i],
    getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k)};
  const id = '12345678-1234-4123-8123-123456789abc';
  const client = makeStartHandoff({host,storage,slug:'saisupi',enabled:true,
    newId:()=>id,now:()=>1700000000000,load:async()=>({recordPlayStart:Object.assign((slug,entry)=>{seen.push([slug,entry.id]);return true;},{batchOnlyProtocol:1})})});
  client.recordStart(); await client.resume(); await client.resume(); client.dispose();
  assert.deepEqual(seen,allowed?[['saisupi',id]]:[]);
  const previous = globalThis.location;
  try {
    globalThis.location = host.location;
    const {CHAMELEONJP_LAB_URL} = await import('../js/saisupi-config.js?origin='+encodeURIComponent(origin));
    assert.equal(new URL(CHAMELEONJP_LAB_URL).origin,allowed?origin:'https://chameleonjp-lab.github.io');
  } finally {
    if (previous === undefined) delete globalThis.location; else globalThis.location=previous;
  }
});
