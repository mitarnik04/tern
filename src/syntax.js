'use strict';

// Syntax colors for the diff view: a small line tokenizer, no library. It carries block comments and
// multi-line strings from line to line, which is all a diff needs to read well; the colors come from
// the theme's ANSI palette (--syn-* in applyTheme). Unknown file types stay plain.

(() => {
  const words = (s) => new Set(s.split(' '));

  const C_LIKE = {
    line: ['//'], block: ['/*', '*/'], quotes: ['"'],
    extra: [["'(?:[^'\\\\\\n]|\\\\.)'", 'str']], // char literals only: Rust lifetimes ('a) must not open a string
    multi: [['`', '`']],
    kw: words('if else for while do switch case default break continue return goto struct class enum union typedef const static extern volatile void int char short long float double unsigned signed bool auto namespace using public private protected internal virtual override abstract sealed new delete this base try catch finally throw throws import package interface extends implements func fn let mut pub impl trait match use mod var val fun go defer chan select type map range async await yield string object'),
    lit: words('true false null nil None NULL nullptr'),
  };

  const LANGS = {
    js: {
      line: ['//'], block: ['/*', '*/'], quotes: ['"', "'"], multi: [['`', '`']],
      kw: words('break case catch class const continue debugger default delete do else export extends finally for from function if import in instanceof let new of return static super switch this throw try typeof var void while with yield async await as implements interface type enum declare readonly private protected public abstract namespace keyof satisfies'),
      lit: words('true false null undefined NaN Infinity'),
    },
    json: { quotes: ['"'], extra: [['"(?:[^"\\\\]|\\\\.)*"(?=\\s*:)', 'prop']], lit: words('true false null') },
    css: {
      block: ['/*', '*/'], quotes: ['"', "'"], ident: '-?[A-Za-z_][\\w-]*',
      extra: [['#[\\da-fA-F]{3,8}\\b', 'num'], ['@[\\w-]+', 'kw'], ['-{0,2}[A-Za-z][\\w-]*(?=:\\s)', 'prop']],
    },
    py: {
      line: ['#'], quotes: ['"', "'"], multi: [['"""', '"""'], ["'''", "'''"]],
      kw: words('and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case self'),
      lit: words('True False None'),
    },
    php: {
      line: ['//', '#'], block: ['/*', '*/'], quotes: ['"', "'"], vars: '\\$\\w+',
      kw: words('abstract and array as break case catch class clone const continue declare default do echo else elseif empty enum extends final finally fn for foreach function global if implements include include_once instanceof interface isset list match namespace new or private protected public readonly require require_once return static switch throw trait try unset use var while yield self parent'),
      lit: words('true false null'), ci: true,
    },
    ps1: {
      line: ['#'], block: ['<#', '#>'], quotes: ['"', "'"], multi: [['@"', '"@'], ["@'", "'@"]],
      vars: '\\$[\\w:]+', ident: '-?[A-Za-z_][\\w-]*',
      kw: words('begin break catch class continue data do dynamicparam else elseif end enum exit filter finally for foreach function if in param process return switch throw trap try until using while -eq -ne -gt -ge -lt -le -like -notlike -match -notmatch -and -or -not -xor -contains -notcontains -in -notin -replace -split -join -is -isnot -as'),
      lit: words('$true $false $null'), ci: true,
    },
    sh: {
      line: ['#'], quotes: ['"', "'"], vars: '\\$\\{?\\w+\\}?',
      kw: words('if then else elif fi for while until do done case esac in function return local export readonly break continue exit'),
    },
    sql: {
      line: ['--'], block: ['/*', '*/'], quotes: ["'"], ci: true,
      kw: words('select from where and or not insert into values update set delete create table alter drop index primary key foreign references join left right inner outer on as group by order having limit offset distinct union all case when then else end begin commit rollback if exists default integer text real blob varchar unique'),
      lit: words('null true false'),
    },
    yaml: { line: ['#'], quotes: ['"', "'"], extra: [['[\\w.-]+(?=:(?:\\s|$))', 'prop']], lit: words('true false null yes no on off') },
    markup: {
      block: ['<!--', '-->'],
      extra: [['</?[\\w:.-]+|/?>', 'tag'], ['[\\w:.-]+(?==)', 'attr'], ['(?<==)"[^"]*"|(?<==)\'[^\']*\'', 'str']],
      ident: null,
    },
    md: { extra: [['^#{1,6} .*', 'kw'], ['`[^`]*`', 'str']], ident: null, noNum: true },
    c: C_LIKE,
  };

  const EXT = {
    js: 'js', mjs: 'js', cjs: 'js', jsx: 'js', ts: 'js', tsx: 'js', mts: 'js', cts: 'js',
    json: 'json', jsonc: 'json', css: 'css', scss: 'css', less: 'css',
    py: 'py', php: 'php', ps1: 'ps1', psm1: 'ps1', psd1: 'ps1', sh: 'sh', bash: 'sh', zsh: 'sh',
    sql: 'sql', yml: 'yaml', yaml: 'yaml', html: 'markup', htm: 'markup', xml: 'markup', svg: 'markup',
    xaml: 'markup', csproj: 'markup', md: 'md', markdown: 'md',
    c: 'c', h: 'c', cpp: 'c', hpp: 'c', cc: 'c', cs: 'c', java: 'c', go: 'c', rs: 'c', kt: 'c', swift: 'c', dart: 'c',
  };

  const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const compiled = {};

  // one regex per language; the group that matched says what was found
  function compile(id) {
    if (compiled[id]) return compiled[id];
    const L = LANGS[id];
    const parts = [];
    const kinds = [];
    const add = (src, kind) => { parts.push(`(${src})`); kinds.push(kind); };
    for (const m of L.multi || []) add(reEsc(m[0]), { close: m[1], cls: 'str', esc: true });
    if (L.block) add(reEsc(L.block[0]), { close: L.block[1], cls: 'com' });
    for (const c of L.line || []) add(`${reEsc(c)}.*`, 'com');
    for (const [src, cls] of L.extra || []) add(src, cls);
    for (const q of L.quotes || []) add(`${reEsc(q)}(?:[^${reEsc(q)}\\\\]|\\\\.)*${reEsc(q)}?`, 'str');
    if (L.vars) add(L.vars, 'var');
    if (!L.noNum) add('\\b(?:0[xXbBoO][\\da-fA-F_]+|\\d[\\d_]*(?:\\.\\d+)?(?:[eE][+-]?\\d+)?)\\b', 'num');
    if (L.ident !== null) add(L.ident || '[A-Za-z_$][\\w$]*', 'id');
    return (compiled[id] = { re: new RegExp(parts.join('|'), 'g'), kinds, L });
  }

  // index just past the closing delimiter, or -1; backslash escapes count only inside strings
  function findEnd(text, from, st) {
    if (!st.esc) { const i = text.indexOf(st.close, from); return i < 0 ? -1 : i + st.close.length; }
    for (let i = from; i < text.length; i++) {
      if (text[i] === '\\') i++;
      else if (text.startsWith(st.close, i)) return i + st.close.length;
    }
    return -1;
  }

  // lines of one side of a file -> per line a list of [start, end, class]; null for an unknown type
  window.highlightLines = function highlightLines(lines, path) {
    const ext = /\.([^./\\]+)$/.exec(path)?.[1].toLowerCase();
    const id = EXT[ext];
    if (!id) return null;
    const { re, kinds, L } = compile(id);
    let st = null; // open block comment or multi-line string
    return lines.map((text) => {
      const toks = [];
      if (text.length > 2000) return toks; // minified lines: not worth the time
      let pos = 0;
      if (st) {
        const e = findEnd(text, 0, st);
        toks.push([0, e < 0 ? text.length : e, st.cls]);
        if (e < 0) return toks;
        st = null;
        pos = e;
      }
      re.lastIndex = pos;
      let m;
      while ((m = re.exec(text))) {
        if (!m[0]) { re.lastIndex++; continue; }
        const g = m.findIndex((x, i) => i && x !== undefined) - 1;
        const kind = kinds[g];
        const s = m.index;
        if (typeof kind === 'object') {
          const e = findEnd(text, s + m[0].length, kind);
          toks.push([s, e < 0 ? text.length : e, kind.cls]);
          if (e < 0) { st = kind; break; }
          re.lastIndex = e;
        } else if (kind === 'id' || kind === 'var') {
          const w = L.ci ? m[0].toLowerCase() : m[0];
          const cls = L.lit?.has(w) ? 'lit' : L.kw?.has(w) ? 'kw' : kind === 'var' ? 'var' : '';
          if (cls) toks.push([s, s + m[0].length, cls]);
        } else toks.push([s, s + m[0].length, kind]);
      }
      return toks;
    });
  };
})();
