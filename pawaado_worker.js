/* PowerAd calculation Web Worker
 * Worker-only runtime. UI/rendering and legacy optimizer code intentionally live outside this file.
 */
self.window=self;
importScripts('./data.js?v=20261204-single-parallel2', './skill_master.js?v=20261204-single-parallel2');

const D=window.PAWAADO_DATA;
const ACADEMY_MASTER=D.academyMaster||{academies:[]};
const BOOTRAIN_MASTER=(ACADEMY_MASTER.academies||[]).find(a=>a.name==='ブートレインアカデミー')||null;
let DUAL_MASTER=BOOTRAIN_MASTER?.dualAttack||null;
let DUAL_SKILL_INDEX=DUAL_MASTER?D.special.findIndex(s=>String(s[1])===String(DUAL_MASTER.skillName)):-1;
let workerDualEnabled=false;
let workerDualLevel=Number(DUAL_MASTER?.initialLevel||1);
let workerDualHint=0;
let workerSelectedSupers=[];
let workerSkillCandidates=[];
let workerRequiredSkillLevels=[];
let workerCandidateAttribute='';
const workerSkillMaster=new Map((D.skillRankings?.skills||[]).map(x=>[x.name,x]));
function workerCandidateCost(def,level,hint){
  const values=[0,0,0,0,0];
  for(const row of def.levels.slice(0,level)){
    const parts=D.skillCandidateLevelCost?.(def,row.lv,hint);
    if(!parts)return null;
    for(let i=0;i<5;i++)values[i]+=parts[i];
  }
  return values;
}
function normalizeSkillCandidates(rows,forbiddenRules=[]){
  const out=[],seen=new Set(),forbiddenMinimum=new Map();
  for(const rule of forbiddenRules){
    const name=String(rule?.name||''),level=Number(rule?.level);
    if(name&&Number.isInteger(level)&&level>=1)
      forbiddenMinimum.set(name,Math.min(forbiddenMinimum.get(name)??Infinity,level));
  }
  for(const item of Array.isArray(rows)?rows:[]){
    const name=String(item?.name||''),minimum=Number(item?.minLevel??item?.level),hint=Number(item?.hint);
    const def=workerSkillMaster.get(name);
    if(!def||seen.has(name)||!D.skillJobEligible(def,job.value)||
      (def.attribute&&def.attribute!==workerCandidateAttribute.replace(/属性$/,'')))continue;
    const max=def.levels.length;
    if(!Number.isInteger(minimum)||minimum<1||minimum>max||
      !Number.isInteger(hint)||hint<0||hint>5)continue;
    const id=seen.size;
    let found=false;
    for(let level=minimum;level<=max&&level<(forbiddenMinimum.get(name)??Infinity);level++){
      const cost=workerCandidateCost(def,level,hint);
      if(!cost)continue;
      const scores=D.skillJobScore(def,def.levels[level-1],job.value);
      if(!Array.isArray(scores)||(!def.hp&&(!Number.isFinite(Number(scores[1]))||scores[1]===null)))continue;
      const required={};
      for(const lv of def.levels.slice(0,level)){
        for(const match of String(lv.condition||'').matchAll(/(生命力|パワー|魔力|器用さ|耐久力|精神力)\s*(\d+)/g)){
          required[match[1]]=Math.max(required[match[1]]||0,Number(match[2]));
        }
      }
      out.push({name,level,minLevel:minimum,hint,cost,required,score:scores[1]===null?0:Number(scores[1]),id,def});
      found=true;
    }
    if(found)seen.add(name);
  }
  return out;
}
function workerCandidateAction(st,entry,exp){
  const bit=1n<<BigInt(entry.id);
  const currentLevel=Number(st.candidateLevels?.[entry.id]||0);
  if(currentLevel>=entry.level)return null;
  // 必殺技・アクションスキルはそれぞれ1種類だけ取得可能。
  // 同名スキルの上位Lv.への強化は同じ枠なので許可する。
  const category=entry.def.category;
  if((category==='必殺技'||category==='アクションスキル') &&
     st.candidateCategoryOwners?.[category]!==undefined &&
     st.candidateCategoryOwners[category]!==entry.id)return null;
  const priorCost=currentLevel?workerCandidateCost(entry.def,currentLevel,entry.hint):[0,0,0,0,0];
  if(!priorCost)return null;
  let costs=entry.cost.map((v,i)=>v-priorCost[i]);
  const priorScore=currentLevel?D.skillJobScore(entry.def,entry.def.levels[currentLevel-1],job.value)?.[1]:0;
  let gain=entry.score-Number(priorScore||0);
  const items=[],requiredLevels={};
  const jobLimits=limits();
  for(const [name,target] of Object.entries(entry.required)){
    const index=basicNames.indexOf(name),current=Number(st.levels[index]);
    if(target>Number(jobLimits[name]))return null;
    if(target<=current)continue;
    if(workerBasicRules[name]&&['exact','below'].includes(workerBasicRules[name].mode)&&target>workerBasicRules[name].value)return null;
    const op=mixedBasicOption(name,current,target);
    if(!op)return null;
    costs=addCost(costs,op.cost);gain+=Number(op.score||0);
    if(name==='生命力'){
      const oldHp=currentHpForLife(current),newHp=currentHpForLife(target);
      gain+=mixedHpDeltaForBits(st.bits??EMPTY_BITS,oldHp,newHp)+selectedSuperHpDelta(oldHp,newHp)+workerCandidateHpDelta(st.candidateBits,oldHp,newHp,st.candidateLevels);
    }
    items.push(...op.items);requiredLevels[name]=target;
  }
  let requiredBits=0n,extraScore=0;
  const deps=D.superPrerequisites?.[entry.name]||D.superResistances?.[entry.name]?.includes||[];
  for(const name of deps){
    const index=specialNameIndex.get(String(name));
    if(index===undefined||mixedIsAcquired(index,(st.bits??0n)|requiredBits))continue;
    const op=itemForSpecialIndex(index,currentHpForLife(st.levels[0]),false);
    if(!op)return null;
    requiredBits|=op.bits;
    costs=addCost(costs,op.cost);extraScore+=Number(op.score||0);
    items.push(...op.items);
  }
  if((requiredBits&workerExcludedSpecialBits)!==0n||(requiredBits&conflictBitsFor(st.bits??0n))!==0n)return null;
  gain+=extraScore;
  if(typeof dynamicCandidateSkillGain==='function')
    gain+=dynamicCandidateSkillGain(st.bits||0n,st.candidateBits||0n,requiredBits,entry,items,st.candidateLevels||{});
  const lifeAfter=requiredLevels['生命力']||st.levels[0];
  if(entry.def.hp){
    const rate=selectedSuperHpRate({name:entry.name,level:entry.level});
    const priorRate=currentLevel?selectedSuperHpRate({name:entry.name,level:currentLevel}):0;
    if(rate!==priorRate)gain+=D.skillJobScore(entry.def,entry.def.levels[entry.level-1],job.value)?.[1]===null
      ? currentHpForLife(lifeAfter)*(rate-priorRate)
      : (currentHpForLife(lifeAfter)-currentHpForLife(90))*(rate-priorRate);
  }
  if(!leq(addCost(st.cost,costs),exp))return null;
  items.push({type:'candidate',name:entry.name,level:entry.level,hint:entry.hint});
  const cs=costSum(costs);
  return {kind:'candidate',name:entry.name,cost:costs,costSum:cs,gain,score:gain,
    efficiency:gain/Math.max(1,cs),bits:requiredBits,candidateBit:bit,
    candidateEntryId:entry.id,candidateLevel:entry.level,candidateCategory:entry.def.category,
    requiredLevels,items};
}
function workerCandidateHpDelta(candidateBits,oldHp,newHp,candidateLevels={}){
  if(oldHp===newHp)return 0;
  let value=0;
  for(const entry of workerSkillCandidates){
    if(!entry.def.hp||Number(candidateLevels?.[entry.id]||0)!==entry.level||
      ((candidateBits||0n)&(1n<<BigInt(entry.id)))===0n)continue;
    value+=(newHp-oldHp)*selectedSuperHpRate({name:entry.name,level:entry.level});
  }
  return value;
}
function workerCandidateActions(st,exp){
  const out=[];
  for(const entry of workerSkillCandidates){
    const op=workerCandidateAction(st,entry,exp);
    if(op)out.push(op);
  }
  return out;
}

const basicNames=['生命力','パワー','魔力','器用さ','耐久力','精神力'];
const mutualGroups=[
  ['生存本能','闘争本能'],
  ['柔軟な体','頑丈な体'],
  ['無心の構え','護身の構え'],
  ['力学の理解','魔法の理解']
];

