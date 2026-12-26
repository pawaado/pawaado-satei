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
  {...fixed,id:'res-heavy',job:'重戦士',academy:'ブートレインアカデミー',exp:[2000,2000,2000,2000,2000],extraResistances:[{name:'対魔の盾',type:'魔法攻撃耐性',value:14},{name:'鉄人',type:'物理攻撃耐性',value:7},{name:'鉄人',type:'魔法攻撃耐性',value:7}]},
  {...fixed,id:'res-priest',job:'僧侶',exp:[2000,1800,1600,1900,1200],extraResistances:[{name:'不屈の精神',type:'物理攻撃耐性',value:7},{name:'不屈の精神',type:'魔法攻撃耐性',value:7}]},
  {...fixed,id:'res-mixed',job:'重戦士',academy:'ブートレインアカデミー',exp:[1300,1300,1300,2000,1300],extraResistances:[{name:'火事場の馬鹿力',type:'被ダメージ耐性',value:-4},{name:'超気合',type:'弱体化状態異常耐性',value:50},{name:'不朽の意志',type:'通常攻撃耐性',value:49}]},
  {...fixed,id:'cause-heavy-skew-0',job:'重戦士',academy:'ブートレインアカデミー',exp:[2000,1300,1300,1300,1300]},
  {...fixed,id:'cause-heavy-skew-1',job:'重戦士',academy:'ブートレインアカデミー',exp:[1300,2000,1300,1300,1300]},
  {...fixed,id:'cause-heavy-skew-2',job:'重戦士',academy:'ブートレインアカデミー',exp:[1300,1300,2000,1300,1300]},
  {...fixed,id:'cause-heavy-skew-4',job:'重戦士',academy:'ブートレインアカデミー',exp:[1300,1300,1300,1300,2000]},
  {...fixed,...{"id":"cause-heavy-int","job":"重戦士","academy":"ブートレインアカデミー","exp":[1300,1300,1300,2000,1300]}},
  {...fixed,...{"id":"cause-heavy-balanced","job":"重戦士","academy":"ブートレインアカデミー","exp":[1300,1300,1300,1300,1300]}},
  {...fixed,...{"id":"cause-milestone-before","values":[50,50,79,79,50,50],"exp":[1000,1000,1000,1000,1000]}},
  {...fixed,...{"id":"cause-milestone-after","values":[50,50,80,80,50,50],"exp":[1000,1000,1000,1000,1000]}},
  {...fixed,...{"id":"cause-hp-owned","job":"僧侶","values":[90,60,90,70,80,80],"exp":[1300,1300,1300,1300,1300],"selectedSupers":[{"name":"タフネス","level":2}]}},
  {...fixed,...{"id":"cause-hp-control","job":"僧侶","values":[90,60,90,70,80,80],"exp":[1300,1300,1300,1300,1300]}},
  {...fixed,...{"id":"cause-candidate","exp":[1300,1300,1300,1300,1300],"candidateSkills":[{"name":"ラピッドスクリュー","level":1,"hint":1}]}},
  {...fixed,...{"id":"cause-candidate-control","exp":[1300,1300,1300,1300,1300]}},
  {...fixed,...{"id":"random-priest-1","job":"僧侶","exp":[1630,1950,1250,1810,1740],"values":[87,55,100,72,80,76]}},
  {...fixed,...{"id":"random-orb-1","job":"オーブストライカー","exp":[1450,1880,1920,2000,1360],"values":[101,65,122,115,79,84]}},
  {...fixed,...{"id":"random-bow-1","job":"弓使い","exp":[1770,1500,1920,620,1490],"values":[92,112,60,104,79,85]}},
  {...fixed,...{"id":"random-magic-1","job":"魔闘士","exp":[1800,1220,1670,1980,1710],"values":[90,65,108,95,79,83]}},
  {...fixed,id:'priest-skew-new',job:'僧侶',exp:[2000,1800,1600,1900,1200]},
  {...fixed,id:'bow-high-new',job:'弓使い',exp:[1600,1900,1700,800,1300],values:[80,90,50,100,65,80]},
  {...fixed,id:'max-candidate-new',exp:[2000,2000,2000,2000,2000],candidateSkills:[{name:'ラピッドスクリュー',level:1,hint:1}]},
  {...fixed,id:'max-priest-high-new',job:'僧侶',exp:[2000,2000,2000,2000,2000],values:[100,60,90,70,80,80],selectedSupers:[{name:'タフネス',level:2}]},
  {...fixed,id:'max-constraint-new',exp:[2000,2000,2000,2000,2000],customConditions:{basicRules:{魔力:{value:80,mode:'above'},生命力:{value:60,mode:'below'}}}},
  {...fixed,id:'zero-resource-new',exp:[0,2000,2000,2000,2000]},
  {...fixed,id:'low-exp-new',exp:[250,300,400,350,200]},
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
const heavyControl=cases.find(s=>s.id==='res-heavy');
for(const [id,extraResistances] of [
 ['gap-heavy-none',[]],
 ['gap-heavy-magic',[heavyControl.extraResistances[0]]],
 ['gap-heavy-physical',[heavyControl.extraResistances[1]]],
 ['gap-heavy-iron',heavyControl.extraResistances.slice(1)],
 ['gap-heavy-magic-pair',[heavyControl.extraResistances[0],heavyControl.extraResistances[2]]],
 ['gap-heavy-all',heavyControl.extraResistances]
])cases.push({...heavyControl,id,extraResistances});
for(const life of [90,100,110])cases.push({...heavyControl,id:'gap-heavy-life-'+life,values:[life,50,50,50,50,50]});
const priestControl=cases.find(s=>s.id==='random-priest-1');
for(const life of [80,90,100])cases.push({...priestControl,id:'gap-priest-life-'+life,values:[life,...priestControl.values.slice(1)]});
let seed=20261204;
for(let i=0;i<6;i++){
  const exp=Array.from({length:5},()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return 300+seed%1701;});
  cases.push({...fixed,id:'seeded-'+i,exp,values:[70,55,75,65,65,65]});
}
// Preserve offsets/newlines while masking non-code text so patch anchors never
// match declarations embedded in replacement strings, templates, or comments.
function maskJavaScriptNonCode(source){
  const out=source.split('');
  const blank=(i)=>{if(out[i]!=='\n'&&out[i]!=='\r')out[i]=' ';};
  let state='code',quote='',escaped=false;
  for(let i=0;i<source.length;i++){
    const c=source[i],n=source[i+1];
    if(state==='line'){blank(i);if(c==='\n')state='code';continue;}
    if(state==='block'){blank(i);if(c==='*'&&n==='/'){blank(i+1);i++;state='code';}continue;}
    if(state==='string'){
      blank(i);
      if(escaped){escaped=false;continue;}
      if(c==='\\'){escaped=true;continue;}
      if(c===quote)state='code';
      continue;
    }
    if(state==='template'){
      blank(i);
      if(escaped){escaped=false;continue;}
      if(c==='\\'){escaped=true;continue;}
      if(c==='\x60')state='code';
      continue;
    }
    if(c==='/'&&n==='/'){blank(i);blank(i+1);i++;state='line';continue;}
    if(c==='/'&&n==='*'){blank(i);blank(i+1);i++;state='block';continue;}
    if(c==="'"||c==='"'){quote=c;state='string';blank(i);continue;}
    if(c==='\x60'){state='template';blank(i);continue;}
  }
  return out.join('');
}
const evaluatorStartPattern=/function mixedProjectedScore\(st,exp,actions=null\)\{/g;
function findFunctionEndOffset(code,start){
  const open=code.indexOf('{',start);
  if(open<0)throw Error('function body opening brace missing');
  let depth=0;
  for(let i=open;i<code.length;i++){
    if(code[i]==='{')depth++;
    else if(code[i]==='}'&&(depth--,depth===0))return i+1;
  }
  throw Error('function body closing brace missing');
}
const braceFixture='function outer(){\n const x={a:{b:1}};\n const s="}";\n // }\n function inner(){return {c:2};}\n return x;\n}\nfunction next(){}';
const braceFixtureMasked=maskJavaScriptNonCode(braceFixture);
assert.equal(findFunctionEndOffset(braceFixtureMasked,0),braceFixture.indexOf('\nfunction next'),'function scope must stop at its balanced closing brace');
const maskFixture='const template = \`function mixedProjectedScore(st,exp,actions=null){\nlet bonus=0,used=0;\n}\`;\n// function mixedProjectedScore(st,exp,actions=null){ let bonus=0,used=0; }\nfunction mixedProjectedScore(st,exp,actions=null){\nlet bonus=0,used=0;\n';
const maskedFixture=maskJavaScriptNonCode(maskFixture);
assert.equal(maskedFixture.length,maskFixture.length,'masking must preserve source offsets');
assert.equal(maskedFixture.split('\n').length,maskFixture.split('\n').length,'masking must preserve physical line boundaries');
assert.equal([...maskedFixture.matchAll(/^\s*let bonus=0,used=0;\s*$/gm)].length,1,'masking must retain executable declarations only');
assert.equal([...maskedFixture.matchAll(/function mixedProjectedScore\(st,exp,actions=null\)\{/g)].length,1,'masking must ignore function signatures in template and comments');
const evaluatorSignatureFixture='function mixedProjectedScore(st,exp,actions=null){';
assert.equal([...maskJavaScriptNonCode(evaluatorSignatureFixture).matchAll(evaluatorStartPattern)].length,1,'evaluator start pattern must match the actual declaration');
function patchWorker(text,mode){
  if(mode.startsWith('multi2-')||mode.startsWith('multi4-')){
    const width=Number(mode.slice(5,6));
    if(![2,4].includes(width))throw Error('unsupported multi-start width');
    text=patchWorker(text,mode.slice(6));
    const nl=String.fromCharCode(10);
    const at=nl+'function mixedPrune(states,limit,exp){';
    if(text.split(at).length!==2)throw Error('multi-start insertion anchor');
    const originalSignature='function mixedProjectedScore(st,exp,actions=null){';
    if(text.split(originalSignature).length!==2)throw Error('original evaluator signature anchor');
    text=text.replace(originalSignature,'function __singleMixedProjectedScore(st,exp,actions=null){');
    const wrapper=String.raw`
function mixedProjectedScore(st,exp,actions=null){
  const pool=(actions||mixedCandidateActions(st,exp)).filter(op=>
    !op.hpPriorityPenalty&&Number(op.gain)>0&&
    op.cost.every((n,i)=>st.cost[i]+n<=exp[i])
  ).slice(0,${width});
  if(pool.length<2)return __singleMixedProjectedScore(st,exp,actions);
  let best=__singleMixedProjectedScore(st,exp,actions);
  for(const op of pool){
    const child=mixedApplyAction(st,op);
    if(child===st)continue;
    const value=__singleMixedProjectedScore(child,exp);
    if(value>best)best=value;
  }
  return best;
}
`;
    text=text.replace(at,nl+wrapper+'function mixedPrune(states,limit,exp){');
    new vm.Script(text,{filename:'multi-start-generated-worker.js'});
    return text;
  }
  function replace(a,b){if(text.split(a).length!==2)throw Error('anchor mismatch: '+a);text=text.replace(a,b);}
  // Isolate a longer forecast horizon to test whether the 10-action rollout
  // truncates the known incumbent continuation. Only the copied precise evaluator
  // is extended; the production Worker and ordinary beam ranking remain unchanged.
  if(mode.startsWith('h15-')||mode.startsWith('h20-')){
    const horizon=Number(mode.slice(1,3));
    assert([15,20].includes(horizon),'unsupported forecast horizon');
    text=patchWorker(text,mode.slice(4));
    const masked=maskJavaScriptNonCode(text);
    const start=masked.indexOf('function experimentalPrecise(st,exp,actions=null){');
    if(start<0)throw Error('horizon experimentalPrecise anchor');
    const end=findFunctionEndOffset(masked,start);
    if(end<0)throw Error('horizon experimentalPrecise end');
    const body=text.slice(start,end);
    if(body.split('while(used<10&&candidates.length){').length!==2)
      throw Error('horizon expected exactly one 10-action forecast loop');
    text=text.slice(0,start)+body.replace('while(used<10&&candidates.length){',`while(used<${horizon}&&candidates.length){`)+text.slice(end);
    new vm.Script(text,{filename:'horizon-'+horizon+'-generated-worker.js'});
    return text;
  }
  if(mode.startsWith('phase4-')||mode.startsWith('phase5-')||mode.startsWith('phase5d-')||mode.startsWith('phase6-')){
    const count=Number(mode.split('-').at(-1));
    text=patchWorker(text,mode.startsWith('phase5d-')?mode.slice(8):mode.slice(7));
    replace(`  const reserve=Math.min(Math.floor(limit*0.1),${count});
  const start=Math.max(0,limit-reserve),end=Math.min(arr.length,limit*2);
  const pool=arr.slice(start,end);
  // Sample across the entire boundary band, not just immediately below cutoff.
  const stride=Math.max(1,Math.ceil(pool.length/(${count}*2)));
  const sampled=pool.map((st,i)=>({st,rank:start+i+1,value:experimentalPrecise(st,exp)})).filter((_,i)=>i%stride===0);
  sampled.sort((a,b)=>b.value-a.value);
  (globalThis.__beamRescueSampleTraces??=[]).push({step:globalThis.__beamRescueTraceStep??null,limit,start,end,stride,poolSize:pool.length,sampleCount:sampled.length,sampledRanks:sampled.map(x=>x.rank)});
  for(let i=0;i<start&&i<arr.length;i++)out.set(mixedStateKey(arr[i]),arr[i]);
  for(const {st} of sampled){if(out.size>=limit)break;out.set(mixedStateKey(st),st);}
  for(let i=0;i<arr.length&&out.size<limit;i++){`,
    `  const reserve=Math.min(Math.floor(limit*0.1),${count});
  const start=Math.max(0,limit-reserve),end=Math.min(arr.length,limit*4);
  const pool=arr.slice(start,end);
  // Four deterministic phase offsets cover more ranks, including the >7600 tail,
  // while retaining the same 100 rescue slots and the same 3800-state beam.
  const stride=Math.max(1,Math.ceil(pool.length/(${count}*2)));
  const phaseOffsets=${mode.startsWith('phase6-') ? '[...Array(stride).keys()]' : (mode.startsWith('phase5-')||mode.startsWith('phase5d-')) ? '[0,Math.floor(stride/5),Math.round(2*stride/5),Math.round(3*stride/5),Math.round(4*stride/5)]' : '[0,Math.floor(stride/4),Math.floor(stride/2),Math.floor(3*stride/4)]'};
  const sampledByKey=new Map();
  for(const offset of phaseOffsets){
    for(let i=offset;i<pool.length;i+=stride){
      const st=pool[i],key=mixedStateKey(st);
      if(!sampledByKey.has(key))sampledByKey.set(key,{st,rank:start+i+1,value:experimentalPrecise(st,exp)});
    }
  }
  const sampled=[...sampledByKey.values()].sort((a,b)=>b.value-a.value||a.rank-b.rank);
  const rescueSlots=Math.max(0,limit-start);
  const signature=st=>[String(st.bits||0n),String(st.candidateBits||0n),String(st.dualLevel??''),Object.entries(st.candidateLevels||{}).sort(([a],[b])=>String(a).localeCompare(String(b))).map(([k,v])=>k+':'+v).join(','),(st.levels||[]).map(v=>Math.floor(v)).join(','),(st.cost||[]).map(v=>Math.floor(v)).join(',')].join('|');
  let selectedRescue=sampled;
  if(${mode.startsWith('phase5d-')||mode.startsWith('phase6-')}){
    const scoreSlots=Math.ceil(rescueSlots/2);
    selectedRescue=sampled.slice(0,scoreSlots);
    const seen=new Set(selectedRescue.map(x=>signature(x.st)));
    for(const item of sampled.slice(scoreSlots)){
      if(selectedRescue.length>=rescueSlots)break;
      const key=signature(item.st);
      if(seen.has(key))continue;
      seen.add(key);selectedRescue.push(item);
    }
    const chosen=new Set(selectedRescue.map(x=>x.rank));
    for(const item of sampled){if(selectedRescue.length>=rescueSlots)break;if(!chosen.has(item.rank)){selectedRescue.push(item);chosen.add(item.rank);}}
  }
  const targetDiagnostics=[7837,7838].map(rank=>{
    const item=sampled.find(x=>x.rank===rank);
    if(!item)return {rank,present:false};
    const signatureKey=signature(item.st);
    return {rank,present:true,predicted:item.value,scoreRank:sampled.findIndex(x=>x.rank===rank)+1,
      scoreCutoff:sampled[Math.max(0,Math.ceil(rescueSlots/2)-1)]?.value??null,
      signatureAlreadySelected:selectedRescue.some(x=>x.rank!==rank&&signature(x.st)===signatureKey),
      selected:selectedRescue.some(x=>x.rank===rank)};
  });
  (globalThis.__beamRescueSampleTraces??=[]).push({step:globalThis.__beamRescueTraceStep??null,limit,start,end,stride,phaseOffsets,poolSize:pool.length,sampleCount:sampled.length,selectedCount:selectedRescue.length,selectionMode:${JSON.stringify(mode.startsWith('phase6-')?'full-pool-score-diversity':mode.startsWith('phase5d-')?'score-diversity':'score-only')},targetDiagnostics,sampledRanks:sampled.map(x=>x.rank),selectedRanks:selectedRescue.map(x=>x.rank)});
  for(let i=0;i<start&&i<arr.length;i++)out.set(mixedStateKey(arr[i]),arr[i]);
  for(const {st} of selectedRescue){if(out.size>=limit)break;out.set(mixedStateKey(st),st);}
  for(let i=0;i<arr.length&&out.size<limit;i++){`);
    const expectedSelectionMode=mode.startsWith('phase6-')?'full-pool-score-diversity':mode.startsWith('phase5d-')?'score-diversity':'score-only';
  if(!text.includes('selectionMode:'+JSON.stringify(expectedSelectionMode)))
    throw Error('phase rescue selectionMode must be emitted as a string literal');
  new vm.Script(text,{filename:'phase-rescue-generated-worker.js'});
  return text;
  }
  if(mode.startsWith('conflict-')||mode.startsWith('wide-')){
    const prefix=mode.split('-')[0];
    text=patchWorker(text,mode.slice(prefix.length+1));
    // Stateful resforecast regenerates legal actions after every projected pick.
    // Its builders already enforce exclusion; the legacy stale-list wrapper has no anchors.
    // Any stateful resforecast mode (including phase4/phase5 wrappers) already regenerates legal candidates and enforces exclusion. Never apply the legacy stale-list conflict patch on top of it.
    if(prefix==='conflict'&&mode.split('-').includes('resforecast'))return text;
    if(prefix==='conflict'){
      replace('  let bonus=0,used=0,forecastBits=0n,forecastLevels=new Set(),forecastEntries=new Set(),forecastCategories=new Set();',
        '  let bonus=0,used=0,forecastBits=st.bits||0n,forecastLevels=new Set(),forecastEntries=new Set(),forecastCategories=new Set();');
      replace('    if((bits&forecastBits)!==0n||levels.some(n=>forecastLevels.has(n))||(entry!=null&&forecastEntries.has(entry))||(cat&&forecastCategories.has(cat)))continue;',
        '    const blocked=op.conflictBits??conflictBitsFor(bits);\\n    if((blocked&forecastBits)!==0n||levels.some(n=>forecastLevels.has(n))||(entry!=null&&forecastEntries.has(entry))||(cat&&forecastCategories.has(cat)))continue;');
    }    if(prefix==='wide'){
      replace('const selected=actions.slice(0,experimentalBranch(st,exp));','const selected=actions.slice(0,experimentalBranch(st,exp)+3);');
    }
    return text;
  }
  if(mode.startsWith('resforecast-')){
    text=patchWorker(text,mode.slice(12));
    replace('function mixedProjectedScore(st,exp,actions=null){',`const forecastResistanceMeta=new WeakMap();
const forecastResistanceTypes=new Map(Object.keys(D.resistanceRules?.scorePerPercent||{}).map((t,i)=>[t,1n<<BigInt(i)]));
function forecastResistanceMask(op){
  const cached=forecastResistanceMeta.get(op);if(cached!==undefined)return cached;
  let mask=0n;
  const add=t=>{if(!RESISTANCE_ADDITIVE_TYPES.has(t))mask|=forecastResistanceTypes.get(t)||0n;};
  for(const item of op.items||[]){
    if(item.type==='special'){
      const name=String(D.special?.[Number(item.idx)]?.[1]||item.name||'');
      for(const [type] of STATIC_RESISTANCE_EFFECTS[name]||[])add(type);
    }
    if(item.type==='candidate'){
      const def=D.superResistances?.[item.name];
      for(const t of def?.types||[])add(t);
      for(const n of def?.includes||[])for(const [t] of STATIC_RESISTANCE_EFFECTS[n]||[])add(t);
      const entry=workerSkillCandidates.find(e=>e.id===op.candidateEntryId&&e.level===op.candidateLevel);
      for(const t of Object.keys(entry?.def.levels[entry.level-1]?.effect||{}))add(t);
    }
  }
  forecastResistanceMeta.set(op,mask);return mask;
}
function mixedProjectedScore(st,exp,actions=null){`);
    // Apply resistance accounting independently to every projected evaluator.
    // Rescue composition embeds a second evaluator copy before mixedPrune; both
    // evaluators must receive identical accounting, while each function gets its
    // own uniquely scoped declaration and gain update.
    const scanText=maskJavaScriptNonCode(text);
    const firstStart=scanText.indexOf('function mixedProjectedScore(st,exp,actions=null){');
    const pruneEnd=scanText.indexOf(String.fromCharCode(10)+'function mixedPrune',firstStart);
    if(firstStart<0||pruneEnd<0)throw Error('resforecast function scope anchor');
    const starts=[...scanText.slice(0,pruneEnd).matchAll(evaluatorStartPattern)].map(m=>m.index);
    if(starts.length<1)throw Error('resforecast evaluator count: 0');
    const initPattern=/^[ \t]*let bonus=0,used=0(?:,forecastBits=0n,forecastLevels=new Set\(\),forecastEntries=new Set\(\),forecastCategories=new Set\(\))?;[ \t]*$/gm;
    const initFixture="  let bonus=0,"+"used=0;\n  text.replace('let bonus=0,used=0;','let bonus=0,used=0;');";
    assert.equal([...initFixture.matchAll(initPattern)].length,1,'ignore declaration text inside replace string literals');
    const bodies=[];
    for(let i=0;i<starts.length;i++){
      const a=starts[i],b=findFunctionEndOffset(scanText,a);
      if(b>pruneEnd)throw Error('resforecast evaluator scope crosses mixedPrune boundary');
      let body=text.slice(a,b);
      const replaceScoped=(pattern,makeReplacement,label)=>{
        const code=maskJavaScriptNonCode(body);
        const matches=[...code.matchAll(pattern)];
        if(matches.length!==1)throw Error('resforecast scoped anchor '+label+': expected 1, got '+matches.length);
        const match=matches[0],replacement=makeReplacement(match[1]);
        body=body.slice(0,match.index)+replacement+body.slice(match.index+match[0].length);
      };
      const codeBody=maskJavaScriptNonCode(body);
      const initMatches=[...codeBody.matchAll(initPattern)];
      if(initMatches.length!==1)throw Error('resforecast initialization declaration count in evaluator '+i+': '+initMatches.length);
      const initAt=initMatches[0].index+initMatches[0][0].length;
      const lineStart=body.lastIndexOf('\n',initMatches[0].index)+1;
      const indent=body.slice(lineStart,initMatches[0].index);
      body=body.slice(0,initAt)+'\n'+indent+'let resMask=0n,resBits=st.bits||0n,resCandidateBits=st.candidateBits||0n,resLevels=st.candidateLevels||{};'+body.slice(initAt);
      replaceScoped(/^([ \t]*)bonus\+=Number\(selected\.gain\|\|0\);/gm,indent=>indent+[
        "let gain=Number(selected.gain||0);",
        "const bits=selected.bits??specialItemsBits(selected.items);",
        "const entry=selected.kind==='candidate'?selected.candidateEntryId:null;",
        "const mask=forecastResistanceMask(selected);",
        "const nextBits=resBits|bits,nextCandidateBits=resCandidateBits|(selected.candidateBit||0n);",
        "const nextLevels=entry==null?resLevels:{...resLevels,[entry]:selected.candidateLevel};",
        "if(mask&&(mask&resMask)!==0n){",
        "  const baseBits=st.bits||0n,baseCB=st.candidateBits||0n,baseLevels=st.candidateLevels||{};",
        "  const baseNextLevels=entry==null?baseLevels:{...baseLevels,[entry]:selected.candidateLevel};",
        "  const nominal=resistanceScoreForBits(baseBits|bits,baseCB|(selected.candidateBit||0n),baseNextLevels)-resistanceScoreForBits(baseBits,baseCB,baseLevels);",
        "  const actual=resistanceScoreForBits(nextBits,nextCandidateBits,nextLevels)-resistanceScoreForBits(resBits,resCandidateBits,resLevels);",
        "  gain+=actual-nominal;",
        "}",
        "resMask|=mask;resBits=nextBits;resCandidateBits=nextCandidateBits;resLevels=nextLevels;",
        "bonus+=gain;"
      ].join(String.fromCharCode(10)),'bonus calculation');
      bodies.push({a,b,body});
    }
    for(let i=bodies.length-1;i>=0;i--){const x=bodies[i];text=text.slice(0,x.a)+x.body+text.slice(x.b);}

    return text;
  }
  if(mode.startsWith('singlehp-')){
    text=patchWorker(text,mode.slice(9));
    replace("  st._mixedActions=all;","  currentHpActions.sort(mixedActionSort);\n  const present=new Set(all);\n  all=mixedMergeActions(all,currentHpActions.filter(op=>!present.has(op)));\n  st._mixedActions=all;");
    return text;
  }
  if(mode.startsWith('hp-')){
    text=patchWorker(text,mode.slice(3));
    replace("  const lifeTopActions=[];","  const lifeTopActions=[];");
    replace("for(let i=0;i<normalActions.length&&i<branch;i++){","for(let i=0;i<normalActions.length;i++){");
    replace("  let all;\n  if(!lifeTopActions.length){","  currentHpActions.sort(mixedActionSort);\n  const hpBase=mixedMergeActions(normalActions,currentHpActions);\n  let all;\n  if(!lifeTopActions.length){");
    replace("const comparison=mixedMergeActions(normalActions,setCandidates,branch);","const comparison=mixedMergeActions(hpBase,setCandidates,branch);");
    replace("all=mixedMergeActions(normalActions,hpActions);","all=mixedMergeActions(hpBase,hpActions);");
    replace("}else all=normalActions;","}else all=hpBase;");
    return text;
  }
  if(mode.startsWith('rescue-')||mode.startsWith('lean-rescue-')){
    const lean=mode.startsWith('lean-');
    const count=Number(mode.split('-').at(-1));
    text=patchWorker(text,lean?'joint-fixed3800+branch+memo':'joint-fixed3800+branch+resources+memo+stop');
    // Rescue ranking must use the same exclusion- and resistance-aware forecast as the active comparison.
    const preciseBase='joint-fixed3800+branch+memo+stop';
    // conflict-resforecast must retain an explicit forecast base: an empty suffix
    // makes resforecast patch the unmodified worker and its candidates-loop anchor is absent.
    // The live projected evaluator updates the full state and regenerates legal actions after every pick.
    // Its canonical candidate builders already enforce mutual-exclusion bits, required levels,
    // lower/upper prerequisites, and category ownership. The legacy conflict wrapper expects
    // a stale-list forecast declaration and must not be layered over this stateful evaluator.
    const precise=patchWorker(read('pawaado_worker.js'),'resforecast-'+preciseBase);
    const exclusionContracts=[
      'if((active&t.blockMask)!==EMPTY_BITS)continue;',
      'if((requiredBits&workerExcludedSpecialBits)!==0n||(requiredBits&conflictBitsFor(st.bits??0n))!==0n)return null;',
      "st.candidateCategoryOwners?.[category]!==undefined",
      'candidates=mixedCandidateActions(projected,exp);'
    ];
    for(const contract of exclusionContracts)if(!precise.includes(contract))throw Error('rescue precise exclusion contract missing: '+contract);
    new vm.Script(precise,{filename:'rescue-precise-generated-worker.js'});
    const helperStart=precise.indexOf('const forecastResistanceMeta=new WeakMap();');
    const a=precise.indexOf('function mixedProjectedScore(st,exp,actions=null){'),b=precise.indexOf('\nfunction mixedPrune',a);
    if(helperStart<0||a<helperStart||b<0)throw Error('rescue precise helper extraction anchor');
    const helpers=precise.slice(helperStart,a);
    if(!helpers.includes('function forecastResistanceMask(op)'))throw Error('rescue resistance helper missing');
    // The copied evaluator shares the worker's lexical scope. Give its resistance helpers
    // private names so they cannot redeclare the original resforecast helpers.
    const fn=(helpers+precise.slice(a,b))
      .replaceAll('forecastResistanceMeta','experimentalForecastResistanceMeta')
      .replaceAll('forecastResistanceTypes','experimentalForecastResistanceTypes')
      .replaceAll('forecastResistanceMask','experimentalForecastResistanceMask')
      .replace('function mixedProjectedScore','function experimentalPrecise')
      .replaceAll('experimentalProjectionMemo','experimentalPreciseMemo');
    replace('function mixedPrune(states,limit,exp){','const experimentalPreciseMemo=new Map();\n'+fn+'\nfunction mixedPrune(states,limit,exp){');
    replace('  const out=new Map();\n  for(let i=0;i<arr.length&&out.size<limit;i++){',`  const out=new Map();
  const reserve=Math.min(Math.floor(limit*0.1),${count});
  const start=Math.max(0,limit-reserve),end=Math.min(arr.length,limit*2);
  const pool=arr.slice(start,end);
  // Sample across the entire boundary band, not just immediately below cutoff.
  const stride=Math.max(1,Math.ceil(pool.length/(${count}*2)));
  const sampled=pool.map((st,i)=>({st,rank:start+i+1,value:experimentalPrecise(st,exp)})).filter((_,i)=>i%stride===0);
  sampled.sort((a,b)=>b.value-a.value);
  (globalThis.__beamRescueSampleTraces??=[]).push({step:globalThis.__beamRescueTraceStep??null,limit,start,end,stride,poolSize:pool.length,sampleCount:sampled.length,sampledRanks:sampled.map(x=>x.rank)});
  for(let i=0;i<start&&i<arr.length;i++)out.set(mixedStateKey(arr[i]),arr[i]);
  for(const {st} of sampled){if(out.size>=limit)break;out.set(mixedStateKey(st),st);}
  for(let i=0;i<arr.length&&out.size<limit;i++){`);
    return text;
  }
  if(mode.startsWith('factor-')){
    const mask=Number(mode.slice(7));
    // factor-* replaces mixedProjectedScore below with its own stateful rollout.
    // The legacy resources source patch is both redundant here and incompatible
    // with the current Worker declaration (let candidates over projected state).
    text=patchWorker(text,'joint-fixed3800+branch+memo+stop');
    const start=text.indexOf('function mixedProjectedScore(st,exp,actions=null){');
    const end=text.indexOf('\nfunction mixedPrune',start);
    if(start<0||end<0)throw Error('factor anchor');
    text=text.slice(0,start)+`function mixedProjectedScore(st,exp,actions=null){
      const mask=${mask}, refresh=!!(mask&4), synergy=!!(mask&2), dedup=!!(mask&1);
      const memoKey=JSON.stringify([mixedStateKey(st),st.score,st.life,st.usedCost,st.candidateCategoryOwners||{},exp]);
      if(experimentalProjectionMemo.has(memoKey))return experimentalProjectionMemo.get(memoKey);
      function ranked(state,ops){
        const weights=exp.map((n,i)=>1+2*state.cost[i]/Math.max(1,n));
        return ops.map((op,i)=>({op,i,value:Number(op.gain||0)/Math.max(1,op.cost.reduce((sum,n,j)=>sum+n*weights[j],0))})).sort((a,b)=>b.value-a.value||a.i-b.i).map(x=>x.op);
      }
      const initial=ranked(st,actions||mixedCandidateActions(st,exp));
      let cursor=st,bonus=0,used=0,bits=0n,cbits=0n;
      const levels=new Set(),entries=new Set(),cats=new Set(),taken=new Set();
      const identity=o=>JSON.stringify([o.kind,o.name,o.to,o.toDex,o.toLevel,o.candidateEntryId,o.candidateLevel,(o.bits??specialItemsBits(o.items)).toString(),o.items]);
      while(used<10){
        const pool=refresh?ranked(cursor,mixedCandidateActions(cursor,exp)):initial;
        const actual=synergy&&!refresh?new Map(mixedCandidateActions(cursor,exp).map(o=>[identity(o),o])):null;
        let selected=null;
        for(const raw of pool){
          const key=identity(raw);
          if(!refresh&&taken.has(key))continue;
          const op=actual?actual.get(key):raw;
          if(!op||op.hpPriorityPenalty||op.cost.some((n,i)=>cursor.cost[i]+n>exp[i]))continue;
          const b=op.bits??specialItemsBits(op.items),cb=op.candidateBit||0n;
          const ls=(op.items||[]).filter(it=>it.type==='basic').map(it=>it.name);
          if(op.kind==='basic')ls.push(op.name);
          if(op.kind==='life_hp_set')ls.push('生命力');
          if(op.kind==='dual')ls.push('器用さ');
          if(op.kind==='candidate')ls.push(...Object.keys(op.requiredLevels||{}));
          const entry=op.kind==='candidate'?op.candidateEntryId:null;
          const cat=op.kind==='candidate'&&['必殺技','アクションスキル'].includes(op.candidateCategory)?op.candidateCategory:null;
          if(!refresh&&((b&bits)!==0n||ls.some(n=>levels.has(n))||(entry!=null&&entries.has(entry))||(cat&&cats.has(cat))))continue;
          if(dedup&&((cb&cbits)!==0n||(!refresh&&(b&(cursor.bits||0n))!==0n)))continue;
          selected=op;taken.add(key);bits|=b;cbits|=cb;ls.forEach(n=>levels.add(n));if(entry!=null)entries.add(entry);if(cat)cats.add(cat);break;
        }
        if(!selected)break;
        bonus+=Number(selected.gain||0);used++;
        cursor=refresh||synergy?mixedApplyAction(cursor,selected):{...cursor,cost:addCost(cursor.cost,selected.cost)};
      }
      const projected=Number(st.score||0)+bonus;
      if(experimentalProjectionMemo.size>=24000)experimentalProjectionMemo.clear();
      experimentalProjectionMemo.set(memoKey,projected);return projected;
    }
`+text.slice(end);
    return text;
  }
  if(mode.startsWith('rollout-')){
    const base=mode.slice(8);
    text=patchWorker(text,base==='joint'? 'joint-fixed3800+forecast+branch+resources+memo+stop':base);
    const start=text.indexOf('function mixedProjectedScore(st,exp,actions=null){');
    const end=text.indexOf('\nfunction mixedPrune',start);
    if(start<0||end<0)throw Error('rollout anchor');
    // Greedy legal continuation: update the actual state and regenerate actions after each choice.
    // No claim of optimality; bounded to three steps to measure overhead.
    text=text.slice(0,start)+`function mixedProjectedScore(st,exp,actions=null){
      let cursor=st;
      for(let depth=0;depth<3;depth++){
        const ops=depth===0&&actions?actions:mixedCandidateActions(cursor,exp);
        const op=ops.find(o=>!o.hpPriorityPenalty&&Number(o.gain)>0&&o.cost.every((n,i)=>cursor.cost[i]+n<=exp[i]));
        if(!op)break;
        cursor=mixedApplyAction(cursor,op);
      }
      return Number(cursor.score||0);
    }
`+text.slice(end);
    return text;
  }
  if(mode.startsWith('joint-')){
    const flags=mode.slice(6).split('+'),base=flags.shift();
    text=patchWorker(text,base);
    const has=f=>flags.includes(f);
    if(has('branch')){
      replace('function mixedCandidateActions(st,exp){',
        'function experimentalBranch(st,exp){const r=Math.max(0,1-st.usedCost/Math.max(1,costSum(exp)));return r>0.55?9:r>0.15?7:5;}\nfunction mixedCandidateActions(st,exp){');
      replace('  const branch=MIXED_BRANCH_NORMAL;\n  const lifeTopActions=[];',
        '  const branch=experimentalBranch(st,exp);\n  const lifeTopActions=[];');
      replace('const selected=actions.slice(0,branch);','const selected=actions.slice(0,experimentalBranch(st,exp));');
    }
    if(has('forecast')||has('resources')){
      if(has('resources')){
        replace('let candidates=actions||mixedCandidateActions(projected,exp);',
          'let candidates=actions||mixedCandidateActions(projected,exp);\n  const raw=candidates;\n  const rem=exp.map((n,i)=>Math.max(0,n-projected.cost[i]));\n  const weights=rem.map((n,i)=>1+2*(1-n/Math.max(1,exp[i])));\n  candidates=raw.map((op,i)=>({op,i,value:Number(op.gain||0)/Math.max(1,op.cost.reduce((sum,n,j)=>sum+n*weights[j],0))})).sort((a,b)=>b.value-a.value||a.i-b.i).map(x=>x.op);');
      }
      if(has('forecast')){
        replace('  let bonus=0,used=0;\n  for(const op of candidates){',
          '  let bonus=0,used=0,forecastBits=0n,forecastLevels=new Set(),forecastEntries=new Set(),forecastCategories=new Set();\n  for(const op of candidates){');
        replace('    for(let i=0;i<5;i++) remain[i]-=op.cost[i];\n    bonus+=Number(op.gain||0);',
          '    const bits=op.bits??specialItemsBits(op.items);\n    const levels=(op.items||[]).filter(it=>it.type==="basic").map(it=>it.name);\n    if(op.kind==="basic")levels.push(op.name);\n    if(op.kind==="life_hp_set")levels.push("生命力");\n    if(op.kind==="dual")levels.push("器用さ");\n    if(op.kind==="candidate")levels.push(...Object.keys(op.requiredLevels||{}));\n    const entry=op.kind==="candidate"?op.candidateEntryId:null;\n    const cat=op.kind==="candidate"&&["必殺技","アクションスキル"].includes(op.candidateCategory)?op.candidateCategory:null;\n    if((bits&forecastBits)!==0n||levels.some(n=>forecastLevels.has(n))||(entry!=null&&forecastEntries.has(entry))||(cat&&forecastCategories.has(cat)))continue;\n    forecastBits|=bits;for(const n of levels)forecastLevels.add(n);if(entry!=null)forecastEntries.add(entry);if(cat)forecastCategories.add(cat);\n    for(let i=0;i<5;i++) remain[i]-=op.cost[i];\n    bonus+=Number(op.gain||0);');
      }
    }
    if(has('memo')){
      replace('function mixedProjectedScore(st,exp,actions=null){',
        'const experimentalProjectionMemo=new Map();\nfunction mixedProjectedScore(st,exp,actions=null){\n  const memoKey=JSON.stringify([mixedStateKey(st),st.score,st.life,st.usedCost,st.candidateCategoryOwners||{},exp]);\n  if(experimentalProjectionMemo.has(memoKey))return experimentalProjectionMemo.get(memoKey);');
      replace('  return Number(st.score||0)+bonus;\n}\n\nfunction mixedPrune',
        '  const forecastValue=Number(st.score||0)+bonus;\n  if(experimentalProjectionMemo.size>=24000)experimentalProjectionMemo.clear();\n  experimentalProjectionMemo.set(memoKey,forecastValue);return forecastValue;\n}\n\nfunction mixedPrune');
    }
    if(has('stop')){
      replace('  for(let step=0;step<MIXED_MAX_STEPS;step++){\n    const next=new Map();',
        '  let stagnant=0;\n  for(let step=0;step<MIXED_MAX_STEPS;step++){\n    const priorBest=best.score;\n    const next=new Map();');
      replace('    states=next.size>stateLimit?mixedPrune(next,stateLimit,exp):next;',
        '    states=next.size>stateLimit?mixedPrune(next,stateLimit,exp):next;\n    stagnant=best.score>priorBest?0:stagnant+1;\n    if(stagnant>=8)break;');
    }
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
  if(mode==='adaptive-v7-wide'||mode==='adaptive-v7-rank'){
    text=patchWorker(text,'adaptive-v6');
    replace("const stateLimit=baseLimit;","const stateLimit=7600;");
    const original="  const width=Math.min(limit,broad?5500:remaining<0.055?2000:gap>0.045?3000:remaining<0.09?3000:3800);";
    const wide="  const width=Math.min(limit,remaining>0.25?7600:remaining>0.09?5500:3800);";
    const rank="  const width=Math.min(limit,remaining>0.4?7600:broad?7600:remaining>0.12?5500:3800);";
    replace(original,mode==='adaptive-v7-wide'?wide:rank);
    replace("  const primary=Math.floor(width*(remaining>0.25?0.7:0.9));",
      mode==='adaptive-v7-wide'?"  const primary=Math.floor(width*(remaining>0.25?0.85:0.95));":"  const primary=Math.floor(width*(width===7600?1:0.9));");
  }
  if(mode==='adaptive-v8-early12'||mode==='adaptive-v8-early18'||mode==='adaptive-v8-rank-floor'){
    // Keep reference ranking and insertion order. Never reserve diversity slots at full width.
    replace('const stateLimit=baseLimit;','let stateLimit=7600;');
    if(mode==='adaptive-v8-rank-floor'){
      replace('  const out=new Map();\n  for(let i=0;i<arr.length&&out.size<limit;i++){',
        '  const remaining=Math.max(0,1-arr[0].usedCost/Math.max(1,costSum(exp)));\n  const width=remaining>0.4?limit:remaining>0.15?Math.min(5500,limit):Math.min(3800,limit);\n  const out=new Map();\n  for(let i=0;i<arr.length&&out.size<width;i++){');
    }else{
      const cutoff=mode==='adaptive-v8-early12'?12:18;
      replace('    states=next.size>stateLimit?mixedPrune(next,stateLimit,exp):next;',
        '    stateLimit=step+1<='+cutoff+'?7600:step+1<='+ (cutoff+6)+'?5500:3800;\n    states=next.size>stateLimit?mixedPrune(next,stateLimit,exp):next;');
    }
  }
  return text;
}
async function run(ref,scenario,mode='baseline',traceTarget=null){
  let generatedWorker='';
  const c={console,setTimeout,clearTimeout};
  c.self=c;c.window=c;
  vm.createContext(c);
  c.importScripts=(...urls)=>urls.forEach(url=>vm.runInContext(read(url.replace(/^\.\//,'').split('?')[0]),c,{filename:url}));
  if(traceTarget!==null){c.__beamTraceTarget=traceTarget;c.__beamTrace=[];c.__beamRescueSampleTraces=[];}
  c.fetch=async()=>({ok:true,text:async()=>{
    let worker=patchWorker(source(ref,'pawaado_worker.js'),mode);
    generatedWorker=worker;
    if(traceTarget!==null){
      const anchor="    states=next.size>stateLimit?mixedPrune(next,stateLimit,exp):next;";
      const before="    globalThis.__beamLastRanks=[];globalThis.__beamRescueTraceStep=step+1;const traceBefore=__beamTraceTarget.map(k=>next.has(k));\n";
      const after="\n    __beamTrace.push({step:step+1,generated:next.size,retained:states.size,targetGenerated:traceBefore,targetRetained:__beamTraceTarget.map(k=>states.has(k)),ranks:globalThis.__beamLastRanks});";
      // Capture ranks immediately after mixedPrune's projection sort. Use a stable
      // structural anchor instead of comparator whitespace, which changed in this worker revision.
      const pruneStart=worker.indexOf('function mixedPrune(states,limit,exp){');
      const outAnchor='  const out=new Map();';
      const outPos=pruneStart<0?-1:worker.indexOf(outAnchor,pruneStart);
      if(pruneStart<0||outPos<0)throw Error('trace prune output anchor');
      const rankCode="  const wanted=new Set(globalThis.__beamTraceTarget);const tracked=[];for(let rank=0;rank<arr.length;rank++){const st=arr[rank];const k=mixedStateKey(st);if(wanted.has(k))tracked.push({key:k,rank:rank+1,projected:st._mixedProjected,score:st.score,cost:st.cost,levels:st.levels});}globalThis.__beamLastRanks=tracked; if(true&&tracked.some(t=>t.rank>limit)){const probes=[...new Set([0,Math.min(limit-1,arr.length-1),...tracked.filter(t=>t.rank>limit).map(t=>t.rank-1)])];for(const i of probes){const st=arr[i];let cursor=st;const moves=[];for(let j=0;j<10;j++){const op=mixedCandidateActions(cursor,exp).find(o=>!o.hpPriorityPenalty&&o.gain>0&&o.cost.every((n,k)=>cursor.cost[k]+n<=exp[k]));if(!op)break;moves.push({kind:op.kind,name:op.name,gain:op.gain,cost:op.cost,items:op.items});cursor=mixedApplyAction(cursor,op);}tracked.push({diagnostic:true,rank:i+1,projected:st._mixedProjected,score:st.score,greedyScore:cursor.score,cost:st.cost,greedyCost:cursor.cost,moves});}}\n";
      worker=worker.slice(0,outPos)+rankCode+worker.slice(outPos);
      const bestAnchor="  best.ownedHpDelta=ownedHpDependentBreakdown(best.life).total;";
      if(worker.split(anchor).length!==2||worker.split(bestAnchor).length!==2)throw Error('trace anchor');
      worker=worker.replace(anchor,()=>before+anchor+after).replace(bestAnchor,()=>bestAnchor+"\n  globalThis.__beamBestPath=[];for(let st=best;st;st=st.prev)globalThis.__beamBestPath.unshift({key:mixedStateKey(st),score:st.score,cost:st.cost,levels:st.levels,choice:st.choice});");
    }
    return worker;
  }});
  let response;
  c.postMessage=msg=>{response=msg;};
  const start=performance.now();
  vm.runInContext(source(ref,'pawaado_worker_resistance.js'),c);
  await new Promise(resolve=>setImmediate(resolve));
  const initialized=performance.now();
  if(response?.type==='error'){const detail=[response.name||'WorkerError',response.message||'unknown worker error',response.stack||'stack unavailable'].join('\\n');throw Error('mode='+mode+'\\n'+detail);}
  const payload={academy:scenario.academy,job:scenario.job,attribute:scenario.attribute,
    exp:scenario.exp,basicValues:Object.fromEntries(names.map((name,i)=>[name,scenario.values[i]])),
    basicOwned:scenario.basicOwned||{},basicHints:scenario.basicHints||{},specialState:scenario.specialState||[],selectedSupers:scenario.selectedSupers||[],
    extraResistances:scenario.extraResistances||[],candidateSkills:scenario.candidateSkills,customConditions:scenario.customConditions||{}};
  await c.onmessage({data:{type:'calculate',payload}});
  const elapsed=performance.now()-initialized;
  if(response?.type!=='result'){
    // Preserve the exact generated Worker that failed. The workflow already uploads
    // beam-sweep-result.json with if: always(), so this remains available on failure.
    fs.writeFileSync(path.join(root,'beam-sweep-result.json'),JSON.stringify({
      diagnostic:true,caseId:scenario.id,mode,
      error:{name:response?.name||'WorkerError',message:response?.message||'Worker did not return a result',stack:response?.stack||null},
      generatedWorker
    },null,2)+'\\n');
    const detail=[
      'mode='+mode,
      response?.name||'WorkerError',
      response?.message||'Worker did not return a result',
      response?.stack||'stack unavailable'
    ].join('\\n');
    throw Error(detail);
  }
  const result=JSON.parse(JSON.stringify(response.result));
  assert(result.cost.every((v,i)=>Number.isFinite(v)&&v>=0&&v<=scenario.exp[i]),'experience budget');
  assert(Number.isFinite(result.score));
  return {ms:Math.round(elapsed),startupMs:Math.round(initialized-start),result,trace:traceTarget===null?null:JSON.parse(JSON.stringify({stages:c.__beamTrace,path:c.__beamBestPath})),rescueSampleTraces:c.__beamRescueSampleTraces?JSON.parse(JSON.stringify(c.__beamRescueSampleTraces)):[]};
}
const median=values=>values.slice().sort((a,b)=>a-b)[Math.floor(values.length/2)];
async function main(){
  const report={commit:git('rev-parse','HEAD'),date:new Date().toISOString(),node:process.version,warning:'Experimental beam width reductions are not equivalent to the original search. No production changes.',cases:[],summary:{}};
  const selected=process.env.BEAM_CASE_ID?cases.filter(s=>s.id===process.env.BEAM_CASE_ID):cases;
  if(!selected.length)throw Error('No matching cases');
  for(const s of selected){
    if(process.env.BEAM_CAUSE){
      const G='lean-rescue-100',both='resforecast-singlehp-'+G;
      const phaseBoth='phase4-resforecast-singlehp-'+G;
      const multiStartCases=['random-priest-1','gap-priest-life-80','gap-priest-life-90','gap-priest-life-100','max-priest','max-priest-high-new','max','max-bow','max-magic-warrior','max-swordsman','max-heavy','max-mage','max-dual','skew','candidate','heavy','priest-hp','bow','mage','dual'];
      const priestDiagnostics=multiStartCases.includes(s.id)?['conflict-phase6-resforecast-singlehp-'+G,'wide-conflict-phase6-resforecast-singlehp-'+G,'h15-conflict-phase6-resforecast-singlehp-'+G,'h20-conflict-phase6-resforecast-singlehp-'+G,'multi2-conflict-phase6-resforecast-singlehp-'+G,'multi4-conflict-phase6-resforecast-singlehp-'+G]:[];
      const modes=['fixed7600','factor-4',G,'conflict-'+both,'wide-conflict-'+both,'conflict-'+phaseBoth,'wide-conflict-'+phaseBoth,'conflict-phase5-resforecast-singlehp-'+G,'conflict-phase5d-resforecast-singlehp-'+G,...priestDiagnostics];
      const rows={};
      for(const mode of modes){const r=await run('',s,mode);rows[mode]=r;console.log('CAUSE_RESULT '+JSON.stringify({id:s.id,mode,score:r.result.score,ms:r.ms,cost:r.result.cost,rescueSampleTrace:r.rescueSampleTrace}));}
      const best=modes.reduce((a,b)=>rows[a].result.score>=rows[b].result.score?a:b);
      // Cause analysis must replay the fixed7600 incumbent, never the winning experimental mode.
      const reference=await run('',s,'fixed7600',[]);
      assert.deepEqual(reference.result,rows.fixed7600.result,'fixed7600 reference replay changed result');
      const keys=reference.trace.path.map(st=>st.key);
      const comparisons={};
      for(const mode of modes.filter(m=>m==='factor-4'||m.startsWith('conflict-')||m.startsWith('wide-conflict-')||m.startsWith('conflict-phase5-')||m.startsWith('conflict-phase5d-')||(m.startsWith('h15-')||m.startsWith('h20-')||m.startsWith('multi2-')||m.startsWith('multi4-')))){
        const gap=rows.fixed7600.result.score-rows[mode].result.score;
        if(gap<1e-7)continue;
        const probe=await run('',s,mode,keys);
        assert.deepEqual(probe.result,rows[mode].result);
        const losses=probe.trace.stages.filter(st=>st.step<keys.length&&!st.targetRetained[st.step]).map(st=>{const targetRank=st.ranks?.find(r=>r.key===keys[st.step])||null;const sampler=probe.rescueSampleTraces.find(x=>x.step===st.step)||null;return {step:st.step,generated:st.targetGenerated[st.step],parentRetained:st.step===1||probe.trace.stages[st.step-2]?.targetRetained[st.step-1],targetRank,sampler:sampler?{inputStart:sampler.start,inputEnd:sampler.end,stride:sampler.stride,poolSize:sampler.poolSize,sampleCount:sampler.sampleCount,sampled:!!targetRank&&sampler.sampledRanks.includes(targetRank.rank),sampledRanks:sampler.sampledRanks}:null};});
        comparisons[mode]={gap,losses,items:probe.result.items,cost:probe.result.cost,rescueDiagnostics:probe.rescueSampleTraces.map(x=>({step:x.step,limit:x.limit,start:x.start,end:x.end,stride:x.stride,poolSize:x.poolSize,sampleCount:x.sampleCount,selectedCount:x.selectedCount,selectionMode:x.selectionMode,targetDiagnostics:x.targetDiagnostics,selectedRanks:x.selectedRanks}))};
        console.log('MAX_ROUTE_DIFF '+JSON.stringify({id:s.id,referenceMode:'fixed7600',best,mode,...comparisons[mode],reference:reference.trace.path,referenceItems:reference.result.items,referenceCost:reference.result.cost}));
      }
      let winnerReference=await run('',s,best,[]);
      // Optional second-pass replay: first discover the winner path, then target
      // every key so generated/retained ranks are populated. This is opt-in because
      // replaying a costly winner adds one full run.
      if(process.env.BEAM_TRACE_WINNER){
        const winnerKeys=winnerReference.trace.path.map(st=>st.key);
        const replay=await run('',s,best,winnerKeys);
        assert.deepEqual(replay.result,rows[best].result,'winner trace replay changed result');
        winnerReference=replay;
      }
      fs.writeFileSync(path.join(root,'beam-sweep-result.json'),JSON.stringify({rows,best,referenceMode:'fixed7600',reference,winnerReference,comparisons},null,2));
      return;
    }
    if(process.env.BEAM_GAP){
      const G='lean-rescue-100',both='resforecast-singlehp-'+G;
      const modes=['fixed7600',G,'singlehp-'+G,'resforecast-'+G,both];
      const rows={};
      for(const mode of modes){const r=await run('',s,mode);rows[mode]=r;console.log('GAP_RESULT '+JSON.stringify({id:s.id,mode,ms:r.ms,score:r.result.score,cost:r.result.cost,items:r.result.items}));}
      const best=['fixed7600',G].reduce((a,b)=>rows[a].result.score>=rows[b].result.score?a:b);
      const ref=await run('',s,best,[]),keys=ref.trace.path.map(st=>st.key);
      const probe=await run('',s,both,keys);
      assert.deepEqual(probe.result,rows[both].result);
      const losses=probe.trace.stages.filter(st=>st.step<keys.length&&!st.targetRetained[st.step]).map(st=>({step:st.step,generated:st.targetGenerated[st.step],parentRetained:st.step===1||probe.trace.stages[st.step-2]?.targetRetained[st.step-1],ranks:st.ranks}));
      console.log('GAP_TRACE '+JSON.stringify({id:s.id,best,gap:rows[best].result.score-rows[both].result.score,reference:ref.trace.path,losses}));
      fs.writeFileSync(path.join(root,'beam-sweep-result.json'),JSON.stringify({rows,best,reference:ref,probe,losses},null,2));
      return;
    }
    if(process.env.BEAM_RESFORECAST){
      const G='lean-rescue-100',modes=['fixed7600',G,'singlehp-'+G,'resforecast-'+G,'resforecast-singlehp-'+G];
      const rows={};
      for(const mode of modes){
        const r=await run('',s,mode);rows[mode]=r;
        console.log('RESFORECAST_RESULT '+JSON.stringify({id:s.id,mode,ms:r.ms,score:r.result.score,cost:r.result.cost}));
        fs.writeFileSync(path.join(root,'beam-sweep-result.json'),JSON.stringify(rows,null,2));
      }
      if(['cause-heavy-int','res-heavy','res-mixed','random-priest-1','max-heavy'].includes(s.id)){
        const ref=await run('',s,'fixed7600',[]),keys=ref.trace.path.map(st=>st.key);
        for(const mode of modes.slice(1)){
          const r=await run('',s,mode,keys);assert.deepEqual(r.result,rows[mode].result);
          console.log('RESFORECAST_TRACE '+JSON.stringify({id:s.id,mode,stages:r.trace.stages.filter(st=>st.step<keys.length&&!st.targetRetained[st.step]&&st.targetGenerated[st.step])}));
        }
      }
      return;
    }
    if(process.env.BEAM_ROOT){
      const F='joint-fixed3800+forecast+branch+memo',G='lean-rescue-100';
      const ref=await run('',s,'fixed7600',[]);
      const keys=ref.trace.path.map(st=>st.key);
      const rows={reference:ref};
      for(const mode of [F,G,'singlehp-'+G]){
        const probe=await run('',s,mode,keys);
        rows[mode]=probe;
        console.log('ROOT_RESULT '+JSON.stringify({id:s.id,mode,score:probe.result.score,cost:probe.result.cost,stages:probe.trace.stages.filter(st=>st.step<keys.length&&!st.targetRetained[st.step]&&st.targetGenerated[st.step])}));
        fs.writeFileSync(path.join(root,'beam-sweep-result.json'),JSON.stringify(rows,null,2));
      }return;
    }
    if(process.env.BEAM_NEXT){
      const F='joint-fixed3800+forecast+branch+memo',G='lean-rescue-100';
      const modes=['fixed7600',F,G,'hp-'+F,'hp-'+G];
      const rows={};
      for(const mode of modes){const r=await run('',s,mode);rows[mode]=r;console.log('NEXT_RESULT '+JSON.stringify({id:s.id,mode,ms:r.ms,result:r.result}));fs.writeFileSync(path.join(root,'beam-sweep-result.json'),JSON.stringify(rows,null,2));}
      if(['cause-heavy-int','random-priest-1'].includes(s.id)){
        const ref=await run('',s,'fixed7600',[]);const keys=ref.trace.path.map(st=>st.key);
        console.log('NEXT_REFERENCE '+JSON.stringify({id:s.id,path:ref.trace.path,result:ref.result}));
        for(const mode of modes.slice(1)){const probe=await run('',s,mode,keys);assert.deepEqual(probe.result,rows[mode].result);const losses=probe.trace.stages.filter(st=>st.step<keys.length&&!st.targetRetained[st.step]).map(st=>({step:st.step,generated:st.targetGenerated[st.step],parentRetained:st.step===1||probe.trace.stages[st.step-2]?.targetRetained[st.step-1],rank:st.ranks.find(r=>r.key===keys[st.step])||null,retained:st.retained}));console.log('NEXT_TRACE '+JSON.stringify({id:s.id,mode,losses,result:probe.result}));}
      }return;
    }
    if(process.env.BEAM_LEAN){
      const modes=['fixed7600','fixed3800','joint-fixed3800+forecast+branch+resources+memo+stop','joint-fixed3800+forecast+branch+memo+stop','joint-fixed3800+forecast+branch+resources+memo','joint-fixed3800+forecast+branch+memo','lean-rescue-100','lean-rescue-300'];
      const rows={};
      for(const mode of modes){
        const trialCount=process.env.BEAM_TRIALS==='3'?3:1;
        const trials=[];for(let i=0;i<trialCount;i++)trials.push(await run('',s,mode));
        for(const r of trials)assert.deepEqual(r.result,trials[0].result);
        rows[mode]={ms:median(trials.map(r=>r.ms)),trialMs:trials.map(r=>r.ms),minMs:Math.min(...trials.map(r=>r.ms)),maxMs:Math.max(...trials.map(r=>r.ms)),spreadPct:100*(Math.max(...trials.map(r=>r.ms))-Math.min(...trials.map(r=>r.ms)))/Math.max(1,median(trials.map(r=>r.ms))),result:trials[0].result};
        console.log('LEAN_RESULT '+JSON.stringify({id:s.id,mode,...rows[mode]}));
        fs.writeFileSync(path.join(root,'beam-sweep-result.json'),JSON.stringify(rows,null,2));
      }return;
    }
    if(process.env.BEAM_ABLATION){
      const flags=['forecast','branch','resources','memo','stop'];
      const modes=['fixed7600','fixed3800','joint-fixed3800+'+flags.join('+'),...flags.map(f=>'joint-fixed3800+'+flags.filter(x=>x!==f).join('+'))];
      const rows={};
      for(const mode of modes){const r=await run('',s,mode);rows[mode]=r;console.log('ABLATION '+JSON.stringify({id:s.id,mode,ms:r.ms,score:r.result.score,cost:r.result.cost,items:r.result.items}));fs.writeFileSync(path.join(root,'beam-sweep-result.json'),JSON.stringify(rows,null,2));}
      return;
    }
    if(process.env.BEAM_SINGLE){
      const mode=process.env.BEAM_SINGLE,rows=[];
      for(let i=0;i<3;i++){rows.push(await run('',s,mode));console.log('SINGLE_TRIAL '+JSON.stringify({id:s.id,mode,trial:i,ms:rows[i].ms,result:rows[i].result}));fs.writeFileSync(path.join(root,'beam-sweep-result.json'),JSON.stringify(rows,null,2));}
      for(const row of rows)assert.deepEqual(row.result,rows[0].result);
      console.log('BEAM_MODE '+JSON.stringify({id:s.id,mode,ms:median(rows.map(r=>r.ms)),result:rows[0].result}));return;
    }
    if(process.env.BEAM_DIAGNOSTIC){
      const mode=process.env.BEAM_DIAGNOSTIC;
      const refs=[];for(const m of ['factor-4','fixed7600','joint-fixed3800+forecast+branch+resources+memo+stop']){const r=await run('',s,m,[]);refs.push({mode:m,...r});}
      refs.sort((a,b)=>b.result.score-a.result.score);const reference=refs[0];
      console.log('REFERENCE_COMPARE '+JSON.stringify(refs.map(r=>({mode:r.mode,score:r.result.score,ms:r.ms,cost:r.result.cost}))));
      const keys=reference.trace.path.map(st=>st.key);
      console.log('WINNING_PATH '+JSON.stringify({id:s.id,score:reference.result.score,cost:reference.result.cost,items:reference.result.items,path:reference.trace.path}));
      const probe=await run('',s,mode,keys);
      const losses=probe.trace.stages.filter(st=>st.step<keys.length&&!st.targetRetained[st.step]).map(st=>({step:st.step,generated:st.targetGenerated[st.step],retained:st.retained,rank:st.ranks?.find(r=>r.key===keys[st.step])||null}));
      const result={id:s.id,mode,referenceMode:reference.mode,reference:reference.result,probe:probe.result,losses,trace:probe.trace};
      console.log('WINNER_TRACE '+JSON.stringify({id:s.id,mode,score:probe.result.score,cost:probe.result.cost,items:probe.result.items,losses}));
      fs.writeFileSync(path.join(root,'beam-sweep-result.json'),JSON.stringify(result,null,2));
      return;
    }
    const modes=['fixed7600','fixed3800','joint-fixed3800+memo','joint-fixed7600+memo','joint-fixed3800+forecast+branch+resources+memo+stop',...Array.from({length:7},(_,i)=>'factor-'+(i+1))];
    const trials=(s.id.startsWith('max')||s.id==='random-priest-1')?3:1;
    const results={};
    for(const mode of modes){
      const rows=[];
      for(let i=0;i<trials;i++)rows.push(await run('',s,mode));
      for(const row of rows)assert.deepEqual(row.result,rows[0].result,'nondeterministic result');
      results[mode]={ms:rows.map(x=>x.ms),medianMs:median(rows.map(x=>x.ms)),result:rows[0].result};
      console.log('BEAM_MODE '+JSON.stringify({id:s.id,mode,ms:results[mode].medianMs,result:rows[0].result}));
      fs.writeFileSync(path.join(root,'beam-sweep-result.json'),JSON.stringify(results,null,2));
    }
    const base=results.fixed7600;
    for(const width of ['fixed7600','fixed3800'])assert.deepEqual(results['joint-'+width+'+memo'].result,results[width].result,'memo changed '+width+' result');
    const canonical=r=>({cost:r.cost,items:r.items.map(x=>JSON.stringify(x)).sort(),life:r.life,ownedHpDelta:r.ownedHpDelta});
    const row={id:s.id,input:s,results:{}};
    for(const mode of modes){
      const r=results[mode],delta=r.result.score-base.result.score;
      const sameResult=JSON.stringify(r.result)===JSON.stringify(base.result);
      const sameBuild=JSON.stringify(canonical(r.result))===JSON.stringify(canonical(base.result));
      row.results[mode]={ms:r.ms,medianMs:r.medianMs,score:r.result.score,delta,scoreLoss:Math.max(0,-delta),sameResult,sameBuild,cost:r.result.cost,items:r.result.items};
      const st=report.summary[mode]??={cases:0,lower:0,higher:0,sameScore:0,exact:0,sameBuild:0,worstLoss:0,totalMs:0,baselineMs:0};
      st.cases++;if(delta< -1e-8)st.lower++;else if(delta>1e-8)st.higher++;else st.sameScore++;
      if(sameResult)st.exact++;if(sameBuild)st.sameBuild++;st.worstLoss=Math.max(st.worstLoss,-delta);st.totalMs+=r.medianMs;st.baselineMs+=base.medianMs;
    }
    if(s.id==='max-priest'||s.id==='max-priest-high-new'||s.id==='max-magic-warrior'||s.id==='random-priest-1'){
      // Separate diagnostic runs: no trace instrumentation in measured timings.
      const reference=await run('',s,'fixed7600',[]);
      assert.deepEqual(reference.result,base.result,'trace changed reference');
      const keys=reference.trace.path.map(st=>st.key);
      row.trace={reference:reference.trace.path,modes:{}};
      for(const mode of modes.filter(m=>!m.startsWith('joint-')||m.includes('+forecast+branch')||s.id==='max-magic-warrior')){
        const probe=await run('',s,mode,keys);
        assert.deepEqual(probe.result,results[mode].result,'trace changed result');
        row.trace.modes[mode]=probe.trace;
        const lost=probe.trace.stages.flatMap(st=>st.targetGenerated.flatMap((generated,i)=>generated&&!st.targetRetained[i]?[{step:st.step,pathIndex:i,generated:st.generated,retained:st.retained,rank:st.ranks?.find(r=>r.key===keys[i])||null}]:[]));
        console.log('BEAM_TRACE '+JSON.stringify({id:s.id,mode,firstDropped:lost[0]||null,referencePathLength:keys.length,referenceStageLosses:probe.trace.stages.filter(st=>st.step<keys.length&&!st.targetRetained[st.step]).map(st=>({step:st.step,generated:st.targetGenerated[st.step],retained:st.retained,rank:st.ranks?.find(r=>r.key===keys[st.step])||null})),score:probe.result.score,cost:probe.result.cost,items:probe.result.items}));
      }
    }
    for(const mode of modes)row.results[mode].remaining=s.exp.map((n,i)=>n-row.results[mode].cost[i]);
    report.cases.push(row);
    fs.writeFileSync(path.join(root,'beam-sweep-result.json'),JSON.stringify(report,null,2)+'\n');
    console.log('BEAM_CASE '+JSON.stringify({id:s.id,results:Object.fromEntries(modes.map(m=>[m,{ms:row.results[m].medianMs,score:row.results[m].score,delta:row.results[m].delta,exact:row.results[m].sameResult}]))}));
  }
  for(const st of Object.values(report.summary))st.changePct=Math.round((st.totalMs/st.baselineMs-1)*1000)/10;
  fs.writeFileSync(path.join(root,'beam-sweep-result.json'),JSON.stringify(report,null,2)+'\n');
  console.log('BEAM_SUMMARY '+JSON.stringify(report.summary));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
