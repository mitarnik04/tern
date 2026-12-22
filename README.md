<p align="center"><img src="docs/banner.png" alt="Tern" width="100%"></p>

A calm terminal for coding agents on Windows. Tern runs **Claude Code** and **OpenCode** in tabs next to a
project sidebar, shows which session is working or waiting for you, and keeps out of the way of the agents
themselves: they draw their own UI, Tern does everything around it.

Windows 10/11, x64. Built with Electron, xterm.js (WebGL) and node-pty (ConPTY).

![Tern with an OpenCode session, Claude Code sessions in the sidebar and a git diff in the shell](docs/screenshot.png)

## Install

1. Download `Tern-Setup-x.y.z.exe` from the [latest release](https://github.com/mitarnik04/tern/releases/latest).
2. Run it. The installer asks for the language (English or German) and which agents you use (Claude Code,
   OpenCode or both; with OpenCode also whether it takes the Tern theme or keeps your own). It installs for
   your user only, so no admin rights are needed.
3. Windows SmartScreen may warn that the app is unrecognized, because the installer isn't code-signed.
   Click **More info → Run anyway**.

You need the agents themselves installed and on your `PATH`:

```powershell
npm install -g @anthropic-ai/claude-code   # Claude Code
npm install -g @opencode/cli               # OpenCode 2
```

## Updates

Tern checks GitHub for a new release on start and every few hours. When there is one, an **Install update**
chip appears in the top bar. Click it, then click **Install** in the installer; Tern restarts on the new version.

## Agents

The agents picked in the installer are on from the start; **Settings → Agents** changes them later.

- With one agent, every "start" button and shortcut uses it.
- With both, the small switch in the project search (and the setting *Default agent*) decides which one a
  click starts. Right-click menus always offer both.
- Command and extra arguments per agent are configurable, e.g. `--model …`.

Tern shows in the sidebar when a session is working (spinner), done, or needs your attention (yellow dot),
and notifies you: a card inside Tern, also a Windows notification, or not at all (setting). The status shows on
the open tab too, unless you turn off *Status on the active tab too*.

- **Claude Code:** works without setup. Tern passes the Claude sessions it starts a few hooks for the status
  (`claude --settings`); your Claude settings stay untouched. Pick *Theme: Dark mode (ANSI colors only)* in
  `/config` to have Claude use the colors of your Tern theme.
- **OpenCode** (version 2): works without setup. OpenCode reports its status itself (OSC 7501); Tern turns on
  its experiment *Terminal result badges* for the sessions it starts, so newer versions also report done and
  failed. Tern also passes an extra theme called `tern`, generated from your Tern theme and selected
  automatically. A theme picked in OpenCode lasts for that session. To use your own theme every time, turn off
  *OpenCode uses the Tern theme* in the settings; nothing else in your OpenCode config is touched.

## Using Tern

- **New session ▾** lists all projects (search, recent, pinned folders).
- **Pinned** folders each have their own menu: start an agent, continue the last conversation, or open a shell,
  in the folder or in one of the projects found below it. `+` pins folders; right-click → *Unpin* removes them.
- **Sessions** shows the open tabs. Double-click a name to rename it; right-click for more.
- The footer under the terminal shows the git branch, changed files with `+added −deleted` lines, and the
  folder (click it to open Explorer).
- Drop files on the terminal to paste their paths; files copied in Explorer (*Copy* or *Copy as path*) paste as
  paths with Ctrl+V too. An image on the clipboard goes straight to the agent with Ctrl+V.

| Key | Action |
|---|---|
| Ctrl+Shift+O | Project menu |
| Ctrl+Shift+P | Quick open (projects, sessions, commands, themes, backgrounds) |
| Ctrl+Shift+N | Agent session in the current folder |
| Ctrl+Shift+T | Shell in the current folder |
| Ctrl+Shift+W | Close session |
| Ctrl+Tab / Ctrl+1…9 | Switch session |
| Ctrl+Shift+B | Toggle sidebar |
| Ctrl+, | Settings |
| Ctrl+= / Ctrl+- / Ctrl+0 | Font size, separately for terminals and for Git and Worktrees |
| Shift+Enter | New line in the agent's prompt |
| Ctrl+C (with selection) / Ctrl+V | Copy / paste |
| F12 | DevTools |

## Keeping sessions

Sessions end with Tern, unless you keep them: right-click a session, **Keep after restart**. The next time Tern starts,
it is back in the sidebar with its name, color and folder, and starts when you open it. Claude Code and OpenCode go on
with the same conversation; a shell starts anew in the folder it was in, without its old output. Closing a session, or
**Stop keeping**, ends it.

## Custom themes

Own themes are JSON files in `%APPDATA%\Tern\themes`. You don't have to write them by hand: in **Settings → Theme**,
click **Create a theme with …** to start your agent in that folder and describe the mood, or say "like Dusk, but
with a green accent". The folder holds a guide (`AGENTS.md`) and the built-in themes as templates (`builtin/`),
so the agent knows the format. Every saved change shows up in Tern right away.

The status marks in the sidebar follow the theme's colors. A theme can also color each one on its own, e.g. a green
dot and a blue check mark: just ask the agent, or add `"status": { "unseen": "#7fc49a", "done": "#79b4ea" }` yourself.

Settings are stored in `%APPDATA%\Tern\config.json`.

## Development

```powershell
git clone https://github.com/mitarnik04/tern.git
cd tern
npm install
npm start
```

`npm install` also runs `scripts/prune.js` (removes node-pty files Windows x64 doesn't need) and
`scripts/patch-xterm.js` (fixes two rendering bugs in the xterm.js WebGL renderer, draws text with thinner edges like native
terminals, and draws links like Warp: blue, underlined on hover).

- `main.js`: window, terminals (node-pty), git status, project scan, settings, updates
- `preload.js`: the bridge between window and main process
- `shell/integration.ps1`: PowerShell integration (current folder, command blocks, optional prompt)
- `src/`: the UI (`renderer.js`, `git.js` with the Git and Worktrees views, `syntax.js` with the diff colors,
  `styles.css`, `themes.js`, `agents.js`, `icons.js`, `tooltip.js`, `i18n.js` with all texts in English and German)
- `assets/`: app icon and the fonts Hack (terminal) and Inter (UI), each with its license in `assets/fonts/`
- `build/installer.nsh`: installer additions (language choice, credit line)

`npm run dist` builds the installer into `dist/` without publishing it.

## Contributing

Issues and pull requests are welcome. Changes reach `master` only through a pull request that the maintainer
reviews and merges.

## License

[MIT](LICENSE). Fonts: Hack (MIT/Bitstream Vera) and Inter (SIL OFL 1.1), see `assets/fonts/`.
