(function(){
// Browser UI, validation, result caching, and Worker orchestration.
const D=window.PAWAADO_DATA;
const expNames=['筋力','敏捷','技術','知力','精神'];
const MAX_EXP_SAMPLES=6;
let expSamples=[Object.fromEntries(expNames.map(n=>[n,'']))];
let plannedExp=Object.fromEntries(expNames.map(n=>[n,'']));
const basicNames=['生命力','パワー','魔力','器用さ','耐久力','精神力'];
const mutualGroups=[
  ['生存本能','闘争本能'],
  ['柔軟な体','頑丈な体'],
  ['無心の構え','護身の構え'],
  ['力学の理解','魔法の理解']
];
const jobsByAcademy={};
D.academies.forEach(r=>{(jobsByAcademy[r[0]]??=[]).push(r[1]);});
const jobClassMap={
  '剣士':'job-swordsman',
  '重戦士':'job-heavy',
  '弓使い':'job-archer',
  '双剣士':'job-dual',
  '魔法使い':'job-mage',
  '僧侶':'job-priest',
  '魔闘士':'job-spellblade',
  'オーブストライカー':'job-spellblade'
};
const academy=document.getElementById('academy');
const job=document.getElementById('job');
const attribute=document.getElementById('attribute');
const VALID_ATTRIBUTES=new Set(['火属性','風属性','水属性']);
let pendingPhotoAbilities=null;
let pendingPhotoBasics=null;
const pendingSuperPrerequisites=new Set();
function hasAttribute(){return VALID_ATTRIBUTES.has(attribute?.value||'');}
function hasSpecialAccess(){return hasAttribute();}
function skillDisplayName(name){
  const raw=String(name||'');
  return raw==='〜攻撃'||raw==='～攻撃'
    ? (hasAttribute()?attribute.value.slice(0,1)+'攻撃':raw)
    : raw;
}
const DEFAULT_EXP_LIMIT=1000;
const BOOTRAIN_EXP_LIMITS={筋力:1300,敏捷:1200,技術:1400,知力:1300,精神:1200};
function expLimit(name){
  if(academy?.value==='アクアバレルアカデミー')return 2000;
  return academy?.value==='ブートレインアカデミー'
    ? Number(BOOTRAIN_EXP_LIMITS[name]||DEFAULT_EXP_LIMIT)
    : DEFAULT_EXP_LIMIT;
}
const specialList=document.getElementById('specialList');
const basicOwned={}; basicNames.forEach(n=>basicOwned[n]=false);
const basicHints={}; basicNames.forEach(n=>basicHints[n]=0);
const specialState=new Map();
// こだわり条件：基本能力「以上／固定／以下」と特殊能力「取得する／取得しない」。
const customBasicRules=new Map();
const customRequiredSpecials=new Set();
const customForbiddenSpecials=new Set();
const candidateSkills=new Map();
const candidateSkillConditions=new Map(); // 「スキル名::Lv」 => required / forbidden
function candidateRuleKey(name,level){return String(name)+'::'+Number(level);}
function candidateRuleParts(key){
  const at=String(key).lastIndexOf('::');
  return at<0?{name:String(key),level:1}:{name:String(key).slice(0,at),level:Number(String(key).slice(at+2))};
}
function clearCandidateSkillRules(name){
  for(const key of candidateSkillConditions.keys()){
    if(candidateRuleParts(key).name===name)candidateSkillConditions.delete(key);
  }
}
function candidateRuleOptions(){
  return candidateChoiceList().flatMap(row=>{
    const skill=skillByName.get(row.name);
    if(!skill)return [];
    const max=Number(skill.levels[skill.levels.length-1]?.lv||1);
    // パーティスキルは能力Lvを持たない固定候補。未取得候補に登録されていれば、
    // こだわり条件にも「取得する」として必ず表示する（Lv範囲条件にはしない）。
    const fixedPartySkill=skill.category==='パーティスキル'||skill.noAbilityLevel===true;
    const range=!fixedPartySkill&&candidateHasLevels(skill)&&Number(row.level)<max;
    const levels=range?skill.levels.filter(l=>Number(l.lv)>=Number(row.level)):[{lv:row.level}];
    return levels.filter(l=>candidateLevelCosts(skill,Number(l.lv),row.hint))
      .map(l=>({key:candidateRuleKey(row.name,l.lv),name:row.name,level:Number(l.lv),
        range,label:range?row.name+' Lv.'+l.lv:candidateOptionLabel(skill,row.level)}));
  });
}
// 取得する上位Lv.に含まれる下位Lv.、取得しない下位Lv.が妨げる上位Lv.を候補に出さない。
function candidateRuleAvailable(option){
  if(candidateSkillConditions.has(option.key))return false;
  const rules=[...candidateSkillConditions].map(([key,mode])=>({...candidateRuleParts(key),mode}))
    .filter(rule=>rule.name===option.name);
  const required=Math.max(0,...rules.filter(rule=>rule.mode==='required').map(rule=>rule.level));
  const forbidden=Math.min(Infinity,...rules.filter(rule=>rule.mode==='forbidden').map(rule=>rule.level));
  return option.level>required && option.level<forbidden;
}
function candidateRuleCompatible(name,level,mode){
  const rules=[...candidateSkillConditions].map(([key,ruleMode])=>({...candidateRuleParts(key),mode:ruleMode}))
    .filter(rule=>rule.name===name);
  rules.push({name,level,mode});
  const minimumForbidden=Math.min(Infinity,...rules.filter(rule=>rule.mode==='forbidden').map(rule=>rule.level));
  const maximumRequired=Math.max(0,...rules.filter(rule=>rule.mode==='required').map(rule=>rule.level));
  return maximumRequired<minimumForbidden;
}
const skillCandidateMaster=D.skillRankings?.skills||[];
const skillByName=new Map(skillCandidateMaster.map(skill=>[skill.name,skill]));
function skillCandidateEligible(skill){
  return D.skillJobEligible(skill,job.value) &&
    (!skill.attribute||String(skill.attribute)+'属性'===attribute.value) &&
    !(skill.category==='超特殊能力'&&selectedSuperState().some(x=>x.name===skill.name));
}
// 読みが異なる漢字の名称は明示して、プルダウン内を五十音順に保つ。
const candidateSkillKana=D.skillRankings?.readings||{};
const candidateCategoryOrder=['必殺技','パーティスキル','アクションスキル','超特殊能力'];
const candidateKanaCollator=new Intl.Collator('ja');
function candidateLevelCosts(skill,level,hint){
  if(!skill||!Number.isInteger(level)||level<1||level>skill.levels.length)return null;
  const score=D.skillJobScore(skill,skill.levels[level-1],job.value)?.[1];
  if((score===null||!Number.isFinite(Number(score)))&&!skill.hp)return null;
  const costs=[];
  for(const lv of skill.levels.slice(0,level)){
    const vec=D.skillCandidateLevelCost?.(skill,lv.lv,hint);
    if(!vec)return null;
    costs.push(vec);
  }
  return costs;
}
function candidateChoiceList(){
  return [...candidateSkills.values()].filter(x=>skillCandidateEligible(skillByName.get(x.name)));
}
// 名称と能力Lvは1つの選択値（マスターデータのindex:Lv）として扱う。
function candidateChoiceFromValue(value){
  const match=/^(\d+):(\d+)$/.exec(String(value||''));
  if(!match)return null;
  const index=Number(match[1]),level=Number(match[2]);
  const skill=skillCandidateMaster[index];
  return skill&&skill.levels.some(l=>Number(l.lv)===level)?{skill,level}:null;
}
// 汎用技もレベル数が2以上ならLv.別候補を表示する（双剣士・オーブストライカーなど）。
function candidateHasLevels(skill){
  if(skill.noAbilityLevel===true)return false;
  return skill.kind!=='汎用'||skill.levels.length>1;
}
function candidateOptionLabel(skill,level){
  if(!candidateHasLevels(skill))return skill.name;
  const max=skill.levels[skill.levels.length-1].lv;
  return skill.name+' Lv.'+level+(level<max?'以降':'');
}
function candidateControlHtml(base,index,options,placeholder,disabled){
  const id=base+'-'+index;
  const name=base==='skillCandidateName',kind=name?'name':'hint';
  return '<div class="custom-select-control super-custom-select skill-candidate-'+kind+'-control">'+
    '<select id="'+id+'" data-skill-candidate-'+kind+' class="custom-native-select" tabindex="-1" aria-hidden="true"'+(disabled?' disabled':'')+'>'+options+'</select>'+
    '<button id="'+id+'SelectButton" type="button" class="custom-select-button" aria-haspopup="listbox" aria-expanded="false" aria-controls="'+id+'CustomMenu"'+(disabled?' disabled':'')+'>'+
    '<span id="'+id+'SelectText" class="super-name-text">'+escapeCustomText(placeholder)+'</span></button>'+
    '<div id="'+id+'CustomMenu" class="custom-select-menu" role="listbox" hidden></div></div>';
}
function refreshCandidateUI(){
  const root=document.getElementById('skillCandidateRows');
  if(!root)return;
  for(const [key] of candidateSkills){
    if(!skillCandidateEligible(skillByName.get(key))){
      candidateSkills.delete(key);clearCandidateSkillRules(key);
    }
  }
  const entries=[...candidateSkills.values(),null]; // 最後は常に次の入力用空欄
  const ready=hasAcademyJob()&&hasAttribute()&&!isCalculating;
  root.innerHTML=entries.map((row,index)=>{
    const previous=row?.name||'',skill=row?skillByName.get(row.name):null;
    const choices=[];
    for(const category of candidateCategoryOrder){
      const available=skillCandidateMaster.map((skill,index)=>({skill,index}))
        .filter(x=>x.skill.category===category&&skillCandidateEligible(x.skill)&&
          (!candidateSkills.has(x.skill.name)||x.skill.name===previous))
        .sort((a,b)=>{
          const ka=candidateSkillKana[a.skill.name]||a.skill.name;
          const kb=candidateSkillKana[b.skill.name]||b.skill.name;
          return candidateKanaCollator.compare(ka,kb)||candidateKanaCollator.compare(a.skill.name,b.skill.name);
        });
      const options=[];
      for(const item of available){
        const preferred=item.skill.kind==='汎用'?0:1;
        const levels=candidateHasLevels(item.skill)?item.skill.levels.slice():item.skill.levels.slice(0,1);
        for(const lv of levels){
          if(!candidateLevelCosts(item.skill,lv.lv,preferred))continue;
          const value=item.index+':'+lv.lv;
          const selected=item.skill.name===previous&&Number(row.level)===Number(lv.lv);
          options.push('<option value="'+value+'"'+(selected?' selected':'')+'>'+
            escapeCustomText(candidateOptionLabel(item.skill,lv.lv))+'</option>');
        }
      }
      if(options.length)choices.push('<optgroup label="'+escapeCustomText(category)+'">'+options.join('')+'</optgroup>');
    }
    const nameOptions='<option value="">必殺技等を選択</option>'+choices.join('');
    const hintOptions=['<option value=""></option>'];
    const validHints=[];
    if(skill){
      for(let tip=0;tip<=5;tip++){
        if(candidateLevelCosts(skill,row.level,tip)){
          validHints.push(tip);
          const label=String(tip);
          hintOptions.push('<option value="'+tip+'"'+(tip===row.hint?' selected':'')+'>'+label+'</option>');
        }
      }
    }
    const name=candidateControlHtml('skillCandidateName',index,nameOptions,'必殺技等を選択',!ready);
    // コツLvが1種類しか分からない技は、選択窓にせず固定表示する。
    const onlyHint=validHints.length===1;
    const hint=onlyHint
      ?'<div class="custom-select-control super-custom-select skill-candidate-hint-control is-single-tip">'+
        '<span class="custom-select-button skill-candidate-fixed-hint" aria-label="'+
        String(validHints[0])+'">'+
        String(validHints[0])+'</span></div>'
      :candidateControlHtml('skillCandidateHint',index,hintOptions,
        row?String(row.hint):'',!ready||!row);
    const del=row?'<button type="button" class="extra-resistance-group-remove skill-candidate-remove" data-candidate-remove="'+escapeCustomText(row.name)+'" aria-label="'+escapeCustomText(row.name)+'を削除">×</button>':
      '<span class="skill-candidate-remove-placeholder" aria-hidden="true"></span>';
    return '<div class="skill-candidate-row'+(row?' has-skill':'')+'" data-skill-candidate-row data-candidate-name="'+escapeCustomText(previous)+'">'+
      name+'<span class="skill-candidate-hint-label" aria-label="コツLv."><span>コツ</span><span>Lv.</span></span>'+hint+del+'</div>';
  }).join('');
  const msg=document.getElementById('skillCandidateMessage');
  if(msg)msg.textContent='';
  document.dispatchEvent(new Event('pawaado:skill-candidates-changed'));
}
function initSkillCandidates(){
  const root=document.getElementById('skillCandidateRows');
  if(!root)return;
  root.addEventListener('change',event=>{
    if(isCalculating)return;
    const target=event.target,row=target.closest('[data-skill-candidate-row]');
    if(!row)return;
    const previous=row.dataset.candidateName||'';
    if(target.matches('[data-skill-candidate-name]')){
      const choice=candidateChoiceFromValue(target.value);
      if(!choice)return;
      const {skill,level}=choice;
      if(!skillCandidateEligible(skill)||candidateSkills.has(skill.name)&&skill.name!==previous)return;
      if(previous&&previous!==skill.name){
        candidateSkills.delete(previous);clearCandidateSkillRules(previous);
      }
      const old=previous===skill.name?candidateSkills.get(previous):null;
      if(old&&Number(old.level)!==Number(level))clearCandidateSkillRules(skill.name);
      const hints=Array.from({length:6},(_,i)=>i).filter(h=>candidateLevelCosts(skill,level,h));
      const preferred=skill.kind==='汎用'?0:1;
      const hint=old&&hints.includes(old.hint)?old.hint:
        (hints.includes(preferred)?preferred:hints[0]);
      if(hint===undefined)return;
      candidateSkills.set(skill.name,{name:skill.name,level,minLevel:level,hint});
    }else if(target.matches('[data-skill-candidate-hint]')){
      if(!previous||!candidateSkills.has(previous))return;
      const value=Number(target.value),current=candidateSkills.get(previous);
      if(!candidateLevelCosts(skillByName.get(previous),current.level,value))return;
      candidateSkills.set(previous,{...current,hint:value});
      // コツ変更で計算できなくなったLvのこだわり条件は残さない。
      for(const key of candidateSkillConditions.keys()){
        const rule=candidateRuleParts(key);
        if(rule.name===previous&&!candidateLevelCosts(skillByName.get(previous),rule.level,value))
          candidateSkillConditions.delete(key);
      }
    }else return;
    refreshCandidateUI();renderCustomConditions();calcResultCache.clear();
    const result=document.getElementById('result');
    if(result)result.textContent='';
  });
  root.addEventListener('click',e=>{
    const key=e.target.closest('[data-candidate-remove]')?.dataset.candidateRemove;
    if(!key||isCalculating)return;
    candidateSkills.delete(key);clearCandidateSkillRules(key);
    refreshCandidateUI();renderCustomConditions();calcResultCache.clear();
    const result=document.getElementById('result');
    if(result)result.textContent='';
  });
  refreshCandidateUI();
}
// 双剣士専用の通常攻撃はLv.ごとに指定し、通常特殊能力のダミー行とは分離する。
let dualAttackMaster=null;
let dualSpecialIndex=-1;
const normalAttackNames=new Set((D.academyMaster?.academies||[]).map(a=>a.dualAttack?.skillName).filter(Boolean));
function syncDualAttackMaster(){
  const next=(D.academyMaster?.academies||[]).find(a=>a.name===academy.value&&a.dualAttack?.internalJob===job.value)?.dualAttack||null;
  if(next!==dualAttackMaster){
    dualAttackMaster=next;
    dualSpecialIndex=D.special.findIndex(s=>String(s[1])===String(dualAttackMaster?.skillName));
    customDualRequiredLevel=0;customDualForbiddenLevel=0;
  }
  return dualAttackMaster;
}
let customDualRequiredLevel=0;
let customDualForbiddenLevel=0;
function currentDualAttackLevel(){
  syncDualAttackMaster();
  const current=Number(window.__PAWAADO_GET_DUAL_ATTACK_LEVEL__?.()??dualAttackMaster?.initialLevel??1);
  return Number.isInteger(current)?current:Number(dualAttackMaster?.initialLevel||1);
}
function dualCustomLevelAvailable(level){
  syncDualAttackMaster();
  return !!dualAttackMaster &&
    level>currentDualAttackLevel() && level<=Number(dualAttackMaster.maxLevel) &&
    (!customDualRequiredLevel||level>customDualRequiredLevel) &&
    (!customDualForbiddenLevel||level<customDualForbiddenLevel);
}
const specialNameIndex=new Map();
const specialReqIndex=new Map();
D.special.forEach((s,i)=>{
  specialNameIndex.set(String(s[1]),i);
  if(s[2]) specialReqIndex.set(String(s[2]),i);
});
let isCalculating=false;
let cancelRequested=false;
let activeCalcWorker=null;
let activeCalcWorkerReject=null;

class CalculationCancelledError extends Error{
  constructor(){
    super('計算がキャンセルされました');
    this.name='CalculationCancelledError';
  }
}
function throwIfCancelled(){
  if(cancelRequested) throw new CalculationCancelledError();
}
const EMPTY_BITS=0n;
const specialBitCache=[];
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
function removeTemporaryVersionDisplay(){
  const nodes=document.querySelectorAll('body *');
  for(const el of nodes){
    if(el.children.length) continue;
    const text=(el.textContent||'').trim();
    if(/^Version\s+\d/i.test(text)){
      el.remove();
      break;
    }
  }
}
function opt(label,value){return new Option(label,value??label)}
function academyRows(){return D.academies.filter(r=>r[0]===academy.value && r[1]===job.value)}
function hasAcademyJob(){return !!academy.value && !!job.value;}
function limits(){const r=academyRows()[0]; const m={}; basicNames.forEach((n,i)=>m[n]=r?Number(r[i+2]):null); return m;}
function initAcademies(){academy.innerHTML='';academy.add(opt('アカデミーを選択',''));Object.keys(jobsByAcademy).forEach(a=>academy.add(opt(a)));updateJobs();}
function updateInputAvailabilityUI(){
  const jobField=document.getElementById('jobFieldLabel');
  const attributeField=document.getElementById('attributeFieldLabel');
  const basicCard=document.getElementById('basicCard');
  const specialCard=document.getElementById('specialCard');
  const academyMissing=!academy.value;
  const basicLocked=!hasAcademyJob();
  const specialLocked=!hasSpecialAccess();
  if(jobField)jobField.classList.toggle('is-locked',academyMissing);
  if(attribute){
    attribute.disabled=isCalculating;
  }
  attributeField?.classList.remove('is-locked');
  if(basicCard)basicCard.classList.toggle('is-locked',basicLocked);
  specialCard?.classList.toggle('is-locked',specialLocked);
  renderCustomConditions();
  refreshCandidateUI();
}
function updateJobs(){
  const jobs=jobsByAcademy[academy.value]||[];
  job.innerHTML=''; job.add(opt('ジョブを選択',''));
  jobs.forEach(j=>job.add(opt(j)));
  job.disabled=!academy.value;
  pendingPhotoAbilities=null;pendingSuperPrerequisites.clear();
  clearCustomConditionsState();
  candidateSkills.clear();candidateSkillConditions.clear();
  updateInputAvailabilityUI();
  clearBasicState(); renderBasic(); renderSpecials(); applyCurrentJobTheme();
}
academy.addEventListener('change',()=>{updateJobs();renderExp();validateAllInline();});
job.addEventListener('change',()=>{
  pendingSuperPrerequisites.clear();
  clearCustomConditionsState();
  candidateSkills.clear();candidateSkillConditions.clear();
  updateInputAvailabilityUI();
  clearBasicState();renderBasic();renderSpecials();applyCurrentJobTheme();
  applyPendingPhotoBasics();
  if(pendingPhotoAbilities&&(hasSpecialAccess()||hasAcademyJob())){
    const queued=pendingPhotoAbilities;pendingPhotoAbilities=null;
    applyRecognizedPhotoAbilities(queued.data,queued.options);
  }
});
attribute?.addEventListener('change',()=>{
  if(!VALID_ATTRIBUTES.has(attribute.value))attribute.value='';
  refreshCandidateUI();
  updateInputAvailabilityUI();
  renderSpecials();
  if(hasSpecialAccess()&&pendingPhotoAbilities){
    const queued=pendingPhotoAbilities;pendingPhotoAbilities=null;
    applyRecognizedPhotoAbilities(queued.data,queued.options);
  }
  if(hasSpecialAccess()&&pendingSuperPrerequisites.size){
    for(const name of pendingSuperPrerequisites)applySuperIncludedSpecials(name);
    pendingSuperPrerequisites.clear();
  }
  calcResultCache.clear();
  document.getElementById('result').textContent='';
  document.dispatchEvent(new Event('input',{bubbles:true}));
});

function clearBasicState(){basicNames.forEach(n=>{basicOwned[n]=false; basicHints[n]=basicHints[n]||0;});}
function setBasicOwnedState(name,on,{clearValueOnRelease=false}={}){
  basicOwned[name]=!!on;
  const inp=document.getElementById('basic_'+name);
  if(!basicOwned[name] && clearValueOnRelease && inp) inp.value='';
  applyBasicVisual(name);
}
function safeId(s){return String(s).replace(/[^a-zA-Z0-9_぀-ヿ㐀-鿿]/g,'_');}
function sampleLabel(index){
  return `パターン${['A','B','C','D','E','F'][index]||String.fromCharCode(65+index)}`;
}
function sampleLabelHtml(index){
  return `<span class="pattern-label">${sampleLabel(index)}</span>`;
}
function sampleErrorPrefix(index){
  return expSamples.length>1 ? `${sampleLabelHtml(index)}の` : '';
}
function syncExpSamplesFromDom(){
  expSamples=expSamples.map((sample,index)=>{
    const next={...sample};
    expNames.forEach(name=>{
      const inp=document.getElementById(`exp_${index}_${safeId(name)}`);
      if(inp) next[name]=inp.value;
    });
    return next;
  });
  if(expSamples.length>1){
    expNames.forEach(name=>{
      const inp=document.getElementById(`planned_exp_${safeId(name)}`);
      if(inp) plannedExp[name]=inp.value;
    });
  }
}
function updateResultTitle(){
  const el=document.getElementById('resultTitle');
  if(!el) return;
  el.textContent = expSamples.length>1 ? '結果（査定上昇量）' : '結果';
}
function isExpSampleReady(sample){
  if(!academy.value || !sample) return false;
  return expNames.every(name=>{
    const value=sample[name];
    if(value==='' || value==null) return false;
    const num=Number(value);
    return Number.isFinite(num) && num>=0 && num<=expLimit(name);
  });
}
function updateExpActionStates(sampleIndex){
  const ready=isExpSampleReady(expSamples[sampleIndex]);
  const limitReached=expSamples.length>=MAX_EXP_SAMPLES;
  document.querySelectorAll(`.exp-action-btn[data-sample-index="${sampleIndex}"]`).forEach(btn=>{
    const action=btn.dataset.expAction;
    if(action==='duplicate' || action==='add'){
      btn.disabled=!ready || limitReached;
      btn.setAttribute('aria-disabled',btn.disabled?'true':'false');
    }
  });
}
function renderExp(){
  const inputsLocked=!academy.value;
  const wrap=document.getElementById('expInputs');
  const limitReached=expSamples.length>=MAX_EXP_SAMPLES;
  const plannedHtml=expSamples.length>1?`
    <div class="planned-exp-block">
      <div class="planned-exp-title">訓練後の付与予定経験点</div>
      <div class="exp-list planned-exp-list">
        ${expNames.map(name=>`<div class="exp-row"><label>${name}</label><input type="number" min="0" id="planned_exp_${safeId(name)}" data-planned-exp-name="${name}" value="${plannedExp[name]??''}" inputmode="numeric" autocomplete="off"><div class="inline-error" id="err_planned_exp_${safeId(name)}"></div></div>`).join('')}
      </div>
    </div>`:'';
  wrap.innerHTML=plannedHtml+expSamples.map((sample,index)=>{
    const actionsLocked=!isExpSampleReady(sample) || limitReached;
    return `
    <div class="exp-sample" data-sample-index="${index}">
      ${expSamples.length>1?`<div class="exp-sample-head"><h3>${sampleLabelHtml(index)}</h3></div>`:''}
      <div class="exp-list">
        ${expNames.map(name=>`<div class="exp-row"><label>${name}</label><input type="number" min="0" max="${expLimit(name)}" id="exp_${index}_${safeId(name)}" data-exp-name="${name}" data-sample-index="${index}" ${inputsLocked?'disabled aria-disabled="true"':''} value="${sample[name]??''}" inputmode="numeric" autocomplete="off"><div class="inline-error" id="err_exp_${index}_${safeId(name)}"></div></div>`).join('')}
      </div>
      <div class="exp-sample-actions">
        <button type="button" class="secondary exp-action-btn" data-exp-action="duplicate" data-sample-index="${index}" ${actionsLocked?'disabled aria-disabled="true"':'aria-disabled="false"'}>パターンを複製</button>
        <button type="button" class="secondary exp-action-btn" data-exp-action="add" data-sample-index="${index}" ${actionsLocked?'disabled aria-disabled="true"':'aria-disabled="false"'}>パターンを追加</button>
        ${index>0?`<button type="button" class="secondary exp-action-btn exp-delete-btn" data-exp-action="remove" data-sample-index="${index}">削除</button>`:''}
      </div>
    </div>`;
  }).join('');
  updateResultTitle();
}


function applyCurrentJobTheme(){
  document.getElementById('specialTitle').textContent='特殊能力';
  document.body.classList.remove(...Object.values(jobClassMap).map(cls=>`theme-${cls}`));
  const cls=jobClassMap[job.value];
  if(cls) document.body.classList.add(`theme-${cls}`);
}
function formatErrorMessage(message){
  const text=String(message??'');
  const keepExpTogether=value=>value.replace(/経験点/g,'<span class="error-no-break">経験点</span>');
  if(/\d+以下の値を入力してください。/.test(text)){
    return keepExpTogether(text.replace(
      /(\d+以下の値を)入力してください。/g,
      '$1<br><span class="error-no-break">入力してください。</span>'
    ));
  }
  return keepExpTogether(text.replace(
    /入力してください。/g,
    '<span class="error-no-break">入力してください。</span>'
  ));
}
function renderErrorBox(messages){
  const items=(messages||[]).map(msg=>`<li>${formatErrorMessage(msg)}</li>`).join('');
  return `<div class="error-box"><ul class="error-box-list">${items}</ul></div>`;
}


function animateResultCard(){
  const card=document.querySelector('.result-card');
  if(!card) return;
  card.classList.remove('result-card-complete');
  // 同じ条件で再計算した場合でもアニメーションを再実行する。
  void card.offsetWidth;
  card.classList.add('result-card-complete');
}

function basicNameHtml(name){
  return `<span class="ability-name-text"><span class="ability-name-label">${name}</span></span>`;
}
function renderBasic(){
  const wrap=document.getElementById('basicInputs');
  const lim=limits();
  const disabled=!hasAcademyJob();
  wrap.innerHTML=basicNames.map(n=>`
    <div class="ability-block">
      <div class="ability-row ${basicOwned[n]?'owned':''}" data-basic="${n}">
        <button type="button" class="hint-btn" data-kind="basic-hint" data-name="${n}" ${disabled?'disabled aria-disabled="true"':''}>＋</button>
        <button type="button" class="name-btn" data-kind="basic-name" data-name="${n}" ${disabled?'disabled aria-disabled="true"':''}>${basicNameHtml(n)}</button>
        <input class="ability-value" type="number" min="1" ${lim[n]?`max="${lim[n]}"`:''} id="basic_${n}" inputmode="numeric" autocomplete="off" ${disabled?'disabled aria-disabled="true"':''}>
      </div>
      <div class="inline-error" id="err_basic_${safeId(n)}"></div>
    </div>`).join('');
  basicNames.forEach(n=>applyBasicVisual(n));
}
function renderSkillName(name){
  const s=skillDisplayName(name);
  let rank=''; let base=s;
  if(s.endsWith('○')){base=s.slice(0,-1);rank='<span class="rank-symbol" aria-label="○">○</span>';}
  else if(s.endsWith('◎')){base=s.slice(0,-1);rank='<span class="rank-symbol" aria-label="◎">◎</span>';}
  return `<span class="skill-name-text">${base}${rank}</span>`;
}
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
function pairIndex(i){const li=lowerIndex(i); if(li>=0)return li; return upperIndex(i);}
function specialOwned(i){return getSpecialState(i).own===1;}

function shouldShowSpecial(i){
  if(!isUpperSpecial(i)) return true;
  const li=lowerIndex(i);
  return (li>=0 && specialOwned(li)) || specialOwned(i);
}
function renderSpecials(){
  const html=D.special.map((s,i)=>{
    if(!shouldShowSpecial(i)) return '';
    const st=getSpecialState(i);
    return `<div class="skill-row ${Number(st.own)?'owned':''}" data-index="${i}">
      <button type="button" class="hint-btn" data-kind="special-hint" data-index="${i}" ${!hasSpecialAccess()?'disabled aria-disabled="true"':''}>＋</button>
      <button type="button" class="name-btn" data-kind="special-name" data-index="${i}" ${!hasSpecialAccess()?'disabled aria-disabled="true"':''}><span>${renderSkillName(s[1])}</span></button>
    </div>`;
  }).join('');
  specialList.innerHTML=html;
  D.special.forEach((_,i)=>applySkillVisual(i));
  renderCustomConditions();
}
function ownedLabel(on){return on ? '<span class="owned-label">✓取得済</span>' : ''}
function setHintBtn(btn,level){if(!btn)return; btn.textContent=Number(level)>0?`Lv${level}`:'＋'; btn.classList.toggle('has-hint',Number(level)>0);}
function cycleHint(v){return (Number(v)||0)>=5 ? 0 : (Number(v)||0)+1;}
function applyBasicVisual(name){
  const row=document.querySelector(`.ability-row[data-basic="${name}"]`); if(!row)return;
  const lim=limits(); const disabled=!hasAcademyJob();
  setHintBtn(row.querySelector('.hint-btn'),basicHints[name]||0);
  row.classList.toggle('owned',!!basicOwned[name]);
  const hintBtn=row.querySelector('.hint-btn');
  if(hintBtn){
    hintBtn.disabled=disabled;
    hintBtn.setAttribute('aria-disabled',disabled?'true':'false');
  }
  const btn=row.querySelector('.name-btn');
  if(btn){
    btn.disabled=disabled;
    btn.setAttribute('aria-disabled',disabled?'true':'false');
    btn.innerHTML=`${basicNameHtml(name)}${ownedLabel(!!basicOwned[name])}`;
  }
  const inp=document.getElementById('basic_'+name);
  if(inp){
    // アカデミーとジョブが揃うまでは、基本能力は完全に操作不可。
    // 両方選択後は従来どおり入力でき、取得済み能力のみ固定する。
    inp.disabled=disabled || !!basicOwned[name];
    inp.readOnly=false;
    inp.setAttribute('aria-disabled',(disabled || !!basicOwned[name])?'true':'false');
    inp.classList.toggle('locked',disabled || !!basicOwned[name]);
    if(basicOwned[name] && lim[name]!=null) inp.value=lim[name];
  }
}
function applySkillVisual(i){
  const row=document.querySelector(`.skill-row[data-index="${i}"]`); if(!row)return;
  const st=getSpecialState(i); setHintBtn(row.querySelector('.hint-btn'),st.hint); row.classList.toggle('owned',Number(st.own)===1);
  const locked=!hasSpecialAccess()||isCalculating;
  for(const control of [row.querySelector('.hint-btn'),row.querySelector('.name-btn')]){
    if(control){control.disabled=locked;control.setAttribute('aria-disabled',locked?'true':'false');}
  }
  const btn=row.querySelector('.name-btn');
  btn.innerHTML=`<span>${renderSkillName(D.special[i][1])}</span>${ownedLabel(Number(st.own)===1)}`;
}

function inMutualGroup(name){return mutualGroups.find(g=>g.includes(name));}
function setSpecialOwned(i,on,chain=true){
  const st=getSpecialState(i); st.own=on?1:0;
  if(!on){
    window.__PAWAADO_REMOVE_SUPERS_REQUIRING_SPECIAL__?.(String(D.special[i]?.[1]||''));
  }
  if(on){
    const group=inMutualGroup(D.special[i][1]);
    if(group){group.forEach(n=>{const j=specialNameIndex.get(String(n)) ?? -1; if(j>=0 && j!==i){getSpecialState(j).own=0; applySkillVisual(j);}});}
  }
  applySkillVisual(i);
  if(!chain){ renderSpecials(); return; }
  if(on){const li=lowerIndex(i); if(li>=0) setSpecialOwned(li,true,false);}
  else{const ui=upperIndex(i); if(ui>=0) setSpecialOwned(ui,false,false);}
  renderSpecials();
}
function setSpecialHint(i,level,chain=true){
  const st=getSpecialState(i); st.hint=Number(level)||0; applySkillVisual(i);
  if(chain){const p=pairIndex(i); if(p>=0) setSpecialHint(p,level,false);}
}
function toggleSpecial(i){setSpecialOwned(i,!(getSpecialState(i).own===1));}

document.addEventListener('dblclick',e=>{if(e.target.closest('button')) e.preventDefault();},{passive:false});
document.addEventListener('click',e=>{
  const t=e.target.closest('button'); if(!t)return;
  if(isCalculating && t.id!=='calcBtn'){ e.preventDefault(); return; }
  const expAction=t.dataset.expAction;
  if(expAction){
    syncExpSamplesFromDom();
    const index=Number(t.dataset.sampleIndex);
    if(expAction==='add' && expSamples.length<MAX_EXP_SAMPLES){
      const insertAt=Number.isInteger(index) && index>=0 ? index+1 : expSamples.length;
      expSamples.splice(insertAt,0,Object.fromEntries(expNames.map(n=>[n,''])));
    }else if(expAction==='duplicate' && expSamples.length<MAX_EXP_SAMPLES && expSamples[index]){
      expSamples.splice(index+1,0,{...expSamples[index]});
    }else if(expAction==='remove' && index>0 && expSamples[index]){
      expSamples.splice(index,1);
    }
    renderExp();
    validateAllInline();
    return;
  }
  const kind=t.dataset.kind;
  if(kind==='basic-hint'){if(!hasAcademyJob()) return; const name=t.dataset.name; basicHints[name]=cycleHint(basicHints[name]); applyBasicVisual(name); return;}
  if(kind==='basic-name'){
    const name=t.dataset.name;
    if(!hasAcademyJob()) return;
    // 「取得済」を解除した場合は、右側の能力値も必ず空欄へ戻す。
    setBasicOwnedState(name,!basicOwned[name],{clearValueOnRelease:true});
    return;
  }
  if(kind==='special-hint'){if(!hasSpecialAccess())return;const i=Number(t.dataset.index); setSpecialHint(i,cycleHint(getSpecialState(i).hint)); return;}
  if(kind==='special-name'){if(!hasSpecialAccess())return;toggleSpecial(Number(t.dataset.index)); return;}
});


function setInlineError(id,msg){const el=document.getElementById(id); if(el) el.textContent=msg||'';}

function validateExpField(sampleIndex,name){
  const inp=document.getElementById(`exp_${sampleIndex}_${safeId(name)}`); if(!inp) return '';
  const v=inp.value;
  let msg='';
  if(v!=='' && v!=null){
    const num=Number(v);
    const max=expLimit(name);
    if(!Number.isFinite(num) || num<0) msg='経験点は0以上の値を入力してください';
    else if(num>max) msg=`経験点は${max}以下の値を入力してください`;
  }
  setInlineError(`err_exp_${sampleIndex}_${safeId(name)}`,msg);
  inp.classList.toggle('input-error',!!msg);
  return msg;
}
function validatePlannedExpField(name){
  const inp=document.getElementById(`planned_exp_${safeId(name)}`); if(!inp) return '';
  const v=inp.value; let msg='';
  if(v!=='' && v!=null){
    const num=Number(v);
    if(!Number.isFinite(num) || num<0) msg='0以上で入力してください';
  }
  setInlineError(`err_planned_exp_${safeId(name)}`,msg);
  inp.classList.toggle('input-error',!!msg);
  return msg;
}
function validateBasicField(name){
  const inp=document.getElementById('basic_'+name); if(!inp) return '';
  const lim=limits()[name]; const v=inp.value;
  let msg='';
  if(v!=='' && v!=null){
    const num=Number(v);
    if(!Number.isFinite(num) || num<1) msg='基本能力は1以上の値を入力してください';
    else if(lim!=null && num>lim) msg='入力した値は上限を超えています';
  }
  setInlineError('err_basic_'+safeId(name),msg);
  inp.classList.toggle('input-error',!!msg);
  return msg;
}
function validateAllInline(){expSamples.forEach((_,i)=>expNames.forEach(n=>validateExpField(i,n))); if(expSamples.length>1)expNames.forEach(validatePlannedExpField); basicNames.forEach(validateBasicField);}

document.addEventListener('input',e=>{
  if(isCalculating) return;
  const inp=e.target;
  if(!inp || !inp.id) return;
  if(inp.dataset.expName!=null){
    const i=Number(inp.dataset.sampleIndex);
    expSamples[i][inp.dataset.expName]=inp.value;
    validateExpField(i,inp.dataset.expName);
    updateExpActionStates(i);
    return;
  }
  if(inp.dataset.plannedExpName!=null){
    plannedExp[inp.dataset.plannedExpName]=inp.value;
    validatePlannedExpField(inp.dataset.plannedExpName);
    calcResultCache.clear();
    return;
  }
  if(!inp.id.startsWith('basic_')) return;
  const name=inp.id.replace('basic_','');
  validateBasicField(name);
  const lim=limits()[name];
  if(lim!=null && inp.value!=='' && Number(inp.value)===lim){
    basicOwned[name]=true;
    applyBasicVisual(name);
  }else{
    basicOwned[name]=false;
    applyBasicVisual(name);
  }
});

// 査定の端数は全項目を合算した最後にだけ切り捨てる。
// 整数境界付近の二進浮動小数点誤差だけを補正する。
function finalizeScore(value){
  const score=Number(value||0);
  const nearest=Math.round(score);
  return Math.floor(Math.abs(score-nearest)<1e-9?nearest:score);
}
function key5(c0,c1,c2,c3,c4){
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


function yieldToBrowser(){
  return new Promise(r=>setTimeout(r,0)).then(()=>{
    throwIfCancelled();
  });
}
const calcResultCache=new Map();

function calcCacheKey(exp){
  const basicPart=basicNames.map(n=>{
    const v=document.getElementById('basic_'+n)?.value||'';
    return [n,v,basicOwned[n]?1:0,basicHints[n]||0].join(':');
  }).join('|');
  const specialPart=[...specialState.entries()]
    .filter(([,st])=>Number(st.hint||0)>0 || Number(st.own||0)>0)
    .sort((a,b)=>Number(a[0])-Number(b[0]))
    .map(([i,st])=>i+':'+(st.hint||0)+':'+(st.own||0))
    .join('|');
  const resistancePart=typeof window.__PAWAADO_RESISTANCE_SIGNATURE__==='function'
    ? window.__PAWAADO_RESISTANCE_SIGNATURE__()
    : '';
  const dualPart=typeof window.__PAWAADO_DUAL_ATTACK_SIGNATURE__==='function'
    ? window.__PAWAADO_DUAL_ATTACK_SIGNATURE__()
    : '';
  const constraintsKey=[
    [...customBasicRules.entries()].sort((a,b)=>a[0].localeCompare(b[0],'ja')),
    [...customRequiredSpecials].sort((a,b)=>a-b),
    [...customForbiddenSpecials].sort((a,b)=>a-b),
    ['dual-required',customDualRequiredLevel],
    ['dual-forbidden',customDualForbiddenLevel],
    [...candidateSkillConditions.entries()].sort((a,b)=>a[0].localeCompare(b[0],'ja')),
    candidateChoiceList().map(x=>[x.name,x.level,x.hint]).sort((a,b)=>a[0].localeCompare(b[0],'ja'))
  ];
  return [academy.value,job.value,attribute.value,currentCalcMode(),key(exp),basicPart,specialPart,'dualAttack:'+dualPart,'extraResistance:'+resistancePart,'custom:'+JSON.stringify(constraintsKey)].join('||');
}
function cloneResult(st){
  const items=restoreItems(st);
  return {
    cost:(st.cost||[0,0,0,0,0]).slice(),
    score:st.score||0,
    life:st.life??null,
    items:items.map(x=>({...x})),
    itemLen:itemLenOf(st),
    bits:st.bits ?? specialItemsBits(items),
    usedCost:st.usedCost ?? costSum(st.cost||[0,0,0,0,0]),
    ownedHpDelta:Number(st.ownedHpDelta||0)
  };
}
function getCachedResult(cacheKey){
  const hit=calcResultCache.get(cacheKey);
  return hit?cloneResult(hit):null;
}
function setCachedResult(cacheKey,result){
  if(calcResultCache.size>30){
    const first=calcResultCache.keys().next().value;
    calcResultCache.delete(first);
  }
  calcResultCache.set(cacheKey,cloneResult(result));
}
function currentCalcMode(){return 'high';}

function ensureCancelButton(){
  let cancelBtn=document.getElementById('cancelCalcBtn');
  if(cancelBtn) return cancelBtn;

  const calcBtn=document.getElementById('calcBtn');
  cancelBtn=document.createElement('button');
  cancelBtn.id='cancelCalcBtn';
  cancelBtn.type='button';
  cancelBtn.className='secondary';
  cancelBtn.textContent='キャンセル';
  cancelBtn.setAttribute('aria-label','計算をキャンセル');
  cancelBtn.setAttribute('aria-disabled','false');
  cancelBtn.style.display='none';
  cancelBtn.style.setProperty('pointer-events','auto','important');
  cancelBtn.style.setProperty('opacity','1','important');
  cancelBtn.style.setProperty('position','relative','important');
  cancelBtn.style.setProperty('z-index','2147483647','important');
  cancelBtn.style.setProperty('touch-action','manipulation','important');
  cancelBtn.style.setProperty('-webkit-tap-highlight-color','rgba(0,0,0,0)','important');
  cancelBtn.style.setProperty('background','#344054','important');
  cancelBtn.style.setProperty('color','#ffffff','important');
  cancelBtn.style.setProperty('border','2px solid #1d2939','important');
  cancelBtn.style.setProperty('box-shadow','0 3px 0 rgba(16,24,40,.22)','important');
  cancelBtn.style.setProperty('filter','none','important');
  cancelBtn.style.setProperty('font-weight','700','important');

  calcBtn.insertAdjacentElement('afterend',cancelBtn);

  const requestCancel=(ev)=>{
    ev?.preventDefault?.();
    ev?.stopPropagation?.();

    if(!isCalculating || cancelRequested) return;

    cancelRequested=true;
    if(activeCalcWorker){
      const reject=activeCalcWorkerReject;
      cleanupActiveWorker();
      if(reject) reject(new CalculationCancelledError());
    }
    cancelBtn.disabled=false;
    cancelBtn.setAttribute('aria-disabled','false');
    cancelBtn.textContent='キャンセル中…';
    cancelBtn.style.setProperty('background','#1d2939','important');
    cancelBtn.style.setProperty('color','#ffffff','important');
    cancelBtn.style.setProperty('opacity','1','important');
    cancelBtn.style.setProperty('filter','none','important');
  };

  cancelBtn.addEventListener('pointerdown',requestCancel,{passive:false});
  cancelBtn.addEventListener('touchstart',requestCancel,{passive:false});
  cancelBtn.addEventListener('click',requestCancel,{passive:false});

  return cancelBtn;
}


function selectedSuperState(){
  return typeof window.__PAWAADO_GET_SELECTED_SUPERS__==='function'
    ? window.__PAWAADO_GET_SELECTED_SUPERS__()
      .filter(row=>row?.name&&(Number(row.level)===1||Number(row.level)===2))
      .map(row=>({name:String(row.name),level:Number(row.level)}))
    : [];
}
function workerSpecialState(){
  const effective=new Map(
    [...specialState.entries()].map(([index,state])=>[
      String(index),
      {hint:Number(state?.hint||0),own:Number(state?.own||0)}
    ])
  );
  const selectedSupers=new Set(selectedSuperState().map(row=>String(row.name||'')).filter(Boolean));
  for(const superName of selectedSupers){
    for(const name of D.superPrerequisites?.[superName]||D.superResistances?.[superName]?.includes||[]){
      const index=specialNameIndex.get(String(name));
      if(index===undefined) continue;
      const key=String(index);
      const state=effective.get(key)||{hint:0,own:0};
      effective.set(key,{...state,own:1});
    }
  }
  return [...effective.entries()];
}
function buildWorkerPayload(exp){
  const basicValues={};
  for(const name of basicNames){
    basicValues[name]=Number(document.getElementById('basic_'+name)?.value||1);
  }
  return {
    academy:String(academy.value||''),
    job:String(job.value||''),
    attribute:String(attribute.value||''),
    exp:exp.slice(),
    basicValues,
    basicOwned:{...basicOwned},
    basicHints:{...basicHints},
    specialState:workerSpecialState(),
    selectedSupers:selectedSuperState(),
    candidateSkills:candidateChoiceList(),
    customConditions:{
      basicRules:Object.fromEntries(customBasicRules),
      requiredSpecialIndices:[...customRequiredSpecials],
      forbiddenSpecialIndices:[...customForbiddenSpecials],
      dualRequiredLevel:customDualRequiredLevel,
      dualForbiddenLevel:customDualForbiddenLevel,
      skillLevelRules:[...candidateSkillConditions].map(([key,mode])=>({...candidateRuleParts(key),mode}))
    }
  };
}
function cleanupActiveWorker(){
  if(activeCalcWorker){
    activeCalcWorker.terminate();
    activeCalcWorker=null;
  }
  activeCalcWorkerReject=null;
}
function ensureActiveCalcWorker(){
  if(activeCalcWorker) return activeCalcWorker;
  if(typeof Worker==='undefined'){
    throw new Error('このブラウザではWeb Workerを利用できません。');
  }
  activeCalcWorker=new Worker('./pawaado_worker.js?v=20261229-titan-breaker-fire-breath-1');
  return activeCalcWorker;
}
async function optimizeAsync(exp){
  await yieldToBrowser();

  const payload=buildWorkerPayload(exp);

  return await new Promise((resolve,reject)=>{
    const worker=ensureActiveCalcWorker();
    activeCalcWorkerReject=reject;

    const finishRequest=()=>{
      if(activeCalcWorkerReject===reject) activeCalcWorkerReject=null;
      worker.onmessage=null;
      worker.onerror=null;
    };

    worker.onmessage=(event)=>{
      const data=event.data||{};

      if(data.type==='result'){
        finishRequest();
        const result=data.result||{};
        const items=Array.isArray(result.items)?result.items:[];
        resolve({
          cost:Array.isArray(result.cost)?result.cost:[0,0,0,0,0],
          score:Number(result.score||0),
          life:result.life??null,
          items,
          itemLen:Number(result.itemLen||items.length),
          bits:specialItemsBits(items),
          usedCost:Number(result.usedCost??costSum(result.cost||[0,0,0,0,0])),
          ownedHpDelta:Number(result.ownedHpDelta||0)
        });
      }else if(data.type==='error'){
        finishRequest();
        const err=new Error(data.message||'Worker内で計算エラーが発生しました。');
        err.name=data.name||'WorkerError';
        reject(err);
      }
    };

    worker.onerror=(event)=>{
      finishRequest();
      cleanupActiveWorker();
      reject(new Error(event.message||'Workerの読み込みまたは実行に失敗しました。'));
    };

    worker.postMessage({type:'calculate',payload});
  });
}

function mergeBasicResultItems(items){
  const sorted=items.slice().sort((a,b)=>{
    const idxDiff=(a.idx??0)-(b.idx??0);
    if(idxDiff!==0) return idxDiff;
    return Number(a.from??0)-Number(b.from??0);
  });

  const merged=[];
  for(const item of sorted){
    const current={
      ...item,
      from:Number(item.from),
      to:Number(item.to)
    };
    const prev=merged[merged.length-1];

    if(prev &&
       prev.name===current.name &&
       Number(prev.idx??0)===Number(current.idx??0) &&
       Number(prev.to)===Number(current.from)){
      prev.to=current.to;
    }else{
      merged.push(current);
    }
  }
  return merged;
}
function resultTable(items,kind){
  let filtered=items.filter(x=>x.type===kind);
  if(kind==='special'){
    let chosenBits=EMPTY_BITS;
    filtered.forEach(x=>{ if(Number.isFinite(Number(x.idx))) chosenBits|=specialBit(Number(x.idx)); });
    filtered=filtered.filter(x=>{const ui=upperIndex(x.idx); return !(ui>=0 && (chosenBits & specialBit(ui))!==EMPTY_BITS);});
  }else if(kind==='basic'){
    filtered=mergeBasicResultItems(filtered);
  }else if(kind==='candidate'){
    // 最終到達Lv.だけでなく、今回の取得候補で増やしたLv.をすべて結果に表示する。
    // WorkerはLv.1→Lv.3を一度に取得できるため、結果の最終Lv.から段階を復元する。
    const last=new Map();
    for(const entry of filtered){
      if(!last.has(entry.name)||Number(entry.level)>Number(last.get(entry.name).level))
        last.set(entry.name,entry);
    }
    filtered=[...last.values()].flatMap(entry=>{
      const skill=skillByName.get(entry.name);
      if(!skill||!candidateHasLevels(skill))return [entry];
      const selected=candidateSkills.get(entry.name);
      const first=Number(selected?.minLevel??selected?.level??1);
      const final=Number(entry.level);
      if(!Number.isInteger(first)||!Number.isInteger(final)||first>final)return [entry];
      return skill.levels
        .filter(level=>Number(level.lv)>=first&&Number(level.lv)<=final)
        .map(level=>({...entry,level:Number(level.lv)}));
    });
  }

  if(!filtered.length) return '<p class="result-empty"><strong>追加なし</strong></p>';

  const sorted=filtered.sort((a,b)=>(a.idx??0)-(b.idx??0));
  const rows=sorted.map(c=>`<tr><td>${kind==='basic'?`${c.name} ${c.from} → ${c.to}`:kind==='candidate'?escapeCustomText(candidateHasLevels(skillByName.get(c.name))?c.name+' Lv.'+c.level:c.name):renderSkillName(c.name)}</td></tr>`).join('');
  const tableClass=kind==='basic'?'basic-result-table':'special-result-table';
  return `<table class="result-table ${tableClass}"><tbody>${rows}</tbody></table>`;
}
function validateInputs(){
  const errs=[];
  if(!academy.value) errs.push('アカデミー及びジョブを選択してください。');
  else if(!job.value) errs.push('ジョブを選択してください。');

  syncExpSamplesFromDom();
  const expErrs=[];

  expSamples.forEach((sample,index)=>{
    const rawValues=expNames.map(n=>sample[n]);
    const allBlank=rawValues.every(v=>v==='' || v==null);
    if(allBlank){
      expErrs.push(expSamples.length>1 ? `${sampleLabel(index)}の経験点を入力してください。` : '経験点を入力してください。');
      return;
    }

    expNames.forEach(n=>{
      const v=sample[n];
      if(v==='' || v==null){
        expErrs.push(`${sampleErrorPrefix(index)}${n}経験点を入力してください。`);
        return;
      }
      const num=Number(v);
      const max=expLimit(n);
      if(!Number.isFinite(num) || num<0) expErrs.push(`${sampleErrorPrefix(index)}${n}経験点は0以上の値を入力してください。`);
      if(num>max) expErrs.push(`${sampleErrorPrefix(index)}${n}経験点は${max}以下の値を入力してください。`);
    });
  });

  const validSampleValues=expSamples.map(sample=>{
    const rawValues=expNames.map(n=>sample[n]);
    if(rawValues.some(v=>v==='' || v==null)) return null;
    const values=rawValues.map(v=>Number(v));
    if(!values.every((v,i)=>Number.isFinite(v) && v>=0 && v<=expLimit(expNames[i]))) return null;
    return values;
  });

  for(let i=0;i<validSampleValues.length;i++){
    if(!validSampleValues[i]) continue;
    for(let j=i+1;j<validSampleValues.length;j++){
      if(!validSampleValues[j]) continue;
      const same=validSampleValues[i].every((value,k)=>value===validSampleValues[j][k]);
      if(same) expErrs.push(`${sampleLabelHtml(i)}と${sampleLabelHtml(j)}に同じ経験点が入力されています。`);
    }
  }

  if(expSamples.length>1){
    expNames.forEach(name=>{
      const v=plannedExp[name];
      if(v==='' || v==null) return;
      const num=Number(v);
      if(!Number.isFinite(num) || num<0) expErrs.push(`${name}の付与予定経験点は0以上の値を入力してください。`);
    });
  }

  errs.push(...expErrs);

  if(!hasAttribute()) errs.push('属性を選択してください。');
  if(!hasAcademyJob()){
    // 基本能力はアカデミー・ジョブ両方の選択後に入力可能になるため、
    // 未選択時は個別項目ではなくまとめて未入力を案内する。
    errs.push('基本能力を入力してください。');
  }else{
    const lim=limits();
    const basicStates=basicNames.map(name=>{
      const value=document.getElementById('basic_'+name)?.value;
      return {name,value,owned:!!basicOwned[name]};
    });
    const requiredBasics=basicStates.filter(item=>!item.owned);
    const missingBasics=requiredBasics.filter(item=>item.value==='' || item.value==null);
    // 上限値への到達などで「取得済」扱いになった能力も、入力済みとして数える。
    const anyBasicValue=basicStates.some(item=>item.owned || (item.value!=='' && item.value!=null));

    if(requiredBasics.length && missingBasics.length===requiredBasics.length && !anyBasicValue){
      errs.push('基本能力を入力してください。');
    }else{
      requiredBasics.forEach(item=>{
        if(item.value==='' || item.value==null){
          errs.push(`${item.name}を入力してください。`);
          return;
        }
        const num=Number(item.value);
        if(!Number.isFinite(num) || num<1) errs.push(`${item.name}は1以上の値を入力してください。`);
        if(lim[item.name]!=null && num>lim[item.name]) errs.push(`${item.name}は入力上限を超えています。`);
      });
    }
  }

  return errs;
}
























function sampleResultHtml(entry,index,multiple=false){
  const finalItems=restoreItems(entry.candidate);
  const remain=entry.exp.map((v,i)=>v-(entry.candidate.cost?.[i]||0));
  const inputSummary=expNames.map((n,i)=>`${n}${entry.exp[i]}`).join('／');
  const headerHtml=multiple
    ? `<h3 class="sample-result-title">${sampleLabelHtml(index)}${entry.isBest?' <span class="best-badge">最高</span>':''}</h3><p class="sample-input-summary">${inputSummary}</p>`
    : '';
  const scoreText=`+${Math.abs(Number(entry.scoreGain||0))}`;
  const remainHtml=expNames.map((n,i)=>`<div class="remain-item"><span class="remain-name">${n}</span><span class="remain-value">${remain[i]}</span></div>`).join('');
  return `<div class="sample-result ${multiple&&entry.isBest?'best-sample-result':''} ${multiple?'':'single-sample-result'}">
    ${headerHtml}
    <div class="result-block"><h3>基本能力</h3>${resultTable(finalItems,'basic')}</div>
    <div class="result-block"><h3>${job.value==='双剣士'?'特殊能力等':'特殊能力'}</h3>${resultTable(finalItems,'special')}</div>
    ${candidateChoiceList().length||candidateSkillConditions.size?`<div class="result-block"><h3>必殺技・パーティスキル・アクションスキル・超特殊能力</h3>${resultTable(finalItems,'candidate')}</div>`:''}
    <div class="result-block score-result-block"><h3>査定上昇量</h3><span class="score-gain">${scoreText}</span></div>
    <div class="result-block"><h3>残経験点</h3><div class="remain-grid">${remainHtml}</div></div>
  </div>`;
}
function rankedEntries(entries){
  return entries.slice().sort((a,b)=>
    Number(!!a.unavailable)-Number(!!b.unavailable) ||
    (a.unavailable?a.index-b.index:b.scoreGain-a.scoreGain || a.index-b.index));
}
function comparisonHtml(entries){
  if(entries.length<2) return '';
  const ranked=rankedEntries(entries);
  let rank=0;
  return `<div class="comparison-block"><table class="result-table comparison-table"><tbody>${ranked.map(entry=>{
    if(entry.unavailable)return `<tr class="unavailable-sample-row"><td>—</td><td>${sampleLabelHtml(entry.index)}</td><td>条件達成不可</td></tr>`;
    rank++;
    return `<tr class="${rank===1?'best-row':''}"><td>${rank}位</td><td>${sampleLabelHtml(entry.index)}</td><td>+${Math.abs(Number(entry.scoreGain||0))}</td></tr>`;
  }).join('')}</tbody></table></div>`;
}
function unavailableSampleHtml(entry){
  return `<div class="result-block unavailable-sample-result"><h3>${sampleLabelHtml(entry.index)}：条件達成不可</h3><p>${escapeCustomText(entry.reason||'指定した条件を満たせませんでした。')}</p></div>`;
}
function isCustomConstraintError(error){
  // 他のプログラム・Workerエラーは条件未達として隠さず、通常のエラー処理へ送る。
  return typeof error?.message==='string'&&error.message.startsWith('こだわり計算：');
}

function escapeCustomText(value){
  return String(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
}
const customBasicModes={above:'以上',exact:'固定',below:'以下'};
function clearCustomConditionsState(){
  customBasicRules.clear();
  customRequiredSpecials.clear();
  customForbiddenSpecials.clear();
  candidateSkillConditions.clear();
  customDualRequiredLevel=0;
  customDualForbiddenLevel=0;
  for(const [id,value] of [['customBasicName',''],['customBasicMode',''],['customSpecialName',''],['customSpecialMode',''],['customBasicValue',''],['customSkillName',''],['customSkillMode','']]){
    const el=document.getElementById(id); if(el)el.value=value;
  }
  showCustomMessage('');
}
function customConditionListHtml(kind){
  syncDualAttackMaster();
  const entries=kind==='basic'
    ? [...customBasicRules.entries()].map(([name,rule])=>({key:name,label:name+' '+rule.value+customBasicModes[rule.mode]}))
    : [...customRequiredSpecials].map(i=>({kind:'required',key:i,label:skillDisplayName(D.special[i][1])+'（取得する）'}))
      .concat([...customForbiddenSpecials].map(i=>({kind:'forbidden',key:i,label:skillDisplayName(D.special[i][1])+'（取得しない）'})));
  if(kind==='skill')return [...candidateSkillConditions.entries()].map(([key,mode])=>{
    const rule=candidateRuleOptions().find(option=>option.key===key);
    const parts=candidateRuleParts(key);
    return {key,label:(rule?.label||parts.name+' Lv.'+parts.level)+'（'+(mode==='required'?'取得する':'取得しない')+'）'};
  })
    .map(x=>'<li><span>'+escapeCustomText(x.label)+'</span><button type="button" class="custom-condition-remove" data-kind="skill" data-key="'+escapeCustomText(x.key)+'">×</button></li>').join('');
  if(kind==='special'){
    const name=String(dualAttackMaster?.skillName||'通常攻撃(双剣士)');
    if(customDualRequiredLevel)entries.push({kind:'dual-required',key:customDualRequiredLevel,label:name+' Lv.'+customDualRequiredLevel+'（取得する）'});
    if(customDualForbiddenLevel)entries.push({kind:'dual-forbidden',key:customDualForbiddenLevel,label:name+' Lv.'+customDualForbiddenLevel+'（取得しない）'});
  }
  return entries.map(x=>'<li><span>'+escapeCustomText(x.label)+'</span>'
    +'<button type="button" class="custom-condition-remove" data-kind="'+(x.kind||kind)+'" data-key="'+escapeCustomText(x.key)+'" aria-label="'+escapeCustomText(x.label)+'を削除">×</button></li>').join('');
}
function showCustomMessage(message){
  const node=document.getElementById('customCalcMessage');
  if(node)node.textContent=message||'';
}
function customSpecialAvailable(index){
  syncDualAttackMaster();
  const row=D.special[index];
  if(!row||specialOwned(index)||customRequiredSpecials.has(index)||customForbiddenSpecials.has(index))return false;
  if(normalAttackNames.has(String(row[1])))return false; // 専用通常攻撃はLv.候補で別管理
  const name=String(row[1]);
  // 必須にした特殊能力と相互排他のものは、続けて「取得する」に指定できない。
  for(const group of mutualGroups){
    if(!group.includes(name))continue;
    if(group.some(other=>other!==name&&customRequiredSpecials.has(specialNameIndex.get(other))))return false;
  }
  // ◎を必須にしたら、すでに内包される下位○は候補から外す。
  for(const required of customRequiredSpecials){
    if(String(D.special[required]?.[2]||'')===name)return false;
  }
  // ○を禁止にしたら、必須となるその○を前提に持つ上位◎も外す。
  if(row[2]&&customForbiddenSpecials.has(specialNameIndex.get(String(row[2]))))return false;
  return true;
}
function refreshCustomChoices(){
  const basic=document.getElementById('customBasicName');
  const special=document.getElementById('customSpecialName');
  if(!basic||!special)return;
  const ready=hasAcademyJob();
  // 特殊能力側はアカデミー・ジョブ・属性の3つがそろってから操作可能。
  const specialReady=ready&&hasSpecialAccess();
  const basicSelection=basic.value;
  const specialSelection=special.value;
  if(!dualAttackMaster){
    customDualRequiredLevel=0;customDualForbiddenLevel=0;
  }else{
    const ownedLevel=currentDualAttackLevel();
    if(customDualRequiredLevel&&customDualRequiredLevel<=ownedLevel)customDualRequiredLevel=0;
    if(customDualForbiddenLevel&&customDualForbiddenLevel<=ownedLevel)customDualForbiddenLevel=0;
  }
  basic.innerHTML='<option value="">基本能力を選択</option>'
    +basicNames.filter(name=>!customBasicRules.has(name))
      .map(name=>'<option value="'+escapeCustomText(name)+'">'+escapeCustomText(name)+'</option>').join('');
  basic.value=basicSelection;
  // 上の特殊能力欄で取得済みのもの・すでに条件指定したものを候補から除外する。
  for(const index of [...customRequiredSpecials,...customForbiddenSpecials]){
    if(specialOwned(index)||normalAttackNames.has(String(D.special[index]?.[1]))){
      customRequiredSpecials.delete(index);
      customForbiddenSpecials.delete(index);
    }
  }
  const dualOptions=specialReady&&dualAttackMaster
    ? Array.from({length:Number(dualAttackMaster.maxLevel)-Number(dualAttackMaster.initialLevel)},
        (_,i)=>Number(dualAttackMaster.initialLevel)+i+1)
      .filter(level=>dualCustomLevelAvailable(level))
      .map(level=>'<option value="dual:'+level+'">'+escapeCustomText(dualAttackMaster.skillName+' Lv.'+level)+'</option>').join('')
    : '';
  special.innerHTML='<option value="">特殊能力を選択</option>'
    +(specialReady?D.special.map((row,index)=>({name:skillDisplayName(row[1]),index}))
      .filter(({index})=>customSpecialAvailable(index))
      .map(({name,index})=>'<option value="'+index+'">'+escapeCustomText(name)+'</option>').join(''):'')
    +dualOptions;
  special.value=specialSelection;
  const card=document.getElementById('customCalcCard');
  card?.classList.toggle('is-locked',!ready);
  const skillSelect=document.getElementById('customSkillName');
  const skillMode=document.getElementById('customSkillMode');
  if(skillSelect){
    const selected=skillSelect.value;
    const options=candidateRuleOptions().filter(candidateRuleAvailable);
    skillSelect.innerHTML='<option value="">必殺技等を選択</option>'+options
      .map(x=>'<option value="'+escapeCustomText(x.key)+'">'+escapeCustomText(x.label)+'</option>').join('');
    skillSelect.value=options.some(x=>x.key===selected)?selected:'';
    skillSelect.disabled=!ready||isCalculating||options.length===0;
    const current=options.find(x=>x.key===skillSelect.value);
    const showMode=!!current?.range;
    const fixed=document.getElementById('customSkillFixedMode');
    const modeControl=document.getElementById('customSkillModeControl');
    // 未選択時は他の条件と同じプルダウン枠で「条件を選択」を表示。
    // 単独Lvだけ「取得する」固定、Lv.〜以降は取得する／取得しないを選択。
    if(fixed)fixed.hidden=!current||showMode;
    if(modeControl)modeControl.hidden=!!current&&!showMode;
    if(skillMode){
      if(!showMode)skillMode.value='';
      skillMode.disabled=!showMode||!ready||isCalculating;
    }
  }
  // こだわり条件の左側で能力名を選ぶまで、右側の「条件を選択」は無効。
  // ネイティブselectと画面に見えるカスタムボタンを両方同時に無効化する。
  const basicChosen=basic.value!=='' && [...basic.options].some(option=>option.value===basic.value);
  const specialChosen=special.value!=='' && [...special.options].some(option=>option.value===special.value);
  const controlEnabled={
    customBasicName:ready,
    customBasicMode:ready&&basicChosen,
    customBasicValue:ready&&basicChosen,
    customSpecialName:specialReady,
    customSpecialMode:specialReady&&specialChosen
  };
  for(const [id,canUse] of Object.entries(controlEnabled)){
    const el=document.getElementById(id);
    if(!el)continue;
    const disabled=!canUse||isCalculating;
    el.disabled=disabled;
    const visibleButton=document.getElementById(id+'SelectButton');
    if(visibleButton){
      visibleButton.disabled=disabled;
      visibleButton.setAttribute('aria-disabled',String(disabled));
      if(disabled){
        visibleButton.setAttribute('aria-expanded','false');
        const menu=document.getElementById(id+'CustomMenu');
        if(menu)menu.hidden=true;
        visibleButton.closest('.custom-select-control')?.classList.remove('is-open');
      }
    }
  }
}
function renderCustomConditions(){
  syncDualAttackMaster();
  refreshCustomChoices();
  // 自動追加・全解除でselect.valueを直接初期化した場合も、カスタム選択ボタンの表示を同期する。
  for(const [id,placeholder] of [
    ['customBasicName','基本能力を選択'],['customBasicMode','条件を選択'],
    ['customSpecialName','特殊能力を選択'],['customSpecialMode','条件を選択'],
    ['customSkillName','必殺技等を選択'],['customSkillMode','条件を選択']
  ]){
    const select=document.getElementById(id),label=document.getElementById(id+'SelectText');
    if(!select||!label)continue;
    const selected=select.options?.[select.selectedIndex];
    label.textContent=selected?.textContent||(select.value||placeholder);
  }
  for(const kind of ['basic','special','skill']){
    const target=document.getElementById('custom-'+kind+'-list');
    if(!target)continue;
    target.innerHTML=customConditionListHtml(kind);
    target.hidden=!target.innerHTML;
  }
  const has=customBasicRules.size||customRequiredSpecials.size||customForbiddenSpecials.size||customDualRequiredLevel||customDualForbiddenLevel||candidateSkillConditions.size;
  const clear=document.getElementById('customClearAll');
  if(clear){clear.hidden=!has;clear.disabled=!has||!hasAcademyJob()||isCalculating;}
}
function initCustomConditions(){
  const basic=document.getElementById('customBasicName');
  const special=document.getElementById('customSpecialName');
  const basicMode=document.getElementById('customBasicMode');
  const specialMode=document.getElementById('customSpecialMode');
  const value=document.getElementById('customBasicValue');
  const card=document.getElementById('customCalcCard');
  if(!basic||!special||!basicMode||!specialMode||!value||!card)return;
  const skill=document.getElementById('customSkillName');
  const skillMode=document.getElementById('customSkillMode');
  // 必要項目がそろったら追加。数値の入力途中に確定しないためinputではなくchangeで登録する。
  function autoAddBasic(){
    if(!hasAcademyJob()||isCalculating||!basic.value||!basicMode.value||value.value==='')return;
    const name=basic.value,target=Number(value.value),mode=basicMode.value;
    if(!basicNames.includes(name)||!Number.isInteger(target)||target<1||!customBasicModes[mode]){
      showCustomMessage('基本能力と、1以上の整数を指定してください。');return;
    }
    const cap=limits()[name];
    if(cap!=null&&target>cap){showCustomMessage(name+'の上限は'+cap+'です。');return;}
    const current=Number(document.getElementById('basic_'+name)?.value||1);
    if(mode!=='above'&&target<current){
      showCustomMessage(name+'の現在値'+current+'より小さく指定することはできません。');return;
    }
    customBasicRules.set(name,{value:target,mode});
    basic.value='';basicMode.value='';value.value='';
    showCustomMessage('');
    renderCustomConditions();
  }
  function autoAddSpecial(){
    if(!hasSpecialAccess()||isCalculating||special.value===''||!specialMode.value)return;
    const mode=specialMode.value;
    const dualMatch=/^dual:(\d+)$/.exec(special.value);
    if(dualMatch){
      const level=Number(dualMatch[1]);
      if((mode!=='required'&&mode!=='forbidden')||!dualCustomLevelAvailable(level)){
        showCustomMessage('この通常攻撃Lv.は条件に追加できません。');return;
      }
      if(mode==='required')customDualRequiredLevel=level;
      else customDualForbiddenLevel=level;
      special.value='';specialMode.value='';
      showCustomMessage('');
      renderCustomConditions();
      return;
    }
    const index=Number(special.value);
    if(!Number.isInteger(index)||!D.special[index]||(mode!=='required'&&mode!=='forbidden')||
      specialOwned(index)||index===dualSpecialIndex){
      showCustomMessage('この特殊能力は条件に追加できません。');return;
    }
    if(!customSpecialAvailable(index)){
      showCustomMessage('他のこだわり条件と両立しないか、すでに指定された能力です。');return;
    }
    (mode==='required'?customRequiredSpecials:customForbiddenSpecials).add(index);
    special.value='';specialMode.value='';
    showCustomMessage('');
    renderCustomConditions();
  }
  card.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!button||isCalculating)return;
    if(button.hasAttribute('data-kind')&&button.hasAttribute('data-key')){
      const kind=button.dataset.kind,key=button.dataset.key;
      if(kind==='basic')customBasicRules.delete(key);
      else if(kind==='required')customRequiredSpecials.delete(Number(key));
      else if(kind==='forbidden')customForbiddenSpecials.delete(Number(key));
      else if(kind==='dual-required')customDualRequiredLevel=0;
      else if(kind==='dual-forbidden')customDualForbiddenLevel=0;
      else if(kind==='skill')candidateSkillConditions.delete(key);
      showCustomMessage('');
      renderCustomConditions();
      return;
    }
    if(button.id==='customClearAll'){
      clearCustomConditionsState();
      renderCustomConditions();
    }
  });
  card.addEventListener('change',event=>{
    if(event.target===skill){
      if(!skill?.value||!hasAcademyJob()||isCalculating)return;
      const option=candidateRuleOptions().find(row=>row.key===skill.value);
      if(!option||candidateSkillConditions.has(option.key))return;
      if(option.range){
        if(skillMode)skillMode.value='';
        renderCustomConditions(); // 「以降」の選択だけ取得する／しないの切替を開く
        return;
      }
      candidateSkillConditions.set(option.key,'required'); // 単独Lvは従来どおり取得する固定
      skill.value='';
      showCustomMessage('');renderCustomConditions();
      return;
    }
    if(event.target===skillMode){
      const option=candidateRuleOptions().find(row=>row.key===skill?.value);
      const mode=skillMode?.value;
      if(!option?.range||!['required','forbidden'].includes(mode)||isCalculating)return;
      if(!candidateRuleCompatible(option.name,option.level,mode)){
        showCustomMessage(option.name+'の取得するLv.と取得しないLv.が矛盾しています。');
        skillMode.value='';
        renderCustomConditions();
        return;
      }
      candidateSkillConditions.set(option.key,mode);
      skill.value='';skillMode.value='';
      showCustomMessage('');renderCustomConditions();
      return;
    }
    if(event.target===basic){
      // 能力名が変わったら前の入力条件を引き継がず、有効/無効表示を更新する。
      basicMode.value='';value.value='';
      renderCustomConditions();
    }else if(event.target===special){
      specialMode.value='';
      renderCustomConditions();
    }else if(event.target===basicMode||event.target===value)autoAddBasic();
    else if(event.target===specialMode)autoAddSpecial();
  });
  // Enterでも数値を確定できるが、inputイベントでは登録しない。
  value.addEventListener('keydown',event=>{
    if(event.key!=='Enter')return;
    event.preventDefault();
    autoAddBasic();
  });
  document.addEventListener('pawaado:dual-attack-change',renderCustomConditions);
  renderCustomConditions();
}
function plannedExpNeedsConfirmation(){
  return expSamples.length>1 && expNames.some(name=>plannedExp[name]==='' || plannedExp[name]==null);
}
function confirmMissingPlannedExp(){
  const modal=document.getElementById('plannedExpConfirmModal');
  const yes=document.getElementById('plannedExpConfirmYes');
  const no=document.getElementById('plannedExpConfirmNo');
  if(!modal || !yes || !no) return Promise.resolve(false);

  const previousFocus=document.activeElement;
  modal.hidden=false;
  document.body.classList.add('modal-open');

  return new Promise(resolve=>{
    let settled=false;
    const finish=value=>{
      if(settled) return;
      settled=true;
      modal.hidden=true;
      document.body.classList.remove('modal-open');
      yes.removeEventListener('click',onYes);
      no.removeEventListener('click',onNo);
      document.removeEventListener('keydown',onKeyDown,true);
      previousFocus?.focus?.();
      resolve(value);
    };
    const onYes=()=>finish(true);
    const onNo=()=>finish(false);
    const onKeyDown=event=>{
      if(event.key==='Escape'){
        event.preventDefault();
        finish(false);
      }
    };
    yes.addEventListener('click',onYes);
    no.addEventListener('click',onNo);
    document.addEventListener('keydown',onKeyDown,true);
    no.focus();
  });
}

async function calc(){
  validateAllInline();

  const result=document.getElementById('result');
  const errs=validateInputs();
  if(errs.length){
    result.innerHTML=renderErrorBox(errs);
    return;
  }

  if(plannedExpNeedsConfirmation()){
    const proceed=await confirmMissingPlannedExp();
    if(!proceed) return;
  }

  const planned=expSamples.length>1?expNames.map(n=>Number(plannedExp[n]||0)):[0,0,0,0,0];
  const sampleExps=expSamples.map(sample=>expNames.map((n,i)=>Number(sample[n]||0)+planned[i]));
  const btn=document.getElementById('calcBtn');
  const cancelBtn=ensureCancelButton();

  const controls=[...document.querySelectorAll('button,input,select')];
  const disabledBeforeCalc=new Map(controls.map(el=>[el,!!el.disabled]));

  cancelRequested=false;
  isCalculating=true;
  document.body.classList.add('is-calculating');
  controls.forEach(el=>{
    if(el.id!=='calcBtn' && el.id!=='cancelCalcBtn') el.disabled=true;
  });

  btn.disabled=true;
  btn.textContent='計算中';
  cancelBtn.disabled=false;
  cancelBtn.textContent='キャンセル';
  cancelBtn.style.display='';
  cancelBtn.style.setProperty('pointer-events','auto','important');
  cancelBtn.style.setProperty('opacity','1','important');
  cancelBtn.style.setProperty('z-index','2147483647','important');
  cancelBtn.style.setProperty('background','#344054','important');
  cancelBtn.style.setProperty('color','#ffffff','important');
  cancelBtn.style.setProperty('border','2px solid #1d2939','important');
  cancelBtn.style.setProperty('box-shadow','0 3px 0 rgba(16,24,40,.22)','important');
  cancelBtn.style.setProperty('filter','none','important');
  result.innerHTML='';

  try{
    const entries=[];
    for(let index=0;index<sampleExps.length;index++){
      throwIfCancelled();
      const exp=sampleExps[index];
      btn.textContent=sampleExps.length===1?'計算中':`${sampleLabel(index)} 計算中`;
      const cacheKey=calcCacheKey(exp);
      let candidate;
      try{
        candidate=getCachedResult(cacheKey);
        if(!candidate){
          candidate=await optimizeAsync(exp);
          setCachedResult(cacheKey,candidate);
        }
      }catch(error){
        if(sampleExps.length<2||!isCustomConstraintError(error))throw error;
        // 条件に必要な経験点が足りないパターンだけ記録し、残りのパターンは計算を続ける。
        entries.push({index,exp,unavailable:true,reason:error.message,isBest:false});
        btn.textContent=`${index+1}/${sampleExps.length} 完了`;
        await yieldToBrowser();
        continue;
      }
      entries.push({
        index,
        exp,
        candidate,
        scoreGain:finalizeScore(candidate.score),
        isBest:false
      });
      btn.textContent=`${index+1}/${sampleExps.length} 完了`;
      await yieldToBrowser();
    }

    const achievable=entries.filter(entry=>!entry.unavailable);
    const maxScore=achievable.length?Math.max(...achievable.map(x=>x.scoreGain)):null;
    entries.forEach(x=>{x.isBest=!x.unavailable&&x.scoreGain===maxScore;});
    const multiple=entries.length>1;
    const displayEntries=multiple?rankedEntries(entries):entries;
    result.innerHTML=comparisonHtml(entries)
      +displayEntries.map(entry=>entry.unavailable?unavailableSampleHtml(entry):sampleResultHtml(entry,entry.index,multiple)).join('');
    animateResultCard();
  }catch(err){
    if(err?.name==='CalculationCancelledError'){
      result.innerHTML=`<div class="result-block"><p>計算をキャンセルしました。</p><p>条件を変更して、もう一度「計算する」を押してください。</p></div>`;
    }else{
      const name=err?.name||'Error';
      const message=err?.message||'原因不明のエラーです';
      result.innerHTML=renderErrorBox(['計算中にエラーが発生しました。',name,message]);
      console.error(err);
    }
  }finally{
    cleanupActiveWorker();
    isCalculating=false;
    document.body.classList.remove('is-calculating');
    for(const [el,wasDisabled] of disabledBeforeCalc){
      if(el.isConnected) el.disabled=wasDisabled;
    }
    job.disabled=!academy.value;
    updateInputAvailabilityUI();
    basicNames.forEach(n=>applyBasicVisual(n));
    D.special.forEach((_,i)=>applySkillVisual(i));
    renderExp();
    btn.disabled=false;
    btn.textContent='計算する';
    renderCustomConditions();
    cancelBtn.disabled=false;
    cancelBtn.textContent='キャンセル';
    cancelBtn.style.display='none';
    cancelRequested=false;
  }
}


function setupUsageModal(){
  const modal=document.getElementById('usageModal');
  const openBtn=document.getElementById('usageBtn');
  const closeBtn=document.getElementById('usageCloseBtn');
  if(!modal || !openBtn || !closeBtn) return;

  let previousFocus=null;
  const openModal=()=>{
    previousFocus=document.activeElement;
    modal.hidden=false;
    document.body.classList.add('modal-open');
    closeBtn.focus();
  };
  const closeModal=()=>{
    if(modal.hidden) return;
    modal.hidden=true;
    document.body.classList.remove('modal-open');
    if(previousFocus && typeof previousFocus.focus==='function') previousFocus.focus();
  };

  openBtn.addEventListener('click',openModal);
  closeBtn.addEventListener('click',closeModal);
  modal.addEventListener('click',e=>{
    if(e.target?.dataset?.modalClose==='true') closeModal();
  });
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape' && !modal.hidden) closeModal();
  });
}

