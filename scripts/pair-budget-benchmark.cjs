'use strict';
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {performance}=require('node:perf_hooks');
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
const baseline=process.env.BENCH_BASE||'';
const source=(ref,file)=>ref?git('show',ref+':'+file):read(file);
const names=['生命力','パワー','魔力','器用さ','耐久力','精神力'];
const fixed={academy:'アクアバレルアカデミー',job:'オーブストライカー',attribute:'水',values:[50,50,50,50,50,50],candidateSkills:[]};
const cases=[{"id":"priest-selected-max","job":"僧侶","values":[85,55,95,70,80,76],"exp":[2000,2000,2000,2000,2000],"selectedSupers":[{"name":"タフネス","level":2},{"name":"加護","level":2},{"name":"不朽の意志","level":2}],"extraResistances":[{"name":"加護","type":"全体攻撃耐性","value":18},{"name":"不朽の意志","type":"通常攻撃耐性","value":49}]},{"id":"priest-selected-skew","job":"僧侶","values":[87,55,100,72,80,76],"exp":[1630,1950,1250,1810,1740],"selectedSupers":[{"name":"タフネス","level":2},{"name":"加護","level":2}],"extraResistances":[{"name":"加護","type":"全体攻撃耐性","value":18}]},{"id":"orb-selected","values":[85,65,95,100,78,80],"exp":[1200,1500,1700,1100,1900],"selectedSupers":[{"name":"命脈の環","level":2},{"name":"加護","level":1}],"extraResistances":[{"name":"加護","type":"全体攻撃耐性","value":10}]},{"id":"orb-max-normal","exp":[2000,2000,2000,2000,2000]},{"id":"orb-candidate","values":[85,65,95,100,78,80],"exp":[1000,1230,870,1450,1100],"candidateSkills":[{"name":"ラピッドスクリュー","level":1,"hint":1}]},{"id":"orb-custom","values":[85,65,95,100,78,80],"exp":[2000,2000,2000,2000,2000],"candidateSkills":[{"name":"ラピッドスクリュー","level":1,"hint":1}],"customConditions":{"basicRules":{"魔力":{"value":100,"mode":"above"},"生命力":{"value":90,"mode":"exact"},"器用さ":{"value":120,"mode":"below"}},"requiredSpecialIndices":[13],"forbiddenSpecialIndices":[15],"skillLevelRules":[{"name":"ラピッドスクリュー","level":2,"mode":"required"}]}},{"id":"heavy-selected","academy":"ブートレインアカデミー","job":"重戦士","values":[85,60,55,55,90,90],"exp":[1800,1500,1600,1600,1700],"selectedSupers":[{"name":"鉄壁の盾","level":2},{"name":"加護","level":2}],"extraResistances":[{"name":"加護","type":"全体攻撃耐性","value":18}]},{"id":"zero-resource","exp":[0,2000,2000,2000,2000]},{"id":"orb-resistance-candidate","exp":[750,850,900,950,800],"values":[85,65,95,100,78,80],"candidateSkills":[{"name":"ラピッドスクリュー","level":1,"hint":1},{"name":"受技の心得","level":1,"hint":1}]}].map(s=>({...fixed,...s}));
function patchWorker(text,mode){
  function replace(a,b){if(text.split(a).length!==2)throw Error('anchor mismatch: '+a);text=text.replace(a,b);}
  if(mode.startsWith('pair-')){
    text=patchWorker(text,mode.slice(5));
    replace('function mixedSpecialActionsAtHp(st,exp,hp,hpOnly=false){',"const mixedPairAffordCache=new WeakMap();\nfunction mixedAffordablePair(templates,r0,r1,r2,r3,r4){\n  let a=0,b=1;\n  const r=[r0,r1,r2,r3,r4];\n  if(r[b]<r[a]){a=1;b=0;}\n  for(let i=2;i<5;i++){if(r[i]<r[a]){b=a;a=i;}else if(r[i]<r[b])b=i;}\n  if(r[b]>500||templates.length<16||r[a]<0||!Number.isFinite(r[b]))return templates;\n  const x=Math.ceil(r[a]/40),y=Math.ceil(r[b]/40);\n  const key=((a*5+b)*32+x)*32+y;\n  let cache=mixedPairAffordCache.get(templates);\n  if(!cache){cache=new Map();mixedPairAffordCache.set(templates,cache);}\n  let list=cache.get(key);\n  if(list===undefined){list=templates.filter(t=>!t.excluded&&t.op.cost[a]<=x*40&&t.op.cost[b]<=y*40);cache.set(key,list);}\n  return list;\n}\nfunction mixedSpecialActionsAtHp(st,exp,hp,hpOnly=false){");
    replace('for(const t of hpOnly?mixedHpSpecialTemplateCache.get(String(hp)):templates){','for(const t of mixedAffordablePair(hpOnly?mixedHpSpecialTemplateCache.get(String(hp)):templates,r0,r1,r2,r3,r4)){');
    return text;
  }
  if(mode==='3800'||mode==='2000'||mode==='diversity')replace('const stateLimit=baseLimit;','const stateLimit=Math.min(baseLimit,'+(mode==='2000'?2000:3800)+');');
  if(mode==='adaptive'){
    replace('  const stateLimit=baseLimit;','  let stateLimit=baseLimit;');
    replace('    states=next.size>stateLimit?mixedPrune(next,stateLimit,exp):next;',`    const fraction=step<6?0.8:step<14?0.6:0.45;
    stateLimit=Math.max(1000,Math.floor(baseLimit*fraction));
    states=next.size>stateLimit?mixedPrune(next,stateLimit,exp):next;`);
  }
  if(mode==='diversity'){
    replace('  const out=new Map();\\n  for(let i=0;i<arr.length&&out.size<limit;i++){'.replace('\\n','\n'),`  const out=new Map();
  const primary=Math.floor(limit*0.75),seen=new Set();
  for(let i=0;i<primary&&i<arr.length;i++){const st=arr[i];out.set(mixedStateKey(st),st);seen.add(st.bits??EMPTY_BITS);}
  for(let i=primary;i<arr.length&&out.size<limit;i++){const st=arr[i],group=st.bits??EMPTY_BITS;if(seen.has(group))continue;seen.add(group);out.set(mixedStateKey(st),st);}
  for(let i=0;i<arr.length&&out.size<limit;i++){`);
  }
  if(mode==='adaptive-diversity'){
    replace("  const out=new Map();\n  for(let i=0;i<arr.length&&out.size<limit;i++){","  // Experimental adaptive width. Rank pressure is measured before any candidate is discarded.\n  // All pruning remains heuristic; this is not a proof of equivalent results.\n  const top=arr[0],total=costSum(exp);\n  const remaining=Math.max(0,1-top.usedCost/Math.max(1,total));\n  const middle=Math.min(arr.length-1,Math.max(0,Math.floor(limit*0.5)-1));\n  const probe=arr[middle];\n  const gap=Math.max(0,top._mixedProjected-probe._mixedProjected);\n  const relativeGap=gap/Math.max(1,Math.abs(top._mixedProjected));\n  // Broad when tightly grouped and when much of the budget remains.\n  const pressure=relativeGap<0.012?1:relativeGap<0.03?0.75:relativeGap<0.06?0.55:0.4;\n  const budgetFloor=remaining>0.55?0.65:remaining>0.3?0.5:remaining>0.15?0.35:0.25;\n  const width=Math.min(limit,Math.max(Math.min(1800,limit),Math.ceil(limit*Math.max(pressure,budgetFloor))));\n  const out=new Map();\n  const primary=Math.floor(width*0.8),seen=new Set();\n  // Diversity uses acquired skills, basic levels bucketed by 10, and residual resource shape.\n  function group(st){\n    let scarce=0;\n    for(let i=1;i<5;i++)if(exp[i]-st.cost[i]<exp[scarce]-st.cost[scarce])scarce=i;\n    return bitsKey(st.bits??EMPTY_BITS)+'|'+st.levels.map(v=>Math.floor(v/10)).join('.')+'|'+scarce+'|'+(st.candidateBits||0n).toString(36);\n  }\n  for(let i=0;i<primary&&i<arr.length;i++){const st=arr[i];out.set(mixedStateKey(st),st);seen.add(group(st));}\n  for(let i=primary;i<arr.length&&out.size<width;i++){const st=arr[i],g=group(st);if(seen.has(g))continue;seen.add(g);out.set(mixedStateKey(st),st);}\n  for(let i=0;i<arr.length&&out.size<width;i++){");
  }
  if(mode==='bitset-adaptive-v2'||mode==='bitset-only'||mode==='adaptive-v2'){
    if(mode!=='adaptive-v2'){
    replace('function mixedSpecialTemplatesAtHp(hp){',"const mixedCostBitsets=new WeakMap();\nfunction mixedAffordableBitset(templates){\n  let index=mixedCostBitsets.get(templates);\n  if(index!==undefined)return index;\n  const words=Math.ceil(templates.length/32);\n  if(!words||words>16||templates.some(t=>t.op.cost.some(v=>!Number.isInteger(v)||v<0||v>8192))){\n    mixedCostBitsets.set(templates,null);return null;\n  }\n  const dimensions=[];\n  for(let i=0;i<5;i++){\n    const order=templates.map((t,n)=>({n,c:t.op.cost[i]})).sort((a,b)=>a.c-b.c);\n    const max=order[order.length-1].c;\n    const table=new Uint32Array((max+1)*words);\n    let n=0;\n    for(let r=0;r<=max;r++){\n      if(r)table.copyWithin(r*words,(r-1)*words,r*words);\n      while(n<order.length&&order[n].c<=r){const bit=order[n++].n;table[r*words+(bit>>>5)]|=1<<(bit&31);}\n    }\n    dimensions.push({max,table});\n  }\n  index={words,dimensions};\n  mixedCostBitsets.set(templates,index);\n  return index;\n}\nfunction mixedSpecialTemplatesAtHp(hp){");
    replace("  for(const t of hpOnly?mixedHpSpecialTemplateCache.get(String(hp)):templates){\n","  const rows=hpOnly?mixedHpSpecialTemplateCache.get(String(hp)):templates;\n  const ix=!hpOnly&&r0>=0&&r1>=0&&r2>=0&&r3>=0&&r4>=0&&Number.isFinite(r0+r1+r2+r3+r4)?mixedAffordableBitset(rows):null;\n  let affordable=rows;\n  if(ix){\n    const d=ix.dimensions,n=ix.words;\n    const a=Math.min(d[0].max,Math.floor(r0))*n,b=Math.min(d[1].max,Math.floor(r1))*n,c=Math.min(d[2].max,Math.floor(r2))*n,e=Math.min(d[3].max,Math.floor(r3))*n,f=Math.min(d[4].max,Math.floor(r4))*n;\n    const t0=d[0].table,t1=d[1].table,t2=d[2].table,t3=d[3].table,t4=d[4].table;\n    affordable=[];\n    for(let j=0;j<n;j++){\n      let bits=t0[a+j]&t1[b+j]&t2[c+j]&t3[e+j]&t4[f+j];\n      while(bits){const bit=bits&-bits;affordable.push(rows[j*32+31-Math.clz32(bit)]);bits^=bit;}\n    }\n  }\n  for(const t of affordable){\n");
    }
    if(mode==='bitset-adaptive-v2'||mode==='adaptive-v2')replace("  const out=new Map();\n  for(let i=0;i<arr.length&&out.size<limit;i++){","  const top=arr[0],total=costSum(exp);\n  const remaining=Math.max(0,1-top.usedCost/Math.max(1,total));\n  const half=arr[Math.min(arr.length-1,Math.max(0,Math.floor(limit*0.5)-1))];\n  const quarter=arr[Math.min(arr.length-1,Math.max(0,Math.floor(limit*0.25)-1))];\n  const gap=(top._mixedProjected-half._mixedProjected)/Math.max(1,Math.abs(top._mixedProjected));\n  const tight=(quarter._mixedProjected-half._mixedProjected)/Math.max(1,Math.abs(top._mixedProjected));\n  const pressure=gap<0.009?1:gap<0.024?0.75:gap<0.045?0.55:0.4;\n  const budgetFloor=remaining>0.7?0.6:remaining>0.45?0.5:remaining>0.2?0.4:0.25;\n  const fraction=Math.max(pressure,budgetFloor,tight<0.001&&remaining>0.25?0.65:0);\n  const width=Math.min(limit,Math.max(Math.min(2000,limit),Math.ceil(limit*fraction)));\n  const out=new Map(),seen=new Set();\n  const primary=Math.floor(width*0.9);\n  function group(st){\n    let scarce=0;\n    for(let i=1;i<5;i++)if(exp[i]-st.cost[i]<exp[scarce]-st.cost[scarce])scarce=i;\n    return bitsKey(st.bits??EMPTY_BITS)+'|'+st.levels.map(v=>Math.floor(v/10)).join('.')+'|'+scarce+'|'+(st.candidateBits||0n).toString(36);\n  }\n  for(let i=0;i<primary&&i<arr.length;i++){const st=arr[i];out.set(mixedStateKey(st),st);seen.add(group(st));}\n  for(let i=primary;i<arr.length&&out.size<width;i++){const st=arr[i],g=group(st);if(seen.has(g))continue;seen.add(g);out.set(mixedStateKey(st),st);}\n  for(let i=0;i<arr.length&&out.size<width;i++){");
  }
  if(mode==='fixed7600'||mode==='fixed3800')replace('const stateLimit=baseLimit;','const stateLimit='+(mode==='fixed7600'?7600:3800)+';');
  const refinements={"adaptive-v3-late":"  const fraction=remaining<0.15&&gap>=0.024?Math.min(0.4,Math.max(pressure,budgetFloor)):Math.max(pressure,budgetFloor,tight<0.001&&remaining>0.25?0.65:0);","adaptive-v3-density":"  const fraction=Math.max(remaining>0.45?0.5:0.35, gap<0.009?1:gap<0.024?(tight<0.004?0.75:0.55):gap<0.045?(tight<0.003?0.65:0.5):0.4);","adaptive-v3-resource":"  let minRatio=1,maxRatio=0;\n  for(let i=0;i<5;i++){const r=exp[i]>0?(exp[i]-top.cost[i])/exp[i]:0;minRatio=Math.min(minRatio,r);maxRatio=Math.max(maxRatio,r);}\n  const imbalance=maxRatio-minRatio;\n  const fraction=Math.max(pressure,budgetFloor,(tight<0.001&&remaining>0.25)?0.65:0,(remaining>0.2&&imbalance>0.6&&gap<0.045)?0.75:0);"};
  if(refinements[mode]){
    text=patchWorker(text,'adaptive-v2');
    replace("  const fraction=Math.max(pressure,budgetFloor,tight<0.001&&remaining>0.25?0.65:0);",refinements[mode]);
  }
  if(mode==='mid-B'){
    replace('    states=next.size>stateLimit?mixedPrune(next,stateLimit,exp):next;', '    const stageLimit=step+1<19?3000:step+1<=22?5500:2000;\n    states=next.size>stageLimit?mixedPrune(next,stageLimit,exp):next;');
  }
  if(mode==='adaptive-v4'){
    text=patchWorker(text,'adaptive-v2');
    const from=text.indexOf('  const pressure=gap<0.009?');
    const to=text.indexOf('  const out=new Map(),seen=new Set();',from);
    if(from<0||to<0)throw Error('v4 anchor');
    text=text.slice(0,from)+"  const norm=Math.max(1,Math.abs(top._mixedProjected));\n  const near=arr[Math.min(arr.length-1,2999)],far=arr[Math.min(arr.length-1,5499)];\n  const local=(near._mixedProjected-far._mixedProjected)/norm;\n  const dense=gap<0.026&&local<0.006;\n  const broad=dense&&remaining>=0.09;\n  const width=Math.min(limit,broad?5500:remaining<0.055?2000:gap>0.045?3000:remaining<0.09?3000:3800);\n"+text.slice(to);
  }
  if(mode==='adaptive-v6'){
    text=patchWorker(text,'adaptive-v4');
    replace("  const primary=Math.floor(width*0.9);","  const primary=Math.floor(width*(remaining>0.25?0.7:0.9));");
    replace("  for(let i=0;i<primary&&i<arr.length;i++){const st=arr[i];out.set(mixedStateKey(st),st);seen.add(group(st));}\n  for(let i=primary;i<arr.length&&out.size<width;i++){const st=arr[i],g=group(st);if(seen.has(g))continue;seen.add(g);out.set(mixedStateKey(st),st);}","  function resourceGroup(st){return st.cost.map((c,i)=>Math.floor(8*c/Math.max(1,exp[i]))).join('.')+'|'+Math.floor(st.levels[0]/10)+'|'+Math.floor(st.levels[2]/10);}\n  const counts=new Map();\n  for(let i=0;i<primary&&i<arr.length;i++){const st=arr[i];out.set(mixedStateKey(st),st);seen.add(group(st));const g=resourceGroup(st);counts.set(g,(counts.get(g)||0)+1);}\n  if(remaining>0.25)for(let i=primary;i<arr.length&&out.size<width;i++){const st=arr[i],g=resourceGroup(st),n=counts.get(g)||0;if(n>=5)continue;counts.set(g,n+1);out.set(mixedStateKey(st),st);seen.add(group(st));}\n  for(let i=primary;i<arr.length&&out.size<width;i++){const st=arr[i],g=group(st);if(seen.has(g))continue;seen.add(g);out.set(mixedStateKey(st),st);}");
  }
  return text;
}
async function run(ref,scenario,mode='baseline'){
  const c={console,setTimeout,clearTimeout};
  c.self=c;c.window=c;
  vm.createContext(c);
  c.importScripts=(...urls)=>urls.forEach(url=>vm.runInContext(read(url.replace(/^\.\//,'').split('?')[0]),c,{filename:url}));
  c.fetch=async()=>({ok:true,text:async()=>patchWorker(source(ref,'pawaado_worker.js'),mode)});
  let response;
  c.postMessage=msg=>{response=msg;};
  const start=performance.now();
  vm.runInContext(source(ref,'pawaado_worker_resistance.js'),c);
  await new Promise(resolve=>setImmediate(resolve));
  const initialized=performance.now();
  if(response?.type==='error')throw Error(response.message);
  const payload={academy:scenario.academy,job:scenario.job,attribute:scenario.attribute,
    exp:scenario.exp,basicValues:Object.fromEntries(names.map((name,i)=>[name,scenario.values[i]])),
    basicOwned:scenario.basicOwned||{},basicHints:scenario.basicHints||{},specialState:scenario.specialState||[],selectedSupers:scenario.selectedSupers||[],
    extraResistances:scenario.extraResistances||[],candidateSkills:scenario.candidateSkills,customConditions:scenario.customConditions||{}};
  await c.onmessage({data:{type:'calculate',payload}});
  const elapsed=performance.now()-initialized;
  if(response?.type!=='result')throw Error(response?.message||'Worker did not return a result');
  const result=JSON.parse(JSON.stringify(response.result));
  assert(result.cost.every((v,i)=>Number.isFinite(v)&&v>=0&&v<=scenario.exp[i]),'experience budget');
  assert(Number.isFinite(result.score));
  return {ms:Math.round(elapsed),startupMs:Math.round(initialized-start),result};
}
const median=values=>values.slice().sort((a,b)=>a-b)[Math.floor(values.length/2)];
async function main(){
 const scenario=cases.find(s=>s.id===process.env.BENCH_CASE);
 if(!scenario)throw Error('Unknown BENCH_CASE');
 const ref=process.env.BENCH_BASE||'388df3a54de6da6e431d38377dbfcc7ed60085a3';
 const modes=[['before7600','','fixed7600'],['before3800','','fixed3800'],['before-v6','','adaptive-v6'],['after7600','','pair-fixed7600'],['after3800','','pair-fixed3800'],['after-v6','','pair-adaptive-v6']];
 const trials=3, runs=Object.fromEntries(modes.map(([m])=>[m,[]]));
 for(let i=0;i<trials;i++){
  for(const [m,r,w] of i%2?modes.slice().reverse():modes){
   const row=await run(r,scenario,w);runs[m].push(row);
   console.log('PAIR_TRIAL '+JSON.stringify({id:scenario.id,mode:m,trial:i+1,ms:row.ms,score:row.result.score,cost:row.result.cost}));
  }
 }
 for(const [m,rows] of Object.entries(runs))for(const row of rows)assert.deepEqual(row.result,rows[0].result,'nondeterministic '+m);
 const before=runs.before7600[0].result;
 const canonical=r=>({cost:r.cost,items:r.items.map(x=>JSON.stringify(x)).sort(),life:r.life,ownedHpDelta:r.ownedHpDelta});
 const summary=Object.fromEntries(Object.entries(runs).map(([mode,rows])=>{
  const r=rows[0].result;return [mode,{medianMs:median(rows.map(x=>x.ms)),ms:rows.map(x=>x.ms),score:r.score,delta:r.score-before.score,cost:r.cost,exact7600:JSON.stringify(r)===JSON.stringify(before),sameBuild:JSON.stringify(canonical(r))===JSON.stringify(canonical(before)),items:r.items}];
 }));
 fs.writeFileSync(path.join(root,'pair-budget-benchmark-result.json'),JSON.stringify({id:scenario.id,scenario,summary},null,2)+'\n');
 console.log('PAIR_SUMMARY '+JSON.stringify({id:scenario.id,summary:Object.fromEntries(Object.entries(summary).map(([m,x])=>[m,{...x,items:undefined}]))}));
 assert.deepEqual(runs.after7600[0].result,runs.before7600[0].result,'7600 exact optimization changed result');
 assert.deepEqual(runs.after3800[0].result,runs.before3800[0].result,'3800 exact optimization changed result');
 assert.deepEqual(runs['after-v6'][0].result,runs['before-v6'][0].result,'v6 exact optimization changed result');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
