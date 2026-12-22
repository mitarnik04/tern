'use strict';

/* global Terminal, FitAddon, WebLinksAddon, Unicode11Addon, WebglAddon, t, applyI18n, themeName, THEMES, themeById, xtermTheme, icon, hydrateIcons,
   AGENTS, isAgent, enabledAgents, defaultAgent, kindIcon, agentName */

// `api` is the global bridge exposed by preload.js
const $ =(sel) => document.querySelector(sel);

const state = {
  config: null,
  appInfo: null,
  tabs: [],
  layout: [], // sidebar order: { type: 'tab', id } or { type: 'group', id, name, collapsed, tabs }
  activeId: null,
  projects: { roots: [] },
  launcherScope: null,
  filter: '',
};
const ptyToTab = new Map();
let tabSeq = 0;

// ================================================================ helpers

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const basename = (p) => (p || '').replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p;
const samePath = (a, b) => !!a && !!b && a.replace(/[\\/]+$/, '').toLowerCase() === b.replace(/[\\/]+$/, '').toLowerCase();
const prettyPath = (p) => {
  const home = state.appInfo?.home;
  return home && p && p.toLowerCase().startsWith(home.toLowerCase()) ? '~' + p.slice(home.length) : p;
};

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const rgba = (hex, a) => `rgba(${hexToRgb(hex).join(',')},${a})`;
function mix(hex, target, amount) {
  const a = hexToRgb(hex);
  const b = hexToRgb(target);
  return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * amount).toString(16).padStart(2, '0')).join('');
}

async function setConfig(patch) {
  Object.assign(state.config, patch);
  refreshResets();
  await api.setConfig(patch);
}

// Settings a tab can put back to their defaults; its button is off while they all are.
const RESETS = {
  terminal: ['fontFamily', 'fontSize', 'viewFontSize', 'cursorStyle', 'shell', 'prettyPrompt'],
  appearance: ['theme', 'opacity', 'material', 'background', 'bgImageDim', 'bgImageBlur'], // a chosen image stays
};
function refreshResets() {
  if (!state.defaults) return;
  for (const [tab, keys] of Object.entries(RESETS)) {
    $(`#set-reset-${tab}`).disabled = keys.every((k) => state.config[k] === state.defaults[k]);
  }
}

// ================================================================ theme

function currentTheme() {
  return themeById(state.config.theme);
}

function applyTheme() {
  const t = currentTheme();
  const op = state.config.opacity;
  const root = document.documentElement.style;
  const sidebarBase = t.dark ? mix(t.bg, '#000000', 0.22) : mix(t.bg, '#000000', 0.04);
  root.setProperty('--bg', rgba(t.bg, op));
  root.setProperty('--sidebar-bg', rgba(sidebarBase, Math.min(1, op + 0.05)));
  root.setProperty('--panel-bg', t.dark ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.35)');
  root.setProperty('--sidebar-tint', rgba(sidebarBase, 0.5));
  root.setProperty('--panel-strong', rgba(mix(t.bg, '#000000', 0.3), 0.5));
  root.setProperty('--surface', t.dark ? mix(t.bg, '#ffffff', 0.04) : mix(t.bg, '#ffffff', 0.5));
  root.setProperty('--fg', t.fg);
  root.setProperty('--muted', rgba(t.fg, 0.66));
  root.setProperty('--faint', rgba(t.fg, 0.07));
  root.setProperty('--hover', rgba(t.fg, 0.07));
  root.setProperty('--border', rgba(t.fg, 0.1));
  root.setProperty('--accent', t.accent);
  root.setProperty('--accent-soft', rgba(t.accent, 0.16));
  root.setProperty('--green', t.ansi[2]);
  root.setProperty('--yellow', t.ansi[3]);
  root.setProperty('--red', t.ansi[1]);
  // own colors for single status marks; an empty value removes the property, and the mark's default applies
  for (const k of ['working', 'waiting', 'unseen', 'done', 'failed', 'output', 'exited']) root.setProperty('--st-' + k, t.status?.[k] || '');
  // syntax colors in the diff view; the ANSI palette is checked for contrast against bg
  root.setProperty('--syn-kw', t.ansi[5]);
  root.setProperty('--syn-str', t.ansi[3]);
  root.setProperty('--syn-num', t.ansi[6]);
  root.setProperty('--syn-name', t.ansi[4]);
  root.setProperty('--mono', `"${state.config.fontFamily}", Hack, "Cascadia Mono", Consolas, monospace`);
  applyViewSize();
  root.setProperty('--sidebar-w', state.config.sidebarWidth + 'px');
  document.body.classList.toggle('sidebar-collapsed', !!state.config.sidebarCollapsed);
  document.body.classList.toggle('no-pulse', state.config.statusPulse === false);
  api.setTitleBarSymbolColor(t.fg, t.dark);
  for (const tab of state.tabs) if (tab.term) tab.term.options.theme = xtermTheme(t);
  applyBackground();
}

// ================================================================ background layer

const BACKGROUNDS = [
  { id: 'none' },
  { id: 'aurora' },
  { id: 'halo' },
  { id: 'sterne' },
  { id: 'lava' },
  { id: 'image' },
];

function fileUrl(p) {
  return 'file:///' + p.replace(/\\/g, '/').split('/')
    .map((seg, i) => (i === 0 && /^[A-Za-z]:$/.test(seg) ? seg : encodeURIComponent(seg))).join('/');
}

// Deterministic scatter of stars in the theme's colors, as an SVG data URL.
function starfield(t) {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let dots = '';
  for (let i = 0; i < 220; i++) {
    const big = rnd() < 0.05;
    const col = big ? t.accent : rnd() < 0.2 ? t.ansi[6] : t.fg;
    dots += `<circle cx="${(rnd() * 1600).toFixed(1)}" cy="${(rnd() * 1000).toFixed(1)}" r="${(big ? 1.9 : 0.5 + rnd() * 0.8).toFixed(2)}"`
      + ` fill="${col}" opacity="${(big ? 0.95 : 0.25 + rnd() * 0.5).toFixed(2)}"${big ? ' filter="url(#g)"' : ''}/>`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000"><filter id="g" x="-200%" y="-200%" width="500%" height="500%">`
    + `<feGaussianBlur stdDeviation="1.8" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>${dots}</svg>`;
  return `url('data:image/svg+xml,${encodeURIComponent(svg)}')`;
}

function applyBackground() {
  const t = currentTheme();
  const c = state.config;
  const layer = $('#bg-layer');
  let id = c.background || 'none';
  if (id === 'image' && !c.bgImage) id = 'none';
  document.body.classList.toggle('has-bg', id !== 'none');

  const A = t.ansi;
  const s = layer.style;
  s.setProperty('--c1', rgba(t.accent, 0.5));
  s.setProperty('--c1-soft', rgba(t.accent, 0.16));
  s.setProperty('--c2', rgba(id === 'sterne' ? A[4] : A[5], id === 'sterne' ? 0.14 : 0.42));
  s.setProperty('--c3', rgba(A[6], 0.32));

  // rebuild the markup only when something visible changed (keeps animations running)
  const key = [id, t.id, c.bgImage, c.bgImageDim, c.bgImageBlur].join('|');
  if (layer.dataset.key === key) return;
  layer.dataset.key = key;
  layer.className = 'bg-' + id;
  let html = '';
  if (id === 'aurora' || id === 'halo') html = '<div class="fx"></div>';
  if (id === 'sterne') html = `<div class="fx" style="background-image:${starfield(t)}"></div><div class="fx"></div>`;
  if (id === 'lava') {
    const blobs = [[t.accent, '8%', '22vmin', '38s', '0s'], [A[5], '42%', '30vmin', '52s', '-20s'], [A[6], '72%', '19vmin', '44s', '-8s'],
      [t.accent, '58%', '16vmin', '34s', '-27s'], [A[13], '24%', '18vmin', '47s', '-35s']];
    html = `<div class="fx">${blobs.map(([col, x, size, dur, delay]) =>
      `<i style="--c:${col};--x:${x};--s:${size};--d:${dur};animation-delay:${delay}"></i>`).join('')}</div>`;
  }
  if (id === 'image') {
    html = `<div class="fx" style="background-image:url(&quot;${fileUrl(c.bgImage)}&quot;);filter:blur(${c.bgImageBlur}px)"></div>`
      + `<div class="fx" style="background:${rgba(t.bg, c.bgImageDim)}"></div>`;
  }
  layer.innerHTML = html;
}

async function selectBackground(id) {
  if (id === 'image' && !state.config.bgImage) {
    const file = await api.pickImage();
    if (!file) return;
    await setConfig({ bgImage: file });
  }
  await setConfig({ background: id });
  applyBackground();
  renderBgOptions();
}

function renderBgOptions() {
  const th = currentTheme();
  const swatch = {
    none: th.bg, aurora: `linear-gradient(135deg, ${th.accent}, ${th.ansi[5]})`, halo: `radial-gradient(circle at 100% 0, ${th.accent}, ${th.bg} 75%)`,
    sterne: `radial-gradient(circle, ${th.fg} 1px, ${th.bg} 1.5px) 0 0/5px 5px`, lava: `radial-gradient(circle at 40% 60%, ${th.ansi[5]} 35%, ${th.bg} 40%)`,
    image: `linear-gradient(135deg, ${th.ansi[4]}, ${th.ansi[2]})`,
  };
  $('#bg-options').innerHTML = BACKGROUNDS.map((b) => `
    <button class="chip ${state.config.background === b.id ? 'selected' : ''}" data-bg="${b.id}">
      <span class="sw" style="background:${swatch[b.id]}"></span>${esc(t('bg.' + b.id))}</button>`).join('');
  const isImage = state.config.background === 'image';
  $('#bg-image-settings').classList.toggle('hidden', !isImage);
  $('#bg-image-name').textContent = state.config.bgImage ? basename(state.config.bgImage) : '';
  $('#set-bg-dim').value = state.config.bgImageDim;
  $('#out-bg-dim').textContent = Math.round(state.config.bgImageDim * 100) + '%';
  $('#set-bg-blur').value = state.config.bgImageBlur;
  $('#out-bg-blur').textContent = state.config.bgImageBlur + 'px';
}

// animated backgrounds only run while the window is in front
window.addEventListener('blur', () => document.body.classList.add('paused'));
window.addEventListener('focus', () => document.body.classList.remove('paused'));

// ================================================================ terminals

// The grid as Warp lays it out, for any font: a cell is the font's advance rounded to whole device pixels, a row
// 1.2 × the font size. xterm floors the advance instead (Hack 16: 9 px for 9.63, so the letters crowd together)
// and multiplies the font's own line height, which differs from font to font (Hack 1.16, Lucida Console 1.0).
// Both are corrected with xterm's own options, from the font measured the way xterm measures it. Depends on the
// screen's scale, so it is recalculated when the window moves to a monitor with another one.
const measureCtx = new OffscreenCanvas(1, 1).getContext('2d');
function gridOptions(fontFamily, fontSize) {
  const dpr = window.devicePixelRatio;
  measureCtx.font = `${fontSize}px ${fontFamily}`;
  const m = measureCtx.measureText('W');
  const advance = m.width * dpr;
  const charHeight = Math.ceil((m.fontBoundingBoxAscent + m.fontBoundingBoxDescent) * dpr);
  const row = Math.round(1.2 * fontSize * dpr);
  return {
    letterSpacing: Math.round(advance) - Math.floor(advance), // device pixels in xterm's WebGL renderer
    // xterm floors charHeight × lineHeight, so aim at the middle of the pixel; it cannot go below the font's own
    // height (lineHeight >= 1), so fonts with a taller one (Cascadia Mono) keep that
    lineHeight: Math.max(1, (row + 0.5) / charHeight),
  };
}

function applyGrid() {
  const { letterSpacing, lineHeight } = termOptions();
  for (const tab of state.tabs) if (tab.term) { Object.assign(tab.term.options, { letterSpacing, lineHeight }); scheduleFit(tab); }
}

function watchScale() {
  matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener('change', () => { applyGrid(); applyViewSize(); watchScale(); }, { once: true });
}

function termOptions() {
  const c = state.config;
  const fontFamily = `"${c.fontFamily}", Hack, "Cascadia Mono", Consolas, monospace`;
  return {
    fontFamily,
    fontSize: c.fontSize,
    ...gridOptions(fontFamily, c.fontSize),
    cursorBlink: true,
    cursorStyle: c.cursorStyle,
    cursorInactiveStyle: 'outline',
    allowTransparency: true,
    allowProposedApi: true,
    scrollback: 5000,
    rescaleOverlappingGlyphs: true,
    theme: xtermTheme(currentTheme()),
    windowsPty: { backend: 'conpty', buildNumber: state.appInfo.windowsBuild },
    // Links the agents write as OSC 8 hyperlinks; xterm would open them in a window of its own.
    linkHandler: { activate: (_e, uri) => api.openExternal(uri), allowNonHttpProtocols: false },
  };
}

function tabLabel(tab) {
  return tab.customName || basename(tab.cwd);
}

function tabTitle(tab) {
  if (tab.customName) return tab.customName;
  if (tab.view) return `${t(tab.view === 'git' ? 'gv.title' : 'gv.wtTitle')} · ${basename(tab.cwd)}`;
  return agentTask(tab) || basename(tab.cwd);
}

// Agents put their current task into the window title (Claude prefixes a status glyph);
// until there is one the title is just the program name, so fall back to the folder.
function agentTask(tab) {
  if (!isAgent(tab.kind)) return '';
  const task = (tab.title || '').replace(AGENTS[tab.kind].titlePrefix || /^/, '').replace(/^[^\p{L}\p{N}]+/u, '').trim();
  return AGENTS[tab.kind].programTitle.test(task) ? '' : task;
}

function newTab({ kind, view, cwd, agentArgs = '' }) {
  const wrap = document.createElement('div');
  wrap.className = view ? 'term-wrap view-wrap' : 'term-wrap';
  $('#terminals').append(wrap);
  return {
    id: ++tabSeq, kind, view, agentArgs, cwd, startCwd: cwd, term: null, fit: null, wrap,
    ptyId: null, title: '', customName: '', git: null,
    busy: false, attention: false, activity: false, exited: false, lastNotify: 0, color: null,
    keep: false, asleep: false, sessionId: null, // see "kept sessions"
  };
}

async function openTab({ cwd, kind = 'shell', agentArgs = '' }) {
  const tab = newTab({ kind, cwd, agentArgs });
  state.tabs.push(tab);
  addToLayout(tab.id);
  return startTerminal(tab);
}

// opens the tab's terminal and starts its program
async function startTerminal(tab) {
  const { id, wrap } = tab;
  const term = new Terminal(termOptions());
  const fit = new FitAddon.FitAddon();
  term.loadAddon(fit);
  term.loadAddon(new WebLinksAddon.WebLinksAddon((_e, uri) => api.openExternal(uri)));
  term.loadAddon(new Unicode11Addon.Unicode11Addon());
  term.unicode.activeVersion = '11';

  Object.assign(tab, { term, fit });
  activateTab(id);

  term.open(wrap);
  setWebgl(tab, tab.id === state.activeId);
  fit.fit();

  term.onData((data) => {
    if (tab.exited) { if (data === '\r') restartTab(tab); return; }
    // the terminal's own answers to the console's startup queries go through at once: the console
    // waits for them, and holding them back would delay the shell by seconds
    if (tab.pendingInput && !TERMINAL_REPLY.test(data)) { tab.pendingInput.push(data); return; }
    // Claude's permission prompt is answered with a key; mouse and focus reports are no answer
    if (tab.blocked && tab.kind === 'claude' && !TERMINAL_REPLY.test(data) && !MOUSE_REPORT.test(data)) { tab.blocked = false; renderTabs(); }
    if (tab.ptyId) api.writePty(tab.ptyId, data);
  });
  term.onResize(({ cols, rows }) => { if (tab.ptyId) api.resizePty(tab.ptyId, cols, rows); });
  // Claude changes its title every second (the spinner glyph); the list is redrawn only when the
  // shown name or the status changes.
  term.onTitleChange((title) => {
    const before = `${tabTitle(tab)}|${tab.busy}|${tab.done}`;
    const old = tab.title, task = agentTask(tab);
    tab.title = cleanTitle(title);
    if (tab.resumed && !agentTask(tab)) tab.title = old; // a resumed agent starts with its program name: the task stays
    else tab.resumed = false;
    if (agentTask(tab) !== task) findSessionId(tab);
    claudeTitleStatus(tab, title);
    if (`${tabTitle(tab)}|${tab.busy}|${tab.done}` !== before) renderTabs();
  });
  term.onBell(() => flagAttention(tab, note(tab, 'note.waiting')));
  term.parser.registerOscHandler(9, (data) => handleOsc9(tab, data));
  term.parser.registerOscHandler(7, (data) => { handleOsc7(tab, data); return true; });
  term.parser.registerOscHandler(777, (data) => {
    const [cmd, title = '', ...rest] = data.split(';');
    const body = rest.join(';'); // a JSON body may itself contain ';'
    if (cmd !== 'notify') return true;
    if (body.trim().startsWith('{')) handleAgentEvent(tab, body);
    else flagAttention(tab, body || title, title);
    return true;
  });
  term.parser.registerOscHandler(99, (data) => { handleOsc99(tab, data); return true; });
  term.parser.registerOscHandler(7501, (data) => { handleOsc7501(tab, data); return true; });
  // OSC 52 (set clipboard): Claude Code and OpenCode handle the mouse themselves, select text on their own
  // and copy it this way. Only writing is allowed; a request to read the clipboard ('?') gets no answer.
  term.parser.registerOscHandler(52, (data) => {
    const b64 = data.slice(data.indexOf(';') + 1);
    if (b64 && b64 !== '?') {
      try { api.writeClipboard(new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)))); } catch { /* not base64 */ }
    }
    return true;
  });
  // full-screen apps (alternate screen: OpenCode, vim, …) fill the panel edge to edge like in Warp;
  // line-based ones like Claude keep the breathing room around the text
  term.buffer.onBufferChange((buf) => { wrap.classList.toggle('fullscreen', buf.type === 'alternate'); scheduleFit(tab); });
  term.parser.registerOscHandler(133, (data) => { handleOsc133(tab, data); return true; });
  term.attachCustomKeyEventHandler((e) => handleTermKey(e, tab));
  new ResizeObserver(() => scheduleFit(tab)).observe(wrap);
  setupDrop(tab);

  await spawnPty(tab);
  refreshGit(tab);
  return tab;
}

