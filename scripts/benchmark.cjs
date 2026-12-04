'use strict';
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {performance}=require('node:perf_hooks');
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
const baseline=process.env.BENCH_BASE||'';
const source=(ref,file)=>ref?git('show',ref+':'+file):read(file);
const names=['生命力','パワー','魔力','器用さ','耐久力','精神力'];
const cases=[
  {id:'aqua-orb-no-candidates',job:'オーブストライカー',exp:[700,1100,900,1400,800],values:[110,70,125,120,95,95],candidateSkills:[]},
  {id:'aqua-orb-candidates',job:'オーブストライカー',exp:[1000,1400,1600,2000,1400],values:[115,70,130,130,100,100],candidateSkills:[{name:'ラピッドスクリュー',level:1,hint:1}]},
  {id:'aqua-priest-hp',job:'僧侶',exp:[1000,1000,1000,1400,1500],values:[115,70,125,95,100,95],candidateSkills:[],selectedSupers:[{name:'タフネス',level:2}]}
];
async function run(ref,scenario){
  const c={console,setTimeout,clearTimeout};
  c.self=c;c.window=c;
  vm.createContext(c);
  c.importScripts=(...urls)=>urls.forEach(url=>vm.runInContext(read(url.replace(/^\.\//,'').split('?')[0]),c,{filename:url}));
  c.fetch=async()=>({ok:true,text:async()=>source(ref,'pawaado_worker.js')});
  let response;
  c.postMessage=msg=>{response=msg;};
  const start=performance.now();
  vm.runInContext(source(ref,'pawaado_worker_resistance.js'),c);
  await new Promise(resolve=>setImmediate(resolve));
  const initialized=performance.now();
  if(response?.type==='error')throw Error(response.message);
  const payload={academy:'アクアバレルアカデミー',job:scenario.job,attribute:'水',
    exp:scenario.exp,basicValues:Object.fromEntries(names.map((name,i)=>[name,scenario.values[i]])),
    basicOwned:{},basicHints:{},specialState:[],selectedSupers:scenario.selectedSupers||[],
    extraResistances:[],candidateSkills:scenario.candidateSkills,customConditions:{}};
  await c.onmessage({data:{type:'calculate',payload}});
  const elapsed=performance.now()-initialized;
  if(response?.type!=='result')throw Error(response?.message||'Worker did not return a result');
  const result=JSON.parse(JSON.stringify(response.result));
  assert(result.cost.every((v,i)=>Number.isFinite(v)&&v>=0&&v<=scenario.exp[i]),'experience budget');
  assert(Number.isFinite(result.score));
  return {ms:Math.round(elapsed),startupMs:Math.round(initialized-start),result};
}
const median=values=>values.slice().sort((a,b)=>a-b)[Math.floor(values.length/2)];
async function main(){
  const report={date:new Date().toISOString(),commit:git('rev-parse','HEAD'),baseline:baseline||null,node:process.version,platform:process.platform,arch:process.arch,trials:3,cases:[]};
  for(const scenario of cases){
    const current=[],before=[];
    for(let i=0;i<3;i++){
      if(baseline&&i%2===0)before.push(await run(baseline,scenario));
      current.push(await run('',scenario));
      if(baseline&&i%2===1)before.push(await run(baseline,scenario));
    }
    for(const r of [...current,...before])assert.deepEqual(r.result,current[0].result,'result changed: '+scenario.id);
    const ms=median(current.map(r=>r.ms)),previous=before.length?median(before.map(r=>r.ms)):null;
    const row={id:scenario.id,inputs:scenario,ms:current.map(r=>r.ms),medianMs:ms,startupMedianMs:median(current.map(r=>r.startupMs)),baselineMs:before.map(r=>r.ms),baselineMedianMs:previous,changePct:previous?Math.round((ms/previous-1)*1000)/10:null,score:current[0].result.score,cost:current[0].result.cost,result:current[0].result};
    report.cases.push(row);
    console.log('BENCHMARK '+JSON.stringify({...row,result:undefined}));
  }
  fs.writeFileSync(path.join(root,'benchmark-result.json'),JSON.stringify(report,null,2)+'\n');
  if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,'## Calculation benchmark (Node, not iPhone)\n\n| Scenario | Median ms | Baseline ms | Change % | Score |\n|---|---:|---:|---:|---:|\n'+report.cases.map(r=>'| '+[r.id,r.medianMs,r.baselineMedianMs??'—',r.changePct??'—',r.score].join(' | ')+' |').join('\n')+'\n');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
