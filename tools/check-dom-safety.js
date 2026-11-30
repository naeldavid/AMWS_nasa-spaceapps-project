#!/usr/bin/env node
/*
 * Reject dynamic HTML sinks and executable string APIs in UI/source files.
 * A sink is accepted only when its value is exactly one quoted literal (no
 * interpolation and no concatenation). Comments and ordinary strings are
 * masked before sink discovery so examples in prose are not treated as code.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
function sourceFiles(dir, list) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach(function (entry) {
    if (entry.isDirectory()) {
      if (entry.name !== '.git' && entry.name !== 'node_modules') sourceFiles(path.join(dir, entry.name), list);
    } else if (/\.(?:js|mjs|cjs|html)$/i.test(entry.name)) {
      list.push(path.relative(ROOT, path.join(dir, entry.name)));
    }
  });
  return list;
}

function maskRange(chars, start, end) {
  for (var i = start; i < end; i++) if (chars[i] !== '\n' && chars[i] !== '\r') chars[i] = ' ';
}

function literalEnd(source, start) {
  var quote = source[start];
  if (quote !== "'" && quote !== '"' && quote !== '`') return -1;
  for (var i = start + 1; i < source.length; i++) {
    if (source[i] === '\\') { i++; continue; }
    if (quote === '`' && source[i] === '$' && source[i + 1] === '{') return -1;
    if (source[i] === quote) return i + 1;
  }
  return -1;
}

function maskNonCode(source) {
  var chars = source.split('');
  for (var i = 0; i < source.length;) {
    if (source[i] === "'" || source[i] === '"' || source[i] === '`') {
      var end = literalEnd(source, i);
      if (end < 0) {
        // A template interpolation is still a string token for sink discovery.
        var q = source[i], j = i + 1;
        for (; j < source.length; j++) { if (source[j] === '\\') { j++; continue; } if (source[j] === q) break; }
        end = Math.min(source.length, j + 1);
      }
      maskRange(chars, i, end); i = end; continue;
    }
    if (source[i] === '/' && source[i + 1] === '/') {
      var lineEnd = source.indexOf('\n', i + 2); if (lineEnd < 0) lineEnd = source.length;
      maskRange(chars, i, lineEnd); i = lineEnd; continue;
    }
    if (source[i] === '/' && source[i + 1] === '*') {
      var blockEnd = source.indexOf('*/', i + 2); if (blockEnd < 0) blockEnd = source.length - 2;
      maskRange(chars, i, blockEnd + 2); i = blockEnd + 2; continue;
    }
    i++;
  }
  return chars.join('');
}

function pureLiteralAt(source, start) {
  while (/\s/.test(source[start] || '')) start++;
  var end = literalEnd(source, start);
  if (end < 0) return false;
  var next = end;
  while (/\s/.test(source[next] || '')) next++;
  return next === source.length || /[;,)}\]]/.test(source[next]) || source[next] === '\n';
}

function matchingParen(code, open) {
  var depth = 0;
  for (var i = open; i < code.length; i++) {
    if (code[i] === '(') depth++;
    else if (code[i] === ')' && --depth === 0) return i;
  }
  return -1;
}

function callArgs(code, open, close) {
  var depth = 0, comma = -1;
  for (var i = open + 1; i < close; i++) {
    if (code[i] === '(' || code[i] === '[' || code[i] === '{') depth++;
    else if (code[i] === ')' || code[i] === ']' || code[i] === '}') depth--;
    else if (code[i] === ',' && depth === 0) { comma = i; break; }
  }
  return comma < 0 ? null : comma + 1;
}

function lineAt(source, offset) { return source.slice(0, offset).split('\n').length; }

function scan(source) {
  var code = maskNonCode(source), findings = [], re = /\.\s*(innerHTML|outerHTML)\s*(\+=|=)|\.\s*insertAdjacentHTML\s*\(/g, m;
  while ((m = re.exec(code))) {
    var kind = m[1] || 'insertAdjacentHTML', safe = false;
    if (m[1]) safe = m[2] === '=' && pureLiteralAt(source, re.lastIndex);
    else {
      var open = code.indexOf('(', m.index), close = matchingParen(code, open), second = close < 0 ? null : callArgs(code, open, close);
      safe = second !== null && pureLiteralAt(source, second) && (function () {
        var start = second; while (/\s/.test(source[start] || '')) start++;
        var end = literalEnd(source, start); while (/\s/.test(source[end] || '')) end++; return end === close;
      })();
    }
    findings.push({ line: lineAt(source, m.index), kind: kind, safe: safe });
  }
  [
    { re: /\beval\s*\(/g, kind: 'eval' },
    { re: /\bnew\s+Function\s*\(/g, kind: 'new Function' },
    { re: /\bdocument\s*\.\s*write\s*\(/g, kind: 'document.write' }
  ].forEach(function (rule) {
    var hit; while ((hit = rule.re.exec(code))) findings.push({ line: lineAt(source, hit.index), kind: rule.kind, safe: false });
  });
  return findings.sort(function (a, b) { return a.line - b.line; });
}

function selfTest() {
  var cases = [
    ['literal innerHTML accepted', `node.innerHTML = '<b>static</b>';`, false],
    ['literal template accepted', 'node.outerHTML = `<b>static</b>`;', false],
    ['interpolated template rejected', 'node.innerHTML = `<b>${value}</b>`;', true],
    ['concatenated markup rejected', `node.innerHTML = '<b>' + value;`, true],
    ['nonliteral assignment rejected', 'node.innerHTML = value;', true],
    ['literal insertAdjacentHTML accepted', `node.insertAdjacentHTML('beforeend', '<p>static</p>');`, false],
    ['concatenated insertAdjacentHTML rejected', `node.insertAdjacentHTML('beforeend', '<p>' + value);`, true],
    ['interpolated insertAdjacentHTML rejected', 'node.insertAdjacentHTML("beforeend", `<p>${value}</p>`);', true],
    ['eval rejected', 'eval(source);', true],
    ['new Function rejected', 'new Function(source);', true],
    ['document.write rejected', `document.write('<p>static</p>');`, true],
    ['comment ignored', `// node.innerHTML = value;\nnode.textContent = value;`, false]
  ];
  var failed = 0;
  cases.forEach(function (test) {
    var actual = scan(test[1]).some(function (f) { return !f.safe; });
    var ok = actual === test[2];
    console.log((ok ? 'PASS' : 'FAIL') + ' ' + test[0]); if (!ok) { console.log('    ' + JSON.stringify(scan(test[1]))); failed++; }
  });
  return failed;
}

module.exports = { scan: scan, maskNonCode: maskNonCode, sourceFiles: sourceFiles, selfTest: selfTest };

if (require.main === module && process.argv.indexOf('--self-test') >= 0) process.exit(selfTest() ? 1 : 0);

if (require.main === module) {
  var failures = 0;
  sourceFiles(ROOT, []).sort().forEach(function (rel) {
    var content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    scan(content).forEach(function (f) {
      console.log('  ' + (f.safe ? 'PASS' : 'FAIL') + ' ' + rel + ':' + f.line + ' ' + f.kind + (f.safe ? ' (static literal)' : ' (dynamic/executable)'));
      if (!f.safe) failures++;
    });
  });
  if (failures) {
    console.log('\nFAIL: ' + failures + ' dynamic or executable sink(s) found');
    process.exit(1);
  }
  console.log('PASS: no dynamic HTML sinks or executable string APIs found');
}
