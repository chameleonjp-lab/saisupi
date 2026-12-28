import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, symlinkSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

const scanner = readFileSync(new URL('../scripts/check-syntax.js', import.meta.url));
function fixture(files) {
  const root=mkdtempSync(join(tmpdir(),'syntax-extension-fixture-'));
  function write(name, text) { const target=join(root,name); mkdirSync(dirname(target),{recursive:true}); writeFileSync(target,text); }
  write('package.json','{"type":"module"}');
  write('scripts/check-syntax.js',scanner);
  for (const [name,text] of Object.entries(files)) write(name,text);
  return {root,write,run(){return spawnSync(process.execPath,[join(root,'scripts/check-syntax.js')],{encoding:'utf8',timeout:15000,env:{PATH:process.env.PATH??'',LANG:'C.UTF-8'}});}};
}
test('malformed nested .mjs fails the syntax gate',()=>{
  const f=fixture({'js/a.js':'export const x=1;','js/sub/b.mjs':'const =;','scripts/ignored.txt':'const =;'});
  const result=f.run();assert.equal(result.error,undefined);
  assert.notEqual(result.status,0);assert.match(result.stderr,/b\.mjs/);assert.doesNotMatch(result.stdout,/ファイル成功/);
});
test('valid .mjs is counted but never executed',()=>{
  const f=fixture({'js/a.js':'export const x=1;','js/sub/b.mjs':"throw new Error('must not execute');",'js/ignored.cjs':'const =;','scripts/ignored.txt':'const =;','js/ignored.jsx':'const =;'});
  const result=f.run();assert.equal(result.error,undefined);assert.equal(result.status,0,result.stderr);
  assert.match(result.stdout,/構文検査: 3ファイル成功/);assert.doesNotMatch(result.stderr,/must not execute/);
});
test('malformed .js remains a failure',()=>{
  const f=fixture({'js/a.js':'const =;','js/b.mjs':'export const b=1;'});
  const result=f.run();assert.equal(result.error,undefined);assert.notEqual(result.status,0);assert.match(result.stderr,/a\.js/);
});
test('nested sort order remains fail-fast and symlinks are not collected',()=>{
  const f=fixture({'js/z.js':'const =;','js/a/sub.mjs':'const =;','outside/invalid.mjs':'const =;'});
  symlinkSync(join(f.root,'outside/invalid.mjs'),join(f.root,'js/0-link.mjs'));
  const result=f.run();assert.equal(result.error,undefined);assert.notEqual(result.status,0);
  assert.match(result.stderr,/sub\.mjs/);assert.doesNotMatch(result.stderr,/0-link\.mjs|z\.js/);
});
