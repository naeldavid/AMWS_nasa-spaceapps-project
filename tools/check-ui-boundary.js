#!/usr/bin/env node
/* Enforce snapshot reads and the presenter's declared simulation setters. */
'use strict';

const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const FILES = [
  'js/ui.js', 'js/watch.js', 'js/dashboard.js', 'js/charts.js', 'js/presenter.js',
  'index.html', 'README.md'
];
const EXPECTED_PRESENTER_SETTERS = [
  'ramp', 'setLocation', 'setPhase', 'setComm', 'setEnvironment', 'setCustomEnvField', 'reset',
  'setConsumable', 'setSpeStage', 'setTimeScale', 'setSystemOption', 'setRampsPaused',
  'setBatteryTarget', 'setBatteryDrain'
];

function maskCommentsAndStrings(source) {
  var chars = source.split(''), state = 'code';
  for (var i = 0; i < source.length; i++) {
    var ch = source[i], next = source[i + 1];
    if (state === 'code') {
      if (ch === '/' && next === '/') { state = 'line'; chars[i] = chars[i + 1] = ' '; i++; }
      else if (ch === '/' && next === '*') { state = 'block'; chars[i] = chars[i + 1] = ' '; i++; }
      else if (ch === "'" || ch === '"' || ch === '`') { state = ch; chars[i] = ' '; }
    } else if (state === 'line') {
      if (ch === '\n') state = 'code'; else chars[i] = ' ';
    } else if (state === 'block') {
      if (ch === '*' && next === '/') { chars[i] = chars[i + 1] = ' '; state = 'code'; i++; }
      else if (ch !== '\n' && ch !== '\r') chars[i] = ' ';
    } else {
      if (ch === '\\') { chars[i] = ' '; if (i + 1 < source.length) { chars[i + 1] = source[i + 1] === '\n' ? '\n' : ' '; i++; } }
      else if (ch === state) { chars[i] = ' '; state = 'code'; }
      else if (ch !== '\n' && ch !== '\r') chars[i] = ' ';
    }
  }
  return chars.join('');
}

function parseAllowedSetters(source) {
  var match = source.match(/Allowed A\.sim setters:\s*([^\n*]+)/);
  return match ? match[1].split(',').map(function (name) { return name.trim(); }).filter(Boolean) : [];
}

function scan(source, options) {
  options = options || {};
  var file = options.file || '', allowed = options.allowedSetters || [], code = maskCommentsAndStrings(source), findings = [], m;
  var stateRe = /\bA\s*(?:\.\s*(state|LIMITS)\b|\[\s*(['"])(state|LIMITS)\2\s*\])/g;
  while ((m = stateRe.exec(code))) findings.push({ line: lineAt(code, m.index), pattern: 'A.' + (m[1] || m[3]) });
  var bracketStateRe = /\bA\s*\[\s*(['"])(state|LIMITS)\1\s*\]/g;
  while ((m = bracketStateRe.exec(source))) {
    if (code[m.index] === 'A') findings.push({ line: lineAt(source, m.index), pattern: 'A.' + m[2] });
  }
  var simRe = /\bA\s*(?:\.\s*sim\b|\[\s*(['"])sim\1\s*\])/g;
  while ((m = simRe.exec(code))) {
    var tail = code.slice(simRe.lastIndex), methodMatch = tail.match(/^\s*\.\s*([A-Za-z_$][\w$]*)\s*\(/);
    var method = methodMatch && methodMatch[1];
    if (!method || file !== 'js/presenter.js' || allowed.indexOf(method) < 0) {
      findings.push({ line: lineAt(code, m.index), pattern: 'A.sim' + (method ? '.' + method : ' (indirect or computed access)') });
    }
  }
  var bracketSimRe = /\bA\s*\[\s*(['"])sim\1\s*\]/g;
  while ((m = bracketSimRe.exec(source))) {
    if (code[m.index] === 'A') findings.push({ line: lineAt(source, m.index), pattern: 'A.sim (computed access)' });
  }
  return findings.sort(function (a, b) { return a.line - b.line; });
}

function lineAt(source, offset) { return source.slice(0, offset).split('\n').length; }

module.exports = {
  scan: scan,
  parseAllowedSetters: parseAllowedSetters,
  expectedPresenterSetters: EXPECTED_PRESENTER_SETTERS.slice(),
  files: FILES.slice()
};

if (require.main === module) {
  var presenterSource = fs.readFileSync(path.join(ROOT, 'js/presenter.js'), 'utf8');
  var allowed = parseAllowedSetters(presenterSource), headerProblem = allowed.join(',') !== EXPECTED_PRESENTER_SETTERS.join(',');
  if (headerProblem) console.log('  FAIL  js/presenter.js: declared sim setter list does not match guard policy');
  var found = headerProblem ? 1 : 0;
  FILES.forEach(function (file) {
    var source = fs.readFileSync(path.join(ROOT, file), 'utf8');
    scan(source, { file: file, allowedSetters: allowed }).forEach(function (finding) {
      console.log('  FAIL  ' + file + ':' + finding.line + ' found "' + finding.pattern + '"');
      found++;
    });
  });
  if (found) {
    console.log('\nFAIL: ' + found + ' issue(s) found');
    process.exit(1);
  }
  console.log('\nPASS: UI reads snapshots and presenter uses only declared sim setters');
}
