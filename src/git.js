'use strict';
/* global state, t, icon, esc, highlightLines, basename, prettyPath, samePath, api, showMenu, closeTab, launch, activateTab,
   renderTabs, refreshGit, openViewTab, defaultAgent, agentName */

// Tern's Git and Worktrees sessions. They sit in the sidebar like terminal sessions but show a view:
// Git works like Visual Studio's Git Changes window (branch picker, fetch/pull/push/sync, commit,
// staged and unstaged files, stashes) with the branch list of its Git Repository window next to it;
// Worktrees lists every worktree of the repository and removes one completely.

Object.assign(window.I18N.de, {
  'gv.title': 'Git',
  'gv.wtTitle': 'Worktrees',
  'gv.open': 'Git-Session für dieses Repository öffnen: Änderungen, Commit, Branches, Pull und Push',
  'wv.open': 'Alle Worktrees dieses Repositorys anzeigen und entfernen',
  'gv.kind.git': 'Git-Änderungen und Branches',
  'gv.kind.worktrees': 'Worktrees des Repositorys',
  'gv.fetch': 'Fetch (holt neue Commits und entfernt gelöschte Remote-Branches)',
  'gv.pull': 'Pull',
  'gv.push': 'Push',
  'gv.sync': 'Synchronisieren (Pull, dann Push)',
  'gv.more': 'Weitere Aktionen',
  'gv.outgoing': '{n} ausgehend',
  'gv.incoming': '{n} eingehend',
  'gv.noUpstream': 'Kein Remote-Branch, Push legt ihn an',
  'gv.detached': 'Kein Branch (@{sha})',
  'gv.msg': 'Commit-Nachricht eingeben <erforderlich>',
  'gv.commitAll': 'Alle committen',
  'gv.commitStaged': 'Gestagte committen',
  'gv.amend': 'Amend',
  'gv.commitPush': '{what} und pushen',
  'gv.commitSync': '{what} und synchronisieren',
  'gv.stashAll': 'Alle stashen',
  'gv.staged': 'Gestagte Änderungen',
  'gv.changes': 'Änderungen',
  'gv.conflicts': 'Merge-Konflikte',
  'gv.stashes': 'Stashes',
  'gv.noChanges': 'Keine Änderungen im Arbeitsverzeichnis.',
  'gv.stage': 'Stagen',
  'gv.unstage': 'Unstagen',
  'gv.stageAll': 'Alle stagen',
  'gv.unstageAll': 'Alle unstagen',
  'gv.discard': 'Änderungen verwerfen',
  'gv.discardAll': 'Alle Änderungen verwerfen',
  'gv.copyPath': 'Pfad kopieren',
  'gv.showInFolder': 'Im Explorer zeigen',
  'gv.st.M': 'Geändert', 'gv.st.A': 'Hinzugefügt', 'gv.st.D': 'Gelöscht', 'gv.st.R': 'Umbenannt',
  'gv.st.C': 'Kopiert', 'gv.st.U': 'Konflikt', 'gv.st.?': 'Neu (noch nicht versioniert)', 'gv.st.T': 'Typ geändert',
  'gv.stashPop': 'Pop (anwenden und entfernen)',
  'gv.stashApply': 'Anwenden',
  'gv.stashDrop': 'Löschen',
  'gv.branches': 'Branches',
  'gv.filter': 'Filtern',
  'gv.newBranch': 'Neuer Branch',
  'gv.local': 'Lokal',
  'gv.checkout': 'Auschecken',
  'gv.newFrom': 'Neuer Branch von hier …',
  'gv.deleteBranch': 'Löschen',
  'gv.deleteRemote': 'Auf dem Remote löschen',
  'gv.openWorktree': 'Shell im Worktree öffnen',
  'gv.tracked': 'Auf dem Remote: {up}',
  'gv.remoteBranch': 'Branch auf dem Remote',
  'gv.gone.title': 'Der Branch auf dem Remote existiert nicht mehr (z. B. nach dem Merge des Pull Requests)',
  'gv.inWorktree': 'Worktree: {name}',
  'gv.localOnly': 'Nur lokal, noch nicht gepusht',
  'gv.goneBanner': '{n} lokale Branches gibt es auf dem Remote nicht mehr',
  'gv.goneDelete': 'Alle löschen',
  'gv.back': 'Zurück zu den Branches',
  'gv.side.index': 'gestagt',
  'gv.side.work': 'Arbeitsverzeichnis',
  'gv.nChanges': '{n} Änderung(en)',
  'gv.prevChange': 'Vorherige Änderung',
  'gv.nextChange': 'Nächste Änderung',
  'gv.binary': 'Binärdatei, kein Textvergleich möglich.',
  'gv.diffEmpty': 'Keine Unterschiede.',
  'gv.diffCut': '… gekürzt, die Datei hat mehr Änderungen.',
  'gv.cancel': 'Abbrechen',
  'gv.switch.title': 'Zu „{branch}“ wechseln',
  'gv.switch.body': 'Du hast {n} nicht committete Änderung(en). Was soll damit passieren?',
  'gv.switch.bring': 'Änderungen mitnehmen',
  'gv.switch.stash': 'Stashen und wechseln',
  'gv.switch.discard': 'Verwerfen und wechseln',
  'gv.switch.conflict': 'Die Änderungen lassen sich nicht nach „{branch}“ mitnehmen, weil sie dort dieselben Dateien betreffen. Sollen sie gestasht werden?',
  'gv.discard.title': 'Änderungen verwerfen?',
  'gv.discard.body': '{n} Datei(en) werden auf den letzten Commit zurückgesetzt, neue Dateien gelöscht. Das lässt sich nicht rückgängig machen.',
  'gv.discard.ok': 'Verwerfen',
  'gv.nb.title': 'Neuen Branch erstellen',
  'gv.nb.name': 'Branch-Name',
  'gv.nb.base': 'Basiert auf',
  'gv.nb.checkout': 'Branch auschecken',
  'gv.nb.create': 'Erstellen',
  'gv.del.title': 'Branch „{name}“ löschen?',
  'gv.del.body': 'Der lokale Branch wird gelöscht.',
  'gv.del.worktree': 'Er ist im Worktree „{wt}“ ausgecheckt. Dieser Worktree wird dabei entfernt und sein Ordner gelöscht.',
  'gv.del.unmerged': '„{name}“ enthält Commits, die in keinem anderen Branch sind. Trotzdem löschen? Diese Commits gehen verloren.',
  'gv.del.force': 'Trotzdem löschen',
  'gv.del.ok': 'Löschen',
  'gv.delRemote.title': '„{name}“ auf dem Remote löschen?',
  'gv.delRemote.body': 'Der Branch wird auf dem Server gelöscht, für alle, die damit arbeiten.',
  'gv.gone.title2': 'Branches ohne Remote löschen?',
  'gv.gone.body': 'Diese lokalen Branches gibt es auf dem Remote nicht mehr. Sie werden gelöscht, auch wenn Git ihre Commits nicht als gemergt erkennt (z. B. nach Squash-Merge):',
  'gv.gone.current': '„{name}“ ist gerade ausgecheckt und bleibt.',
  'gv.gone.wt': 'Worktrees, in denen einer davon ausgecheckt ist, werden mit entfernt.',
  'gv.wtDirty': 'Im Worktree „{wt}“ gehen {n} nicht committete Datei(en) verloren.',
  'gv.ok.fetch': 'Fetch abgeschlossen.',
  'gv.ok.pull': 'Pull abgeschlossen.',
  'gv.ok.push': 'Push abgeschlossen.',
  'gv.ok.sync': 'Synchronisiert.',
  'gv.ok.commit': 'Commit erstellt.',
  'gv.ok.stash': 'Änderungen gestasht.',
  'gv.ok.switch': 'Zu „{branch}“ gewechselt.',
  'gv.ok.branch': 'Branch „{name}“ erstellt.',
  'gv.ok.deleted': '{n} Branch(es) gelöscht.',
  'gv.err': 'Git meldet einen Fehler',
  'gv.notRepo': 'Kein Git-Repository.',
  'wv.main': 'Haupt-Worktree',
  'wv.locked': 'gesperrt',
  'wv.clean': 'sauber',
  'wv.dirty': '{n} nicht committete Datei(en)',
  'wv.ahead': '{n} Commit(s) nicht gepusht',
  'wv.noUpstream': 'nicht gepusht',
  'wv.missing': 'Ordner fehlt',
  'wv.prune': 'Verwaiste aufräumen',
  'wv.prune.title': 'Entfernt Einträge von Worktrees, deren Ordner es nicht mehr gibt (git worktree prune)',
  'wv.refresh': 'Aktualisieren',
  'wv.shell': 'Shell im Worktree öffnen',
  'wv.agent': '{agent} im Worktree starten',
  'wv.explorer': 'Ordner im Explorer öffnen',
  'wv.delete': 'Worktree entfernen',
  'wv.none': 'Dieses Repository hat nur den Haupt-Worktree.',
  'wv.del.title': 'Worktree „{name}“ entfernen?',
  'wv.del.body': 'Der Ordner {path} wird vollständig gelöscht, auch ignorierte Dateien wie node_modules. Der Branch „{branch}“ bleibt erhalten.',
  'wv.del.dirty': '{n} nicht committete Datei(en) gehen dabei verloren.',
  'wv.del.sessions': '{n} offene Session(s) in diesem Worktree werden geschlossen.',
  'wv.del.ok': 'Entfernen',
  'wv.ok.removed': 'Worktree „{name}“ entfernt, der Ordner ist gelöscht.',
  'wv.err.removed': 'Der Ordner von „{name}“ ließ sich nicht vollständig löschen ({err}). Beende Programme, die ihn noch benutzen, und entferne den Worktree dann erneut.',
  'wv.removing': 'Wird gelöscht …',
  'wv.removingWt': 'Worktree wird gelöscht …',
  'wv.ok.pruned': 'Verwaiste Einträge entfernt.',
});

