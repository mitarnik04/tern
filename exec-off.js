'use strict';
// execFile on a worker thread. Starting a process on Windows blocks the calling thread for ~15 ms
// (CreateProcess, plus the virus scanner's check), up to ~100 ms. On the main thread that would hold
// up every keystroke and every byte of terminal output; the footer starts git every few seconds.
// The worker's code is inline (eval), so nothing has to be read from inside the app archive.

const { Worker } = require('worker_threads');

const WORKER = `
const { parentPort } = require('worker_threads');
const { execFile } = require('child_process');
parentPort.on('message', ({ id, cmd, args, opts, input }) => {
  let child;
  try {
    child = execFile(cmd, args, opts, (err, stdout, stderr) => {
      parentPort.postMessage({ id, err: err && { message: err.message, code: err.code }, stdout, stderr });
    });
  } catch (err) {
    parentPort.postMessage({ id, err: { message: err.message, code: err.code }, stdout: '', stderr: '' });
    return;
  }
  if (input !== undefined) child.stdin.end(input);
});
`;

let worker = null;
let nextId = 1;
const pending = new Map();

function getWorker() {
  if (worker) return worker;
  worker = new Worker(WORKER, { eval: true });
  worker.unref(); // never keeps the app from quitting
  worker.on('message', ({ id, err, stdout, stderr }) => {
    const done = pending.get(id);
    pending.delete(id);
    done?.(err, stdout, stderr);
  });
  const fail = (e) => {
    worker = null;
    for (const done of pending.values()) done({ message: String(e?.message || e) }, '', '');
    pending.clear();
  };
  worker.on('error', fail);
  worker.on('exit', (code) => { if (worker) fail(new Error(`worker exited (${code})`)); });
  return worker;
}

// Like child_process.execFile with a callback (err, stdout, stderr); input, if given, goes to stdin.
function execFileOff(cmd, args, opts, callback, input) {
  const id = nextId++;
  pending.set(id, callback);
  getWorker().postMessage({ id, cmd, args, opts, input });
}

module.exports = { execFileOff };