const academy={value:''};
const job={value:''};
const basicValues={}; basicNames.forEach(n=>basicValues[n]=1);
const basicOwned={}; basicNames.forEach(n=>basicOwned[n]=false);
const basicHints={}; basicNames.forEach(n=>basicHints[n]=0);
const specialState=new Map();
const specialNameIndex=new Map();
const specialReqIndex=new Map();
D.special.forEach((s,i)=>{
  specialNameIndex.set(String(s[1]),i);
  if(s[2]) specialReqIndex.set(String(s[2]),i);
});

const EMPTY_ITEMS=[];
const EMPTY_BITS=0n;
const specialBitCache=[];
const bitsKeyCache=new Map([[EMPTY_BITS,'0']]);
const mutualMaskByIndex=[];

const SPECIAL_DISCOUNT=[0,.5,.6,.7,.8,.9];
const hpByLifeCache=new Map();
const rangeRowCache=new WeakMap();
const valueRowCache=new WeakMap();
const specialItemCache=new Map();
let workerExcludedSpecialBits=EMPTY_BITS;
let workerRequiredSpecialIndices=[];
let workerDualRequiredLevel=0;
let workerDualForbiddenLevel=0;
let workerBasicRules={};

const MIXED_BRANCH_NORMAL=7;
const MIXED_MAX_STEPS=90;
let mixedBasicOptionCache=new Map();
const mixedBasicActionTemplates=Array.from({length:6},()=>new Map());
let mixedHpDeltaCache=new Map();
let mixedSpecialTemplateCache=new Map();
let mixedHpSpecialTemplateCache=new Map();
let mixedLimitsCache=null;
let mixedHpDependentMetaCache=null;

function specialBit(i){
  if(specialBitCache[i]===undefined) specialBitCache[i]=(1n<<BigInt(i));
  return specialBitCache[i];
}

function specialItemsBits(items){
  let bits=EMPTY_BITS;
  if(!items||!items.length) return bits;
  for(const it of items){
    if(it && it.type==='special' && Number.isFinite(Number(it.idx))){
      bits |= specialBit(Number(it.idx));
    }
  }
  return bits;
}

function bitsKey(bits){
  const value=bits||EMPTY_BITS;
  const cached=bitsKeyCache.get(value);
  if(cached!==undefined) return cached;

  const converted=value.toString(36);
  bitsKeyCache.set(value,converted);
  return converted;
}

function initSpecialBitMeta(){
  mutualGroups.forEach(g=>{
    let mask=EMPTY_BITS;
    g.forEach(n=>{
      const i=specialNameIndex.get(String(n)) ?? -1;
      if(i>=0) mask|=specialBit(i);
    });
    g.forEach(n=>{
      const i=specialNameIndex.get(String(n)) ?? -1;
      if(i>=0) mutualMaskByIndex[i]=mask & ~specialBit(i);
    });
  });
}
initSpecialBitMeta();

function conflictBitsFor(bits){
  let mask=EMPTY_BITS;
  for(let i=0;i<D.special.length;i++){
    const bit=specialBit(i);
    if((bits & bit)!==EMPTY_BITS) mask |= (mutualMaskByIndex[i]||EMPTY_BITS);
  }
  return mask;
}

function academyRows(){return D.academies.filter(r=>r[0]===academy.value && r[1]===job.value)}

function limits(){const r=academyRows()[0]; const m={}; basicNames.forEach((n,i)=>m[n]=r?Number(r[i+2]):null); return m;}

function getSpecialState(i){
  const k=String(i);
  let st=specialState.get(k);
  if(st===undefined){
    st={hint:0,own:0};
    specialState.set(k,st);
  }
  return st;
}

function isUpperSpecial(i){return String(D.special[i][1]).endsWith('◎');}

function lowerIndex(i){const req=D.special[i]?.[2]; if(!req)return -1; return specialNameIndex.get(String(req)) ?? -1;}

function upperIndex(i){const name=D.special[i]?.[1]; return specialReqIndex.get(String(name)) ?? -1;}

function specialOwned(i){return getSpecialState(i).own===1;}

function specialHint(i){return Number(getSpecialState(i).hint||0);}

function jobScoreIndex(){if(['剣士','弓使い','重戦士','双剣士'].includes(job.value)) return 8; if(['魔闘士','魔法使い','オーブストライカー'].includes(job.value)) return 9; return 10;}

function fixedAddIndex(){if(['剣士','弓使い','重戦士','双剣士'].includes(job.value)) return 12; if(['魔闘士','魔法使い','オーブストライカー'].includes(job.value)) return 13; return 14;}

function skillScore(s,hp){const rate=Number(s[11]||0); if(rate){const fixed=Number(s[fixedAddIndex()]||0); return fixed+hp*rate;} const v=s[jobScoreIndex()]; if(v==='HP依存') return 0; return Number(v||0);}

function initialLifeValue(){
  return Number(basicValues['生命力']||1);
}

function normalizeSelectedSupers(rows){
  const out=[];
  const seen=new Set();
  for(const row of Array.isArray(rows)?rows:[]){
    const name=String(row?.name||'');
    const level=Number(row?.level||0);
    if(!name||seen.has(name))continue;
    const def=D.superResistances?.[name]||D.superScoreRules?.[name];
    if(!def)continue;
    const maxLevel=Array.isArray(def.levels)?def.levels.length:(Array.isArray(def.hpRates)?def.hpRates.length:2);
    if(!Number.isInteger(level)||level<1||level>maxLevel)continue;
    if(!D.superJobEligible(def,job.value))continue;
    seen.add(name);
    out.push({name,level});
  }
  return out;
}

function selectedSuperHpRate(entry){
  const rates=D.superScoreRules?.[entry?.name]?.hpRates;
  const rate=Number(Array.isArray(rates)?rates[Number(entry?.level)-1]:0);
  return Number.isFinite(rate)?rate:0;
}

function selectedSuperHpDelta(oldHp,newHp){
  if(oldHp===newHp)return 0;
  let delta=0;
  for(const entry of workerSelectedSupers){
    const rate=selectedSuperHpRate(entry);
    if(rate)delta+=(Number(newHp)-Number(oldHp))*rate;
  }
  return delta;
}

function ownedHpDependentBreakdown(life){
  const baseHp=currentHpForLife(initialLifeValue());
  const finalHp=currentHpForLife(life);
  const rows=[];
  let total=0;

  for(let i=0;i<D.special.length;i++){
    if(!specialOwned(i)) continue;
    const skill=D.special[i];
    const rate=Number(skill?.[11]||0);
    if(!rate) continue;

    const before=skillScore(skill,baseHp);
    const after=skillScore(skill,finalHp);
    const delta=after-before;
    if(delta===0) continue;

    rows.push({
      name:String(skill[1]),
      before,
      after,
      delta
    });
    total=total+delta;
  }

  for(const entry of workerSelectedSupers){
    const rate=selectedSuperHpRate(entry);
    if(!rate)continue;
    const before=baseHp*rate;
    const after=finalHp*rate;
    const delta=after-before;
    if(delta===0)continue;
    rows.push({name:`${entry.name} Lv.${entry.level}`,before,after,delta});
    total+=delta;
  }

  return {baseHp,finalHp,total,rows};
}

function costAfter(cost,hint,basic=false){const disc=basic?hint*0.02:(SPECIAL_DISCOUNT[hint]||0); return Math.floor(cost*(1-disc));}

function currentHpForLife(life){
  const key=Number(life)||0;
  const cached=hpByLifeCache.get(key);
  if(cached!==undefined) return cached;
  let hp=50;
  for(const r of D.hp){if(key>=Number(r[0])) hp=Number(r[1]);}
  hpByLifeCache.set(key,hp);
  return hp;
}

function parseRange(r){const m=String(r).match(/(\d+)→(\d+)/); return m?{a:Number(m[1]),b:Number(m[2])}:null;}

function tableFor(name){
  if(name==='生命力') return {cost:D.life,score:D.life};
  if(name==='パワー') return {cost:D.powerCost,score:['剣士','弓使い','重戦士','双剣士'].includes(job.value)?D.powerPhysicalScore:D.powerMagicScore};
  if(name==='魔力') return {cost:D.magicCost,score:['魔闘士','魔法使い','僧侶','オーブストライカー'].includes(job.value)?D.magicMagicScore:D.magicPhysicalScore};
  if(name==='器用さ') return {cost:D.dexCost,score:D.dexScore};
  if(name==='耐久力') return {cost:D.staminaCost,score:D.staminaScore};
  if(name==='精神力') return {cost:D.mentalCost,score:D.mentalScore};
}

function addCost(a,b){return [a[0]+b[0],a[1]+b[1],a[2]+b[2],a[3]+b[3],a[4]+b[4]];}

