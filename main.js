'use strict';

const { app, BrowserWindow, Menu, nativeTheme, ipcMain, dialog, shell, Notification, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const { spawn } = require('child_process');
const { execFileOff } = require('./exec-off'); // process starts off the main thread
const { watchRepos } = require('./repo-watch'); // repository watching off the main thread
const pty = require('node-pty');

// ---------------------------------------------------------------- config

const CONFIG_PATH = path.join(app.getPath('userData'), 'config.json');

// The app was called "Claude Terminal" before it became Tern: take over its settings once.
const LEGACY_CONFIG = path.join(app.getPath('appData'), 'Claude Terminal', 'config.json');
if (!fs.existsSync(CONFIG_PATH) && fs.existsSync(LEGACY_CONFIG)) {
  fs.mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
  fs.copyFileSync(LEGACY_CONFIG, CONFIG_PATH);
}
// once the settings are taken over, the old folder (caches and all) is only clutter
if (fs.existsSync(CONFIG_PATH) && fs.existsSync(path.dirname(LEGACY_CONFIG))) {
  try { fs.rmSync(path.dirname(LEGACY_CONFIG), { recursive: true, force: true }); } catch { /* in use: next start */ }
}

// Language of a new install: what the installer was run in (it writes HKCU\Software\Tern\Language).
function installerLanguage() {
  try {
    const out = require('child_process').execFileSync('reg', ['query', 'HKCU\\Software\\Tern', '/v', 'Language'],
      { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    return /Language\s+REG_SZ\s+de/i.test(out) ? 'de' : 'en';
  } catch {
    return 'en';
  }
}

const DEFAULT_CONFIG = {
  roots: [],             // pinned folders (scanned for projects, sessions can start in them too)
  folders: [],           // legacy, merged into roots on load
  recent: {},            // path -> last-used timestamp
  theme: 'lagune',
  background: 'none',    // none | aurora | halo | sterne | lava | image
  bgImage: '',
  bgImageDim: 0.55,
  bgImageBlur: 0,
  opacity: 0.82,
  material: 'acrylic',   // acrylic | mica | none
  fontFamily: 'Hack',    // Warp's terminal font, bundled in assets/fonts/hack
  fontSize: 16,
  viewFontSize: 16,      // Git and Worktrees sessions: the size of code in the diff, the rest of the view in proportion
  cursorStyle: 'bar',
  shell: 'powershell',   // powershell | pwsh | cmd
  prettyPrompt: true,    // compact prompt with folder + git branch (PowerShell)
  language: 'en',        // en | de
  notifications: 'app',  // app: cards inside Tern | windows: also Windows notifications + taskbar flash | off
  activeTabStatus: true, // the status mark (working, done, needs input) on the tab that is open, not only the others
  doneSeenMark: true,    // the check mark on a finished session you have already looked at
  statusPulse: true,     // the "needs you" mark pulses twice when it appears
  agents: ['claude'],    // coding agents that can be started: claude, opencode
  defaultAgent: 'claude', // the one a plain click starts
  claudeCommand: 'claude',
  claudeArgs: '',
  opencodeCommand: 'opencode',
  opencodeArgs: '',
  opencodeTernTheme: true, // start OpenCode with the theme "tern", made from the active Tern theme
  editorCommand: 'code',  // the user's own command, when editor is 'custom'
  keptSessions: [],      // sessions kept over a restart, in sidebar order (saveKept in renderer.js)
  sessionFolders: [],    // sidebar folders defined in the settings: { id, name, kinds, project, pinned }
  autoFetch: true,       // git fetch every 3 minutes in the repositories open in tabs, as VS Code's git.autofetch
  scanDepth: 2,
  listAllSubfolders: true,
  sidebarWidth: 290,
  sidebarCollapsed: false,
  window: { width: 1400, height: 880 },
};

function loadConfig() {
  let saved = null;
  try { saved = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')); } catch { /* first start */ }
  const cfg = { ...DEFAULT_CONFIG, ...saved };
  // German was the default before English: existing setups keep it, new ones follow the installer
  if (!saved?.language) cfg.language = saved ? 'de' : installerLanguage();
  return cfg;
}

let config = loadConfig();
// Older configs kept single pinned folders separately; every pin is the same kind now.
if (config.folders?.length) {
  const roots = [...config.roots];
  for (const f of config.folders) if (!roots.some((r) => r.toLowerCase() === f.toLowerCase())) roots.push(f);
  config = { ...config, roots, folders: [] };
}
// Hack replaced Cascadia Code as the default font; move configs that still had the old default.
if (!config.fontV2) {
  if (config.fontFamily === 'Cascadia Code') config.fontFamily = 'Hack';
  config.fontV2 = true;
}
// 16 replaced 14 as the default size (Warp/OpenCode size); move configs that still had the old default.
if (!config.fontSizeV2) {
  if (config.fontSize === 14) config.fontSize = 16;
  config.fontSizeV2 = true;
}
// The editor became a choice; a command other than the old default was the user's own.
if (!config.editor) config.editor = config.editorCommand && config.editorCommand !== 'code' ? 'custom' : 'vscode';
// The on/off Windows notification setting became three states.
if ('desktopNotify' in config) {
  config.notifications = config.desktopNotify ? 'windows' : 'app';
  delete config.desktopNotify;
}
// The choice of status mark styles is gone: one style for everyone.
delete config.statusStyle;
// The agents picked in the installer (build/installer.nsh): applied once, also over existing settings,
// since a reinstall asked again; then the file goes.
{
  const setupFile = path.join(app.getPath('userData'), 'installer-setup.ini');
  let text = null;
  try { text = fs.readFileSync(setupFile, 'utf8'); } catch { /* no fresh install */ }
  if (text !== null) {
    const ini = Object.fromEntries([...text.matchAll(/^\s*(\w+)\s*=\s*(.*?)\s*$/gm)].map((m) => [m[1], m[2]]));
    const agents = { claude: ['claude'], opencode: ['opencode'], both: ['claude', 'opencode'] }[ini.agents];
    if (agents) {
      config.agents = agents;
      if (!agents.includes(config.defaultAgent)) config.defaultAgent = agents[0];
    }
    if (ini.opencodeTernTheme === '0' || ini.opencodeTernTheme === '1') config.opencodeTernTheme = ini.opencodeTernTheme === '1';
    try { fs.rmSync(setupFile, { force: true }); } catch { /* removed next time */ }
    setTimeout(() => saveConfig(), 0);
  }
}
// First start of a new version: remove what the old one left behind, so no stale files pile up.
// The installer already replaced the program files; here go the downloaded installer and caches
// built for the old version (Chromium rebuilds them). Runs before Chromium opens the caches.
// For the start screen: the first start of a new version is slow while the virus scanner checks the new files.
const firstStart = app.isPackaged && config.lastVersion !== app.getVersion() ? (config.lastVersion ? 'update' : 'install') : null;
if (app.isPackaged && config.lastVersion !== app.getVersion()) {
  const userData = app.getPath('userData');
  const stale = [path.join(process.env.LOCALAPPDATA || '', 'tern-updater'),
    ...['Cache', 'Code Cache', 'GPUCache', 'GPUPersistentCache', 'DawnGraphiteCache', 'DawnWebGPUCache',
      'GrShaderCache', 'ShaderCache'].map((d) => path.join(userData, d))];
  for (const p of stale) { try { fs.rmSync(p, { recursive: true, force: true }); } catch { /* in use */ } }
  config.lastVersion = app.getVersion();
  setTimeout(() => saveConfig(), 0);
}

let saveTimer = null;
function writeConfig() {
  saveTimer = null;
  fs.mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2));
}
function saveConfig() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(writeConfig, 200);
}
// a change made right before quitting is still waiting for its timer
app.on('will-quit', () => { if (saveTimer) { clearTimeout(saveTimer); writeConfig(); } });

// ---------------------------------------------------------------- window

let win = null;

function createWindow() {
  const w = config.window || {};
  win = new BrowserWindow({
    width: w.width || 1400,
    height: w.height || 880,
    x: w.x,
    y: w.y,
    minWidth: 720,
    minHeight: 420,
    title: 'Tern',
    icon: path.join(__dirname, 'assets', 'icon.ico'),
    backgroundColor: '#00000000',
    backgroundMaterial: config.material,
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: '#c0caf5', height: 32 },
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false, // a terminal has no use for it; it loads dictionaries
    },
  });
  // No app menu: its default accelerators (Ctrl+R, Ctrl+W …) would steal keys from the terminal.
  Menu.setApplicationMenu(null);
  win.webContents.on('before-input-event', (_e, input) => {
    if (input.type === 'keyDown' && input.key === 'F12') win.webContents.toggleDevTools();
  });
  // Shown with its first painted frame (the start screen). maximize() shows a hidden window at once, so it
  // waits too: called earlier, the window stood empty until the page painted, after an update for many seconds.
  win.once('ready-to-show', () => (w.maximized ? win.maximize() : win.show()));
  // Links never open inside Tern: web pages go to the default browser, anything else is dropped.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.on('console-message', (e) => {
    if (e.level === 'warning' || e.level === 'error') console.log(`[renderer:${e.level}] ${e.message}`);
  });
  win.loadFile(path.join(__dirname, 'src', 'index.html'), {
    query: { lang: config.language === 'en' ? 'en' : 'de', ...(firstStart && { first: firstStart, v: app.getVersion() }) },
  });

  const rememberBounds = () => {
    if (!win || win.isDestroyed()) return;
    // The restore bounds, also while maximized: Windows moves them along when a maximized window changes
    // monitors (Win+Shift+Arrow), so Tern opens again on the monitor it was last on, not where it was restored.
    config.window = { ...win.getNormalBounds(), maximized: win.isMaximized() };
    saveConfig();
  };
  win.on('resize', rememberBounds);
  win.on('move', rememberBounds);
  win.on('focus', () => win.flashFrame(false));
  win.on('closed', () => {
    for (const p of ptys.values()) { try { p.kill(); } catch { /* already gone */ } }
    ptys.clear();
    win = null;
  });
}

