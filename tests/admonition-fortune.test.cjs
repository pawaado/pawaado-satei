const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
test('自戒の念の実測コツ費用のみ、運気快転の全ジョブ別査定',()=>{
 const c={window:{}};for(const file of ['data.js','skill_master.js'])vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),c);
 const d=c.window.PAWAADO_DATA, find=n=>d.skillRankings.skills.find(s=>s.name===n), a=find('自戒の念'), b=find('運気快転');
 for(const [hint,rows] of [[2,[[22,106,0,28,0],[25,123,0,32,0]]],[3,[null,null]],[4,[null,null]],[5,[null,null]]])for(let lv=1;lv<=2;lv++){const val=d.skillCandidateLevelCost(a,lv,hint);assert.deepEqual(val===null?null:Array.from(val),rows[lv-1]);}
 assert.deepEqual(Array.from(d.skillCandidateLevelCost(b,1,1)),[0,0,61,98,37]);assert.deepEqual(Array.from(d.skillCandidateLevelCost(b,2,1)),[0,0,71,113,42]);assert.equal(d.skillCandidateLevelCost(b,1,2),null);
 assert.equal(b.jobs.length,7);assert.equal(b.jobFamily,undefined);for(const job of b.jobs.filter(j=>j!=='僧侶')){assert.deepEqual(Array.from(b.levels[0].scores[job]),[130,130]);assert.deepEqual(Array.from(b.levels[1].scores[job]),[65,195]);}
 assert.deepEqual(Array.from(b.levels[0].scores['僧侶']),[580,580]);assert.deepEqual(Array.from(b.levels[1].scores['僧侶']),[365,945]);assert.equal(b.levels[1].effect['アクション回復倍率'],30);assert.equal(b.levels[1].effect['会心率'],3);assert.equal(b.levels[1].condition,'魔力60以上');
});
