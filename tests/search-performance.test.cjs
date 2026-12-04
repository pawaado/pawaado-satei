'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(root,'pawaado_worker.js'),'utf8')+'\nself.__perfTest=()=>'+`(()=>{
      const row=D.academies.find(r=>Number(r[2])>=100);
      __applyWorkerPayload({academy:row[0],job:row[1],attribute:'水',
        basicValues:Object.fromEntries(basicNames.map(n=>[n,80])),
        basicOwned:{},basicHints:{},specialState:[],selectedSupers:[]});
      const exp=[400,400,400,400,400];
      clearMixedSearchCaches();
      const init=constrainedInitialState(exp);
      const signature=op=>[op.kind,String(op.bits),op.cost,op.gain,op.efficiency];
      const pairs=[80,81,90].map(life=>{
        const hp=currentHpForLife(life);
        const full=mixedSpecialActionsAtHp(init,exp,hp);
        const only=mixedSpecialActionsAtHp(init,exp,hp,true);
        return [full.filter(op=>op.isHpDependent).map(signature),only.map(signature)];
      });
      const best=optimizeMixedAsync([30,30,30,30,30]);
      let released=true;
      for(let p=best.prev;p;p=p.prev)if(p._mixedActions&&p._mixedActions.length)released=false;
      return JSON.stringify({pairs,released,score:best.score});
    })()`;
async function load(patched){
  const c={console,setTimeout,clearTimeout};
  c.self=c;c.window=c;
  vm.createContext(c);
  c.importScripts=(...urls)=>urls.forEach(url=>vm.runInContext(fs.readFileSync(path.join(root,url.replace(/^\.\//,'').split('?')[0]),'utf8'),c));
  c.postMessage=()=>{};
  if(patched){
    c.fetch=async()=>({ok:true,text:async()=>source});
    vm.runInContext(fs.readFileSync(path.join(root,'pawaado_worker_resistance.js'),'utf8'),c);
    await new Promise(resolve=>setImmediate(resolve));
  }else vm.runInContext(source,c);
  return c;
}
for(const patched of [false,true]){
  test('HP-only actions match full filtered list and expanded actions are released: '+patched,async()=>{
    const c=await load(patched);
    const result=c.__perfTest();
    const r=JSON.parse(result);
    for(const [full,only] of r.pairs)assert.deepEqual(only,full);
    assert(r.pairs.some(([full])=>full.length>0),'test must cover HP dependent actions');
    assert.equal(r.released,true);
    assert(Number.isFinite(r.score));
  });
}