// Must match build.appId, the ID of the Start-menu shortcut: Windows takes the taskbar icon from it. Dev runs
// (electron.exe) get their own ID, so Windows never files the Electron icon under the installed app's.
app.setAppUserModelId(app.isPackaged ? 'dev.tern.terminal' : 'dev.tern.terminal.dev');
app.whenReady().then(() => { createWindow(); setupUpdates(); });
app.on('window-all-closed', () => app.quit());

// ---------------------------------------------------------------- updates
// Installed builds look for new releases on GitHub (see "publish" in package.json). A new version
// downloads in the background; it is installed only when the user clicks the update chip.
function setupUpdates() {
  if (!app.isPackaged) return;
  const { autoUpdater } = require('electron-updater');
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = false;
  // Updates are downloaded whole: a differential download needs the old installer kept on disk (~115 MB),
  // which the installer deletes (build/installer.nsh).
  autoUpdater.disableDifferentialDownload = true;
  autoUpdater.on('update-downloaded', (info) => win?.webContents.send('update:ready', info.version));
  autoUpdater.on('error', () => { /* offline or no release yet: the next check tries again */ });
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  setTimeout(check, 10 * 1000);
  setInterval(check, 4 * 60 * 60 * 1000);
}

ipcMain.on('update:install', () => {
  // not silent: the installer opens on its one-click "Install" page and restarts Tern when done
  if (app.isPackaged) require('electron-updater').autoUpdater.quitAndInstall(false, true);
});

// ---------------------------------------------------------------- terminals

const ptys = new Map();
let nextPtyId = 1;

// Shell integration (current directory, command blocks, optional pretty prompt).
const PS_INTEGRATION = fs.readFileSync(path.join(__dirname, 'shell', 'integration.ps1'), 'utf8');

// The coding agents a session can run; command and extra arguments come from the settings.
const AGENTS = { claude: 'claude', opencode: 'opencode' };

function buildAgentCommandLine(kind, extraArgs) {
  const parts = [config[kind + 'Command'] || AGENTS[kind], config[kind + 'Args'], extraArgs].filter(Boolean);
  return parts.join(' ');
}

