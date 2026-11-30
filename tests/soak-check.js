#!/usr/bin/env node
'use strict';

const vm = require('vm');
const fs = require('fs');
const path = require('path');
const seed = 0x51A0C0DE;
let randomState = seed >>> 0;
function random() { randomState = (Math.imul(1664525, randomState) + 1013904223) >>> 0; return randomState / 4294967296; }
const document = { body:{classList:{add(){},remove(){},toggle(){}},dataset:{}}, querySelectorAll:()=>[] };
const context = { window:{}, document, console };
context.window = context;
const math = Object.create(Math); math.random = random; context.Math = math;
vm.createContext(context);
function load(rel) { vm.runInContext(fs.readFileSync(path.join(__dirname,'..',rel),'utf8'),context,{filename:rel}); }
context.window.AMWS = {};
['js/config.js','js/sim.js','js/assess.js','js/snapshot.js','js/watch.js'].forEach(load);
const A = context.window.AMWS;
const envs = ['EARTH_ORBIT','MOON','MARS','CUSTOM'];
const locations = Object.keys(A.LOCATIONS);
const phases = ['TRANSIT','LANDING','SURFACE'];
const steps = 2 * 60 * 60 * 10;
const maxima = {history:0,eventLog:0,alerts:0,messages:0,pendingMessages:0};
function finite(value, trail) {
  if (typeof value === 'number' && !Number.isFinite(value)) throw new Error(trail+'='+value);
  if (value && typeof value === 'object') Object.keys(value).forEach(k=>finite(value[k],trail+'.'+k));
}
let checks = 0;
for (const env of envs) for (const location of locations) for (const phase of phases) {
  console.log('  RUN   '+env+'/'+location+'/'+phase);
  A.sim.reset(); A.sim.setEnvironment(env); A.sim.setLocation(location); A.sim.setPhase(phase);
  A.sim.setTimeScale(1); A.watch.resetState();
  for (let t=0;t<steps;t++) {
    A.sim.step(0.1);
    if (t % 10 === 9) A.sim.sample();
    A.assess.run();
    const snap = A.snapshot(); finite(snap,'snapshot'); checks++;
    const history = Object.values(snap.history).reduce((m,a)=>Math.max(m,a.length),0);
    const messages = A.watch.metrics();
    maxima.history=Math.max(maxima.history,history);
    maxima.eventLog=Math.max(maxima.eventLog,A.alertLog.length);
    maxima.alerts=Math.max(maxima.alerts,snap.alerts.length);
    maxima.messages=Math.max(maxima.messages,messages.messages);
    maxima.pendingMessages=Math.max(maxima.pendingMessages,messages.pendingMessages);
    if (history>120 || A.alertLog.length>60 || snap.alerts.length>64 || messages.messages>100 || messages.pendingMessages>100) {
      throw new Error('unbounded collection in '+env+'/'+location+'/'+phase+' at '+t);
    }
  }
}
console.log('tests/soak-check.js — 2 simulated hours at 10 Hz; seed 0x'+seed.toString(16));
console.log('  PASS  '+(envs.length*locations.length*phases.length)+' environment/scenario combinations, '+checks+' finite snapshots');
Object.keys(maxima).forEach(k=>console.log('  MAX   '+k+': '+maxima[k]));
console.log('Results: '+checks+' snapshots checked, 0 failed');