function resetAll(){
  pendingPhotoAbilities=null;pendingPhotoBasics=null;pendingSuperPrerequisites.clear();
  expSamples=[Object.fromEntries(expNames.map(n=>[n,'']))];
  plannedExp=Object.fromEntries(expNames.map(n=>[n,'']));
  document.querySelectorAll('input[type="number"]').forEach(i=>{i.value='';});

  academy.value='';
  updateJobs();

  Object.keys(basicOwned).forEach(k=>basicOwned[k]=false);
  Object.keys(basicHints).forEach(k=>basicHints[k]=0);

  specialState.clear();
  candidateSkills.clear();candidateSkillConditions.clear();
  clearCustomConditionsState();
  renderCustomConditions();
  calcResultCache.clear();

  renderExp();
  updateResultTitle();
  renderBasic();
  renderSpecials();
  applyCurrentJobTheme();
  refreshCandidateUI();

  document.getElementById('result').textContent='';
}


function applyPendingPhotoBasics(){
  if(!pendingPhotoBasics||!hasAcademyJob())return false;
  const row=D.academies.find(r=>r[0]===academy.value&&r[1]===job.value);
  if(!row)return false;
  basicNames.forEach((name,index)=>{
    const value=pendingPhotoBasics[name];
    const valid=Number.isInteger(value)&&value>=1&&value<=Number(row[index+2]);
    const input=document.getElementById('basic_'+name);
    if(input)input.value=valid?String(value):'';
    basicHints[name]=0;basicOwned[name]=false;applyBasicVisual(name);
  });
  pendingPhotoBasics=null;
  return true;
}