function openViewTab({ kind, cwd }) {
  const tab = newTab({ kind, view: kind, cwd });
  state.tabs.push(tab);
  addToLayout(tab.id);
  mountView(tab);
  activateTab(tab.id);
  refreshGit(tab);
  return tab;
}

async function spawnPty(tab) {
  const res = await api.createPty({
    cwd: tab.cwd, kind: tab.kind, agentArgs: tab.agentArgs, cols: tab.term.cols, rows: tab.term.rows,
    theme: tab.kind === 'opencode' ? currentTheme() : undefined, // OpenCode gets a matching theme file
  });
  tab.ptyId = res.id;
  tab.cwd = res.cwd;
  tab.direct = res.direct;
  tab.shellTookOver = false;
  ptyToTab.set(res.id, tab);
  if (res.recent) state.config.recent = { ...state.config.recent, [res.recent]: Date.now() };
  renderTabs();
  renderProjects(); // running markers
  updateTopbar();
}

// An agent started directly (no shell around it) ended: a shell takes over the tab, as if the agent
// had been started from it. Tern draws the shell's prompt at once; the shell starts behind it at the
// same cursor position and redraws the identical prompt over it, so the ~0.3 s start is not visible.
// Keys typed meanwhile wait until the real prompt is there.
async function shellAfterAgent(tab) {
  const term = tab.term;
  const buf = term.buffer.active;
  if (buf.cursorX > 0) term.write('\r\n');
  await new Promise((resolve) => term.write('', resolve));
  // room for the two prompt lines, so drawing them cannot scroll the start position away
  const need = state.config.prettyPrompt ? 2 : 1;
  const free = term.rows - buf.cursorY;
  if (free < need) term.write('\n'.repeat(need - free) + `\x1b[${need - free}A`);
  await new Promise((resolve) => term.write('', resolve));
  const cursor = { row: buf.cursorY + 1, col: buf.cursorX + 1 };
  tab.pendingInput = [];
  tab.shellTookOver = true;
  const prompt = await api.shellPrompt(tab.cwd);
  if (prompt) {
    term.write(prompt);
    await new Promise((resolve) => term.write('', resolve));
    tab.promptStart = cursor;
    tab.promptEnd = { row: buf.cursorY + 1, col: buf.cursorX + 1 };
  }
  const res = await api.createPty({
    cwd: tab.cwd, kind: tab.kind, cols: term.cols, rows: term.rows, shellAfterAgent: true, cursor,
  });
  tab.ptyId = res.id;
  ptyToTab.set(res.id, tab);
  if (!prompt) flushPendingInput(tab);
}

