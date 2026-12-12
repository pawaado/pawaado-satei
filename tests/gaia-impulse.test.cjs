'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

test('ガイアインパルスはオーブストライカー専用・風属性として査定データを保持する',()=>{
  const context={window:{}};
  vm.createContext(context);
  vm.runInContext(fs.readFileSync('skill_master.js','utf8'),context);
  const data=context.window.PAWAADO_DATA.skillRankings;
  const skill=data.skills.find(x=>x.name==='ガイアインパルス');
  assert.ok(skill);
  assert.equal(skill.category,'アクションスキル');
  assert.equal(skill.kind,'固有');
  assert.deepEqual(Array.from(skill.jobs),['オーブストライカー']);
  assert.equal(skill.attribute,'風');
  assert.deepEqual(skill.levels.map(x=>x.cost.map(Number)),[
    [0,38,77,89,64],[0,49,99,116,82],[0,170,341,398,284]
  ]);
  assert.deepEqual(skill.levels.map(x=>x.scores['オーブストライカー'].map(Number)),[
    [1500,1500],[900,2400],[900,3300]
  ]);
  assert.deepEqual(skill.levels.map(x=>x.condition),[
    '器用さ40以上','器用さ60以上','器用さ80以上'
  ]);
  assert.ok(skill.levels.every(x=>x.tip===1));
  assert.equal(skill.description,undefined);
  assert.equal(data.readings['ガイアインパルス'],'ガイアインパルス');
});