// Environment for the shells, without variables inherited from another terminal (e.g. when Tern
// was started from inside Warp): tools would otherwise believe they run in that terminal.
// Started from a Claude Code tool shell (an installer launched by Claude, for example), Tern would
// also inherit Claude's child-session markers and its NO_COLOR, so every agent would run colourless
// and think it is nested inside another Claude session.
function cleanEnv() {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (/^WARP_/i.test(k)) delete env[k];
  if (env.TERM_PROGRAM === 'WarpTerminal') { delete env.TERM_PROGRAM; delete env.TERM_PROGRAM_VERSION; }
  if (env.CLAUDECODE) {
    for (const k of Object.keys(env)) if (/^CLAUDE_CODE_|^CLAUDECODE$|^CLAUDE_PID$/i.test(k)) delete env[k];
    delete env.NO_COLOR;
  }
  return env;
}

// OpenCode gets a theme "tern" made from the active Tern theme, written where OpenCode looks for
// custom themes, so it also shows up in OpenCode's own theme list. It is selected through an extra
// CLI config layer (agentEnv); the user's own OpenCode settings stay untouched.
const OPENCODE_THEME = path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'opencode', 'themes', 'tern.json');

function mix(a, b, p) {
  const ch = (h, i) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return '#' + [0, 1, 2].map((i) => Math.round(ch(a, i) * (1 - p) + ch(b, i) * p).toString(16).padStart(2, '0')).join('');
}

function writeOpencodeTheme(t) {
  const A = t.ansi;
  const muted = mix(t.fg, t.bg, 0.42);
  const panel = mix(t.bg, '#000000', 0.18);   // recessed, a touch darker than the background
  const element = mix(t.bg, '#000000', 0.32); // input box and selected rows
  const line = mix(t.bg, t.fg, 0.16);
  const add = '#3fb950';
  const del = '#f85149';
  const theme = {
    primary: t.accent, secondary: A[5], accent: A[6], error: A[1], warning: A[3], success: A[2], info: A[4],
    text: t.fg, textMuted: muted,
    background: 'none', backgroundPanel: panel, backgroundElement: element, // 'none' = Tern's own background
    border: line, borderActive: t.accent, borderSubtle: mix(t.bg, t.fg, 0.1),
    diffAdded: add, diffRemoved: del, diffContext: muted, diffHunkHeader: A[4],
    diffHighlightAdded: '#56d364', diffHighlightRemoved: '#ff7b72',
    diffAddedBg: mix(t.bg, add, 0.16), diffRemovedBg: mix(t.bg, del, 0.16), diffContextBg: panel, diffLineNumber: muted,
    diffAddedLineNumberBg: mix(t.bg, add, 0.1), diffRemovedLineNumberBg: mix(t.bg, del, 0.1),
    markdownText: t.fg, markdownHeading: t.accent, markdownLink: A[4], markdownLinkText: A[6], markdownCode: A[2],
    markdownBlockQuote: muted, markdownEmph: A[3], markdownStrong: A[5], markdownHorizontalRule: line,
    markdownListItem: t.accent, markdownListEnumeration: A[6], markdownImage: A[4], markdownImageText: A[6], markdownCodeBlock: t.fg,
    syntaxComment: muted, syntaxKeyword: A[5], syntaxFunction: A[4], syntaxVariable: A[1], syntaxString: A[2],
    syntaxNumber: A[3], syntaxType: A[6], syntaxOperator: A[6], syntaxPunctuation: mix(t.fg, t.bg, 0.25),
  };
  fs.mkdirSync(path.dirname(OPENCODE_THEME), { recursive: true });
  fs.writeFileSync(OPENCODE_THEME, JSON.stringify({ $schema: 'https://opencode.ai/theme.json', theme }, null, 2));
}
// Claude Code reports its status through hooks, handed to the Claude sessions Tern starts (claude --settings), that
// report working / done / needs permission as OSC 777 (handleAgentEvent in the renderer). Claude passes a hook's
// "terminalSequence" output to the terminal. Nothing is installed into Claude's own settings.
const CLAUDE_HOOKS = path.join(app.getPath('userData'), 'claude-status.json');
// Another hook reports the id of the conversation, so a kept session can go on with it: with every message, as Claude
// drops the report of its very first start, and after /clear or /resume. Claude has it in the hook's environment; a batch file puts it in without starting a whole
// PowerShell (args: run directly, not through a shell).
const CLAUDE_SESSION_HOOK = path.join(app.getPath('userData'), 'claude-session.cmd');
function claudeStatusArgs() {
  const hook = (event, matcher) => {
    const seq = `\x1b]777;notify;tern;${JSON.stringify({ v: 1, agent: 'claude', event })}\x07`;
    // echo with single quotes prints the JSON unchanged in Git Bash and in PowerShell
    return { ...(matcher && { matcher }), hooks: [{ type: 'command', command: `echo '${JSON.stringify({ terminalSequence: seq })}'` }] };
  };
  const sessionHook = { hooks: [{ type: 'command', command: 'cmd.exe', args: ['/d', '/c', CLAUDE_SESSION_HOOK] }] };
  const hooks = {
    UserPromptSubmit: [hook('prompt_submit'), sessionHook],
    Stop: [hook('stop')],
    StopFailure: [hook('stop_failure')],
    PermissionRequest: [hook('permission_request')],
    Notification: [hook('idle_prompt', 'idle_prompt')],
    SessionStart: [sessionHook],
  };
  try {
    const seq = `\x1b]777;notify;tern;${JSON.stringify({ v: 1, agent: 'claude', event: 'session', id: '%CLAUDE_CODE_SESSION_ID%' })}\x07`;
    const cmd = `@echo ${JSON.stringify({ terminalSequence: seq })}\r\n`;
    if (!fs.existsSync(CLAUDE_SESSION_HOOK) || fs.readFileSync(CLAUDE_SESSION_HOOK, 'utf8') !== cmd) fs.writeFileSync(CLAUDE_SESSION_HOOK, cmd);
    const json = JSON.stringify({ hooks });
    if (!fs.existsSync(CLAUDE_HOOKS) || fs.readFileSync(CLAUDE_HOOKS, 'utf8') !== json) fs.writeFileSync(CLAUDE_HOOKS, json);
  } catch { return ''; } // read-only profile: Claude runs without them
  return `--settings "${CLAUDE_HOOKS}"`;
}

