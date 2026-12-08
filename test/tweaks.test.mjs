import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createContextIndicator } from '../src/indicator-runtime.mjs';
import { patchThreadRoute } from '../src/patch-thread-route.mjs';
import { build } from '../tweak.mjs';
import { sha256File } from '../src/asar.mjs';

const React={createContext:()=>({}),Component:class {}};
const {describe}=createContextIndicator(React,()=>null,()=> 'en',{});
test('missing usage or window is not an invented percentage',()=>{
  assert.equal(describe(null).text,'--');
  assert.equal(describe({usedTokens:25}).percent,null);
  assert.equal(describe({usedTokens:25,maxTokens:100}).percent,25);
});
test('color transitions at 70 and 90 percent',()=>{
  for(const [usedTokens,color] of [[69,'currentColor'],[70,'#f59e0b'],[90,'#ef4444']]){
    assert.equal(describe({usedTokens,maxTokens:100}).color,color);
  }
});
test('unexpected application bundle is rejected',()=>{
  assert.throws(()=>patchThreadRoute(Buffer.from('unrelated source')),/Unsupported/);
});
// Optional integration fixture is always local; tests never download or vendor an installer.
test('rebuild local stock archive', {skip:!process.env.T3_TEST_STOCK},()=>{
  const stock=process.env.T3_TEST_STOCK, dir=mkdtempSync(join(tmpdir(),'t3-test-'));
  try{
    const icons=process.env.T3_TEST_DEEPSEEK&&process.env.T3_TEST_DOUBAO
      ?[process.env.T3_TEST_DEEPSEEK,process.env.T3_TEST_DOUBAO]:null;
    const result=build(stock,process.env.T3_TEST_UNPACKED??stock+'.unpacked',dir,icons);
    const digest=sha256File(result);
    if(icons)assert.equal(digest,'cc7acff71c674a12adb46ef84bf3038e1947c0ed4208c4bca88285f4d9271f36');
  }finally{rmSync(dir,{recursive:true,force:true});}
});
