'use strict';
/* global state */

// The coding agents Tern can start. Everything that differs between them lives here: name, logo,
// the flags to continue a session and what the window title looks like before there is a task.
const AGENTS = {
  claude: {
    id: 'claude',
    name: 'Claude',
    full: 'Claude Code',
    icon: 'spark',
    command: 'claude',
    continueArg: '--continue',
    resumeArg: '--resume',     // opens Claude's session picker
    programTitle: /^claude( code)?$/i,
  },
  opencode: {
    id: 'opencode',
    name: 'OpenCode',
    full: 'OpenCode',
    icon: 'opencode',
    command: 'opencode',
    continueArg: '--continue',
    resumeArg: null,           // OpenCode picks sessions inside its UI (/sessions)
    programTitle: /^(opencode|oc)$/i,
    titlePrefix: /^OC \|\s*/,   // OpenCode titles read "OC | <session title>"
  },
};

const isAgent = (kind) => Object.prototype.hasOwnProperty.call(AGENTS, kind);

// Agents switched on in the settings, in a fixed order; never empty.
function enabledAgents() {
  const on = Object.keys(AGENTS).filter((id) => (state.config.agents || ['claude']).includes(id));
  return on.length ? on : ['claude'];
}

// The agent a plain click starts: the chosen default, if it is switched on.
function defaultAgent() {
  const on = enabledAgents();
  return on.includes(state.config.defaultAgent) ? state.config.defaultAgent : on[0];
}

const VIEW_ICONS = { git: 'branch', worktrees: 'worktree' }; // Git and Worktrees sessions (git.js)
const kindIcon = (kind) => (isAgent(kind) ? AGENTS[kind].icon : VIEW_ICONS[kind] || 'terminal');
const agentName = (id = defaultAgent()) => AGENTS[id].name;
