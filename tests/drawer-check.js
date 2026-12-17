#!/usr/bin/env node
'use strict';

const fs = require('fs');
const vm = require('vm');
const path = require('path');
let passed = 0, failed = 0;
function check(name, fn) {
  try { fn(); console.log('  PASS  ' + name); passed++; }
  catch (e) { console.log('  FAIL  ' + name + ': ' + e.message); failed++; }
}
function assert(value, message) { if (!value) throw new Error(message); }

class Element {
  constructor(dataset) { this.dataset = dataset || {}; this.attrs = {}; this.listeners = {}; this.children = []; this.parentNode = null; this.inert = false; }
  addEventListener(type, fn) { (this.listeners[type] || (this.listeners[type] = [])).push(fn); }
  dispatch(type, event) { (this.listeners[type] || []).forEach(fn => fn(Object.assign({type, target:this, preventDefault(){}}, event || {}))); }
  setAttribute(key, value) { this.attrs[key] = String(value); }
  getAttribute(key) { return this.attrs[key] === undefined ? null : this.attrs[key]; }
  appendChild(child) { child.parentNode = this; this.children.push(child); return child; }
  contains(node) { for (let n=node; n; n=n.parentNode) if (n === this) return true; return false; }
  focus() { doc.activeElement = this; }
  click() { this.dispatch('click'); }
}
const classes = new Set();
const body = new Element();
body.classList = {
  contains: name => classes.has(name),
  toggle: (name, force) => { if (force === undefined ? !classes.has(name) : force) classes.add(name); else classes.delete(name); return classes.has(name); }
};
const drawer = new Element();
const toggle = new Element({drawer:'toggle'});
const close = new Element({drawer:'close'});
const backdrop = new Element({drawer:'close'});
const controlA = drawer.appendChild(new Element());
const controlB = drawer.appendChild(new Element());
drawer.appendChild(close);
const controls = [toggle, close, backdrop];
const docListeners = {};
const doc = {
  body, activeElement:toggle,
  querySelector: selector => selector === '#presenterDrawer' ? drawer : null,
  querySelectorAll: selector => selector === '[data-drawer="toggle"]' ? [toggle] : controls,
  addEventListener(type, fn) { (docListeners[type] || (docListeners[type] = [])).push(fn); },
  dispatch(type, event) { (docListeners[type] || []).forEach(fn => fn(Object.assign({type, target:doc.activeElement, preventDefault(){}}, event || {}))); }
};
const window = {AMWS:{}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../js/drawer.js'),'utf8'), {window, document:doc});
window.AMWS.presenterDrawer.init();

function effectiveInert(el) { for (let n=el; n; n=n.parentNode) if (n.inert) return true; return false; }
function effectiveHidden(el) { for (let n=el; n; n=n.parentNode) if (n.getAttribute && n.getAttribute('aria-hidden') === 'true') return true; return false; }
function state(open) {
  assert(toggle.getAttribute('aria-expanded') === String(open), 'aria-expanded must equal ' + open);
  assert(drawer.getAttribute('aria-hidden') === String(!open), 'aria-hidden must equal ' + !open);
  assert(drawer.inert === !open, 'drawer inert must equal ' + !open);
  [controlA, controlB, close].forEach(el => {
    assert(effectiveInert(el) === !open, 'descendant inert state must equal ' + !open);
    assert(effectiveHidden(el) === !open, 'descendant hidden state must equal ' + !open);
  });
}
function enterActivate() { toggle.dispatch('keydown',{key:'Enter'}); toggle.click(); toggle.dispatch('keyup',{key:'Enter'}); }
function spaceActivate() { toggle.dispatch('keydown',{key:' '}); toggle.dispatch('keyup',{key:' '}); toggle.click(); }

console.log('tests/drawer-check.js — presenter disclosure state');
check('initial controls are hidden and inert', () => state(false));
check('mouse click opens with matching ARIA and controls state', () => { toggle.click(); state(true); });
check('mouse click closes with matching ARIA and controls state', () => { toggle.click(); state(false); });
check('Enter activation opens with matching ARIA and controls state', () => { enterActivate(); state(true); });
check('Escape closes and returns focus to the toggle', () => { doc.activeElement = controlA; doc.dispatch('keydown',{key:'Escape'}); state(false); assert(doc.activeElement === toggle, 'focus should return to toggle'); });
check('Space activation opens with matching ARIA and controls state', () => { spaceActivate(); state(true); });
check('Escape closes the open disclosure', () => { doc.dispatch('keydown',{key:'Escape'}); state(false); });
check('close and backdrop controls leave state synchronized', () => { toggle.click(); state(true); close.click(); state(false); toggle.click(); state(true); backdrop.click(); state(false); });
console.log('Results: ' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exit(1);
