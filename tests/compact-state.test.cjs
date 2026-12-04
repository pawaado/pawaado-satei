'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'..','pawaado_worker.js'),'utf8');
const start=source.indexOf('function mixedLevelsKey(');
const end=source.indexOf('\nfunction mixedStateKey(',start);
const key=vm.runInNewContext(source.slice(start,end)+'\nmixedLevelsKey');
test('compact state key is injective over byte boundary vectors and distinguishes fallbacks',()=>{
  const values=[0,1,50,127,128,254,255,256,300];
  const seen=new Map();
  for(let i=0;i<6;i++)for(let j=0;j<6;j++)for(const a of values)for(const b of values){
    const levels=[50,50,50,50,50,50];levels[i]=a;levels[j]=b;
    const k=key(levels),v=levels.join(',');
    if(seen.has(k))assert.equal(seen.get(k),v);
    seen.set(k,v);
  }
  assert.notEqual(key([255,255,255,255,255,255]),key([256,0,0,0,0,0]));
  assert.notEqual(key([0,0,0,0,0,1]),key([1]));
});