function applySuperIncludedSpecials(superName){
  for(const name of D.superPrerequisites?.[String(superName||'')]||D.superResistances?.[String(superName||'')]?.includes||[]){
    const index=specialNameIndex.get(String(name));
    if(index!==undefined)setSpecialOwned(index,true);
  }
}
window.__PAWAADO_APPLY_SUPER_INCLUDED_SPECIALS__=superName=>{
  if(!hasSpecialAccess()){pendingSuperPrerequisites.add(String(superName||''));return;}
  applySuperIncludedSpecials(superName);
};

window.__PAWAADO_IMPORT_TRAINING_PHOTOS__=patterns=>{
  if(isCalculating) throw new Error('計算が終わってから読み込んでください。');
  const rows=(patterns||[]).slice(0,MAX_EXP_SAMPLES).filter(p=>p&&p.exp);
  if(!rows.length) throw new Error('練習画像の経験点を読み取れませんでした。');
  expSamples=rows.map(p=>Object.fromEntries(expNames.map(n=>{
    const value=p.exp[n];
    return [n,value==null?'':String(Math.max(0,Math.round(Number(value))))];
  })));
  renderExp();
  validateAllInline();
  calcResultCache.clear();
  document.getElementById('result').textContent='';
  document.dispatchEvent(new Event('change',{bubbles:true}));
};

