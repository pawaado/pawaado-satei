'use strict';
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {performance}=require('node:perf_hooks');
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const os=require('node:os');
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
const baseline=process.env.BENCH_BASE||'';
const source=(ref,file)=>ref?git('show',ref+':'+file):read(file);
const names=['生命力','パワー','魔力','器用さ','耐久力','精神力'];
const cases=[
  {id:'aqua-orb-2000-all50',job:'オーブストライカー',exp:[2000,2000,2000,2000,2000],values:[50,50,50,50,50,50],candidateSkills:[]}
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
      console.log('TRIAL '+JSON.stringify({id:scenario.id,trial:i+1,current:current[i].ms,baseline:before[i]?.ms??null,score:current[i].result.score,cost:current[i].result.cost}));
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
function threadedRun(scenario){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(__filename,{workerData:scenario});
    worker.once('message',resolve);
    worker.once('error',reject);
    worker.once('exit',code=>{if(code!==0)reject(Error('benchmark worker exited '+code));});
  });
}
async function parallelBenchmark(){
  const scenarios=[
    {...cases[0],id:'parallel-A',exp:[2000,2000,2000,2000,2000]},
    {...cases[0],id:'parallel-B',exp:[1900,2000,2000,2000,2000]}
  ];
  const sequential=[],parallel=[];
  for(let trial=0;trial<3;trial++){
    let a,b;
    const serial=async()=>{const start=performance.now();const result=[];for(const s of scenarios)result.push(await threadedRun(s));return {ms:Math.round(performance.now()-start),result};};
    const concurrent=async()=>{const start=performance.now();const result=await Promise.all(scenarios.map(threadedRun));return {ms:Math.round(performance.now()-start),result};};
    if(trial%2===0){a=await serial();b=await concurrent();}else{b=await concurrent();a=await serial();}
    assert.deepEqual(a.result.map(x=>x.result),b.result.map(x=>x.result),'parallel changed calculation results');
    sequential.push(a.ms);parallel.push(b.ms);
    console.log('PARALLEL_TRIAL '+JSON.stringify({trial:trial+1,sequential:a.ms,parallel:b.ms}));
  }
  const report={commit:git('rev-parse','HEAD'),date:new Date().toISOString(),logicalCpus:os.availableParallelism?.()??os.cpus().length,scenarios,sequentialMs:sequential,parallelMs:parallel,sequentialMedianMs:median(sequential),parallelMedianMs:median(parallel),resultParity:true};
  report.changePct=Math.round((report.parallelMedianMs/report.sequentialMedianMs-1)*1000)/10;
  fs.writeFileSync(path.join(root,'parallel-benchmark-result.json'),JSON.stringify(report,null,2)+'\n');
  console.log('PARALLEL_BENCHMARK '+JSON.stringify(report));
}
if(!isMainThread){
  run('',workerData).then(result=>parentPort.postMessage(result)).catch(error=>{throw error;});
}else{
  (process.argv.includes('--parallel')?parallelBenchmark():main()).catch(error=>{console.error(error);process.exitCode=1;});
}
