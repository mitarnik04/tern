'use strict';

// Each theme: base background (bg), UI accent, cursor, and the 16 ANSI colors.
// Palettes were built in OKLCH and checked for contrast: ANSI colors >= 4.5:1, dim text ~4:1.
// Claude Code's "Dark mode (ANSI colors only)" theme uses these ANSI colors,
// so the whole Claude UI follows the selected theme.
window.THEMES = [
  {
    id: 'lagune', name: 'Lagune', dark: true,
    mood: 'Lagune bei Tag: Seeglas-Türkis, Minze und Koralle.',
    bg: '#1b5255', fg: '#ffffff', accent: '#72e1aa', cursor: '#eb8880', selection: '#3b7477',
    ansi: ['#373737', '#ffaaa3', '#88d8ae', '#dbc276', '#8ecbff', '#f0abd9', '#6cd9d8', '#cfebec',
      '#8cb0b1', '#ffdfdc', '#acf9cf', '#ffe79e', '#d5ebff', '#ffdcf2', '#94f9f8', '#eaf8f9'],
  },
  {
    id: 'tiefsee', name: 'Tiefsee', dark: true,
    mood: 'Abgrund mit Biolumineszenz: Petrol-Schwarz, leuchtendes Türkis.',
    bg: '#001117', fg: '#cbe8e7', accent: '#4befd1', cursor: '#4befd1', selection: '#00383f',
    ansi: ['#0a272e', '#e18888', '#2fc183', '#bca341', '#56acf0', '#c190cc', '#00bcbc', '#afc6cb',
      '#5e7a81', '#ffb9b8', '#6deaad', '#e5cd73', '#a2d4ff', '#eabaf5', '#1aeaea', '#ecf8fb'],
  },
  {
    id: 'polarlicht', name: 'Polarlicht', dark: true,
    mood: 'Nordlicht über Violettnacht: grüne Schleier, violettes Glühen.',
    bg: '#0d0b1f', fg: '#e1e3f2', accent: '#56f2a5', cursor: '#56f2a5', selection: '#332c54',
    ansi: ['#212036', '#e5848c', '#00c471', '#b3a659', '#7ba4f0', '#ce7df1', '#00bac9', '#c1c2d7',
      '#72728b', '#ffb8bc', '#5dee9b', '#dcd086', '#b4cfff', '#e9b8ff', '#53e5f4', '#f4f4ff'],
  },
  {
    id: 'nebula', name: 'Nebula', dark: true,
    mood: 'Heller als Polarlicht: kühles Blaugrau wie One Dark, mit leuchtenden Farben.',
    bg: '#313948', fg: '#fafcff', accent: '#00f1d9', cursor: '#00f1d9', selection: '#4c5a7d',
    ansi: ['#475165', '#ff9fa2', '#3ce074', '#e8b616', '#95c0ff', '#e89bff', '#00d6e7', '#cbd5e5',
      '#8793a7', '#ffd1d1', '#77ff9b', '#ffda7d', '#cae0ff', '#f3cfff', '#81f2ff', '#f1f5fe'],
  },

  {
    id: 'kirschnacht', name: 'Kirschnacht', dark: true,
    mood: 'Kirschblüten bei Nacht: Pflaumenrot, Rosé, kühles Mondlicht.',
    bg: '#1a0912', fg: '#f0dfe6', accent: '#ff97ab', cursor: '#ff97ab', selection: '#4d2837',
    ansi: ['#331b27', '#f47a81', '#80b38a', '#c1a057', '#82a5e4', '#dd7eca', '#63b4b8', '#d4bdc7',
      '#876b78', '#ffb4b5', '#a8d9b1', '#e7c681', '#afcbff', '#ffa9ec', '#8ddade', '#fef1f6'],
  },
  {
    id: 'daemmerung', name: 'Dämmerung', dark: true,
    mood: 'Wüstenabend: Indigohimmel, Sand und Aprikose.',
    bg: '#0e1026', fg: '#ece0cc', accent: '#fca864', cursor: '#fca864', selection: '#353356',
    ansi: ['#25253b', '#eb827b', '#83b478', '#cd9c34', '#6fa7ee', '#cf8cb8', '#56b6bb', '#bebfd4',
      '#72728b', '#ffb5ae', '#aada9f', '#f3c266', '#a7ceff', '#f5b3de', '#83dce0', '#f4f4ff'],
  },
  {
    id: 'sturm', name: 'Sturm', dark: true,
    mood: 'Gewitterhimmel: Schiefergrau mit Signalorange.',
    bg: '#101b23', fg: '#dde6ec', accent: '#fd923e', cursor: '#fd923e', selection: '#2c4353',
    ansi: ['#22313c', '#e88e8b', '#76be86', '#cfa529', '#6cb2ec', '#ca94d6', '#3fbfcc', '#b9c6d0',
      '#677782', '#ffbebb', '#9fe5ad', '#f5cc61', '#a9d7ff', '#f0bbfc', '#74e5f2', '#eff6fb'],
  },
  {
    id: 'lavendel', name: 'Lavendel', dark: true,
    mood: 'Pastell im Halbdunkel: Fliedergrau mit Pfirsich.',
    bg: '#221b2d', fg: '#f0ecfa', accent: '#ffc1a0', cursor: '#ffc1a0', selection: '#4a3d60',
    ansi: ['#393048', '#efa3a8', '#8bcca1', '#d1b876', '#9ebaf5', '#d8a7db', '#6eccd1', '#d0cadf',
      '#7b738b', '#ffccce', '#aeecc2', '#f1d999', '#cadbff', '#f8c8fa', '#94ecf1', '#f6f3fe'],
  },
  {
    id: 'graphit', name: 'Graphit', dark: true,
    mood: 'Fast monochrom: Graphit mit genau einem Signal in Limette.',
    bg: '#131416', fg: '#e3e5e7', accent: '#c3f74c', cursor: '#c3f74c', selection: '#373b40',
    ansi: ['#27292c', '#d49a95', '#a2b289', '#b6ab80', '#93aeca', '#bea0ba', '#86b5b7', '#c2c4c7',
      '#727578', '#fac1bb', '#c8d8b0', '#dcd1a7', '#bad4f0', '#e4c6e0', '#addbdd', '#f4f5f7'],
  },
];

window.themeById = (id) => window.THEMES.find((t) => t.id === id) || window.THEMES[0]; // unknown/old ids fall back to Lagune

window.xtermTheme = (t) => {
  const names = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];
  const theme = {
    background: '#00000000',
    foreground: t.fg,
    cursor: t.cursor,
    cursorAccent: t.bg,
    selectionBackground: t.selection,
  };
  names.forEach((n, i) => {
    theme[n] = t.ansi[i];
    theme['bright' + n[0].toUpperCase() + n.slice(1)] = t.ansi[i + 8];
  });
  return theme;
};
