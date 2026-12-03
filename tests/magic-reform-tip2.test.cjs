'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
test('魔力改変: コツLv.2実測費用と既存査定の維持',()=>{
 const c={window:{}};
 for(const f of ['data.js','skill_master.js'])vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..',f),'utf8'),c);
 const D=c.window.PAWAADO_DATA,s=D.skillRankings.skills.find(x=>x.name==='魔力改変');
 assert(s);
 assert.deepEqual(Array.from(D.skillCandidateLevelCost(s,1,2)),[0,0,0,83,74]);
 assert.deepEqual(Array.from(D.skillCandidateLevelCost(s,2,2)),[0,0,0,96,85]);
 assert.deepEqual(Array.from(D.skillCandidateLevelCost(s,1,1)),[0,0,0,104,92]);
 assert.deepEqual(Array.from(D.skillCandidateLevelCost(s,2,1)),[0,0,0,120,107]);
 assert.deepEqual(Array.from(D.skillJobScore(s,s.levels[0],'僧侶')),[54,54]);
 assert.deepEqual(Array.from(D.skillJobScore(s,s.levels[1],'僧侶')),[36,90]);
 for(const lv of [1,2])for(const tip of [3,4,5])assert.equal(D.skillCandidateLevelCost(s,lv,tip),null);
});