Object.assign(window.I18N.en, {
  'gv.title': 'Git',
  'gv.wtTitle': 'Worktrees',
  'gv.open': 'Open the Git session of this repository: changes, commit, branches, pull and push',
  'wv.open': 'Show and remove all worktrees of this repository',
  'gv.kind.git': 'Git changes and branches',
  'gv.kind.worktrees': 'Worktrees of the repository',
  'gv.fetch': 'Fetch (gets new commits and removes deleted remote branches)',
  'gv.pull': 'Pull',
  'gv.push': 'Push',
  'gv.sync': 'Sync (pull, then push)',
  'gv.more': 'More actions',
  'gv.outgoing': '{n} outgoing',
  'gv.incoming': '{n} incoming',
  'gv.noUpstream': 'No remote branch, push creates it',
  'gv.detached': 'No branch (@{sha})',
  'gv.msg': 'Enter a message <Required>',
  'gv.commitAll': 'Commit All',
  'gv.commitStaged': 'Commit Staged',
  'gv.amend': 'Amend',
  'gv.commitPush': '{what} and Push',
  'gv.commitSync': '{what} and Sync',
  'gv.stashAll': 'Stash All',
  'gv.staged': 'Staged Changes',
  'gv.changes': 'Changes',
  'gv.conflicts': 'Merge Conflicts',
  'gv.stashes': 'Stashes',
  'gv.noChanges': 'There are no changes in the working directory.',
  'gv.stage': 'Stage',
  'gv.unstage': 'Unstage',
  'gv.stageAll': 'Stage all',
  'gv.unstageAll': 'Unstage all',
  'gv.discard': 'Undo changes',
  'gv.discardAll': 'Undo all changes',
  'gv.copyPath': 'Copy path',
  'gv.showInFolder': 'Show in Explorer',
  'gv.st.M': 'Modified', 'gv.st.A': 'Added', 'gv.st.D': 'Deleted', 'gv.st.R': 'Renamed',
  'gv.st.C': 'Copied', 'gv.st.U': 'Conflict', 'gv.st.?': 'New (not tracked yet)', 'gv.st.T': 'Type changed',
  'gv.stashPop': 'Pop (apply and remove)',
  'gv.stashApply': 'Apply',
  'gv.stashDrop': 'Drop',
  'gv.branches': 'Branches',
  'gv.filter': 'Filter',
  'gv.newBranch': 'New branch',
  'gv.local': 'Local',
  'gv.checkout': 'Checkout',
  'gv.newFrom': 'New branch from here …',
  'gv.deleteBranch': 'Delete',
  'gv.deleteRemote': 'Delete on the remote',
  'gv.openWorktree': 'Open a shell in the worktree',
  'gv.tracked': 'On the remote: {up}',
  'gv.remoteBranch': 'Branch on the remote',
  'gv.gone.title': 'The branch no longer exists on the remote (e.g. after its pull request was merged)',
  'gv.inWorktree': 'worktree: {name}',
  'gv.localOnly': 'Local only, not pushed yet',
  'gv.goneBanner': '{n} local branches no longer exist on the remote',
  'gv.goneDelete': 'Delete all',
  'gv.back': 'Back to branches',
  'gv.side.index': 'staged',
  'gv.side.work': 'working tree',
  'gv.nChanges': '{n} change(s)',
  'gv.prevChange': 'Previous change',
  'gv.nextChange': 'Next change',
  'gv.binary': 'Binary file, no text comparison.',
  'gv.diffEmpty': 'No differences.',
  'gv.diffCut': '… cut, the file has more changes.',
  'gv.cancel': 'Cancel',
  'gv.switch.title': 'Switch to “{branch}”',
  'gv.switch.body': 'You have {n} uncommitted change(s). What should happen to them?',
  'gv.switch.bring': 'Bring changes',
  'gv.switch.stash': 'Stash and switch',
  'gv.switch.discard': 'Discard and switch',
  'gv.switch.conflict': 'The changes cannot be brought to “{branch}” because they touch the same files there. Stash them?',
  'gv.discard.title': 'Undo changes?',
  'gv.discard.body': '{n} file(s) go back to the last commit, new files are deleted. This cannot be undone.',
  'gv.discard.ok': 'Undo',
  'gv.nb.title': 'Create a new branch',
  'gv.nb.name': 'Branch name',
  'gv.nb.base': 'Based on',
  'gv.nb.checkout': 'Checkout branch',
  'gv.nb.create': 'Create',
  'gv.del.title': 'Delete branch “{name}”?',
  'gv.del.body': 'The local branch is deleted.',
  'gv.del.worktree': 'It is checked out in the worktree “{wt}”. That worktree is removed and its folder deleted.',
  'gv.del.unmerged': '“{name}” has commits that are in no other branch. Delete anyway? Those commits are lost.',
  'gv.del.force': 'Delete anyway',
  'gv.del.ok': 'Delete',
  'gv.delRemote.title': 'Delete “{name}” on the remote?',
  'gv.delRemote.body': 'The branch is deleted on the server, for everyone working with it.',
  'gv.gone.title2': 'Delete branches without a remote?',
  'gv.gone.body': 'These local branches no longer exist on the remote. They are deleted even if git does not see their commits as merged (e.g. after a squash merge):',
  'gv.gone.current': '“{name}” is checked out right now and stays.',
  'gv.gone.wt': 'Worktrees where one of them is checked out are removed too.',
  'gv.wtDirty': 'In the worktree “{wt}”, {n} uncommitted file(s) are lost.',
  'gv.ok.fetch': 'Fetch done.',
  'gv.ok.pull': 'Pull done.',
  'gv.ok.push': 'Push done.',
  'gv.ok.sync': 'Synced.',
  'gv.ok.commit': 'Commit created.',
  'gv.ok.stash': 'Changes stashed.',
  'gv.ok.switch': 'Switched to “{branch}”.',
  'gv.ok.branch': 'Branch “{name}” created.',
  'gv.ok.deleted': '{n} branch(es) deleted.',
  'gv.err': 'Git reports an error',
  'gv.notRepo': 'Not a git repository.',
  'wv.main': 'main worktree',
  'wv.locked': 'locked',
  'wv.clean': 'clean',
  'wv.dirty': '{n} uncommitted file(s)',
  'wv.ahead': '{n} commit(s) not pushed',
  'wv.noUpstream': 'not pushed',
  'wv.missing': 'folder missing',
  'wv.prune': 'Clean up orphans',
  'wv.prune.title': 'Removes entries of worktrees whose folder no longer exists (git worktree prune)',
  'wv.refresh': 'Refresh',
  'wv.shell': 'Open a shell in the worktree',
  'wv.agent': 'Start {agent} in the worktree',
  'wv.explorer': 'Open the folder in Explorer',
  'wv.delete': 'Remove worktree',
  'wv.none': 'This repository only has its main worktree.',
  'wv.del.title': 'Remove worktree “{name}”?',
  'wv.del.body': 'The folder {path} is deleted completely, ignored files such as node_modules too. The branch “{branch}” stays.',
  'wv.del.dirty': '{n} uncommitted file(s) are lost.',
  'wv.del.sessions': '{n} open session(s) in this worktree are closed.',
  'wv.del.ok': 'Remove',
  'wv.ok.removed': 'Worktree “{name}” removed, its folder is deleted.',
  'wv.err.removed': 'The folder of “{name}” could not be deleted completely ({err}). Close programs still using it, then remove the worktree again.',
  'wv.removing': 'Deleting …',
  'wv.removingWt': 'Deleting worktree …',
  'wv.ok.pruned': 'Orphaned entries removed.',
});

// ================================================================ helpers

function ago(unix) {
  if (!unix) return '';
  const s = Math.round(unix - Date.now() / 1000);
  const rtf = new Intl.RelativeTimeFormat(window.LANG, { numeric: 'auto' });
  const units = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
  for (const [u, sec] of units) if (Math.abs(s) >= sec) return rtf.format(Math.round(s / sec), u);
  return rtf.format(0, 'minute');
}

const insidePath = (p, dir) => !!p && !!dir && (samePath(p, dir) || p.toLowerCase().startsWith(dir.replace(/[\\/]+$/, '').toLowerCase() + '\\'));

// Visual Studio's list order: by path, compared folder by folder, so the files of a folder stay
// together and a sibling "App.Tests" or "tests" folder comes after the code it tests.
function sortFiles(list) {
  const coll = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  return list.slice().sort((a, b) => {
    const pa = a.path.split('/');
    const pb = b.path.split('/');
    for (let i = 0; i < Math.min(pa.length, pb.length); i++) {
      const c = coll.compare(pa[i], pb[i]);
      if (c) return c;
    }
    return pa.length - pb.length;
  });
}

// branch icon with Visual Studio's state badge: 'up' (tracks an existing remote branch), 'remote', or none
const branchIcon = (badge, title) => `<span class="gv-bricon" title="${esc(title)}">${icon('branch')}${
  badge ? `<span class="gv-bdg ${badge}">${icon(badge === 'up' ? 'arrow-up' : 'globe')}</span>` : ''}</span>`;

