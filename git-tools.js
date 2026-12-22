'use strict';
// Git for Tern's Git and Worktrees sessions: status, staging, commits, branches, sync, stashes and
// worktrees. Every operation is a plain git command in the repository; nothing is cached here.

const { execFileOff } = require('./exec-off');
const { deleteTree } = require('./delete-tree');
const fs = require('fs');
const path = require('path');

// Runs git and always resolves: { ok, out, err }. Prompts on the terminal are switched off, so a
// command that would ask for credentials fails instead of hanging (Git Credential Manager still
// shows its own window).
function git(cwd, args, { input, timeout = 120000, env } = {}) {
  return new Promise((resolve) => {
    execFileOff('git', ['-c', 'core.quotepath=off', '-c', 'color.ui=false', ...args], {
      cwd, timeout, windowsHide: true, maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', ...env },
    }, (err, stdout, stderr) => {
      resolve({ ok: !err, out: stdout || '', err: (stderr || (err && err.message) || '').trim() });
    }, input);
  });
}

const exists = (p) => { try { fs.accessSync(p); return true; } catch { return false; } };

// ---------------------------------------------------------------- status

// git status --porcelain=v2 -z: staged and unstaged files, conflicts, branch and upstream.
// All in one round of git starts, each of which costs 100-300 ms on Windows with a virus scanner: nothing waits
// for the repository root first, since every command works from a subfolder too and porcelain status gives
// paths from the root wherever it runs.
async function status(dir) {
  const [top, st, stash, last] = await Promise.all([
    git(dir, ['rev-parse', '--path-format=absolute', '--show-toplevel', '--git-common-dir']),
    git(dir, ['status', '--porcelain=v2', '--branch', '-z', '--untracked-files=all']),
    git(dir, ['stash', 'list', '-z', '--format=%gd%x1f%gs%x1f%ct']),
    git(dir, ['log', '-1', '--format=%B']),
  ]);
  if (!top.ok) return { repo: false };
  const [toplevel, common] = top.out.trim().split('\n');
  const root = path.normalize(toplevel);
  const info = {
    repo: true, root, branch: null, detached: false, upstream: null, ahead: 0, behind: 0,
    staged: [], changes: [], conflicts: [], stashes: [], lastMessage: last.ok ? last.out.trim() : '',
    hasCommits: last.ok, mainRoot: common ? path.dirname(path.normalize(common)) : root,
  };
  const parts = st.out.split('\0');
  for (let i = 0; i < parts.length; i++) {
    const line = parts[i];
    if (!line) continue;
    if (line.startsWith('# branch.oid ')) info.sha = line.slice(13, 20); // shown when detached
    else if (line.startsWith('# branch.head ')) {
      info.branch = line.slice(14);
      if (info.branch === '(detached)') { info.detached = true; info.branch = null; }
    } else if (line.startsWith('# branch.upstream ')) info.upstream = line.slice(18);
    else if (line.startsWith('# branch.ab ')) {
      const m = line.match(/\+(\d+) -(\d+)/);
      if (m) { info.ahead = +m[1]; info.behind = +m[2]; }
    } else if (line[0] === '1' || line[0] === '2') {
      // "1 XY sub mH mI mW hH hI path" / "2 XY sub mH mI mW hH hI Xscore path" + "\0origPath"
      const f = line.split(' ');
      const xy = f[1];
      const file = f.slice(line[0] === '1' ? 8 : 9).join(' ');
      const orig = line[0] === '2' ? parts[++i] : null;
      if (xy[0] !== '.') info.staged.push({ path: file, orig, status: xy[0] });
      if (xy[1] !== '.') info.changes.push({ path: file, orig: null, status: xy[1] });
    } else if (line[0] === 'u') {
      info.conflicts.push({ path: line.split(' ').slice(10).join(' '), status: 'U' });
    } else if (line[0] === '?') {
      info.changes.push({ path: line.slice(2), orig: null, status: '?' });
    }
  }
  if (stash.ok) {
    for (const rec of stash.out.split('\0').filter(Boolean)) {
      const [ref, subject, date] = rec.split('\x1f');
      info.stashes.push({ ref, index: Number(ref.match(/\{(\d+)\}/)?.[1] || 0), subject, date: +date });
    }
  }
  return info;
}