// Answers xterm sends by itself (device attributes, cursor position, window state, focus, colours).
const TERMINAL_REPLY = /^(\x1b\[[?>]?[\d;]*[cRtIO]|\x1b\][\d;]+;rgb:[^\x07\x1b]*(\x07|\x1b\\\\))+$/;
const MOUSE_REPORT = /^(\x1b\[<\d+;\d+;\d+[Mm]|\x1b\[M[\s\S]{3})+$/;
// Output with something to see, not only escape sequences that set modes or move the cursor.
const hasVisibleText = (data) => /[^\x00-\x1f]/.test(data
  .replace(/\x1b\][^\x07\x1b]*(\x07|\x1b\\\\)/g, '')
  .replace(/\x1b\[[\x30-\x3f]*[\x20-\x2f]*[\x40-\x7e]/g, '')
  .replace(/\x1b[\x20-\x2f]*[\x30-\x7e]/g, ''));

function flushPendingInput(tab) {
  const keys = tab.pendingInput || [];
  tab.pendingInput = null;
  if (tab.ptyId) for (const k of keys) api.writePty(tab.ptyId, k);
}

function restartTab(tab) {
  tab.exited = false;
  tab.term.write('\r\n');
  spawnPty(tab);
}

// Claude Code puts its state in front of the title: ◐ ◑ … while it works, ✳ while it waits. That also
// catches an interrupt (Esc), for which Claude runs no hook; "done" and its notice come from the Stop hook.
function claudeTitleStatus(tab, title) {
  if (tab.kind !== 'claude') return;
  const glyph = [...title.trim()][0];
  if (glyph === '✳') tab.busy = false;
  else if (/^[◐◓◑◒]$/.test(glyph || '')) { tab.busy = true; tab.done = false; tab.failed = false; }
}

function cleanTitle(title) {
  // ignore titles that are just the shell's executable path
  if (/\.exe$/i.test(title) || /\\cmd\.exe - /i.test(title) || /^(Windows PowerShell|Administrator:)/i.test(title)) return '';
  return title.trim();
}

const fitQueue = new Set();
function scheduleFit(tab) {
  fitQueue.add(tab);
  requestAnimationFrame(() => {
    for (const t of fitQueue) {
      if (t.fit && t.wrap.classList.contains('active') && t.wrap.clientWidth > 0) {
        try { t.fit.fit(); } catch { /* terminal disposed */ }
      }
    }
    fitQueue.clear();
  });
}

// WebGL draws block and box characters itself, seamless at any line height (the agents' logos);
// scripts/patch-xterm.js fixes its black box behind dimmed text on transparent backgrounds.
// Every WebGL context costs about 20 MB in the GPU process, so only the visible tab has one;
// hidden tabs fall back to the DOM renderer, which draws nothing while they are hidden.
function setWebgl(tab, on) {
  if (!tab.term?.element) return;
  if (on && !tab.webgl) {
    try {
      const webgl = new WebglAddon.WebglAddon();
      webgl.onContextLoss(() => { webgl.dispose(); if (tab.webgl === webgl) tab.webgl = null; });
      tab.term.loadAddon(webgl);
      tab.webgl = webgl;
    } catch (err) {
      console.warn('WebGL not available, using the DOM renderer', err);
    }
  } else if (!on && tab.webgl) {
    // The addon leaves its context to the garbage collector, which keeps the GPU memory for minutes.
    const canvases = [...tab.term.element.querySelectorAll('canvas')];
    const webgl = tab.webgl;
    tab.webgl = null;
    webgl.dispose();
    for (const c of canvases) c.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

function activateTab(id) {
  if (tabById(id)?.asleep) { wakeTab(tabById(id)); return; }
  state.activeId = id;
  // a session in a collapsed folder opens it, whichever way it was reached, so its row can show it is the active one
  const folder = state.layout.find((e) => e.type === 'group' && e.collapsed && e.tabs.includes(id));
  if (folder) folder.collapsed = false;
  dismissToast(id); // you are looking at it now
  for (const tab of state.tabs) {
    const active = tab.id === id;
    setWebgl(tab, active);
    tab.wrap.classList.toggle('active', active);
    if (active) {
      dismissToast(tab.id);
      tab.attention = false;
      tab.activity = false;
      scheduleFit(tab);
      if (tab.view === 'worktrees') tab.controller.refresh(); // worktrees elsewhere are not watched
      else if (!tab.view) setTimeout(() => tab.term.focus(), 0);
    }
  }
  renderTabs();
  updateTopbar();
  // repositories are kept current by the watcher (see "repository refresh"); a folder without one may have become one
  const tab = activeTab();
  if (tab && !tab.git) refreshGit(tab);
  else if (tab && Date.now() - (tab.prAt || 0) > 60000) refreshPr(tab, tab.git);
}

const activeTab = () => state.tabs.find((t) => t.id === state.activeId) || null;

function closeTab(id) {
  const idx = state.tabs.findIndex((t) => t.id === id);
  if (idx < 0) return;
  const tab = state.tabs[idx];
  if (tab.ptyId) { api.killPty(tab.ptyId); ptyToTab.delete(tab.ptyId); }
  tab.term?.dispose();
  tab.wrap.remove();
  state.tabs.splice(idx, 1);
  forgetTab(id);
  syncRepoWatch();
  dismissToast(id);
  if (state.activeId === id) {
    // the neighbor, but closing one session never starts a kept one that has not been opened yet
    const next = state.tabs.slice(idx).find((x) => !x.asleep) || state.tabs.slice(0, idx).reverse().find((x) => !x.asleep);
    state.activeId = null;
    if (next) activateTab(next.id);
  }
  renderTabs();
  renderProjects();
  updateTopbar();
}

function cycleTab(dir) {
  const tabs = state.tabs.filter((x) => !x.asleep); // passing through does not start kept sessions
  if (!tabs.length) return;
  const idx = tabs.findIndex((t) => t.id === state.activeId);
  const next = tabs[(Math.max(idx, dir < 0 ? 0 : -1) + dir + tabs.length) % tabs.length];
  activateTab(next.id);
}

// ---------------------------------------------------------------- escape sequences

function setCwd(tab, dir) {
  if (!dir || samePath(dir, tab.cwd)) return;
  tab.cwd = dir;
  renderTabs();
  renderProjects();
  if (tab.id === state.activeId) updateTopbar();
  refreshGit(tab);
}

function handleOsc9(tab, data) {
  if (data.startsWith('9;')) {                     // current directory
    setCwd(tab, data.slice(2).replace(/^"|"$/g, ''));
    return true;
  }
  if (data.startsWith('4;')) {                     // progress: 4;state;percent
    if (tab.native !== undefined) return true;     // OSC 7501 reports the status
    const st = data.split(';')[1];
    const busy = st === '1' || st === '3';
    if (tab.busy && !busy) { tab.done = true; flagAttention(tab, t('note.done')); }
    if (busy) tab.done = false;
    if (tab.busy !== busy) { tab.busy = busy; renderTabs(); }
    return true;
  }
  flagAttention(tab, data);                        // iTerm2-style notification
  return true;
}

// OSC 133 (shell integration): A = a new prompt starts, D;code = previous command finished.
// Every prompt gets a separator line; its dot shows the exit status of the command run there.
function handleOsc133(tab, data) {
  const [kind, code] = data.split(';');
  if (kind === 'D' && tab.lastBlock) {
    tab.lastBlock.status = code === undefined || code === '0' ? 'ok' : 'fail';
    tab.lastBlock.el?.classList.add(tab.lastBlock.status);
  } else if (kind === 'A') {
    // a new prompt: the program that reported over OSC 7501 is gone, and with it working and blocked
    if (tab.native !== undefined && (tab.busy || tab.blocked)) { tab.busy = false; endNativeStatus(tab); renderTabs(); }
    const marker = tab.term.registerMarker(0);
    if (!marker) return;
    const deco = tab.term.registerDecoration({ marker, x: 0, width: tab.term.cols, height: 1, layer: 'bottom' });
    if (!deco) return;
    const block = { status: null, el: null };
    deco.onRender((el) => {
      block.el = el;
      el.classList.add('block-sep');
      if (block.status) el.classList.add(block.status);
    });
    tab.lastBlock = block;
  }
}

function handleOsc7(tab, data) {
  try {
    const url = new URL(data);
    let p = decodeURIComponent(url.pathname);
    if (/^\/[A-Za-z]:/.test(p)) p = p.slice(1);
    setCwd(tab, p.replace(/\//g, '\\'));
  } catch { /* not a file URL */ }
}

// Structured agent events (JSON in OSC 777), as sent e.g. by the Warp plugins for Claude Code and OpenCode.
// They only drive the session status; the raw JSON is never shown.
function handleAgentEvent(tab, json) {
  let ev;
  try { ev = JSON.parse(json); } catch { return; }
  switch (ev.event) {
    case 'prompt_submit':
      tab.busy = true; tab.done = false; tab.failed = false; tab.blocked = false; renderTabs();
      break;
    case 'stop':
      tab.busy = false; tab.done = true; tab.failed = false; tab.blocked = false; flagAttention(tab, note(tab, 'note.done')); renderTabs();
      break;
    case 'stop_failure':
      tab.busy = false; tab.failed = true; tab.blocked = false; flagAttention(tab, note(tab, 'note.failed')); renderTabs();
      break;
    case 'permission_request':
      // stays until answered (a key in this tab, see onData), not only until looked at, as with OpenCode
      tab.blocked = true; flagAttention(tab, note(tab, 'note.permission')); renderTabs();
      break;
    case 'idle_prompt':
      flagAttention(tab, note(tab, 'note.waiting'));
      break;
    case 'session': // the conversation's id, with every message and after /clear or /resume
      if (/^[0-9a-f-]{36}$/i.test(ev.id || '')) { tab.sessionId = ev.id; saveKept(); }
      break;
    default: // session_start, tool_complete, …: nothing to show
  }
}

// The program status protocol (OSC 7501, superlogical.com/rex/docs/build/program-status): OpenCode 2 reports
// its state this way, done and failed only with "terminal-results" on (main.js turns it on). Its root record
// (no id) sums up all its sessions and drives the tab. Once a report has come, OSC 9;4 and OSC 99 no
// longer change the status, so nothing is shown or notified twice. A Claude tab keeps its hooks and title glyph.
// "blocked" is kept apart from tab.attention: that one is skipped for the tab you look at and cleared by
// focusing it, while an open question must stay visible until it is answered.
const STATUS_STATES = new Set(['idle', 'working', 'done', 'blocked', 'error', 'clear']);

function handleOsc7501(tab, data) {
  if (tab.kind === 'claude') return;
  if (data.trim() === '?') { // feature detection
    if (tab.ptyId) api.writePty(tab.ptyId, '\x1b]7501;?\x1b\\');
    return;
  }
  if (data.length > 4088) return; // the whole sequence is at most 4096 bytes
  const pairs = {};
  for (const pair of data.replace(/\s/g, '').split(':')) {
    const m = pair.match(/^([a-z]{1,16})=([A-Za-z0-9_.,+/=-]*)$/);
    if (m) pairs[m[1]] = m[2]; // malformed pairs are skipped, the last one of a key wins
  }
  const st = pairs.state;
  if (!STATUS_STATES.has(st) || pairs.id !== undefined) return;
  const kind = st === 'blocked' && ['permission', 'question', 'auth'].includes(pairs.kind) ? pairs.kind : '';
  const key = st === 'blocked' ? `blocked:${kind}` : st;
  if (tab.native === key) return; // notify on a change only
  const wasBlocked = tab.blocked;
  // OpenCode 2.5 reports no "done" yet ("terminal-results" is newer), and even with it a session you are looking at
  // goes from working straight to idle: a turn that ends in idle counts as done. An interrupt does too; OpenCode
  // reports it the same way. idle after done keeps the check mark, as for Claude.
  const finished = st === 'done' || (st === 'idle' && tab.native === 'working');
  tab.native = key;
  tab.busy = st === 'working';
  tab.blocked = st === 'blocked';
  if (finished) tab.done = true;
  else if (st !== 'idle') tab.done = false;
  if (st !== 'idle') tab.failed = st === 'error';
  if (wasBlocked && !tab.blocked) tab.attention = false; // answered: nothing left to look at
  if (finished) findSessionId(tab);
  if (finished) flagAttention(tab, note(tab, 'note.done'));
  else if (st === 'error') flagAttention(tab, note(tab, 'note.failed'));
  else if (st === 'blocked') flagAttention(tab, note(tab, kind === 'permission' ? 'note.permission' : 'note.waiting'));
  renderTabs();
}

// working and blocked end with the program; done and error stay, as the protocol has it
function endNativeStatus(tab) {
  tab.native = undefined;
  tab.blocked = false;
}

// Notification text for a session; shells have no agent name to put in.
function note(tab, key) {
  return isAgent(tab.kind) ? t(key, { agent: agentName(tab.kind) }) : t('note.attention');
}

// Kitty's notification protocol (OSC 99), used by OpenCode. It first asks what the terminal
// supports (p=?); after the answer it sends title and body, possibly base64 (e=1) and in
// chunks (d=0 means more follows).
function handleOsc99(tab, data) {
  const cut = data.indexOf(';');
  const meta = Object.fromEntries((cut < 0 ? data : data.slice(0, cut)).split(':').filter(Boolean).map((kv) => kv.split('=')));
  let text = cut < 0 ? '' : data.slice(cut + 1);
  if (meta.p === '?') {
    if (tab.ptyId) api.writePty(tab.ptyId, `\x1b]99;i=${meta.i || ''}:p=?;p=title,body:a=focus\x1b\\`);
    return;
  }
  if (tab.native !== undefined) return; // OSC 7501 reports the status and notifies
  if (meta.e === '1') {
    try { text = new TextDecoder().decode(Uint8Array.from(atob(text), (c) => c.charCodeAt(0))); } catch { /* not base64 */ }
  }
  const id = meta.i || '';
  const n = tab.osc99?.id === id ? tab.osc99 : (tab.osc99 = { id, title: '', body: '' });
  if (meta.p === 'body') n.body += text; else n.title += text;
  if (meta.d === '0') return;
  tab.osc99 = null;
  tab.busy = false;
  flagAttention(tab, n.body || n.title, n.title);
}

function flagAttention(tab, body, title) {
  const active = tab.id === state.activeId;
  if (active && document.hasFocus()) return;
  tab.attention = true;
  renderTabs();
  const now = Date.now();
  if (now - tab.lastNotify < 3000) return;
  tab.lastNotify = now;
  // The card is only about other sessions: the open one shows its state itself. With Tern in the
  // background, the Windows notification (setting "windows"; main checks it) is what tells you.
  if (state.config.notifications === 'off') return;
  if (!active) showToast(tab, body || t('note.attention'));
  api.notify({ title: title || tabLabel(tab), body: body || t('note.attention'), tabId: tab.id });
}

api.onPtyData((ptyId, data) => {
  const tab = ptyToTab.get(ptyId);
  if (!tab) return;
  if (tab.promptStart) {
    // Until the shell writes its prompt, the console only sets modes and moves the cursor to where
    // the prompt starts; the visible cursor stays behind the prompt Tern drew. The prompt itself
    // starts at the same place and covers Tern's copy exactly.
    const { promptStart: s, promptEnd: e } = tab;
    if (hasVisibleText(data)) {
      tab.promptStart = null;
      tab.term.write(`\x1b[${s.row};${s.col}H` + data);
    } else {
      tab.term.write(data + `\x1b[${e.row};${e.col}H`);
    }
  } else {
    tab.term.write(data);
  }
  if (tab.pendingInput && data.includes('\x1b]9;9;')) flushPendingInput(tab); // the real prompt is there
  if (tab.id !== state.activeId && !tab.activity) { tab.activity = true; renderTabs(); }
});

api.onPtyExit((ptyId, code) => {
  const tab = ptyToTab.get(ptyId);
  if (!tab) return;
  ptyToTab.delete(ptyId);
  tab.ptyId = null;
  endNativeStatus(tab);
  if (tab.direct && !tab.shellTookOver) { tab.busy = false; renderTabs(); shellAfterAgent(tab); return; }
  tab.pendingInput = null;
  tab.exited = true;
  tab.busy = false;
  tab.term.write(`\r\n\x1b[2m${t('tab.exitedMsg', { code })}\x1b[0m\r\n`);
  renderTabs();
  renderProjects();
});

api.onFocusTab((id) => activateTab(id));
window.addEventListener('focus', () => {
  const tab = activeTab();
  if (tab && tab.attention) { tab.attention = false; renderTabs(); }
  for (const r of repos.values()) pumpRepo(r); // changes reported while Tern was in the background
  if (tab?.view === 'worktrees') tab.controller.refresh();
});

// ---------------------------------------------------------------- drag & drop: drop files -> paste their paths

function setupDrop(tab) {
  tab.wrap.addEventListener('dragover', (e) => { e.preventDefault(); });
  tab.wrap.addEventListener('drop', (e) => {
    e.preventDefault();
    const paths = [...e.dataTransfer.files].map((f) => api.pathForFile(f)).filter(Boolean);
    if (!paths.length) return;
    tab.term.paste(quotePaths(paths));
    tab.term.focus();
  });
}

const quotePaths = (paths) => paths.map((p) => (/\s/.test(p) ? `"${p}"` : p)).join(' ');

// ================================================================ git

async function refreshGit(tab) {
  if (!tab || tab.gitPending) return;
  tab.gitPending = true;
  try {
    const info = await api.gitInfo(tab.cwd);
    const changed = JSON.stringify(info) !== JSON.stringify(tab.git);
    if (info?.branch !== tab.git?.branch || info?.root !== tab.git?.root || Date.now() - (tab.prAt || 0) > 60000) refreshPr(tab, info);
    tab.git = info;
    syncRepoWatch();
    if (changed) {
      renderTabs();
      if (tab.id === state.activeId) updateTopbar();
    }
  } finally {
    tab.gitPending = false;
  }
}

async function refreshPr(tab, info) {
  tab.prAt = Date.now();
  if (!info?.branch) { tab.pr = null; return; }
  const pr = await api.prInfo(tab.cwd);
  if (JSON.stringify(pr) === JSON.stringify(tab.pr)) return;
  tab.pr = pr;
  if (tab.id === state.activeId) updateTopbar();
}

// ================================================================ repository refresh

// As in VS Code, without timers: the main process watches every repository open in a tab and reports a change after
// 1 s of quiet. Its tabs (footer, sidebar, Git view) are refreshed then if Tern is in front and runs no git action
// of its own there, at most once per 5 s; a change made while Tern is in the background waits until it is in front.
const repos = new Map(); // lower-case root -> { root, pending, running, last, timer, fetchedAt, fetching, noFetch }
let watchedRoots = '';

function syncRepoWatch() {
  const roots = [...new Map(state.tabs.filter((t) => t.git?.root).map((t) => [t.git.root.toLowerCase(), t.git.root])).values()];
  const key = roots.map((r) => r.toLowerCase()).sort().join('|');
  if (key === watchedRoots) return;
  watchedRoots = key;
  api.gitWatch(roots);
  for (const root of roots) {
    if (!repos.has(root.toLowerCase())) repos.set(root.toLowerCase(), { root, pending: false, running: false, last: 0, timer: null, fetchedAt: 0 });
  }
  for (const [k, r] of repos) if (!roots.some((root) => root.toLowerCase() === k)) { clearTimeout(r.timer); repos.delete(k); }
}

const repoFor = (dir) => [...repos.values()].find((r) => insidePath(dir, r.root));
const repoBusy = (r) => r.fetching || state.tabs.some((t) => t.controller?.busy && insidePath(t.controller.dir, r.root));

async function pumpRepo(r) {
  if (!r.pending || r.running || !document.hasFocus() || repoBusy(r)) return; // taken up again on focus or after the action
  const wait = r.last + 5000 - Date.now();
  if (wait > 0) {
    r.timer ??= setTimeout(() => { r.timer = null; pumpRepo(r); }, wait);
    return;
  }
  r.pending = false;
  r.running = true;
  try {
    await Promise.all(state.tabs.filter((t) => samePath(t.git?.root, r.root))
      .map((t) => Promise.all([refreshGit(t), t.view === 'git' && t.controller.refresh()])));
  } finally {
    r.last = Date.now();
    r.running = false;
  }
  pumpRepo(r);
}

api.onGitChanged((root) => {
  const r = repos.get(root.toLowerCase());
  if (r) { r.pending = true; pumpRepo(r); }
});

// After a git action of Tern's own, which refreshes its tabs itself: the watcher's echo of it waits out the pause,
// and changes reported during the action are taken up now.
function repoActionDone(dir) {
  const r = repoFor(dir);
  if (!r) return;
  r.last = Date.now();
  pumpRepo(r);
}

// Auto fetch, as VS Code's git.autofetch: each repository 3 minutes after its last fetch, if Tern is in front and no
// git action of its own runs there. The refs it brings are reported by the watcher. A sign-in that fails stops it for
// that repository until Tern restarts, instead of failing every 3 minutes.
setInterval(() => {
  if (!state.config.autoFetch || !document.hasFocus()) return;
  for (const r of repos.values()) {
    if (!r.noFetch && !repoBusy(r) && Date.now() - r.fetchedAt >= 180000) autoFetch(r);
  }
}, 15000);

async function autoFetch(r) {
  r.fetching = api.gitAutoFetch(r.root);
  const res = await r.fetching;
  r.fetching = null;
  r.fetchedAt = Date.now();
  if (res.signIn) r.noFetch = true;
  pumpRepo(r);
}

// a git action waits for an auto fetch in the same repository, as git would refuse two at once
const repoFetchDone = (dir) => repoFor(dir)?.fetching || null;

// ================================================================ keyboard

function copySelection(tab) {
  const sel = tab?.term.getSelection();
  if (sel) { api.writeClipboard(sel); tab.term.clearSelection(); return true; }
  return false;
}

async function pasteInto(tab) {
  const clip = await api.readClipboard();
  if (clip.text) tab.term.paste(clip.text);
  else if (clip.files?.length) tab.term.paste(quotePaths(clip.files)); // copied in Explorer: their paths
  // An image is read by the agent itself: Claude Code on Windows takes it on Alt+V only, OpenCode on Ctrl+V.
  else if (clip.hasImage && tab.ptyId) api.writePty(tab.ptyId, tab.kind === 'claude' ? '\x1bv' : '\x16');
}

function hereDir() {
  return activeTab()?.cwd || null;
}

// Global app shortcuts. Returns an action or null.
function matchShortcut(e) {
  const ctrl = e.ctrlKey && !e.altKey && !e.metaKey;
  if (!ctrl) return null;
  const k = e.key.toLowerCase();
  if (e.shiftKey) {
    if (e.code === 'KeyP') return () => openPalette();
    if (e.code === 'KeyO') return () => toggleLauncher();
    if (e.code === 'KeyT') return () => openTab({ cwd: hereDir() || state.appInfo.home, kind: 'shell' });
    if (e.code === 'KeyN') return () => openTab({ cwd: hereDir() || state.appInfo.home, kind: defaultAgent() });
    if (e.code === 'KeyW') return () => state.activeId && closeTab(state.activeId);
    if (e.code === 'KeyB') return () => toggleSidebar();
    if (e.key === 'Tab') return () => cycleTab(-1);
    return null;
  }
  if (e.key === 'Tab') return () => cycleTab(1);
  if (k === ',') return () => openSettings();
  if (/^[1-9]$/.test(e.key)) {
    const tab = state.tabs[Number(e.key) - 1];
    return tab ? () => activateTab(tab.id) : null;
  }
  if (k === '=' || k === '+') return () => changeFontSize(1);
  if (k === '-') return () => changeFontSize(-1);
  if (k === '0') return () => changeFontSize(0);
  return null;
}

function handleTermKey(e, tab) {
  const down = e.type === 'keydown';
  // copy / paste
  if (e.ctrlKey && !e.altKey && e.code === 'KeyC' && (e.shiftKey || tab.term.hasSelection())) {
    if (down) copySelection(tab);
    return false;
  }
  if (e.ctrlKey && !e.altKey && e.code === 'KeyV') {
    if (down) { e.preventDefault(); pasteInto(tab); }
    return false;
  }
  // Shift+Enter = newline in the agent's prompt (sent as Alt+Enter, which both agents understand)
  if (isAgent(tab.kind) && e.key === 'Enter' && e.shiftKey && !e.ctrlKey && !e.altKey) {
    if (down && tab.ptyId) api.writePty(tab.ptyId, '\x1b\r');
    return false;
  }
  const action = matchShortcut(e);
  if (action) {
    if (down) { e.preventDefault(); action(); }
    return false;
  }
  return true;
}

document.addEventListener('keydown', (e) => {
  if (e.target.closest?.('.xterm')) return; // handled by handleTermKey
  if (e.key === 'Escape') {
    if (!$('#ctxmenu').classList.contains('hidden')) return hideMenu();
    if (launcherOpen()) return closeLauncher();
    if (!$('#settings').classList.contains('hidden')) return closeSettings();
  }
  const action = matchShortcut(e);
  if (action) { e.preventDefault(); action(); }
});

// Git and Worktrees sessions have a size of their own. The whole view is zoomed, so rows, icons and text keep their
// proportions; it is laid out for diff code at 16 px.
function applyViewSize() {
  const root = document.documentElement.style, size = state.config.viewFontSize, dpr = window.devicePixelRatio;
  const zoom = size / 16;
  root.setProperty('--view-zoom', zoom);
  // Warp's 1.4 × the size, rounded to whole screen pixels: with a fraction (16 px at 100 %: 22.4) the rows
  // come out 22 and 23 pixels high in turn
  root.setProperty('--diff-line', Math.round(1.4 * size * dpr) / dpr / zoom + 'px');
}

const clampSize = (n) => Math.min(28, Math.max(9, n || 16));

function setFontSize(fontSize) {
  setConfig({ fontSize });
  for (const tab of state.tabs) if (tab.term) { tab.term.options.fontSize = fontSize; scheduleFit(tab); }
  applyGrid();
}

function setViewFontSize(viewFontSize) {
  setConfig({ viewFontSize });
  applyViewSize();
}

// Ctrl+= / Ctrl+- / Ctrl+0 change the size of the kind of session that is open
function changeFontSize(delta) {
  const view = !!activeTab()?.view;
  const size = delta === 0 ? 16 : clampSize(state.config[view ? 'viewFontSize' : 'fontSize'] + delta);
  if (view) setViewFontSize(size); else setFontSize(size);
}

function toggleSidebar() {
  setConfig({ sidebarCollapsed: !state.config.sidebarCollapsed });
  document.body.classList.toggle('sidebar-collapsed', state.config.sidebarCollapsed);
  const tab = activeTab();
  if (tab) scheduleFit(tab);
}

// ================================================================ sidebar: sessions

// ---------------------------------------------------------------- session list
// Sidebar layout: top-level entries are single sessions or temporary folders holding sessions.
// Sessions, folders and colors end with the app, except for sessions the user keeps (see "kept sessions").

const TAB_COLORS = [
  { id: 'red', ansi: 1 },
  { id: 'yellow', ansi: 3 },
  { id: 'green', ansi: 2 },
  { id: 'blue', ansi: 4 },
  { id: 'magenta', ansi: 5 },
];
const tabColor = (id) => {
  const c = TAB_COLORS.find((x) => x.id === id);
  return c ? currentTheme().ansi[c.ansi] : null;
};

let groupSeq = 0;
const tabById = (id) => state.tabs.find((t) => t.id === id);
const groupById = (id) => state.layout.find((e) => e.type === 'group' && e.id === id);

// session ids in the order they appear in the sidebar
function flatOrder() {
  return state.layout.flatMap((e) => (e.type === 'tab' ? [e.id] : e.tabs));
}

// keep state.tabs in sidebar order, so Strg+1–9 and Strg+Tab follow what you see; folders pinned to the bottom
// stay below everything else, whatever was added or dropped after them
function syncTabOrder() {
  state.layout = [...state.layout.filter((e) => !e.pinned), ...state.layout.filter((e) => e.pinned)];
  const order = flatOrder();
  state.tabs.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
}

// a new session: into the folder the settings give its kind, else last in the list, above folders pinned to the bottom
function addToLayout(id) {
  const rule = ruleFor(tabById(id));
  if (rule) {
    const group = groupForRule(rule);
    group.tabs.push(id);
  } else {
    state.layout.push({ type: 'tab', id });
  }
  syncTabOrder();
}

function pinGroup(group, pinned) {
  group.pinned = pinned;
  if (pinned) state.layout.push(...state.layout.splice(state.layout.indexOf(group), 1)); // below the ones pinned before
  if (group.ruleId) updateRule(group.ruleId, { pinned });
  syncTabOrder();
  renderTabs();
}

// ---------------------------------------------------------------- kept sessions
// A session kept from its context menu is there again after a restart, with its name, color and folder. It comes back
// asleep: only its row, so any number of them costs nothing at the start. Opening it starts it, an agent with the
// conversation it had. Closing a session ends its keeping too.

let keptReady = false; // not before the saved ones are back: the empty list at the start would overwrite them
let keptSaved = '';

// called by renderTabs, so after everything that shows in the list; writes only what changed
function saveKept() {
  if (!keptReady) return;
  const kept = state.tabs.filter((x) => x.keep).map((x) => {
    const g = state.layout.find((e) => e.type === 'group' && e.tabs.includes(x.id));
    return {
      // an agent finds its conversation from the folder it was started in; a shell goes on where it was
      kind: x.kind, view: !!x.view, cwd: isAgent(x.kind) ? x.startCwd : x.cwd, sessionId: x.sessionId,
      name: x.customName, title: agentTask(x), color: x.color,
      folder: g ? { id: g.id, name: g.name, ruleId: g.ruleId || null, collapsed: !!g.collapsed, pinned: !!g.pinned } : null,
    };
  });
  const json = JSON.stringify(kept);
  if (json === keptSaved) return;
  keptSaved = json;
  setConfig({ keptSessions: kept });
}

function restoreKept() {
  const folders = new Map();
  for (const s of state.config.keptSessions || []) {
    if (!s.cwd || !(s.view ? VIEWS[s.kind] : s.kind === 'shell' || isAgent(s.kind))) continue;
    const tab = newTab({ kind: s.kind, view: s.view ? s.kind : undefined, cwd: s.cwd });
    Object.assign(tab, { keep: true, asleep: true, sessionId: s.sessionId || null, customName: s.name || '', title: s.title || '', color: s.color || null });
    state.tabs.push(tab);
    if (!s.folder) { state.layout.push({ type: 'tab', id: tab.id }); continue; }
    let group = folders.get(s.folder.id);
    if (!group) {
      const rule = s.folder.ruleId && ruleById(s.folder.ruleId);
      if (rule) group = groupForRule(rule);
      else {
        group = { type: 'group', id: ++groupSeq, name: s.folder.name, tabs: [], pinned: s.folder.pinned };
        state.layout.push(group);
      }
      group.collapsed = s.folder.collapsed;
      folders.set(s.folder.id, group);
    }
    group.tabs.push(tab.id);
  }
  syncTabOrder();
  keptReady = true;
}

function setKeep(tab, keep) {
  tab.keep = keep;
  renderTabs();
  findSessionId(tab);
}

async function wakeTab(tab) {
  if (tab.waking) return;
  tab.waking = true;
  const res = await api.resumeSession({ kind: tab.kind, cwd: tab.cwd, sessionId: tab.sessionId });
  tab.waking = false;
  if (!state.tabs.includes(tab) || !tab.asleep) return;
  if (res.missing) { // a removed worktree, or a drive that is not connected right now
    const remove = await gvDialog({
      title: t('keep.missing.title', { name: tabTitle(tab) }),
      body: esc(t('keep.missing', { dir: tab.cwd })),
      buttons: [{ label: t('keep.missing.remove'), kind: 'danger', value: true }, { label: t('gv.cancel'), value: null }],
    });
    if (remove) closeTab(tab.id);
    return;
  }
  tab.asleep = false;
  if (tab.view) {
    const before = state.activeId;
    mountView(tab);
    activateTab(tab.id);
    refreshGit(tab);
    await loadRepoView(tab, before);
    return;
  }
  tab.agentArgs = res.args;
  tab.resumed = !!res.args;
  if (!res.args) { tab.sessionId = null; tab.title = ''; }
  await startTerminal(tab);
}

// Claude reports its id by itself (handleAgentEvent). OpenCode is asked, but only for kept sessions, as that starts a
// process: when the title or a finished turn says there is something new. The wait gathers both in one question.
function findSessionId(tab) {
  if (tab.kind !== 'opencode' || !tab.keep || tab.asleep) return;
  clearTimeout(tab.findTimer);
  tab.findTimer = setTimeout(async () => {
    const title = agentTask(tab);
    if (!title || !state.tabs.includes(tab)) return;
    const taken = state.tabs.filter((x) => x !== tab && x.sessionId).map((x) => x.sessionId);
    const id = await api.findOpencodeSession({ cwd: tab.startCwd, title, taken });
    if (!id || agentTask(tab) !== title) return;
    tab.sessionId = id;
    saveKept();
  }, 800);
}

// ---------------------------------------------------------------- session folders from the settings
// A folder defined in the settings takes the sessions of its kinds when they open, for one project or for all; it
// comes when the first of them opens and goes with the last, like any folder. One without kinds fills itself with
// nothing, so it stands ready from the start, empty, to drop sessions into. Only the definitions are saved.

const folderRules = () => state.config.sessionFolders || [];
const ruleById = (id) => folderRules().find((r) => r.id === id);
const ruleGroup = (rule) => state.layout.find((e) => e.type === 'group' && e.ruleId === rule.id);
const standing = (group) => { const r = group.ruleId && ruleById(group.ruleId); return !!r && !r.kinds.length; };

// the folder for a session that opens: one for its project before one for all projects, then the first in the list
function ruleFor(tab) {
  const kind = tab.view || tab.kind;
  const fits = folderRules().filter((r) => r.kinds.includes(kind) && (!r.project || insidePath(tab.cwd, r.project)));
  return fits.find((r) => r.project) || fits[0] || null;
}

function groupForRule(rule) {
  let group = ruleGroup(rule);
  if (!group) {
    group = { type: 'group', id: ++groupSeq, name: rule.name, collapsed: false, tabs: [], ruleId: rule.id, pinned: !!rule.pinned };
    state.layout.push(group);
  }
  return group;
}

function updateRule(id, patch) {
  setConfig({ sessionFolders: folderRules().map((r) => (r.id === id ? { ...r, ...patch } : r)) });
}

// after the definitions changed: names and pins follow, folders without kinds stand ready, and a folder whose
// definition is gone or now waits for sessions goes if it is empty
function applyFolderRules() {
  for (const group of state.layout.filter((e) => e.type === 'group' && e.ruleId)) {
    const rule = ruleById(group.ruleId);
    if (!rule) delete group.ruleId;
    else {
      group.name = rule.name;
      if (!!rule.pinned !== !!group.pinned) {
        group.pinned = !!rule.pinned;
        if (group.pinned) state.layout.push(...state.layout.splice(state.layout.indexOf(group), 1));
      }
    }
    if (!group.tabs.length && !standing(group)) state.layout = state.layout.filter((e) => e !== group);
  }
  for (const rule of folderRules()) if (!rule.kinds.length) groupForRule(rule);
  syncTabOrder();
  renderTabs();
}

// a folder made in the sidebar becomes one of the settings: it stands ready from the next start on
function keepGroup(group) {
  const rule = { id: crypto.randomUUID(), name: group.name, kinds: [], project: null, pinned: !!group.pinned };
  group.ruleId = rule.id;
  setConfig({ sessionFolders: [...folderRules(), rule] });
  renderTabs();
}

function detachTab(id) {
  state.layout = state.layout.filter((e) => !(e.type === 'tab' && e.id === id));
  for (const e of state.layout) if (e.type === 'group') e.tabs = e.tabs.filter((t) => t !== id);
}

// called when a session closes: a folder disappears once its last session is gone
function forgetTab(id) {
  const owner = state.layout.find((e) => e.type === 'group' && e.tabs.includes(id));
  detachTab(id);
  if (owner && !owner.tabs.length && !standing(owner)) state.layout = state.layout.filter((e) => e !== owner);
}

function createGroup({ withTab = null, rename = true } = {}) {
  const group = { type: 'group', id: ++groupSeq, name: t('tab.newFolder'), collapsed: false, tabs: [] };
  let at = state.layout.length;
  if (withTab != null) {
    at = state.layout.findIndex((e) => (e.type === 'tab' && e.id === withTab) || (e.type === 'group' && e.tabs.includes(withTab)));
    detachTab(withTab);
    group.tabs.push(withTab);
  }
  state.layout.splice(Math.max(0, at), 0, group);
  syncTabOrder();
  renderTabs();
  if (rename) startRename($(`.sgroup-head[data-gid="${group.id}"] .sgroup-name`), group);
}

function dissolveGroup(group) {
  const at = state.layout.indexOf(group);
  state.layout.splice(at, 1, ...group.tabs.map((id) => ({ type: 'tab', id })));
  syncTabOrder();
  renderTabs();
}

// A session's state, most urgent first. An open question outranks the spinner: Claude may still be
// "working" by its title while it waits for a permission.
function tabState(tab) {
  if (tab.exited) return 'exited';
  if (tab.blocked) return 'waiting';
  if (tab.busy) return 'busy';
  if (tab.attention) return tab.failed ? 'failed' : tab.done ? 'unseen' : 'waiting';
  if (tab.done) return state.config.doneSeenMark === false ? '' : 'done';
  return tab.activity ? 'output' : '';
}

// The marks that are news are plain shapes, no glyphs: a ring with a core (needs you), a diamond (failed), a dot
// (done, not seen yet). The outline tells them apart without their colors, and a glyph drawn at 16 px only broke
// into stair steps. Drawn on a 16-unit grid, one unit a pixel. Looking turns "unseen" into the plain check.
const SHAPES = {
  waiting: '<circle class="o" cx="8" cy="8" r="4.25"/><circle cx="8" cy="8" r="1.75"/>',
  failed: '<path d="M8 3.25 12.75 8 8 12.75 3.25 8Z"/>',
  unseen: '<circle cx="8" cy="8" r="4"/>',
};

function statusMark(st) {
  if (!st) return '';
  const title = t('tab.st.' + st);
  if (SHAPES[st]) return `<span class="st shape ${st}" title="${title}"><svg viewBox="0 0 16 16" aria-hidden="true">${SHAPES[st]}</svg></span>`;
  if (st === 'busy') return `<span class="st busy" title="${title}"><span class="spinner"></span></span>`;
  if (st === 'output') return `<span class="st activity" title="${title}"></span>`;
  return `<span class="st ${st}" title="${title}">${icon(st === 'exited' ? 'x' : 'check')}</span>`;
}

function tabRow(tab, index) {
  // the avatar says what kind of session it is; the trailing mark says its state, on the open tab only if wanted
  const quiet = tab.id === state.activeId && state.config.activeTabStatus === false;
  const st = tabState(tab);
  const mark = quiet && st !== 'exited' ? '' : statusMark(st);
  const sub = `<span dir="ltr">${esc(prettyPath(tab.cwd))}</span>`;
  const color = tabColor(tab.color);
  const keep = tab.keep ? `<span class="tab-keep" title="${esc(t(tab.asleep ? 'keep.asleep' : 'keep.on'))}">${icon('bookmark')}</span>` : '';
  return `
    <li class="tab-item ${tab.kind} ${tab.exited ? 'exited' : ''} ${tab.asleep ? 'asleep' : ''} ${tab.id === state.activeId ? 'active' : ''} ${color ? 'tinted' : ''}"
      data-id="${tab.id}" draggable="true" ${color ? `style="--tc:${color}"` : ''}
      title="${esc(tabTitle(tab))}&#10;${esc(tab.cwd)}${index < 9 ? t('tab.hint', { n: index + 1 }) : ''}">
      <span class="tab-avatar" title="${isAgent(tab.kind) ? t('tab.kind.agent', { agent: AGENTS[tab.kind].full }) : tab.view ? t('gv.kind.' + tab.view) : t('tab.kind.shell')}">${icon(kindIcon(tab.kind))}</span>
      <span class="tab-text">
        <div class="tab-name"><span>${esc(tabTitle(tab))}</span>${keep}</div>
        <div class="tab-sub">${sub}</div>
      </span>
      <span class="tab-status">${mark}</span>
      <button class="icon-btn tab-close" data-close="${tab.id}" title="${t('tab.close')}">${icon('x')}</button>
    </li>`;
}

function renderTabs() {
  saveKept();
  const list = $('#tab-list');
  if (list.querySelector('.tab-rename')) return; // don't yank the field away mid-rename
  const order = flatOrder();
  if (!state.layout.length) {
    list.innerHTML = `<li class="tabs-empty">${t('tab.none')}</li>`;
  } else {
    list.innerHTML = state.layout.map((e) => {
      if (e.type === 'tab') return tabRow(tabById(e.id), order.indexOf(e.id));
      // a collapsed folder shows the most urgent mark of its sessions
      const states = e.collapsed ? e.tabs.map((id) => tabById(id)).filter(Boolean).map(tabState) : [];
      const top = ['waiting', 'failed', 'unseen', 'busy'].find((s) => states.includes(s));
      return `
        <li class="sgroup ${e.collapsed ? 'collapsed' : ''}" data-gid="${e.id}">
          <div class="sgroup-head" data-gid="${e.id}" draggable="true">
            <span class="sgroup-chevron">${icon('chevron')}</span>
            <span class="sgroup-name">${esc(e.name)}</span>
            ${e.pinned ? `<span class="sgroup-pin" title="${esc(t('tab.pinnedBottom'))}">${icon('to-bottom')}</span>` : ''}
            <span class="sgroup-count">${top ? statusMark(top) : e.tabs.length}</span>
          </div>
          <ul class="sgroup-body">
            ${e.tabs.length ? e.tabs.map((id) => tabRow(tabById(id), order.indexOf(id))).join('') : `<li class="sgroup-empty">${t('tab.dropHere')}</li>`}
          </ul>
        </li>`;
    }).join('');
  }
  $('#welcome').classList.toggle('hidden', !!activeTab()); // also with kept sessions that are not open yet
  document.body.classList.toggle('no-tabs', !activeTab());
  $('#tab-count').textContent = state.tabs.length || '';
}

// ---------------------------------------------------------------- inline rename

// Edits a session or folder name in place: the field takes the label's exact spot and type,
// everything is selected, Enter or clicking away saves, Escape cancels, empty restores the default.
function startRename(nameEl, target) {
  if (!nameEl) return;
  const isGroup = target.type === 'group';
  const input = document.createElement('input');
  input.className = 'tab-rename';
  const original = isGroup ? target.name : tabTitle(target);
  input.value = original;
  input.spellcheck = false;
  const row = nameEl.closest('[draggable]');
  if (row) row.draggable = false;
  nameEl.replaceWith(input);
  input.focus();
  input.select();
  let done = false;
  const finish = (save) => {
    if (done) return;
    done = true;
    if (save && input.value.trim() !== original) { // unchanged: keep the automatic name
      const v = input.value.trim();
      if (isGroup) {
        target.name = v || t('tab.newFolder');
        if (target.ruleId) updateRule(target.ruleId, { name: target.name });
      }
      else target.customName = v;
    }
    input.remove();
    renderTabs();
    if (!isGroup) target.term?.focus();
    else activeTab()?.term?.focus();
  };
  input.addEventListener('keydown', (ev) => {
    ev.stopPropagation();
    if (ev.key === 'Enter') { ev.preventDefault(); finish(true); }
    if (ev.key === 'Escape') { ev.preventDefault(); finish(false); }
  });
  input.addEventListener('blur', () => finish(true));
  input.addEventListener('mousedown', (ev) => ev.stopPropagation());
  input.addEventListener('click', (ev) => ev.stopPropagation());
  input.addEventListener('dblclick', (ev) => ev.stopPropagation());
}

// ---------------------------------------------------------------- clicks & menus

$('#tab-list').addEventListener('click', (e) => {
  const close = e.target.closest('[data-close]');
  if (close) { closeTab(Number(close.dataset.close)); return; }
  // the second click of a double-click belongs to the rename: activating again would move the
  // focus to the terminal and close the rename field right after it opened
  if (e.detail >= 2) return;
  const head = e.target.closest('.sgroup-head');
  if (head) {
    const g = groupById(Number(head.dataset.gid));
    g.collapsed = !g.collapsed;
    renderTabs();
    return;
  }
  const item = e.target.closest('.tab-item');
  if (item) activateTab(Number(item.dataset.id));
});

$('#tab-list').addEventListener('dblclick', (e) => {
  const groupName = e.target.closest('.sgroup-name');
  if (groupName) {
    const g = groupById(Number(groupName.closest('.sgroup-head').dataset.gid));
    g.collapsed = !g.collapsed; // undo the toggle from the first click
    renderTabs();
    startRename($(`.sgroup-head[data-gid="${g.id}"] .sgroup-name`), g);
    return;
  }
  // like Warp: a double-click anywhere on the row renames the session
  const item = e.target.closest('.tab-item');
  if (item && !e.target.closest('[data-close]')) startRename(item.querySelector('.tab-name'), tabById(Number(item.dataset.id)));
});

$('#sessions-section').addEventListener('contextmenu', (e) => {
  e.preventDefault();
  const item = e.target.closest('.tab-item');
  const head = e.target.closest('.sgroup-head');
  if (item) {
    const tab = tabById(Number(item.dataset.id));
    const inGroup = state.layout.some((g) => g.type === 'group' && g.tabs.includes(tab.id));
    showMenu(e.clientX, e.clientY, [
      inGroup
        ? { label: t('menu.outOfFolder'), icon: 'folder', action: () => { const g = state.layout.find((x) => x.type === 'group' && x.tabs.includes(tab.id)); detachTab(tab.id); state.layout.splice(state.layout.indexOf(g) + 1, 0, { type: 'tab', id: tab.id }); syncTabOrder(); renderTabs(); } }
        : { label: t('menu.newFolderWith'), icon: 'folder', action: () => createGroup({ withTab: tab.id }) },
      { label: t(tab.keep ? 'menu.unkeep' : 'menu.keep'), icon: 'bookmark', action: () => setKeep(tab, !tab.keep) },
      'sep',
      ...enabledAgents().map((a) => ({ label: t('menu.agentHere', { agent: agentName(a) }), icon: AGENTS[a].icon, action: () => openTab({ cwd: tab.cwd, kind: a }) })),
      { label: t('menu.shellHere'), icon: 'terminal', action: () => openTab({ cwd: tab.cwd, kind: 'shell' }) },
      'sep',
      { label: t('menu.editor'), icon: 'code', action: () => api.openEditor(tab.cwd) },
      { label: t('menu.explorer'), icon: 'folder', action: () => api.openExplorer(tab.cwd) },
      { label: t('menu.copyPath'), icon: 'copy', action: () => api.writeClipboard(tab.cwd) },
      'sep',
      { type: 'colors', value: tab.color || null, pick: (c) => { tab.color = c; renderTabs(); } },
    ]);
    return;
  }
  if (head) {
    const g = groupById(Number(head.dataset.gid));
    showMenu(e.clientX, e.clientY, [
      { label: t(g.pinned ? 'menu.unpinBottom' : 'menu.pinBottom'), icon: 'to-bottom', action: () => pinGroup(g, !g.pinned) },
      g.ruleId
        ? { label: t('menu.editFolder'), icon: 'settings', action: () => openSettings('sessions') }
        : { label: t('menu.keepFolder'), icon: 'archive', action: () => keepGroup(g) },
      { label: t('menu.dissolve'), icon: 'folder', action: () => dissolveGroup(g) },
      'sep',
      { label: t('menu.closeFolder'), icon: 'x', danger: true, action: () => [...g.tabs].forEach(closeTab) },
    ]);
    return;
  }
  // free space below the sessions
  showMenu(e.clientX, e.clientY, [
    { label: t('menu.newFolder'), icon: 'folder', action: () => createGroup() },
    'sep',
    ...enabledAgents().map((a) => ({ label: t('menu.newAgent', { agent: agentName(a) }), icon: AGENTS[a].icon, action: () => openTab({ cwd: activeTab()?.cwd || state.appInfo.home, kind: a }) })),
    { label: t('menu.newShell'), icon: 'terminal', action: () => openTab({ cwd: activeTab()?.cwd || state.appInfo.home, kind: 'shell' }) },
  ]);
});

// ---------------------------------------------------------------- drag & drop

let drag = null; // { type: 'tab' | 'group', id }

function clearDropMarks() {
  for (const el of $('#tab-list').querySelectorAll('.drop-before, .drop-after, .drop-into')) {
    el.classList.remove('drop-before', 'drop-after', 'drop-into');
  }
}

// Works out where a drop at this pointer position lands: { el, mark, group, index }.
function dropTarget(e) {
  const row = e.target.closest('.tab-item');
  const head = e.target.closest('.sgroup-head');
  const empty = e.target.closest('.sgroup-empty');
  const after = (el) => e.clientY > el.getBoundingClientRect().top + el.offsetHeight / 2;

  if (drag.type === 'tab') {
    if (head || empty) {
      const g = groupById(Number((head || empty.closest('.sgroup')).dataset.gid));
      return { el: head || empty, mark: 'drop-into', group: g, index: g.tabs.length };
    }
    if (row) {
      const id = Number(row.dataset.id);
      if (id === drag.id) return null;
      const g = state.layout.find((x) => x.type === 'group' && x.tabs.includes(id));
      const a = after(row);
      if (g) return { el: row, mark: a ? 'drop-after' : 'drop-before', group: g, index: g.tabs.indexOf(id) + (a ? 1 : 0) };
      const at = state.layout.findIndex((x) => x.type === 'tab' && x.id === id);
      return { el: row, mark: a ? 'drop-after' : 'drop-before', group: null, index: at + (a ? 1 : 0) };
    }
  } else {
    // folders move between top-level entries only
    const top = e.target.closest('#tab-list > li');
    if (top && !(top.classList.contains('sgroup') && Number(top.dataset.gid) === drag.id)) {
      const at = [...$('#tab-list').children].indexOf(top);
      const a = after(top);
      return { el: top, mark: a ? 'drop-after' : 'drop-before', group: null, index: at + (a ? 1 : 0) };
    }
  }
  // empty space: to the end
  const last = $('#tab-list').lastElementChild;
  return last ? { el: last, mark: 'drop-after', group: null, index: state.layout.length } : null;
}

$('#tab-list').addEventListener('dragstart', (e) => {
  const head = e.target.closest('.sgroup-head');
  const row = e.target.closest('.tab-item');
  if (head) drag = { type: 'group', id: Number(head.dataset.gid) };
  else if (row) drag = { type: 'tab', id: Number(row.dataset.id) };
  else return;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('application/x-tern-session', String(drag.id));
  requestAnimationFrame(() => (head || row).classList.add('dragging'));
});

$('#sessions-section').addEventListener('dragover', (e) => {
  if (!drag) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  const t = dropTarget(e);
  clearDropMarks();
  if (t) t.el.classList.add(t.mark);
});

$('#sessions-section').addEventListener('dragleave', (e) => {
  if (!e.relatedTarget || !$('#sessions-section').contains(e.relatedTarget)) clearDropMarks();
});

$('#sessions-section').addEventListener('drop', (e) => {
  if (!drag) return;
  e.preventDefault();
  const t = dropTarget(e);
  clearDropMarks();
  if (!t) return;
  if (drag.type === 'tab') {
    // removing the dragged session first shifts later positions in the same list by one
    const container = t.group ? t.group.tabs : state.layout;
    const oldIndex = t.group ? container.indexOf(drag.id) : container.findIndex((x) => x.type === 'tab' && x.id === drag.id);
    let index = t.index;
    if (oldIndex !== -1 && oldIndex < index) index--;
    detachTab(drag.id);
    if (t.group) t.group.tabs.splice(index, 0, drag.id);
    else state.layout.splice(Math.min(index, state.layout.length), 0, { type: 'tab', id: drag.id });
  } else {
    const g = groupById(drag.id);
    const from = state.layout.indexOf(g);
    let index = t.index;
    if (from < index) index--;
    state.layout.splice(from, 1);
    state.layout.splice(Math.min(index, state.layout.length), 0, g);
  }
  syncTabOrder();
  renderTabs();
});

$('#tab-list').addEventListener('dragend', () => {
  drag = null;
  clearDropMarks();
  for (const el of $('#tab-list').querySelectorAll('.dragging')) el.classList.remove('dragging');
});

// ---------------------------------------------------------------- in-app notifications

// Small cards at the top right of the terminal area. They go away by themselves after a few seconds,
// also while Tern is in the background; the session's status stays in the sidebar.
const toasts = new Map(); // tabId -> { el, timer }

function showToast(tab, text) {
  dismissToast(tab.id);
  const el = document.createElement('div');
  const color = tabColor(tab.color);
  el.className = `toast ${tab.kind}`;
  if (color) el.style.setProperty('--tc', color);
  el.innerHTML = `
    <span class="tab-avatar">${icon(kindIcon(tab.kind))}</span>
    <span class="toast-text"><b>${esc(tabTitle(tab))}</b><span>${esc(text)}</span></span>
    <button class="icon-btn toast-close" title="${t('note.dismiss')}">${icon('x')}</button>`;
  el.addEventListener('click', (ev) => {
    dismissToast(tab.id);
    if (!ev.target.closest('.toast-close')) activateTab(tab.id);
  });
  el.addEventListener('mouseenter', () => clearTimeout(toasts.get(tab.id)?.timer));
  el.addEventListener('mouseleave', () => armToast(tab.id));
  $('#toasts').prepend(el);
  toasts.set(tab.id, { el, timer: null });
  while (toasts.size > 3) dismissToast(toasts.keys().next().value);
  armToast(tab.id);
}

function armToast(id) {
  const t = toasts.get(id);
  if (!t) return;
  clearTimeout(t.timer);
  t.timer = setTimeout(() => dismissToast(id), 6000);
}

function dismissToast(id) {
  const t = toasts.get(id);
  if (!t) return;
  clearTimeout(t.timer);
  toasts.delete(id);
  t.el.classList.add('leaving');
  t.el.addEventListener('animationend', () => t.el.remove(), { once: true });
  setTimeout(() => t.el.remove(), 400);
}


// A downloaded update shows a chip in the top bar, like Warp; clicking it opens the installer.
let updateVersion = null;
function renderUpdateChip() {
  const chip = $('#update-chip');
  chip.classList.toggle('hidden', !updateVersion);
  if (!updateVersion) return;
  $('#update-label').textContent = t('update.chip');
  chip.title = `${t('note.update', { version: updateVersion })} · ${t('note.update.body')}`;
}
api.onUpdateReady((version) => { updateVersion = version; renderUpdateChip(); });
$('#update-chip').addEventListener('click', () => api.installUpdate());

// ================================================================ pinned folders & projects

// Only one thing matters at a glance: a plain folder, or a project (code, git or agent files).
function badge(types) {
  return types?.length
    ? `<span class="badge project">${icon('project', 'tiny')}</span>`
    : `<span class="badge">${icon('folder', 'tiny')}</span>`;
}

// Every place the app knows: the pinned folders themselves and what was found inside them.
function allProjects() {
  const seen = new Map();
  for (const root of state.projects.roots) {
    if (root.self) seen.set(root.self.path.toLowerCase(), root.self);
    for (const p of root.projects) if (!seen.has(p.path.toLowerCase())) seen.set(p.path.toLowerCase(), p);
  }
  return [...seen.values()];
}

function findProject(dir) {
  return allProjects().find((p) => samePath(p.path, dir));
}

function findPin(dir) {
  return state.projects.roots.find((r) => samePath(r.root, dir));
}

function isRunning(dir) {
  return state.tabs.some((t) => !t.exited && !t.asleep && !t.view && samePath(t.cwd, dir));
}

function projectRow(p, { showRel = false } = {}) {
  const name = showRel && p.rel && p.rel !== p.name ? p.rel : p.name;
  return `
    <div class="proj-item ${isRunning(p.path) ? 'running' : ''}" data-path="${esc(p.path)}" title="${esc(t('launch.row.title', { path: p.path, agent: agentName() }))}">
      ${badge(p.types)}
      <span class="proj-text">
        <span class="proj-name">${esc(name)}</span>
        ${p.branch ? `<span class="proj-branch">${esc(p.branch)}</span>` : ''}
      </span>
      <span class="proj-actions">
        <button class="icon-btn" data-act="continue" title="${t('launch.continue.title', { agent: agentName() })}">${icon('history')}</button>
        <button class="icon-btn" data-act="shell" title="${t('launch.shell.title')}">${icon('terminal')}</button>
        <button class="icon-btn run" data-act="agent" title="${t('menu.startAgent', { agent: agentName() })}">${icon('play')}</button>
      </span>
    </div>`;
}

// ---------------------------------------------------------------- sidebar: one entry per pinned folder

function renderPins() {
  const el = $('#pin-list');
  const roots = state.projects.roots;
  if (!roots.length) {
    el.innerHTML = `<div class="tabs-empty">${t('sb.noPins')}</div>`;
    return;
  }
  el.innerHTML = roots.map((r) => {
    const open = launcherOpen() && samePath(state.launcherScope, r.root);
    return `
      <div class="pin-item ${open ? 'open' : ''} ${r.missing ? 'missing' : ''}" data-root="${esc(r.root)}" title="${esc(t('sb.pin.title', { path: r.root }))}">
        ${badge(r.self?.types)}
        <span class="pin-name">${esc(r.name)}</span>
        ${r.self?.branch ? `<span class="proj-branch">${esc(r.self.branch)}</span>` : ''}
        <span class="pin-count">${r.projects.length || ''}</span>
        ${icon('chevron', 'pin-chev')}
      </div>`;
  }).join('');
}

$('#pin-list').addEventListener('click', (e) => {
  const pin = e.target.closest('.pin-item');
  if (!pin) return;
  if (launcherOpen() && samePath(state.launcherScope, pin.dataset.root)) closeLauncher();
  else openLauncher(pin.dataset.root, pin);
});

$('#pin-list').addEventListener('contextmenu', (e) => {
  const pin = e.target.closest('.pin-item');
  if (pin) showMenu(e.clientX, e.clientY, folderMenu(pin.dataset.root));
});

function folderMenu(dir) {
  const items = [
    // with both agents on: every agent gets its start entry, then the ways to pick up a session
    ...enabledAgents().map((a) => ({ label: t('menu.startAgent', { agent: agentName(a) }), icon: AGENTS[a].icon, action: () => launch(dir, 'agent', a) })),
    ...enabledAgents().map((a) => ({ label: t('menu.continue', { agent: agentName(a) }), icon: 'history', action: () => launch(dir, 'continue', a) })),
    ...enabledAgents().filter((a) => AGENTS[a].resumeArg).map((a) => ({ label: t('menu.resume', { agent: agentName(a) }), icon: 'history', action: () => launch(dir, 'resume', a) })),
    { label: t('menu.openShell'), icon: 'terminal', action: () => launch(dir, 'shell') },
    'sep',
    { label: t('menu.editor'), icon: 'code', action: () => api.openEditor(dir) },
    { label: t('menu.explorer'), icon: 'folder', action: () => api.openExplorer(dir) },
    { label: t('menu.copyPath'), icon: 'copy', action: () => api.writeClipboard(dir) },
    'sep',
  ];
  if (findPin(dir)) {
    items.push({ label: t('menu.rescan'), icon: 'refresh', action: () => rescan() });
    items.push({ label: t('menu.unpin'), icon: 'trash', danger: true, action: () => unpinFolder(dir) });
  } else {
    items.push({ label: t('sb.pinFolder'), icon: 'pin', action: () => pinFolders([dir]) });
  }
  return items;
}

// ---------------------------------------------------------------- dropdown content

function scopeHead(scope) {
  const p = scope.self || { path: scope.root, name: scope.name, types: [], branch: null };
  return `
    <div class="scope-head" data-path="${esc(p.path)}">
      <div class="scope-title">
        ${badge(p.types)}
        <div class="scope-text">
          <div class="scope-name">${esc(p.name)}</div>
          <div class="scope-path">${esc(prettyPath(p.path))}${p.branch ? ' · ' + esc(p.branch) : ''}</div>
        </div>
      </div>
      <div class="scope-actions">
        <button class="scope-btn primary" data-act="agent">${icon(AGENTS[defaultAgent()].icon)}${t('launch.agentHere', { agent: agentName() })}</button>
        <button class="scope-btn" data-act="continue" title="${t('launch.continue.title', { agent: agentName() })}">${icon('history')}${t('launch.continue')}</button>
        <button class="scope-btn" data-act="shell">${icon('terminal')}Shell</button>
      </div>
    </div>`;
}

function renderProjects() {
  const el = $('#project-groups');
  const q = state.filter.trim();
  const { roots } = state.projects;
  const scope = state.launcherScope ? findPin(state.launcherScope) : null;
  const pool = scope ? [scope.self, ...scope.projects].filter(Boolean) : allProjects();

  if (q) {
    const hits = pool
      .map((p) => ({ p, m: fuzzy(q, p.rel || p.name) }))
      .filter((x) => x.m)
      .sort((a, b) => b.m.score - a.m.score);
    el.innerHTML = hits.length ? hits.map((x) => projectRow(x.p, { showRel: true })).join('') : `<div class="group-empty">${t('launch.nothing')}</div>`;
    return;
  }

  if (scope) {
    let html = scopeHead(scope);
    if (scope.missing) html += `<div class="group-missing">${t('launch.missing')}</div>`;
    else if (scope.projects.length) html += `<div class="sub-label">${t('launch.inside')}</div>` + scope.projects.map((p) => projectRow(p, { showRel: true })).join('');
    el.innerHTML = html;
    return;
  }

  // Without a search only where you worked lately, the current project first; every other project
  // is found by typing (the pinned folders in the sidebar list them too).
  const here = hereDir();
  const hereProject = here && allProjects().filter((p) => insidePath(here, p.path)).sort((a, b) => b.path.length - a.path.length)[0];
  const recentDirs = Object.entries(state.config.recent || {}).sort((a, b) => b[1] - a[1]).map(([dir]) => dir);
  const dirs = [hereProject?.path || here, ...recentDirs]
    .filter((d, i, all) => d && all.findIndex((x) => x && samePath(x, d)) === i)
    .slice(0, 5);
  const rows = dirs.map((dir) => findProject(dir) || { path: dir, name: basename(dir), types: [], branch: null });
  if (rows.length) el.innerHTML = `<div class="sub-label">${t('launch.recent')}</div>` + rows.map((p) => projectRow(p)).join('');
  else el.innerHTML = roots.length ? '' : `<div class="group-empty" style="padding:12px 10px">${t('launch.empty')}</div>`;
}

$('#project-groups').addEventListener('click', (e) => {
  const row = e.target.closest('[data-path]');
  if (!row) return;
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (!act && row.classList.contains('scope-head')) return;
  launch(row.dataset.path, act || 'agent');
});

$('#project-groups').addEventListener('contextmenu', (e) => {
  const row = e.target.closest('[data-path]');
  if (row) showMenu(e.clientX, e.clientY, folderMenu(row.dataset.path));
});

// act: agent (start), continue, resume or shell; agent: which one, the default unless chosen
function launch(dir, act, agent = defaultAgent()) {
  closeLauncher();
  if (act === 'shell') return openTab({ cwd: dir, kind: 'shell' });
  const a = AGENTS[agent];
  const agentArgs = act === 'continue' ? a.continueArg : act === 'resume' ? a.resumeArg || '' : '';
  return openTab({ cwd: dir, kind: agent, agentArgs });
}

// ---------------------------------------------------------------- the dropdown itself
// Opened from "Neue Session" (everything) or from a pinned folder (scoped to that folder).

const launcherOpen = () => !$('#launcher').classList.contains('hidden');

function openLauncher(scope = null, anchorEl = null) {
  const launcher = $('#launcher');
  state.launcherScope = scope;
  state.filter = '';
  const input = $('#project-filter');
  input.value = '';
  input.placeholder = scope ? t('launch.searchIn', { name: findPin(scope)?.name || t('launch.folder') }) : t('launch.search');
  launcher.classList.remove('hidden');
  renderProjects();
  // folders created since the last scan turn up without a manual rescan
  api.scanProjects().then((projects) => {
    if (JSON.stringify(projects) === JSON.stringify(state.projects)) return;
    state.projects = projects;
    renderPins();
    renderWelcome();
    if (launcherOpen()) renderProjects();
  });

  const btn = $('#btn-launch');
  btn.classList.toggle('open', !scope);
  if (scope && anchorEl) {
    // next to the sidebar, level with the pinned folder
    const side = $('#sidebar').getBoundingClientRect();
    const r = anchorEl.getBoundingClientRect();
    const h = launcher.offsetHeight;
    launcher.style.left = side.right + 6 + 'px';
    launcher.style.top = Math.max(8, Math.min(r.top - 6, window.innerHeight - h - 8)) + 'px';
  } else {
    const anchor = btn.offsetParent ? btn : $('#btn-toggle-sidebar');
    const r = anchor.getBoundingClientRect();
    launcher.style.left = Math.max(8, r.left) + 'px';
    launcher.style.top = r.bottom + 6 + 'px';
  }
  renderPins();
  input.focus();
}

function closeLauncher() {
  if (!launcherOpen()) return;
  $('#launcher').classList.add('hidden');
  $('#btn-launch').classList.remove('open');
  state.launcherScope = null;
  renderPins();
  activeTab()?.term?.focus();
}

const toggleLauncher = () => (launcherOpen() && !state.launcherScope ? closeLauncher() : openLauncher());

$('#project-filter').addEventListener('input', (e) => { state.filter = e.target.value; renderProjects(); });
$('#project-filter').addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (e.target.value) { e.target.value = ''; state.filter = ''; renderProjects(); } else closeLauncher();
    e.stopPropagation();
  }
  if (e.key === 'Enter') {
    const first = $('#project-groups [data-path]');
    if (first) launch(first.dataset.path, e.altKey ? 'continue' : e.shiftKey ? 'shell' : 'agent');
  }
});
document.addEventListener('mousedown', (e) => {
  if (launcherOpen() && !e.target.closest('#launcher, #btn-launch, .pin-item, #ctxmenu')) closeLauncher();
});

// ---------------------------------------------------------------- pin management

async function rescan() {
  state.projects = await api.scanProjects();
  renderPins();
  if (launcherOpen()) renderProjects();
  renderWelcome();
}

async function pinFolders(dirs) {
  if (!dirs) dirs = await api.pickFolders();
  if (!dirs.length) return;
  const roots = [...state.config.roots];
  for (const d of dirs) if (!roots.some((r) => samePath(r, d))) roots.push(d);
  await setConfig({ roots });
  await rescan();
  renderRootsList();
}

async function unpinFolder(dir) {
  await setConfig({ roots: state.config.roots.filter((r) => !samePath(r, dir)) });
  await rescan();
  renderRootsList();
}

// ================================================================ top bar & welcome

function updateTopbar() {
  const tab = activeTab();
  const hasTab = !!tab;
  $('#location').classList.toggle('hidden', !hasTab);
  document.querySelectorAll('.top-actions .icon-btn').forEach((b) => { b.disabled = !hasTab; b.style.opacity = hasTab ? '' : '0.35'; });
  $('#repo-tools').classList.toggle('hidden', !tab?.git?.branch);
  // a view does not offer to open itself
  $('#btn-git-view').classList.toggle('hidden', tab?.view === 'git');
  $('#btn-wt-view').classList.toggle('hidden', tab?.view === 'worktrees');
  const pr = tab?.git?.branch ? tab.pr : null;
  $('#pr-chip').classList.toggle('hidden', !pr);
  if (pr) {
    const st = pr.state === 'open' && pr.draft ? 'draft' : pr.state;
    $('#pr-chip').className = `chip-f pr-${st}`;
    $('#pr-num').textContent = `#${pr.number}`;
    $('#pr-chip').title = t('pr.title', { n: pr.number, state: t('pr.' + st), title: pr.title, host: pr.host });
  }
  if (!tab) { $('#git-pill').classList.add('hidden'); $('#git-diff').classList.add('hidden'); return; }

  $('#loc-kind').innerHTML = icon(kindIcon(tab.kind));
  $('#loc-kind').className = isAgent(tab.kind) ? tab.kind : '';
  const parts = prettyPath(tab.cwd).split(/[\\/]/).filter(Boolean);
  $('#loc-path').innerHTML = `<span dir="ltr">${parts.map((p, i) =>
    `<span class="seg ${i === parts.length - 1 ? 'last' : ''}">${esc(p)}</span>`).join('<span class="sep">/</span>')}</span>`;
  $('#location').title = `${tab.cwd}\n${t('top.explorer')}`;

  // the Git view shows branch and changes itself, larger
  const g = tab.view === 'git' ? null : tab.git;
  $('#git-pill').classList.toggle('hidden', !g?.branch);
  $('#git-diff').classList.toggle('hidden', !g?.changed);
  if (g?.changed) {
    $('#diff-files').textContent = g.changed;
    $('#diff-add').textContent = `+${g.added}`;
    $('#diff-del').textContent = `−${g.deleted}`;
    $('#git-diff').title = t('git.diff', { n: g.changed, a: g.added, d: g.deleted });
  }
  if (g?.branch) {
    $('#git-branch').textContent = g.branch;
    $('#git-pill').title = t('git.branch', { branch: g.branch }) + (g.changed ? t('git.changed', { n: g.changed }) : t('git.clean'))
      + (g.ahead ? t('git.ahead', { n: g.ahead }) : '') + (g.behind ? t('git.behind', { n: g.behind }) : '');
  }
}

function renderWelcome() {
  const recent = Object.entries(state.config.recent || {}).sort((a, b) => b[1] - a[1]).map(([d]) => d);
  const projects = allProjects();
  let cards = recent.map((d) => findProject(d) || { path: d, name: basename(d), types: [], branch: null });
  if (cards.length < 6) {
    for (const p of projects) if (cards.length < 6 && !cards.some((c) => samePath(c.path, p.path))) cards.push(p);
  }
  cards = cards.slice(0, 6);
  $('#welcome-recent').innerHTML = cards.map((p) => `
    <div class="recent-card" data-path="${esc(p.path)}">
      <div class="rc-name">${badge(p.types)}<span>${esc(p.name)}</span></div>
      <div class="rc-path"><span dir="ltr">${esc(prettyPath(p.path))}${p.branch ? ' · ' + esc(p.branch) : ''}</span></div>
    </div>`).join('');
  $('#welcome-empty').classList.toggle('hidden', cards.length > 0);
}

$('#welcome-recent').addEventListener('click', (e) => {
  const card = e.target.closest('.recent-card');
  if (card) launch(card.dataset.path, 'agent');
});

// ================================================================ command palette

function fuzzy(query, text) {
  const q = query.toLowerCase().replace(/\s+/g, '');
  const s = text.toLowerCase();
  let qi = 0;
  let score = 0;
  let last = -2;
  const idx = [];
  for (let i = 0; i < s.length && qi < q.length; i++) {
    if (s[i] !== q[qi]) continue;
    score += i === last + 1 ? 3 : 1;
    if (i === 0 || /[\s\-_/\\.]/.test(s[i - 1])) score += 2;
    idx.push(i);
    last = i;
    qi++;
  }
  return qi === q.length ? { score: score - s.length * 0.01, idx } : null;
}

function highlight(text, idx) {
  if (!idx) return esc(text);
  const set = new Set(idx);
  return [...text].map((c, i) => (set.has(i) ? `<mark>${esc(c)}</mark>` : esc(c))).join('');
}

let paletteItems = [];
let paletteSel = 0;

function paletteSource() {
  const items = [];
  for (const tab of state.tabs) {
    items.push({
      kind: 'session', title: tabLabel(tab), sub: prettyPath(tab.cwd), icon: kindIcon(tab.kind),
      run: () => activateTab(tab.id),
    });
  }
  const recentMap = state.config.recent || {};
  const projects = allProjects().sort((a, b) => (recentMap[b.path] || 0) - (recentMap[a.path] || 0));
  for (const p of projects) {
    items.push({
      kind: 'project', title: p.rel || p.name, sub: prettyPath(p.path) + (p.branch ? ` · ${p.branch}` : ''), icon: 'folder',
      dir: p.path, run: (mod) => launch(p.path, mod),
    });
  }
  const cmds = [
    [t('pal.cmd.shellHome'), 'terminal', () => openTab({ cwd: state.appInfo.home, kind: 'shell' })],
    [t('pal.cmd.pin'), 'pin', () => pinFolders()],
    [t('pal.cmd.rescan'), 'refresh', rescan],
    [t('pal.cmd.settings'), 'settings', openSettings],
    [t('pal.cmd.sidebar'), 'sidebar', toggleSidebar],
  ];
  for (const [title, ic, run] of cmds) items.push({ kind: 'command', title, icon: ic, run });
  for (const th of THEMES) items.push({ kind: 'theme', title: t('pal.theme', { name: themeName(th) }), icon: 'palette', run: () => selectTheme(th.id) });
  for (const b of BACKGROUNDS) items.push({ kind: 'background', title: t('pal.background', { name: t('bg.' + b.id) }), icon: 'palette', run: () => selectBackground(b.id) });
  return items;
}

function openPalette() {
  $('#palette').classList.remove('hidden');
  const input = $('#palette-input');
  input.value = '';
  renderPalette();
  input.focus();
}

function closePalette() {
  $('#palette').classList.add('hidden');
  activeTab()?.term?.focus();
}

function renderPalette() {
  const q = $('#palette-input').value.trim();
  const source = paletteSource();
  if (q) {
    paletteItems = source
      .map((it) => ({ ...it, m: fuzzy(q, it.title) }))
      .filter((it) => it.m)
      .sort((a, b) => b.m.score - a.m.score)
      .slice(0, 60);
  } else {
    paletteItems = source.filter((it) => it.kind !== 'theme' && it.kind !== 'background').slice(0, 40);
  }
  paletteSel = 0;
  drawPalette();
}

function drawPalette() {
  $('#palette-list').innerHTML = paletteItems.map((it, i) => `
    <li class="pal-item ${i === paletteSel ? 'sel' : ''}" data-i="${i}">
      <span class="pal-icon">${icon(it.icon)}</span>
      <span class="pal-title">${highlight(it.title, it.m?.idx)}</span>
      <span class="pal-sub">${esc(it.sub || '')}</span>
      <span class="pal-tag">${esc(t('pal.kind.' + it.kind))}</span>
    </li>`).join('') || `<li class="pal-item"><span class="pal-sub">${t('pal.none')}</span></li>`;
  $('#palette-list .sel')?.scrollIntoView({ block: 'nearest' });
}

function runPaletteItem(i, mod) {
  const it = paletteItems[i];
  if (!it) return;
  closePalette();
  it.run(mod);
}

$('#palette-input').addEventListener('input', renderPalette);
$('#palette-input').addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { e.preventDefault(); closePalette(); }
  else if (e.key === 'ArrowDown') { e.preventDefault(); paletteSel = Math.min(paletteItems.length - 1, paletteSel + 1); drawPalette(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); paletteSel = Math.max(0, paletteSel - 1); drawPalette(); }
  else if (e.key === 'Enter') {
    e.preventDefault();
    runPaletteItem(paletteSel, e.altKey ? 'continue' : e.shiftKey ? 'shell' : 'agent');
  }
  e.stopPropagation();
});
$('#palette-list').addEventListener('click', (e) => {
  const li = e.target.closest('[data-i]');
  if (li) runPaletteItem(Number(li.dataset.i), 'agent');
});
$('#palette').addEventListener('mousedown', (e) => { if (e.target.id === 'palette') closePalette(); });

// ================================================================ agents

// Everything that names the agents outside the sessions: the buttons in the top bar, the switch in
// the launcher (only with both on), the welcome hints and the palette footer.
function renderAgentUI() {
  const on = enabledAgents();
  const def = defaultAgent();
  $('#here-agents').innerHTML = on.map((a) => `<button class="icon-btn" data-agent="${a}"
    title="${esc(t('top.agentHere', { agent: agentName(a) }) + (a === def ? ` (${t('key.ctrlShiftN')})` : ''))}">${icon(AGENTS[a].icon)}</button>`).join('');
  const sw = $('#agent-switch');
  sw.classList.toggle('hidden', on.length < 2);
  sw.innerHTML = on.length < 2 ? '' : on.map((a) => `<button class="${a === def ? 'on' : ''}" data-agent="${a}"
    title="${esc(t('launch.agentSwitch', { agent: AGENTS[a].full }))}" aria-pressed="${a === def}">${icon(AGENTS[a].icon)}</button>`).join('');
  $('#welcome-lead').textContent = t('welcome.lead', { agent: agentName(def) });
  $('#welcome-k-agent').textContent = t('welcome.k.agent', { agent: agentName(def) });
  $('#pal-k-agent').textContent = t('pal.k.agent', { agent: agentName(def) });
}

function renderAgentSettings() {
  const on = enabledAgents();
  const def = defaultAgent();
  const c = state.config;
  $('#agent-cards').innerHTML = Object.values(AGENTS).map((a) => {
    const active = on.includes(a.id);
    const locked = active && on.length === 1;
    return `<button class="agent-card ${a.id} ${active ? 'on' : ''}" data-agent="${a.id}" aria-pressed="${active}"
      ${locked ? `title="${esc(t('set.agent.last'))}"` : ''}>
      <span class="tab-avatar">${icon(a.icon)}</span>
      <span class="agent-card-name">${a.full}</span>
      <span class="agent-check">${active ? icon('check') : ''}</span>
    </button>`;
  }).join('');
  $('#row-default-agent').classList.toggle('hidden', on.length < 2);
  $('#set-default-agent').innerHTML = on.map((a) => `<option value="${a}" ${a === def ? 'selected' : ''}>${AGENTS[a].full}</option>`).join('');
  $('#agent-settings').innerHTML = on.map((a) => `
    <h3>${AGENTS[a].full}</h3>
    <label class="row"><span>${esc(t('set.cmd'))}</span><input type="text" data-agent-cmd="${a}" value="${esc(c[a + 'Command'] || AGENTS[a].command)}" spellcheck="false"></label>
    <label class="row"><span>${esc(t('set.args'))}</span><input type="text" data-agent-args="${a}" value="${esc(c[a + 'Args'] || '')}" placeholder="${esc(t('set.args.ph'))}" spellcheck="false"></label>
    ${a === 'opencode' ? `<label class="row"><span><span>${esc(t('set.ocTheme'))}</span><span class="row-desc">${esc(t('set.ocTheme.desc'))}</span></span><input type="checkbox" id="set-oc-theme" ${c.opencodeTernTheme !== false ? 'checked' : ''}></label>` : ''}`).join('');
  $('#agent-tips').innerHTML = on.filter((a) => a !== 'opencode' || c.opencodeTernTheme === false)
    .map((a) => `<p class="muted small set-intro">${t('set.tip.' + a)}</p>`).join('');
}

// After switching agents on/off or changing the default: redraw everything that names them.
function agentsChanged() {
  renderAgentUI();
  renderAgentSettings();
  renderProjects();
  renderThemeGrid();
}

// ================================================================ settings

// Own themes come from JSON files (see main.js); they follow the built-in ones and update live.
const BUILTIN_THEMES = THEMES.slice();
let brokenThemes = [];
function setCustomThemes(list) {
  const ok = list.filter((t) => !t.error).map((t) => ({ ...t, selection: t.selection || mix(t.bg, t.fg, 0.22) }));
  brokenThemes = list.filter((t) => t.error);
  window.THEMES = BUILTIN_THEMES.concat(ok);
}
api.onThemesChanged((list) => {
  setCustomThemes(list);
  applyTheme();
  renderThemeGrid();
  renderBgOptions();
});

function renderThemeGrid() {
  const agent = AGENTS[defaultAgent()];
  $('#theme-own-hint').textContent = t('set.themes.hint', { agent: agent.name });
  $('#btn-theme-agent').innerHTML = `${icon(kindIcon(defaultAgent()))}<span>${esc(t('set.themes.create', { agent: agent.name }))}</span>`;
  $('#theme-grid').innerHTML = THEMES.map((t) => `
    <div class="theme-card ${t.id === state.config.theme ? 'selected' : ''}" data-theme="${t.id}" style="background:${t.bg};color:${t.fg}">
      <div class="tc-prompt"><span style="color:${t.ansi[2]}">~/projekt</span> <span style="color:${t.ansi[5]}">main</span> <span style="color:${t.accent}">❯</span> ${AGENTS[defaultAgent()].command}</div>
      <div class="tc-swatches">${t.ansi.slice(1, 7).map((c) => `<span style="background:${c}"></span>`).join('')}</div>
      <div class="tc-name">${esc(themeName(t))}${t.custom ? `<span class="tc-own">${esc(window.t('set.themes.own'))}</span>` : ''}</div>
    </div>`).join('') + brokenThemes.map((b) => `
    <div class="theme-card broken" title="${esc(window.t('set.themes.brokenHint'))}">
      <div class="tc-name">${esc(b.file)}</div><div class="tc-broken">${esc(window.t('set.themes.broken'))}</div>
    </div>`).join('');
}

function selectTheme(id) {
  setConfig({ theme: id });
  applyTheme();
  renderThemeGrid();
  renderBgOptions();
  renderProjects();
  renderWelcome();
}

function renderRootsList() {
  const roots = state.config.roots;
  const el = $('#roots-list');
  el.innerHTML = roots.map((r, i) => `
    <div class="root-row"><span class="label" title="${esc(r)}">${esc(r)}</span>
    <button class="icon-btn" data-remove="${i}" title="${t('set.unpin')}">${icon('trash')}</button></div>`).join('')
    + `<div style="display:flex;gap:6px;margin-top:8px">
        <button class="ghost-btn" data-add="1">${icon('pin')}${t('sb.pinFolder')}</button></div>`;
  el.onclick = (e) => {
    const rm = e.target.closest('[data-remove]');
    if (rm) unpinFolder(roots[Number(rm.dataset.remove)]);
    if (e.target.closest('[data-add]')) pinFolders();
  };
}

// ---------------------------------------------------------------- settings tabs
let settingsTab = 'general'; // the last one shown, for the next time settings open

function showSettingsTab(id) {
  settingsTab = id;
  for (const b of document.querySelectorAll('.set-tab')) {
    const on = b.dataset.tab === id;
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
  }
  for (const p of document.querySelectorAll('.set-panel')) p.hidden = p.dataset.panel !== id;
  $('#set-panel-title').textContent = $(`#set-tab-${id} > span:last-child`).textContent;
  $('.settings-body').scrollTop = 0;
}

// ---------------------------------------------------------------- session folders (settings)
const FOLDER_KINDS = () => [
  ...Object.values(AGENTS).map((a) => ({ id: a.id, label: a.full })),
  { id: 'shell', label: t('set.fr.shell') },
  { id: 'git', label: t('gv.title') },
  { id: 'worktrees', label: t('gv.wtTitle') },
];

function renderFolderRules() {
  const rules = folderRules();
  const projects = allProjects().slice().sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  const projectOptions = (rule) => {
    const list = rule.project && !projects.some((p) => samePath(p.path, rule.project))
      ? [...projects, { path: rule.project, name: prettyPath(rule.project) }] : projects; // no longer among the pinned ones
    return `<option value="">${esc(t('set.fr.allProjects'))}</option>`
      + list.map((p) => `<option value="${esc(p.path)}" title="${esc(p.path)}" ${samePath(p.path, rule.project) ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
  };
  $('#folder-rules').innerHTML = `
    <p class="muted small set-intro">${esc(t('set.fr.hint'))}</p>
    ${rules.length ? rules.map((r) => `
      <div class="fr-item" data-rule="${esc(r.id)}">
        <div class="fr-line">
          <input type="text" class="fr-name" value="${esc(r.name)}" spellcheck="false" aria-label="${esc(t('set.fr.name'))}">
          <select class="fr-project" aria-label="${esc(t('set.fr.project'))}">${projectOptions(r)}</select>
          <button class="icon-btn fr-pin" data-act="pin" aria-pressed="${!!r.pinned}" title="${esc(t('menu.pinBottom'))}">${icon('to-bottom')}</button>
          <button class="icon-btn fr-del" data-act="remove" title="${esc(t('set.fr.remove'))}">${icon('trash')}</button>
        </div>
        <div class="fr-kinds" role="group" aria-label="${esc(t('set.fr.kinds'))}">
          ${FOLDER_KINDS().map((k) => `<button class="chip fr-kind" data-kind="${k.id}" aria-pressed="${r.kinds.includes(k.id)}">${icon(kindIcon(k.id))}<span>${esc(k.label)}</span></button>`).join('')}
        </div>
        ${r.kinds.length ? '' : `<p class="muted small fr-standing">${esc(t('set.fr.standing'))}</p>`}
      </div>`).join('') : `<p class="muted small fr-empty">${esc(t('set.fr.empty'))}</p>`}
    <button class="ghost-btn fr-add" data-act="add">${icon('plus')}<span>${esc(t('set.fr.add'))}</span></button>`;
}

function changeRules(rules) {
  setConfig({ sessionFolders: rules });
  applyFolderRules();
  renderFolderRules();
}

function bindFolderRules() {
  const el = $('#folder-rules');
  const ruleOf = (e) => e.target.closest('[data-rule]')?.dataset.rule;
  el.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    const kind = e.target.closest('[data-kind]')?.dataset.kind;
    const id = ruleOf(e);
    const rules = folderRules();
    if (act === 'add') {
      const rule = { id: crypto.randomUUID(), name: t('tab.newFolder'), kinds: [], project: null, pinned: false };
      changeRules([...rules, rule]);
      const input = el.querySelector(`[data-rule="${rule.id}"] .fr-name`);
      input.focus();
      input.select();
    } else if (act === 'remove') {
      const rule = rules.find((r) => r.id === id);
      gvDialog({
        title: t('set.fr.delTitle', { name: rule.name }),
        body: esc(t('set.fr.delBody')),
        buttons: [{ label: t('set.fr.delOk'), kind: 'danger primary', value: true }, { label: t('gv.cancel'), value: null }],
      }).then((ok) => {
        if (ok) changeRules(folderRules().filter((r) => r.id !== id));
        else el.querySelector(`[data-rule="${id}"] .fr-del`)?.focus();
      });
    } else if (act === 'pin') {
      changeRules(rules.map((r) => (r.id === id ? { ...r, pinned: !r.pinned } : r)));
    } else if (kind) {
      changeRules(rules.map((r) => (r.id === id
        ? { ...r, kinds: r.kinds.includes(kind) ? r.kinds.filter((k) => k !== kind) : [...r.kinds, kind] } : r)));
      el.querySelector(`[data-rule="${id}"] [data-kind="${kind}"]`)?.focus(); // the list was drawn anew
    }
  });
  el.addEventListener('change', (e) => {
    const id = ruleOf(e);
    if (!id) return;
    if (e.target.matches('.fr-name')) {
      const name = e.target.value.trim() || t('tab.newFolder');
      setConfig({ sessionFolders: folderRules().map((r) => (r.id === id ? { ...r, name } : r)) });
      applyFolderRules(); // the folder in the sidebar takes the name; the field keeps its focus
    }
    if (e.target.matches('.fr-project')) {
      changeRules(folderRules().map((r) => (r.id === id ? { ...r, project: e.target.value || null } : r)));
    }
  });
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('.fr-name')) e.target.blur(); });
}

// The editors Tern can open folders in (main.js finds each program); the own command comes last.
const EDITORS = [['vscode', 'Visual Studio Code'], ['vs', 'Visual Studio'], ['webstorm', 'WebStorm']];
function renderEditorPick() {
  const pick = $('#set-editor-pick');
  $('#set-editor').hidden = state.config.editor !== 'custom';
  pick.innerHTML = EDITORS.map(([id, name]) => `<option value="${id}">${name}</option>`).join('')
    + `<option value="custom">${esc(t('set.editor.custom'))}</option>`;
  pick.value = state.config.editor;
}

function openSettings(tab) {
  const c = state.config;
  $('#set-language').value = window.LANG;
  renderThemeGrid();
  renderBgOptions();
  renderRootsList();
  $('#set-opacity').value = c.opacity;
  $('#out-opacity').textContent = Math.round(c.opacity * 100) + '%';
  $('#set-material').value = c.material;
  renderFontPick(c.fontFamily);
  $('#set-font-size').value = c.fontSize;
  $('#set-view-font-size').value = c.viewFontSize;
  $('#set-cursor').value = c.cursorStyle;
  $('#set-shell').value = c.shell;
  renderAgentSettings();
  $('#set-editor').value = c.editorCommand;
  renderEditorPick();
  $('#set-depth').value = c.scanDepth;
  $('#set-all-subfolders').checked = c.listAllSubfolders;
  $('#set-pretty-prompt').checked = c.prettyPrompt;
  refreshResets();
  $('#set-auto-fetch').checked = c.autoFetch;
  $('#set-notifications').value = c.notifications;
  $('#set-active-status').checked = c.activeTabStatus !== false;
  $('#set-done-seen-mark').checked = c.doneSeenMark !== false;
  $('#set-status-pulse').checked = c.statusPulse !== false;
  renderFolderRules();
  showSettingsTab(typeof tab === 'string' ? tab : settingsTab); // a click handler passes its event
  $('#settings').classList.remove('hidden');
  $(`#set-tab-${settingsTab}`).focus();
}

// Fonts measured against Warp at the same size: the same rows and cells (Hack 19/10 px, both others 19/9 px at 16 px).
// Cascadia Mono and Consolas come with Windows; Hack is bundled.
const FONTS = ['Hack', 'Cascadia Mono', 'Consolas'];

// the measured fonts, the current one if it is a font of the user's own, and "Other font …"
function renderFontPick(current) {
  const list = FONTS.includes(current) ? FONTS : [...FONTS, current];
  const pick = $('#set-font-pick');
  pick.innerHTML = list.map((f) => `<option value="${esc(f)}">${esc(f === state.defaults?.fontFamily ? t('set.font.default', { font: f }) : f)}</option>`).join('')
    + `<option value="">${esc(t('set.font.other'))}</option>`;
  pick.value = current;
}

function closeSettings() {
  $('#settings').classList.add('hidden');
  activeTab()?.term?.focus();
}

// Switches the whole UI language at once; nothing needs a restart.
function setLanguage(lang) {
  window.LANG = lang === 'en' ? 'en' : 'de';
  setConfig({ language: window.LANG });
  applyI18n();
  renderAgentUI();
  renderUpdateChip();
  if (!$('#settings').classList.contains('hidden')) renderAgentSettings();
  renderTabs();
  renderPins();
  renderProjects();
  renderWelcome();
  updateTopbar();
  renderThemeGrid();
  renderBgOptions();
  renderRootsList();
  renderFontPick(state.config.fontFamily);
  renderEditorPick();
  renderFolderRules();
  showSettingsTab(settingsTab);
  $('#project-filter').placeholder = state.launcherScope
    ? t('launch.searchIn', { name: findPin(state.launcherScope)?.name || t('launch.folder') }) : t('launch.search');
}

function bindSettings() {
  const nav = $('.settings-nav');
  nav.addEventListener('click', (e) => { const b = e.target.closest('.set-tab'); if (b) showSettingsTab(b.dataset.tab); });
  // arrow keys move between the tabs, as in a tab list of Windows
  nav.addEventListener('keydown', (e) => {
    const tabs = [...nav.querySelectorAll('.set-tab')];
    const i = tabs.findIndex((b) => b.dataset.tab === settingsTab);
    const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = tabs[(to + tabs.length) % tabs.length];
    showSettingsTab(next.dataset.tab);
    next.focus();
  });
  bindFolderRules();
  $('#set-language').addEventListener('change', (e) => setLanguage(e.target.value));
  $('#btn-theme-folder').addEventListener('click', () => api.openThemes());
  $('#btn-theme-agent').addEventListener('click', async () => {
    closeSettings();
    launch(await api.themesDir(), 'agent');
  });
  $('#theme-grid').addEventListener('click', (e) => {
    const card = e.target.closest('[data-theme]');
    if (card) selectTheme(card.dataset.theme);
  });
  $('#set-opacity').addEventListener('input', (e) => {
    const opacity = Number(e.target.value);
    $('#out-opacity').textContent = Math.round(opacity * 100) + '%';
    state.config.opacity = opacity;
    applyTheme();
  });
  $('#set-opacity').addEventListener('change', (e) => setConfig({ opacity: Number(e.target.value) }));
  $('#bg-options').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-bg]');
    if (chip) selectBackground(chip.dataset.bg);
  });
  $('#btn-pick-image').addEventListener('click', async (e) => {
    e.preventDefault();
    const file = await api.pickImage();
    if (!file) return;
    await setConfig({ bgImage: file, background: 'image' });
    applyBackground();
    renderBgOptions();
  });
  for (const [id, key, unit, scale] of [['#set-bg-dim', 'bgImageDim', '%', 100], ['#set-bg-blur', 'bgImageBlur', 'px', 1]]) {
    $(id).addEventListener('input', (e) => {
      state.config[key] = Number(e.target.value);
      $(id.replace('set-', 'out-')).textContent = Math.round(state.config[key] * scale) + unit;
      applyBackground();
    });
    $(id).addEventListener('change', (e) => setConfig({ [key]: Number(e.target.value) }));
  }
  $('#set-material').addEventListener('change', (e) => setConfig({ material: e.target.value }));
  const applyTermOption = (key, value) => {
    for (const tab of state.tabs) if (tab.term) { tab.term.options[key] = value; scheduleFit(tab); }
  };
  const applyFont = (name) => {
    const fontFamily = name.trim() || 'Hack';
    setConfig({ fontFamily });
    applyTermOption('fontFamily', termOptions().fontFamily);
    applyGrid();
    applyTheme();
    renderFontPick(fontFamily);
  };
  $('#set-font-pick').addEventListener('change', (e) => {
    if (e.target.value) return applyFont(e.target.value);
    const input = $('#set-font');
    input.value = '';
    e.target.classList.add('hidden');
    input.classList.remove('hidden');
    input.focus();
  });
  $('#set-font').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.target.value = ''; e.stopPropagation(); }
    if (e.key === 'Enter' || e.key === 'Escape') e.target.blur();
  });
  $('#set-font').addEventListener('blur', (e) => {
    e.target.classList.add('hidden');
    $('#set-font-pick').classList.remove('hidden');
    if (e.target.value.trim()) applyFont(e.target.value);
    else renderFontPick(state.config.fontFamily);
  });
  $('#set-font-size').addEventListener('change', (e) => {
    e.target.value = clampSize(Number(e.target.value));
    setFontSize(Number(e.target.value));
  });
  $('#set-view-font-size').addEventListener('change', (e) => {
    e.target.value = clampSize(Number(e.target.value));
    setViewFontSize(Number(e.target.value));
  });
  $('#set-cursor').addEventListener('change', (e) => { setConfig({ cursorStyle: e.target.value }); applyTermOption('cursorStyle', e.target.value); });
  $('#set-shell').addEventListener('change', (e) => setConfig({ shell: e.target.value }));
  // A tab's reset asks first; the rows' own handlers then apply each default, as if the user had set it.
  const confirmReset = async (tab) => {
    const ok = await gvDialog({
      title: t('set.reset.title', { tab: $(`#set-tab-${tab}`).textContent.trim() }),
      body: esc(t(`set.reset.${tab}`)),
      buttons: [{ label: t('set.reset.ok'), kind: 'danger primary', value: true }, { label: t('gv.cancel'), value: null }],
    });
    $(ok ? `#set-tab-${tab}` : `#set-reset-${tab}`).focus(); // after a reset the button turns off under the pointer
    return ok;
  };
  const setControl = (sel, prop, value) => {
    const el = $(sel);
    el[prop] = value;
    el.dispatchEvent(new Event('input'));
    el.dispatchEvent(new Event('change'));
  };
  $('#set-reset-terminal').addEventListener('click', async () => {
    if (!await confirmReset('terminal')) return;
    const d = state.defaults;
    applyFont(d.fontFamily);
    setControl('#set-font-size', 'value', d.fontSize);
    setControl('#set-view-font-size', 'value', d.viewFontSize);
    setControl('#set-cursor', 'value', d.cursorStyle);
    setControl('#set-shell', 'value', d.shell);
    setControl('#set-pretty-prompt', 'checked', d.prettyPrompt);
  });
  $('#set-reset-appearance').addEventListener('click', async () => {
    if (!await confirmReset('appearance')) return;
    const d = state.defaults;
    selectTheme(d.theme);
    setControl('#set-opacity', 'value', d.opacity);
    setControl('#set-material', 'value', d.material);
    setControl('#set-bg-dim', 'value', d.bgImageDim);
    setControl('#set-bg-blur', 'value', d.bgImageBlur);
    selectBackground(d.background);
  });
  $('#agent-cards').addEventListener('click', (e) => {
    const card = e.target.closest('[data-agent]');
    if (!card) return;
    const id = card.dataset.agent;
    const on = enabledAgents();
    if (on.includes(id) && on.length === 1) return; // the last one stays on
    setConfig({ agents: on.includes(id) ? on.filter((a) => a !== id) : [...on, id] });
    agentsChanged();
  });
  $('#set-default-agent').addEventListener('change', (e) => { setConfig({ defaultAgent: e.target.value }); agentsChanged(); });
  $('#agent-settings').addEventListener('change', (e) => {
    const { agentCmd, agentArgs } = e.target.dataset;
    if (agentCmd) setConfig({ [agentCmd + 'Command']: e.target.value.trim() || AGENTS[agentCmd].command });
    if (agentArgs) setConfig({ [agentArgs + 'Args']: e.target.value.trim() });
    if (e.target.id === 'set-oc-theme') { setConfig({ opencodeTernTheme: e.target.checked }); renderAgentSettings(); }
  });
  $('#set-editor').addEventListener('change', (e) => setConfig({ editorCommand: e.target.value.trim() || 'code' }));
  $('#set-editor-pick').addEventListener('change', (e) => {
    setConfig({ editor: e.target.value });
    $('#set-editor').hidden = e.target.value !== 'custom';
    if (e.target.value === 'custom') $('#set-editor').focus();
  });
  $('#set-depth').addEventListener('change', async (e) => {
    await setConfig({ scanDepth: Math.min(5, Math.max(1, Number(e.target.value) || 2)) });
    rescan();
  });
  $('#set-pretty-prompt').addEventListener('change', (e) => setConfig({ prettyPrompt: e.target.checked }));
  $('#set-auto-fetch').addEventListener('change', (e) => setConfig({ autoFetch: e.target.checked }));
  $('#set-notifications').addEventListener('change', (e) => setConfig({ notifications: e.target.value }));
  $('#set-active-status').addEventListener('change', (e) => { setConfig({ activeTabStatus: e.target.checked }); renderTabs(); });
  $('#set-done-seen-mark').addEventListener('change', (e) => { setConfig({ doneSeenMark: e.target.checked }); renderTabs(); });
  $('#set-status-pulse').addEventListener('change', (e) => {
    setConfig({ statusPulse: e.target.checked });
    document.body.classList.toggle('no-pulse', !e.target.checked);
  });
  $('#set-all-subfolders').addEventListener('change', async (e) => {
    await setConfig({ listAllSubfolders: e.target.checked });
    rescan();
  });
  $('#btn-close-settings').addEventListener('click', closeSettings);
  $('#settings').addEventListener('mousedown', (e) => { if (e.target.id === 'settings') closeSettings(); });
}