function applyRecognizedPhotoAbilities(data,{replace=false}={}){
  const hasAttribute=hasSpecialAccess();
  const explicitPairMarks=data.explicitPairMarks||{};
  const owned=new Set(hasAttribute?(data.specials||[]):[]);

  // 通常特殊能力は属性が確定した場合だけ反映する。未確定なら誤った火・風・水を登録せず保留。
  if(hasAttribute){
    pendingPhotoAbilities=null;
    if(replace){specialState.clear();renderSpecials();}
    for(const [stem,mark] of Object.entries(explicitPairMarks)){
      owned.delete(stem+'○');owned.delete(stem+'◎');
      if(mark==='◎'){owned.add(stem+'○');owned.add(stem+'◎');}
      else if(mark==='○')owned.add(stem+'○');
    }
  }

  // 超特殊能力の査定に必要なのはジョブのみ。属性の有無とは独立して処理する。
  const confirmedSupers=(data.supers||[]).filter(entry=>
    (entry.confirmed===true||entry.inferred===true)&&(entry.level===1||entry.level===2)
  );

  // 下位能力は通常特殊能力なので、属性確定後だけ補完する。
  if(hasAttribute){
    for(const entry of confirmedSupers){
      for(const name of D.superPrerequisites?.[entry.name]||D.superResistances?.[entry.name]?.includes||[])owned.add(name);
    }
    for(const name of owned){const i=specialNameIndex.get(name);if(i!==undefined)setSpecialOwned(i,true);}
  }

  const variableScoreSupers=confirmedSupers.filter(entry=>{
    const def=D.superResistances?.[entry.name]||D.superScoreRules?.[entry.name];
    if(!def)return false;
    const additiveTypes=new Set(D.resistanceRules?.additiveTypes||[]);
    const variable=Boolean(D.superScoreRules?.[entry.name]||def.types?.some(type=>!additiveTypes.has(type)));
    return variable&&(D.superJobEligible(def,data.job)||D.superJobEligible(def,job.value));
  });

  // 属性未確定の通常特殊能力、またはジョブ未確定の超特殊能力が残る場合だけ再処理用に保持。
  const needsAttribute=!hasAttribute&&((data.specials||[]).length||Object.keys(explicitPairMarks).length);
  const needsJob=!hasAcademyJob()&&(data.supers||[]).length;
  pendingPhotoAbilities=(needsAttribute||needsJob)?{data,options:{replace}}:null;

  // ジョブが確定していれば、属性未選択でも超特殊能力を反映する。
  if(hasAcademyJob()&&(replace||variableScoreSupers.length))window.__PAWAADO_SET_SUPERS__?.(variableScoreSupers);
  return {owned:[...owned],confirmedSupers,resistanceSupers:variableScoreSupers,variableScoreSupers,
    deferred:Boolean(needsAttribute||needsJob)};
}

