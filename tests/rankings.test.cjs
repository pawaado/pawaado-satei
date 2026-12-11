'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
function load(html=fs.readFileSync(process.env.RANKINGS_SOURCE||path.join(root,'rankings.html'),'utf8'),data=true){
 const elements={rankingRoot:{innerHTML:''},basicHpNote:{textContent:''},basicResistanceNote:{textContent:''}};
 const tabs=["剣士系統","重戦士系統","弓使い系統","魔法使い系統","僧侶系統","魔闘士系統"].map(group=>({dataset:{group},attrs:{},setAttribute(k,v){this.attrs[k]=v},addEventListener(t,fn){this.click=fn}}));
 const c={document:{getElementById:id=>elements[id],querySelectorAll:()=>tabs},scrollTo(){}};c.window=c;vm.createContext(c);
 if(data)vm.runInContext(fs.readFileSync(path.join(root,'data.js'),'utf8'),c);
 const script=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).filter(x=>x.trim()).join('\n');
 vm.runInContext(script.replace(/\}\)\(\);\s*$/, 'window.audit={allItems,basicItems,specialItems,groupDefs,referenceHp,resistanceImpactSkills};})();'),c);
 return {c,tabs,elements};
}
test('all groups have finite, unique, correctly ordered rankings',()=>{
 const {c}=load();for(const g of Object.keys(c.audit.groupDefs)){
  const rows=c.audit.allItems(g);assert(rows.length>100);assert.equal(new Set(rows.map(r=>r.ability)).size,rows.length);
  rows.forEach((r,i)=>{assert.equal(r.rank,i+1);assert(Number.isFinite(r.score)&&Number.isFinite(r.eff)&&r.exp>0);assert(Math.abs(r.eff-r.score/r.exp)<1e-12);
   if(i){const prev=rows[i-1];const pe=Math.round(prev.eff*1000),ce=Math.round(r.eff*1000);assert(pe>=ce);if(pe===ce){assert(prev.score>=r.score-1e-9);if(Math.abs(prev.score-r.score)<=1e-9){assert(prev.exp<=r.exp+1e-9);if(Math.abs(prev.exp-r.exp)<=1e-9)assert(prev.gameOrder<r.gameOrder);}}}
  });
 }
});
test('special scores/costs match master data, zero scores are excluded, dual levels only appear in physical group',()=>{
 const {c}=load();const d=c.PAWAADO_DATA;
 for(const [g,def] of Object.entries(c.audit.groupDefs)){
  const rows=c.audit.specialItems(g);
  for(const s of d.special){if((d.academyMaster?.academies||[]).some(a=>a.dualAttack?.skillName===s[1]))continue;const score=Number(s[11])?Number(s[def.fixedIndex]||0)+c.audit.referenceHp(g)*Number(s[11]):Number(s[def.scoreIndex]||0)+d.rankingSpecialResistanceAdjustment(def.jobs[0],s[1]);const exp=s.slice(3,8).reduce((a,v)=>a+Number(v||0),0);const names=s[1]==='〜攻撃'?['火攻撃','風攻撃','水攻撃']:[s[1]];for(const name of names){const item=rows.find(r=>r.ability===name||r.ability===name+' ※HP依存');if(score===0||exp<=0){assert(!item);continue;}assert(item,name);assert.equal(item.score,score);assert.equal(item.exp,exp);}}
  const dual=rows.filter(r=>r.ability.startsWith('通常攻撃(双剣士)'));assert.equal(dual.length,g==='剣士系統'?5:0);
 }
});
test('tab clicks render each group and expose a single pressed state',()=>{
 const {c,tabs,elements}=load();for(const tab of tabs){tab.click();assert.equal(tabs.filter(t=>t.attrs['aria-pressed']==='true').length,1);assert.equal(tab.attrs['aria-pressed'],'true');assert.equal((elements.rankingRoot.innerHTML.match(/<tr class=/g)||[]).length,c.audit.allItems(tab.dataset.group).length);assert(elements.rankingRoot.innerHTML.includes('ranking-resistance-marker'));}
});
test('resistance-impact markers are derived from canonical data rules',()=>{
 const {c}=load();const rules=c.PAWAADO_DATA.resistanceRules;
 const additive=new Set(rules.additiveTypes||[]);
  const expected=new Set([
    ...(rules.pairSources||[]).filter(x=>(x.types||[x.type]).some(t=>!additive.has(t))).flatMap(x=>[x.lower,x.upper]),
    ...Object.entries(rules.directEffects||{}).filter(([,effects])=>effects.some(([type])=>!additive.has(type))).map(([name])=>name)
  ]);
  for(const name of ['免疫強化','意志','ガッツ','生命管理'])assert(!expected.has(name),name+' must have fixed appraisal');
 assert.deepEqual([...c.audit.resistanceImpactSkills].sort(),[...expected].sort());
});
test('HP-based rankings consistently use family life references and avoid raw HP values',()=>{
 const {c}=load();for(const [group,hp] of Object.entries({'剣士系統':3605,'重戦士系統':4540,'弓使い系統':3605,'魔法使い系統':2273,'僧侶系統':5475,'魔闘士系統':4540}))assert.equal(c.audit.referenceHp(group),hp);
 const html=fs.readFileSync(process.env.RANKINGS_SOURCE||path.join(root,'rankings.html'),'utf8');
 assert(html.includes('HP依存の特殊能力は生命力110の状態で計算しています。'));
 assert(html.includes('HP依存の超特殊能力は生命力110の状態で計算しています。'),'skill rankings use the same life reference');
 assert(!html.includes('HP1925'));
 assert(!html.includes('referenceHpNote'));assert(!html.includes('skillReferenceHpNote'));
 assert(load(undefined,false).elements.rankingRoot.innerHTML.includes('読み込めませんでした'));
});
test('ranking notes use the renamed section and do not describe the expanded elemental attack',()=>{
 const html=fs.readFileSync(process.env.RANKINGS_SOURCE||path.join(root,'rankings.html'),'utf8');
 assert.equal((html.match(/<h2>注記<\/h2>/g)||[]).length,2);
 assert(!html.includes('基本能力は各ジョブ系統で取得可能な上限まで掲載しています（未確認区間を除く）。'));
 assert(!html.includes('～攻撃は火攻撃、風攻撃、水攻撃のいずれかを指します。'));
 const basicNotes=html.split('<section class="notes">')[1]?.split('</section>')[0]||'';
 assert(!basicNotes.includes('コツLv0で比較しています'));
 assert(html.includes('汎用の必殺技・アクションスキルはコツなし、固有の必殺技、アクションスキルとパーティスキル、超特殊能力はコツLv.1で計算しています。'));
 assert(!html.includes('コツLv2から換算した参考値'));
 assert(html.includes('data-group="僧侶系統" aria-pressed="false">僧侶系統</button>'));
});
test('generic 〜攻撃 becomes three independently ranked rows ordered 火→風→水',()=>{
 const {c}=load();const master=c.PAWAADO_DATA.special.find(x=>x[1]==='〜攻撃');
 assert(master,'elemental attack should remain one entry in data.js');
 const elemental=['火攻撃','風攻撃','水攻撃'];
 for(const group of Object.keys(c.audit.groupDefs)){
  const ranked=c.audit.allItems(group);
  const matched=ranked.filter(x=>elemental.includes(x.ability));
  assert.deepEqual(Array.from(matched,x=>x.ability),elemental,group);
  assert.equal(ranked.some(x=>x.ability==='〜攻撃'||x.ability==='～攻撃'),false,group);
  const expectedScore=c.audit.specialItems(group).find(x=>x.ability==='火攻撃').score;
  const exp=master.slice(3,8).reduce((sum,n)=>sum+Number(n||0),0);
  for(let k=0;k<3;k++){
   const item=matched[k];assert.equal(item.score,expectedScore);assert.equal(item.exp,exp);
   if(k>0)assert.equal(item.rank,matched[k-1].rank+1);
  }
 }
});
test('display tab switches do not alter ranking numbers, experience, or ordering',()=>{
 const {c,tabs}=load();
 const groups=Object.keys(c.audit.groupDefs);
 const before=Object.fromEntries(groups.map(group=>[group,JSON.stringify(c.audit.allItems(group))]));
 // Re-rendering the current ranking UI must not mutate the calculations or their order.
 for(let repeat=0;repeat<3;repeat++){
  for(const tab of tabs){
   tab.click();
   for(const group of groups){
    assert.equal(JSON.stringify(c.audit.allItems(group)),before[group],group+' changed after '+tab.dataset.group+' render');
   }
  }
 }
});

