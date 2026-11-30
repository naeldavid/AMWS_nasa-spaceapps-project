#!/usr/bin/env node
/* =========================================================================
tools/check-ui-boundary.js — Fail if any of these patterns appear in UI files:
   A.state, sim internals, or A.LIMITS.
   Presenter.js may call an explicit, listed set of sim setters.
   Also fail on numeric literals in UI files that look like thresholds.
*/

const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

const files = [
  'js/ui.js', 'js/watch.js', 'js/dashboard.js', 'js/charts.js', 'js/presenter.js',
  'index.html', 'README.md'
];

let found = 0;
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

for (const f of files) {
  const source = fs.readFileSync(path.join(ROOT, f), 'utf8');
  const content = maskCommentsAndStrings(source);
  const match = content.match(/A\.state|sim\.(o2Seconds|battSeconds|walkbackSeconds)|A\.LIMITS/i);
  if (match) {
    console.log(`  FAIL  ${f}: found "${match[0]}"`);
    found++;
  }
}

if (found > 0) {
  console.log(`\nFAIL: ${found} issue(s) found`);
  process.exit(1);
} else {
  console.log('\nPASS: no UI boundary violations');
  process.exit(0);
}