// ================================================================ context menu

function showMenu(x, y, items) {
  const menu = $('#ctxmenu');
  menu.innerHTML = items.map((it, i) => (it === 'sep' ? '<div class="ctx-sep"></div>'
    : it.type === 'colors' ? colorRow(it, i)
      : `<div class="ctx-item ${it.danger ? 'danger' : ''} ${it.cls || ''}" data-i="${i}">${it.iconHtml || icon(it.icon)}<span>${esc(it.label)}</span></div>`)).join('');
  menu.classList.remove('hidden');
  const { innerWidth: w, innerHeight: h } = window;
  const r = menu.getBoundingClientRect();
  menu.style.left = Math.min(x, w - r.width - 8) + 'px';
  menu.style.top = Math.min(y, h - r.height - 8) + 'px';
  menu.onclick = (e) => {
    const sw = e.target.closest('[data-color]');
    if (sw) { hideMenu(); items[Number(sw.dataset.row)].pick(sw.dataset.color || null); return; }
    const el = e.target.closest('[data-i]');
    if (!el) return;
    hideMenu();
    items[Number(el.dataset.i)].action();
  };
}

// a row of color dots; the first one (struck through) removes the color
function colorRow(it, i) {
  const dots = [{ id: '' }, ...TAB_COLORS].map((c) => {
    const col = c.id ? tabColor(c.id) : '';
    const sel = (it.value || '') === c.id;
    return `<button class="ctx-dot ${c.id ? '' : 'none'} ${sel ? 'selected' : ''}" data-row="${i}" data-color="${c.id}" title="${t('color.' + (c.id || 'none'))}" aria-label="${t('color.' + (c.id || 'none'))}" ${col ? `style="--dc:${col}"` : ''}></button>`;
  }).join('');
  return `<div class="ctx-colors">${dots}</div>`;
}