// ---------------------------------------------------------------- branches

// Local and remote branches. "gone": the branch tracked a remote branch that no longer exists
// (deleted after its pull request, found by fetch --prune). "worktree": the folder where the
// branch is checked out, if not here. Sorted by name, case ignored, as Visual Studio lists them.
async function branches(dir) {
  const fmt = ['%(refname)', '%(refname:short)', '%(upstream:short)', '%(upstream:track)', '%(worktreepath)',
    '%(HEAD)', '%(committerdate:unix)', '%(subject)'].join('%1f');
  const r = await git(dir, ['for-each-ref', `--format=${fmt}`, 'refs/heads', 'refs/remotes']);
  if (!r.ok) return { local: [], remote: [], error: r.err };
  const local = [];
  const remote = [];
  for (const line of r.out.split('\n').filter(Boolean)) {
    const [ref, name, upstream, track, worktree, head, date, subject] = line.split('\x1f');
    if (ref.startsWith('refs/remotes/')) {
      if (ref.endsWith('/HEAD')) continue;
      remote.push({ name, date: +date, subject });
    } else {
      local.push({
        name, upstream: upstream || null, gone: /gone/.test(track),
        ahead: +(track.match(/ahead (\d+)/)?.[1] || 0), behind: +(track.match(/behind (\d+)/)?.[1] || 0),
        current: head === '*', worktree: worktree ? path.normalize(worktree) : null, date: +date, subject,
      });
    }
  }
  const byName = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  return { local: local.sort(byName), remote: remote.sort(byName) };
}

// ---------------------------------------------------------------- worktrees