function leq(a,b){return a[0]<=b[0]&&a[1]<=b[1]&&a[2]<=b[2]&&a[3]<=b[3]&&a[4]<=b[4];}

function key5(c0,c1,c2,c3,c4){
  // 1501進数の圧縮キーは各桁が0〜1500のときだけ一意。
  // 訓練後の付与予定経験点を足すと使用経験点が1500を超えることがあるため、
  // その場合は区切り付き文字列に退避して状態衝突を防ぐ。
  if(c0>1500||c1>1500||c2>1500||c3>1500||c4>1500) return 'x:'+c0+','+c1+','+c2+','+c3+','+c4;
  return String(((((c0*1501+c1)*1501+c2)*1501+c3)*1501+c4));
}

function key(c){return key5(c[0],c[1],c[2],c[3],c[4]);}

function costSum(c){return c[0]+c[1]+c[2]+c[3]+c[4];}

function itemLenOf(st){return st?.itemLen ?? (st?.items?.length || 0);}

function restoreItems(st){
  if(!st) return [];
  if(st.items) return st.items;

  const chunks=[];
  let cur=st;
  while(cur){
    if(cur.choice&&cur.choice.length) chunks.push(cur.choice);
    cur=cur.prev;
  }

  const out=[];
  for(let i=chunks.length-1;i>=0;i--){
    out.push(...chunks[i]);
  }
  st.items=out;
  return out;
}

function better(a,b){return !b || a.score>b.score || (a.score===b.score && itemLenOf(a)<itemLenOf(b));}

function rowsForTable(table){
  const cachedRows=rangeRowCache.get(table);
  if(cachedRows!==undefined) return cachedRows;
  const rows=[];
  for(let i=0;i<table.length;i++){
    const range=parseRange(table[i][0]);
    if(range) rows.push({row:table[i],range});
  }
  rangeRowCache.set(table,rows);
  return rows;
}

function rowForValue(table,value){
  let cache=valueRowCache.get(table);
  if(!cache){cache=new Map();valueRowCache.set(table,cache);}
  const cachedRow=cache.get(value);
  if(cachedRow!==undefined) return cachedRow;
  const rows=rowsForTable(table);
  for(let i=0;i<rows.length;i++){
    const x=rows[i];
    if(value>=x.range.a && value<x.range.b){cache.set(value,x.row);return x.row;}
  }
  cache.set(value,null);
  return null;
}

function basicCostVector(name,costRow,hint){
  const offset=name==='生命力'?3:1;
  const n0=Number(costRow[offset]);
  const n1=Number(costRow[offset+1]);
  const n2=Number(costRow[offset+2]);
  const n3=Number(costRow[offset+3]);
  const n4=Number(costRow[offset+4]);
  if(!Number.isFinite(n0)||!Number.isFinite(n1)||!Number.isFinite(n2)||!Number.isFinite(n3)||!Number.isFinite(n4)) return null;
  return [
    costAfter(n0,hint,true),costAfter(n1,hint,true),costAfter(n2,hint,true),
    costAfter(n3,hint,true),costAfter(n4,hint,true)
  ];
}

function basicMilestoneTargets(current,max){
  const targets=[];
  const nextTen=Math.ceil((current+1)/10)*10;

  // 基本は次の10刻み。
  if(Number.isFinite(nextTen) && nextTen<=max) targets.push(nextTen);

  // 最大95の能力は95も節目。
  if(max===95 && current<95) targets.push(95);

  // 最大100以上の能力は100までを節目として扱う。
  // 魔力110→116など100超の区間は査定が一定のため、途中の値を節目に含めない。
  if(max>=100 && current<100) targets.push(100);

  return [...new Set(targets)]
    .filter(v=>v>current && v<=max && v<=100)
    .sort((a,b)=>a-b);
}

function clearCalcCaches(){
  specialItemCache.clear();
  // HP依存の下位能力の取得状態は設定ごとに変わるため、経験点計算のキャッシュも破棄する。
  mixedHpDeltaCache.clear();
}

function itemForSpecialIndex(i,hp,includeLower=false){
  const s=D.special[i]; if(!s) return null;
  const cacheKey=[i,hp,includeLower?1:0,specialHint(i),specialOwned(i)?1:0].join('|');
  const cachedItem=specialItemCache.get(cacheKey);
  if(cachedItem!==undefined) return cachedItem;

  const score=skillScore(s,hp);
  if(score<=0){
    specialItemCache.set(cacheKey,null);
    return null;
  }

  const hint=specialHint(i);
  const rawCosts=[s[3],s[4],s[5],s[6],s[7]].map(c=>Number(c||0));
  const costs=rawCosts.map(c=>costAfter(c,hint,false));


  let totalCost=costs.slice();
  let totalScore=score;
  let items=[{type:'special',idx:i,name:s[1]}];

  if(includeLower){
    const li=lowerIndex(i);
    if(li>=0 && !specialOwned(li)){
      const lower=itemForSpecialIndex(li,hp,false);
      if(lower){
        totalCost=addCost(totalCost,lower.cost);
        totalScore+=lower.score;
        items=lower.items.concat(items);
      }
    }
  }

  const bits=specialItemsBits(items);
  const result={type:'choice',cost:totalCost,score:totalScore,items,itemLen:items.length,bits,conflictBits:conflictBitsFor(bits),idx:i,name:s[1]};
  specialItemCache.set(cacheKey,result);
  return result;
}

function specialOptionIsHpDependent(op){
  return !!op?.items?.some(it=>
    it?.type==='special' && Number(D.special[Number(it.idx)]?.[11]||0)!==0
  );
}

function clearMixedSearchCaches(){
  mixedBasicOptionCache.clear();
  for(const cache of mixedBasicActionTemplates)cache.clear();
  mixedHpDeltaCache.clear();
  mixedSpecialTemplateCache.clear();
  mixedHpSpecialTemplateCache.clear();
  mixedLimitsCache=null;
}

function mixedLimits(){
  if(mixedLimitsCache===null){
    mixedLimitsCache=limits();
    for(const name of basicNames){
      const rule=workerBasicRules[name];
      if(rule&&(rule.mode==='exact'||rule.mode==='below')){
        mixedLimitsCache[name]=Math.min(Number(mixedLimitsCache[name]),rule.value);
      }
    }
  }
  return mixedLimitsCache;
}

function mixedInitialLevels(){
  const lim=mixedLimits();
  return basicNames.map(name=>{
    const cur=Number(basicValues[name]||1);
    // 取得済みの現在値は条件で制限した上限ではなく、ジョブ本来の上限。
    const actualLimits=limits();
    return basicOwned[name] && actualLimits[name]!=null ? Number(actualLimits[name]) : cur;
  });
}

function mixedLevelsKey(levels){
  // Six byte-sized unsigned integers fit exactly in a 48-bit Number.
  // A colon distinguishes fallback from every packed base-36 integer.
  if(levels.length!==6)return 'x:'+levels.map(v=>Number(v).toString(36)).join('.');
  let packed=0;
  for(let i=0;i<6;i++){
    const v=Number(levels[i]);
    if(!Number.isInteger(v)||v<0||v>255)return 'x:'+levels.map(v=>Number(v).toString(36)).join('.');
    packed=packed*256+v;
  }
  return packed.toString(36);
}

function mixedStateKey(st){
  if(st._mixedStateKey!==undefined&&st._mixedStateKey!==null) return st._mixedStateKey;
  const candidateKey=workerSkillCandidates.length?'|c'+(st.candidateBits||0n).toString(36)+'|v'+Object.entries(st.candidateLevels||{}).map(([k,v])=>k+':'+v).join('.'):'|c0|v';
  const value=key(st.cost)+'|'+mixedLevelsKey(st.levels)+'|'+bitsKey(st.bits??EMPTY_BITS)+'|d'+(st.dualLevel==null?'':Number(st.dualLevel).toString(36))+candidateKey;
  st._mixedStateKey=value;
  return value;
}

function mixedIsAcquired(i,bits){
  return specialOwned(i) || (((bits??EMPTY_BITS)&specialBit(i))!==EMPTY_BITS);
}

function mixedBasicOption(name,from,to){
  if(to<=from) return null;
  const hint=Number(basicHints[name]||0);
  const cacheKey=`${job.value}|${name}|${from}|${to}|${hint}`;
  if(mixedBasicOptionCache.has(cacheKey)) return mixedBasicOptionCache.get(cacheKey);
  const t=tableFor(name);
  let c=[0,0,0,0,0],score=0,v=from;
  while(v<to){
    const costRow=rowForValue(t.cost,v);
    const scoreRow=rowForValue(t.score,v);
    if(!costRow||!scoreRow) return null;
    const step=basicCostVector(name,costRow,hint);
    if(!step) return null;
    c=addCost(c,step);
    score+=Number(scoreRow[2]||0);
    v++;
  }
  const cs=costSum(c);
  const result={
    kind:'basic',
    name,
    from,
    to,
    cost:c,
    costSum:cs,
    score,
    efficiency:score/Math.max(1,cs),
    items:[{type:'basic',name,from,to,idx:basicNames.indexOf(name)}]
  };
  mixedBasicOptionCache.set(cacheKey,result);
  return result;
}

