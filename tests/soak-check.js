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
['js/config.js','js/sim.js','js/assess.js','js/snapshot.js','js/watch.js','js/presenter.js'].forEach(load);
const A = context.window.AMWS;
// Exercise the simulation and alert paths without requiring a rendered document.
const realGo = A.watch.go, realHome = A.watch.home;
A.audio = {click:function(){},alarm:function(){}};
A.watch.go = function () {};
A.watch.home = function () {};

const envs = ['EARTH_ORBIT','MOON','MARS','CUSTOM'];
const locations = Object.keys(A.LOCATIONS);
const phases = ['TRANSIT','LANDING','SURFACE'];
const hoursAt10Hz = 2 * 60 * 60 * 10;
const maxima = {history:0,eventLog:0,alerts:0,messages:0,pendingMessages:0};
let checks = 0, bandChecks = 0, demoRuns = 0;

function finite(value, trail) {
  if (typeof value === 'number' && !Number.isFinite(value)) throw new Error(trail+'='+value);
  if (value && typeof value === 'object') Object.keys(value).forEach(k=>finite(value[k],trail+'.'+k));
}
function trackSnapshot(label) {
  const snap = A.snapshot(); finite(snap,label); checks++;
  const history = Object.values(snap.history).reduce((m,a)=>Math.max(m,a.length),0);
  const messages = A.watch.metrics();
  maxima.history=Math.max(maxima.history,history);
  maxima.eventLog=Math.max(maxima.eventLog,A.alertLog.length);
  maxima.alerts=Math.max(maxima.alerts,snap.alerts.length);
  maxima.messages=Math.max(maxima.messages,messages.messages);
  maxima.pendingMessages=Math.max(maxima.pendingMessages,messages.pendingMessages);
  if (history>120 || A.alertLog.length>60 || snap.alerts.length>64 || messages.messages>100 || messages.pendingMessages>100) {
    throw new Error('unbounded collection in '+label+' (history '+history+', eventLog '+A.alertLog.length+', alerts '+snap.alerts.length+', messages '+messages.messages+', pending '+messages.pendingMessages+')');
  }
  return snap;
}
function resetScenario(env, location, phase) {
  if (A.snapshot().emergency.active) A.emergency.cancel();
  A.sim.reset(); A.sim.setEnvironment(env); A.sim.setLocation(location); A.sim.setPhase(phase); A.sim.setTimeScale(1);
  A.alerts.clear(); A.watch.resetState();
}
function step(count, label, demoTick) {
  for (let t=0;t<count;t++) {
    A.sim.step(0.1);
    if (t % 10 === 9) A.sim.sample();
    A.assess.run();
    if (demoTick) A.demo.tick(0.1);
    trackSnapshot(label+' tick '+t);
  }
}
function setVital(key, value) {
  if (key === 'hr') {
    const target = A.METABOLIC_BASE + (value - A.HR_BASELINE) / A.HR_SCALE;
    A.sim.ramp('metabolic',target,0.01);
  } else A.sim.ramp(key,value,0.01);
}
function assertSeverity(key, expected, label) {
  const snap = trackSnapshot(label);
  const hit = snap.alerts.find(a=>a.key===key);
  const expectedClass = ['nominal','caution','warning','emergency'][expected];
  if (!hit || hit.cls !== expectedClass) throw new Error(label+': expected '+key+' '+expectedClass+', got '+JSON.stringify(hit || null));
  bandChecks++;
}

const bands = [
  {key:'hr', setter:setVital, values:[[130,1],[145,2]]},
  {key:'spo2', setter:setVital, values:[[93,1],[91,2],[88,3]]},
  {key:'temp', setter:setVital, values:[[38.3,1],[38.7,2],[39.5,3]]},
  {key:'resp', setter:setVital, values:[[37,1],[42,2]]},
  {key:'suitP', setter:setVital, values:[[4.05,1],[3.9,2],[3.4,3]]},
  {key:'co2', setter:setVital, values:[[6,1],[11,2],[16,3]]},
  {key:'suitT', setter:setVital, values:[[30,1],[33,2]]},
  {key:'o2', setter:(k,v)=>A.sim.setConsumable(k,v), values:[[24,1],[14,2],[9,3]]},
  {key:'suitBatt', setter:(k,v)=>A.sim.setConsumable(k,v), values:[[24,1],[14,2],[9,3]]},
  {key:'coolant', setter:(k,v)=>A.sim.setConsumable(k,v), values:[[24,1],[14,2]]},
  {key:'scrubber', setter:(k,v)=>A.sim.setConsumable(k,v), values:[[24,1],[14,2]]}
];

