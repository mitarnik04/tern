'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('api', {
  // terminals
  createPty: (opts) => ipcRenderer.invoke('pty:create', opts),
  resumeSession: (s) => ipcRenderer.invoke('session:resume', s),
  findOpencodeSession: (s) => ipcRenderer.invoke('session:findOpencode', s),
  shellPrompt: (cwd) => ipcRenderer.invoke('shell:prompt', cwd),
  gitStatus: (dir) => ipcRenderer.invoke('gitx:status', dir),
  gitBranches: (dir) => ipcRenderer.invoke('gitx:branches', dir),
  gitWorktrees: (dir) => ipcRenderer.invoke('gitx:worktrees', dir),
  gitOp: (dir, name, args) => ipcRenderer.invoke('gitx:op', dir, name, args),
  gitDiff: (dir, args) => ipcRenderer.invoke('gitx:diff', dir, args),
  showInFolder: (file) => ipcRenderer.send('gitx:reveal', file),
  writePty: (id, data) => ipcRenderer.send('pty:write', id, data),
  resizePty: (id, cols, rows) => ipcRenderer.send('pty:resize', id, cols, rows),
  killPty: (id) => ipcRenderer.send('pty:kill', id),
  onPtyData: (cb) => ipcRenderer.on('pty:data', (_e, id, data) => cb(id, data)),
  onPtyExit: (cb) => ipcRenderer.on('pty:exit', (_e, id, code) => cb(id, code)),

  // data
  getConfig: () => ipcRenderer.invoke('config:get'),
  getDefaults: () => ipcRenderer.invoke('config:defaults'),
  setConfig: (patch) => ipcRenderer.invoke('config:set', patch),
  appInfo: () => ipcRenderer.invoke('app:info'),
  scanProjects: () => ipcRenderer.invoke('projects:scan'),
  gitInfo: (dir) => ipcRenderer.invoke('git:info', dir),
  gitWatch: (roots) => ipcRenderer.send('git:watch', roots),
  onGitChanged: (cb) => ipcRenderer.on('git:changed', (_e, root) => cb(root)),
  gitAutoFetch: (dir) => ipcRenderer.invoke('gitx:autofetch', dir),
  prInfo: (dir) => ipcRenderer.invoke('gitx:pr', dir),
  pickFolders: () => ipcRenderer.invoke('dialog:pickFolders'),
  pickImage: () => ipcRenderer.invoke('dialog:pickImage'),

  // system
  readClipboard: () => ipcRenderer.invoke('clipboard:read'),
  writeClipboard: (text) => ipcRenderer.send('clipboard:write', text),
  openExplorer: (dir) => ipcRenderer.send('open:explorer', dir),
  openEditor: (dir) => ipcRenderer.send('open:editor', dir),
  openExternal: (url) => ipcRenderer.send('open:external', url),
  notify: (payload) => ipcRenderer.send('notify', payload),
  onFocusTab: (cb) => ipcRenderer.on('tab:focus', (_e, id) => cb(id)),
  pathForFile: (file) => webUtils.getPathForFile(file),
  setTitleBarSymbolColor: (color, dark) => ipcRenderer.send('titlebar:colors', color, dark),

  // custom themes
  listThemes: () => ipcRenderer.invoke('themes:list'),
  themesDir: () => ipcRenderer.invoke('themes:dir'),
  openThemes: () => ipcRenderer.send('themes:open'),
  onThemesChanged: (cb) => ipcRenderer.on('themes:changed', (_e, list) => cb(list)),

  // updates
  onUpdateReady: (cb) => ipcRenderer.on('update:ready', (_e, version) => cb(version)),
  installUpdate: () => ipcRenderer.send('update:install'),
});
