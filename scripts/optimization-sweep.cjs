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
const cases=[
  {...fixed,id:'max',exp:[2000,2000,2000,2000,2000]},
  {...fixed,id:'max-bow',job:'弓使い',exp:[2000,2000,2000,2000,2000]},
  {...fixed,id:'max-priest',job:'僧侶',exp:[2000,2000,2000,2000,2000]},
  {...fixed,id:'max-magic-warrior',job:'魔闘士',exp:[2000,2000,2000,2000,2000]},
  {...fixed,id:'max-swordsman',academy:'ブートレインアカデミー',job:'剣士',exp:[2000,2000,2000,2000,2000]},
  {...fixed,id:'max-heavy',academy:'ブートレインアカデミー',job:'重戦士',exp:[2000,2000,2000,2000,2000]},
  {...fixed,id:'max-mage',academy:'ブートレインアカデミー',job:'魔法使い',exp:[2000,2000,2000,2000,2000]},
  {...fixed,id:'max-dual',academy:'ブートレインアカデミー',job:'双剣士',exp:[2000,2000,2000,2000,2000]},

  {...fixed,id:'skew',exp:[2000,400,1800,500,1700]},
  {...fixed,id:'candidate',exp:[700,900,1100,1200,900],candidateSkills:[{name:'ラピッドスクリュー',level:1,hint:1}]},
  {...fixed,id:'heavy',academy:'ブートレインアカデミー',job:'重戦士',exp:[900,700,1100,600,1000]},
  {...fixed,id:'priest-hp',job:'僧侶',exp:[1000,900,1300,1300,900],selectedSupers:[{name:'タフネス',level:2}],values:[100,50,100,70,80,80]},
  {...fixed,id:'bow',job:'弓使い',attribute:'火',exp:[1600,1400,1700,500,1200],values:[80,90,50,100,65,80]},
  {...fixed,id:'mage',academy:'ブートレインアカデミー',job:'魔法使い',attribute:'風',exp:[500,1200,900,1500,1500],values:[60,50,80,70,65,70]},
  {...fixed,id:'dual',academy:'ブートレインアカデミー',job:'双剣士',exp:[900,1200,1000,400,900],values:[60,70,50,75,65,65]},
  {...fixed,id:'constraint',exp:[800,1000,1200,1400,1000],customConditions:{basicRules:{魔力:{value:80,mode:'above'},生命力:{value:60,mode:'below'}}}},
  {...fixed,id:'owned-hints',exp:[900,900,1100,1300,900],specialState:[[13,{own:1,hint:0}],[15,{own:0,hint:2}]],basicHints:{魔力:2}},
];
let seed=20261204;
for(let i=0;i<6;i++){
  const exp=Array.from({length:5},()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return 300+seed%1701;});
  cases.push({...fixed,id:'seeded-'+i,exp,values:[70,55,75,65,65,65]});
}
function patchWorker(text,mode){
  function replace(a,b){if(text.split(a).length!==2)throw Error('anchor mismatch: '+a);text=text.replace(a,b);}
  const [kind,widthText]=mode.split(':');
  const width=Number(widthText||7600);
  replace('const stateLimit=baseLimit;','const stateLimit='+width+';');
  if(kind==='two-stage'||kind==='combined'){
    replace('        setCandidates.push(mixedBuildLifeHpSetAction(lifeOp,hpOp));',`        // Only sets that can beat the last normal top-seven entry can enter the stable merge.
        if(normalActions.length>=branch){
          const threshold=normalActions[branch-1];
          const gain=Number(lifeOp.gain||0)+Number(hpOp.gain||0);
          const total=costSum(addCost(lifeOp.cost,hpOp.cost));
          const efficiency=gain/Math.max(1,total);
          if(efficiency<threshold.efficiency||
            (efficiency===threshold.efficiency&&(gain<threshold.gain||
              (gain===threshold.gain&&total>=threshold.costSum)))){
            self.__optStats.filteredSets++;
            continue;
          }
        }
        setCandidates.push(mixedBuildLifeHpSetAction(lifeOp,hpOp));`);
  }
  if(kind==='budget-bound'||kind==='combined'){
    replace('function mixedProjectedScore(st,exp,actions=null){','function mixedProjectedScore(st,exp,actions=null,floor=-Infinity){');
    replace('  let bonus=0,used=0;',`  // Upper bound for the ORIGINAL greedy projection, not the global optimum.
  // A strictly lower bound cannot enter the current top-k, including ties.
  if(Number.isFinite(floor)&&remain.every(v=>Number.isSafeInteger(v)&&v>=0)){
    const ratio=Math.max(0,Number(candidates[0]?.efficiency||0));
    const bound=Number(st.score||0)+ratio*(costSum(remain)+10);
    const slack=1e-7*(1+Math.abs(bound)+Math.abs(floor));
    if(Number.isFinite(bound)&&bound+slack<floor&&candidates.every(op=>{
      const c=op.cost,cs=costSum(c),g=Number(op.gain||0);
      return c.every(v=>Number.isSafeInteger(v)&&v>=0)&&Number.isSafeInteger(cs)&&
        Number.isFinite(g)&&g/Math.max(1,cs)<=ratio;
    })){
      self.__optStats.bounded++;
      return null;
    }
  }
  let bonus=0,used=0;`);
    replace(`  const arr=Array.from(states.values());
  for(const st of arr){
    if(!Number.isFinite(st._mixedProjected)){
      st._mixedProjected=mixedProjectedScore(st,exp,st._mixedActions||null);
    }
  }`,`  const arr=[],heap=[];
  function record(value){
    if(heap.length<limit){
      let i=heap.length;heap.push(value);
      while(i>0){const p=(i-1)>>>1;if(heap[p]<=value)break;heap[i]=heap[p];i=p;}heap[i]=value;
    }else if(value>heap[0]){
      let i=0;
      for(;;){let j=i*2+1;if(j>=heap.length)break;
        if(j+1<heap.length&&heap[j+1]<heap[j])j++;
        if(heap[j]>=value)break;heap[i]=heap[j];i=j;}
      heap[i]=value;
    }
  }
  for(const st of states.values()){
    if(!Number.isFinite(st._mixedProjected)){
      const value=mixedProjectedScore(st,exp,st._mixedActions||null,heap.length===limit?heap[0]:-Infinity);
      if(value===null)continue;
      st._mixedProjected=value;
    }
    arr.push(st);record(st._mixedProjected);
  }`);
  }
  if(kind==='duplicate'||kind==='combined'){
    replace('function mixedProjectedScore(st,exp,actions=null'+(kind==='combined'?',floor=-Infinity':'')+'){',`const projectionMemo=new Map();
function mixedProjectedScore(st,exp,actions=null`+(kind==='combined'?',floor=-Infinity':'')+`){
  const memoKey=workerSkillCandidates.length===0&&st.cost.every(v=>Number.isSafeInteger(v)&&v>=0)?mixedStateKey(st):null;
  const memoized=memoKey===null?undefined:projectionMemo.get(memoKey);
  if(memoized!==undefined){self.__optStats.memoHits++;return Number(st.score||0)+memoized;}`);
    replace('  return Number(st.score||0)+bonus;',`  if(memoKey!==null){
    if(projectionMemo.size>=65536)projectionMemo.clear();
    projectionMemo.set(memoKey,bonus);
  }
  return Number(st.score||0)+bonus;`);
  }
  if(kind==='light'||kind==='combined'){
    replace('  const levels=st.levels.slice();\n  let life=st.life;',`  const levels=op.kind==='special'?st.levels:st.levels.slice();
  let life=st.life;`);
    replace('  const value=key(st.cost)+\'|\'+mixedLevelsKey(st.levels)+\'|\'+bitsKey(st.bits??EMPTY_BITS)+\'|d\'+(st.dualLevel==null?\'\':Number(st.dualLevel).toString(36))+candidateKey;',`  const levelKey=st._levelKey??(st._levelKey=mixedLevelsKey(st.levels));
  const value=key(st.cost)+'|'+levelKey+'|'+bitsKey(st.bits??EMPTY_BITS)+(workerDualEnabled?'|d'+(st.dualLevel==null?'':Number(st.dualLevel).toString(36)):'')+(workerSkillCandidates.length?candidateKey:'');`);
    replace('    prev:st,\n    choice:op.items||EMPTY_ITEMS,',`    _levelKey:levels===st.levels?st._levelKey:undefined,
    prev:st._historyNode||(st._historyNode={prev:st.prev,choice:st.choice}),
    choice:op.items||EMPTY_ITEMS,`);
  }
  if(kind==='adaptive') {
    replace("  const out=new Map();\n  for(let i=0;i<arr.length&&out.size<limit;i++){","  const top=arr[0],total=costSum(exp);\n  const remaining=Math.max(0,1-top.usedCost/Math.max(1,total));\n  const half=arr[Math.min(arr.length-1,Math.max(0,Math.floor(limit*0.5)-1))];\n  const quarter=arr[Math.min(arr.length-1,Math.max(0,Math.floor(limit*0.25)-1))];\n  const gap=(top._mixedProjected-half._mixedProjected)/Math.max(1,Math.abs(top._mixedProjected));\n  const tight=(quarter._mixedProjected-half._mixedProjected)/Math.max(1,Math.abs(top._mixedProjected));\n  const pressure=gap<0.009?1:gap<0.024?0.75:gap<0.045?0.55:0.4;\n  const budgetFloor=remaining>0.7?0.6:remaining>0.45?0.5:remaining>0.2?0.4:0.25;\n  const fraction=Math.max(pressure,budgetFloor,tight<0.001&&remaining>0.25?0.65:0);\n  const width=Math.min(limit,Math.max(Math.min(2000,limit),Math.ceil(limit*fraction)));\n  const out=new Map(),seen=new Set();\n  const primary=Math.floor(width*0.9);\n  function group(st){\n    let scarce=0;\n    for(let i=1;i<5;i++)if(exp[i]-st.cost[i]<exp[scarce]-st.cost[scarce])scarce=i;\n    return bitsKey(st.bits??EMPTY_BITS)+'|'+st.levels.map(v=>Math.floor(v/10)).join('.')+'|'+scarce+'|'+(st.candidateBits||0n).toString(36);\n  }\n  for(let i=0;i<primary&&i<arr.length;i++){const st=arr[i];out.set(mixedStateKey(st),st);seen.add(group(st));}\n  for(let i=primary;i<arr.length&&out.size<width;i++){const st=arr[i],g=group(st);if(seen.has(g))continue;seen.add(g);out.set(mixedStateKey(st),st);}\n  for(let i=0;i<arr.length&&out.size<width;i++){");
  }
  replace('function optimizeMixedAsync(exp){',`function optimizeMixedAsync(exp){
    self.__optStats={filteredSets:0,bounded:0,memoHits:0};`+(kind==='duplicate'||kind==='combined'?'projectionMemo.clear();':''));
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
    extraResistances:[],candidateSkills:scenario.candidateSkills,customConditions:scenario.customConditions||{}};
  await c.onmessage({data:{type:'calculate',payload}});
  const elapsed=performance.now()-initialized;
  if(response?.type!=='result')throw Error(response?.message||'Worker did not return a result');
  const result=JSON.parse(JSON.stringify(response.result));
  assert(result.cost.every((v,i)=>Number.isFinite(v)&&v>=0&&v<=scenario.exp[i]),'experience budget');
  assert(Number.isFinite(result.score));
  return {ms:Math.round(elapsed),startupMs:Math.round(initialized-start),result,stats:c.__optStats};
}
const median=values=>values.slice().sort((a,b)=>a-b)[Math.floor(values.length/2)];
async function main(){
  const id=process.env.OPT_CASE||'max';
  const scenario=cases.find(x=>x.id===id);
  if(!scenario)throw Error('unknown case: '+id);
  const modes=['control:7600','control:3800','two-stage:7600','two-stage:3800','budget-bound:7600','budget-bound:3800','duplicate:7600','duplicate:3800','light:7600','light:3800','adaptive:7600','combined:7600','combined:3800'];
  const trials=Number(process.env.OPT_TRIALS||1);
  const runs=Object.fromEntries(modes.map(mode=>[mode,[]]));
  for(let trial=0;trial<trials;trial++){
    const order=trial%2===0?modes:modes.slice().reverse();
    for(const mode of order){
      const r=await run('',scenario,mode);runs[mode].push(r);
      console.log('OPT_TRIAL '+JSON.stringify({id,mode,trial:trial+1,ms:r.ms,score:r.result.score,stats:r.stats}));
    }
  }
  const baseline=runs['control:7600'][0].result;
  const canonical=r=>({cost:r.cost,items:r.items.map(x=>JSON.stringify(x)).sort(),life:r.life,ownedHpDelta:r.ownedHpDelta});
  const result={commit:git('rev-parse','HEAD'),node:process.version,id,scenario,trials,results:{}};
  for(const mode of modes){
    const rows=runs[mode],r=rows[0].result;
    for(const row of rows)assert.deepEqual(row.result,r,'nondeterministic result');
    const sameWidth=runs['control:'+mode.split(':')[1]][0].result;
    const sameWidthExact=JSON.stringify(r)===JSON.stringify(sameWidth);
    result.results[mode]={ms:rows.map(x=>x.ms),medianMs:median(rows.map(x=>x.ms)),score:r.score,delta:r.score-baseline.score,exact7600:JSON.stringify(r)===JSON.stringify(baseline),sameWidthExact,sameBuild:JSON.stringify(canonical(r))===JSON.stringify(canonical(baseline)),stats:rows.map(x=>x.stats),result:r};
    console.log('OPT_RESULT '+JSON.stringify({id,mode,...result.results[mode],result:undefined}));
  }
  fs.writeFileSync(path.join(root,'optimization-sweep-result.json'),JSON.stringify(result,null,2)+'\n');
  // Do not silently accept a supposedly exact transformation with changed results.
  for(const [mode,r] of Object.entries(result.results))if(!mode.startsWith('adaptive')&&!mode.startsWith('control'))assert(r.sameWidthExact,'exact mode mismatch '+mode);
}
main().catch(e=>{console.error(e);process.exitCode=1;});