function agentEnv(kind, theme) {
  if (kind !== 'opencode') return {};
  // OpenCode 2 reports its status itself over OSC 7501: working and needs input always, done and failed with
  // "terminal-results" on. That and the theme go in a CLI config layer, which OpenCode merges deeply over its
  // cli.json; settings of the user's own in the variable stay.
  let cli = {};
  try { cli = JSON.parse(process.env.OPENCODE_CLI_CONFIG_CONTENT || '{}') || {}; } catch { /* not JSON: OpenCode would refuse it too */ }
  cli = { ...cli, experimental: { ...cli.experimental, 'terminal-results': true } };
  if (config.opencodeTernTheme !== false && theme?.ansi) {
    try {
      writeOpencodeTheme(theme);
      cli.theme = { ...cli.theme, name: 'tern' };
    } catch { /* OpenCode then keeps its own theme */ }
  }
  return { OPENCODE_CLI_CONFIG_CONTENT: JSON.stringify(cli) };
}

// An agent runs as the console's own process, not inside a PowerShell that would idle next to it
// (about 50 MB per tab). The shell only starts once the agent ends (see shellAfterAgent).
// A real .exe starts directly; anything else (an npm .cmd shim, a command with its own arguments)
// goes through cmd.exe, which costs about 2 MB.
function findExecutable(name) {
  if (/[\\/]/.test(name)) return fs.existsSync(name) ? name : null;
  const exts = path.extname(name) ? [''] : (process.env.PATHEXT || '.EXE;.CMD;.BAT').split(';');
  for (const dir of (process.env.PATH || '').split(';').filter(Boolean)) {
    for (const ext of exts) {
      const p = path.join(dir, name + ext.toLowerCase());
      if (fs.existsSync(p)) return p;
    }
  }
  return null;
}

function buildDirectAgent(kind, agentArgs) {
  const command = (config[kind + 'Command'] || AGENTS[kind]).trim();
  const m = command.match(/^"([^"]+)"\s*(.*)$|^(\S+)\s*(.*)$/);
  const name = m[1] || m[3];
  const args = [m[2] || m[4], config[kind + 'Args'], agentArgs].filter(Boolean).join(' ');
  const exe = findExecutable(name);
  if (exe && /\.exe$/i.test(exe)) return { file: exe, args, env: {} };
  return { file: 'cmd.exe', args: `/d /s /c "${buildAgentCommandLine(kind, agentArgs)}"`, env: {} };
}

