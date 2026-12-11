'use strict';
// Small fixes for the xterm.js WebGL renderer, applied after every npm install.
const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, '..', 'node_modules', '@xterm', 'addon-webgl', 'lib', 'addon-webgl.js');

const patches = [
  {
    // Dimmed text (SGR 2, e.g. Claude's prompt placeholder) sets a DIM flag in the cell's
    // background word, so the renderer treats the cell as having its own background and paints an
    // opaque rectangle. With a transparent theme background that rectangle is black. Only the color
    // bits (color mode + RGB = 0x3FFFFFF) decide whether a background exists.
    name: 'dim background',
    from: 'u=e.cells[c+n.RENDER_MODEL_BG_OFFSET],',
    to: 'u=e.cells[c+n.RENDER_MODEL_BG_OFFSET]&67108863,',
  },
  {
    // Block elements (▐ ▛ ▘ …, e.g. Claude's mascot) are drawn on an 8x8 grid scaled to the cell.
    // With an odd cell width (9 px at font size 16) half-cell edges land on x.5 px and get
    // anti-aliased, which shows as dark seams. Snap every edge to whole pixels; neighbouring
    // rectangles share the same rounded edge, so they still meet without gaps.
    name: 'block element seams',
    from: 'e.fillRect(i+a.x*l,s+a.y*h,a.w*l,a.h*h)',
    to: '{const x0=Math.round(a.x*l),y0=Math.round(a.y*h);e.fillRect(i+x0,s+y0,Math.round((a.x+a.w)*l)-x0,Math.round((a.y+a.h)*h)-y0)}',
  },
];

let src = fs.readFileSync(file, 'utf8');
let changed = false;
for (const p of patches) {
  if (src.includes(p.to)) {
    console.log(`patch-xterm: ${p.name}: already applied`);
  } else if (src.split(p.from).length === 2) {
    src = src.replace(p.from, p.to);
    changed = true;
    console.log(`patch-xterm: ${p.name}: applied`);
  } else {
    console.warn(`patch-xterm: ${p.name}: pattern not found (xterm version changed?)`);
  }
}
if (changed) fs.writeFileSync(file, src);