function hideMenu() { $('#ctxmenu').classList.add('hidden'); }
document.addEventListener('mousedown', (e) => { if (!e.target.closest('#ctxmenu')) hideMenu(); });
window.addEventListener('blur', hideMenu);

// ================================================================ sidebar resize

function bindResizer() {
  const handle = $('#sidebar-resizer');
  handle.addEventListener('mousedown', (e) => {
    e.preventDefault();
    handle.classList.add('active');
    const move = (ev) => {
      const w = Math.min(520, Math.max(210, ev.clientX));
      state.config.sidebarWidth = w;
      document.documentElement.style.setProperty('--sidebar-w', w + 'px');
    };
    const up = () => {
      handle.classList.remove('active');
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      setConfig({ sidebarWidth: state.config.sidebarWidth });
      const tab = activeTab();
      if (tab) scheduleFit(tab);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  });
}

// ================================================================ init

async function init() {
  let customThemes;
  [state.config, state.defaults, state.appInfo, customThemes] = await Promise.all([api.getConfig(), api.getDefaults(), api.appInfo(), api.listThemes()]);
  setCustomThemes(customThemes);
  await Promise.all(['400', '700'].map((w) => document.fonts.load(`${w} 16px Hack`).catch(() => {})));
  window.LANG = state.config.language === 'en' ? 'en' : 'de';
  applyI18n();
  hydrateIcons();
  applyTheme();
  bindSettings();
  watchScale();
  bindResizer();

  $('#btn-new-shell').addEventListener('click', () => openTab({ cwd: hereDir() || state.appInfo.home, kind: 'shell' }));
  $('#btn-add-pin').addEventListener('click', () => pinFolders());
  $('#btn-welcome-add-root').addEventListener('click', () => pinFolders());
  $('#btn-settings').addEventListener('click', openSettings);
  $('#btn-launch').addEventListener('click', toggleLauncher);
  $('#btn-palette').addEventListener('click', openPalette);
  $('#btn-toggle-sidebar').addEventListener('click', toggleSidebar);
  $('#here-agents').addEventListener('click', (e) => {
    const b = e.target.closest('[data-agent]');
    if (b && hereDir()) openTab({ cwd: hereDir(), kind: b.dataset.agent });
  });
  $('#agent-switch').addEventListener('click', (e) => {
    const b = e.target.closest('[data-agent]');
    if (b) { setConfig({ defaultAgent: b.dataset.agent }); agentsChanged(); }
  });
  $('#btn-here-shell').addEventListener('click', () => hereDir() && openTab({ cwd: hereDir(), kind: 'shell' }));
  $('#btn-here-editor').addEventListener('click', () => hereDir() && api.openEditor(hereDir()));
  $('#location').addEventListener('click', () => hereDir() && api.openExplorer(hereDir()));
  $('#pr-chip').addEventListener('click', () => { const pr = activeTab()?.pr; if (pr) api.openExternal(pr.url); });
  $('#btn-git-view').addEventListener('click', () => hereDir() && openRepoView('git', hereDir()));
  $('#btn-wt-view').addEventListener('click', () => hereDir() && openRepoView('worktrees', hereDir()));

  renderAgentUI();
  restoreKept();
  applyFolderRules();
  updateTopbar();
  await rescan();
}

// the start screen fades out once the interface stands (also if init failed, so the error shows)
function hideSplash() {
  const s = document.getElementById('splash');
  if (!s) return;
  s.classList.add('gone');
  setTimeout(() => s.remove(), 200);
}

init().finally(hideSplash);
