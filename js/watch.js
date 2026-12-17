// Developed with AI coding assistance; see README, Use of AI
/* =========================================================================
   watch.js — Wrist computer interface: screen router, templates, glove-
   friendly interactions (large targets, hold-to-confirm for dangerous
   actions, physical bezel buttons).
   ========================================================================= */
(function (A) {
  'use strict';
  var fmt = A.fmt;
  var local = { messages: [], pending: [], returning: false, checklist: {}, emergencySent: false };
  function view() { return A.snapshot(); }
  var root, screenEl, stack = ['home'], current = 'home', trace = null, sig = '';

  /* ---------- DOM builders: all changing values enter as text nodes ---------- */
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = String(text);
    return e;
  }
  function svg(tag, cls, attrs) {
    var e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    if (cls) e.setAttribute('class', cls);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    return e;
  }
  function add(parent) {
    for (var i = 1; i < arguments.length; i++) if (arguments[i]) parent.appendChild(arguments[i]);
    return parent;
  }
  function bindText(tag, key, cls) { var e = el(tag, cls); e.dataset.t = key; return e; }
  function keyed(tag, attr, key, cls) { var e = el(tag, cls); e.dataset[attr] = key; return e; }
  function btn(label, cls, attr, value) {
    var b = el('button', cls, label);
    if (attr) b.dataset[attr] = value;
    return b;
  }
  function note(text, cls) { return el('p', 'w-note' + (cls ? ' ' + cls : ''), text); }
  function kv(label, key) { return add(el('div', 'w-kv'), el('span', null, label), bindText('b', key)); }
  function head(title, sub, subKey) {
    var h = el('header', 'w-head'), backBtn = btn('\u2039', 'w-back', 'act', 'back');
    backBtn.setAttribute('aria-label', 'Back');
    add(h, backBtn, el('h2', null, title));
    if (subKey) add(h, bindText('span', subKey, 'w-head-sub'));
    else if (sub) add(h, el('span', 'w-head-sub', sub));
    return h;
  }
  function hold(act, label, cls, ms) {
    var b = el('button', 'w-btn hold ' + (cls || ''));
    b.dataset.hold = act; b.dataset.ms = String(ms || 1200);
    add(b, el('span', 'fill'), el('span', 't', label), el('small', null, 'HOLD TO CONFIRM'));
    return b;
  }
  function row(label, valKey, unit, chipKey, sub, assumed) {
    var r = keyed('div', 'sev', chipKey, 'w-row'), left = el('div', 'w-row-l'), labelEl = el('span', 'lbl', label);
    if (assumed) add(labelEl, el('span', 'badge-assumed', 'ASSUMED'));
    add(left, labelEl); if (sub) add(left, bindText('small', sub));
    var value = add(el('div', 'w-row-v'), bindText('b', valKey), el('u', null, unit));
    add(r, left, value, keyed('span', 'chip', chipKey));
    return r;
  }
  function metricTile(go, label, valKey, unit, sevKey) {
    var b = keyed('button', 'go', go, 'w-metric'); b.dataset.sev = sevKey;
    var value = add(el('span', 'm-value'), bindText('span', valKey));
    if (unit) add(value, el('small', null, unit));
    return add(b, el('span', 'm-label', label), value, keyed('span', 'chip', sevKey, 'm-state'));
  }
  function navButton(id, label, sevKey) {
    var paths = {
      vitals: [['path',{d:'M2 12h4l2-5 4 10 2-5h8'}]],
      suit: [['circle',{cx:12,cy:8,r:5}],['path',{d:'M5 22v-4a7 7 0 0 1 14 0v4'}],['path',{d:'M9.5 8h5'}]],
      mission: [['circle',{cx:12,cy:12,r:9}],['path',{d:'M12 7v5l3 2'}]],
      nav: [['path',{d:'M12 2l7 19-7-4-7 4z'}]],
      comms: [['path',{d:'M5 19a10 10 0 0 1 0-14M19 5a10 10 0 0 1 0 14M8.5 15.5a5 5 0 0 1 0-7M15.5 8.5a5 5 0 0 1 0 7'}],['circle',{cx:12,cy:12,r:1.5}]],
      alerts: [['path',{d:'M12 3l10 18H2z'}],['path',{d:'M12 10v5M12 18v.5'}]]
    };
    var b = keyed('button', 'go', id, 'w-appnav-btn');
    if (sevKey) b.dataset.sev = sevKey;
    b.setAttribute('aria-label', label);
    var icon = svg('svg', null, { viewBox:'0 0 24 24', 'aria-hidden':'true' });
    paths[id].forEach(function (p) { icon.appendChild(svg(p[0], null, p[1])); });
    return add(b, icon, el('span', null, label));
  }
  function appNav() {
    var nav = el('nav', 'w-appnav'); nav.setAttribute('aria-label', 'Watch apps');
    return add(nav, navButton('vitals','VITALS','hr'), navButton('suit','SUIT','suit'), navButton('mission','MISSION'), navButton('nav','NAV','margin'), navButton('comms','COMMS','link'), navButton('alerts','ALERTS','alerts'));
  }
  function traceBlock() { return add(keyed('div','sev','hr','w-trace'), el('canvas','cardio'), add(el('div','w-trace-v'),bindText('b','hr'),el('u',null,'BPM'))); }
  function delayPair(labelA,keyA,labelB,keyB) {
    var d=el('div','w-delay');
    return add(d,add(el('div'),el('span','lbl',labelA),bindText('b',keyA)),add(el('div'),el('span','lbl',labelB),bindText('b',keyB)));
  }
  function radar() {
    var r=svg('svg','radar',{viewBox:'-100 -100 200 200','aria-label':'Relative position radar'});
    [92,61,30].forEach(function (radius) { r.appendChild(svg('circle','rg',{r:radius})); });
    var rose=svg('g','rose'); [['N',0,-80],['E',80,4],['S',0,88],['W',-80,4]].forEach(function (p) { rose.appendChild(svg('text',null,{x:p[1],y:p[2]})).textContent=p[0]; });
    var hab=svg('g','hab'); hab.appendChild(svg('rect',null,{x:-7,y:-7,width:14,height:14})); hab.appendChild(svg('text',null,{y:22})).textContent='HAB';
    var rover=svg('g','rover'); rover.appendChild(svg('circle',null,{r:4})); rover.appendChild(svg('text',null,{y:14})).textContent='ROVER';
    return add(r,rose,hab,rover,svg('path','me',{d:'M0 -11 L7 8 L0 4 L-7 8 Z'}));
  }
  function homeScreen() {
    var crit=el('div','w-crit'), main=keyed('button','go','alerts','w-crit-main'); crit.hidden=true;
    main.setAttribute('aria-label','Open alerts'); add(main,el('i','w-crit-icon','!'),el('span','w-crit-t'));
    var ack=btn('ACK','w-crit-ack','act','ack'); ack.setAttribute('aria-label','Acknowledge alerts'); add(crit,main,ack);
    var hero=el('div','w-home-hero'), hm=el('div','w-home-hero-main');
    add(hm,el('span','lbl','RETURN MARGIN'),add(el('div','hero-value'),bindText('span','marginHero')));
    var limit=el('div','hero-limit'); add(limit,document.createTextNode('LIMIT: '),bindText('span','marginLimiting'),el('span','hero-limit-note','(lowest remaining)'));
    add(hm,limit,bindText('div','marginRange','hero-range'));
    var hs=el('div','w-home-hero-side'), pill=keyed('span','sev','overallAlert','alert-pill'); add(pill,keyed('span','chip','overallAlert')); add(hs,pill); add(hero,hm,hs);
    var metrics=el('div','w-metrics'); add(metrics,metricTile('vitals','HR','hr','bpm','hr'),metricTile('vitals','SpO₂','spo2','%','spo2'),metricTile('suit','SUIT PSI','suitP','','suitP'),metricTile('comms','EARTH DELAY','delay','','link'));
    return add(el('div'),crit,hero,metrics,appNav());
  }
  function vitalsScreen() {
    var scroll=el('div','w-scroll');
    add(scroll,row('HEART RATE','hr','BPM','hr','hrTrend'),row('SpO₂','spo2','%','spo2','spo2Trend'),row('RESPIRATION','resp','/MIN','resp','respTrend'),row('BODY TEMP','temp','°C','temp','tempTrend'),note('Readings are simulated. Vitals thresholds shown are labelled ASSUMED where not flight-certified.'));
    return add(el('div'),head('VITALS','SIMULATED'),traceBlock(),scroll);
  }
  function suitScreen() {
    var scroll=el('div','w-scroll');
    add(scroll,row('PRESSURE','suitP','PSI','suitP',null,true),row('O₂ SUPPLY','o2','%','o2','o2Time'),row('CO₂ (ppCO₂)','co2','mmHg','co2','co2Trend'),row('SUIT TEMP','suitT','°C','suitT'),row('SUIT BATTERY','suitBatt','%','suitBatt','battTime'),note('Time remaining figures assume the current metabolic rate. Pressure bands are ASSUMED.'));
    return add(el('div'),head('SUIT',null,'suitMode'),scroll);
  }
  function missionScreen() {
    var scroll=el('div','w-scroll'), block=add(el('div','w-block'),el('span','lbl','MISSION ELAPSED'),bindText('b','met','xl'));
    var next=el('div','w-block hl'), nextLbl=el('span','lbl'); add(nextLbl,document.createTextNode('NEXT · '),bindText('em','nextEventName'));
    add(next,nextLbl,bindText('b','nextEvent','xl'));
    add(scroll,block,next,kv('DESTINATION','destination'),kv('PHASE','phase'),kv('FROM EARTH','distEarth'),kv('TO DESTINATION','distDest'),kv('GRAVITY','gravity'));
    var rad=el('div','w-kv'), rv=el('b'); add(rv,bindText('span','doseToday'),document.createTextNode(' mSv')); add(rad,el('span',null,'RADIATION TODAY'),rv); add(scroll,rad);
    return add(el('div'),head('MISSION','ASTRONAUT-01'),scroll);
  }
  function navScreen() {
    var scroll=el('div','w-scroll');
    if (A.snapshot().location.phase !== 'SURFACE') {
      var traj=el('div','w-traj'), bar=el('div','traj-bar'); add(bar,el('i','traj-fill'),el('em','traj-craft','◆'));
      var ends=add(el('div','traj-ends'),el('span',null,'EARTH'),bindText('span','destination'));
      add(traj,el('span','lbl','TRAJECTORY'),bar,ends);
      add(scroll,traj,kv('FROM EARTH','distEarth'),kv('TO GO','distDest'),kv('PHASE','phase'),kv('ENVIRONMENT','env'),note('Trajectory data would come from the spacecraft guidance computer. Simulated.'));
      return add(el('div'),head('NAV','SIMULATED'),scroll);
    }
    var radarWrap=el('div','w-radar'); add(radarWrap,radar(),el('div','w-radar-scale','RINGS 0.5 km · HEADING-UP'));
    var grid=el('div','w-navgrid');
    add(grid,add(el('div'),el('span','lbl','HABITAT'),bindText('b','habDist'),bindText('small','habBearing')));
    add(grid,add(el('div'),el('span','lbl','WALK BACK'),bindText('b','walkback'),bindText('small','walkbackPace')));
    var margin=keyed('div','sev','margin'), mc=keyed('span','chip','margin'); add(margin,el('span','lbl','RETURN MARGIN'),bindText('b','margin'),bindText('small','marginRange'),mc); add(grid,margin);
    add(grid,add(el('div'),el('span','lbl','HEADING'),bindText('b','heading'),bindText('small','altitude')));
    add(scroll,radarWrap,grid,note('Beacon-based relative navigation concept — not GPS. Simulated.','tight'));
    return add(el('div'),head('NAV','RELATIVE · SIM'),scroll);
  }
  function commsScreen() {
    var scroll=el('div','w-scroll'), link=keyed('div','sev','link','w-link'), left=add(el('div'),el('span','lbl','EARTH LINK'),keyed('span','chip','link'));
    var bars=el('div','bars'); bars.dataset.bars=''; for(var i=0;i<4;i++) bars.appendChild(el('i'));
    add(link,left,bars,add(el('div'),el('span','lbl','SIGNAL'),bindText('b','signalLabel')));
    var grid=el('div','w-grid2');
    add(grid,btn('SEND MSG','w-btn','go','compose'),btn('PRIORITY','w-btn amber','act','priority'),btn('CREW LINK','w-btn cyan','act','crew'),hold('emcomm','EMERG COMM','red',1200));
    add(scroll,link,delayPair('ONE-WAY DELAY','delay','ROUND TRIP','rtt'),el('canvas','w-light'),bindText('p','relay','w-note tight'),grid,el('span','lbl','MESSAGE LOG'),el('div','w-msgs'));
    return add(el('div'),head('COMMS','DELAYED LINK'),scroll);
  }
  function composeScreen() {
    var scroll=el('div','w-scroll');
    A.CANNED_MESSAGES.forEach(function (message,index) { var b=btn(message,'w-btn wide','act','send'); b.dataset.i=String(index); scroll.appendChild(b); });
    add(scroll,note('Pre-set messages avoid typing with gloves. Voice input would be a future option.'));
    return add(el('div'),head('SEND','SELECT MESSAGE'),scroll);
  }
  function alertsScreen() {
    var scroll=el('div','w-scroll'), sub=el('span','w-head-sub'); add(sub,bindText('span','alertCount'),document.createTextNode(' ACTIVE'));
    var h=head('ALERTS'); h.appendChild(sub);
    add(scroll,el('div','w-alerts'),btn('ACKNOWLEDGE ALL','w-btn wide','act','ack'));
    return add(el('div'),h,scroll);
  }
  function emergencyScreen() {
    var h=el('header','w-em-head'), line=el('span'); add(line,bindText('span','emReason'),document.createTextNode(' · T+'),bindText('span','emSince')); add(h,el('b',null,'EMERGENCY'),line);
    var scroll=el('div','w-scroll'), tiles=el('div','w-em-tiles');
    [['hr','HR','hr'],['spo2','SpO₂ / O₂','spo2'],['suitP','PRESS PSI','suitP'],['co2','CO₂ mmHg','co2'],['suitBatt','BATT %','suitBatt'],['link','COMMS','link']].forEach(function(p){ var box=keyed('div','sev',p[0]); add(box,el('span','lbl',p[1]),bindText('b',p[2],p[0]==='link'?'sm':'')); tiles.appendChild(box); });
    var actions=el('div','w-em-btns'); [['emContact','CONTACT EARTH'],['emLife','LIFE SUPPORT'],['emReturn','RETURN TO HAB'],['emMedical','MEDICAL DATA']].forEach(function(p){actions.appendChild(keyed('button','go',p[0],'w-btn red')).textContent=p[1];});
    return add(el('div'),h,add(scroll,tiles,actions,hold('cancelEm','CANCEL EMERGENCY','ghost wide',1600)));
  }
  function sentBlock(text,small,cls) { return add(el('div','w-sent'+(cls?' '+cls:'')),el('i',null,'✓'),document.createTextNode(text),el('small',null,small)); }
  function contactScreen() {
    var scroll=el('div','w-scroll'), sent;
    if (local.emergencySent) sent=sentBlock('EMERGENCY PACKET TRANSMITTED','Vitals + suit telemetry attached');
    else sent=hold('emSend','SEND EMERGENCY + TELEMETRY','red wide',1200);
    add(scroll,delayPair('ONE-WAY','delay','EARLIEST REPLY','rtt'),sent,sentBlock('HAB CREW NOTIFIED','Local link · <1 s','ok'),el('p','w-callout','Earth cannot respond in time for immediate decisions. FOLLOW LOCAL PROCEDURE → LIFE SUPPORT.'));
    return add(el('div'),head('CONTACT EARTH','EMERGENCY'),scroll);
  }
  function lifeScreen() {
    var scroll=el('div','w-scroll'), steps=['STOP ACTIVITY · REST','SECONDARY O₂ — OPEN','CO₂ SCRUBBER — SWITCH TO B','COOLING / FAN — MAX','NOTIFY CREW · START RETURN'];
    steps.forEach(function(text,index){var done=!!local.checklist[index],b=keyed('button','act','check','w-check'+(done?' done':''));b.dataset.i=String(index);add(b,el('i',null,done?'✓':String(index+1)),document.createTextNode(text));scroll.appendChild(b);});
    add(scroll,kv('O₂ REMAINING','o2Time'),kv('BATTERY REMAINING','battTime'));
    return add(el('div'),head('LIFE SUPPORT','CONCEPT PROCEDURE'),scroll);
  }
  function returnScreen() {
    var scroll=el('div','w-scroll'), turn=el('div','w-turn'), navSvg=svg('svg',null,{viewBox:'-50 -50 100 100'});
    navSvg.appendChild(svg('circle','rg',{r:46})); navSvg.appendChild(svg('path','turn-arrow',{d:'M0 -38 L16 -6 L6 -6 L6 30 L-6 30 L-6 -6 L-16 -6 Z'}));
    add(turn,navSvg,add(el('div'),el('span','lbl','HABITAT'),bindText('b','habDist'),bindText('small','habBearing')));
    var state=local.returning?sentBlock('RETURN ROUTE ACTIVE','Follow arrow · crew tracking','ok'):hold('startReturn','START RETURN ROUTE','red wide',1200);
    add(scroll,turn,delayPair('WALK TIME','walkback','MARGIN','margin'),state);
    return add(el('div'),head('RETURN TO HAB','SIM NAV'),scroll);
  }
  function medicalScreen() {
    var scroll=el('div','w-scroll'); add(scroll,row('SpO₂','spo2','%','spo2','spo2Trend'),row('RESPIRATION','resp','/MIN','resp','respTrend'),row('BODY TEMP','temp','°C','temp'),note('Medical snapshot auto-attached to emergency packet. Not a diagnosis.'));
    var traceBlockEl=traceBlock();
    return add(el('div'),head('MEDICAL DATA','SIMULATED'),traceBlockEl,scroll);
  }
  var T = { home:homeScreen, vitals:vitalsScreen, suit:suitScreen, mission:missionScreen, nav:navScreen,
    comms:commsScreen, compose:composeScreen, alerts:alertsScreen, emergency:emergencyScreen,
    emContact:contactScreen, emLife:lifeScreen, emReturn:returnScreen, emMedical:medicalScreen };

  /* ---------- router ---------- */
  function render() {
    screenEl.textContent = '';
    screenEl.appendChild(T[current]());
    screenEl.dataset.screen = current;
    sig = '';
    var cv = screenEl.querySelector('canvas.cardio');
    trace = cv ? new A.CardioTrace(cv, { seconds: 3, line: 2.2 }) : null;
    A.bind(screenEl); update(true);
  }
  function go(id, replace) {
    if (!T[id]) return;
    if (replace) stack = [id]; else if (current !== id) stack.push(id);
    current = id; render();
  }
  function back() {
    if (stack.length > 1) { stack.pop(); current = stack[stack.length - 1]; render(); }
    else home();
  }
  function home() { go(view().emergency.active ? 'emergency' : 'home', true); }

  /* ---------- per-tick dynamic parts ---------- */
  function update(force) {
    A.bind(root);
    var vm = A.vm; if (!vm) return;
    // signal bars
    root.querySelectorAll('[data-bars]').forEach(function (b) { b.dataset.bars = vm.T.bars; });

    if (current === 'home') {
      var crit = A.alerts.active().filter(function (a) { return a.sev === 2; });
      var cb = screenEl.querySelector('.w-crit');
      if (cb) { cb.hidden = !crit.length; if (crit.length) cb.querySelector('.w-crit-t').textContent = crit[0].title + (crit.length > 1 ? ' +' + (crit.length - 1) : ''); }
    }
    if (current === 'alerts') {
      var act = A.alerts.active(), s = act.map(function (a) { return a.key + a.sev + a.acked; }).join('|');
      if (force || s !== sig) { sig = s; var alertsBox = screenEl.querySelector('.w-alerts'); if (alertsBox) { alertsBox.textContent = ''; alertsBox.appendChild(alertsNodes(act)); } }
    }
    if (current === 'comms') {
      var box = screenEl.querySelector('.w-msgs'), h = messageSignature();
      if (box && box._h !== h) { box.textContent = ''; box.appendChild(messageNodes()); box._h = h; }
    }
    if (current === 'nav' && view().location.phase === 'SURFACE') {
      var svg = screenEl.querySelector('.radar'); if (svg) navSVG(svg);
    }
    if (current === 'nav' && view().location.phase !== 'SURFACE') {
      var p = view().navigation.scenarioProgress;
      var f = screenEl.querySelector('.traj-fill'), c = screenEl.querySelector('.traj-craft');
      if (f) { f.style.width = (p * 100) + '%'; c.style.left = (p * 100) + '%'; }
    }
    if (current === 'emReturn') {
      var ar = screenEl.querySelector('.turn-arrow'); if (ar) ar.setAttribute('transform', 'rotate(' + vm.T.turnArrow + ')');
    }
  }

  function alertsNodes(act) {
    var fragment = document.createDocumentFragment(), keys = {};
    act.forEach(function (a) {
      keys[a.group] = 1;
      var sev = Math.max(0, Math.min(3, Number(a.sev) || 0));
      var rowEl = el('div', 'w-alert sev-' + sev + (a.acked ? ' acked' : ''));
      var icon = el('i', null, A.ICON[sev >= 3 ? 2 : sev]); icon.setAttribute('aria-hidden','true');
      add(rowEl, icon, add(el('div'),el('b',null,a.title),el('small',null,a.action)));
      fragment.appendChild(rowEl);
    });
    [['LIFE SUPPORT','LIFE SUPPORT NOMINAL'],['HEALTH','VITALS WITHIN LIMITS'],['COMMS','EARTH LINK STABLE'],['ENVIRONMENT','RADIATION NORMAL'],['MISSION','RETURN MARGIN ADEQUATE']]
      .filter(function (item) { return !keys[item[0]]; })
      .forEach(function (item) { var rowEl=el('div','w-alert sev-0'), icon=el('i',null,'✓'); icon.setAttribute('aria-hidden','true'); add(rowEl,icon,add(el('div'),el('b',null,item[1]))); fragment.appendChild(rowEl); });
    return fragment;
  }

  function messageSignature() {
    return String(view().met.seconds) + '|' + local.messages.slice(0,6).map(function (m) { return [m.dir,m.from,m.text,m.pri,m.t,m.eta,m.age].join(':'); }).join('|');
  }
  function messageNodes() {
    var fragment = document.createDocumentFragment(), now = view().met.seconds;
    if (!local.messages.length) { fragment.appendChild(note('No messages this shift.')); return fragment; }
    local.messages.slice(0,6).forEach(function (m) {
      var outgoing=m.dir==='out', status=outgoing ? (now<m.eta ? 'IN TRANSIT · '+fmt.hms(m.eta-now) : 'DELIVERED ✓') : 'RCVD · SENT '+fmt.dur(m.age+(now-m.t))+' AGO';
      var rowEl=el('div','w-msg '+(outgoing?'out':'in')+(m.pri?' pri':''));
      add(rowEl,el('span',null,(outgoing?'▲ ':'▼ ')+m.from),el('b',null,m.text),el('small',null,status));
      fragment.appendChild(rowEl);
    });
    return fragment;
  }

  function navSVG(svg) {
    var scale = 61 / 1000; // 1 km per middle ring... ring spacing ≈ 0.5 km
    var nav = view().navigation;
    var h = nav.heading * Math.PI / 180;
    function rel(x, y) { // heading-up rotation
      var dx = x - nav.x, dy = y - nav.y;
      var rx = dx * Math.cos(h) - dy * Math.sin(h), ry = dx * Math.sin(h) + dy * Math.cos(h);
      var px = rx * scale, py = -ry * scale, r = Math.hypot(px, py);
      if (r > 88) { px *= 88 / r; py *= 88 / r; }
      return px.toFixed(1) + ' ' + py.toFixed(1);
    }
    var hab = svg.querySelector('.hab');
    var rov = svg.querySelector('.rover');
    var rose = svg.querySelector('.rose');
    if (hab) hab.setAttribute('transform', 'translate(' + rel(0, 0) + ')');
    if (rov) rov.setAttribute('transform', 'translate(' + rel(nav.mapMarker.x, nav.mapMarker.y) + ')');
    if (rose) rose.setAttribute('transform', 'rotate(' + (-nav.heading) + ')');
  }

  /* ---------- actions ---------- */
  function sendMsg(text, pri, toCrew) {
    var snap = view(), met = snap.met.seconds, d = toCrew ? 0.3 : snap.comms.oneWayS;
    local.messages.unshift({ dir: 'out', from: toCrew ? 'TO HAB CREW' : (pri ? 'PRIORITY → MCC' : 'TO MCC'), text: text, pri: pri, t: met, eta: met + d });
    var reply = toCrew ? 'COPY — TRACKING YOU' : (pri ? 'PRIORITY ACK — FLIGHT SURGEON REVIEWING' : 'ACK — ' + text);
    var think = toCrew ? 3 : (pri ? 45 : 120);
    local.pending.push({ at: met + d * 2 + think, msg: { dir: 'in', from: toCrew ? 'ASTRONAUT-02 (HAB)' : 'MISSION CONTROL', text: reply, pri: pri, age: d } });
    if (local.messages.length > 100) local.messages.length = 100;
    if (local.pending.length > 100) local.pending.length = 100;
    A.audio.click();
  }
  var actions = {
    back: back,
    ack: function () { A.alerts.ackAll(); sig = ''; },
    priority: function () { A.watch.sendMessage('PRIORITY: REQUEST MEDICAL CONSULT', true); },
    crew: function () { A.watch.sendMessage('STATUS CHECK — ALL GOOD?', false, true); },
    send: function (el) { A.watch.sendMessage(A.CANNED_MESSAGES[+el.dataset.i], false); back(); },
    emcomm: function () { A.watch.sendMessage('EMERGENCY — CREW MEMBER AT RISK', true); A.emergency.activate('CREW · EMERGENCY COMM'); },
    cancelEm: function () { A.emergency.cancel(); },
    emSend: function () { local.emergencySent = true; A.watch.sendMessage('EMERGENCY · TELEMETRY ATTACHED', true); render(); },
    check: function (el) { var i = +el.dataset.i; local.checklist[i] = !local.checklist[i]; render(); },
    startReturn: function () { local.returning = true; render(); }
  };

  /* Hold-to-confirm: pointer must stay down for data-ms; release cancels. */
  function bindHold(el) {
    var ms = +el.dataset.ms || 1200, t0 = 0, raf = 0, fill = el.querySelector('.fill');
    function stop() { cancelAnimationFrame(raf); el.classList.remove('holding'); if (fill) fill.style.width = '0%'; t0 = 0; }
    function tick() {
      var p = Math.min(1, (performance.now() - t0) / ms);
      if (fill) fill.style.width = (p * 100) + '%';
      if (p >= 1) { stop(); actions[el.dataset.hold] && actions[el.dataset.hold](el); return; }
      raf = requestAnimationFrame(tick);
    }
    el.addEventListener('pointerdown', function (e) { e.preventDefault(); t0 = performance.now(); el.classList.add('holding'); raf = requestAnimationFrame(tick); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) { el.addEventListener(ev, stop); });
    /* keyboard: hold Space/Enter */
    el.addEventListener('keydown', function (e) { if ((e.key === ' ' || e.key === 'Enter') && !t0) { e.preventDefault(); t0 = performance.now(); el.classList.add('holding'); raf = requestAnimationFrame(tick); } });
    el.addEventListener('keyup', stop);
  }

  A.watch = {
    sendMessage: function (text, priority, toCrew) {
      sendMsg(String(text), !!priority, !!toCrew);
      if (screenEl) render();
    },
    init: function (rootEl) {
      root = rootEl; screenEl = root.querySelector('.w-screen');
      /* delegated taps */
      root.addEventListener('click', function (e) {
        var el = e.target.closest('[data-go],[data-act]'); if (!el || !root.contains(el)) return;
        if (el.dataset.go) { A.audio.click(); go(el.dataset.go); }
        else if (actions[el.dataset.act]) actions[el.dataset.act](el);
      });
      /* hold buttons are created on each render — observe and bind */
      new MutationObserver(function () {
        screenEl.querySelectorAll('[data-hold]:not([data-bound])').forEach(function (b) { b.dataset.bound = 1; bindHold(b); });
        root.querySelectorAll('[data-hold]:not([data-bound])').forEach(function (b) { b.dataset.bound = 1; bindHold(b); });
      }).observe(screenEl, { childList: true, subtree: true });
      root.querySelectorAll('[data-hold]').forEach(function (b) { b.dataset.bound = 1; bindHold(b); });
      /* physical bezel / edge buttons */
      var homeBtn = root.querySelector('[data-hw="home"]');
      if (homeBtn) {
        var pressTimer = null, longFired = false;
        var clearPress = function () { if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; } };
        homeBtn.addEventListener('pointerdown', function (e) {
          longFired = false; clearPress();
          pressTimer = setTimeout(function () { longFired = true; A.audio && A.audio.click && A.audio.click(); back(); }, 600);
        });
        ['pointerup','pointerleave','pointercancel'].forEach(function (ev) { homeBtn.addEventListener(ev, clearPress); });
        homeBtn.addEventListener('click', function (e) {
          if (longFired) { e.preventDefault(); e.stopPropagation(); return; }
          home();
        });
      }
      root.querySelector('.w-status').addEventListener('click', home); // tap status bar = home
      var backBtn = root.querySelector('[data-hw="back"]');
      if (backBtn) backBtn.addEventListener('click', back);
      var ackBtn = root.querySelector('[data-hw="ack"]');
      if (ackBtn) ackBtn.addEventListener('click', function () { A.alerts.ackAll(); go('alerts'); });
      actions.hwEmergency = function () { if (!view().emergency.active) A.emergency.activate('CREW-INITIATED'); };
      render();
    },
    go: go, home: home, back: back,
    current: function () { return current; },
    tick: function () {
      /* deliver pending incoming messages */
      var snap = view(), met = snap.met.seconds;
      if (local.pending.length) local.pending = local.pending.filter(function (p) { if (met >= p.at) { local.messages.unshift(p.msg); if (local.messages.length > 100) local.messages.length = 100; return false; } return true; });
      /* return route: steer toward habitat */
      if (local.returning && snap.location.phase === 'SURFACE') {
        var nav = snap.navigation;
        var diff = ((nav.habBearing - nav.heading + 540) % 360) - 180;
        A.setNavigationHeading((nav.heading + diff * 0.15 + 360) % 360);
        if (nav.habDistanceM < 30) local.returning = false;
      }
      update(false);
    },
    frame: function (dt) { if (trace) trace.frame(dt); var lc = screenEl.querySelector('canvas.w-light'); if (lc && A.signalStrip) A.signalStrip(lc, performance.now() / 1000); },
    rerender: render,
    seedMessages: function () {
      var snap = view(), d = snap.comms.oneWayS;
      local.messages = [{ dir: 'in', from: 'MISSION CONTROL', text: snap.location.id === 'MARS' ? 'WX: DUST OPACITY τ 0.6 · NO STORM ACTIVITY' : 'SPACE WX: NO SOLAR ACTIVITY FORECAST', t: snap.met.seconds, age: d + 40 }];
    },
    resetState: function () {
      local.messages = []; local.pending = []; local.returning = false;
      local.checklist = {}; local.emergencySent = false;
      this.seedMessages();
    },
    metrics: function () { return { messages: local.messages.length, pendingMessages: local.pending.length }; }
  };
})(window.AMWS);
