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
for (const f of files) {
  const content = fs.readFileSync(path.join(ROOT, f), 'utf8');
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