for (const env of envs) for (const location of locations) for (const phase of phases) {
  const label = env+'/'+location+'/'+phase;
  console.log('  RUN   '+label);
  resetScenario(env,location,phase);

  // Two simulated hours at 10 Hz retain coverage for long-running bounded histories.
  for (let t=0;t<hoursAt10Hz;t++) {
    A.sim.step(0.1);
    if (t%10===9) A.sim.sample();
    A.assess.run();
    trackSnapshot(label+' soak '+t);
  }

  // Run the actual presenter demo script for every environment/scenario case.
  A.demo.reset(true); A.sim.setEnvironment(env); A.sim.setLocation(location); A.sim.setPhase(phase); A.demo.start();
  step(700,label+' demo',true);
  if (!A.demo.done) throw new Error(label+': demo did not finish after 70 simulated seconds');
  demoRuns++;

  // Sweep every authored vital/consumable band through presenter-facing setters.
  for (const item of bands) for (const [value, severity] of item.values) {
    resetScenario(env,location,phase);
    item.setter(item.key,value);
    step(200,label+' '+item.key+'='+value);
    assertSeverity(item.key,severity,label+' '+item.key+'='+value);
    if (A.snapshot().emergency.active) A.emergency.cancel();
  }

  // HR's configured emergency threshold is above the model's reachable range:
  // 2200 BTU/hr peak × 0.05 BPM/(BTU/hr) produces a 150 BPM target (limit >155).
  resetScenario(env,location,phase);
  setVital('hr',160); step(200,label+' HR emergency reachability');
  const hrAtPeak=A.snapshot().alerts.find(a=>a.key==='hr');
  if (!hrAtPeak || hrAtPeak.cls!=='warning' || A.assess.sev('hr',160)!==3) {
    throw new Error(label+': HR emergency reachability changed unexpectedly '+JSON.stringify(hrAtPeak));
  }

  // Simultaneous caution/warning/emergency signals must create more than one alert.
  resetScenario(env,location,phase);
  [['o2',9],['suitBatt',9],['coolant',14],['scrubber',14]].forEach(([k,v])=>A.sim.setConsumable(k,v));
  setVital('hr',160); setVital('spo2',88); setVital('temp',39.5); setVital('resp',42);
  setVital('suitP',3.4); setVital('co2',16); setVital('suitT',33);
  step(250,label+' aggregate alert bands');
  const activeAlerts = trackSnapshot(label+' aggregate alerts').alerts.length;
  if (activeAlerts <= 1) throw new Error(label+': expected multiple active alerts, got '+activeAlerts);

  // Repeated compose/send goes through the same watch message function as UI actions.
  resetScenario(env,location,phase);
  for (let n=0;n<150;n++) A.watch.sendMessage('SOAK '+label+' MESSAGE '+n,n%3===0,n%5===0);
  const messageCounts=A.watch.metrics();
  trackSnapshot(label+' repeated message send');
  if (messageCounts.messages!==100 || messageCounts.pendingMessages!==100) throw new Error(label+': message queue limits not reached cleanly '+JSON.stringify(messageCounts));

  // Trigger an emergency using an authored threshold, then clear it and verify state.
  resetScenario(env,location,phase);
  A.sim.setConsumable('o2',9); A.assess.run();
  if (!A.snapshot().emergency.active) throw new Error(label+': O2 emergency did not trigger');
  A.emergency.cancel();
  if (A.snapshot().emergency.active) throw new Error(label+': emergency did not clear');
  A.alerts.clear(); trackSnapshot(label+' cleared emergency');
}

A.watch.go=realGo; A.watch.home=realHome;
console.log('tests/soak-check.js — 2 simulated hours at 10 Hz plus band/demo/message/emergency sweeps; seed 0x'+seed.toString(16));
console.log('  PASS  '+(envs.length*locations.length*phases.length)+' environment/scenario combinations, '+checks+' finite snapshots, '+demoRuns+' demo runs, '+bandChecks+' band assertions');
console.log('  NOTE  HR emergency is not reachable through the presenter ramp: peak 2200 BTU/hr maps to a 150 BPM target; configured emergency is >155 BPM.');
console.log('  NOTE  Respiratory rate, suit temperature, coolant, and scrubber define no emergency tier; their configured caution/warning tiers were exercised.');
Object.keys(maxima).forEach(k=>console.log('  MAX   '+k+': '+maxima[k]));
console.log('Results: '+checks+' snapshots checked, '+bandChecks+' band assertions, 0 failed');