function mixedHpDependentMeta(){
  if(mixedHpDependentMetaCache) return mixedHpDependentMetaCache;
  const indices=[];
  let mask=EMPTY_BITS;
  for(let i=0;i<D.special.length;i++){
    if(!Number(D.special[i]?.[11]||0)) continue;
    indices.push(i);
    mask|=specialBit(i);
  }
  mixedHpDependentMetaCache={indices,mask};
  return mixedHpDependentMetaCache;
}

function mixedHpDeltaForBits(bits,oldHp,newHp){
  if(oldHp===newHp) return 0;
  const meta=mixedHpDependentMeta();
  const relevantBits=(bits??EMPTY_BITS)&meta.mask;
  const cacheKey=`${bitsKey(relevantBits)}|${oldHp}|${newHp}`;
  if(mixedHpDeltaCache.has(cacheKey)) return mixedHpDeltaCache.get(cacheKey);
  let delta=0;
  for(const i of meta.indices){
    if(!mixedIsAcquired(i,relevantBits)) continue;
    const skill=D.special[i];
    delta+=skillScore(skill,newHp)-skillScore(skill,oldHp);
  }
  const result=delta;
  mixedHpDeltaCache.set(cacheKey,result);
  return result;
}

function mixedBasicActions(st,exp){
  const actions=[];
  const lim=mixedLimits();
  for(let bi=0;bi<basicNames.length;bi++){
    const name=basicNames[bi];
    const from=Number(st.levels[bi]);
    const max=Number(lim[name]);
    if(!Number.isFinite(max)||from>=max) continue;

    let options=mixedBasicActionTemplates[bi].get(from);
    if(options===undefined){
      const targets=[from+1];
      const milestones=basicMilestoneTargets(from,max);
      if(milestones.length) targets.push(milestones[0]);
      options=[];
      for(const to of new Set(targets)){
        const op=mixedBasicOption(name,from,to);
        if(op)options.push({...op,gain:op.score});
      }
      mixedBasicActionTemplates[bi].set(from,options);
    }

    for(const op of options){
      const to=op.to;
      if(st.cost[0]+op.cost[0]>exp[0]||st.cost[1]+op.cost[1]>exp[1]||
         st.cost[2]+op.cost[2]>exp[2]||st.cost[3]+op.cost[3]>exp[3]||
         st.cost[4]+op.cost[4]>exp[4]) continue;

      let gain=op.score;
      if(name==='生命力'){
        const oldHp=currentHpForLife(from);
        const newHp=currentHpForLife(to);
        gain+=mixedHpDeltaForBits(st.bits??EMPTY_BITS,oldHp,newHp);
        gain+=selectedSuperHpDelta(oldHp,newHp);
        gain+=workerCandidateHpDelta(st.candidateBits,oldHp,newHp,st.candidateLevels);
      }
      actions.push(gain===op.gain?op:{...op,gain,efficiency:gain/Math.max(1,op.costSum)});
    }
  }
  return actions;
}

function mixedDualAction(st,exp){
  if(!workerDualEnabled||!DUAL_MASTER||DUAL_SKILL_INDEX<0) return null;
  if((workerExcludedSpecialBits&specialBit(DUAL_SKILL_INDEX))!==EMPTY_BITS) return null;
  const fromLevel=Number(st.dualLevel??workerDualLevel);
  const toLevel=fromLevel+1;
  if(toLevel>Number(DUAL_MASTER.maxLevel||fromLevel)) return null;
  if(workerDualForbiddenLevel&&toLevel>=workerDualForbiddenLevel)return null;
  const def=DUAL_MASTER.levels?.[toLevel];
  if(!def) return null;

  const dexIndex=basicNames.indexOf('器用さ');
  const currentDex=Number(st.levels[dexIndex]||1);
  const reqDex=Number(def.reqDex||0);
  let targetDex=currentDex;
  let cost=(def.cost||[0,0,0,0,0]).map(v=>costAfter(Number(v||0),workerDualHint,false));
  let gain=Number(def.score||0);
  const items=[];

  if(currentDex<reqDex){
    if(reqDex>Number(mixedLimits()['器用さ']))return null;
    const dexOp=mixedBasicOption('器用さ',currentDex,reqDex);
    if(!dexOp) return null;
    cost=addCost(cost,dexOp.cost);
    gain+=Number(dexOp.score||0);
    items.push(...(dexOp.items||EMPTY_ITEMS));
    targetDex=reqDex;
  }

  const finalCost=addCost(st.cost,cost);
  if(!leq(finalCost,exp)) return null;
  items.push({type:'special',idx:DUAL_SKILL_INDEX,name:`${DUAL_MASTER.skillName} Lv.${toLevel}`,dualLevel:toLevel});
  const cs=costSum(cost);
  return {
    kind:'dual',
    name:`${DUAL_MASTER.skillName} Lv.${toLevel}`,
    fromLevel,
    toLevel,
    toDex:targetDex,
    cost,
    costSum:cs,
    gain,
    score:gain,
    efficiency:gain/Math.max(1,cs),
    items,
    bits:EMPTY_BITS
  };
}

function mixedSpecialTemplatesAtHp(hp){
  const key=String(hp);
  const cached=mixedSpecialTemplateCache.get(key);
  if(cached!==undefined) return cached;
  const templates=[];
  const used=new Set();
  for(let i=0;i<D.special.length;i++){
    if(used.has(i)) continue;
    const ui=upperIndex(i),li=lowerIndex(i);
    if(li>=0||ui<0) continue;
    used.add(i); used.add(ui);
    if(specialOwned(ui)) continue;
    const lowerBit=specialBit(i),upperBit=specialBit(ui);
    if(!specialOwned(i)){
      const lower=itemForSpecialIndex(i,hp,false);
      const upper=itemForSpecialIndex(ui,hp,true);
      const upperOnly=itemForSpecialIndex(ui,hp,false);
      if(lower) templates.push({op:{...lower,kind:'special'},mode:1,lowerBit,upperBit});
      if(upper) templates.push({op:{...upper,kind:'special'},mode:1,lowerBit,upperBit});
      if(upperOnly) templates.push({op:{...upperOnly,kind:'special'},mode:2,lowerBit,upperBit});
    }else{
      const upperOnly=itemForSpecialIndex(ui,hp,false);
      if(upperOnly) templates.push({op:{...upperOnly,kind:'special'},mode:3,lowerBit,upperBit});
    }
  }
  for(const names of mutualGroups){
    const idxs=names.map(n=>specialNameIndex.get(String(n))??-1).filter(i=>i>=0);
    idxs.forEach(i=>used.add(i));
    if(idxs.some(i=>specialOwned(i))) continue;
    let groupMask=EMPTY_BITS;
    for(const i of idxs) groupMask|=specialBit(i);
    for(const i of idxs){
      const op=itemForSpecialIndex(i,hp,false);
      if(op) templates.push({op:{...op,kind:'special'},mode:4,groupMask});
    }
  }
  for(let i=0;i<D.special.length;i++){
    if(used.has(i)||isUpperSpecial(i)||specialOwned(i)) continue;
    const op=itemForSpecialIndex(i,hp,false);
    if(op) templates.push({op:{...op,kind:'special'},mode:5,bit:specialBit(i)});
  }
  // Precompute the bit conditions once; all masks are immutable for this configuration.
  for(const t of templates){
    const op=t.op;
    const modeMask=t.mode===1?(t.lowerBit|t.upperBit):
      t.mode===2||t.mode===3?t.upperBit:t.mode===4?t.groupMask:t.bit;
    t.blockMask=modeMask|(op.bits??specialItemsBits(op.items))|(op.conflictBits??conflictBitsFor(op.bits??specialItemsBits(op.items)));
    t.requiredMask=t.mode===2?t.lowerBit:EMPTY_BITS;
    t.excluded=((op.bits??specialItemsBits(op.items))&workerExcludedSpecialBits)!==EMPTY_BITS;
    const cs=op.costSum??costSum(op.cost);
    const gain=Number(op.score||0);
    t.op={...op,kind:'special',bits:op.bits??specialItemsBits(op.items),costSum:cs,
      gain,efficiency:gain/Math.max(1,cs),isHpDependent:specialOptionIsHpDependent(op)};
  }
  mixedSpecialTemplateCache.set(key,templates);
  mixedHpSpecialTemplateCache.set(key,templates.filter(t=>specialOptionIsHpDependent(t.op)));
  return templates;
}

