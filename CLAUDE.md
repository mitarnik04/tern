# Tern

A Windows terminal for coding agents: Claude Code and OpenCode in tabs next to a project sidebar.
Electron, xterm.js (WebGL renderer) and node-pty (ConPTY, bundled conpty.dll). Windows 10/11 x64 only.

## Two rules above all others

### 1. Fast, measurably

Tern must feel as fast as a native terminal. Every change keeps it that way, and performance claims are
measured, not assumed.

- **Nothing blocking on the main process.** Every keystroke and every byte of terminal output passes
  through it. No `*Sync` file or process calls in IPC handlers or timers. Starting a process blocks the
  calling thread on Windows (~15 ms, more with a virus scanner): use `execFileOff` from `exec-off.js`,
  never `execFile`/`spawn` on the main thread (exceptions: node-pty itself, one-off user actions).
- **No work per output chunk or per title change** beyond handing data to xterm. Agents redraw many times a
  second and Claude changes its title every second; DOM updates happen only when something visible changes
  (see `onTitleChange` in `renderer.js`).
- **No polling.** As in VS Code, repositories open in tabs are watched (`repo-watch.js`, on a worker thread)
  and refreshed after a change, at most every 5 s and only while Tern is in front; auto fetch runs every
  3 min. Network lookups are cached (PR chip: 1 min).
- **Measure before and after** a performance change, under load (a program redrawing ~20×/s in a session
  inside a git repo): keystroke-to-screen latency, main-process event-loop stalls, long tasks in the page.
  Keep a change only if it shows. Windows' timer resolution (~16 ms) is the floor for stall measurements.
- Startup: the window shows on the first paint with the start screen (`src/splash.js`); nothing slow runs
  before `createWindow`.

### 2. Claude Code and OpenCode alike

Every agent-facing feature works for both, and is tested with both where possible. When adding one,
implement and check it for the other agent too, or state clearly why it cannot work there.

| Concern | Claude Code | OpenCode |
|---|---|---|
| Status (working / done / needs permission) | hooks passed with `claude --settings` (`claudeStatusArgs` in `main.js`), plus the title glyph (`◐◑` working, `✳` waiting) for interrupts, which run no hook | OpenCode 2 reports it itself over OSC 7501 (`handleOsc7501`); `agentEnv` turns on the experiment `terminal-results` (done / failed) via `OPENCODE_CLI_CONFIG_CONTENT`. OpenCode 1 is not supported |
| Event format | OSC 777 `notify;tern;{"v":1,"agent":…,"event":…}`, read by `handleAgentEvent` | OSC 7501 root record (no `id`); 2.5 sends working / blocked / idle, so working → idle counts as done |
| Colors | ANSI palette of the Tern theme (user picks "Dark mode (ANSI colors only)") | generated theme `tern` (`writeOpencodeTheme`), selected as `theme.name` in `OPENCODE_CLI_CONFIG_CONTENT` |
| Kept sessions (same conversation after a restart) | a hook reports the conversation's id (`claude-session.cmd`, event `session`); resumed with `--resume <id>` | asked from its service by title and folder (`opencode api get /api/session`), for kept sessions only; resumed with `--session <id>` |
| Copy | OSC 52 from the agent's own selection (both take over the mouse) | same |

Nothing is installed into the agents' own configuration; Tern only passes things to the sessions it starts.
Both agents run full screen with mouse reporting, so anything about selection, scrolling or keys must be
checked inside a real agent session, not only in a shell.

## Layout

- `main.js`: window, config, ptys, agent launch (`buildShell`, `buildDirectAgent`, `cleanEnv`), footer git
  info, project scanner, updates.
- `git-tools.js`: Git and Worktrees sessions, PR chip (GitHub, Azure DevOps).
- `exec-off.js`: process starts on a worker thread.
- `delete-tree.js`: deletes a worktree's folder, on a worker thread.
- `preload.js`: the `api` bridge. Promises from it cannot be awaited through CDP `Runtime.evaluate`; wrap
  them in a native Promise when testing.
- `src/`: `renderer.js` (tabs, terminals, sidebar), `git.js` (Git/Worktrees views), `agents.js`,
  `themes.js`, `i18n.js` (every string in German **and** English), `icons.js`, `styles.css`, `splash.js`,
  `tooltip.js` (tooltips from `title`), `syntax.js` (syntax colors in the diff view).
- `shell/`: PowerShell integration, OpenCode plugin, themes guide.
- `build/installer.nsh`: NSIS additions. An update runs the old uninstaller with `--updated`; settings
  in `%APPDATA%\Tern` survive updates.
- `.claude/skills/release`: how to release.

## Working on Tern

- Run the dev app with its own profile so the user's settings and sessions stay untouched:
  `electron . --user-data-dir=<scratch dir> --remote-debugging-port=<port>`, drive it over CDP, stop it by
  its PID afterwards.
- Destructive git tests only in scratch repositories, never in real ones.
- Clean up every scratch file, repo, profile and process after testing.
- Comments explain why, not what. Match the surrounding style; several files use CRLF line endings.
- Microsoft and other products serve as inspiration only; no copied assets or icons.