// The prompt the shell is about to draw, exactly as shell/integration.ps1 builds it, so Tern can
// show it the moment an agent ends instead of waiting the ~0.3 s PowerShell needs to start.
function gitBranch(dir) {
  while (dir) {
    try {
      const ref = fs.readFileSync(path.join(dir, '.git', 'HEAD'), 'utf8').split(/\r?\n/)[0];
      const m = ref.match(/^ref: refs\/heads\/(.+)$/);
      return m ? m[1] : ref.slice(0, 7);
    } catch { /* no repository here */ }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

function shellPrompt(dir) {
  const e = '\x1b';
  if (!config.prettyPrompt) return `PS ${dir}> `;
  const home = os.homedir();
  const shown = dir.toLowerCase().startsWith(home.toLowerCase()) ? '~' + dir.slice(home.length) : dir;
  let line = `${e}[1;34m${shown}${e}[0m`;
  const branch = gitBranch(dir);
  if (branch) line += ` ${e}[90m${config.language === 'en' ? 'on' : 'auf'}${e}[0m ${e}[35m${branch}${e}[0m`;
  return `${line}\r\n${e}[32m❯${e}[0m `;
}

function buildShell({ kind, agentArgs }) {
  const runAgent = Object.prototype.hasOwnProperty.call(AGENTS, kind);
  if (runAgent && config.shell !== 'cmd') return { ...buildDirectAgent(kind, agentArgs), direct: true };
  if (config.shell === 'cmd') {
    return {
      file: 'cmd.exe',
      args: runAgent ? ['/K', buildAgentCommandLine(kind, agentArgs)] : [],
      env: { PROMPT: '$E]9;9;$P$E\\$P$G' },
    };
  }
  const file = config.shell === 'pwsh' ? 'pwsh.exe' : 'powershell.exe';
  let script = `$global:__ctPretty = $${config.prettyPrompt ? 'true' : 'false'}\n$global:__ctOn = '${config.language === 'en' ? 'on' : 'auf'}'\n${PS_INTEGRATION}`;
  if (runAgent) script += `\n& ${buildAgentCommandLine(kind, agentArgs)}\n`;
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  return { file, args: ['-NoLogo', '-NoExit', '-EncodedCommand', encoded], env: {} };
}

// shellAfterAgent: the shell that takes over a tab when its agent ends. Its console continues at the
// cursor (conptyInheritCursor) instead of assuming an empty screen, so the agent's output stays.
// The console asks for the cursor position once (ESC[6n); main answers with the position the renderer
// passed, because the renderer has drawn the prompt there in the meantime.
ipcMain.handle('pty:create', (event, { cwd, kind, agentArgs, cols, rows, theme, shellAfterAgent, cursor }) => {
  const dir = cwd && fs.existsSync(cwd) ? cwd : os.homedir();
  const withHooks = kind === 'claude' && !shellAfterAgent ? [claudeStatusArgs(), agentArgs].filter(Boolean).join(' ') : agentArgs;
  const { file, args, env, direct } = buildShell({ kind: shellAfterAgent ? 'shell' : kind, agentArgs: withHooks });
  const proc = pty.spawn(file, args, {
    name: 'xterm-256color',
    cols: cols || 120,
    rows: rows || 30,
    cwd: dir,
    useConptyDll: true,
    conptyInheritCursor: !!shellAfterAgent,
    env: { ...cleanEnv(), COLORTERM: 'truecolor', TERM_PROGRAM_NAME: 'tern', ...agentEnv(kind, theme), ...env },
  });
  const id = nextPtyId++;
  ptys.set(id, proc);
  const sender = event.sender;
  let askCursor = !!shellAfterAgent;
  proc.onData((data) => {
    if (askCursor && data.includes('\x1b[6n')) {
      askCursor = false;
      proc.write(`\x1b[${cursor.row};${cursor.col}R`);
      data = data.replace('\x1b[6n', '');
      if (!data) return;
    }
    if (!sender.isDestroyed()) sender.send('pty:data', id, data);
  });
  proc.onExit(({ exitCode }) => {
    ptys.delete(id);
    if (!sender.isDestroyed()) sender.send('pty:exit', id, exitCode);
  });
  const recent = Object.prototype.hasOwnProperty.call(AGENTS, kind) && !shellAfterAgent ? touchRecent(dir) : null;
  return { id, cwd: dir, direct: !!direct, recent };
});
// ---- kept sessions: going on with an agent's conversation after a restart

// What a kept session starts with: the agent's arguments for its conversation, none if there is nothing to go on
// with. Claude writes a conversation down with its first message and refuses an id it does not know.
ipcMain.handle('session:resume', async (_e, { kind, cwd, sessionId }) => {
  const exists = (p) => fs.promises.access(p).then(() => true, () => false);
  if (!await exists(cwd)) return { missing: true };
  if (kind === 'claude' && /^[0-9a-f-]{36}$/i.test(sessionId || '')) {
    const projects = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects');
    const dirs = await fs.promises.readdir(projects).catch(() => []);
    const found = await Promise.all(dirs.map((d) => exists(path.join(projects, d, `${sessionId}.jsonl`))));
    if (found.includes(true)) return { args: `--resume ${sessionId}` };
  }
  if (kind === 'opencode' && /^ses_\w+$/.test(sessionId || '')) return { args: `--session ${sessionId}` };
  return { args: '' };
});

// OpenCode does not tell the terminal which session it shows, only its title. Its own service knows them all: the
// one with this title in this folder, the latest if there are several. taken: ids other tabs have already.
ipcMain.handle('session:findOpencode', async (_e, { cwd, title, taken }) => {
  const m = (config.opencodeCommand || AGENTS.opencode).trim().match(/^"([^"]+)"|^(\S+)/);
  const out = await new Promise((resolve) => {
    execFileOff('cmd.exe', ['/d', '/s', '/c', `""${m[1] || m[2]}" api get /api/session?limit=100"`],
      { cwd, timeout: 10000, maxBuffer: 16 * 1024 * 1024, windowsHide: true, windowsVerbatimArguments: true, env: cleanEnv() },
      (err, stdout) => resolve(err ? '' : stdout));
  });
  let list;
  try { list = JSON.parse(out).data; } catch { return null; } // OpenCode 1, or the service does not run
  const same = (a, b) => path.normalize(a || '').toLowerCase() === path.normalize(b).toLowerCase();
  const cut = title.match(/^(.+?)(?:\.\.\.|…)$/)?.[1]; // long titles are cut off in the window title
  const hits = (Array.isArray(list) ? list : []).filter((s) => !s.parentID && !taken.includes(s.id)
    && same(s.location?.directory, cwd) && (s.title === title || (cut && s.title?.startsWith(cut))));
  hits.sort((a, b) => (b.time?.updated || 0) - (a.time?.updated || 0));
  return hits[0]?.id || null;
});

ipcMain.handle('shell:prompt', (_e, cwd) => (config.shell === 'cmd' ? null : shellPrompt(cwd && fs.existsSync(cwd) ? cwd : os.homedir())));

ipcMain.on('pty:write', (_e, id, data) => ptys.get(id)?.write(data));
ipcMain.on('pty:resize', (_e, id, cols, rows) => {
  try { ptys.get(id)?.resize(Math.max(cols, 2), Math.max(rows, 1)); } catch { /* pty exited */ }
});
ipcMain.on('pty:kill', (_e, id) => {
  const p = ptys.get(id);
  if (p) { try { p.kill(); } catch { /* already gone */ } ptys.delete(id); }
});

// A linked worktree is temporary: its ".git" is a file pointing into <main repo>\.git\worktrees\<name>.
// Recent folders keep the main repository instead, which outlives it.
function mainRepoOf(dir) {
  for (let d = dir; d; ) {
    try {
      const m = fs.readFileSync(path.join(d, '.git'), 'utf8').match(/^gitdir:\s*(.+?)[\\/]\.git[\\/]worktrees[\\/][^\\/]+\s*$/m);
      return m ? path.normalize(m[1]) : dir;
    } catch (e) {
      if (e.code === 'EISDIR') return dir; // a normal repository
    }
    const parent = path.dirname(d);
    if (parent === d) break;
    d = parent;
  }
  return dir;
}

function touchRecent(dir) {
  const key = mainRepoOf(dir);
  config.recent = { ...config.recent, [key]: Date.now() };
  // keep the 30 most recent
  const entries = Object.entries(config.recent).sort((a, b) => b[1] - a[1]).slice(0, 30);
  config.recent = Object.fromEntries(entries);
  saveConfig();
  return key;
}

// Recent folders that no longer exist are dropped; worktrees recorded before become their main repository.
function cleanRecent() {
  const out = {};
  for (const [dir, at] of Object.entries(config.recent || {})) {
    if (!fs.existsSync(dir)) continue;
    const key = mainRepoOf(dir);
    if (fs.existsSync(key)) out[key] = Math.max(out[key] || 0, at);
  }
  config.recent = out;
}

// ---------------------------------------------------------------- git

// GIT_OPTIONAL_LOCKS=0: git status leaves the index alone (no index.lock), so it neither collides with a git command
// running in a session nor shows up as a change to the repository watcher
function run(cmd, args, cwd, timeout = 4000) {
  return new Promise((resolve) => {
    execFileOff(cmd, args, { cwd, timeout, windowsHide: true, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' } }, (err, stdout) => resolve(err ? null : stdout));
  });
}

// Added and deleted lines like Warp's diff chip: everything not committed yet (staged and
// unstaged, against HEAD) plus the lines of new, untracked text files.
const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904'; // diff base for a repo without commits
async function countLines(info, dir, untracked) {
  let stat = await run('git', ['diff', '--numstat', 'HEAD'], dir);
  if (stat === null) stat = await run('git', ['diff', '--numstat', EMPTY_TREE], dir);
  for (const line of (stat || '').split('\n')) {
    const [a, d] = line.split('\t'); // binary files show '-'
    if (/^\d+$/.test(a)) info.added += +a;
    if (/^\d+$/.test(d)) info.deleted += +d;
  }
  for (const rel of untracked.slice(0, 200)) {
    try {
      const file = path.join(dir, rel); // status paths are relative to the current folder
      const st = await fs.promises.stat(file);
      if (!st.isFile() || st.size > 512 * 1024) continue;
      const buf = await fs.promises.readFile(file);
      if (!buf.length || buf.includes(0)) continue; // empty or binary
      let n = 0;
      for (const b of buf) if (b === 10) n++;
      if (buf[buf.length - 1] !== 10) n++;
      info.added += n;
    } catch { /* gone in the meantime */ }
  }
}

// Git and Worktrees sessions (git-tools.js)
require('./git-tools').register(ipcMain);

ipcMain.handle('git:info', async (_e, dir) => {
  if (!dir || !fs.existsSync(dir)) return null;
  const out = await run('git', ['-c', 'core.quotepath=off', 'status', '--porcelain=v2', '--branch', '--untracked-files=all'], dir);
  if (out === null) return null;
  const info = { branch: null, ahead: 0, behind: 0, changed: 0, added: 0, deleted: 0, root: null };
  const untracked = [];
  for (const line of out.split('\n')) {
    if (line.startsWith('# branch.head ')) info.branch = line.slice(14).trim();
    else if (line.startsWith('# branch.ab ')) {
      const m = line.match(/\+(\d+) -(\d+)/);
      if (m) { info.ahead = +m[1]; info.behind = +m[2]; }
    } else if (line && !line.startsWith('#')) {
      info.changed++;
      if (line.startsWith('? ')) untracked.push(line.slice(2));
    }
  }
  if (info.branch === '(detached)') {
    const sha = await run('git', ['rev-parse', '--short', 'HEAD'], dir);
    info.branch = sha ? `@${sha.trim()}` : 'detached';
  }
  const root = await run('git', ['rev-parse', '--show-toplevel'], dir);
  info.root = root ? path.normalize(root.trim()) : null;
  if (info.changed) await countLines(info, dir, untracked);
  return info;
});

// ---------------------------------------------------------------- repository watching

// the window says which repositories its tabs show; a change in one is reported to it (see repo-watch.js)
const setWatchedRepos = watchRepos((root) => win?.webContents.send('git:changed', root));
ipcMain.on('git:watch', (_e, roots) => setWatchedRepos(roots));

// ---------------------------------------------------------------- project scanner

const MARKERS = {
  '.git': 'git', 'package.json': 'node', 'deno.json': 'deno', 'bun.lockb': 'node',
  'pyproject.toml': 'python', 'requirements.txt': 'python', 'setup.py': 'python', 'Pipfile': 'python',
  'Cargo.toml': 'rust', 'go.mod': 'go', 'pom.xml': 'java', 'build.gradle': 'java', 'build.gradle.kts': 'kotlin',
  'composer.json': 'php', 'Gemfile': 'ruby', 'pubspec.yaml': 'dart', 'CMakeLists.txt': 'cpp',
  'mix.exs': 'elixir', 'docker-compose.yml': 'docker', 'compose.yaml': 'docker', 'Dockerfile': 'docker',
  'CLAUDE.md': 'claude', '.claude': 'claude', 'AGENTS.md': 'agents', 'opencode.json': 'opencode', '.opencode': 'opencode', 'index.html': 'web',
};
const EXT_MARKERS = { '.sln': 'dotnet', '.csproj': 'dotnet', '.fsproj': 'dotnet' };
// Order decides which type becomes the badge of a project.
const TYPE_PRIORITY = ['rust', 'go', 'python', 'dotnet', 'java', 'kotlin', 'php', 'ruby', 'dart', 'elixir', 'cpp',
  'deno', 'node', 'web', 'docker', 'claude', 'opencode', 'agents', 'git'];
const SKIP = new Set(['node_modules', 'dist', 'build', 'out', 'target', 'vendor', 'venv', '.venv', '__pycache__',
  'bin', 'obj', 'coverage', '.next', '.nuxt', '.cache', 'tmp', 'temp']);

async function readBranch(dir) {
  try {
    let gitDir = path.join(dir, '.git');
    const st = await fsp.stat(gitDir);
    if (st.isFile()) {
      const m = (await fsp.readFile(gitDir, 'utf8')).match(/gitdir:\s*(.+)/);
      if (!m) return null;
      gitDir = path.resolve(dir, m[1].trim());
    }
    const head = (await fsp.readFile(path.join(gitDir, 'HEAD'), 'utf8')).trim();
    return head.startsWith('ref: refs/heads/') ? head.slice(16) : `@${head.slice(0, 7)}`;
  } catch {
    return null;
  }
}

async function inspect(dir) {
  let entries;
  try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return null; }
  const types = new Set();
  for (const e of entries) {
    if (MARKERS[e.name]) types.add(MARKERS[e.name]);
    const ext = path.extname(e.name);
    if (EXT_MARKERS[ext]) types.add(EXT_MARKERS[ext]);
  }
  const sorted = TYPE_PRIORITY.filter((t) => types.has(t));
  const subdirs = entries
    .filter((e) => e.isDirectory() && !e.name.startsWith('.') && !SKIP.has(e.name))
    .map((e) => path.join(dir, e.name));
  return { types: sorted, subdirs };
}

async function describe(dir, types, root) {
  return {
    path: dir,
    name: path.basename(dir),
    rel: root ? path.relative(root, dir) : path.basename(dir),
    types,
    branch: types.includes('git') ? await readBranch(dir) : null,
  };
}

async function scanRoot(root) {
  const projects = [];
  const top = await inspect(root);
  if (!top) return { root, name: path.basename(root) || root, missing: true, projects };

  async function walk(dir, depth) {
    const info = await inspect(dir);
    if (!info) return;
    if (info.types.length) { projects.push(await describe(dir, info.types, root)); return; }
    if (depth > 1) await Promise.all(info.subdirs.map((d) => walk(d, depth - 1)));
  }

  // A pinned folder that is itself a project (e.g. a git repo) does not get its
  // inner folders listed as projects; you start sessions in the folder itself.
  if (!top.types.length) {
    await Promise.all(top.subdirs.map(async (dir) => {
      const info = await inspect(dir);
      if (!info) return;
      if (info.types.length) { projects.push(await describe(dir, info.types, root)); return; }
      if (config.listAllSubfolders) projects.push(await describe(dir, [], root));
      if (config.scanDepth > 1) await Promise.all(info.subdirs.map((d) => walk(d, config.scanDepth - 1)));
    }));
  }
  projects.sort((a, b) => a.rel.localeCompare(b.rel, 'de', { sensitivity: 'base' }));
  return { root, name: path.basename(root) || root, self: await describe(root, top.types, null), projects };
}

ipcMain.handle('projects:scan', async () => ({ roots: await Promise.all(config.roots.map(scanRoot)) }));

// ---------------------------------------------------------------- misc IPC

ipcMain.handle('config:get', () => { cleanRecent(); return config; });
ipcMain.handle('config:defaults', () => DEFAULT_CONFIG);
ipcMain.handle('config:set', (_e, patch) => {
  config = { ...config, ...patch };
  saveConfig();
  if (win && patch.material !== undefined) {
    try { win.setBackgroundMaterial(patch.material); } catch { /* unsupported on this Windows build */ }
  }
  return config;
});

ipcMain.handle('app:info', () => ({
  windowsBuild: Number(os.release().split('.')[2]) || 0,
  home: os.homedir(),
}));

ipcMain.handle('dialog:pickFolders', async () => {
  const res = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'multiSelections'] });
  return res.canceled ? [] : res.filePaths;
});