function mixedSpecialActionsAtHp(st,exp,hp,hpOnly=false){
  const out=[];
  const active=st.bits??EMPTY_BITS;
  const r0=exp[0]-st.cost[0],r1=exp[1]-st.cost[1],r2=exp[2]-st.cost[2],
    r3=exp[3]-st.cost[3],r4=exp[4]-st.cost[4];
  const templates=mixedSpecialTemplatesAtHp(hp);
  for(const t of hpOnly?mixedHpSpecialTemplateCache.get(String(hp)):templates){
    if(t.excluded)continue;
    const op0=t.op,c=op0.cost;
    if(c[0]>r0||c[1]>r1||c[2]>r2||c[3]>r3||c[4]>r4)continue;
    if((active&t.blockMask)!==EMPTY_BITS)continue;
    if(t.requiredMask!==EMPTY_BITS&&(active&t.requiredMask)===EMPTY_BITS)continue;
    const opBits=op0.bits;

    out.push(op0);
  }
  return out;
}

function mixedActionSort(a,b){
  if(b.efficiency!==a.efficiency) return b.efficiency-a.efficiency;
  if(b.gain!==a.gain) return b.gain-a.gain;
  return a.costSum-b.costSum;
}

// Stable merge of two already sorted lists. On ties the left list wins,
// matching Array#sort on left.concat(right).
function mixedMergeActions(left,right,limit=Infinity){
  const out=[];
  let i=0,j=0;
  while(out.length<limit&&(i<left.length||j<right.length)){
    if(j>=right.length||(i<left.length&&mixedActionSort(left[i],right[j])<=0))out.push(left[i++]);
    else out.push(right[j++]);
  }
  return out;
}
function mixedBuildLifeHpSetAction(lifeOp,hpOp){
  const totalCost=addCost(lifeOp.cost,hpOp.cost);
  const lifeGain=Number(lifeOp.gain||0);
  const hpGain=Number(hpOp.gain||0);
  const totalGain=lifeGain+hpGain;
  const totalCostSum=costSum(totalCost);
  return {
    kind:'life_hp_set',
    name:`${lifeOp.name}+${hpOp.items?.map(x=>x.name).join('・')||'HP依存特殊能力'}`,
    from:lifeOp.from,
    to:lifeOp.to,
    cost:totalCost,
    costSum:totalCostSum,
    gain:totalGain,
    score:totalGain,
    efficiency:totalGain/Math.max(1,totalCostSum),
    bits:hpOp.bits,
    items:[...(lifeOp.items||EMPTY_ITEMS),...(hpOp.items||EMPTY_ITEMS)],
    lifePart:lifeOp,
    specialPart:hpOp
  };
}

function mixedCandidateActions(st,exp){
  if(st._mixedActions) return st._mixedActions;

  const basicActions=mixedBasicActions(st,exp);
  const currentHp=currentHpForLife(st.levels[0]);
  const currentSpecials=mixedSpecialActionsAtHp(st,exp,currentHp);
  const normalActions=basicActions.slice();
  const currentHpActions=[];
  for(const op of currentSpecials){
    if(op.isHpDependent) currentHpActions.push(op);
    else normalActions.push(op);
  }
  const dualAction=mixedDualAction(st,exp);
  if(dualAction) normalActions.push(dualAction);
  if(workerSkillCandidates.length)normalActions.push(...workerCandidateActions(st,exp));
  normalActions.sort(mixedActionSort);

  const branch=MIXED_BRANCH_NORMAL;
  const lifeTopActions=[];
  for(let i=0;i<normalActions.length&&i<branch;i++){
    const op=normalActions[i];
    if(op.kind==='basic'&&op.name==='生命力') lifeTopActions.push(op);
  }

  let all;
  if(!lifeTopActions.length){
    if(!currentHpActions.length){
      all=normalActions;
    }else{
      currentHpActions.sort(mixedActionSort);
      const selectedHp=mixedMergeActions(normalActions,currentHpActions,branch).filter(op=>op.isHpDependent);
      all=selectedHp.length?mixedMergeActions(normalActions,selectedHp):normalActions;
    }
  }else{
    const hpActions=[];
    for(const lifeOp of lifeTopActions){
      const futureHp=currentHpForLife(lifeOp.to);
      // Eligibility is based on bits, cost and HP argument, not st.levels.
      const futureSpecials=mixedSpecialActionsAtHp(st,exp,futureHp,true);
      const setCandidates=[];
      for(const hpOp of futureSpecials){
        const combinedCost=addCost(st.cost,addCost(lifeOp.cost,hpOp.cost));
        if(!leq(combinedCost,exp)) continue;
        setCandidates.push(mixedBuildLifeHpSetAction(lifeOp,hpOp));
      }
      if(setCandidates.length){
        setCandidates.sort(mixedActionSort);
        const comparison=mixedMergeActions(normalActions,setCandidates,branch);
        for(const op of comparison)if(op.kind==='life_hp_set')hpActions.push(op);
      }
    }
    if(hpActions.length){
      hpActions.sort(mixedActionSort);
      all=mixedMergeActions(normalActions,hpActions);
    }else all=normalActions;
  }

  st._mixedActions=all;
  return all;
}

function mixedProjectedScore(st,exp,actions=null){
  const candidates=actions||mixedCandidateActions(st,exp);
  const remain=[
    exp[0]-st.cost[0],exp[1]-st.cost[1],exp[2]-st.cost[2],
    exp[3]-st.cost[3],exp[4]-st.cost[4]
  ];
  let bonus=0,used=0;
  for(const op of candidates){
    if(used>=10) break;
    if(op.hpPriorityPenalty) continue;
    if(op.cost[0]>remain[0]||op.cost[1]>remain[1]||op.cost[2]>remain[2]||
       op.cost[3]>remain[3]||op.cost[4]>remain[4]) continue;
    for(let i=0;i<5;i++) remain[i]-=op.cost[i];
    bonus+=Number(op.gain||0);
    used++;
  }
  return Number(st.score||0)+bonus;
}

function mixedPrune(states,limit,exp){
  const arr=Array.from(states.values());
  for(const st of arr){
    if(!Number.isFinite(st._mixedProjected)){
      st._mixedProjected=mixedProjectedScore(st,exp,st._mixedActions||null);
    }
  }
  arr.sort((a,b)=>{
    const bp=b._mixedProjected;
    const ap=a._mixedProjected;
    if(bp!==ap) return bp-ap;
    if(b.score!==a.score) return b.score-a.score;
    return a.usedCost-b.usedCost;
  });
  const out=new Map();
  for(let i=0;i<arr.length&&out.size<limit;i++){
    const st=arr[i];
    const k=mixedStateKey(st);
    const old=out.get(k);
    if(!old||better(st,old)) out.set(k,st);
  }
  return out;
}

function mixedApplyAction(st,op){
  const nc=addCost(st.cost,op.cost);
  const levels=st.levels.slice();
  let life=st.life;
  let bits=st.bits??EMPTY_BITS;
  let dualLevel=st.dualLevel;

  if(op.kind==='basic'){
    const bi=basicNames.indexOf(op.name);
    levels[bi]=op.to;
    if(op.name==='生命力') life=op.to;
  }else if(op.kind==='life_hp_set'){
    levels[0]=op.to;
    life=op.to;
    bits|=(op.bits??specialItemsBits(op.items));
  }else if(op.kind==='candidate'){
    for(const [name,target] of Object.entries(op.requiredLevels||{})){
      const idx=basicNames.indexOf(name);
      if(idx>=0){levels[idx]=Math.max(Number(levels[idx]),Number(target));if(name==='生命力')life=levels[idx];}
    }
    bits|=(op.bits||0n);
  }else if(op.kind==='dual'){
    const dexIndex=basicNames.indexOf('器用さ');
    if(Number(op.toDex)>Number(levels[dexIndex])) levels[dexIndex]=Number(op.toDex);
    dualLevel=Number(op.toLevel);
  }else{
    bits|=(op.bits??specialItemsBits(op.items));
  }

  return {
    cost:nc,
    score:Number(st.score||0)+Number(op.gain||0),
    life,
    levels,
    bits,
    dualLevel,
    candidateBits:(st.candidateBits||0n)|(op.candidateBit||0n),
    candidateLevels:op.kind==='candidate'
      ?{...(st.candidateLevels||{}),[op.candidateEntryId]:op.candidateLevel}
      :(st.candidateLevels||{}),
    candidateCategoryOwners:op.kind==='candidate'&&
      (op.candidateCategory==='必殺技'||op.candidateCategory==='アクションスキル')
      ?{...(st.candidateCategoryOwners||{}),[op.candidateCategory]:op.candidateEntryId}
      :(st.candidateCategoryOwners||{}),
    prev:st,
    choice:op.items||EMPTY_ITEMS,
    itemLen:itemLenOf(st)+(op.items?.length||0),
    usedCost:(st.usedCost??costSum(st.cost))+Number(op.costSum??costSum(op.cost)),
    _mixedProjected:null,
    _mixedActions:null
  };
}

