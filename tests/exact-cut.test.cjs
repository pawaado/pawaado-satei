'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(require('node:path').join(__dirname,'..','pawaado_worker.js'),'utf8');
const fn=vm.runInNewContext(source.slice(source.indexOf('function mixedSelectTopStates('),source.indexOf('function mixedPrune('))+'\nmixedSelectTopStates');
test('exact frontier selection preserves stable ties and every original top K member',()=>{
 let seed=9137;const next=()=>{seed=(seed*1664525+1013904223)>>>0;return seed;};
 for(const size of [1,10,99,500,12000]){
  const states=Array.from({length:size},(_,id)=>({id,_mixedProjected:next()%51,score:next()%23,usedCost:next()%11}));
  const expected=states.slice().sort((a,b)=>b._mixedProjected-a._mixedProjected||b.score-a.score||a.usedCost-b.usedCost);
  for(const n of [0,1,7,Math.floor(size/2),size])assert.deepEqual(Array.from(fn(states,n),x=>x.id),expected.slice(0,n).map(x=>x.id));
 }
});