ipcMain.handle('dialog:pickImage', async () => {
  const res = await dialog.showOpenDialog(win, {
    properties: ['openFile'],
    filters: [{ name: config.language === 'en' ? 'Images' : 'Bilder', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif'] }],
  });
  return res.canceled ? null : res.filePaths[0];
});

ipcMain.on('titlebar:colors', (_e, symbolColor, dark) => {
  // the acrylic/mica tint follows the system theme, so match it to the app theme
  nativeTheme.themeSource = dark ? 'dark' : 'light';
  try { win?.setTitleBarOverlay({ color: '#00000000', symbolColor, height: 32 }); } catch { /* ignore */ }
});

// Electron's clipboard is asynchronous (since 45); readImage no longer exists, has() tells whether
// there is a picture to hand to the agent.
// Files copied in Explorer ("Copy", not "Copy as path") come as a list of file URLs; they are pasted as paths,
// as Warp does.
ipcMain.handle('clipboard:read', async () => {
  const text = await clipboard.readText().catch(() => '');
  if (text) return { text };
  const files = await clipboardFiles();
  if (files.length) return { text: '', files };
  return { text: '', hasImage: await clipboard.has('image/png').catch(() => false) };
});

async function clipboardFiles() {
  try {
    if (!await clipboard.has('text/uri-list')) return [];
    const [item] = [].concat(await clipboard.read('text/uri-list'));
    const list = await (await item.getType('text/uri-list')).text();
    return list.split(/\r?\n/).filter((u) => u.startsWith('file:')).map((u) => require('url').fileURLToPath(u));
  } catch { return []; }
}
ipcMain.on('clipboard:write', (_e, text) => { if (typeof text === 'string') clipboard.writeText(text).catch(() => {}); });

ipcMain.on('open:explorer', (_e, dir) => shell.openPath(dir));

// ---------------------------------------------------------------- custom themes
// Own themes are JSON files in %APPDATA%\Tern\themes. The folder carries a guide (AGENTS.md, and a
// CLAUDE.md pointing to it) so an agent started there can write a theme on request. Saved files
// apply right away.
const THEMES_DIR = path.join(app.getPath('userData'), 'themes');
const HEX = /^#[0-9a-f]{6}$/i;
const STATUS_MARKS = ['working', 'waiting', 'unseen', 'done', 'failed', 'output', 'exited']; // as in applyTheme (renderer.js)

function ensureThemesDir() {
  fs.mkdirSync(THEMES_DIR, { recursive: true });
  const guide = fs.readFileSync(path.join(__dirname, 'shell', 'themes-guide.md'), 'utf8');
  const target = path.join(THEMES_DIR, 'AGENTS.md');
  if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== guide) fs.writeFileSync(target, guide);
  const claude = path.join(THEMES_DIR, 'CLAUDE.md');
  if (!fs.existsSync(claude)) fs.writeFileSync(claude, '@AGENTS.md\n');
  writeBuiltinThemes();
}

// The built-in themes as files in themes/builtin, so an agent can start from one ("like Lagoon, but…").
// Only reference: Tern loads themes from the top folder, and rewrites this one to match the app.
function writeBuiltinThemes() {
  const win = {};
  const vm = require('vm');
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'src', 'themes.js'), 'utf8'), { window: win });
  const en = (fs.readFileSync(path.join(__dirname, 'src', 'i18n.js'), 'utf8').match(/THEME_NAMES_EN = (\{[\s\S]*?\});/) || [])[1];
  const names = en ? vm.runInNewContext('(' + en + ')') : {};
  const dir = path.join(THEMES_DIR, 'builtin');
  fs.mkdirSync(dir, { recursive: true });
  const keep = new Set();
  for (const t of win.THEMES) {
    const file = t.id + '.json';
    keep.add(file);
    const json = JSON.stringify({
      name: t.name, nameEn: names[t.id] || t.name, mood: t.mood, dark: t.dark,
      bg: t.bg, fg: t.fg, accent: t.accent, cursor: t.cursor, selection: t.selection, ansi: t.ansi,
    }, null, 2) + '\n';
    const target = path.join(dir, file);
    if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== json) fs.writeFileSync(target, json);
  }
  for (const f of fs.readdirSync(dir)) if (!keep.has(f)) fs.rmSync(path.join(dir, f), { force: true });
}

