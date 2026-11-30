// Developed with AI coding assistance; see README, Use of AI
/* =========================================================================
   presenter.js — Presenter Tool drawer: demo engine + scenario controls.
   PRESENTER-ONLY: this panel would not exist on a flight unit.

   Allowed A.sim setters: ramp, setLocation, setPhase, setComm, setEnvironment, setCustomEnvField, reset, setConsumable, setSpeStage, setTimeScale, setSystemOption, setRampsPaused, setBatteryTarget, setBatteryDrain
     A.emergency.activate(reason)  — trigger emergency screen
     A.watch.seedMessages()        — re-seed comms messages after location change
     A.watch.rerender()            — force watch screen refresh
     A.watch.home()                — navigate watch to home screen
     A.alerts.clear()              — clear alert log on reset
   Presenter writes only through the declared A.sim setters above.
   ========================================================================= */
(function (A) {
  'use strict';
  function view() { return A.snapshot(); }

  /* ---- Slider bindings: key → [getter, setter, decimals, unit] ---- */
  var CTL = {
    metabolic: [function () { return view().controls.targets.metabolic; }, function (v) { A.sim.ramp('metabolic', v, 1.5); }, 0, ' BTU/hr'],
    spo2:      [function () { return view().controls.targets.spo2; },      function (v) { A.sim.ramp('spo2', v, 1.5); }, 0, ' %'],
    temp:      [function () { return view().controls.targets.temp; },      function (v) { A.sim.ramp('temp', v, 1.5); }, 1, ' \u00b0C'],
    resp:      [function () { return view().controls.targets.resp; },      function (v) { A.sim.ramp('resp', v, 1.5); }, 0, ' /min'],
    co2:       [function () { return view().controls.targets.co2; },       function (v) { A.sim.ramp('co2', v, 1.5); }, 1, ' mmHg'],
    suitP:     [function () { return view().controls.targets.suitP; },     function (v) { A.sim.ramp('suitP', v, 1.5); }, 2, ' psi'],
    o2:        [function () { return view().controls.targets.o2; },        function (v) { A.sim.setConsumable('o2', v); }, 0, ' %'],
    suitBatt:  [function () { return view().controls.targets.suitBatt; },  function (v) { A.sim.setConsumable('suitBatt', v); }, 0, ' %']
  };

  /* ---- Segmented controls: key → [getter, setter] ---- */
  var SEG = {
    environment:[function () { return view().controls.environmentId; }, function (v) { A.sim.setEnvironment(v); A.watch.seedMessages(); A.watch.rerender(); A.presenter.syncCustomEnv && A.presenter.syncCustomEnv(); }],
    location:  [function () { return view().location.id; }, function (v) { A.sim.setLocation(v); if (!view().environment.custom) A.sim.setEnvironment(v === 'EARTH' ? 'EARTH_ORBIT' : v); A.watch.seedMessages(); A.watch.rerender(); }],
    phase:     [function () { return view().location.phase; }, function (v) { A.sim.setPhase(v); A.watch.rerender(); }],
    spe:       [function () { return view().controls.speStage; }, function (v) { A.sim.setSpeStage(v); }],
    comm:      [function () { return view().controls.commMode; }, function (v) { A.sim.setComm(v); }],
    timeScale: [function () { return String(view().controls.timeScale); }, function (v) { A.sim.setTimeScale(v); }]
  };

  /* ---- Demo engine ---- */
  var KEYMAP = { metabolic: 'metabolic', spo2Base: 'spo2', co2Base: 'co2',
                 suitPBase: 'suitP', tempBase: 'temp' };

  var demo = A.demo = {
    running: false, t: 0, applied: 0, done: false,
    start: function () {
      if (this.done || this.t === 0) { this.reset(true); }
      this.running = true; A.sim.setRampsPaused(false); _status();
    },
    pause: function () { this.running = false; A.sim.setRampsPaused(true); _status(); },
    reset: function (keepQuiet) {
      this.running = false; this.t = 0; this.applied = 0; this.done = false;
      A.sim.reset(); A.sim.setLocation('MARS'); A.sim.setRampsPaused(false);
      A.watch.resetState(); A.alerts.clear();
      document.body.classList.remove('is-emergency');
      A.watch.seedMessages(); A.watch.home();
      if (!keepQuiet) _status();
    },
    tick: function (dt) {
      if (!this.running) return;
      this.t += dt;
      while (this.applied < A.DEMO.length && A.DEMO[this.applied].at <= this.t) {
        var step = A.DEMO[this.applied];
        Object.keys(step.set).forEach(function (k) {
          var val = step.set[k];
          if (k === 'suitBattTarget') { A.sim.setBatteryTarget(val); }
          else if (k === 'suitBattDrain') { A.sim.setBatteryDrain(val); }
          else { A.sim.ramp(KEYMAP[k] || k, val, step.dur); }
        });
        this.applied++;
      }
      if (this.applied === A.DEMO.length && this.t > A.DEMO[A.DEMO.length - 1].at + 4 &&
          !view().emergency.active && !view().emergency.suppressed) {
        A.emergency.activate('AUTO \u00b7 MULTIPLE TIME-EMERGENCY', true);
      }
      if (this.t >= A.DEMO_LENGTH) { this.running = false; this.done = true; }
      _status();
    }
  };

  function _status() {
    var idx = Math.max(0, demo.applied - 1), step = A.DEMO[idx];
    var text = demo.t === 0
      ? 'Mars surface EVA \u00b7 ASTRONAUT-01 \u00b7 starts healthy, then a suit fault develops.'
      : demo.done
        ? 'Demo complete. Emergency mode active \u2014 try the emergency buttons on the wrist unit, then RESET.'
        : step.text;
    var lbl = demo.t === 0 ? 'READY'
      : demo.done ? 'COMPLETE'
      : (demo.running ? 'RUNNING' : 'PAUSED') + ' \u00b7 STEP ' + (idx + 1) + '/' + A.DEMO.length;
    document.querySelectorAll('.demo-text').forEach(function (e) { e.textContent = text; });
    document.querySelectorAll('.demo-step').forEach(function (e) { e.textContent = lbl; });
    document.querySelectorAll('.demo-prog').forEach(function (e) {
      e.style.width = Math.min(100, demo.t / A.DEMO_LENGTH * 100) + '%';
    });
    document.querySelectorAll('[data-demo="start"]').forEach(function (b) { b.classList.toggle('on', demo.running); });
    document.querySelectorAll('[data-demo="pause"]').forEach(function (b) {
      b.classList.toggle('on', !demo.running && demo.t > 0 && !demo.done);
    });
  }

  function _out(inp) {
    var c = CTL[inp.dataset.ctl], o = inp.parentElement.querySelector('output');
    if (o && c) o.textContent = (+inp.value).toFixed(c[2]) + c[3];
  }

  /* ---- Wire up DOM ---- */
  A.presenter = {
    init: function () {
      document.querySelectorAll('input[data-ctl]').forEach(function (inp) {
        var c = CTL[inp.dataset.ctl]; if (!c) return;
        inp.addEventListener('input', function () { c[1](+inp.value); _out(inp); });
      });
      document.querySelectorAll('[data-seg]').forEach(function (grp) {
        var s = SEG[grp.dataset.seg]; if (!s) return;
        grp.addEventListener('click', function (e) {
          var b = e.target.closest('button[data-v]'); if (!b) return;
          s[1](b.dataset.v); A.presenter.sync();
        });
      });
      document.querySelectorAll('input[data-toggle]').forEach(function (t) {
        t.addEventListener('change', function () {
          A.sim.setSystemOption(t.dataset.toggle, t.checked);
          if (t.dataset.toggle === 'audio' && t.checked && A.audio) A.audio.click();
        });
      });
      document.querySelectorAll('[data-demo]').forEach(function (b) {
        b.addEventListener('click', function () { demo[b.dataset.demo](); });
      });
      document.querySelectorAll('[data-action="trigger-emergency"]').forEach(function (b) {
        b.addEventListener('click', function () {
          if (!view().emergency.active) A.emergency.activate('SIMULATED \u00b7 PRESENTER TRIGGER');
          else A.watch.go('emergency', true);
        });
      });
      document.querySelectorAll('[data-action="reset-all"]').forEach(function (b) {
        b.addEventListener('click', function () { demo.reset(); A.presenter.sync(); });
      });
      document.querySelectorAll('input[data-env]').forEach(function (inp) {
        inp.addEventListener('change', function () {
          var field = inp.dataset.env;
          var ok = A.sim.setCustomEnvField(field, inp.value);
          var err = document.querySelector('[data-env-error]');
          if (!ok) {
            if (err) err.textContent = 'Invalid value. Kept last valid value.';
            A.presenter.syncCustomEnv();
          } else {
            if (err) err.textContent = '';
            A.presenter.syncCustomEnv();
          }
        });
      });
      _status(); this.sync(); this.syncCustomEnv();
    },
    syncCustomEnv: function () {
      var panel = document.getElementById('custom-env-panel');
      var viewSnap = view();
      if (panel) panel.hidden = !(viewSnap.environment.id === 'CUSTOM');
      var ce = viewSnap.controls.customEnvironment;
      if (!ce) return;
      document.querySelectorAll('input[data-env]').forEach(function (inp) {
        if (document.activeElement === inp) return;
        var v = ce[inp.dataset.env];
        if (v !== undefined && String(inp.value) !== String(v)) inp.value = v;
      });
    },
    sync: function () {
      document.querySelectorAll('input[data-ctl]').forEach(function (inp) {
        if (document.activeElement === inp) return;
        var c = CTL[inp.dataset.ctl]; if (!c) return;
        var v = c[0](); if (Math.abs(+inp.value - v) > 1e-3) inp.value = v; _out(inp);
      });
      document.querySelectorAll('[data-seg]').forEach(function (grp) {
        var s = SEG[grp.dataset.seg]; if (!s) return;
        var cur = s[0]();
        grp.querySelectorAll('button').forEach(function (b) {
          b.setAttribute('aria-pressed', b.dataset.v === cur);
        });
      });
      document.querySelectorAll('input[data-toggle]').forEach(function (t) {
        t.checked = !!view().controls[t.dataset.toggle];
      });
      if (this.syncCustomEnv) this.syncCustomEnv();
    }
  };

  /* Backward-compat alias so main.js can call A.controls.init() during transition */
  A.controls = A.presenter;

})(window.AMWS);