// Branches with a "/" in their name (feat/login) in folders, as Visual Studio shows them: folders stand among the
// branches by their name, case ignored ("Bugfix" and "bugfix/x" before "dev").
function branchTree(items, nameOf) {
  const root = { kids: new Map() };
  for (const b of items) {
    const parts = nameOf(b).split('/');
    let node = root;
    parts.slice(0, -1).forEach((part, i) => {
      if (!node.kids.has('/' + part)) node.kids.set('/' + part, { name: part, path: parts.slice(0, i + 1).join('/'), kids: new Map(), n: 0 });
      node = node.kids.get('/' + part);
      node.n++;
      if (b.current) node.current = true;
    });
    node.kids.set(nameOf(b), { branch: b, leaf: parts.at(-1) });
  }
  return root;
}

const statusLetter = (s) => (s === '?' ? 'A' : s);

// Small modal dialog. Resolves with the value of the clicked button, or null.
function gvDialog({ title, body = '', list = null, buttons, form = '' }) {
  return new Promise((resolve) => {
    const ov = document.createElement('div');
    ov.className = 'overlay gv-dialog-ov';
    ov.innerHTML = `
      <div class="gv-dialog" role="dialog" aria-modal="true">
        <h3>${esc(title)}</h3>
        ${body ? `<p>${body}</p>` : ''}
        ${list ? `<ul class="gv-dialog-list">${list.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
        ${form}
        <div class="gv-dialog-btns">
          ${buttons.map((b, i) => `<button class="scope-btn ${b.kind || ''}" data-i="${i}">${esc(b.label)}</button>`).join('')}
        </div>
      </div>`;
    document.body.append(ov);
    const done = (v) => { ov.remove(); document.removeEventListener('keydown', onKey, true); resolve(v); };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(null); }
      if (e.key === 'Enter' && !e.target.matches('button')) {
        const primary = buttons.findIndex((b) => b.kind === 'primary');
        if (primary >= 0) { e.preventDefault(); e.stopPropagation(); finish(primary); }
      }
    };
    const finish = (i) => {
      const b = buttons[i];
      if (b.value === null || b.value === undefined) return done(null);
      done(b.collect ? b.collect(ov) : b.value);
    };
    document.addEventListener('keydown', onKey, true);
    ov.addEventListener('mousedown', (e) => { if (e.target === ov) done(null); });
    ov.querySelector('.gv-dialog-btns').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-i]');
      if (btn) finish(Number(btn.dataset.i));
    });
    // a destructive choice never starts focused, so a stray Enter or Space cannot confirm it
    const safe = buttons.some((b) => /danger/.test(b.kind || '')) && ov.querySelector('.scope-btn:not(.danger)');
    (ov.querySelector('input[type="text"]') || safe || ov.querySelector('.scope-btn.primary') || ov.querySelector('.scope-btn'))?.focus();
  });
}

// ================================================================ shared: info bar, busy state

class ViewBase {
  constructor(tab) {
    this.tab = tab;
    this.dir = tab.cwd;
    this.el = tab.wrap;
    this.busy = null;
  }

  info(text, kind = 'ok') {
    const bar = this.el.querySelector('.gv-info');
    if (!bar) return;
    clearTimeout(this.infoTimer);
    bar.className = `gv-info ${kind}`;
    bar.innerHTML = `<span>${esc(text)}</span><button class="icon-btn" data-act="info-close">${icon('x')}</button>`;
    if (kind === 'ok') this.infoTimer = setTimeout(() => bar.classList.add('hidden'), 4000);
  }

  error(err) {
    // git's message, without its "error:"/"fatal:" prefixes and hint lines
    const text = String(err || '').split('\n').filter((l) => l.trim() && !/^hint:/.test(l))
      .map((l) => l.replace(/^(error|fatal):\s*/, '')).join(' ');
    this.info(`${t('gv.err')}: ${text}`, 'error');
  }

  async run(name, args = {}, okText = '') {
    this.setBusy(name);
    await repoFetchDone(this.dir);
    const r = await api.gitOp(this.dir, name, args);
    this.setBusy(null);
    if (!r.ok) this.error(r.err);
    else if (okText) this.info(okText);
    await this.refresh();
    refreshGit(this.tab);
    // terminal sessions in the same repository show the new branch and counts right away
    for (const x of state.tabs) if (x !== this.tab && !x.view && insidePath(x.cwd, this.dir)) refreshGit(x);
    repoActionDone(this.dir);
    return r;
  }

  setBusy(name) {
    this.busy = name;
    this.el.classList.toggle('gv-busy', !!name);
    this.el.querySelectorAll('[data-busy-for]').forEach((b) => b.classList.toggle('spinning', b.dataset.busyFor === name));
  }
}

// ================================================================ Git view

class GitView extends ViewBase {
  constructor(tab) {
    super(tab);
    this.status = null;
    this.branchData = { local: [], remote: [] };
    this.detail = { mode: 'branches', file: null };
    this.collapsed = new Set(JSON.parse(localStorage.getItem('gvCollapsed') || '[]'));
    this.filter = '';
    // remotes are collapsed until opened: their branches are rarely needed and long
    this.openRemotes = new Set(JSON.parse(localStorage.getItem('gvRemotesOpen') || '[]'));
    // folders opened or closed by hand; the others are closed, except the one with the current branch
    this.folders = new Map(JSON.parse(localStorage.getItem('gvFolders') || '[]'));
    this.el.classList.add('gv');
    this.el.innerHTML = `
      <div class="gv-progress"></div>
      <section class="gv-left">
        <div class="gv-bar">
          <button class="gv-branch" data-act="pick-branch">
            ${icon('branch')}<span class="gv-branch-name"></span>${icon('chevron-down')}
          </button>
          <button class="icon-btn" data-act="fetch" data-busy-for="fetch" title="${esc(t('gv.fetch'))}">${icon('fetch')}</button>
          <button class="icon-btn" data-act="pull" data-busy-for="pull" title="${esc(t('gv.pull'))}">${icon('arrow-down')}</button>
          <button class="icon-btn" data-act="push" data-busy-for="push" title="${esc(t('gv.push'))}">${icon('arrow-up')}</button>
          <button class="icon-btn" data-act="sync" data-busy-for="sync" title="${esc(t('gv.sync'))}">${icon('refresh')}</button>
          <button class="icon-btn" data-act="more" title="${esc(t('gv.more'))}">${icon('more')}</button>
        </div>
        <div class="gv-ab"></div>
        <div class="gv-info hidden"></div>
        <textarea class="gv-msg" spellcheck="false" placeholder="${esc(t('gv.msg'))}"></textarea>
        <div class="gv-commit-row">
          <div class="gv-split">
            <button class="gv-commit" data-act="commit" data-busy-for="commit"></button>
            <button class="gv-commit-more" data-act="commit-more" aria-label="${esc(t('gv.more'))}">${icon('chevron-down')}</button>
          </div>
          <label class="gv-amend"><input type="checkbox"> ${esc(t('gv.amend'))}</label>
        </div>
        <div class="gv-lists"></div>
      </section>
      <section class="gv-right"></section>`;
    this.msg = this.el.querySelector('.gv-msg');
    this.amend = this.el.querySelector('.gv-amend input');
    // loading state until show(): placeholders where the branch, its upstream and the lists will be
    this.loading = true;
    this.el.classList.add('loading');
    this.el.querySelector('.gv-branch-name').innerHTML = '<span class="skel" style="width: 76px"></span>';
    this.el.querySelector('.gv-ab').innerHTML = '<span class="skel" style="width: 128px"></span>';
    this.el.querySelector('.gv-lists').innerHTML = `<div class="skel-head"><span class="skel" style="width: 92px"></span></div>${skelRows(4)}`;
    this.renderCommitButton();
    this.renderDetail();
    this.el.querySelector('.gv-blist').innerHTML = `<div class="skel-head"><span class="skel" style="width: 52px"></span></div>${skelRows(2, 'skel-row br')}`;
    this.msg.addEventListener('input', () => this.renderCommitButton());
    this.msg.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); this.commit(); }
    });
    this.amend.addEventListener('change', () => {
      if (this.amend.checked && !this.msg.value.trim()) this.msg.value = this.status?.lastMessage || '';
      this.renderCommitButton();
    });
    this.el.addEventListener('click', (e) => this.onClick(e));
    this.el.addEventListener('dblclick', (e) => this.onDblClick(e));
    this.el.addEventListener('contextmenu', (e) => this.onContext(e));
    this.el.addEventListener('input', (e) => {
      if (e.target.matches('.gv-filter')) { this.filter = e.target.value.toLowerCase(); this.renderBranchList(); }
    });
  }

  async refresh() {
    if (this.loading) return; // openRepoView brings the first data
    // the data shown stays until the new one is there; a thin line, as VS Code shows while its status runs, tells
    // that it is coming; only after 300 ms, so a quick refresh does not flicker
    const line = setTimeout(() => this.el.classList.add('refreshing'), 300);
    try {
      const [status, branches] = await Promise.all([api.gitStatus(this.dir), api.gitBranches(this.dir)]);
      this.show({ status, branches });
    } finally {
      clearTimeout(line);
      this.el.classList.remove('refreshing');
    }
  }

  show({ status, branches }) {
    this.loading = false;
    this.el.classList.remove('loading');
    this.status = status;
    this.branchData = branches;
    this.render();
  }

  render() {
    const s = this.status;
    if (!s?.repo) { this.el.querySelector('.gv-lists').innerHTML = `<p class="gv-empty">${esc(t('gv.notRepo'))}</p>`; return; }
    this.el.querySelector('.gv-branch-name').textContent = s.branch || t('gv.detached', { sha: s.sha });
    const ab = this.el.querySelector('.gv-ab');
    ab.innerHTML = s.upstream
      ? `<span title="${esc(t('gv.outgoing', { n: s.ahead }))}">${icon('arrow-up')}${s.ahead}</span>
         <span title="${esc(t('gv.incoming', { n: s.behind }))}">${icon('arrow-down')}${s.behind}</span>
         <span class="gv-upstream">${esc(s.upstream)}</span>`
      : `<span>${esc(s.branch ? t('gv.noUpstream') : '')}</span>`;
    // without a remote branch there is nothing to pull; push creates it
    for (const act of ['pull', 'sync']) this.el.querySelector(`[data-act="${act}"]`).disabled = !s.upstream;
    this.renderLists();
    this.renderCommitButton();
    this.renderDetail();
  }

  renderCommitButton() {
    const s = this.status;
    const btn = this.el.querySelector('.gv-commit');
    const staged = s?.staged.length > 0;
    btn.textContent = staged ? t('gv.commitStaged') : t('gv.commitAll');
    const any = s && (s.staged.length + s.changes.length > 0);
    btn.disabled = !this.msg.value.trim() || (!any && !this.amend.checked) || !!s?.conflicts.length;
    this.el.querySelector('.gv-commit-more').disabled = btn.disabled && !any;
  }

  section(id, title, items, actions, rows) {
    const closed = this.collapsed.has(id);
    return `
      <div class="gv-sec ${closed ? 'collapsed' : ''}" data-sec="${id}">
        <div class="gv-sec-head" data-act="toggle-sec" data-sec="${id}">
          ${icon('chevron-down')}<span>${esc(title)} (${items})</span>
          <span class="gv-sec-actions">${actions}</span>
        </div>
        <div class="gv-sec-body">${rows}</div>
      </div>`;
  }

  fileRow(f, sec) {
    const parts = f.path.split('/');
    const name = parts.pop();
    const dir = parts.join('/');
    const sel = this.detail.mode === 'diff' && this.detail.file?.path === f.path && this.detail.file?.sec === sec;
    const btns = sec === 'staged'
      ? `<button class="icon-btn" data-act="unstage" title="${esc(t('gv.unstage'))}">${icon('minus')}</button>`
      : sec === 'changes'
        ? `<button class="icon-btn" data-act="discard" title="${esc(t('gv.discard'))}">${icon('undo')}</button>
           <button class="icon-btn" data-act="stage" title="${esc(t('gv.stage'))}">${icon('plus')}</button>` : '';
    const letter = statusLetter(f.status);
    return `
      <div class="gv-file ${sel ? 'sel' : ''}" data-sec="${sec}" data-path="${esc(f.path)}" title="${esc(f.orig ? `${f.orig} → ${f.path}` : f.path)}">
        <span class="gv-fname ${f.status === 'D' ? 'deleted' : ''}">${esc(name)}</span>
        <span class="gv-fdir">${esc(dir)}</span>
        <span class="gv-fbtns">${btns}</span>
        <span class="gv-fst st-${letter === '?' ? 'A' : letter}" title="${esc(t('gv.st.' + f.status))}">${esc(letter)}</span>
      </div>`;
  }

  renderLists() {
    const s = this.status;
    let html = '';
    if (s.conflicts.length) {
      html += this.section('conflicts', t('gv.conflicts'), s.conflicts.length, '',
        sortFiles(s.conflicts).map((f) => this.fileRow(f, 'conflicts')).join(''));
    }
    if (s.staged.length) {
      html += this.section('staged', t('gv.staged'), s.staged.length,
        `<button class="icon-btn" data-act="unstage-all" title="${esc(t('gv.unstageAll'))}">${icon('minus')}</button>`,
        sortFiles(s.staged).map((f) => this.fileRow(f, 'staged')).join(''));
    }
    html += this.section('changes', t('gv.changes'), s.changes.length,
      s.changes.length ? `<button class="icon-btn" data-act="discard-all" title="${esc(t('gv.discardAll'))}">${icon('undo')}</button>
        <button class="icon-btn" data-act="stage-all" title="${esc(t('gv.stageAll'))}">${icon('plus')}</button>` : '',
      s.changes.length ? sortFiles(s.changes).map((f) => this.fileRow(f, 'changes')).join('') : `<p class="gv-empty">${esc(t('gv.noChanges'))}</p>`);
    html += this.section('stashes', t('gv.stashes'), s.stashes.length, '',
      s.stashes.map((st) => `
        <div class="gv-stash" data-index="${st.index}">
          ${icon('archive')}<span class="gv-fname">${esc(st.subject)}</span><span class="gv-fdir">${esc(ago(st.date))}</span>
        </div>`).join(''));
    const lists = this.el.querySelector('.gv-lists');
    const scroll = lists.scrollTop;
    lists.innerHTML = html;
    lists.scrollTop = scroll;
  }

  // ---------------------------------------------------------------- right side

  renderDetail() {
    const right = this.el.querySelector('.gv-right');
    if (this.detail.mode === 'diff' && this.detail.file) return; // the diff renders itself
    if (!right.querySelector('.gv-blist')) {
      right.innerHTML = `
        <div class="gv-detail-head">
          <span class="gv-title">${esc(t('gv.branches'))}</span>
          <input class="gv-filter" placeholder="${esc(t('gv.filter'))}" spellcheck="false">
        </div>
        <div class="gv-gone hidden"></div>
        <div class="gv-blist"></div>`;
      right.querySelector('.gv-filter').value = this.filter;
    }
    this.renderBranchList();
  }

  renderBranchList() {
    const right = this.el.querySelector('.gv-right');
    const list = right.querySelector('.gv-blist');
    if (!list) return;
    const { local = [], remote = [] } = this.branchData || {};
    const f = this.filter;
    const match = (n) => !f || n.toLowerCase().includes(f);
    const gone = local.filter((b) => b.gone);
    const banner = right.querySelector('.gv-gone');
    banner.classList.toggle('hidden', !gone.length);
    if (gone.length) {
      banner.innerHTML = `${icon('trash')}<span>${esc(t('gv.goneBanner', { n: gone.length }))}: <b>${gone.map((b) => esc(b.name)).join(', ')}</b></span>
        <button class="scope-btn danger" data-act="delete-gone" ${this.deletingGone ? 'disabled' : ''}>${esc(t('gv.goneDelete'))}</button>`;
    }
    const here = (wt) => wt && insidePath(this.dir, wt);
    // in a folder only the last part of the name shows; the whole name is its tooltip
    const nameEl = (full, leaf) => `<span class="gv-brname"${leaf !== full ? ` title="${esc(full)}"` : ''}>${esc(leaf)}</span>`;
    const localRows = this.renderTree(branchTree(local.filter((b) => match(b.name)), (b) => b.name), 'local:', 0, (b, leaf, d) => {
      // incoming and outgoing commits are counted in the header, for the branch you are on
      const badges = [];
      const removing = isRemoving(b.worktree);
      if (removing) badges.push(`<span class="gv-badge" title="${esc(b.worktree)}"><span class="spinner"></span>${esc(t('wv.removingWt'))}</span>`);
      else if (b.worktree && !here(b.worktree)) badges.push(`<span class="gv-badge wt" title="${esc(b.worktree)}">${icon('worktree')}${esc(t('gv.inWorktree', { name: basename(b.worktree) }))}</span>`);
      return `
        <div class="gv-br ${b.current ? 'current' : ''} ${removing ? 'removing' : ''}" ${removing ? 'aria-busy="true"' : ''} data-kind="local" data-branch="${esc(b.name)}" style="--d: ${d}">
          ${branchIcon(b.upstream && !b.gone ? 'up' : null, b.gone ? t('gv.gone.title') : b.upstream ? t('gv.tracked', { up: b.upstream }) : t('gv.localOnly'))}${nameEl(b.name, leaf)}${badges.join('')}
          <span class="gv-brdate" title="${esc(b.subject)}">${esc(ago(b.date))}</span>
          <button class="icon-btn gv-brmore" data-act="branch-menu" title="${esc(t('gv.more'))}">${icon('more')}</button>
        </div>`;
    });
    // remote branches grouped by remote, like remotes/origin in Visual Studio
    const byRemote = new Map();
    for (const r of remote.filter((x) => match(x.name))) {
      const name = r.name.split('/')[0];
      if (!byRemote.has(name)) byRemote.set(name, []);
      byRemote.get(name).push(r);
    }
    const remoteHtml = [...byRemote].map(([name, rows]) => {
      // a filter searches them even when collapsed
      const open = this.openRemotes.has(name) || !!f;
      return `
      <div class="gv-group toggle ${open ? 'open' : ''}" data-act="toggle-remote" data-remote="${esc(name)}">${icon('chevron-down')}${icon('download')}${esc(name)}<span class="gv-group-n">${rows.length}</span></div>
      ${open ? this.renderTree(branchTree(rows, (r) => r.name.slice(name.length + 1)), `remote:${name}/`, 0, (r, leaf, d) => `
        <div class="gv-br remote" data-kind="remote" data-branch="${esc(r.name)}" style="--d: ${d}">
          ${branchIcon('remote', t('gv.remoteBranch'))}${nameEl(r.name, leaf)}
          <span class="gv-brdate" title="${esc(r.subject)}">${esc(ago(r.date))}</span>
          <button class="icon-btn gv-brmore" data-act="branch-menu" title="${esc(t('gv.more'))}">${icon('more')}</button>
        </div>`) : ''}`;
    }).join('');
    list.innerHTML = `<div class="gv-group">${icon('folder')}${esc(t('gv.local'))}</div>${localRows}${remoteHtml}`;
  }

  // rows of a branch folder tree; a filter opens every folder with a match
  renderTree(node, scope, d, row) {
    let html = '';
    const name = (k) => k.name ?? k.leaf;
    for (const kid of [...node.kids.values()].sort((a, b) => name(a).localeCompare(name(b), undefined, { sensitivity: 'base' }))) {
      if (kid.branch) { html += row(kid.branch, kid.leaf, d); continue; }
      const key = scope + kid.path;
      const open = !!this.filter || (this.folders.get(key) ?? !!kid.current);
      html += `
        <div class="gv-folder ${open ? 'open' : ''}" data-act="toggle-folder" data-folder="${esc(key)}" style="--d: ${d}">
          ${icon('chevron-down')}${icon('folder')}<span class="gv-brname">${esc(kid.name)}</span><span class="gv-group-n">${kid.n}</span>
        </div>`;
      if (open) html += this.renderTree(kid, scope, d + 1, row);
    }
    return html;
  }

  async showDiff(file, sec) {
    this.detail = { mode: 'diff', file: { ...file, sec } };
    this.renderLists();
    const right = this.el.querySelector('.gv-right');
    const staged = sec === 'staged';
    const r = await api.gitDiff(this.dir, { path: file.path, staged, status: file.status });
    if (this.detail.file?.path !== file.path) return; // another file was clicked meanwhile
    const text = r.ok || r.out ? r.out : '';
    const binary = /^Binary files /m.test(text);
    const rows = binary ? [] : parseDiff(text);
    const d = renderDiff(rows, file.path);
    const removed = rows.filter((x) => x.t === '-').length;
    const added = rows.filter((x) => x.t === '+').length;
    const name = file.path.split('/').pop();
    const oldName = (file.orig || file.path).split('/').pop();
    // "user.js (HEAD) → user.js (working tree)", as Visual Studio names the two sides
    const left = file.status === '?' || file.status === 'A' ? '' : `<b>${esc(oldName)}</b> (${esc(!staged && this.status.staged.some((f) => f.path === file.path) ? t('gv.side.index') : 'HEAD')})`;
    const rightSide = file.status === 'D' ? '' : `<b>${esc(name)}</b> (${esc(staged ? t('gv.side.index') : t('gv.side.work'))})`;
    right.innerHTML = `
      <div class="gv-detail-head">
        <button class="icon-btn" data-act="back" title="${esc(t('gv.back'))}">${icon('arrow-left')}</button>
        <span class="gv-title" dir="ltr">${esc(file.path)}</span>
      </div>
      <div class="gv-diffbar">
        <button class="icon-btn" data-act="prev-change" title="${esc(t('gv.prevChange'))}" ${d.blocks.length ? '' : 'disabled'}>${icon('arrow-up')}</button>
        <button class="icon-btn" data-act="next-change" title="${esc(t('gv.nextChange'))}" ${d.blocks.length ? '' : 'disabled'}>${icon('arrow-down')}</button>
        <span class="gv-nchanges">${esc(t('gv.nChanges', { n: d.blocks.length }))}</span>
        <span class="gv-cnt del">−${removed}</span><span class="gv-cnt add">+${added}</span>
      </div>
      <div class="gv-diffname" dir="ltr">${[left, rightSide].filter(Boolean).join(' <span class="arrow">→</span> ')}</div>
      <div class="gv-diffwrap">
        <div class="gv-diff">${binary ? `<p class="gv-empty">${esc(t('gv.binary'))}</p>` : rows.length ? d.html : `<p class="gv-empty">${esc(t('gv.diffEmpty'))}</p>`}</div>
        <div class="gv-ruler">${d.blocks.map((b, i) => `<span class="${b.kind}" data-goto="${i}" style="top:${(b.row / d.total) * 100}%;height:max(3px, ${(b.len / d.total) * 100}%)"></span>`).join('')}</div>
      </div>`;
    this.blockIndex = -1;
    this.blockCount = d.blocks.length;
    if (d.blocks.length) this.gotoBlock(0);
  }

  // scrolls a change block into view, a few lines below the top, like Visual Studio's arrows
  gotoBlock(i) {
    const view = this.el.querySelector('.gv-diff');
    const row = view?.querySelector(`[data-block="${i}"]`);
    if (!row) return;
    this.blockIndex = i;
    view.scrollTop = Math.max(0, row.offsetTop - view.clientHeight / 3);
  }

  // ---------------------------------------------------------------- events

  fileFromRow(row) {
    const s = this.status;
    const sec = row.dataset.sec;
    const list = sec === 'staged' ? s.staged : sec === 'changes' ? s.changes : s.conflicts;
    return list.find((f) => f.path === row.dataset.path);
  }

  async onClick(e) {
    const act = e.target.closest('[data-act]')?.dataset.act;
    const row = e.target.closest('.gv-file');
    const s = this.status;
    switch (act) {
      case 'info-close': e.target.closest('.gv-info').classList.add('hidden'); return;
      case 'pick-branch': return this.branchPicker(e.target.closest('.gv-branch'));
      case 'fetch': return this.run('fetch', {}, t('gv.ok.fetch'));
      case 'pull': return this.run('pull', {}, t('gv.ok.pull'));
      case 'push': return this.run('push', {}, t('gv.ok.push'));
      case 'sync': return this.run('sync', {}, t('gv.ok.sync'));
      case 'more': {
        const r = e.target.closest('button').getBoundingClientRect();
        return showMenu(r.left, r.bottom + 4, [
          { icon: 'archive', label: t('gv.stashAll'), action: () => this.stashAll() },
          'sep',
          { icon: 'worktree', label: t('gv.wtTitle'), action: () => openRepoView('worktrees', this.dir) },
        ]);
      }
      case 'commit': return this.commit();
      case 'commit-more': {
        const what = s?.staged.length ? t('gv.commitStaged') : t('gv.commitAll');
        const r = e.target.closest('button').getBoundingClientRect();
        const can = !this.el.querySelector('.gv-commit').disabled;
        return showMenu(r.left, r.bottom + 4, [
          ...(can ? [
            { icon: 'arrow-up', label: t('gv.commitPush', { what }), action: () => this.commit('push') },
            { icon: 'refresh', label: t('gv.commitSync', { what }), action: () => this.commit('sync') },
            'sep'] : []),
          { icon: 'archive', label: t('gv.stashAll'), action: () => this.stashAll() },
        ]);
      }
      case 'toggle-folder': {
        if (this.filter) return; // the filter keeps them open
        const el = e.target.closest('[data-folder]');
        this.folders.set(el.dataset.folder, !el.classList.contains('open'));
        localStorage.setItem('gvFolders', JSON.stringify([...this.folders]));
        return this.renderBranchList();
      }
      case 'toggle-remote': {
        const name = e.target.closest('[data-remote]').dataset.remote;
        if (this.openRemotes.has(name)) this.openRemotes.delete(name); else this.openRemotes.add(name);
        localStorage.setItem('gvRemotesOpen', JSON.stringify([...this.openRemotes]));
        return this.renderBranchList();
      }
      case 'toggle-sec': {
        if (e.target.closest('.gv-sec-actions')) return;
        const id = e.target.closest('[data-sec]').dataset.sec;
        if (this.collapsed.has(id)) this.collapsed.delete(id); else this.collapsed.add(id);
        localStorage.setItem('gvCollapsed', JSON.stringify([...this.collapsed]));
        return this.renderLists();
      }
      case 'stage': return this.run('stage', { paths: [this.fileFromRow(row).path] });
      case 'unstage': return this.run('unstage', { paths: [this.fileFromRow(row).path] });
      case 'discard': return this.discard([this.fileFromRow(row)]);
      case 'stage-all': return this.run('stageAll');
      case 'unstage-all': return this.run('unstageAll');
      case 'discard-all': return this.discard(s.changes);
      case 'back': this.detail = { mode: 'branches', file: null }; this.el.querySelector('.gv-right').innerHTML = ''; this.renderLists(); return this.renderDetail();
      case 'prev-change': return this.gotoBlock((this.blockIndex - 1 + this.blockCount) % this.blockCount);
      case 'next-change': return this.gotoBlock((this.blockIndex + 1) % this.blockCount);
      case 'delete-gone': return this.deleteGone();
      case 'branch-menu': {
        const br = e.target.closest('.gv-br');
        const r = e.target.closest('button').getBoundingClientRect();
        return this.branchMenu(br, r.left, r.bottom + 4);
      }
      default:
    }
    if (row && !e.target.closest('button')) {
      const f = this.fileFromRow(row);
      if (f) this.showDiff(f, row.dataset.sec);
      return;
    }
    const mark = e.target.closest('[data-goto]');
    if (mark) return this.gotoBlock(Number(mark.dataset.goto));
    const stash = e.target.closest('.gv-stash');
    if (stash) this.stashMenu(Number(stash.dataset.index), e.clientX, e.clientY);
  }

  onDblClick(e) {
    const br = e.target.closest('.gv-br');
    if (br && !e.target.closest('button')) this.switchTo(br.dataset.branch, br.dataset.kind === 'remote');
  }

  onContext(e) {
    const row = e.target.closest('.gv-file');
    const br = e.target.closest('.gv-br');
    const stash = e.target.closest('.gv-stash');
    if (!row && !br && !stash) return;
    e.preventDefault();
    if (br) return this.branchMenu(br, e.clientX, e.clientY);
    if (stash) return this.stashMenu(Number(stash.dataset.index), e.clientX, e.clientY);
    const f = this.fileFromRow(row);
    const sec = row.dataset.sec;
    const abs = `${this.status.root}\\${f.path.replace(/\//g, '\\')}`;
    showMenu(e.clientX, e.clientY, [
      ...(sec === 'staged' ? [{ icon: 'minus', label: t('gv.unstage'), action: () => this.run('unstage', { paths: [f.path] }) }] : []),
      ...(sec === 'changes' ? [
        { icon: 'plus', label: t('gv.stage'), action: () => this.run('stage', { paths: [f.path] }) },
        { icon: 'undo', label: t('gv.discard'), danger: true, action: () => this.discard([f]) }] : []),
      'sep',
      { icon: 'copy', label: t('gv.copyPath'), action: () => api.writeClipboard(abs) },
      { icon: 'folder', label: t('gv.showInFolder'), action: () => api.showInFolder(abs) },
    ]);
  }

  // ---------------------------------------------------------------- actions

  async commit(then) {
    const btn = this.el.querySelector('.gv-commit');
    if (btn.disabled) return;
    const s = this.status;
    const r = await this.run('commit', { message: this.msg.value.trim(), amend: this.amend.checked, all: !s.staged.length, then },
      then === 'push' ? t('gv.ok.push') : then === 'sync' ? t('gv.ok.sync') : t('gv.ok.commit'));
    if (r.ok || (then && !/nothing to commit/.test(r.err))) { this.msg.value = ''; this.amend.checked = false; }
    this.renderCommitButton();
  }

  stashAll() { return this.run('stash', { message: this.msg.value.trim() }, t('gv.ok.stash')); }

  async discard(files) {
    if (!files.length) return;
    const ok = await gvDialog({
      title: t('gv.discard.title'),
      body: esc(t('gv.discard.body', { n: files.length })),
      list: files.length <= 8 ? files.map((f) => f.path) : null,
      buttons: [{ label: t('gv.discard.ok'), kind: 'danger primary', value: true }, { label: t('gv.cancel'), value: null }],
    });
    if (ok) this.run('discard', { items: files.map((f) => ({ path: f.path, status: f.status })) });
  }

  stashMenu(index, x, y) {
    showMenu(x, y, [
      { icon: 'undo', label: t('gv.stashPop'), action: () => this.run('stashPop', { index }) },
      { icon: 'copy', label: t('gv.stashApply'), action: () => this.run('stashApply', { index }) },
      'sep',
      { icon: 'trash', label: t('gv.stashDrop'), danger: true, action: () => this.run('stashDrop', { index }) },
    ]);
  }

  branchMenu(row, x, y) {
    const name = row.dataset.branch;
    const remote = row.dataset.kind === 'remote';
    const b = !remote && this.branchData.local.find((l) => l.name === name);
    const items = [];
    const removing = !!b && isRemoving(b.worktree); // neither switched to nor deleted twice meanwhile
    if (!removing && (!b || !b.current)) items.push({ icon: 'check', label: t('gv.checkout'), action: () => this.switchTo(name, remote) });
    items.push({ icon: 'plus', label: t('gv.newFrom'), action: () => this.newBranch(name) });
    if (b && b.worktree && !removing && !insidePath(this.dir, b.worktree)) {
      items.push({ icon: 'terminal', label: t('gv.openWorktree'), action: () => launch(b.worktree, 'shell') });
    }
    if (b && !b.current && !removing) items.push('sep', { icon: 'trash', label: t('gv.deleteBranch'), danger: true, action: () => this.deleteBranch(b) });
    if (remote) items.push('sep', { icon: 'trash', label: t('gv.deleteRemote'), danger: true, action: () => this.deleteRemote(name) });
    showMenu(x, y, items);
  }

  // local branches only, as in Visual Studio 2026: remote branches are in the list next to it
  async branchPicker(anchor) {
    const r = anchor.getBoundingClientRect();
    const { local = [] } = this.branchData || {};
    showMenu(r.left, r.bottom + 4, [
      { icon: 'plus', label: t('gv.newBranch') + ' …', action: () => this.newBranch(this.status?.branch || 'HEAD') },
      'sep',
      ...local.map((b) => ({
        iconHtml: branchIcon(b.upstream && !b.gone ? 'up' : null, b.gone ? t('gv.gone.title') : b.upstream ? t('gv.tracked', { up: b.upstream }) : t('gv.localOnly')),
        cls: `branch ${b.current ? 'current' : ''}`, label: b.name, action: () => { if (!b.current) this.switchTo(b.name, false); },
      })),
    ]);
  }

  async switchTo(branch, remote) {
    const s = this.status;
    const dirty = s.staged.length + s.changes.length;
    let mode = 'bring';
    if (dirty) {
      mode = await gvDialog({
        title: t('gv.switch.title', { branch }),
        body: esc(t('gv.switch.body', { n: dirty })),
        buttons: [
          { label: t('gv.switch.bring'), kind: 'primary', value: 'bring' },
          { label: t('gv.switch.stash'), value: 'stash' },
          { label: t('gv.switch.discard'), kind: 'danger', value: 'discard' },
          { label: t('gv.cancel'), value: null },
        ],
      });
      if (!mode) return;
    }
    this.setBusy('switch');
    await repoFetchDone(this.dir);
    let r = await api.gitOp(this.dir, 'switch', { branch, remote, mode });
    this.setBusy(null);
    if (!r.ok && mode === 'bring' && /overwritten|would be overwritten|commit your changes or stash/i.test(r.err)) {
      const again = await gvDialog({
        title: t('gv.switch.title', { branch }),
        body: esc(t('gv.switch.conflict', { branch })),
        buttons: [{ label: t('gv.switch.stash'), kind: 'primary', value: true }, { label: t('gv.cancel'), value: null }],
      });
      if (!again) { await this.refresh(); return; }
      r = await api.gitOp(this.dir, 'switch', { branch, remote, mode: 'stash' });
    }
    if (r.ok) this.info(t('gv.ok.switch', { branch: remote ? branch.replace(/^[^/]+\//, '') : branch }));
    else this.error(r.err);
    await this.refresh();
    refreshGit(this.tab);
    for (const x of state.tabs) if (x !== this.tab && !x.view && insidePath(x.cwd, this.dir)) refreshGit(x);
    repoActionDone(this.dir);
  }

  async newBranch(base) {
    const { local = [], remote = [] } = this.branchData || {};
    const options = [...local.map((b) => b.name), ...remote.map((b) => b.name)];
    if (!options.includes(base)) options.unshift(base);
    const res = await gvDialog({
      title: t('gv.nb.title'),
      form: `
        <label class="gv-field"><span>${esc(t('gv.nb.name'))}</span><input type="text" class="gv-nb-name" spellcheck="false"></label>
        <label class="gv-field"><span>${esc(t('gv.nb.base'))}</span><select class="gv-nb-base">
          ${options.map((o) => `<option ${o === base ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>
        <label class="gv-check"><input type="checkbox" class="gv-nb-checkout" checked> ${esc(t('gv.nb.checkout'))}</label>`,
      buttons: [
        { label: t('gv.nb.create'), kind: 'primary', value: true,
          collect: (ov) => ({ name: ov.querySelector('.gv-nb-name').value.trim(), base: ov.querySelector('.gv-nb-base').value, checkout: ov.querySelector('.gv-nb-checkout').checked }) },
        { label: t('gv.cancel'), value: null },
      ],
    });
    if (!res || !res.name) return;
    this.run('createBranch', res, t('gv.ok.branch', { name: res.name }));
  }

  renderRemoving() { this.renderBranchList(); }

  showsWorktree(wt) { return this.branchData.local.some((b) => samePath(b.worktree, wt)); }

  async deleteBranch(b) {
    const wt = b.worktree && !insidePath(this.dir, b.worktree) ? b.worktree : null;
    const ok = await gvDialog({
      title: t('gv.del.title', { name: b.name }),
      body: esc(t('gv.del.body')) + (wt ? `<br><br>${esc(t('gv.del.worktree', { wt: basename(wt) }))}` : ''),
      form: await dirtyWorktreeNotes(this.dir, wt ? [wt] : []),
      buttons: [{ label: t('gv.del.ok'), kind: 'danger primary', value: true }, { label: t('gv.cancel'), value: null }],
    });
    if (!ok) return;
    // a branch checked out in a worktree cannot be deleted: that worktree goes first
    if (wt && !(await removeWorktree(this, wt))) return;
    let r = await this.run('deleteBranch', { name: b.name });
    if (!r.ok && /not fully merged/i.test(r.err)) {
      const force = await gvDialog({
        title: t('gv.del.title', { name: b.name }),
        body: esc(t('gv.del.unmerged', { name: b.name })),
        buttons: [{ label: t('gv.del.force'), kind: 'danger primary', value: true }, { label: t('gv.cancel'), value: null }],
      });
      if (force) r = await this.run('deleteBranch', { name: b.name, force: true });
    }
    if (r.ok) this.info(t('gv.ok.deleted', { n: 1 }));
  }

  async deleteRemote(name) {
    const ok = await gvDialog({
      title: t('gv.delRemote.title', { name }),
      body: esc(t('gv.delRemote.body')),
      buttons: [{ label: t('gv.del.ok'), kind: 'danger primary', value: true }, { label: t('gv.cancel'), value: null }],
    });
    if (ok) this.run('deleteRemoteBranch', { name }, t('gv.ok.deleted', { n: 1 }));
  }

  async deleteGone() {
    const gone = this.branchData.local.filter((b) => b.gone);
    const current = gone.find((b) => b.current);
    const doomed = gone.filter((b) => !b.current);
    const withWt = doomed.filter((b) => b.worktree && !insidePath(this.dir, b.worktree));
    if (!doomed.length) { if (current) this.info(t('gv.gone.current', { name: current.name }), 'warn'); return; }
    const ok = await gvDialog({
      title: t('gv.gone.title2'),
      body: esc(t('gv.gone.body')),
      list: doomed.map((b) => b.name + (b.worktree && !insidePath(this.dir, b.worktree) ? `  (${t('gv.inWorktree', { name: basename(b.worktree) })})` : '')),
      form: `${current ? `<p class="muted">${esc(t('gv.gone.current', { name: current.name }))}</p>` : ''}${withWt.length ? `<p class="muted">${esc(t('gv.gone.wt'))}</p>` : ''}${await dirtyWorktreeNotes(this.dir, withWt.map((b) => b.worktree))}`,
      buttons: [{ label: t('gv.goneDelete'), kind: 'danger primary', value: true }, { label: t('gv.cancel'), value: null }],
    });
    if (!ok) return;
    this.deletingGone = true;
    this.renderBranchList();
    const errors = [];
    let n = 0;
    for (const b of doomed) {
      const wt = b.worktree && !insidePath(this.dir, b.worktree) ? b.worktree : null;
      if (wt) {
        const w = await removeWorktreeFolder(this.dir, wt);
        if (!w.ok) { errors.push(`${b.name}: ${w.err}`); continue; }
      }
      const r = await api.gitOp(this.dir, 'deleteBranch', { name: b.name, force: true });
      if (r.ok) n++; else errors.push(`${b.name}: ${r.err}`);
    }
    this.deletingGone = false;
    await this.refresh();
    if (errors.length) this.error(errors.join(' · '));
    else this.info(t('gv.ok.deleted', { n }));
  }
}

// Warnings for worktrees about to be removed with a branch: their uncommitted files are lost.
async function dirtyWorktreeNotes(dir, paths) {
  if (!paths.length) return '';
  const { list = [] } = await api.gitWorktrees(dir);
  return list.filter((w) => w.dirty && paths.some((p) => samePath(p, w.path)))
    .map((w) => `<p class="gv-warn">${esc(t('gv.wtDirty', { wt: basename(w.path), n: w.dirty }))}</p>`).join('');
}

// ================================================================ diff, as in Visual Studio's inline view
// The whole file with the changes in place: one column of line numbers (the new file; removed lines
// have none), a "-"/"+" marker strip, red and green rows, and the changed words of a changed line
// framed. Above it the number of changes with arrows to step through them, right an overview ruler.

const DIFF_MAX = 20000;
// Syntax colors double the elements of a diff: about 0.011 ms per row to build and lay out (16,000 rows:
// 300 ms plain, 475 ms colored). Larger diffs stay plain, so a click on a file never waits much longer.
const SYNTAX_MAX = 5000;

// unified diff (with the whole file as context) -> rows { t: ' ' | '-' | '+', n, text }
function parseDiff(text) {
  const rows = [];
  let n = 0;
  let inHunk = false;
  for (const line of text.split('\n')) {
    const h = line.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (h) { n = +h[1]; inHunk = true; continue; }
    if (!inHunk || !line || line[0] === '\\') continue;
    const t = line[0];
    if (t === '+' || t === ' ') rows.push({ t, n: n++, text: line.slice(1) });
    else if (t === '-') rows.push({ t, n: null, text: line.slice(1) });
  }
  return rows;
}

// Changed words of a line pair, by the longest common sequence of words: [[start, end), ...] per side.
function wordDiff(a, b) {
  const ta = a.match(/\w+|\s+|[^\w\s]/g) || [];
  const tb = b.match(/\w+|\s+|[^\w\s]/g) || [];
  if (ta.length * tb.length > 160000) return null;
  const L = Array.from({ length: ta.length + 1 }, () => new Uint16Array(tb.length + 1));
  for (let i = ta.length - 1; i >= 0; i--) {
    for (let j = tb.length - 1; j >= 0; j--) L[i][j] = ta[i] === tb[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  }
  const sameA = new Array(ta.length).fill(false);
  const sameB = new Array(tb.length).fill(false);
  for (let i = 0, j = 0; i < ta.length && j < tb.length;) {
    if (ta[i] === tb[j]) { sameA[i++] = true; sameB[j++] = true; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++;
  }
  // lines with hardly anything in common are simply different lines: no frames
  const common = ta.filter((x, i) => sameA[i] && /\S/.test(x)).length;
  if (common < Math.max(ta.filter((x) => /\S/.test(x)).length, tb.filter((x) => /\S/.test(x)).length) * 0.3) return null;
  // frames around changed words; whitespace between two changed words stays inside one frame
  const ranges = (tok, same) => {
    const out = [];
    let pos = 0;
    let open = null;
    tok.forEach((x, i) => {
      if (/\S/.test(x)) {
        if (same[i]) open = null;
        else if (open) open[1] = pos + x.length;
        else out.push(open = [pos, pos + x.length]);
      }
      pos += x.length;
    });
    return out;
  };
  return [ranges(ta, sameA), ranges(tb, sameB)];
}

// a line with its syntax colors (toks) and the frames around changed words (ranges), both [start, end)
function paint(text, toks, ranges) {
  if (!text) return ' ';
  if (!toks?.length && !ranges?.length) return esc(text);
  const T = toks || [];
  const R = ranges || [];
  const cuts = new Set([0, text.length]);
  for (const [s, e] of T) { cuts.add(s); cuts.add(e); }
  for (const [s, e] of R) { cuts.add(s); cuts.add(e); }
  const pts = [...cuts].sort((a, b) => a - b);
  let out = '';
  let ti = 0;
  let ri = 0;
  let inFrame = false;
  for (let k = 0; k < pts.length - 1; k++) {
    const s = pts[k];
    while (ri < R.length && R[ri][1] <= s) ri++;
    const f = ri < R.length && R[ri][0] <= s;
    if (f !== inFrame) { out += f ? '<span class="wd">' : '</span>'; inFrame = f; }
    while (ti < T.length && T[ti][1] <= s) ti++;
    const cls = ti < T.length && T[ti][0] <= s ? T[ti][2] : '';
    const seg = esc(text.slice(s, pts[k + 1]));
    out += cls ? `<span class="sx-${cls}">${seg}</span>` : seg;
  }
  return inFrame ? out + '</span>' : out;
}

// syntax colors per row: each side of the file is read on its own, so a comment opened in a removed
// line does not color the added lines
function highlightRows(rows, path) {
  const oldRows = rows.filter((r) => r.t !== '+');
  const newRows = rows.filter((r) => r.t !== '-');
  const oldToks = highlightLines(oldRows.map((r) => r.text), path);
  if (!oldToks) return;
  const newToks = highlightLines(newRows.map((r) => r.text), path);
  oldRows.forEach((r, i) => { if (r.t === '-') r.tok = oldToks[i]; });
  newRows.forEach((r, i) => { r.tok = newToks[i]; });
}

// rows -> html, plus the change blocks (first row index, length, kind) for navigation and the ruler
function renderDiff(rows, path) {
  const blocks = [];
  const html = [];
  const shown = rows.slice(0, DIFF_MAX);
  if (shown.length <= SYNTAX_MAX) highlightRows(shown, path);
  for (let i = 0; i < shown.length;) {
    const r = shown[i];
    if (r.t === ' ') { html.push(`<div class="dl"><span class="ln">${r.n}</span><span class="mk"></span><span class="tx">${paint(r.text, r.tok)}</span></div>`); i++; continue; }
    // a change block: its removed rows, then its added rows; the n-th removed pairs with the n-th added
    const start = i;
    const del = [];
    const add = [];
    while (i < shown.length && shown[i].t === '-') del.push(shown[i++]);
    while (i < shown.length && shown[i].t === '+') add.push(shown[i++]);
    blocks.push({ row: start, len: i - start, kind: del.length && add.length ? 'mod' : del.length ? 'del' : 'add' });
    const pairs = del.map((d, k) => (add[k] ? wordDiff(d.text, add[k].text) : null));
    del.forEach((d, k) => html.push(`<div class="dl del" ${k ? '' : `data-block="${blocks.length - 1}"`}><span class="ln"></span><span class="mk">-</span><span class="tx">${paint(d.text, d.tok, pairs[k]?.[0])}</span></div>`));
    add.forEach((a, k) => html.push(`<div class="dl add" ${k || del.length ? '' : `data-block="${blocks.length - 1}"`}><span class="ln">${a.n}</span><span class="mk">+</span><span class="tx">${paint(a.text, a.tok, pairs[k]?.[1])}</span></div>`));
  }
  if (rows.length > DIFF_MAX) html.push(`<div class="dl cut">${esc(t('gv.diffCut'))}</div>`);
  return { html: html.join(''), blocks, total: shown.length };
}

// Sessions that keep the folder dir in use, which stops Windows from deleting it: those in it, those started in it
// (PowerShell's process stays there whatever folder its prompt shows), and Git views of it, which run git there.
const sessionsIn = (dir) => state.tabs.filter((x) => insidePath(x.cwd, dir) || insidePath(x.startCwd, dir));

// Worktrees being deleted, by lower-case path. A large one takes minutes, so nothing waits for it: every view shows
// the state in the worktree's or branch's row, and the rest of the repository stays usable.
const removingWts = new Set();
const isRemoving = (wt) => !!wt && removingWts.has(wt.toLowerCase());

// Worktrees and Git views, which show the state
const repoViews = () => state.tabs.filter((x) => x.view && x.controller && !x.controller.loading).map((x) => x.controller);

async function removeWorktreeFolder(dir, wt) {
  const key = wt.toLowerCase();
  removingWts.add(key);
  const sessions = sessionsIn(wt);
  sessions.forEach((x) => closeTab(x.id));
  for (const v of repoViews()) v.renderRemoving();
  let r;
  try {
    if (sessions.length) await new Promise((res) => setTimeout(res, 700)); // let their processes end
    r = await api.gitOp(dir, 'removeWorktree', { path: wt });
  } catch (e) {
    r = { ok: false, err: e.message };
  }
  // a folder that is gone keeps its state until the views have the new list, so its row never looks usable again
  if (!r.ok) removingWts.delete(key);
  await Promise.all(repoViews().filter((v) => v.showsWorktree(wt)).map((v) => v.refresh()));
  removingWts.delete(key);
  if (r.ok) state.config.recent = Object.fromEntries(Object.entries(state.config.recent || {}).filter(([d]) => !insidePath(d, wt)));
  return r;
}

// the same for one worktree, with the failure in the view's info bar
async function removeWorktree(view, wt) {
  const r = await removeWorktreeFolder(view.dir, wt);
  if (!r.ok) view.info(t('wv.err.removed', { name: basename(wt), err: r.err }), 'error');
  return r.ok;
}

// ================================================================ Worktrees view

class WorktreesView extends ViewBase {
  constructor(tab) {
    super(tab);
    this.list = [];
    this.el.classList.add('wv');
    this.el.innerHTML = `
      <div class="wv-head">
        <div class="wv-heading">
          <h2>${esc(t('gv.wtTitle'))}</h2>
          <div class="wv-repo" dir="ltr">${esc(prettyPath(this.dir))}</div>
        </div>
        <button class="scope-btn hidden" data-act="prune" title="${esc(t('wv.prune.title'))}">${icon('trash')}${esc(t('wv.prune'))}</button>
        <button class="icon-btn" data-act="refresh" title="${esc(t('wv.refresh'))}">${icon('refresh')}</button>
      </div>
      <div class="gv-info hidden"></div>
      <div class="wv-list">
        <div class="wv-item">
          <div class="wv-icon"></div>
          <div class="wv-main">
            <div class="wv-name"><span class="skel" style="width: 140px"></span></div>
            <div class="wv-branch"><span class="skel" style="width: 84px"></span></div>
            <div class="wv-path"><span class="skel" style="width: 240px"></span></div>
          </div>
        </div>
      </div>`;
    this.loading = true;
    this.el.classList.add('loading');
    this.el.addEventListener('click', (e) => this.onClick(e));
  }

  async refresh() {
    if (this.loading) return; // openRepoView brings the first data
    this.show(await api.gitWorktrees(this.dir));
  }

  show(r) {
    this.loading = false;
    this.el.classList.remove('loading');
    this.el.querySelector('.wv-repo').textContent = prettyPath(this.dir); // the repository's main folder, known now
    this.list = r.list || [];
    if (r.error) this.error(r.error);
    this.render();
  }

  render() {
    const listEl = this.el.querySelector('.wv-list');
    const orphans = this.list.filter((w) => (w.prunable || w.missing) && !isRemoving(w.path));
    this.el.querySelector('[data-act="prune"]').classList.toggle('hidden', !orphans.length);
    const rows = this.list.slice().sort((a, b) => (b.main - a.main) || basename(a.path).localeCompare(basename(b.path)));
    listEl.innerHTML = rows.map((w) => {
      const name = basename(w.path);
      const chips = [];
      const removing = isRemoving(w.path);
      const missing = !removing && (w.missing || w.prunable);
      if (removing) chips.push(`<span class="gv-badge">${esc(t('wv.removing'))}</span>`);
      else if (missing) chips.push(`<span class="gv-badge gone">${esc(t('wv.missing'))}</span>`);
      else {
        chips.push(w.dirty ? `<span class="gv-badge warn">${esc(t('wv.dirty', { n: w.dirty }))}</span>` : `<span class="gv-badge ok">${esc(t('wv.clean'))}</span>`);
        if (w.ahead) chips.push(`<span class="gv-badge">${esc(t('wv.ahead', { n: w.ahead }))}</span>`);
        else if (w.branch && !w.upstream && !w.main) chips.push(`<span class="gv-badge">${esc(t('wv.noUpstream'))}</span>`);
      }
      if (w.locked && !removing) chips.push(`<span class="gv-badge">${esc(t('wv.locked'))}</span>`);
      const sessions = state.tabs.filter((x) => !x.view && insidePath(x.cwd, w.path)).length;
      return `
        <div class="wv-item ${w.main ? 'main' : ''} ${missing ? 'missing' : ''} ${removing ? 'removing' : ''}" ${removing ? 'aria-busy="true"' : ''} data-path="${esc(w.path)}">
          <div class="wv-icon">${removing ? '<span class="spinner"></span>' : icon(w.main ? 'folder' : 'worktree')}</div>
          <div class="wv-main">
            <div class="wv-name">${esc(name)}${w.main ? `<span class="gv-badge accent">${esc(t('wv.main'))}</span>` : ''}${sessions ? `<span class="wv-sessions" title="${esc(String(sessions))}">${icon('terminal')}${sessions}</span>` : ''}</div>
            <div class="wv-branch">${icon('branch')}<span>${esc(w.branch || (w.head ? `@${w.head}` : ''))}</span></div>
            <div class="wv-path" dir="ltr">${esc(w.path)}</div>
          </div>
          <div class="wv-state">
            <div class="wv-chips">${chips.join('')}</div>
            ${w.subject ? `<div class="wv-last"><span class="wv-subject">${esc(w.subject)}</span><span>${esc(ago(w.date))}</span></div>` : ''}
          </div>
          <div class="wv-actions">
            ${missing ? '' : `
              <button class="icon-btn" data-act="shell" title="${esc(t('wv.shell'))}">${icon('terminal')}</button>
              <button class="icon-btn" data-act="agent" title="${esc(t('wv.agent', { agent: agentName() }))}">${icon(kindIcon(defaultAgent()))}</button>
              <button class="icon-btn" data-act="explorer" title="${esc(t('wv.explorer'))}">${icon('folder')}</button>`}
            ${w.main ? '' : `<button class="icon-btn danger" data-act="delete" title="${esc(t('wv.delete'))}">${icon('trash')}</button>`}
          </div>
        </div>`;
    }).join('') + (this.list.length <= 1 ? `<p class="gv-empty">${esc(t('wv.none'))}</p>` : '');
  }

  async onClick(e) {
    const act = e.target.closest('[data-act]')?.dataset.act;
    const item = e.target.closest('.wv-item');
    const w = item && this.list.find((x) => x.path === item.dataset.path);
    switch (act) {
      case 'info-close': e.target.closest('.gv-info').classList.add('hidden'); return;
      case 'refresh': return this.refresh();
      case 'prune': {
        const r = await this.run('pruneWorktrees', {}, t('wv.ok.pruned'));
        return r;
      }
      case 'shell': return launch(w.path, 'shell');
      case 'agent': return launch(w.path, 'agent', defaultAgent());
      case 'explorer': return api.openExplorer(w.path);
      case 'delete': return this.remove(w);
      default:
    }
  }

  renderRemoving() { this.render(); }

  showsWorktree(wt) { return this.list.some((w) => samePath(w.path, wt)); }

  async remove(w) {
    const name = basename(w.path);
    const sessions = sessionsIn(w.path).length;
    const notes = [];
    if (w.dirty) notes.push(`<p class="gv-warn">${esc(t('wv.del.dirty', { n: w.dirty }))}</p>`);
    if (sessions) notes.push(`<p class="muted">${esc(t('wv.del.sessions', { n: sessions }))}</p>`);
    const ok = await gvDialog({
      title: t('wv.del.title', { name }),
      body: esc(t('wv.del.body', { path: w.path, branch: w.branch || w.head || '' })),
      form: notes.join(''),
      buttons: [{ label: t('wv.del.ok'), kind: 'danger primary', value: true }, { label: t('gv.cancel'), value: null }],
    });
    if (!ok) return;
    if (await removeWorktree(this, w.path)) this.info(t('wv.ok.removed', { name }));
  }
}

// ================================================================ entry points (renderer.js)

const VIEWS = { git: GitView, worktrees: WorktreesView };

// Opens the Git or Worktrees session of the repository dir is in; an open one is brought forward.
// The tab opens at once in its loading state. Its data comes with the status in one round of git starts, each
// of which costs 100-300 ms on Windows with a virus scanner; both work from any folder of the repository.
async function openRepoView(kind, dir) {
  // a view of this repository that is open already, found without git when the folder's repository is known
  const known = state.tabs.find((x) => samePath(x.cwd, dir) && x.git?.root)?.git.root;
  const open = known && state.tabs.find((x) => x.view === kind && samePath(x.cwd, known));
  if (open) { activateTab(open.id); return open; }
  const before = state.activeId;
  return loadRepoView(openViewTab({ kind, cwd: dir }), before);
}

// before: the tab to go back to when there is nothing to show
async function loadRepoView(tab, before) {
  const { view: kind, cwd: dir } = tab;
  const [st, data] = await Promise.all([api.gitStatus(dir), kind === 'worktrees' ? api.gitWorktrees(dir) : api.gitBranches(dir)]);
  if (!state.tabs.includes(tab)) return null; // closed while loading
  const root = st?.repo && (kind === 'worktrees' ? st.mainRoot : st.root);
  const other = root && state.tabs.find((x) => x !== tab && x.view === kind && samePath(x.cwd, root));
  if (!root || other) {
    closeTab(tab.id);
    const back = other || state.tabs.find((x) => x.id === before);
    if (back) activateTab(back.id);
    return other || null;
  }
  tab.cwd = tab.startCwd = tab.controller.dir = root;
  tab.controller.show(kind === 'worktrees' ? data : { status: st, branches: data });
  renderTabs();
  updateTopbar();
  return tab;
}

function mountView(tab) {
  tab.controller = new VIEWS[tab.view](tab);
}

// placeholder rows while a view loads, shaped like the rows that follow
const skelRows = (n, cls = 'skel-row') => Array.from({ length: n }, (_, i) =>
  `<div class="${cls}"><span class="skel" style="width: ${[58, 44, 66, 50][i % 4]}%"></span></div>`).join('');