// git's list alone, the main worktree first
async function listWorktrees(dir) {
  const r = await git(dir, ['worktree', 'list', '--porcelain']);
  if (!r.ok) return { list: [], error: r.err };
  const list = [];
  let cur = null;
  for (const line of r.out.split('\n')) {
    if (line.startsWith('worktree ')) { cur = { path: path.normalize(line.slice(9)), branch: null, head: null }; list.push(cur); }
    else if (!cur) continue;
    else if (line.startsWith('HEAD ')) cur.head = line.slice(5, 12);
    else if (line.startsWith('branch ')) cur.branch = line.slice(7).replace(/^refs\/heads\//, '');
    else if (line === 'detached') cur.detached = true;
    else if (line === 'bare') cur.bare = true;
    else if (line.startsWith('locked')) cur.locked = line.slice(7) || true;
    else if (line.startsWith('prunable')) cur.prunable = line.slice(9) || true;
  }
  list.forEach((w, i) => { w.main = i === 0; });
  return { list };
}

async function worktrees(dir) {
  const { list, error } = await listWorktrees(dir);
  if (error) return { list, error };
  // per worktree: uncommitted files, commits not pushed, last commit
  await Promise.all(list.map(async (w) => {
    if (removing.has(w.path.toLowerCase())) return; // git working in the folder would keep Windows from deleting it
    if (w.bare || w.prunable || !exists(w.path)) { w.missing = !exists(w.path); return; }
    const [st, log] = await Promise.all([
      git(w.path, ['status', '--porcelain=v2', '--branch', '--untracked-files=all']),
      git(w.path, ['log', '-1', '--format=%s%x1f%ct']),
    ]);
    if (st.ok) {
      const lines = st.out.split('\n');
      w.dirty = lines.filter((l) => l && !l.startsWith('#')).length;
      const ab = lines.find((l) => l.startsWith('# branch.ab '))?.match(/\+(\d+) -(\d+)/);
      w.ahead = ab ? +ab[1] : 0;
      w.upstream = lines.some((l) => l.startsWith('# branch.upstream '));
    }
    if (log.ok) { const [subject, date] = log.out.trim().split('\x1f'); w.subject = subject; w.date = +date; }
  }));
  return { list };
}

// Removes a linked worktree completely: the folder with everything in it (ignored files such as node_modules
// too), then git's own record. The branch stays. The folder goes first: while anything of it is left, git still
// knows the worktree, so Tern lists it and it can be removed again. A second request for a folder that is already
// being deleted (another view) waits for the first.
const removing = new Map(); // lower-case path -> promise

function removeWorktree(dir, wtPath) {
  const key = path.normalize(wtPath).toLowerCase();
  if (!removing.has(key)) removing.set(key, doRemoveWorktree(dir, wtPath).finally(() => removing.delete(key)));
  return removing.get(key);
}

async function doRemoveWorktree(dir, wtPath) {
  // only a folder that git lists as a linked worktree is ever deleted; the first entry is the main one
  const { list, error } = await listWorktrees(dir);
  const known = list.slice(1).some((w) => w.path.toLowerCase() === path.normalize(wtPath).toLowerCase());
  if (!known) return { ok: false, err: error || 'not a linked worktree' };
  const failed = await deleteTree(path.normalize(wtPath));
  if (failed) return { ok: false, err: `${path.relative(wtPath, failed.path) || path.basename(wtPath)}: ${failed.code}` };
  // the folder is gone, only git's record is left; --force twice: also when the worktree is locked
  const r = await git(dir, ['worktree', 'remove', '--force', '--force', wtPath]);
  await git(dir, ['worktree', 'prune']);
  return { ok: r.ok, err: r.err };
}

// ---------------------------------------------------------------- operations

const files = (list) => ['--', ...list];

async function discard(root, items) {
  // tracked: back to the last commit, in index and working tree; new files: deleted
  const tracked = items.filter((f) => f.status !== '?' && f.status !== 'A');
  const added = items.filter((f) => f.status === 'A');
  const untracked = items.filter((f) => f.status === '?');
  if (tracked.length) {
    const r = await git(root, ['restore', '--staged', '--worktree', '--source=HEAD', ...files(tracked.map((f) => f.path))]);
    if (!r.ok) return r;
  }
  if (added.length) {
    const r = await git(root, ['rm', '-f', '--cached', '-q', ...files(added.map((f) => f.path))]);
    if (!r.ok) return r;
  }
  for (const f of [...added, ...untracked]) {
    try { fs.rmSync(path.join(root, f.path), { force: true }); } catch (e) { return { ok: false, err: e.message }; }
  }
  return { ok: true };
}

async function push(root, info) {
  if (info.upstream) return git(root, ['push']);
  const remotes = (await git(root, ['remote'])).out.split('\n').filter(Boolean);
  if (!remotes.length) return { ok: false, err: 'no remote' };
  const remote = remotes.includes('origin') ? 'origin' : remotes[0];
  return git(root, ['push', '-u', remote, info.branch]);
}

async function op(dir, name, a = {}) {
  const info = await status(dir);
  if (!info.repo) return { ok: false, err: 'not a git repository' };
  const root = info.root;
  switch (name) {
    case 'stage': return git(root, ['add', '-A', ...files(a.paths)]);
    case 'stageAll': return git(root, ['add', '-A']);
    case 'unstage':
      return info.hasCommits ? git(root, ['restore', '--staged', ...files(a.paths)]) : git(root, ['rm', '--cached', '-r', '-q', ...files(a.paths)]);
    case 'unstageAll': return info.hasCommits ? git(root, ['reset', '-q']) : git(root, ['rm', '--cached', '-r', '-q', '.']);
    case 'discard': return discard(root, a.items);
    case 'commit': {
      if (a.all) { const s = await git(root, ['add', '-A']); if (!s.ok) return s; }
      const r = await git(root, ['commit', ...(a.amend ? ['--amend'] : []), '-F', '-'], { input: a.message });
      if (!r.ok || !a.then) return r;
      return a.then === 'push' ? push(root, await status(root)) : sync(root);
    }
    case 'fetch': return git(root, ['fetch', '--all', '--prune']);
    case 'pull': return git(root, ['pull']);
    case 'push': return push(root, info);
    case 'sync': return sync(root);
    case 'switch': {
      // carry the changes (git refuses when they collide with the target), stash them first,
      // or throw them away; a remote branch becomes a local branch that tracks it
      if (a.mode === 'stash') {
        const s = await git(root, ['stash', 'push', '-u', '-m', `Tern: ${info.branch || info.sha} → ${a.branch}`]);
        if (!s.ok) return s;
      }
      const args = ['switch'];
      if (a.mode === 'discard') args.push('--discard-changes');
      if (a.remote) {
        const local = a.branch.replace(/^[^/]+\//, '');
        const has = (await git(root, ['rev-parse', '--verify', '--quiet', `refs/heads/${local}`])).ok;
        args.push(...(has ? [local] : ['-c', local, '--track', a.branch]));
      } else args.push(a.branch);
      const r = await git(root, args);
      if (r.ok && a.mode === 'discard') await git(root, ['clean', '-fdq']);
      return r;
    }
    case 'createBranch':
      return a.checkout ? git(root, ['switch', '-c', a.name, a.base]) : git(root, ['branch', a.name, a.base]);
    case 'deleteBranch': return git(root, ['branch', a.force ? '-D' : '-d', a.name]);
    case 'deleteRemoteBranch': {
      const [remote, ...rest] = a.name.split('/');
      return git(root, ['push', remote, '--delete', rest.join('/')]);
    }
    case 'stash': return git(root, ['stash', 'push', '-u', ...(a.message ? ['-m', a.message] : [])]);
    case 'stashPop': return git(root, ['stash', 'pop', `stash@{${a.index}}`]);
    case 'stashApply': return git(root, ['stash', 'apply', `stash@{${a.index}}`]);
    case 'stashDrop': return git(root, ['stash', 'drop', `stash@{${a.index}}`]);
    case 'removeWorktree': return removeWorktree(info.mainRoot, a.path);
    case 'pruneWorktrees': return git(info.mainRoot, ['worktree', 'prune']);
    default: return { ok: false, err: `unknown operation ${name}` };
  }
}

// pull, then push; a branch without a remote branch has nothing to pull and is only pushed
async function sync(root) {
  if ((await status(root)).upstream) {
    const p = await git(root, ['pull']);
    if (!p.ok) return p;
  }
  return push(root, await status(root));
}

// Unified diff of one file: staged against HEAD, or the working tree against the index. A new,
// untracked file shows as fully added.
async function diff(dir, { path: file, staged, status: st }) {
  const top = await git(dir, ['rev-parse', '--show-toplevel']);
  if (!top.ok) return { ok: false, err: top.err };
  const root = path.normalize(top.out.trim());
  // the whole file as context: the changes are shown where they are in it, as in Visual Studio
  const full = '--unified=1000000';
  if (st === '?') return git(root, ['diff', full, '--no-index', '--', process.platform === 'win32' ? 'NUL' : '/dev/null', file]).then((r) => ({ ok: true, out: r.out }));
  return git(root, ['diff', full, '--no-ext-diff', ...(staged ? ['--cached'] : []), '--', file]);
}

// ---------------------------------------------------------------- pull request of the branch

// The hosting service behind a remote URL: GitHub (github.com) or Azure DevOps (dev.azure.com and the
// older <org>.visualstudio.com), over HTTPS or SSH.
function parseRemote(url) {
  const dec = (x) => { try { return decodeURIComponent(x); } catch { return x; } }; // 'Web%20Shop' in the URL
  let m = url.match(/^(?:https?:\/\/(?:[^@/]+@)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([^/]+)\/(.+?)(?:\.git)?\/?$/i);
  if (m) return { kind: 'github', owner: m[1], repo: m[2] };
  m = url.match(/^https?:\/\/(?:[^@/]+@)?dev\.azure\.com\/([^/]+)\/([^/]+)\/_git\/([^/?#]+?)\/?$/i)
    || url.match(/^(?:ssh:\/\/)?git@ssh\.dev\.azure\.com:?\/?v3\/([^/]+)\/([^/]+)\/([^/]+?)\/?$/i);
  if (m) return { kind: 'azure', base: `https://dev.azure.com/${m[1]}`, org: m[1], project: dec(m[2]), repo: dec(m[3]), credPath: `${m[1]}/${m[2]}/_git/${m[3]}` };
  m = url.match(/^https?:\/\/(?:[^@/]+@)?([^./]+)\.visualstudio\.com\/(?:DefaultCollection\/)?([^/]+)\/_git\/([^/?#]+?)\/?$/i)
    || url.match(/^(?:ssh:\/\/)?[^@]+@vs-ssh\.visualstudio\.com:?\/?v3\/([^/]+)\/([^/]+)\/([^/]+?)\/?$/i);
  if (m) return { kind: 'azure', base: `https://${m[1]}.visualstudio.com`, org: m[1], project: dec(m[2]), repo: dec(m[3]), credPath: `${m[2]}/_git/${m[3]}`, host: `${m[1]}.visualstudio.com` };
  return null;
}

// The credentials git itself uses for this host, from its credential helper (Git Credential Manager).
// Never interactive: without stored credentials nothing pops up, the request simply goes without.
async function credentialsFor(host, credPath) {
  const input = `protocol=https\nhost=${host}\n${credPath ? `path=${credPath}\n` : ''}\n`;
  const r = await new Promise((resolve) => {
    execFileOff('git', ['-c', 'credential.interactive=false', 'credential', 'fill'], {
      timeout: 10000, windowsHide: true,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', GIT_ASKPASS: '', SSH_ASKPASS: '' },
    }, (err, stdout) => resolve(err ? '' : stdout), input);
  });
  const get = (k) => r.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1];
  return get('password') ? { user: get('username') || '', password: get('password') } : null;
}

const httpFetch = (...a) => (require('electron').net?.fetch || fetch)(...a); // Chromium's stack: system proxy

async function getJson(url, headers) {
  try {
    const res = await httpFetch(url, { headers, signal: AbortSignal.timeout(10000) });
    return res.ok ? { ok: true, data: await res.json() } : { ok: false, status: res.status };
  } catch { return { ok: false, status: 0 }; }
}

async function githubPr(r, branch) {
  const cred = await credentialsFor('github.com');
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'Tern' };
  const url = `https://api.github.com/repos/${r.owner}/${r.repo}/pulls?head=${encodeURIComponent(`${r.owner}:${branch}`)}&state=all&per_page=10`;
  let res = cred ? await getJson(url, { ...headers, Authorization: `Bearer ${cred.password}` }) : { ok: false };
  if (!res.ok) res = await getJson(url, headers); // public repositories need no sign-in
  if (!res.ok) return null;
  const pr = pickPr(res.data.map((p) => ({
    number: p.number, title: p.title, url: p.html_url, draft: !!p.draft, created: Date.parse(p.created_at),
    state: p.merged_at ? 'merged' : p.state === 'open' ? 'open' : 'closed',
  })));
  return pr && { ...pr, host: 'GitHub' };
}

async function azurePr(r, branch) {
  const cred = await credentialsFor(r.host || 'dev.azure.com', r.credPath);
  const headers = { Accept: 'application/json' };
  if (cred) {
    // Git Credential Manager keeps a Microsoft Entra token (a JWT) or a personal access token
    headers.Authorization = /^eyJ/.test(cred.password) ? `Bearer ${cred.password}`
      : `Basic ${Buffer.from(`${cred.user}:${cred.password}`).toString('base64')}`;
  }
  const url = `${r.base}/${encodeURIComponent(r.project)}/_apis/git/repositories/${encodeURIComponent(r.repo)}/pullrequests`
    + `?searchCriteria.sourceRefName=${encodeURIComponent(`refs/heads/${branch}`)}&searchCriteria.status=all&$top=10&api-version=7.1`;
  const res = await getJson(url, headers);
  if (!res.ok || !Array.isArray(res.data?.value)) return null;
  const web = `${r.base}/${encodeURIComponent(r.project)}/_git/${encodeURIComponent(r.repo)}/pullrequest/`;
  const pr = pickPr(res.data.value.map((p) => ({
    number: p.pullRequestId, title: p.title, url: web + p.pullRequestId, draft: !!p.isDraft, created: Date.parse(p.creationDate),
    state: p.status === 'completed' ? 'merged' : p.status === 'active' ? 'open' : 'closed',
  })));
  return pr && { ...pr, host: 'Azure DevOps' };
}

// an open pull request wins; otherwise the newest one (merged or closed)
function pickPr(list) {
  const sorted = list.sort((a, b) => b.created - a.created);
  return sorted.find((p) => p.state === 'open') || sorted[0] || null;
}

// Cached per remote and branch: the footer asks every few seconds, the service is asked once a minute.
const prCache = new Map();
const PR_TTL = 60000;

async function prInfo(dir) {
  // The pull request's source is where the branch is pushed to (@{push}), not its upstream: a branch made from
  // origin/dev (git worktree add -b feat … origin/dev) tracks dev and would show dev's pull request. When git
  // cannot tell (that same case), the same name on the upstream's remote, else on origin.
  const [head, push, up] = await Promise.all([
    git(dir, ['symbolic-ref', '--short', '-q', 'HEAD']),
    git(dir, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{push}']),
    git(dir, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}']),
  ]);
  if (!head.ok) return null; // detached
  const branch = head.out.trim();
  let remote = 'origin';
  let remoteBranch = branch;
  const target = (push.ok ? push : up).out.trim();
  if ((push.ok || up.ok) && target.includes('/')) {
    const remotes = (await git(dir, ['remote'])).out.split('\n').filter(Boolean);
    const name = remotes.sort((a, b) => b.length - a.length).find((x) => target.startsWith(`${x}/`));
    if (name) { remote = name; if (push.ok) remoteBranch = target.slice(name.length + 1); }
  }
  const url = await git(dir, ['remote', 'get-url', remote]);
  const r = url.ok && parseRemote(url.out.trim());
  if (!r) return null;
  const key = `${url.out.trim()}|${remoteBranch}`;
  const hit = prCache.get(key);
  if (hit && Date.now() - hit.at < PR_TTL) return hit.value;
  const value = await (r.kind === 'github' ? githubPr(r, remoteBranch) : azurePr(r, remoteBranch)).catch(() => null);
  prCache.set(key, { at: Date.now(), value });
  return value;
}

function register(ipcMain) {
  ipcMain.handle('gitx:pr', (_e, dir) => prInfo(dir));
  ipcMain.handle('gitx:status', (_e, dir) => status(dir));
  ipcMain.handle('gitx:branches', (_e, dir) => branches(dir));
  ipcMain.handle('gitx:worktrees', (_e, dir) => worktrees(dir));
  ipcMain.handle('gitx:op', (_e, dir, name, args) => op(dir, name, args));
  // Auto fetch, as the Fetch button does it, but in the background: it never asks for credentials, not even in
  // Git Credential Manager's window, so a sign-in that is needed fails, and the window stops fetching there.
  ipcMain.handle('gitx:autofetch', async (_e, dir) => {
    const r = await git(dir, ['fetch', '--all', '--prune'], { timeout: 60000, env: { GCM_INTERACTIVE: 'never' } });
    return { ok: r.ok, signIn: !r.ok && /authentication|could not read (username|password)|terminal prompts disabled|permission denied|\b40[13]\b/i.test(r.err) };
  });
  ipcMain.handle('gitx:diff', (_e, dir, args) => diff(dir, args));
  ipcMain.on('gitx:reveal', (_e, file) => require('electron').shell.showItemInFolder(file));
}

module.exports = { register, parseRemote, prInfo };
