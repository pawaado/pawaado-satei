const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
test('一点集中のコツLv3実測とLv4-5確定計算、大幸運の費用と査定',()=>{
 const c={window:{}};for(const file of ['data.js','skill_master.js'])vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),c);
 const d=c.window.PAWAADO_DATA, find=n=>d.skillRankings.skills.find(s=>s.name===n), focus=find('一点集中'), luck=find('大幸運');
 for(const [hint,expected] of [[3,[[0,12,29,0,36],[0,18,44,0,54]]],[4,[[0,8,19,0,24],[0,12,29,0,36]]],[5,[[0,4,9,0,12],[0,6,14,0,18]]]])for(let lv=1;lv<=2;lv++)assert.deepEqual(Array.from(d.skillCandidateLevelCost(focus,lv,hint)),expected[lv-1]);
 assert.deepEqual(Array.from(d.skillCandidateLevelCost(luck,1,1)),[0,61,98,0,37]);
 assert.deepEqual(Array.from(d.skillCandidateLevelCost(luck,2,1)),[0,71,113,0,42]);
 assert.equal(d.skillCandidateLevelCost(luck,1,2),null);
 assert.deepEqual(Array.from(luck.levels[0].scores['魔闘士']),[498,498]);
 assert.deepEqual(Array.from(luck.levels[1].scores['魔闘士']),[332,830]);
 assert.equal(luck.levels[1].effect['会心HP回復倍率'],10);
 assert.equal(luck.levels[1].condition,'器用さ60以上');
});