test('target-specific fractional scores are preserved in rankings',()=>{
 const {c}=load();
 for(const [name,group,index] of [
  ['対ヌメリン◎','剣士系統',8],
  ['対ウンディーネ◎','魔闘士系統',9],
  ['対ウンディーネ◎','僧侶系統',10]
 ]){
  const ability=c.PAWAADO_DATA.special.find(row=>row[1]===name);
  assert(ability,`missing skill: ${name}`);
  assert.equal(ability[index],4.5,`${name}: ${group} source score`);
  const ranked=c.audit.allItems(group).find(row=>row.ability===name);
  assert(ranked,`missing ranking: ${name} / ${group}`);
  assert.equal(ranked.score,4.5,`${name}: ${group} ranking score`);
  assert.equal(ranked.eff,4.5/ranked.exp);
 }
});

test('both ranking note blocks use the requested resistance wording',()=>{
 const html=fs.readFileSync(process.env.RANKINGS_SOURCE||path.join(root,'rankings.html'),'utf8');
 assert(html.includes('耐性に影響する特殊能力は他の耐性に影響するものを除いた状態で計算しています。'));
 assert(html.includes('id="skillRankNoteSingle"')&&html.includes('id="skillRankNoteTotal"'),'skill notes switch by display mode');
 assert(!html.includes('重戦士のジョブ固有耐性を含めず'));
 assert(!html.includes('重戦士の固有耐性や他の耐性系能力'));
});
test('skill ranking table font sizes match the basic ranking table',()=>{
 const html=fs.readFileSync(process.env.RANKINGS_SOURCE||path.join(root,'rankings.html'),'utf8');
 const css=fs.readFileSync(path.join(root,'skill_rankings.css'),'utf8');
 assert(html.includes('td{font-size:12px;background:#fff}'));
 assert(html.includes('font-size:12px;') && css.includes('#skillRankingRoot th{font-size:12px;'));
 for(const selector of ['#skillRankingRoot td{font-size:12px;', '.skill-row-title{display:block;flex:0 1 auto;min-width:0;font-weight:600;font-size:12px;', '.skill-level{display:block;flex:0 0 auto;font-size:9px;line-height:1.4;', '.skill-row-detail{font-size:13px;', '#skillRankingRoot td.skill-rank-eff{font-size:12px;font-weight:800}', '#skillRankingRoot td.skill-rank-score,#skillRankingRoot td.skill-rank-exp{font-size:12px;font-weight:600}'])assert(css.includes(selector),selector);
});