function customBasicRuleLabel(mode){return mode==='exact'?'（固定）':'以上';}
function constrainedInitialState(exp){
  const levels=mixedInitialLevels();
  let state={
    cost:[0,0,0,0,0],score:0,life:levels[0],levels,
    bits:EMPTY_BITS,candidateBits:0n,candidateLevels:{},candidateCategoryOwners:{},
    dualLevel:workerDualEnabled?workerDualLevel:null,
    prev:null,choice:EMPTY_ITEMS,itemLen:0,usedCost:0
  };
  const lim=mixedLimits(),jobLimits=limits();
  // 必須の下限・固定は初期状態で取得し、以下・固定は探索の上限も制限する。
  for(const name of basicNames){
    const rule=workerBasicRules[name];
    if(!rule)continue;
    const target=rule.value,mode=rule.mode;
    const position=basicNames.indexOf(name);
    const current=Number(state.levels[position]);
    if(!Number.isInteger(target)||target<1||target>Number(jobLimits[name]))
      throw new Error('こだわり計算：'+name+'の指定値が上限を超えています。');
    if((mode==='exact'||mode==='below')&&current>target)
      throw new Error('こだわり計算：'+name+'の現在値'+current+'は'+target+'以下にできません。');
    if(mode==='below'||target<=current)continue;
    const basic=mixedBasicOption(name,current,target);
    if(!basic)throw new Error('こだわり計算：'+name+'の指定値まで上げられません。');
    let gain=basic.score;
    if(name==='生命力'){
      const oldHp=currentHpForLife(current),newHp=currentHpForLife(target);
      gain+=mixedHpDeltaForBits(state.bits,oldHp,newHp)+selectedSuperHpDelta(oldHp,newHp);
    }
    if(!leq(addCost(state.cost,basic.cost),exp))
      throw new Error('こだわり計算：'+name+target+customBasicRuleLabel(mode)+'にする経験点が不足しています。');
    state=mixedApplyAction(state,{...basic,gain});
  }
  const required=workerRequiredSpecialIndices.slice().sort((a,b)=>
    (lowerIndex(a)>=0?1:0)-(lowerIndex(b)>=0?1:0)||a-b
  );
  for(const index of required){
    const name=String(D.special[index]?.[1]||'');
    if(!name)throw new Error('こだわり計算：指定された特殊能力が見つかりません。');
    if(specialOwned(index)||mixedIsAcquired(index,state.bits))continue;
    if((workerExcludedSpecialBits&specialBit(index))!==EMPTY_BITS)
      throw new Error('こだわり計算：'+name+'は取得すると取得しないの両方に指定されています。');
    if(index===DUAL_SKILL_INDEX){
      if(!workerDualEnabled)throw new Error('こだわり計算：'+name+'は双剣士専用です。');
      const dual=mixedDualAction(state,exp);
      if(!dual)throw new Error('こだわり計算：'+name+'を取得する経験点または条件が足りません。');
      state=mixedApplyAction(state,dual);
      continue;
    }
    const lower=lowerIndex(index);
    const includeLower=lower>=0&&!mixedIsAcquired(lower,state.bits);
    if(includeLower&&(workerExcludedSpecialBits&specialBit(lower))!==EMPTY_BITS)
      throw new Error('こだわり計算：'+name+'の前提となる'+D.special[lower][1]+'が除外されています。');
    const hp=currentHpForLife(state.levels[0]);
    const op=itemForSpecialIndex(index,hp,includeLower);
    if(!op||!op.items.some(x=>Number(x.idx)===index))
      throw new Error('こだわり計算：'+name+'を取得できません。');
    const ownedConflict=op.items.some(it=>mutualGroups.some(group=>
      group.includes(String(it.name))&&group.some(other=>other!==String(it.name)&&
        specialNameIndex.has(other)&&specialOwned(specialNameIndex.get(other)))));
    if((op.bits&workerExcludedSpecialBits)!==EMPTY_BITS||
       (op.bits&conflictBitsFor(state.bits))!==EMPTY_BITS||
       (state.bits&op.conflictBits)!==EMPTY_BITS||ownedConflict)
      throw new Error('こだわり計算：'+name+'は他の取得条件と両立できません。');
    if(!leq(addCost(state.cost,op.cost),exp))
      throw new Error('こだわり計算：'+name+'の取得に必要な経験点が不足しています。');
    const gain=typeof dynamicSpecialGainForBits==='function'
      ?dynamicSpecialGainForBits(state.bits??EMPTY_BITS,op.bits,op.items,Number(op.score||0),state.candidateBits||0n,state.candidateLevels||{})
      :Number(op.score||0);
    state=mixedApplyAction(state,{...op,kind:'special',gain,costSum:costSum(op.cost)});
  }
  for(const rule of workerRequiredSkillLevels){
    const {name,level}=rule;
    const entry=workerSkillCandidates.find(x=>x.name===name&&x.level===level);
    if(!entry)throw new Error('こだわり計算：'+name+' Lv.'+level+'は取得候補にありません。');
    if(Number(state.candidateLevels?.[entry.id]||0)>=level)continue;
    const selected=state.candidateCategoryOwners?.[entry.def.category];
    if((entry.def.category==='必殺技'||entry.def.category==='アクションスキル') &&
       selected!==undefined&&selected!==entry.id)
      throw new Error('こだわり計算：'+entry.def.category+'は1種類までしか取得できません。取得する条件を見直してください。');
    const op=workerCandidateAction(state,entry,exp);
    if(!op)throw new Error('こだわり計算：'+name+' Lv.'+level+'を取得するための経験点または能力条件が不足しています。');
    state=mixedApplyAction(state,op);
  }
  // 取得するLv.5なら、未取得のLv.を順に獲得（費用・器用さ条件も各段階で計算）。
  if(workerDualRequiredLevel){
    while(Number(state.dualLevel||0)<workerDualRequiredLevel){
      const dual=mixedDualAction(state,exp);
      if(!dual)throw new Error('こだわり計算：'+DUAL_MASTER.skillName+' Lv.'+workerDualRequiredLevel+'を取得する経験点または条件が足りません。');
      state=mixedApplyAction(state,dual);
    }
  }
  return state;
}
function* mixedSearchSteps(exp){
  clearMixedSearchCaches();
  const init=constrainedInitialState(exp);
  let states=new Map([[mixedStateKey(init),init]]);
  let best=init;

  const totalExp=costSum(exp);
  const baseLimit=Math.max(2800,Math.min(7600,1900+Math.floor(totalExp*0.95)));
  const stateLimit=baseLimit;
  const branch=MIXED_BRANCH_NORMAL;

  for(let step=0;step<MIXED_MAX_STEPS;step++){
    const next=new Map();
    let expanded=0;

    for(const st of states.values()){
      const actions=mixedCandidateActions(st,exp);
      if(!actions.length){
        const k=mixedStateKey(st);
        const old=next.get(k);
        if(!old||better(st,old)) next.set(k,st);
        if(better(st,best)) best=st;
        continue;
      }

      const selected=actions.slice(0,branch);
      // 経験点の偏りで有望手を落とさないよう、最高査定値候補も1件追加。
      const maxGain=actions.reduce((m,o)=>!m||o.gain>m.gain?o:m,null);
      if(maxGain&&!selected.includes(maxGain)) selected.push(maxGain);
      // 双剣士通常攻撃は器用さ条件込みの専用候補として必ず比較対象に残す。
      const dualChoice=actions.find(o=>o.kind==='dual');
      if(dualChoice&&!selected.includes(dualChoice)) selected.push(dualChoice);
      for(const op of actions)if(op.kind==='candidate'&&!selected.includes(op))selected.push(op);

      for(const op of selected){
        const ns=mixedApplyAction(st,op);
        const k=mixedStateKey(ns);
        const old=next.get(k);
        if(!old||better(ns,old)) next.set(k,ns);
        if(better(ns,best)) best=ns;
        expanded++;
      }
      // Expanded states remain reachable through prev. Only their chosen items are needed.
      // Drop the full action list to avoid retaining every unchosen candidate in ancestors.
      st._mixedActions=null;
    }

    if(!expanded) break;
    states=next.size>stateLimit?(yield {next,limit:stateLimit}):next;

  }

  for(const st of states.values()) if(better(st,best)) best=st;
  best.ownedHpDelta=ownedHpDependentBreakdown(best.life).total;
  return best;
}