function readCustomThemes() {
  let files = [];
  try { files = fs.readdirSync(THEMES_DIR).filter((f) => f.toLowerCase().endsWith('.json')); } catch { return []; }
  const themes = [];
  for (const file of files) {
    const id = 'custom:' + file.slice(0, -5).toLowerCase();
    try {
      const t = JSON.parse(fs.readFileSync(path.join(THEMES_DIR, file), 'utf8'));
      const ok = HEX.test(t.bg) && HEX.test(t.fg) && HEX.test(t.accent)
        && Array.isArray(t.ansi) && t.ansi.length === 16 && t.ansi.every((c) => HEX.test(c));
      if (!ok) { themes.push({ id, file, error: true }); continue; }
      themes.push({
        id, file, custom: true,
        name: String(t.name || file.slice(0, -5)).slice(0, 40),
        mood: typeof t.mood === 'string' ? t.mood.slice(0, 200) : '',
        dark: t.dark !== false,
        bg: t.bg, fg: t.fg, accent: t.accent,
        cursor: HEX.test(t.cursor) ? t.cursor : t.accent,
        selection: HEX.test(t.selection) ? t.selection : null,
        ansi: t.ansi,
        // only the marks the theme names; the others keep following accent and ansi
        status: Object.fromEntries(STATUS_MARKS.filter((k) => HEX.test(t.status?.[k])).map((k) => [k, t.status[k]])),
      });
    } catch { themes.push({ id, file, error: true }); }
  }
  return themes;
}

