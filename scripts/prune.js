'use strict';

// This app only runs on this Windows x64 PC: drop node-pty's binaries for
// other platforms, its debug symbols and the C++ sources it ships for rebuilding.
const fs = require('fs');
const path = require('path');

const ptyDir = path.join(__dirname, '..', 'node_modules', 'node-pty');
const keep = `${process.platform}-${process.arch}`;
let freed = 0;

function size(p) {
  const st = fs.statSync(p);
  if (!st.isDirectory()) return st.size;
  return fs.readdirSync(p).reduce((sum, f) => sum + size(path.join(p, f)), 0);
}

function remove(p) {
  if (!fs.existsSync(p)) return;
  freed += size(p);
  fs.rmSync(p, { recursive: true, force: true });
}

function removePdb(dir) {
  if (!fs.existsSync(dir)) return;
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) removePdb(p);
    else if (f.endsWith('.pdb')) remove(p);
  }
}

const prebuilds = path.join(ptyDir, 'prebuilds');
if (fs.existsSync(prebuilds)) {
  for (const d of fs.readdirSync(prebuilds)) if (d !== keep) remove(path.join(prebuilds, d));
  removePdb(prebuilds);
}
for (const d of ['deps', 'third_party', 'src']) remove(path.join(ptyDir, d));

console.log(`prune: ${(freed / 1024 / 1024).toFixed(1)} MB entfernt (behalten: ${keep})`);
