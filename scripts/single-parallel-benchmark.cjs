'use strict';
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const assert=require('node:assert/strict');
const {Worker:Thread,isMainThread,parentPort,workerData}=require('node:worker_threads');
const {performance}=require('node:perf_hooks');
const os=require('node:os');
const root=path.join(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
class BrowserWorker{
  constructor(){
    this.thread=new Thread(__filename,{workerData:{child:true}});
    this.thread.on('message',data=>this.onmessage?.({data}));
    this.thread.on('error',e=>this.onerror?.(e));
    this.thread.on('messageerror',e=>this.onmessageerror?.(e));
    this.thread.on('exit',code=>{if(code!==0)this.onerror?.(new Error('child exit '+code));});
  }
  postMessage(data){this.thread.postMessage(data);}
  terminate(){this.thread.terminate();}
}
async function load(postMessage){
  const c={console,setTimeout,clearTimeout,Worker:BrowserWorker,location:{href:'pawaado_worker_resistance.js'},postMessage};
  c.self=c;c.window=c;vm.createContext(c);
  c.importScripts=(...urls)=>urls.forEach(url=>vm.runInContext(read(url.replace(/^\.\//,'').split('?')[0]),c));
  c.fetch=async()=>({ok:true,text:async()=>read('pawaado_worker.js')});
  vm.runInContext(read('pawaado_worker_resistance.js'),c);
  await new Promise(resolve=>setImmediate(resolve));
  return c;
}
const payload={academy:'アクアバレルアカデミー',job:'オーブストライカー',attribute:'水',
 exp:[2000,2000,2000,2000,2000],basicValues:Object.fromEntries(['生命力','パワー','魔力','器用さ','耐久力','精神力'].map(n=>[n,50])),
 basicOwned:{},basicHints:{},specialState:[],selectedSupers:[],candidateSkills:[],extraResistances:[],customConditions:{}};
async function run(parallel,p=payload){
  let response;
  const c=await load(msg=>{response=msg;});
  const start=performance.now();
  await c.onmessage({data:{type:'calculate',payload:{...p,parallelProjection:parallel,parallelProjectionStrict:parallel&&p.exp.reduce((a,b)=>a+b,0)>=5000}}});
  if(response?.type!=='result')throw Error(response?.message||'no result');
  return {ms:Math.round(performance.now()-start),result:JSON.parse(JSON.stringify(response.result))};
}
const median=a=>a.slice().sort((a,b)=>a-b)[Math.floor(a.length/2)];
async function main(){
  const before=[],after=[];
  const cases=[
    {...payload,exp:[300,400,350,500,350]},
    {...payload,exp:[1200,1200,1200,1200,1200],candidateSkills:[{name:'ラピッドスクリュー',level:1,hint:1}]},
    {...payload,academy:'ブートレインアカデミー',job:'重戦士',exp:[1200,1200,1200,1200,1200]}
  ];
  for(const p of cases){const a=await run(false,p),b=await run(true,p);assert.deepEqual(a.result,b.result);}
  for(let i=0;i<3;i++){
    let a,b;
    if(i%2===0){a=await run(false);b=await run(true);}else{b=await run(true);a=await run(false);}
    assert.deepEqual(a.result,b.result,'single-pattern result changed');
    before.push(a.ms);after.push(b.ms);
    console.log('SINGLE_PARALLEL_TRIAL '+JSON.stringify({trial:i+1,serial:a.ms,parallel:b.ms,score:a.result.score,cost:a.result.cost}));
  }
  const serialMedianMs=median(before),parallelMedianMs=median(after);
  const report={logicalCpus:os.availableParallelism(),serialMs:before,parallelMs:after,serialMedianMs,parallelMedianMs,changePct:Math.round((parallelMedianMs/serialMedianMs-1)*1000)/10,resultParity:true};
  fs.writeFileSync(path.join(root,'single-parallel-result.json'),JSON.stringify(report,null,2)+'\n');
  console.log('SINGLE_PARALLEL_BENCHMARK '+JSON.stringify(report));
}
if(isMainThread)main().catch(e=>{console.error(e);process.exitCode=1;});
else load(msg=>parentPort.postMessage(msg)).then(c=>parentPort.on('message',data=>c.onmessage({data}))).catch(e=>{throw e;});
