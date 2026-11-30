#!/usr/bin/env node
'use strict';

const vm = require('vm');
const fs = require('fs');
const path = require('path');
const seed = 0xF022A11;
let randomState = seed >>> 0;
function random() { randomState=(Math.imul(1664525,randomState)+1013904223)>>>0; return randomState/4294967296; }
const document = { body:{classList:{add(){},remove(){},toggle(){}},dataset:{}}, querySelectorAll:()=>[], getElementById:()=>null };
const context = { window:{}, document, console };
context.window=context;
const math=Object.create(Math); math.random=random; context.Math=math;
vm.createContext(context);
function load(rel) { vm.runInContext(fs.readFileSync(path.join(__dirname,'..',rel),'utf8'),context,{filename:rel}); }
context.window.AMWS={};
['js/config.js','js/sim.js','js/assess.js','js/snapshot.js'].forEach(load);
const A=context.window.AMWS;
A.watch={resetState(){},seedMessages(){},home(){},go(){},rerender(){}};
load('js/presenter.js');
const envFields=Object.keys(A.defaultCustomEnv());
const locations=Object.keys(A.LOCATIONS), phases=['TRANSIT','LANDING','SURFACE'];
const stages=Object.keys(A.SPE_STAGES), comms=['NOMINAL','DEGRADED','LOS'];
const hostile=[['NaN',NaN],['Infinity',Infinity],['negative',-1],['huge',1e100],['empty',''],['string','not-a-number'],['valid-string','24']];
function pick(a){return a[Math.floor(random()*a.length)];}
const actions=[];
for(let i=0;i<10000;i++){
  const k=Math.floor(random()*10);
  if(k===0) actions.push({kind:'location',value:pick(locations)});
  else if(k===1) actions.push({kind:'phase',value:pick(phases)});
  else if(k===2) actions.push({kind:'spe',value:pick(stages)});
  else if(k===3) actions.push({kind:'comm',value:pick(comms)});
  else if(k===4) actions.push({kind:'timeScale',value:pick([1,10,60,-10,0,1e100,'',Infinity,NaN])});
  else if(k===5) actions.push({kind:'demo',value:pick(['start','pause'])});
  else if(k===6) actions.push({kind:'emergency'});
  else if(k===7) actions.push({kind:'reset'});
  else {const [label,value]=pick(hostile); actions.push({kind:'custom',field:pick(envFields),label,value});}
}
function apply(a){
  if(a.kind==='location') A.sim.setLocation(a.value);
  else if(a.kind==='phase') A.sim.setPhase(a.value);
  else if(a.kind==='spe') A.sim.setSpeStage(a.value);
  else if(a.kind==='comm') A.sim.setComm(a.value);
  else if(a.kind==='timeScale') A.sim.setTimeScale(a.value);
  else if(a.kind==='demo') A.demo[a.value]();
  else if(a.kind==='emergency') A.emergency.activate('FUZZ TEST');
  else if(a.kind==='reset') A.demo.reset(true);
  else {A.sim.setEnvironment('CUSTOM'); A.sim.setCustomEnvField(a.field,a.value);}
}
function finite(value,trail){
  if(typeof value==='number'&&!Number.isFinite(value)) throw new Error(trail+'='+value);
  if(value&&typeof value==='object') Object.keys(value).forEach(k=>finite(value[k],trail+'.'+k));
}
function replayPrefix(lastIndex){
  const out=[];
  for(let i=0;i<=lastIndex;i++){
    const a=actions[i]; out.push(a.kind==='custom'?{kind:a.kind,field:a.field,value:a.label}:a.kind==='timeScale'?{kind:a.kind,value:String(a.value)}:a);
  }
  return JSON.stringify(out);
}
let failedAt=-1, failure=null, lastAction=0;
try {
  for(let i=0;i<actions.length;i++){
    lastAction=i; apply(actions[i]);
    const ticks=2+Math.floor(random()*4);
    for(let j=0;j<ticks;j++){
      A.sim.step(0.1); A.demo.tick(0.1); A.assess.run(); finite(A.snapshot(),'snapshot');
    }
  }
} catch(e){failedAt=lastAction; failure=e;}
console.log('tests/fuzz-check.js — seeded presenter sequence; seed 0x'+seed.toString(16));
if(failure){
  console.error('  FAIL  action '+failedAt+': '+failure.message);
  console.error('  shortest reproducing prefix ('+(failedAt+1)+' actions): '+replayPrefix(failedAt));
  console.log('Results: 0 passed, 1 failed'); process.exit(1);
}
console.log('  PASS  10,000 actions; 2–5 sim ticks and finite snapshot after each');
console.log('Results: 10,000 actions passed, 0 failed');
