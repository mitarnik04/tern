'use strict';
// node-pty reads every terminal's ConPTY output on its own worker thread. Each worker is a full V8
// isolate with the default heap reservations, about 5 MB per open tab in the main process, for a
// thread that only copies bytes from a pipe to a socket. Give the workers small heap limits.
const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, '..', 'node_modules', 'node-pty', 'lib', 'windowsConoutConnection.js');
const from = '{ workerData: workerData });';
const to = '{ workerData: workerData, resourceLimits: { maxYoungGenerationSizeMb: 1, maxOldGenerationSizeMb: 8, codeRangeSizeMb: 2, stackSizeMb: 1 } });';

let src;
try { src = fs.readFileSync(file, 'utf8'); } catch { console.warn('patch-node-pty: node-pty not found'); process.exit(0); }
if (src.includes(to)) console.log('patch-node-pty: worker limits: already applied');
else if (src.split(from).length === 2) { fs.writeFileSync(file, src.replace(from, to)); console.log('patch-node-pty: worker limits: applied'); }
else console.warn('patch-node-pty: worker limits: pattern not found (node-pty version changed?)');
