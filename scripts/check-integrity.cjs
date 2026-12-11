'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..');process.chdir(root);
const names=fs.readdirSync(root).filter(n=>/\.(js|html|css)$/.test(n));
const read=n=>fs.readFileSync(n,'utf8');
const sources=Object.fromEntries(names.map(n=>[n,read(n)]));
const refs=[];
for(const [name,source] of Object.entries(sources)){
 if(name.endsWith('.js'))new vm.Script(source,{filename:name});
 if(name.endsWith('.html'))for(const m of source.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)){if(m[1].trim())new vm.Script(m[1],{filename:name+' (inline)'});}
 for(const m of source.matchAll(/(?:src=|href=|importScripts\(|fetch\(|new Worker\()["']([^"']+)["']/g)){
  const url=m[1];if(/^(?:[a-z]+:|\/\/|#)/i.test(url)||url.includes('${'))continue;
  const file=url.split(/[?#]/)[0].replace(/^\.\//,'');if(!file)continue;
  assert(fs.existsSync(file),`${name}: missing ${url}`);refs.push({from:name,file,url});
 }
}
const mainStyle=sources['style.css'];
assert(!/<style(?:\s[^>]*)?>/i.test(sources['index.html']),'index.html must not contain inline style blocks; main-page styles belong in style.css');
assert(!/basicIconMap|ability-name-svg|magicWandShaft|durability-shield-icon/.test(sources['script.js']),'script.js contains hidden/dead basic ability icon generation');
assert.equal((mainStyle.match(/{/g)||[]).length,(mainStyle.match(/}/g)||[]).length,'style.css: brace count mismatch');
for(const dead of ['--paper-deep:','--leather:','--bronze:','--line-soft:','--green:','--green-light:','--blue:','--red:','section-heading-with-action','select-game-arrow','disabled-note','note-title','note-no-break','button.small']) assert(!mainStyle.includes(dead),`style.css: removed/dead style returned: ${dead}`);
const photo=sources['photo_import.js'];
// Guard removal of abandoned comparison artifacts.
for(const obsolete of ['AI_BENCHMARK.md','ai-lab.html','ai_models_probe.js','ai_probe.js','tests/ai-probe.test.cjs'])
 assert(!fs.existsSync(obsolete),`unused experiment file remains: ${obsolete}`);
for(const obsolete of ['comparePhotos','photoCompare','comparisonScreens','ensureCompareAi','buildAiComparisonHtml'])
 assert(!photo.includes(obsolete),`unused comparison reference remains: ${obsolete}`);
for(const [,name] of photo.matchAll(/matchesTemplate\(image,'([^']+)'/g))assert(fs.existsSync(`assets/${name}.png`),`dynamic template missing: ${name}`);
const references=photo.match(/const REFERENCES=(\[.*?\]);/)[1];
for(const [,file] of vm.runInNewContext(references))assert(fs.existsSync(`assets/academies/${file}.png`),`academy template missing: ${file}`);
const photoVersion=photo.match(/const PHOTO_IMPORT_BUILD='([^']+)'/)[1];
assert.equal(refs.find(r=>r.file==='photo_import.js').url.split('?v=')[1],photoVersion,'photo build/cache mismatch');
const workerVersion=sources['resistance_patch.js'].match(/const PATCH_VERSION='([^']+)'/)[1];
const dataContext={window:{}};new vm.Script(sources['data.js'],{filename:'data.js'}).runInNewContext(dataContext);
new vm.Script(sources['skill_master.js'],{filename:'skill_master.js'}).runInNewContext(dataContext);
assert(!fs.existsSync('skill_rankings_data.js'),'unused ranking snapshot should not exist');
const data=dataContext.window.PAWAADO_DATA,resistanceRules=data.resistanceRules;
const partySkill=data.skillRankings.skills.find(skill=>skill.name==='強烈な叩きつけ');
assert(partySkill&&partySkill.category==='パーティスキル','skill_master.js: 強烈な叩きつけ party skill missing');
assert.equal(partySkill.levels.length,1,'party skill must not have ability levels');
assert.equal(partySkill.levels[0].condition,'','party skill must not have an acquisition condition');
assert.deepEqual(Array.from(partySkill.levels[0].cost),[130,130,260,130,0],'party skill costs must match the observed image');
assert(sources['script.js'].includes("const candidateCategoryOrder=['必殺技','パーティスキル','アクションスキル','超特殊能力']"),'script.js: party skill category order missing');
assert(sources['skill_rankings.css'].includes('.skill-category-party'),'skill_rankings.css: party skill color missing');
assert(!Object.prototype.hasOwnProperty.call(data,'attributes'),'data.js: abandoned attribute selector data returned');
assert(sources['index.html'].includes('id="attribute"'),'index.html: attribute selector missing');
assert(sources['index.html'].indexOf('id="skillCandidatesCard"')>0&&
  sources['index.html'].indexOf('id="skillCandidatesCard"')<sources['index.html'].indexOf('id="customCalcCard"'),
  'index.html: unacquired skills section must come immediately before custom conditions');
assert(sources['index.html'].includes('id="customSkillName"')&&
  sources['index.html'].includes('class="custom-skill-required"')&&
  sources['index.html'].includes('id="customSkillMode"')&&
  sources['script.js'].includes("candidateSkillConditions.set(option.key,'required')"),
  'index.html: ordinary skill levels must be required-only, while Lv.以降 can choose required/forbidden');
assert(sources['skill_master.js'].includes('window.PAWAADO_DATA.skillHintCosts = '),'skill_master.js: verified hint cost table missing');
assert(sources['script.js'].includes('candidateSkills:candidateChoiceList()'),'script.js: worker must receive chosen skills');
assert(sources['pawaado_worker.js'].includes('function workerCandidateActions('),'pawaado_worker.js: skill action optimizer missing');
assert(sources['pawaado_worker_resistance.js'].includes('function dynamicCandidateSkillGain('),'pawaado_worker_resistance.js: resistance compaction integration missing');
assert(sources['index.html'].includes('attributeSelectButton'),'index.html: attribute custom dropdown missing');
assert(sources['script.js'].includes("getElementById('attribute')"),'script.js: attribute controller missing');
assert(sources['script.js'].includes('function hasSpecialAccess()'),'script.js: special ability attribute guard missing');
assert(sources['script.js'].includes('skillDisplayName(D.special[i][1])'),'script.js: attribute-dependent attack label missing');
assert(sources['photo_import.js'].includes('function dataAttributeByIcon('),'photo_import.js: attribute icon recognition missing');
assert(sources['script.js'].includes('function hasSpecialAccess(){return hasAttribute();}'),'script.js: attribute alone must unlock special abilities');
assert(sources['rankings.html'].includes('<th>備考</th>'),'rankings.html: note column missing');
assert(sources['skill_rankings.js'].includes('<th>備考</th>'),'skill_rankings.js: skill note column missing');
assert(!sources['resistance_patch.js'].includes("createElement('style')"),'resistance_patch.js must contain behavior only; resistance appearance belongs in style.css');
for(const selector of ['.extra-resistance-list{','.super-controls{','.extra-resistance-group-remove{'])assert(mainStyle.includes(selector),`style.css: resistance UI style missing: ${selector}`);
assert(sources['photo_import.js'].includes('DATA_JOB_GRAY_TEMPLATES'),'photo_import.js: ability-data job icon templates missing');
assert(sources['photo_import.js'].includes('function dataJobByIcon('),'photo_import.js: ability-data job icon recognition missing');
assert(sources['photo_import.js'].includes("const directJob=abilityUpIdentity.job&&!abilityUpIdentity.candidate?abilityUpIdentity.job:"),'photo_import.js: only exact ability-up job text should override corroborating evidence');
assert(sources['photo_import.js'].includes("if(jobResult.job){abilityUpIdentity.job=jobResult.job;abilityUpIdentity.candidate=!!jobResult.candidate;}"),'photo_import.js: exact and candidate ability-up job reads must be tracked separately');
assert(sources['photo_import.js'].includes('const hasCharacterScreens=hasData||hasAbilityUp'),'photo_import.js: every recognized screen must be partially imported without requiring its paired screen');
assert(sources['photo_import.js'].includes('EXTRA_ABILITY_MASKS_20261002_IMG1011'),'photo_import.js: IMG_1011 regression templates missing');
assert(sources['photo_import.js'].includes('EXTRA_ABILITY_MASKS_20261003_IMG1049'),'photo_import.js: IMG_1049 regression templates missing');
assert(sources['photo_import.js'].includes('superCell:isSuperAbilityCellByColor(yellow)'),'photo_import.js: long gold super cells must use the relaxed color classifier');
assert(sources['photo_import.js'].includes('const mark=shapeMark||pairMarkByImage'),'photo_import.js: explicit ○/◎ shape must outrank full-cell mark matching');
assert(sources['photo_import.js'].includes('markHint=shapeMark||visualMark'),'photo_import.js: fallback ○/◎ shape must outrank full-cell mark matching');
assert(sources['photo_import.js'].includes('function sourcePixelCrop('),'photo_import.js: source-resolution ○/◎ crop missing');
assert(sources['photo_import.js'].includes('mark.width=(ex-sx)*zoom'),'photo_import.js: source ○/◎ mark must be enlarged before shape classification');
assert(sources['photo_import.js'].includes('const shape=sourceMark||visualMark||exactPairMark'),'photo_import.js: source ○/◎ shape must outrank same-name and full-cell fallback');
assert(sources['photo_import.js'].includes('if(!abilityUpIdentity.job||abilityUpIdentity.candidate){'),'photo_import.js: job icon must corroborate a partial ability-up OCR candidate');
assert(sources['script.js'].includes("(entry.confirmed===true||entry.inferred===true)&&(entry.level===1||entry.level===2)"),'script.js: only confirmed or explicitly inferred super names with known Lv may affect input');
assert(sources['script.js'].includes('for(const entry of confirmedSupers)'),'script.js: lower prerequisites must come only from confirmed supers');
assert(sources['photo_import.js'].includes("if(cell.superCell)return '';"),'photo_import.js: super image matching must not use relaxed fallback');
assert(sources['photo_import.js'].includes('suggestedSuper:best.name'),'photo_import.js: uncertain super may be suggested but not entered');
assert(!sources['photo_import.js'].includes("SUPER_NAMES.includes('烈')&&/[烈珠科杏吾]/"),'photo_import.js: guessed 烈 recognition returned');
assert(sources['photo_import.js'].includes('if(entry.confirmed!==true&&entry.inferred!==true)continue;'),'photo_import.js: super must be confirmed or explicitly inferred');
assert(sources['photo_import.js'].includes('s.level=null;'),'photo_import.js: conflicting super Lv must become unresolved');
assert(sources['script.js'].includes("raw==='〜攻撃'||raw==='～攻撃'")&&sources['script.js'].includes("attribute.value.slice(0,1)+'攻撃'"),'script.js: generic elemental attack must be displayed as selected attribute');
const basicRankingNote=sources['rankings.html'].split('<section class="notes">')[1]?.split('</section>')[0]||'';
assert(!basicRankingNote.includes('コツLv0で比較しています'),'rankings.html: removed generic hint note must not return to basic ranking');
assert(sources['rankings.html'].includes('汎用の必殺技・アクションスキルはコツなし、パーティスキル・固有技・超特殊能力はコツLv.1で計算しています。'),'rankings.html: skill ranking hint bases must appear in the notes');
assert(!sources['rankings.html'].includes('換算した参考値です'),'rankings.html: obsolete estimated skill experience note must be removed');
assert(sources['skill_rankings.js'].includes("skill.category==='超特殊能力'||skill.category==='パーティスキル'||skill.kind==='固有'?1:0"),'skill_rankings.js: unique finishers/actions must use observed tip Lv1 cost');
assert(sources['skill_rankings.js'].includes('function rankingCost('),'skill_rankings.js: source costs must be used directly');
assert(!sources['skill_rankings.js'].includes('costRatioByTip'),'skill_rankings.js: reverse cost estimation must not return');
assert(!sources['rankings.html'].includes('～攻撃は火攻撃、風攻撃、水攻撃のいずれかを指します。'),'rankings.html: generic elemental attack note must be removed');
assert(sources['rankings.html'].includes("const names=name==='〜攻撃'?['火攻撃','風攻撃','水攻撃']:[name];"),'rankings.html: elemental attacks must be expanded in 火→風→水 order');
const healingHeart=(data.special||[]).find(row=>String(row[1])==='癒やしの心');
assert(healingHeart,'data.js: 癒やしの心 missing');
assert.equal(Number(healingHeart[11]),0.01,'data.js: 癒やしの心 HP rate must be 1%');
assert.equal(Number(healingHeart[12]||0),0,'data.js: 癒やしの心 physical fixed score must be 0');
assert.equal(Number(healingHeart[13]||0),0,'data.js: 癒やしの心 magic fixed score must be 0');
assert.equal(Number(healingHeart[14]||0),90,'data.js: 癒やしの心 priest fixed score must be 90');
assert(resistanceRules&&resistanceRules.scorePerPercent&&resistanceRules.directEffects&&Array.isArray(resistanceRules.pairSources),'data.js: resistanceRules missing');
const specialNames=new Set((data.special||[]).map(row=>String(row[1]||'')));
assert.equal(JSON.stringify(data.superScoreRules?.['タフネス']?.hpRates),JSON.stringify([0.07,0.17]),'data.js: タフネス upper-only HP rates');
assert.equal(JSON.stringify(data.superPrerequisites?.['タフネス']),JSON.stringify(['忍耐']),'data.js: タフネス lower 忍耐');
assert.equal(JSON.stringify(data.superScoreRules?.['そよかぜの加護']?.hpRates),JSON.stringify([0.11,0.22]),'data.js: そよかぜの加護 HP rates');
assert.equal(JSON.stringify(data.superScoreRules?.['大真面目']?.hpRates),JSON.stringify([0.06,0.10]),'data.js: 大真面目 HP rates');
assert.equal(JSON.stringify(data.superScoreRules?.['鉄壁の盾']?.hpRates),JSON.stringify([0.10,0.20]),'data.js: 鉄壁の盾 HP rates');
assert.equal(data.superScoreRules?.['鉄壁の盾']?.job,'重戦士','data.js: 鉄壁の盾 must be 重戦士-only');
const checkEffect=(name,type,value)=>{assert(specialNames.has(name),`data.js: unknown resistance skill ${name}`);assert(Object.prototype.hasOwnProperty.call(resistanceRules.scorePerPercent,type),`data.js: unknown resistance type ${type} for ${name}`);assert(Number.isFinite(Number(value))&&Number(value)!==0,`data.js: invalid resistance value for ${name}`);};
for(const pair of resistanceRules.pairSources){for(const type of pair.types||[pair.type]){checkEffect(pair.lower,type,pair.lowerValue);checkEffect(pair.upper,type,Number(pair.upperValue)-Number(pair.lowerValue));}}
for(const [name,effects] of Object.entries(resistanceRules.directEffects))for(const [type,value] of effects)checkEffect(name,type,value);
for(const [job,effects] of Object.entries(resistanceRules.jobDefaults||{}))for(const [type,value] of Object.entries(effects)){assert(Object.prototype.hasOwnProperty.call(resistanceRules.scorePerPercent,type),`data.js: unknown job resistance type ${type} for ${job}`);assert(Number.isFinite(Number(value))&&Number(value)!==0,`data.js: invalid job resistance for ${job}`);}
for(const [name,def] of Object.entries(data.superResistances||{})){for(const type of def.types||[])assert(Object.prototype.hasOwnProperty.call(resistanceRules.scorePerPercent,type),`data.js: unknown super resistance type ${type} for ${name}`);for(const included of def.includes||[])assert(specialNames.has(String(included)),`data.js: unknown included lower ability ${included} for ${name}`);}
assert(sources['pawaado_worker_resistance.js'].includes('D.resistanceRules'),'resistance worker must use data.js resistanceRules');
assert(sources['rankings.html'].includes('D.resistanceRules'),'rankings must use data.js resistanceRules');
assert(!sources['resistance_patch.js'].includes('window.Map=TrackedMap'),'resistance_patch.js must not replace global Map');
assert(!sources['resistance_patch.js'].includes('PAWAADO_EFFECT_RULES'),'resistance_patch.js contains duplicated/dead effect rules');
assert(!sources['resistance_patch.js'].includes('syncUsageNoteOnly'),'resistance_patch.js must not overwrite usage notes');
assert(sources['resistance_patch.js'].includes("value=event.target.value?'2':''"),'manual super selection must default to Lv2');
assert(sources['script.js'].includes('D.superPrerequisites?.[superName]||D.superResistances?.[superName]?.includes'),'script worker payload must include lower abilities implied by selected supers');
assert(sources['script.js'].includes('selectedSupers:selectedSuperState()'),'script worker payload must include selected variable-score supers');
assert(sources['pawaado_worker.js'].includes('gain+=selectedSuperHpDelta(oldHp,newHp)'),'worker life gain must include selected super HP delta');
assert(sources['pawaado_worker.js'].includes('workerSelectedSupers=normalizeSelectedSupers(payload.selectedSupers||[])'),'worker must apply selected super state');
assert(sources['photo_import.js'].includes('EXTRA_ABILITY_MASKS_20261003_IMG1052_1059'),'photo_import.js: IMG_1052/1059 HP-super templates missing');
assert(sources['photo_import.js'].includes('EXTRA_ABILITY_MASKS_20261003_IMG1064'),'photo_import.js: IMG_1064 鉄壁の盾 template missing');
assert(sources['photo_import.js'].includes('EXTRA_ABILITY_MASKS_20261003_IMG1076'),'photo_import.js: IMG_1076 対ドラゴンタートル◎ template missing');
assert((sources['photo_import.js'].match(/"生存本能":\[(.*?)\],"護身の構え"/s)?.[1].match(/"[^"]+"/g)||[]).length===4,'photo_import.js: partial mask fragments must stay removed');
assert(!/IGNORED_SUPER_IMAGE_NAMES[^\n]*(?:タフネス|そよかぜの加護|鉄壁の盾)/.test(sources['photo_import.js']),'photo_import.js: variable-score supers must not remain ignored');
assert(sources['pawaado_worker.js'].includes("if(!D.superJobEligible(def,job.value))continue;"),'worker must use job-family-aware eligibility for supers');
assert(sources['resistance_patch.js'].includes('査定が変動する超特殊能力'),'variable-score super UI title missing');
assert(!sources['resistance_patch.js'].includes('class="super-note"')&&!sources['resistance_patch.js'].includes("querySelector('.super-note')")&&!sources['resistance_patch.js'].includes('下位能力込みの合計値です。'),'super-included-lower note must not appear in UI');
assert(sources['script.js'].includes('__PAWAADO_APPLY_SUPER_INCLUDED_SPECIALS__'),'script must expose super-to-lower ownership sync');
assert(sources['script.js'].includes('__PAWAADO_REMOVE_SUPERS_REQUIRING_SPECIAL__'),'script must remove an upper super when an included lower ability is manually removed');
assert(sources['resistance_patch.js'].includes('__PAWAADO_REMOVE_SUPERS_REQUIRING_SPECIAL__'),'resistance UI must expose lower-to-super removal sync');
assert(sources['resistance_patch.js'].includes('__PAWAADO_APPLY_SUPER_INCLUDED_SPECIALS__'),'resistance UI must apply lower abilities for selected supers');
assert(!sources['script.js'].includes("addEventListener('pawaado-super-change'"),'legacy one-way super ownership event must stay removed');
assert(sources['academy_runtime.js'].includes('__PAWAADO_DUAL_ATTACK_SIGNATURE__'),'dual attack UI must expose cache identity');
assert(sources['academy_runtime.js'].includes('for(let level=DUAL.initialLevel;level<=maxShown;level++)'),'dual attack UI must show initial Lv1 row');
assert(sources['academy_runtime.js'].includes('dual-level-badge">Lv.${level}'),'dual attack UI must display Lv. punctuation');
assert(sources['resistance_patch.js'].includes('super-level-label">Lv.</span>'),'variable-score super UI must display Lv. punctuation');
assert(sources['rankings.html'].includes('ability:`${attack.skillName} Lv.${lv}`'),'ranking dual levels must display Lv. punctuation');
assert(sources['photo_import.js'].includes('const colorValue=trainingGainColorNumber(image,y,kind)'),'training gains must inspect colored digits');
assert(sources['photo_import.js'].includes("const softBlueBubble=kind==='blue'&&Number.isInteger(colorValue)&&trainingBubbleRatio(image,y,kind)>.12"),'faint blue gains must require both digit and bubble-background signals');
assert(sources['script.js'].includes("'dualAttack:'+dualPart"),'calculation cache key must include dual attack level/hint');
assert(sources['script.js'].includes('disabledBeforeCalc'),'calculation must restore prior disabled states');
assert(!sources['script.js'].includes("querySelectorAll('button,input,select').forEach(el=>{el.disabled=false;})"),'calculation must not blindly enable every control');
assert.equal((sources['resistance_patch.js'].match(/function removeSupersRequiringSpecial\(/g)||[]).length,1,'resistance_patch.js must define one lower-to-super remover');
assert.equal((sources['academy_runtime.js'].match(/__PAWAADO_DUAL_ATTACK_SIGNATURE__/g)||[]).length,1,'academy_runtime.js must expose one dual cache signature getter');
assert(!/^\s*async\s*$/m.test(sources['script.js']),'script.js contains an orphan async keyword');
assert(!sources['script.js'].includes('function prune('),'script.js must not contain the removed browser-side optimizer');
assert(!sources['script.js'].includes('function itemForSpecialIndex('),'script.js must not contain the removed browser-side special candidate engine');
assert(!sources['script.js'].includes('MIXED_BRANCH_NORMAL'),'script.js must not contain removed mixed-search tuning constants');
for(const deadName of ['TARGET_DEBUG','function optimizeMixedAsync','function optimizeSpecialsForLife','function buildBasicStates']){
 assert(!sources['script.js'].includes(deadName),`script.js: obsolete local calculation/debug code remained: ${deadName}`);
}
const skillWorkerVersion=sources['pawaado_worker.js'].split('data.js?v=')[1]?.split("'")[0];
assert(skillWorkerVersion,'pawaado_worker.js: skill data asset version missing');
for(const r of refs.filter(r=>['pawaado_worker.js','resistance_patch.js'].includes(r.file))){
 const expected=r.file==='pawaado_worker.js'&&r.from==='script.js'?skillWorkerVersion:workerVersion;
 assert.equal(r.url.split('?v=')[1],expected,`${r.from}: worker cache mismatch`);
}
const baseIndex=process.argv.indexOf('--base');
if(baseIndex>=0){
 const base=process.argv[baseIndex+1];assert(base,'--base needs a commit');
 const oldFiles=cp.execFileSync('git',['ls-tree','--name-only',base],{encoding:'utf8'}).trim().split('\n');
 for(const file of names.filter(n=>/\.(js|css)$/.test(n)&&oldFiles.includes(n))){
  const old=cp.execFileSync('git',['show',`${base}:${file}`],{encoding:'utf8'});if(old===sources[file])continue;
  for(const ref of refs.filter(r=>r.file===file)){
   assert(ref.url.includes('?v='),`${ref.from}: ${file} needs a cache version`);
   if(oldFiles.includes(ref.from)){
    const before=cp.execFileSync('git',['show',`${base}:${ref.from}`],{encoding:'utf8'});
    assert(!before.includes(ref.url),`${ref.from}: changed ${file}, but cache version was not updated`);
   }
  }
 }
}
// Run the actual resistance loader against the actual worker source; stale patch anchors must fail CI.
(async()=>{
 const messages=[],c={console,setTimeout,clearTimeout,performance};c.self=c;c.window=c;vm.createContext(c);
 c.postMessage=m=>messages.push(m);c.importScripts=(...urls)=>urls.forEach(url=>vm.runInContext(read(url.split('?')[0]),c));
 c.fetch=async()=>({ok:true,text:async()=>sources['pawaado_worker.js']});
 vm.runInContext(sources['pawaado_worker_resistance.js'],c);
 c.onmessage({data:{type:'calculate',payload:{academy:'パワフルアカデミー',job:'剣士',exp:[0,0,0,0,0]}}});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(messages.length,1);assert.equal(messages[0].type,'result',messages[0].message);assert.equal(messages[0].result.score,0);
 console.log('PASS: JS syntax, local/dynamic references, cache versions, resistance worker startup'+(baseIndex>=0?', changed-file cache propagation':''));
})().catch(e=>{console.error(e);process.exitCode=1});
