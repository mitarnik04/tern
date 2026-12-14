'use strict';
// Watches the repositories open in tabs, as VS Code does instead of polling, and reports a change after 1 s of quiet.
// The watching runs on a worker thread, as VS Code runs its watcher in a process of its own: Node takes in every file
// event on the thread that watches, and an npm install or a build writes thousands of them, which on the main thread
// held up keystrokes by up to 260 ms. The worker's code is inline (eval), so nothing has to be read from inside the
// app archive.

const { Worker } = require('worker_threads');

const WORKER = `
const { parentPort } = require('worker_threads');
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

// Ignored as in VS Code: git's own data below the first level of .git (objects, logs), lock files and the contents
// of node_modules. Kept beyond VS Code: .git/refs, so a branch created or fetched in a terminal shows too.
const notLock = (name) => !name || !name.endsWith('.lock');
function matters(name) {
  if (!name) return true; // no name: Windows' buffer overflowed, so assume a change
  const p = name.replace(/\\\\/g, '/');
  if (/(^|\\/)node_modules\\//.test(p) || !notLock(p)) return false;
  if (p === '.git') return false; // the folder itself, reported whenever anything in it changes (git's lock files too)
  if (!p.startsWith('.git/')) return true;
  const sub = p.slice(5);
  return sub.startsWith('refs/') || !sub.includes('/');
}

const watches = new Map(); // lower-case root -> { closers, timer }

function watch(root) {
  const w = { closers: [], timer: null };
  watches.set(root.toLowerCase(), w);
  const report = () => {
    clearTimeout(w.timer);
    w.timer = setTimeout(() => parentPort.postMessage(root), 1000);
  };
  const add = (dir, recursive, keep) => {
    try {
      const fw = fs.watch(dir, { recursive }, (_ev, name) => { if (keep(name)) report(); });
      fw.on('error', () => { fw.close(); report(); }); // the folder is gone
      w.closers.push(() => fw.close());
    } catch { /* not there */ }
  };
  add(root, true, matters);
  // a linked worktree keeps HEAD and index in its own git folder, refs in the main repository's: both outside root
  const args = ['rev-parse', '--path-format=absolute', '--absolute-git-dir', '--git-common-dir'];
  execFile('git', args, { cwd: root, timeout: 4000, windowsHide: true }, (err, out) => {
    if (err || watches.get(root.toLowerCase()) !== w) return; // no longer wanted meanwhile
    const outside = (d) => { const rel = path.relative(root, d); return rel.startsWith('..') || path.isAbsolute(rel); };
    const [gitDir, commonDir] = out.trim().split(/\\r?\\n/).filter(Boolean).map((d) => path.normalize(d));
    for (const d of new Set([gitDir, commonDir])) if (d && outside(d)) add(d, false, notLock);
    if (commonDir && outside(commonDir)) add(path.join(commonDir, 'refs'), true, notLock);
  });
}

function unwatch(key) {
  const w = watches.get(key);
  clearTimeout(w.timer);
  for (const close of w.closers) close();
  watches.delete(key);
}

parentPort.on('message', (roots) => {
  const want = new Map(roots.map((r) => [path.normalize(r).toLowerCase(), path.normalize(r)]));
  for (const key of [...watches.keys()]) if (!want.has(key)) unwatch(key);
  for (const [key, root] of want) if (!watches.has(key)) watch(root);
});
`;

// onChange(root) for each change; the returned function sets which repositories are watched
function watchRepos(onChange) {
  let worker = null;
  let roots = [];
  const start = () => {
    worker = new Worker(WORKER, { eval: true });
    worker.unref(); // never keeps the app from quitting
    worker.on('message', onChange);
    worker.on('error', () => {}); // followed by exit
    worker.on('exit', () => { worker = null; });
    worker.postMessage(roots);
  };
  return (next) => {
    roots = next;
    if (worker) worker.postMessage(roots);
    else if (roots.length) start(); // also again after a worker that failed
  };
}

module.exports = { watchRepos };
