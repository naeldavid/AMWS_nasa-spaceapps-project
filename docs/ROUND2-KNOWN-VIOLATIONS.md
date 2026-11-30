# Round 2 known UI boundary violations

## DOM safety guard

Before the source changes, the old text-only guard reported two files. The
actual sink expressions at that checkpoint were:

| File and line | Expression | Classification |
| --- | --- | --- |
| `js/ui.js:78` | `el.innerHTML = html` | dynamic value |
| `js/watch.js:197` | `screenEl.innerHTML = T[current]()` | dynamic value |
| `js/watch.js:229` | `.w-alerts.innerHTML = alertsHTML(act)` | dynamic value |
| `js/watch.js:233` | `box.innerHTML = h` | dynamic value |

After the render changes, the repository scan finds no `innerHTML`, `outerHTML`,
or `insertAdjacentHTML` sinks in executable JavaScript or HTML. All four
expressions now create DOM nodes and assign dynamic content through
`textContent`.

The guard now scans all repository `.js`, `.mjs`, `.cjs`, and `.html` files
(excluding only `.git` and `node_modules`), masks comments and string contents
before finding sinks, accepts an assignment or HTML argument only when it is
one complete quoted literal, and prints a line-level result for each hit. Its
self-checks cover single-quoted and template literals, interpolation,
concatenation, non-literal values, and comment examples. It always rejects
`eval`, `new Function`, and `document.write`, including when the latter uses a
literal. This replaces the old token-presence check, which treated mentions in
comments or string examples as violations and did not distinguish static from
dynamic values.

The boundary refactor is complete in `js/ui.js`, `js/dashboard.js`, and
`js/charts.js`. The guard is intentionally not part of `npm test` because the
following two modules still access the state object directly. No failing guard
has been added to the package test command.

## `js/watch.js`

`S` aliases `A.state` at line 9. The reads and writes below therefore cross the
boundary.

| Lines | Access | Kind |
| --- | --- | --- |
| 11–13 | `msgs`, `returning`, `checklist` initialization | write |
| 134, 181, 188, 196, 228, 250, 253 | `phase`, `emSent`, `checklist`, `returning`, `emergency.active` | read |
| 280, 283–285 | `met`, `msgs` for message signatures and rendering | read |
| 296–299, 309–310 | `nav.heading`, `nav.x/y`, `nav.rover` for map rendering | read |
| 297 | initializes `nav.rover` if absent | write |
| 316, 319–320 | `msgs`, `pending` message queue | write |
| 331–333 | `emSent`, `checklist`, `returning` | write |
| 388 | `emergency.active` | read |
| 395 | `pending`, `met`, `msgs` while delivering queued messages | read and write |
| 397–400 | `returning`, `phase`, `nav.heading` | read and write |
| 408 | `msgs` assignment; `location` and `met` reads | read and write |

The module also reads simulation helpers directly: `A.sim.scenario()` at line
254, `A.sim.oneWayDelay()` at lines 315 and 407, and `A.sim.habBearing()` /
`A.sim.habDistance()` at lines 398 and 400.

## `js/presenter.js`

`S` aliases `A.state` at line 27. The reads and writes below therefore cross the
boundary.

| Lines | Access | Kind |
| --- | --- | --- |
| 31–36 | `base.metabolic`, `metabolic`, `base.spo2/temp/resp/co2/suitP` | read |
| 37–38 | `o2`, `suitBatt` | read; setters also write `o2`, `suitBatt`, `suitBattTarget` |
| 43–48 | environment/location/phase/SPE/comm/timeScale getters; location, SPE, and timeScale setters | read and write |
| 59, 61 | `rampsPaused` | write |
| 64–66 | location, phase, ramps, messages, pending queue, checklist, return/emergency flags | write |
| 78–79 | `suitBattTarget`, `suitBattDrain` | write |
| 85, 144 | emergency active/suppressed state | read |
| 169–170 | environment and custom environment | read |

The presenter also invokes simulation operations. Its explicit public setter
calls are `ramp`, `setEnvironment`, `setLocation`, `setPhase`, `setComm`,
`reset`, and `setCustomEnvField` (where available). Other direct state writes
listed above still need dedicated setters; they are not represented as safe
boundary-compliant writes yet.

## Guard status

At this checkpoint, `node tools/check-dom-safety.js` passes. The strengthened
UI boundary guard reports `js/watch.js` and `js/presenter.js` as violations.
Those exact current diagnostics are preserved in the Round 2 after log.
