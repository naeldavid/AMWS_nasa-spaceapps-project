#!/usr/bin/env node
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const domGuard = require('../tools/check-dom-safety');
const uiGuard = require('../tools/check-ui-boundary');

var passed = 0, failed = 0;
function check(label, fn) {
  try { fn(); console.log('  PASS  ' + label); passed++; }
  catch (err) { console.error('  FAIL  ' + label + '\n    ' + err.message); failed++; }
}
function domFlagged(label, source) {
  check('DOM fixture flagged: ' + label, function () {
    assert(domGuard.scan(source).some(function (finding) { return !finding.safe; }));
  });
}
function domPassed(label, source) {
  check('DOM fixture passes: ' + label, function () {
    assert.strictEqual(domGuard.scan(source).filter(function (finding) { return !finding.safe; }).length, 0);
  });
}

console.log('\ntests/guards-selftest.js — fixture checks for source guards\n');
domFlagged('innerHTML concatenation', 'el.innerHTML = a + b;');
domFlagged('interpolated HTML template', 'el.innerHTML = `x${y}`;');
domFlagged('innerHTML append assignment', 'el.innerHTML += s;');
domFlagged('dynamic outerHTML assignment', 'el.outerHTML = s;');
domFlagged('dynamic insertAdjacentHTML argument', "el.insertAdjacentHTML('beforeend', s);");
domFlagged('eval', 'eval(s);');
domFlagged('new Function', 'new Function(s);');
domFlagged('document.write', 'document.write(s);');
domPassed('pure literal innerHTML', "el.innerHTML = '<b>x</b>';");
domPassed('textContent', 'el.textContent = s;');
domPassed('snapshot read', 'var s = AMWS.snapshot();');

var presenter = fs.readFileSync(path.join(__dirname, '..', 'js/presenter.js'), 'utf8');
var allowed = uiGuard.parseAllowedSetters(presenter);
check('presenter setter header matches the guard policy', function () {
  assert.deepStrictEqual(allowed, uiGuard.expectedPresenterSetters);
});
check('UI fixture flags A.state and A.LIMITS', function () {
  var findings = uiGuard.scan('var x = A.state.foo; return A.LIMITS.bar;', { file: 'js/watch.js', allowedSetters: allowed });
  assert.deepStrictEqual(findings.map(function (f) { return f.pattern; }), ['A.state', 'A.LIMITS']);
});
check('UI fixture flags bracket state access', function () {
  var findings = uiGuard.scan("var x = A['state'].foo;", { file: 'js/watch.js', allowedSetters: allowed });
  assert.deepStrictEqual(findings.map(function (f) { return f.pattern; }), ['A.state']);
});
check('UI fixture allows snapshot reads', function () {
  assert.deepStrictEqual(uiGuard.scan('var x = AMWS.snapshot();', { file: 'js/watch.js', allowedSetters: allowed }), []);
});
check('presenter fixture allows a declared setter', function () {
  assert.deepStrictEqual(uiGuard.scan('A.sim.ramp("temp", 36, 1);', { file: 'js/presenter.js', allowedSetters: allowed }), []);
});
check('presenter fixture rejects an undeclared sim method', function () {
  var findings = uiGuard.scan('A.sim.scenario();', { file: 'js/presenter.js', allowedSetters: allowed });
  assert.deepStrictEqual(findings.map(function (f) { return f.pattern; }), ['A.sim.scenario']);
});
check('presenter fixture rejects computed sim access', function () {
  assert.strictEqual(uiGuard.scan('A.sim[method]();', { file: 'js/presenter.js', allowedSetters: allowed }).length, 1);
});
check('presenter fixture rejects sim aliases', function () {
  assert.strictEqual(uiGuard.scan('var sim = A.sim;', { file: 'js/presenter.js', allowedSetters: allowed }).length, 1);
});
check('presenter fixture rejects bracket sim access', function () {
  assert.strictEqual(uiGuard.scan("A['sim'].ramp('temp', 36, 1);", { file: 'js/presenter.js', allowedSetters: allowed }).length, 1);
});
check('non-presenter fixture rejects even a declared setter', function () {
  var findings = uiGuard.scan('A.sim.ramp("temp", 36, 1);', { file: 'js/watch.js', allowedSetters: allowed });
  assert.deepStrictEqual(findings.map(function (f) { return f.pattern; }), ['A.sim.ramp']);
});

console.log('\nResults: ' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exit(1);
