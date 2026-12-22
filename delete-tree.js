'use strict';
// Deletes a linked worktree's folder on a worker thread of its own: node_modules alone is tens of thousands of
// files, and on the main thread each one would come in between keystrokes and terminal output.
// Neither git nor fs.rm does this reliably. git stops at the first file it cannot delete (a path over 260
// characters, a file in use) and forgets the worktree all the same. Electron's fs takes an .asar file for a folder:
// fs.rm cannot delete it and, with retries on every folder level above it, practically never returns. original-fs
// is Electron's fs without that.
// The worker's code is inline (eval), so nothing has to be read from inside the app archive.

const { Worker } = require('worker_threads');

const WORKER = `
const { parentPort, workerData: root } = require('worker_threads');
const path = require('path');
let fs;
try { fs = require('original-fs'); } catch { fs = require('fs'); } // plain Node in tests

let failed; // the first entry of this round that could not be deleted
const fail = (e, p) => { failed ??= { code: e.code || e.message, path: p }; };
const isDir = (p) => { try { return fs.lstatSync(p).isDirectory(); } catch { return false; } };

// Goes on past what it cannot delete, so as little as possible stays. Links and junctions (pnpm) are removed
// themselves, never followed.
function remove(p, dir) {
  if (!dir) {
    try { fs.unlinkSync(p); return; } catch (e) {
      if (e.code === 'ENOENT') return;
      if (!isDir(p)) { fail(e, p); return; } // a folder listed as a link: OneDrive's placeholders
    }
  }
  const before = failed;
  removeChildren(p, () => true);
  try { fs.rmdirSync(p); } catch (e) { if (e.code !== 'ENOENT' && failed === before) fail(e, p); }
}

function removeChildren(dir, wanted) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { if (e.code !== 'ENOENT') fail(e, dir); return; }
  for (const e of entries) if (wanted(e.name)) remove(path.join(dir, e.name), e.isDirectory());
}

// The .git file goes last and comes back if the folder itself stays: with it the folder is still a worktree for
// git, so it stays in the list and can be removed again.
function round() {
  failed = undefined;
  removeChildren(root, (name) => name !== '.git');
  if (failed) return;
  const link = path.join(root, '.git');
  let content = null;
  try { content = fs.readFileSync(link); } catch { /* already gone */ }
  remove(root, true);
  if (failed && content && isDir(root)) { try { fs.writeFileSync(link, content); } catch { /* being deleted */ } }
}

// a program that was just closed, or a virus scanner, holds files for a moment
const pause = new Int32Array(new SharedArrayBuffer(4));
if (isDir(root)) {
  round();
  for (const ms of [200, 400, 800, 1600, 3000]) {
    if (!failed) break;
    Atomics.wait(pause, 0, 0, ms);
    round();
  }
}
parentPort.postMessage(failed || null);
`;

// Resolves to null once the folder is gone, otherwise to { code, path } of what could not be deleted.
function deleteTree(root) {
  return new Promise((resolve) => {
    const worker = new Worker(WORKER, { eval: true, workerData: root });
    worker.unref(); // never keeps the app from quitting
    worker.on('message', resolve);
    worker.on('error', (e) => resolve({ code: e.message, path: root }));
    worker.on('exit', (code) => resolve({ code: `worker exited (${code})`, path: root })); // no effect after a message
  });
}

module.exports = { deleteTree };
