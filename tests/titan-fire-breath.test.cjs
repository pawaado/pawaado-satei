'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const ctx={window:{}};
vm.runInNewContext(read('data.js'),ctx);
vm.runInNewContext(read('skill_master.js'),ctx);
const D=ctx.window.PAWAADO_DATA;
test('タイタンズブレイカー is a Heavy Warrior fire action skill with correct appraisal and acquisition thresholds',()=>{
 const s=D.skillRankings.skills.find(x=>x.name==='タイタンズブレイカー');
 assert(s);
 assert.equal(s.category,'アクションスキル');
 assert.equal(s.kind,'固有');
 assert.deepEqual(Array.from(s.jobs),['重戦士']);
 assert.equal(s.attribute,'火');
 assert.equal('description' in s,false);
 assert.deepEqual(Array.from(s.levels[0].cost),[51,102,0,0,61]);
 assert.deepEqual(Array.from(s.levels[1].cost),[62,123,0,0,74]);
 assert.equal(s.levels[0].condition,'耐久力40以上');
 assert.equal(s.levels[1].condition,'耐久力60以上');
 assert.deepEqual(Array.from(D.skillJobScore(s,s.levels[0],'重戦士')),[1125,1125]);
 assert.deepEqual(Array.from(D.skillJobScore(s,s.levels[1],'重戦士')),[675,1800]);
 assert.deepEqual(Array.from(D.skillCandidateLevelCost(s,1,1)),[51,102,0,0,61]);
 assert.deepEqual(Array.from(D.skillCandidateLevelCost(s,2,1)),[62,123,0,0,74]);
 assert.equal(D.skillJobEligible(s,'重戦士'),true);
 assert.equal(D.skillJobEligible(s,'剣士'),false);
});
test('ファイアーブレス is a fire party skill with no description, no acquisition condition, and correct cost/appraisal',()=>{
 const s=D.skillRankings.skills.find(x=>x.name==='ファイアーブレス');
 assert(s);
 assert.equal(s.category,'パーティスキル');
 assert.equal(s.kind,'パーティ');
 assert.equal(s.noAbilityLevel,true);
 assert.equal(s.attribute,'火');
 assert.equal('description' in s,false);
 assert.deepEqual(Array.from(s.levels[0].cost),[195,0,195,130,130]);
 assert.equal(s.levels[0].condition,'');
 assert.equal(s.levels[0].tip,1);
 for(const job of ['剣士','弓使い','重戦士','魔法使い','僧侶','魔闘士','双剣士']){
  assert.equal(D.skillJobEligible(s,job),true,job);
  assert.deepEqual(Array.from(D.skillJobScore(s,s.levels[0],job)),[1200,1200],job);
 }
});