function optimizeMixedAsync(exp){
  const search=mixedSearchSteps(exp);
  let step=search.next();
  while(!step.done){
    const {next,limit}=step.value;
    step=search.next(mixedPrune(next,limit,exp));
  }
  return step.value;
}
function projectedStateSnapshot(st){
  // Only fields needed by candidate evaluation. Never clone the ancestry.
  return {cost:st.cost,score:st.score,levels:st.levels,life:st.life,bits:st.bits,
    dualLevel:st.dualLevel,candidateBits:st.candidateBits,
    candidateLevels:st.candidateLevels,candidateCategoryOwners:st.candidateCategoryOwners,
    usedCost:st.usedCost,itemLen:st.itemLen};
}
function createProjectionWorker(url,payload){
  const worker=new Worker(url);
  let closed=false,pending=null;
  function fail(error){
    if(pending){const p=pending;pending=null;clearTimeout(p.timer);p.reject(error);}
  }
  worker.onmessage=event=>{
    const d=event.data||{};
    if(!pending)return;
    if(d.type==='projection-error'){fail(new Error(d.message));return;}
    if(d.type!==pending.type){fail(new Error('projection response mismatch'));return;}
    const p=pending;pending=null;clearTimeout(p.timer);p.resolve(d);
  };
  worker.onerror=event=>fail(new Error(event.message||'projection worker failed'));
  worker.onmessageerror=()=>fail(new Error('projection worker clone failed'));
  function request(message,type){
    return new Promise((resolve,reject)=>{
      if(closed||pending){reject(new Error('projection worker unavailable'));return;}
      pending={resolve,reject,type,timer:setTimeout(()=>fail(new Error('projection worker timeout')),30000)};
      try{worker.postMessage(message);}catch(e){fail(e);}
    });
  }
  return {ready:()=>request({type:'projection-init',payload},'projection-ready'),
    evaluate:async(states,exp)=>(await request({type:'projection-batch',states,exp},'projection-result')).scores,
    close(){closed=true;fail(new Error('projection worker closed'));worker.terminate();}};
}
async function optimizeMixedParallel(exp,payload){
  const pool=[];
  const search=mixedSearchSteps(exp);
  let step=search.next(),parallelBatches=0;
  try{
    // Start child workers only for a large frontier. The coordinator is the third lane.
    while(!step.done){
      const {next,limit}=step.value;
      const pending=Array.from(next.values()).filter(st=>!Number.isFinite(st._mixedProjected));
      if(pending.length>=12000){
        try{
          if(!pool.length){
            for(let i=0;i<2;i++)pool.push(createProjectionWorker(self.location.href,payload));
            await Promise.all(pool.map(w=>w.ready()));
          }
          const n=Math.ceil(pending.length/3);
          const groups=[pending.slice(n,2*n),pending.slice(2*n)];
          const remote=Promise.all(groups.map((group,i)=>pool[i].evaluate(group.map(projectedStateSnapshot),exp)));
          // Attach rejection immediately, even while the coordinator is calculating.
          remote.catch(()=>{});
          for(let i=0;i<n;i++)pending[i]._mixedProjected=mixedProjectedScore(pending[i],exp,pending[i]._mixedActions||null);
          const scores=await remote;
          for(let i=0;i<groups.length;i++){
            if(!Array.isArray(scores[i])||scores[i].length!==groups[i].length||!scores[i].every(Number.isFinite))
              throw new Error('invalid projection result');
          }
          for(let i=0;i<groups.length;i++)for(let j=0;j<groups[i].length;j++)groups[i][j]._mixedProjected=scores[i][j];
          parallelBatches++;
        }catch(error){
          if(payload.parallelProjectionStrict)throw error;
          // Preserve the original search and locally evaluate any remaining states.
          for(const w of pool)w.close();
          pool.length=0;
          while(!step.done){
            const {next,limit}=step.value;
            step=search.next(mixedPrune(next,limit,exp));
          }
          return step.value;
        }
      }
      // Keep the same global stable ranking and frontier width.
      step=search.next(mixedPrune(next,limit,exp));
    }
    if(payload.parallelProjectionStrict&&!parallelBatches)throw new Error('no parallel frontier evaluated');
    return step.value;
  }finally{for(const w of pool)w.close();}
}
function __workerPayloadConfigKey(payload){
  const dualPart=[
    payload.isDualSwordsman?1:0,
    Number(payload.dualAttackLevel||DUAL_MASTER?.initialLevel||1),
    Number(payload.dualAttackHint||0)
  ];
  const basicPart=basicNames.map(name=>[
    name,
    Number(payload.basicValues?.[name]||1),
    payload.basicOwned?.[name]?1:0,
    Number(payload.basicHints?.[name]||0)
  ]);
  const specialPart=(payload.specialState||[])
    .map(([index,state])=>[
      String(index),
      Number(state?.hint||0),
      Number(state?.own||0)
    ])
    .sort((a,b)=>Number(a[0])-Number(b[0]));
  const selectedSuperPart=(payload.selectedSupers||[])
    .map(row=>[String(row?.name||''),Number(row?.level||0)])
    .filter(row=>row[0]&&row[1]>=1&&row[1]<=(D.superResistances?.[row[0]]?.levels?.length||D.superScoreRules?.[row[0]]?.hpRates?.length||2))
    .sort((a,b)=>a[0].localeCompare(b[0],'ja')||a[1]-b[1]);
  const custom=payload.customConditions||{};
  const forbiddenPart=(custom.forbiddenSpecialIndices||[])
    .map(Number).filter(i=>Number.isInteger(i)&&i>=0&&i<D.special.length).sort((a,b)=>a-b);
  const requiredPart=(custom.requiredSpecialIndices||[])
    .map(Number).filter(i=>Number.isInteger(i)&&i>=0&&i<D.special.length).sort((a,b)=>a-b);
  const basicRulesPart=basicNames.map(name=>[name,
    String(custom.basicRules?.[name]?.mode||''),
    Number(custom.basicRules?.[name]?.value||0)]);
  return JSON.stringify([
    String(payload.academy||''),
    String(payload.job||''),
    String(payload.attribute||''),
    dualPart,
    basicPart,
    specialPart,
    selectedSuperPart,
    (payload.candidateSkills||[]).map(x=>[x.name,x.minLevel??x.level,x.hint]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]),'ja')),
    (custom.skillLevelRules||[]).map(x=>[String(x.name||''),Number(x.level||0),String(x.mode||'')])
      .sort((a,b)=>a[0].localeCompare(b[0],'ja')||a[1]-b[1]),
    forbiddenPart,
    requiredPart,
    Number(custom.dualRequiredLevel||0),
    Number(custom.dualForbiddenLevel||0),
    basicRulesPart,
    (payload.extraResistances||[]).map(row=>[String(row?.name||''),String(row?.type||''),Number(row?.value||0)])
  ]);
}