window.__PAWAADO_IMPORT_IDENTITY_ONLY__=data=>{
  if(isCalculating)throw new Error('計算が終わってから読み込んでください。');
  const academyName=String(data?.academy||'');
  const jobName=String(data?.job||'');
  if(jobsByAcademy[academyName]){
    academy.value=academyName;
    academy.dispatchEvent(new Event('change',{bubbles:true}));
    if(jobsByAcademy[academyName].includes(jobName)){
      job.value=jobName;
      job.dispatchEvent(new Event('change',{bubbles:true}));
      if(VALID_ATTRIBUTES.has(data?.attribute)){
        attribute.value=data.attribute;
        attribute.dispatchEvent(new Event('change',{bubbles:true}));
      }
    }
  }
  calcResultCache.clear();
  validateAllInline();
  document.dispatchEvent(new Event('change',{bubbles:true}));
};

window.__PAWAADO_IMPORT_ABILITIES_ONLY__=data=>{
  if(isCalculating)throw new Error('計算が終わってから読み込んでください。');
  applyRecognizedPhotoAbilities(data,{replace:false});
  calcResultCache.clear();
  validateAllInline();
  document.getElementById('result').textContent='';
  document.dispatchEvent(new Event('change',{bubbles:true}));
};

window.__PAWAADO_IMPORT_PHOTO__=data=>{
  if(isCalculating) throw new Error('計算が終わってから読み込んでください。');
  pendingPhotoBasics=null;
  const academyName=String(data?.academy||'');
  const detectedAcademyValid=!!jobsByAcademy[academyName];
  const targetAcademy=detectedAcademyValid?academyName:String(academy.value||'');
  const jobName=String(data?.job||'');
  const detectedJobValid=detectedAcademyValid&&jobsByAcademy[academyName].includes(jobName);
  const targetJob=detectedAcademyValid?(detectedJobValid?jobName:''):String(job.value||'');
  const validJob=!!jobsByAcademy[targetAcademy]?.includes(targetJob);
  const row=validJob?D.academies.find(r=>r[0]===targetAcademy&&r[1]===targetJob):null;
  const max=targetAcademy==='ブートレインアカデミー'?BOOTRAIN_EXP_LIMITS:Object.fromEntries(expNames.map(n=>[n,targetAcademy==='アクアバレルアカデミー'?2000:(targetAcademy?DEFAULT_EXP_LIMIT:2000)]));
  const warnings=Array.isArray(data.warnings)?data.warnings:(data.warnings=[]);
  const addWarning=message=>{if(message&&!warnings.includes(message))warnings.push(message);};

  // まず確定できた項目を反映し、1項目の未読で全入力を止めない。
  if(detectedAcademyValid){
    academy.value=academyName;
    academy.dispatchEvent(new Event('change',{bubbles:true}));
    if(detectedJobValid){
      job.value=jobName;
      job.dispatchEvent(new Event('change',{bubbles:true}));
    }else{
      job.value='';
      addWarning('ジョブを特定できなかったため、ジョブ依存の基本能力入力は保留しました。ジョブ選択後に読み取り値を反映します。');
    }
  }else{
    addWarning('アカデミーを画像から特定できませんでした。経験点など読み取れた項目を入力し、アカデミーは確認してください。');
  }
  if(VALID_ATTRIBUTES.has(data.attribute)){
    attribute.value=data.attribute;
    attribute.dispatchEvent(new Event('change',{bubbles:true}));
  }

  const hasTrainingPatterns=Array.isArray(data.trainingPatterns)&&data.trainingPatterns.length>0;
  const expRow={};
  let validExpCount=0;
  for(const n of expNames){
    const value=data.exp?.[n];
    const valid=Number.isInteger(value)&&value>=0&&value<=Number(max[n]);
    expRow[n]=valid?String(value):'';
    if(valid)validExpCount++;
  }
  if(validExpCount){
    expSamples=[expRow];
    renderExp();
  }
  if(validExpCount<expNames.length&&!hasTrainingPatterns){
    addWarning('経験点を一部読み取れませんでした。経験点を確認してください。');
  }
  const overLimit=expNames.filter(n=>Number.isInteger(data.exp?.[n])&&data.exp[n]>Number(max[n]));
  if(overLimit.length)addWarning('経験点が保持上限を超えている項目があります。経験点を確認してください。');

  let validBasicCount=0;
  if(row&&data.dataScreens>0){
    pendingPhotoBasics=null;
    basicNames.forEach((n,i)=>{
      basicHints[n]=0;
      basicOwned[n]=false;
      const value=data.basic?.[n];
      const valid=Number.isInteger(value)&&value>=1&&value<=Number(row[i+2]);
      const input=document.getElementById('basic_'+n);
      if(input)input.value=valid?String(value):'';
      if(valid)validBasicCount++;
      applyBasicVisual(n);
    });
  }else if(data.dataScreens>0){
    pendingPhotoBasics=data.basic||null;
  }
  if(row&&data.dataScreens>0&&validBasicCount<basicNames.length){
    // 項目名まで示した警告と、抽象的な「基本能力を一部...」を重複表示しない。
    const alreadyDetailed=warnings.some(message=>basicNames.some(name=>
      message.includes(name+'を画像比較で読み取れませんでした') ||
      message.includes(name+'の読み取り値が画像間で一致しません')
    ));
    if(!alreadyDetailed)addWarning('基本能力を一部読み取れませんでした。基本能力を確認してください。');
  }

  if(data.dataScreens>0&&validJob&&(targetJob==='双剣士'||targetJob==='オーブストライカー')){
    // ジョブ専用「通常攻撃」は通常の特殊能力とは別枠で、画像から読んだLvを反映する。
    const dualLevel=Number(data.dualAttackLevel);
    window.__PAWAADO_SET_DUAL_ATTACK__?.(Number.isInteger(dualLevel)&&dualLevel>=1&&dualLevel<=6?dualLevel:1,0);
  }
  if(data.dataScreens>0)applyRecognizedPhotoAbilities(data,{replace:true});
  calcResultCache.clear();validateAllInline();
  document.getElementById('result').textContent='';
  document.dispatchEvent(new Event('change',{bubbles:true}));
};

document.getElementById('calcBtn').addEventListener('click',calc);
document.getElementById('resetBtn').addEventListener('click',resetAll);
document.getElementById('topResetBtn').addEventListener('click',resetAll);
ensureCancelButton();
setupUsageModal();
removeTemporaryVersionDisplay();
initAcademies(); renderExp(); renderBasic(); renderSpecials(); initSkillCandidates(); initCustomConditions(); validateAllInline();
})();