test('basic ranking selected class uses the same yellow family-tab style as skills',()=>{
 const html=fs.readFileSync(path.join(root,'rankings.html'),'utf8');
 const css=fs.readFileSync(path.join(root,'skill_rankings.css'),'utf8');
 assert(html.includes('.tab[aria-pressed="true"]{color:#563614;background:#ffe39b;box-shadow:0 2px 0 rgba(161,112,21,.20)}'));
 assert(css.includes('.skill-job-tab[aria-pressed="true"]{background:#ffe39b;color:#563614;box-shadow:0 2px 0 rgba(161,112,21,.20)}'));
 assert(html.includes('.tab{font-size:12px;padding:12px 2px}'));
});

test('basic ability column matches skill name width while keeping efficiency and score in the same viewport',()=>{
 const html=fs.readFileSync(process.env.RANKINGS_SOURCE||path.join(root,'rankings.html'),'utf8');
 const css=fs.readFileSync(path.join(root,'skill_rankings.css'),'utf8');
 const base=html.match(/col\.rank\{width:(\d+)px\} col\.name\{width:(\d+)px\} col\.eff\{width:(\d+)px\} col\.score\{width:(\d+)px\}/);
 assert(base,'basic ranking columns must be specified');
 const skill=Object.fromEntries([...css.matchAll(/#skillRankingRoot \.(rank|name|eff|score)-col\{width:(\d+)px\}/g)].map(m=>[m[1],Number(m[2])]));
 assert.equal(Number(base[2]),224);
 assert.deepEqual(base.slice(1).map(Number),[skill.rank,skill.name,skill.eff,skill.score]);
 assert.equal(base.slice(1).reduce((sum,v)=>sum+Number(v),0),365);
 assert(html.includes('min-width:499px'));
  assert(html.includes('.table-wrap{overflow-x:auto;'));
  assert(css.includes('#skillRankingRoot{overflow-x:auto;'));
 assert(html.includes('th,td{border:1px solid #4d9ec0;padding:9px 3px;vertical-align:middle}'));
});

test('efficiency column headers stay on one line in both ranking views without changing body font or widths',()=>{
 const html=fs.readFileSync(process.env.RANKINGS_SOURCE||path.join(root,'rankings.html'),'utf8');
 const css=fs.readFileSync(path.join(root,'skill_rankings.css'),'utf8');
 for(const spec of [
  {text:html,selector:'#rankingRoot th:nth-child(3){white-space:nowrap;padding-left:0;padding-right:0;letter-spacing:-.5px;}'},
  {text:css,selector:'#skillRankingRoot th:nth-child(3){white-space:nowrap;padding-left:0;padding-right:0;letter-spacing:-.5px}'}
 ])assert(spec.text.includes(spec.selector));
 assert(html.includes('col.rank{width:31px} col.name{width:224px} col.eff{width:61px} col.score{width:49px}'));
 assert(css.includes('#skillRankingRoot .name-col{width:224px}'));
 assert(css.includes('#skillRankingRoot .eff-col{width:61px}'));
 assert(css.includes('#skillRankingRoot td.skill-rank-eff{font-size:12px;font-weight:800}'));
});

test('physical power 110–145 rankings use verified steps grouped at milestones',()=>{
 const {c,tabs,elements}=load();
 const expected=[
  ['パワー 110→120',1183,2100],
  ['パワー 120→130',1183,2500],
  ['パワー 130→140',1183,2500],
  ['パワー 140→145',580,1450]
 ];
 const rows=c.audit.allItems('弓使い系統');
 for(const [name,score,exp] of expected){
  const r=rows.find(x=>x.ability===name);
  assert(r,'missing '+name);assert.equal(r.score,score);assert.equal(r.exp,exp);
  assert(Math.abs(r.eff-score/exp)<1e-12);
 }
 for(const group of ['魔闘士系統','僧侶系統']){
  assert(!c.audit.basicItems(group).some(x=>expected.some(([name])=>x.ability===name)));
 }
 tabs[2].click();for(const [name] of expected)assert(elements.rankingRoot.innerHTML.includes(name));
 const D=c.PAWAADO_DATA;
 const at=(t,v)=>t.find(x=>{const [a,b]=x[0].split('→').map(Number);return a<=v&&v<b;});
 for(const [from,to,vec,score] of [
  [110,119,[1080,180,630,0,0],1044],
  [119,120,[120,20,70,0,0],139],
  [120,129,[1278,225,747,0,0],1044],
  [129,130,[142,25,83,0,0],139],
  [130,139,[1278,225,747,0,0],1044],
  [139,140,[142,25,83,0,0],139],
  [140,145,[825,145,480,0,0],580]
 ]){
  const actual=[0,0,0,0,0];let gained=0;
  for(let n=from;n<to;n++){
   const cst=at(D.powerCost,n),scr=at(D.powerPhysicalScore,n);
   assert(cst&&scr,'power '+n+' is covered');
   for(let i=0;i<5;i++)actual[i]+=cst[i+1];
   const [a,b]=scr[0].split('→').map(Number);gained+=scr[1]/(b-a);
  }
  assert.deepEqual(actual,vec,from+'→'+to+' cost');
  assert(Math.abs(gained-score)<1e-9,from+'→'+to+' appraisal');
 }
});

 test('Aqua Barrel caps are independent of verified score coverage',()=>{
 const {c}=load(),D=c.PAWAADO_DATA;
 const rows=D.academies.filter(r=>r[0]==='アクアバレルアカデミー').map(r=>Array.from(r.slice(1)));
 assert.deepEqual(JSON.parse(JSON.stringify(rows)),[["弓使い",110,145,80,140,95,105],["僧侶",130,80,145,105,110,105],["魔闘士",120,80,145,130,100,100],["オーブストライカー",125,80,155,155,105,105]]);
 assert(c.audit.basicItems('弓使い系統').some(r=>r.ability==='パワー 140→145'));
 assert(c.audit.basicItems('魔闘士系統').some(r=>r.ability==='魔力 120→130'));
 assert(!c.audit.basicItems('魔闘士系統').some(r=>r.ability==='魔力 125→155'));
 });

test('Power ranking respects each job-group maximum and keeps 140–145 as one row',()=>{
 const {c}=load();
 for(const [group,maximum] of [['弓使い系統',145],['魔闘士系統',90],['僧侶系統',80]]){
  const rows=c.audit.basicItems(group).filter(x=>x.ability.startsWith('パワー '));
  assert.equal(Math.max(...rows.map(x=>Number(x.ability.split('→')[1]))),maximum);
  assert(!rows.some(x=>x.ability.includes('142')));
  if(group==='僧侶系統'){const r=rows.find(x=>x.ability==='パワー 70→80');assert(r);assert.equal(r.score,184);assert.equal(r.exp,730);}
  if(group==='弓使い系統'){const r=rows.find(x=>x.ability==='パワー 140→145');assert(r);assert.equal(r.score,580);assert.equal(r.exp,1450);}
 }
});

 test('Aqua Barrel expands every basic ability ranking to the verified group maximum',()=>{
 const {c}=load();
 const maxima={'剣士系統':[110,130,70,120,100,95],'重戦士系統':[120,70,66,65,115,115],'弓使い系統':[110,145,80,140,95,105],'魔法使い系統':[95,65,116,105,75,95],'僧侶系統':[130,80,145,105,110,105],'魔闘士系統':[125,90,155,155,105,105]};
 const names=['生命力','パワー','魔力','器用さ','耐久力','精神力'];
 for(const [group,limits] of Object.entries(maxima)){
  const rows=c.audit.basicItems(group);
  names.forEach((name,i)=>{
   const intervals=rows.filter(r=>r.ability.startsWith(name+' ')).map(r=>r.ability.slice(name.length+1).split('→').map(Number));
   assert.equal(Math.max(...intervals.map(x=>x[1])),limits[i],group+' '+name);
   for(const [from,to] of intervals){assert(to-from<=10,group+' '+name+' '+from+'→'+to);assert(to<=limits[i]);}
   assert.equal(intervals.reduce((n,[a,b])=>n+b-a,0),limits[i]-1,group+' '+name+' continuous coverage');
  });
 }
 const physical=c.audit.basicItems('弓使い系統');
 for(const label of ['器用さ 120→130','器用さ 130→140','魔力 70→80','パワー 140→145'])assert(physical.some(r=>r.ability===label),label);
 });

test('family HP references update each HP-dependent basic skill without changing fixed components',()=>{
 const {c}=load();
 const expected={'忍耐':108.15,'生存本能':180.25,'頑丈な体':180.25,'護身の構え':180.25,'癒やしの心':36.05};
 for(const group of Object.keys(c.audit.groupDefs))for(const [name,score] of Object.entries(expected)){
  const row=c.audit.specialItems(group).find(r=>r.ability===name+' ※HP依存');assert(row,name);
  assert(Math.abs(row.score-(score*({'剣士系統':3605,'重戦士系統':4540,'弓使い系統':3605,'魔法使い系統':2273,'僧侶系統':5475,'魔闘士系統':4540}[group]/3605)+(group==='僧侶系統'&&name==='癒やしの心'?90:0)))<1e-8,name+' '+group);
 }
});

test('heavy warrior defaults use the same compressed tenth-rounded resistance deltas as worker',()=>{
 const {c}=load(),D=c.PAWAADO_DATA;
 const heavy=c.audit.specialItems('重戦士系統'),bow=c.audit.specialItems('弓使い系統');
 const score=(rows,name)=>rows.find(r=>r.ability===name)?.score;
 for(const name of ['物理防御○','物理防御◎','魔法防御○','魔法防御◎','ケガしにくさ○','ケガしにくさ◎'])assert.equal(score(heavy,name),140,name);
 assert.equal(score(heavy,'がむしゃら'),score(bow,'がむしゃら')+14);
 assert.equal(score(heavy,'ヒーラー魂'),score(bow,'ヒーラー魂')+7);
 assert.equal(D.rankingSpecialResistanceAdjustment('剣士','がむしゃら'),0);
 assert.equal(D.rankingSuperResistanceAdjustment('重戦士','対魔の盾',0),-7);
 assert.equal(D.rankingSuperResistanceAdjustment('重戦士','対魔の盾',1),-7);
});

test('basic notes follow selected family and only heavy warrior mentions innate resistance',()=>{
 const {c,tabs,elements}=load();
 const expected={'剣士系統':110,'重戦士系統':120,'弓使い系統':110,'魔法使い系統':95,'僧侶系統':130,'魔闘士系統':120};
 for(const tab of tabs){tab.click();const g=tab.dataset.group;assert.equal(elements.basicHpNote.textContent,'HP依存の特殊能力は生命力'+expected[g]+'の状態で計算しています。');assert.equal(elements.basicResistanceNote.textContent,g==='重戦士系統'?"耐性に影響する特殊能力は重戦士の初期耐性（物理、魔法攻撃耐性2%）のみを含め、他の耐性に影響するものを除いた状態で計算しています。":"耐性に影響する特殊能力は他の耐性に影響するものを除いた状態で計算しています。");}
});

 test('priest life 120 to 130 uses measured HP appraisal and experience',()=>{
 const {c}=load(),D=c.PAWAADO_DATA;
 const row=c.audit.basicItems('僧侶系統').find(r=>r.ability==='生命力 120→130');
 assert(row);assert.equal(row.score,935);assert.equal(row.exp,2600);assert.equal(row.eff,935/2600);
 for(const [lv,hp] of [[120,4540],[129,5350],[130,5475]])assert.equal(D.hp.find(r=>r[0]===lv)[1],hp);
 });


test('Magic and dexterity rankings extend to 155 with measured milestone bonuses',()=>{
 const {c}=load();
 const rows=c.audit.basicItems('魔闘士系統');
 for(const [ability,score,exp] of [['魔力 120→130',1183,2500],['魔力 130→140',1183,2500],['魔力 140→150',1183,2900],['魔力 150→155',580,1450],['器用さ 140→150',972,2900],['器用さ 150→155',480,1450]]){
  const row=rows.find(r=>r.ability===ability);assert(row,ability);assert.equal(row.score,score,ability);assert.equal(row.exp,exp,ability);
 }
 const priest=c.audit.basicItems('僧侶系統').find(r=>r.ability==='魔力 140→145');assert(priest);assert.equal(priest.score,580);assert.equal(priest.exp,1450);
});
