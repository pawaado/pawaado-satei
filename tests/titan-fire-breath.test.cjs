'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=x=>fs.readFileSync(path.join(root,x),'utf8');

function worker(){
 const c={console,BigInt,Map,Set,WeakMap,Uint8Array,Number,String,Math,JSON,Array,Object,Promise};
 c.self=c;c.window=c;vm.createContext(c);
 c.importScripts=(...urls)=>urls.forEach(url=>{
  const file=url.replace(/^\.\//,'').split('?')[0];
  vm.runInContext(read(file),c,{filename:file});
 });
 c.postMessage=()=>{};
 vm.runInContext(read('pawaado_worker.js'),c,{filename:'pawaado_worker.js'});
 return c;
}
function payload(c,job,attribute,candidateSkills){
 const row=c.PAWAADO_DATA.academies.find(r=>r[1]===job);
 assert(row,'academy for '+job);
 const names=['生命力','パワー','魔力','器用さ','耐久力','精神力'];
 return {
  academy:row[0],job,attribute,
  basicValues:Object.fromEntries(names.map((x,i)=>[x,i===0?90:70])),
  basicOwned:Object.fromEntries(names.map(x=>[x,false])),
  basicHints:Object.fromEntries(names.map(x=>[x,0])),
  specialState:[],selectedSupers:[],candidateSkills,customConditions:{}
 };
}
const exp=[9999,9999,9999,9999,9999];
function actions(c,p){
 c.__applyWorkerPayload(p);c.__skillCandidateExp=exp;
 return vm.runInContext(`(()=>{const st=constrainedInitialState(__skillCandidateExp);
 return workerCandidateActions(st,__skillCandidateExp).map(op=>({name:op.name,cost:op.cost,score:op.gain,items:op.items}));
 })()`,c);
}

test('Titan Breaker is a Heavy Warrior fire action skill with verified Lv1/Lv2 costs, conditions and score',()=>{
 const c=worker(),s=c.PAWAADO_DATA.skillRankings.skills.find(x=>x.name==='タイタンズブレイカー');
 assert(s);
 assert.equal(s.category,'アクションスキル');
 assert.equal(s.kind,'固有');
 assert.deepEqual(Array.from(s.jobs),['重戦士']);
 assert.equal(s.attribute,'火');
 assert.deepEqual(Array.from(s.levels[0].cost),[51,102,0,0,61]);
 assert.deepEqual(Array.from(s.levels[1].cost),[62,123,0,0,74]);
 assert.equal(s.levels[0].condition,'耐久力40以上');
 assert.equal(s.levels[1].condition,'耐久力60以上');
 assert.deepEqual(Array.from(s.levels[0].scores['重戦士']),[1125,1125]);
 assert.deepEqual(Array.from(s.levels[1].scores['重戦士']),[675,1800]);
 const choice={name:s.name,level:1,minLevel:1,hint:1};
 const found=actions(c,payload(c,'重戦士','火属性',[choice]));
 assert(found.some(x=>x.name===s.name&&x.score===1125));
 assert.equal(actions(c,payload(c,'剣士','火属性',[choice])).some(x=>x.name===s.name),false);
 assert.equal(actions(c,payload(c,'重戦士','水属性',[choice])).some(x=>x.name===s.name),false);
});

test('Fire Breath is a fire-only party skill with no ability-level requirement and is available to all jobs',()=>{
 const c=worker(),s=c.PAWAADO_DATA.skillRankings.skills.find(x=>x.name==='ファイアーブレス');
 assert(s);
 assert.equal(s.category,'パーティスキル');
 assert.equal(s.kind,'パーティ');
 assert.equal(s.noAbilityLevel,true);
 assert.equal(s.attribute,'火');
 assert.deepEqual(Array.from(s.levels[0].cost),[195,0,195,130,130]);
 assert.equal(s.levels[0].condition,'');
 assert.equal(s.levels[0].tip,1);
 for(const job of ['剣士','弓使い','重戦士','魔法使い','僧侶','魔闘士','双剣士']){
  assert(s.jobs.includes(job));
  assert.deepEqual(Array.from(s.levels[0].scores[job]),[1200,1200]);
  const found=actions(c,payload(c,job,'火属性',[{name:s.name,level:1,minLevel:1,hint:1}]));
  assert(found.some(x=>x.name===s.name&&x.score===1200),job);
 }
 assert.equal(actions(c,payload(c,'重戦士','水属性',[{name:s.name,level:1,minLevel:1,hint:1}])).some(x=>x.name===s.name),false);
});