ipcMain.handle('themes:list', () => { try { ensureThemesDir(); } catch { /* read-only profile */ } return readCustomThemes(); });
ipcMain.handle('themes:dir', () => THEMES_DIR);
ipcMain.on('themes:open', () => { ensureThemesDir(); shell.openPath(THEMES_DIR); });

let themesWatch = null;
let themesTimer = null;
function watchThemes() {
  try {
    ensureThemesDir();
    themesWatch = fs.watch(THEMES_DIR, () => {
      clearTimeout(themesTimer);
      themesTimer = setTimeout(() => win?.webContents.send('themes:changed', readCustomThemes()), 250);
    });
  } catch { /* no live reload then */ }
}
app.whenReady().then(watchThemes);
app.on('will-quit', () => themesWatch?.close());
ipcMain.on('open:external', (_e, url) => {
  if (/^https?:\/\//i.test(url)) shell.openExternal(url);
});
// Editors "Open in editor" knows. Each finds its own program, so none has to be on the PATH; all of
// them open a folder given as the only argument.
const onPath = async (name) => {
  for (const dir of (process.env.PATH || '').split(';').filter(Boolean)) {
    for (const ext of ['.exe', '.cmd', '.bat']) {
      const file = path.join(dir, name + ext);
      if (await fs.promises.access(file).then(() => true, () => false)) return file;
    }
  }
  return null;
};
const firstFile = async (files) => {
  for (const f of files) if (await fs.promises.access(f).then(() => true, () => false)) return f;
  return null;
};
// JetBrains IDEs: the Toolbox puts them in %LOCALAPPDATA%\Programs\<Name>, the installer in
// %ProgramFiles%\JetBrains\<Name> <version>; the newest version wins.
const jetbrains = async (name, exe) => {
  const parents = [path.join(process.env.LOCALAPPDATA || '', 'Programs'), path.join(process.env.ProgramFiles || '', 'JetBrains')];
  const dirs = [];
  for (const p of parents) {
    const names = await fs.promises.readdir(p).catch(() => []);
    dirs.push(...names.filter((n) => n.startsWith(name)).sort().reverse().map((n) => path.join(p, n, 'bin', exe)));
  }
  return firstFile(dirs);
};
const EDITORS = {
  vscode: async () => await onPath('code') || firstFile([
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Microsoft VS Code', 'Code.exe'),
    path.join(process.env.ProgramFiles || '', 'Microsoft VS Code', 'Code.exe')]),
  // Visual Studio is never on the PATH; its installer's vswhere names the newest one and its devenv.exe
  vs: () => new Promise((resolve) => {
    const vswhere = path.join(process.env['ProgramFiles(x86)'] || '', 'Microsoft Visual Studio', 'Installer', 'vswhere.exe');
    execFileOff(vswhere, ['-latest', '-format', 'json', '-utf8'], { windowsHide: true, timeout: 10000 }, (err, stdout) => {
      let vs = null;
      try { vs = JSON.parse(stdout)[0]; } catch { /* not installed */ }
      resolve(err ? null : vs?.productPath || null);
    });
  }),
  webstorm: async () => await onPath('webstorm') || jetbrains('WebStorm', 'webstorm64.exe'),
};
ipcMain.on('open:editor', async (_e, dir) => {
  const editor = config.editor || 'vscode';
  const file = editor === 'custom' ? null : await EDITORS[editor]?.();
  if (editor !== 'custom' && !file) return;
  // a .cmd or .bat, and the user's own command, need cmd.exe; a program starts directly
  const child = file && /\.exe$/i.test(file)
    ? spawn(file, [dir], { detached: true, stdio: 'ignore' })
    : spawn(file ? `"${file}"` : config.editorCommand || 'code', [`"${dir}"`], { shell: true, detached: true, stdio: 'ignore', windowsHide: true });
  child.on('error', () => {});
  child.unref();
});

ipcMain.on('notify', (_e, { title, body, tabId }) => {
  if (!win || win.isFocused() || config.notifications !== 'windows') return;
  win.flashFrame(true);
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, silent: false });
  n.on('click', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
    win.webContents.send('tab:focus', tabId);
  });
  n.show();
});
