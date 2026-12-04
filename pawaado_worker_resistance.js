/* PowerAd resistance-aware worker loader. Canonical resistance worker entry point. */
(() => {
  'use strict';

  const queued=[];
  self.onmessage=event=>queued.push(event);

  const replaceOnce=(source,needle,replacement,label)=>{
    const index=source.indexOf(needle);
    if(index<0) throw new Error(`耐性対応パッチの適用に失敗しました: ${label}`);
    return source.slice(0,index)+replacement+source.slice(index+needle.length);
  };

  (async()=>{
    const response=await fetch('./pawaado_worker.js?v=20261204-candidate-fast',{cache:'default'});
    if(!response.ok) throw new Error(`計算Workerの読み込みに失敗しました (${response.status})`);
    let source=await response.text();

    const resistanceEngine=`// --- resistance-aware scoring patch ---
let workerExtraResistances=[];
const RESISTANCE_RULES=D.resistanceRules||{};
const RESISTANCE_SCORE_RATES=RESISTANCE_RULES.scorePerPercent||{};
const RESISTANCE_ADDITIVE_TYPES=new Set(RESISTANCE_RULES.additiveTypes||[]);
const RESISTANCE_PAIR_SOURCES=RESISTANCE_RULES.pairSources||[];
const RESISTANCE_DIRECT_EFFECTS=RESISTANCE_RULES.directEffects||{};
const resistanceScoreCache=new Map();
const simpleResistanceDeltaCache=new Map();
const staticResistanceScoreCache=new Map();
let resistanceRelevantMaskCache=null;
// data.jsの査定から単独取得時の耐性部分だけを外し、実際の耐性増減分に差し替える。
// ◎は○取得後の追加分なので、静的査定からは追加分だけを差し引く。
const STATIC_RESISTANCE_EFFECTS=(()=>{
  const out={};
  const add=(name,type,value)=>{
    if(!name||!type||!Number.isFinite(Number(value))||Number(value)===0) return;
    (out[name]||(out[name]=[])).push([type,Number(value)]);
  };
  for(const pair of RESISTANCE_PAIR_SOURCES){
    const types=pair.types||[pair.type];
    for(const type of types){
      add(pair.lower,type,Number(pair.lowerValue||0));
      add(pair.upper,type,Number(pair.upperValue||0)-Number(pair.lowerValue||0));
    }
  }
  for(const [name,effects] of Object.entries(RESISTANCE_DIRECT_EFFECTS)){
    for(const [type,value] of effects||[]) add(name,type,value);
  }
  return out;
})();
function hasResistanceEffectName(name){
  return Object.prototype.hasOwnProperty.call(STATIC_RESISTANCE_EFFECTS,String(name||''));
}
function resistanceRelevantMask(){
  if(resistanceRelevantMaskCache!==null) return resistanceRelevantMaskCache;
  let mask=EMPTY_BITS;
  for(const name of Object.keys(STATIC_RESISTANCE_EFFECTS)){
    const index=specialNameIndex.get(name)??-1;
    if(index>=0) mask|=specialBit(index);
  }
  resistanceRelevantMaskCache=mask;
  return mask;
}
function normalizeExtraResistances(rows){
  const out=[];
  for(let i=0;i<(Array.isArray(rows)?rows.length:0);i++){
    const row=rows[i]||{};
    const type=String(row.type||'');
    const value=Number(row.value);
    if(!Object.prototype.hasOwnProperty.call(RESISTANCE_SCORE_RATES,type)||!Number.isFinite(value)||value===0) continue;
    out.push({name:String(row.name||('追加耐性'+(i+1))),type,value});
  }
  return out;
}
function ceilResistanceTenth(percent){
  if(!Number.isFinite(percent)) return 0;
  const scaled=percent*10;
  const nearest=Math.round(scaled);
  if(Math.abs(scaled-nearest)<1e-9) return nearest/10;
  return Math.ceil(scaled)/10;
}
function addResistanceSource(byType,type,sourceName,value){
  if(!Object.prototype.hasOwnProperty.call(RESISTANCE_SCORE_RATES,type)) return;
  if(!Number.isFinite(Number(value))||Number(value)===0) return;
  let sources=byType.get(type);
  if(!sources){sources=new Map();byType.set(type,sources);}
  const key=String(sourceName);
  sources.set(key,Number(sources.get(key)||0)+Number(value));
}
function resistanceSourcesForBits(bits,candidateBits=0n,candidateLevels={}){
  const byType=new Map();
  const activeBits=bits??EMPTY_BITS;

  // ジョブ固有の初期耐性もdata.jsを正本にする。
  for(const [type,value] of Object.entries(RESISTANCE_RULES.jobDefaults?.[job.value]||{})){
    addResistanceSource(byType,type,'job:'+job.value,value);
  }

  // 超特殊能力そのものの査定は加算せず、既に所持している耐性としてのみ使う。
  workerExtraResistances.forEach((row,index)=>{
    addResistanceSource(byType,row.type,'extra:'+String(row.name||index),row.value);
  });

  const included=new Set(workerExtraResistances.flatMap(row=>D.superResistances?.[row.name]?.includes||[]));
  for(const entry of workerSkillCandidates){
    if(!entry.def.resistance||Number(candidateLevels?.[entry.id]||0)!==entry.level||
      ((candidateBits||0n)&(1n<<BigInt(entry.id)))===0n)continue;
    const def=D.superResistances?.[entry.name];
    const values=def?.levels||[];
    for(const type of def?.types||[]){
      addResistanceSource(byType,type,'candidate:'+entry.name,def?.levelsByType?.[type]?.[entry.level-1]??values[entry.level-1]??0);
    }
    for(const [type,value] of Object.entries(entry.def.levels[entry.level-1].effect||{})){
      if(!(def?.types||[]).includes(type))
        addResistanceSource(byType,type,'candidate:'+entry.name,value);
    }
    for(const name of def?.includes||[])included.add(name);
  }
  for(const pair of RESISTANCE_PAIR_SOURCES){
    if(included.has(pair.upper)) continue;
    const lowerIndex=specialNameIndex.get(pair.lower)??-1;
    const upperIndex=specialNameIndex.get(pair.upper)??-1;
    const upper=upperIndex>=0&&mixedIsAcquired(upperIndex,activeBits);
    const lower=lowerIndex>=0&&mixedIsAcquired(lowerIndex,activeBits);
    if(!upper&&!lower) continue;
    const value=upper?pair.upperValue:pair.lowerValue;
    const types=pair.types||[pair.type];
    for(const type of types) addResistanceSource(byType,type,'special:'+pair.source,value);
  }

  for(const [name,effects] of Object.entries(RESISTANCE_DIRECT_EFFECTS)){
    if(included.has(name)) continue;
    const index=specialNameIndex.get(name)??-1;
    if(index<0||!mixedIsAcquired(index,activeBits)) continue;
    for(const [type,value] of effects) addResistanceSource(byType,type,'special:'+name,value);
  }
  return byType;
}
function aggregateResistancePercent(type,sources){
  if(RESISTANCE_ADDITIVE_TYPES.has(type)){
    let total=0;
    for(const value of sources.values()) total+=Number(value);
    return total;
  }
  let remaining=1;
  for(const value of sources.values()) remaining*=1-Number(value)/100;
  return (1-remaining)*100;
}
let hasResistanceCandidates=false;
function resistanceScoreForBits(bits,candidateBits=0n,candidateLevels={}){
  // 候補技の取得Lvが変化したときも耐性圧縮を再計算する。
  const relevant=(bits??EMPTY_BITS)&resistanceRelevantMask();
  // With no acquired candidate skill, no candidate levels can affect the resistance.
  const cacheKey=!hasResistanceCandidates?relevant:
    relevant.toString(36)+':'+(candidateBits||0n).toString(36)+':'+
    Object.entries(candidateLevels).map(([k,v])=>k+'-'+v).join('.');
  const cached=resistanceScoreCache.get(cacheKey);
  if(cached!==undefined)return cached;
  let total=0;
  const byType=resistanceSourcesForBits(relevant,candidateBits,candidateLevels);
  for(const [type,sources] of byType){
    const rawPercent=aggregateResistancePercent(type,sources);
    const displayed=ceilResistanceTenth(rawPercent);
    total+=displayed*Number(RESISTANCE_SCORE_RATES[type]||0);
  }
  resistanceScoreCache.set(cacheKey,total);
  return total;
}
function staticResistanceScoreForItems(items,relevantBits=null){
  const cacheKey=relevantBits===null
    ? (specialItemsBits(items||[])&resistanceRelevantMask())
    : relevantBits;
  const cached=staticResistanceScoreCache.get(cacheKey);
  if(cached!==undefined) return cached;
  let total=0;
  for(const item of items||[]){
    if(item?.type!=='special') continue;
    const name=String(D.special?.[Number(item.idx)]?.[1]||item.name||'');
    for(const [type,value] of STATIC_RESISTANCE_EFFECTS[name]||[]){
      total+=Number(value)*Number(RESISTANCE_SCORE_RATES[type]||0);
    }
  }
  staticResistanceScoreCache.set(cacheKey,total);
  return total;
}
function simpleResistanceContext(active){
  const bits=active&resistanceRelevantMask();
  let ctx=simpleResistanceDeltaCache.get(bits);
  if(ctx===undefined){
    // Bounded cache; eviction can only require recomputation, never alter scores.
    if(simpleResistanceDeltaCache.size>=4096)simpleResistanceDeltaCache.clear();
    ctx={bits,base:undefined,deltas:new Map(),actions:new WeakMap()};
    simpleResistanceDeltaCache.set(bits,ctx);
  }
  return ctx;
}
function simpleResistanceDelta(ctx,opBits){
  let delta=ctx.deltas.get(opBits);
  if(delta===undefined){
    if(ctx.base===undefined)ctx.base=resistanceScoreForBits(ctx.bits);
    delta=resistanceScoreForBits(ctx.bits|opBits)-ctx.base;
    ctx.deltas.set(opBits,delta);
  }
  return delta;
}
function dynamicSpecialGainForBits(beforeBits,opBits,items,staticScore,candidateBits=0n,candidateLevels={}){
  const relevantMask=resistanceRelevantMask();
  const opRelevant=(opBits??EMPTY_BITS)&relevantMask;
  // 耐性影響能力を含まない候補は従来査定をそのまま返す。
  if(opRelevant===EMPTY_BITS) return Number(staticScore||0);
  const nonResistance=Number(staticScore||0)-staticResistanceScoreForItems(items,opRelevant);
  const before=resistanceScoreForBits(beforeBits??EMPTY_BITS,candidateBits,candidateLevels);
  const after=resistanceScoreForBits((beforeBits??EMPTY_BITS)|opRelevant,candidateBits,candidateLevels);
  return nonResistance+(after-before);
}
function dynamicCandidateSkillGain(beforeBits,candidateBits,requiredBits,entry,items,candidateLevels={}){
  const nextBit=1n<<BigInt(entry.id);
  const before=resistanceScoreForBits(beforeBits||0n,candidateBits||0n,candidateLevels);
  const previousLevel=Number(candidateLevels[entry.id]||0);
  const afterLevels={...candidateLevels,[entry.id]:entry.level};
  const after=resistanceScoreForBits((beforeBits||0n)|(requiredBits||0n),(candidateBits||0n)|nextBit,afterLevels);
  let nominal=0;
  const oldEffect=entry.def.levels[previousLevel-1]?.effect||{};
  const newEffect=entry.def.levels[entry.level-1]?.effect||{};
  for(const type of new Set([...Object.keys(newEffect),...Object.keys(oldEffect)])){
    nominal+=(Number(newEffect[type]||0)-Number(oldEffect[type]||0))*Number(RESISTANCE_SCORE_RATES[type]||0);
  }
  return (after-before)-nominal-staticResistanceScoreForItems(items);
}
// --- end resistance-aware scoring patch ---`;

    source=replaceOnce(
      source,
      `const specialItemCache=new Map();\n`,
      `const specialItemCache=new Map();\n\n${resistanceEngine}\n`,
      'insert resistance engine v2'
    );

    source=replaceOnce(
      source,
      `  if(score<=0){\n`,
      `  if(score<=0 && !hasResistanceEffectName(String(s[1]))){\n`,
      'allow dynamic resistance candidates'
    );

    source=replaceOnce(
      source,
`    t.requiredMask=t.mode===2?t.lowerBit:EMPTY_BITS;`,
`    t.requiredMask=t.mode===2?t.lowerBit:EMPTY_BITS;
    t.resistanceBits=(op.bits??specialItemsBits(op.items))&resistanceRelevantMask();
    if(t.resistanceBits!==EMPTY_BITS)t.nominalResistance=staticResistanceScoreForItems(op.items,t.resistanceBits);`,
      'precompute resistance metadata'
    );
    source=replaceOnce(
      source,
`  const active=st.bits??EMPTY_BITS;
  const r0=exp[0]-st.cost[0]`,
`  const active=st.bits??EMPTY_BITS;
  let simpleCtx=null;
  const r0=exp[0]-st.cost[0]`,
      'resistance context per state'
    );
    source=replaceOnce(
      source,
`    out.push(op0);`,
`    if(t.resistanceBits===EMPTY_BITS){
      if(op0.gain>0)out.push(op0);
      continue;
    }
    if(!hasResistanceCandidates){
      if(simpleCtx===null)simpleCtx=simpleResistanceContext(active);
      let resolved=simpleCtx.actions.get(op0);
      if(resolved===undefined){
        const gain=(Number(op0.score||0)-t.nominalResistance)+simpleResistanceDelta(simpleCtx,t.resistanceBits);
        resolved=gain<=0?null:gain===op0.gain?op0:{...op0,gain,score:gain,efficiency:gain/Math.max(1,op0.costSum)};
        simpleCtx.actions.set(op0,resolved);
      }
      if(resolved!==null)out.push(resolved);
      continue;
    }
    const gain=dynamicSpecialGainForBits(active,opBits,op0.items,Number(op0.score||0),st.candidateBits||0n,st.candidateLevels||{});
    if(gain<=0)continue;
    out.push(gain===op0.gain?op0:{...op0,gain,score:gain,efficiency:gain/Math.max(1,op0.costSum)});`,
      'dynamic special gain v2'
    );


    source=replaceOnce(
      source,
`  if(configChanged){
`,
`  if(configChanged){
    workerExtraResistances=normalizeExtraResistances(payload.extraResistances||[]);
    resistanceScoreCache.clear();
    simpleResistanceDeltaCache.clear();
`,
      'worker payload resistance input'
    );

    source=replaceOnce(source,`    workerSkillCandidates=normalizeSkillCandidates(candidateRows,skillRules.filter(rule=>rule.mode==='forbidden'));`,`    workerSkillCandidates=normalizeSkillCandidates(candidateRows,skillRules.filter(rule=>rule.mode==='forbidden'));
    hasResistanceCandidates=workerSkillCandidates.some(entry=>!!entry.def.resistance);`,'detect actual resistance candidates');
    (0,eval)(source+'\n//# sourceURL=pawaado_worker.resistance-v2-patched.js');
    const handler=self.onmessage;
    for(const event of queued.splice(0)){
      if(typeof handler==='function') await handler.call(self,event);
    }
  })().catch(error=>{
    self.postMessage({
      type:'error',
      name:error?.name||'ResistancePatchError',
      message:error?.message||String(error)
    });
  });
})();
