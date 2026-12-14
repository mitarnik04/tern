'use strict';
// Small fixes for xterm.js and its WebGL renderer, applied after every npm install.
const fs = require('fs');
const path = require('path');

const modules = path.join(__dirname, '..', 'node_modules', '@xterm');
const WEBGL = path.join(modules, 'addon-webgl', 'lib', 'addon-webgl.js');
const CORE = path.join(modules, 'xterm', 'lib', 'xterm.js');

// Links the agents write as OSC 8 hyperlinks: xterm underlines every one of them dashed, always. Like
// Warp they are drawn in the theme's blue instead and get underlined only on hover (xterm's own
// hover underline). Both bundles carry their own copy of the cell attribute class.
const NO_DASHED_LINKS = {
  name: 'no dashed underline on links',
  from: 'get underlineStyle(){return this._urlId?5:(469762048&this._ext)>>26}',
  to: 'get underlineStyle(){return(469762048&this._ext)>>26}',
};

const patches = {
  [WEBGL]: [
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
    {
      // Chromium smooths light text on dark backgrounds with extra contrast, so the glyphs come out
      // noticeably heavier than in native terminals (Warp, Windows Terminal) with the same font and
      // size. A gamma curve on each glyph's coverage, as it goes into the atlas, thins the anti-aliased
      // edges. It is relative to the glyph's strongest pixel, so dimmed text (drawn at half opacity)
      // keeps its brightness and fully covered pixels (block elements, box drawing) stay as they are.
      // Runs once per glyph, when it first enters the atlas. 1.8 matched Warp side by side.
      name: 'thinner glyph edges',
      from: 'const F=this._tmpCtx.getImageData(0,0,this._tmpCanvas.width,this._tmpCanvas.height);let B;',
      to: 'const F=this._tmpCtx.getImageData(0,0,this._tmpCanvas.width,this._tmpCanvas.height);{const gd=F.data;let gm=0;for(let gi=3;gi<gd.length;gi+=4)gd[gi]>gm&&(gm=gd[gi]);if(gm>0)for(let gi=3;gi<gd.length;gi+=4)gd[gi]&&(gd[gi]=Math.round(gm*Math.pow(gd[gi]/gm,1.8)))}let B;',
    },
    NO_DASHED_LINKS,
    {
      // ...and their text color: the theme's blue (ANSI 4), set where decorations set theirs,
      // only for cells flagged as having extended attributes (the cell object keeps stale ones otherwise),
      // so a selection still wins over it.
      name: 'link color',
      from: 'e.foregroundColorRGB&&(a=e.foregroundColorRGB.rgba>>8&16777215,h=!0)})),u=this._selectionRenderModel.isCellSelected(this._terminal,t,i),u)',
      to: 'e.foregroundColorRGB&&(a=e.foregroundColorRGB.rgba>>8&16777215,h=!0)})),268435456&e.bg&&e.extended.urlId&&!h&&(a=this._themeService.colors.ansi[4].rgba>>8&16777215,h=!0),u=this._selectionRenderModel.isCellSelected(this._terminal,t,i),u)',
    },
  ],
  [CORE]: [NO_DASHED_LINKS],
};

for (const [file, list] of Object.entries(patches)) {
  let src = fs.readFileSync(file, 'utf8');
  let changed = false;
  for (const p of list) {
    if (src.includes(p.to)) {
      console.log(`patch-xterm: ${p.name} (${path.basename(file)}): already applied`);
    } else if (src.split(p.from).length === 2) {
      src = src.replace(p.from, () => p.to);
      changed = true;
      console.log(`patch-xterm: ${p.name} (${path.basename(file)}): applied`);
    } else {
      console.warn(`patch-xterm: ${p.name} (${path.basename(file)}): pattern not found (xterm version changed?)`);
    }
  }
  if (changed) fs.writeFileSync(file, src);
}