function __applyWorkerPayload(payload){
  const selected=(ACADEMY_MASTER.academies||[]).find(entry=>
    entry.name===String(payload.academy||'')&&entry.dualAttack?.internalJob===String(payload.job||''));
  DUAL_MASTER=selected?.dualAttack||null;
  DUAL_SKILL_INDEX=DUAL_MASTER?D.special.findIndex(s=>String(s[1])===String(DUAL_MASTER.skillName)):-1;
  workerDualEnabled=!!DUAL_MASTER&&DUAL_SKILL_INDEX>=0;
  workerDualLevel=Math.max(Number(DUAL_MASTER?.initialLevel||1),Math.min(Number(DUAL_MASTER?.maxLevel||1),Number(payload.dualAttackLevel||DUAL_MASTER?.initialLevel||1)));
  workerDualHint=Math.max(0,Math.min(5,Number(payload.dualAttackHint||0)));
  const nextConfigKey=__workerPayloadConfigKey(payload);
  const configChanged=nextConfigKey!==__workerConfigKey;

  if(configChanged){
    academy.value=String(payload.academy||'');
    job.value=String(payload.job||'');

    for(const name of basicNames){
      basicValues[name]=Number(payload.basicValues?.[name]||1);
      basicOwned[name]=!!payload.basicOwned?.[name];
      basicHints[name]=Number(payload.basicHints?.[name]||0);
    }

    specialState.clear();
    for(const [index,state] of payload.specialState||[]){
      specialState.set(String(index),{
        hint:Number(state?.hint||0),
        own:Number(state?.own||0)
      });
    }
    workerSelectedSupers=normalizeSelectedSupers(payload.selectedSupers||[]);
    // 上位超特殊能力に含まれる下位能力は取得済みとして扱う。
    // タフネスのHP査定は上位分7%/17%と忍耐3%を別々に数える。
    for(const entry of workerSelectedSupers){
      for(const name of D.superPrerequisites?.[entry.name]||D.superResistances?.[entry.name]?.includes||[]){
        const index=specialNameIndex.get(String(name));
        if(index===undefined)continue;
        const key=String(index),previous=getSpecialState(index);
        specialState.set(key,{...previous,own:1});
      }
    }
    const custom=payload.customConditions||{};
    workerBasicRules={};
    for(const name of basicNames){
      const raw=custom.basicRules?.[name];
      if(!raw)continue;
      const target=Number(raw.value),mode=String(raw.mode||'above');
      if(!Number.isInteger(target)||target<1||!['above','exact','below'].includes(mode))
        throw new Error('こだわり計算：'+name+'の指定が正しくありません。');
      workerBasicRules[name]={value:target,mode};
    }
    workerCandidateAttribute=String(payload.attribute||'');
    const candidateRows=payload.candidateSkills||[];
    const skillRules=(custom.skillLevelRules||[]).map(row=>({
      name:String(row?.name||''),level:Number(row?.level),mode:String(row?.mode||'')
    }));
    for(const rule of skillRules){
      const row=candidateRows.find(x=>x.name===rule.name);
      const def=workerSkillMaster.get(rule.name);
      const max=def?(def.levels.length):0;
      if(!row||!def||!Number.isInteger(rule.level)||rule.level<Number(row.minLevel??row.level)||
         rule.level>max||!['required','forbidden'].includes(rule.mode))
        throw new Error('こだわり計算：必殺技等の指定Lv.が正しくありません。');
    }
    const names=new Set(skillRules.map(rule=>rule.name));
    for(const name of names){
      const rules=skillRules.filter(rule=>rule.name===name);
      const required=Math.max(0,...rules.filter(rule=>rule.mode==='required').map(rule=>rule.level));
      const forbidden=Math.min(Infinity,...rules.filter(rule=>rule.mode==='forbidden').map(rule=>rule.level));
      if(required>=forbidden)
        throw new Error('こだわり計算：'+name+'の取得するLv.と取得しないLv.が矛盾しています。');
    }
    workerSkillCandidates=normalizeSkillCandidates(candidateRows,skillRules.filter(rule=>rule.mode==='forbidden'));
    workerRequiredSkillLevels=skillRules.filter(rule=>rule.mode==='required')
      .sort((a,b)=>a.name.localeCompare(b.name,'ja')||a.level-b.level);
    for(const rule of workerRequiredSkillLevels){
      if(!workerSkillCandidates.some(x=>x.name===rule.name&&x.level===rule.level))
        throw new Error('こだわり計算：'+rule.name+' Lv.'+rule.level+'を取得候補として計算できません。');
    }
    workerRequiredSpecialIndices=[...new Set((custom.requiredSpecialIndices||[])
      .map(Number).filter(i=>Number.isInteger(i)&&i>=0&&i<D.special.length))];
    workerDualRequiredLevel=Number(custom.dualRequiredLevel||0);
    workerDualForbiddenLevel=Number(custom.dualForbiddenLevel||0);
    const validDualConstraint=level=>level===0||
      (!!DUAL_MASTER&&Number.isInteger(level)&&level>Number(DUAL_MASTER.initialLevel)&&level<=Number(DUAL_MASTER.maxLevel));
    if(!validDualConstraint(workerDualRequiredLevel)||!validDualConstraint(workerDualForbiddenLevel))
      throw new Error('こだわり計算：専用通常攻撃の指定Lv.が正しくありません。');
    if((workerDualRequiredLevel||workerDualForbiddenLevel)&&!workerDualEnabled)
      throw new Error('こだわり計算：このジョブで専用通常攻撃は取得できません。');
    if(workerDualForbiddenLevel&&workerDualLevel>=workerDualForbiddenLevel)
      throw new Error('こだわり計算：取得済みの通常攻撃 Lv.'+workerDualForbiddenLevel+'は取得しないに指定できません。');
    if(workerDualRequiredLevel&&workerDualForbiddenLevel&&workerDualRequiredLevel>=workerDualForbiddenLevel)
      throw new Error('こだわり計算：通常攻撃の取得するLv.と取得しないLv.が矛盾しています。');
    workerExcludedSpecialBits=EMPTY_BITS;
    for(const rawIndex of custom.forbiddenSpecialIndices||[]){
      const index=Number(rawIndex);
      if(Number.isInteger(index)&&index>=0&&index<D.special.length){
        if(specialOwned(index))throw new Error('こだわり計算：取得済みの'+D.special[index][1]+'は除外できません。');
        workerExcludedSpecialBits|=specialBit(index);
      }
    }
    for(const index of workerRequiredSpecialIndices){
      if((workerExcludedSpecialBits&specialBit(index))!==EMPTY_BITS)
        throw new Error('こだわり計算：'+D.special[index][1]+'を取得する／取得しないの両方に指定しています。');
    }

    clearCalcCaches();
    clearMixedSearchCaches(); // cached action eligibility and costs depend on payload configuration
    hpByLifeCache.clear();
    bitsKeyCache.clear();
    bitsKeyCache.set(EMPTY_BITS,'0');
    __workerConfigKey=nextConfigKey;
  }

  // 経験点ごとの探索状態は optimizeMixedAsync 内で毎回新規作成する。
  // 同一設定の連続計算では、候補生成など設定依存の安全なキャッシュだけを再利用する。
}

function collapseDualResultItems(items){
  if(!workerDualEnabled||!DUAL_MASTER) return items;
  const dualItems=(items||[]).filter(it=>it?.type==='special'&&Number.isFinite(Number(it.dualLevel)));
  if(!dualItems.length) return items;
  const levels=dualItems.map(it=>Number(it.dualLevel)).sort((a,b)=>a-b);
  const first=levels[0],last=levels[levels.length-1];
  const label=first===last?`Lv.${last}`:`Lv.${first}→Lv.${last}`;
  const combined={type:'special',idx:DUAL_SKILL_INDEX,name:`${DUAL_MASTER.skillName} ${label}`};
  const out=[];
  let inserted=false;
  for(const item of items||[]){
    if(item?.type==='special'&&Number.isFinite(Number(item.dualLevel))){
      if(!inserted){out.push(combined);inserted=true;}
      continue;
    }
    out.push(item);
  }
  return out;
}

let __workerConfigKey='';
self.onmessage=async(event)=>{
  const data=event.data||{};
  if(data.type==='projection-init'||data.type==='projection-batch'){
    try{
      if(data.type==='projection-init'){
        __applyWorkerPayload(data.payload||{});
        clearMixedSearchCaches();
        self.postMessage({type:'projection-ready'});
      }else{
        const scores=data.states.map(st=>{
          const score=mixedProjectedScore(st,data.exp);
          st._mixedActions=null;
          return score;
        });
        self.postMessage({type:'projection-result',scores});
      }
    }catch(error){self.postMessage({type:'projection-error',message:error?.message||String(error)});}
    return;
  }
  if(data.type!=='calculate') return;

  try{
    const payload=data.payload||{};
    __applyWorkerPayload(payload);
    const exp=Array.isArray(payload.exp)
      ? payload.exp.map(v=>Number(v||0))
      : [0,0,0,0,0];

    if(workerDualEnabled&&DUAL_MASTER&&workerDualLevel>Number(DUAL_MASTER.initialLevel||1)){
      const dex=Number(payload.basicValues?.['器用さ']||1);
      const req=Number(DUAL_MASTER.levels?.[workerDualLevel]?.reqDex||0);
      if(dex<req) throw new Error(`取得条件を満たしていません（通常攻撃 Lv.${workerDualLevel}には器用さ${req}以上が必要です）。`);
    }
    // Opt-in until the dedicated single-pattern benchmark confirms improvement.
    const useParallel=payload.parallelProjection===true&&typeof Worker==='function'&&
      !!self.location?.href&&costSum(exp)>=5000;
    const finalCandidate=useParallel?await optimizeMixedParallel(exp,payload):await optimizeMixedAsync(exp);
    const items=collapseDualResultItems(restoreItems(finalCandidate).map(item=>({...item})));

    self.postMessage({
      type:'result',
      result:{
        cost:(finalCandidate.cost||[0,0,0,0,0]).slice(),
        score:Number(finalCandidate.score||0),
        life:finalCandidate.life??null,
        items,
        itemLen:Number(itemLenOf(finalCandidate)),
        usedCost:Number(finalCandidate.usedCost??costSum(finalCandidate.cost||[0,0,0,0,0])),
        ownedHpDelta:Number(finalCandidate.ownedHpDelta||0)
      }
    });
  }catch(error){
    self.postMessage({
      type:'error',
      name:error?.name||'Error',
      message:error?.message||'Worker内で原因不明のエラーが発生しました。'
    });
  }
};
